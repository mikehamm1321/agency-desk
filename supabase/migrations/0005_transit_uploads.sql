-- AD-014 (draft): transit records, storage deletions and client upload links.
-- A transit record holds a document or the values read from it only while it moves between systems: the payload is
-- encrypted by the app (the database never sees the key), it expires at most TRANSIT_MAX_DAYS[purpose] after it was
-- created (contracts/work.ts: tax_document 7, quote_request 3, email_attachment 1), and it is deleted on hand-off
-- (public.delete_transit) or by public.purge_expired_transit(), whichever comes first. Full tax ID numbers live only
-- inside the encrypted payload. Every deletion, by any path, writes an activity row and, when there is a file, a
-- storage_deletions row, so server code deletes the file durably.

create table public.transit_records (
  id uuid primary key default gen_random_uuid(),
  office_id uuid not null references public.offices (id) on delete restrict,
  work_item_id uuid,
  purpose text not null check (purpose in ('tax_document', 'quote_request', 'email_attachment')),
  -- Encrypted by the app. Not readable by any staff role directly; see public.transit_payload().
  payload bytea,
  -- Path of the encrypted file in the private storage bucket: <office_id>/<name>. Set by server code only.
  storage_path text check (
    char_length(storage_path) between 1 and 500
    and storage_path ~ '^[A-Za-z0-9_][A-Za-z0-9_./-]*$'
    and storage_path !~ '\.\.'
    and split_part(storage_path, '/', 1) = office_id::text
  ),
  -- Tax documents only: at most the last four of a tax ID, for matching.
  tin_last4 text check (tin_last4 ~ '^[0-9]{4}$'),
  -- Tax documents only: where the document is in its check (DocumentStatus, FormType, UploadSource, HandoffRoute
  -- and FieldFlag in contracts/tax.ts and tax-forms.ts). No values: those are in the payload.
  doc_status text check (doc_status in
    ('uploaded', 'reading', 'needs_check', 'checked', 'handed_off', 'manual', 'rejected')),
  form_type text check (form_type in ('W-2', '1099-NEC', '1099-INT', '1099-DIV', '1099-MISC', '1099-R', '1099-G',
    '1099-K', 'SSA-1099', '1098', '1098-T', '1098-E', '1095-A', 'ID', 'OTHER')),
  tax_year integer check (tax_year between 2020 and 2100),
  source text check (source in ('client_link', 'new_client_form', 'front_desk', 'staff_upload')),
  handoff_route text check (handoff_route in ('sheet', 'extension', 'helper')),
  -- Field key to its flags, e.g. {"box2bTotal": ["reads_disagree"]}. Keys and flags only, never values.
  flags jsonb not null default '{}'::jsonb,
  -- Stamped by a trigger when doc_status becomes 'checked': the caller's staff id and the time.
  checked_by uuid,
  checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null,
  check (payload is not null or storage_path is not null),
  check (expires_at > created_at),
  check (expires_at <= created_at + case purpose
    when 'tax_document' then interval '7 days'
    when 'quote_request' then interval '3 days'
    when 'email_attachment' then interval '1 day'
  end),
  check (purpose = 'tax_document' or (tin_last4 is null and doc_status is null and form_type is null
    and tax_year is null and source is null and handoff_route is null and checked_by is null and checked_at is null)),
  check (purpose <> 'tax_document' or doc_status is not null),
  -- A work item or office with transit records cannot be deleted until they are handed off or purged.
  foreign key (office_id, work_item_id) references public.work_items (office_id, id) on delete restrict,
  foreign key (office_id, checked_by) references public.staff (office_id, id) on delete set null (checked_by)
);
create index transit_records_expires_idx on public.transit_records (expires_at);
create index transit_records_work_item_idx on public.transit_records (work_item_id);

-- Files that server code must delete from the bucket. Written by the deletion trigger on transit_records;
-- only service_role reads it and marks rows done.
create table public.storage_deletions (
  id uuid primary key default gen_random_uuid(),
  office_id uuid not null references public.offices (id) on delete restrict,
  storage_path text not null check (
    char_length(storage_path) between 1 and 500 and split_part(storage_path, '/', 1) = office_id::text
  ),
  reason text not null check (reason in ('expired', 'handed_off', 'rejected', 'deleted')),
  requested_at timestamptz not null default now(),
  done_at timestamptz check (done_at is null or done_at >= requested_at)
);
create index storage_deletions_pending_idx on public.storage_deletions (requested_at) where done_at is null;

-- True when flags is {field: [FieldFlag, ...]} and nothing else. Keys are reader field keys (box2bTotal,
-- states.stateId): letters and digits, at most one dot, no run of three digits, nothing shaped like a tax ID.
create function app.valid_field_flags(f jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(f) = 'object' and not exists (
    select 1 from jsonb_each(f) e
    where char_length(e.key) > 60
       or e.key !~ '^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)?$'
       or e.key ~ '[0-9]{3}'
       or not app.no_tax_id(e.key)
       or case when jsonb_typeof(e.value) <> 'array' then true
          else exists (
            select 1 from jsonb_array_elements(e.value) v
            where jsonb_typeof(v) <> 'string'
               or (v #>> '{}') not in ('reads_disagree', 'unreadable', 'check_failed', 'not_parsed')
          ) end
  )
$$;
alter table public.transit_records add constraint transit_records_flags_check check (app.valid_field_flags(flags));

-- Defaults that depend on the purpose: expiry at the purpose's maximum, a new tax document starts as uploaded.
create function app.transit_defaults() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.expires_at is null then
    new.expires_at := new.created_at + case new.purpose
      when 'tax_document' then interval '7 days'
      when 'quote_request' then interval '3 days'
      when 'email_attachment' then interval '1 day'
    end;
  end if;
  if new.purpose = 'tax_document' and new.doc_status is null then
    new.doc_status := 'uploaded';
  end if;
  return new;
end $$;

-- When a document becomes checked, record who (the caller's staff id) and when; clear both if it goes back.
create function app.transit_stamp_checked() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.doc_status is distinct from old.doc_status then
    if new.doc_status = 'checked' then
      new.checked_at := now();
      new.checked_by := (select s.id from public.staff s
                         where s.office_id = new.office_id and s.user_id = auth.uid() and s.active);
    elsif new.doc_status in ('uploaded', 'reading', 'needs_check') then
      new.checked_at := null;
      new.checked_by := null;
    end if;
  end if;
  return new;
end $$;

-- Every deletion of a transit record (hand-off, purge, server code) is logged and queues its file for deletion.
create function app.transit_after_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  expired boolean := old.expires_at <= now();
  reason text;
begin
  reason := case when expired then 'expired'
    else coalesce(nullif(current_setting('app.transit_delete_reason', true), ''), 'deleted') end;
  insert into public.activity (office_id, actor_kind, actor_user_id, action, work_item_id, subject_table, subject_id)
  values (old.office_id, case when auth.uid() is null then 'system' else 'staff' end, auth.uid(),
          case when expired then 'transit.purged' else 'transit.deleted' end,
          old.work_item_id, 'transit_records', old.id);
  if old.storage_path is not null then
    insert into public.storage_deletions (office_id, storage_path, reason)
    values (old.office_id, old.storage_path, reason);
  end if;
  return old;
end $$;

create trigger transit_records_defaults before insert on public.transit_records
  for each row execute function app.transit_defaults();
create trigger transit_records_stamp_checked before update of doc_status on public.transit_records
  for each row execute function app.transit_stamp_checked();
create trigger transit_records_after_delete after delete on public.transit_records
  for each row execute function app.transit_after_delete();
create trigger transit_records_updated_at before update on public.transit_records
  for each row execute function app.touch_updated_at();

-- Who may open or change a transit record: owner and preparer; an agent too for insurance purposes
-- (quote requests, email attachments), never for tax documents. Front desk never. Two-step sign-in required.
create function app.can_open_transit(p_office uuid, p_purpose text) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.has_role(p_office, array['owner', 'preparer'])
      or (p_purpose <> 'tax_document' and app.has_role(p_office, array['agent']))
$$;

alter table public.transit_records enable row level security;
alter table public.transit_records force row level security;
alter table public.storage_deletions enable row level security;
alter table public.storage_deletions force row level security;

revoke all on table public.transit_records, public.storage_deletions from anon, authenticated;

-- Every staff role sees that a record exists and where it is in its check; payload and storage_path are never
-- granted to authenticated (front desk can upload a document but never read it back). Staff never set the file
-- path, the checker or the check time, and never delete directly (public.delete_transit does).
grant select (id, office_id, work_item_id, purpose, tin_last4, doc_status, form_type, tax_year, source,
  handoff_route, flags, checked_by, checked_at, created_at, updated_at, expires_at)
  on table public.transit_records to authenticated;
grant insert (office_id, work_item_id, purpose, payload, tin_last4, form_type, tax_year, source, flags, expires_at)
  on table public.transit_records to authenticated;
grant update (work_item_id, payload, tin_last4, doc_status, form_type, tax_year, handoff_route, flags, expires_at)
  on table public.transit_records to authenticated;

create policy transit_records_select on public.transit_records for select to authenticated
  using (app.is_member(office_id));
create policy transit_records_insert on public.transit_records for insert to authenticated
  with check (app.is_member(office_id));
create policy transit_records_update on public.transit_records for update to authenticated
  using (app.can_open_transit(office_id, purpose)) with check (app.can_open_transit(office_id, purpose));

-- The one way a signed-in user reads a payload (server code calls it with the user's session). Requires two-step
-- sign-in, checks the role, refuses expired records, and logs the opening. Raises 42501 with no detail when not allowed.
create function public.transit_payload(p_id uuid) returns table (payload bytea, storage_path text)
language plpgsql security definer set search_path = '' as $$
declare r public.transit_records;
begin
  if not app.signed_in_aal2() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into r from public.transit_records t where t.id = p_id and t.expires_at > now();
  if not found or not app.can_open_transit(r.office_id, r.purpose) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into public.activity (office_id, actor_kind, actor_user_id, action, work_item_id, subject_table, subject_id)
  values (r.office_id, 'staff', auth.uid(), 'transit.opened', r.work_item_id, 'transit_records', r.id);
  return query select r.payload, r.storage_path;
end $$;

-- Deletes one transit record for a signed-in user who may change it (hand-off, rejection or a mistaken upload).
-- The deletion trigger logs it and queues the file. Raises 42501 with no detail when not allowed.
create function public.delete_transit(p_id uuid, p_reason text default 'handed_off') returns void
language plpgsql security definer set search_path = '' as $$
declare r public.transit_records;
begin
  if p_reason is null or p_reason not in ('handed_off', 'rejected', 'deleted') then
    raise exception 'unknown reason' using errcode = '22023';
  end if;
  select * into r from public.transit_records t where t.id = p_id;
  if not found or not app.can_open_transit(r.office_id, r.purpose) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  perform set_config('app.transit_delete_reason', p_reason, true);
  delete from public.transit_records t where t.id = p_id;
  perform set_config('app.transit_delete_reason', '', true);
end $$;

-- Deletes every expired transit record and returns the storage paths whose files server code must now delete
-- (they are also queued in storage_deletions). service_role only (a scheduled job).
create function public.purge_expired_transit() returns setof text
language sql security definer set search_path = '' as $$
  with gone as (
    delete from public.transit_records t where t.expires_at <= now() returning t.storage_path
  )
  select g.storage_path from gone g where g.storage_path is not null
$$;

-- Client upload links: only a SHA-256 hash of the token is stored, with an expiry of at most UPLOAD_LINK_MAX_DAYS
-- (120, contracts/work.ts), a revoked flag and a use count.
create table public.upload_links (
  id uuid primary key default gen_random_uuid(),
  office_id uuid not null references public.offices (id) on delete cascade,
  work_item_id uuid not null,
  token_hash bytea not null unique check (octet_length(token_hash) = 32),
  language text not null default 'en' check (language in ('en', 'es')),
  expires_at timestamptz not null,
  revoked boolean not null default false,
  uses integer not null default 0 check (uses >= 0),
  max_uses integer not null default 50 check (max_uses between 1 and 500),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (uses <= max_uses),
  check (isfinite(expires_at) and expires_at > created_at and expires_at <= created_at + interval '120 days'),
  foreign key (office_id, work_item_id) references public.work_items (office_id, id) on delete cascade
);

create trigger upload_links_updated_at before update on public.upload_links
  for each row execute function app.touch_updated_at();

alter table public.upload_links enable row level security;
alter table public.upload_links force row level security;

revoke all on table public.upload_links from anon, authenticated;

-- Staff make and revoke links; the token hash is never read back (server code looks it up), uses are server code's.
-- A revoked link stays revoked.
grant select (id, office_id, work_item_id, language, expires_at, revoked, uses, max_uses, created_by, created_at,
  updated_at) on table public.upload_links to authenticated;
grant insert (office_id, work_item_id, token_hash, language, expires_at, max_uses) on table public.upload_links
  to authenticated;
grant update (revoked) on table public.upload_links to authenticated;
grant delete on table public.upload_links to authenticated;

create policy upload_links_select on public.upload_links for select to authenticated
  using (app.is_member(office_id));
create policy upload_links_insert on public.upload_links for insert to authenticated
  with check (app.is_member(office_id) and created_by = auth.uid() and not revoked and uses = 0);
create policy upload_links_update on public.upload_links for update to authenticated
  using (app.is_member(office_id)) with check (app.is_member(office_id) and revoked);
create policy upload_links_delete on public.upload_links for delete to authenticated
  using (app.has_role(office_id, array['owner']));

-- Function privileges: Supabase grants execute on new public functions to anon and authenticated by default.
revoke all on function app.valid_field_flags(jsonb), app.transit_defaults(), app.transit_stamp_checked(),
  app.transit_after_delete(), app.can_open_transit(uuid, text) from public;
grant execute on function app.valid_field_flags(jsonb), app.can_open_transit(uuid, text) to authenticated, service_role;
revoke all on function public.transit_payload(uuid), public.delete_transit(uuid, text), public.purge_expired_transit()
  from public, anon, authenticated;
grant execute on function public.transit_payload(uuid), public.delete_transit(uuid, text) to authenticated;
grant execute on function public.purge_expired_transit() to service_role;

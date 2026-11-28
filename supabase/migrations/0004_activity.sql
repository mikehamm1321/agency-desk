-- AD-014 (draft): the activity log. Append-only: who did what and when, with references; no content, no numbers.
-- Staff can add rows as themselves and read their office's rows. Nobody but service_role updates or deletes
-- (no grant, no policy); retention is server code's job. Actions starting 'transit.' or 'system.' are written only by
-- SECURITY DEFINER functions and triggers, never by staff. The office cannot be deleted while it has a log.

create table public.activity (
  id uuid primary key default gen_random_uuid(),
  office_id uuid not null references public.offices (id) on delete restrict,
  created_at timestamptz not null default now(),
  -- ActorKind in contracts/work.ts.
  actor_kind text not null default (case when auth.uid() is null then 'system' else 'staff' end)
    check (actor_kind in ('staff', 'client', 'system')),
  -- No foreign key: the log outlives staff and users.
  actor_user_id uuid default auth.uid(),
  -- A verb such as 'work.status_changed' or 'transit.purged'.
  action text not null check (char_length(action) <= 60 and action ~ '^[a-z][a-z_]*(\.[a-z_]+)*$'),
  -- No foreign keys: the log outlives the work list (3 years against 12 months).
  work_item_id uuid,
  subject_table text check (subject_table in ('offices', 'staff', 'connections', 'work_items', 'work_refs',
    'checklist_items', 'transit_records', 'commission_rules', 'upload_links')),
  subject_id uuid,
  ref_system text check (ref_system in ('qqcatalyst', 'btis', 'carrier', 'email', 'crosslink', 'agency_desk')),
  ref_external_id text check (char_length(ref_external_id) between 1 and 200 and app.no_tax_id(ref_external_id)),
  check ((actor_kind = 'staff') = (actor_user_id is not null)),
  check ((ref_system is null) = (ref_external_id is null)),
  check ((subject_table is null) = (subject_id is null))
);
create index activity_office_created_idx on public.activity (office_id, created_at desc);
create index activity_work_item_idx on public.activity (work_item_id);

alter table public.activity enable row level security;
alter table public.activity force row level security;

revoke all on table public.activity from anon, authenticated;

-- Insert without created_at, actor_kind or actor_user_id: those come from the defaults (now(), 'staff', auth.uid()).
grant select on table public.activity to authenticated;
grant insert (office_id, action, work_item_id, subject_table, subject_id, ref_system, ref_external_id)
  on table public.activity to authenticated;

create policy activity_select on public.activity for select to authenticated
  using (app.is_member(office_id));
create policy activity_insert on public.activity for insert to authenticated
  with check (app.is_member(office_id) and actor_kind = 'staff' and actor_user_id = auth.uid()
    and action !~ '^(transit|system)\.');

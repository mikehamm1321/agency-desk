-- AD-014 (draft): the facilitator schema, part 1: private helpers, offices and staff.
-- Agency Desk is not the database (docs/PLAN.md): tables hold a work list that points at records in QQCatalyst, BTIS,
-- CrossLink and the office mailbox, short-lived encrypted transit records, connections and an append-only activity log.
-- Every table: office_id, row-level security enabled and forced, nothing for anon, explicit column grants for
-- authenticated. service_role (server code) bypasses RLS, as on Supabase.

-- Private schema for helpers. Not exposed through the API; policies and checks call these by OID.
create schema if not exists app;
revoke all on schema app from public;
grant usage on schema app to authenticated, service_role;

-- False when text holds something shaped like a Social Security number or an EIN: nine digits on their own
-- (123456789), digit groups 3-2-4 with at most one non-digit between groups (123-45-6789, 123.45.6789, 123 45/6789),
-- or 2-7 with one non-digit between (12-3456789). Longer digit runs (phone numbers with a country code, long policy
-- numbers) are not refused. Used by checks on every free-text and reference column outside transit_records.
create function app.no_tax_id(p text) returns boolean
language sql immutable set search_path = '' as $$
  select p is null or (
    p !~ '(^|[^0-9])[0-9]{3}[^0-9]?[0-9]{2}[^0-9]?[0-9]{4}([^0-9]|$)'
    and p !~ '(^|[^0-9])[0-9]{2}[^0-9][0-9]{7}([^0-9]|$)'
  )
$$;

-- Office settings: an object with only the known top-level keys, and nothing shaped like a tax ID anywhere in it.
create function app.valid_settings(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'object'
    and not exists (
      select 1 from jsonb_object_keys(p) k
      where k not in ('carriers', 'lines', 'rates', 'branding', 'languages', 'retention', 'tax_software',
                      'fill_route', 'timezone')
    )
    and app.no_tax_id(p::text)
$$;

create function app.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- offices: settings only (carriers, lines, calculator rates, branding, languages, retention).
create table public.offices (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$'),
  name text not null check (char_length(name) between 1 and 120),
  languages text[] not null default array['en', 'es']
    check (cardinality(languages) between 1 and 2 and languages <@ array['en', 'es']),
  -- Work list rows are kept this long after they close (PLAN: default 12 months).
  work_retention_months integer not null default 12 check (work_retention_months between 1 and 120),
  -- Activity is kept per the office's written security plan (PLAN: default 3 years).
  activity_retention_months integer not null default 36 check (activity_retention_months between 12 and 120),
  -- Office settings (carriers, lines, calculator rates, branding, tax software, fill route). Approved jsonb column.
  settings jsonb not null default '{}'::jsonb check (app.valid_settings(settings)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- staff: who works at the office and in which role (StaffRole in contracts/common.ts).
create table public.staff (
  id uuid primary key default gen_random_uuid(),
  office_id uuid not null references public.offices (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120 and app.no_tax_id(name)),
  role text not null check (role in ('owner', 'agent', 'preparer', 'front_desk')),
  -- Set by server code from the auth factors; staff cannot set it.
  mfa_enrolled boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (office_id, user_id),
  unique (office_id, id)
);
create index staff_user_id_idx on public.staff (user_id);

-- True when the signed-in user finished two-step sign-in (Supabase sets aal2 in the session's token).
create function app.signed_in_aal2() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;

-- True when the signed-in user, after two-step sign-in, is active staff of the office.
-- security definer so policies on staff can call it without recursing into staff's own policies.
create function app.is_member(p_office uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.signed_in_aal2() and exists (
    select 1 from public.staff s
    where s.office_id = p_office and s.user_id = auth.uid() and s.active
  )
$$;

-- True when the signed-in user, after two-step sign-in, is active staff of the office with one of the given roles.
create function app.has_role(p_office uuid, p_roles text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.signed_in_aal2() and exists (
    select 1 from public.staff s
    where s.office_id = p_office and s.user_id = auth.uid() and s.active and s.role = any (p_roles)
  )
$$;

create trigger offices_updated_at before update on public.offices
  for each row execute function app.touch_updated_at();
create trigger staff_updated_at before update on public.staff
  for each row execute function app.touch_updated_at();

alter table public.offices enable row level security;
alter table public.offices force row level security;
alter table public.staff enable row level security;
alter table public.staff force row level security;

revoke all on table public.offices, public.staff from anon, authenticated;

-- Offices are created and removed by server code only; staff read their own office, the owner edits its settings.
grant select on table public.offices to authenticated;
grant update (name, languages, work_retention_months, activity_retention_months, settings)
  on table public.offices to authenticated;

create policy offices_select on public.offices for select to authenticated
  using (app.is_member(id));
create policy offices_update on public.offices for update to authenticated
  using (app.has_role(id, array['owner']))
  with check (app.has_role(id, array['owner']));

-- Staff see their office's staff list (for assigning work); only the owner adds, edits or removes staff.
-- The owner adds staff by auth user id. A wrong id fails with a foreign key error; that only confirms whether a
-- random UUID the owner already holds is a user, never whether an email address has an account.
grant select on table public.staff to authenticated;
grant insert (office_id, user_id, name, role, active) on table public.staff to authenticated;
grant update (name, role, active) on table public.staff to authenticated;
grant delete on table public.staff to authenticated;

create policy staff_select on public.staff for select to authenticated
  using (app.is_member(office_id));
create policy staff_insert on public.staff for insert to authenticated
  with check (app.has_role(office_id, array['owner']));
create policy staff_update on public.staff for update to authenticated
  using (app.has_role(office_id, array['owner']))
  with check (app.has_role(office_id, array['owner']));
create policy staff_delete on public.staff for delete to authenticated
  using (app.has_role(office_id, array['owner']));

revoke all on function app.is_member(uuid), app.has_role(uuid, text[]), app.no_tax_id(text),
  app.valid_settings(jsonb), app.signed_in_aal2(), app.touch_updated_at() from public;
grant execute on function app.is_member(uuid), app.has_role(uuid, text[]), app.no_tax_id(text),
  app.valid_settings(jsonb), app.signed_in_aal2() to authenticated, service_role;

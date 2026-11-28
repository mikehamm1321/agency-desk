-- AD-014 (draft): the work list. One row per piece of work, with references to the real records in the office's own
-- systems and a paperwork checklist. Shapes follow contracts/work.ts (WorkItem, WorkRef, ChecklistItem). No client,
-- policy or tax details: those are read live from QQCatalyst, BTIS, CrossLink or the mailbox and never stored.
-- Also commission_rules: the office's own commission rates, for checking agency bills.

create table public.work_items (
  id uuid primary key default gen_random_uuid(),
  office_id uuid not null references public.offices (id) on delete cascade,
  type text not null check (type in
    ('renewal', 'loss_runs', 'application', 'quote_request', 'service', 'agency_bill', 'tax_season')),
  status text not null default 'open' check (status in
    ('open', 'waiting_on_client', 'waiting_on_carrier', 'ready', 'done', 'closed')),
  -- The only personal detail on the work list: a short name. Never a tax ID.
  label text not null check (char_length(label) between 1 and 120 and app.no_tax_id(label)),
  language text not null default 'en' check (language in ('en', 'es')),
  due_on date,
  assignee_id uuid,
  next_step text check (char_length(next_step) <= 200 and app.no_tax_id(next_step)),
  -- Agency bills only: the agency's own money due. Never a client's tax or policy amounts.
  amount_due_cents bigint check (
    amount_due_cents is null
    or (type = 'agency_bill' and amount_due_cents between -9007199254740991 and 9007199254740991)
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz,
  unique (office_id, id),
  -- The assignee must be staff of the same office.
  foreign key (office_id, assignee_id) references public.staff (office_id, id) on delete set null (assignee_id)
);
create index work_items_office_status_idx on public.work_items (office_id, status, due_on);

-- A pointer to the real record (WorkRef): the other system's ID and a link.
create table public.work_refs (
  id uuid primary key default gen_random_uuid(),
  office_id uuid not null,
  work_item_id uuid not null,
  system text not null check (system in ('qqcatalyst', 'btis', 'carrier', 'email', 'crosslink', 'agency_desk')),
  kind text not null check (kind ~ '^[a-z_]+$' and char_length(kind) <= 40),
  external_id text not null check (char_length(external_id) between 1 and 200 and app.no_tax_id(external_id)),
  url text check (char_length(url) <= 2000 and url ~ '^https?://[^[:space:]]+$' and app.no_tax_id(url)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (work_item_id, system, kind, external_id),
  foreign key (office_id, work_item_id) references public.work_items (office_id, id) on delete cascade
);
create index work_refs_lookup_idx on public.work_refs (office_id, system, external_id);

-- What paperwork is expected and whether it arrived (ChecklistItem): form type and issuer only, no amounts.
create table public.checklist_items (
  id uuid primary key default gen_random_uuid(),
  office_id uuid not null,
  work_item_id uuid not null,
  expected text not null check (char_length(expected) between 1 and 60 and app.no_tax_id(expected)),
  from_name text check (char_length(from_name) <= 120 and app.no_tax_id(from_name)),
  status text not null default 'expected' check (status in
    ('expected', 'requested', 'received', 'checked', 'handed_off', 'not_needed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (office_id, work_item_id) references public.work_items (office_id, id) on delete cascade
);
create index checklist_items_work_item_idx on public.checklist_items (work_item_id);

-- The office's commission rates in basis points (100 = 1%), per carrier and optionally per line.
create table public.commission_rules (
  id uuid primary key default gen_random_uuid(),
  office_id uuid not null references public.offices (id) on delete cascade,
  carrier text not null check (char_length(carrier) between 1 and 120 and app.no_tax_id(carrier)),
  line text check (char_length(line) between 1 and 60 and app.no_tax_id(line)),
  rate_bps integer not null check (rate_bps between 0 and 10000),
  effective_on date not null default current_date,
  ends_on date check (ends_on is null or ends_on >= effective_on),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- closed_at follows status: set when the work is done or closed, cleared if it is reopened.
create function app.work_items_closed_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status in ('done', 'closed') then
    new.closed_at := coalesce(new.closed_at, now());
  else
    new.closed_at := null;
  end if;
  return new;
end $$;

-- Contract limits: at most 20 refs and 60 checklist items per work item. TG_ARGV[0] is the limit.
create function app.limit_per_work_item() returns trigger
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  execute format('select count(*) from %I.%I where work_item_id = $1', tg_table_schema, tg_table_name)
    into n using new.work_item_id;
  if n >= tg_argv[0]::integer then
    raise exception 'too many % rows for one work item (at most %)', tg_table_name, tg_argv[0]
      using errcode = '23514';
  end if;
  return new;
end $$;

create trigger work_items_closed_at before insert or update of status on public.work_items
  for each row execute function app.work_items_closed_at();
create trigger work_refs_limit before insert on public.work_refs
  for each row execute function app.limit_per_work_item('20');
create trigger checklist_items_limit before insert on public.checklist_items
  for each row execute function app.limit_per_work_item('60');

create trigger work_items_updated_at before update on public.work_items
  for each row execute function app.touch_updated_at();
create trigger work_refs_updated_at before update on public.work_refs
  for each row execute function app.touch_updated_at();
create trigger checklist_items_updated_at before update on public.checklist_items
  for each row execute function app.touch_updated_at();
create trigger commission_rules_updated_at before update on public.commission_rules
  for each row execute function app.touch_updated_at();

alter table public.work_items enable row level security;
alter table public.work_items force row level security;
alter table public.work_refs enable row level security;
alter table public.work_refs force row level security;
alter table public.checklist_items enable row level security;
alter table public.checklist_items force row level security;
alter table public.commission_rules enable row level security;
alter table public.commission_rules force row level security;

revoke all on table public.work_items, public.work_refs, public.checklist_items, public.commission_rules
  from anon, authenticated;

-- Work list: every staff role of the office reads and writes it; only the owner deletes a work item
-- (closing is the normal path). The type is fixed once created.
grant select on table public.work_items to authenticated;
grant insert (office_id, type, status, label, language, due_on, assignee_id, next_step, amount_due_cents)
  on table public.work_items to authenticated;
grant update (status, label, language, due_on, assignee_id, next_step, amount_due_cents)
  on table public.work_items to authenticated;
grant delete on table public.work_items to authenticated;

create policy work_items_select on public.work_items for select to authenticated
  using (app.is_member(office_id));
create policy work_items_insert on public.work_items for insert to authenticated
  with check (app.is_member(office_id));
create policy work_items_update on public.work_items for update to authenticated
  using (app.is_member(office_id)) with check (app.is_member(office_id));
create policy work_items_delete on public.work_items for delete to authenticated
  using (app.has_role(office_id, array['owner']));

grant select on table public.work_refs to authenticated;
grant insert (office_id, work_item_id, system, kind, external_id, url) on table public.work_refs to authenticated;
grant update (kind, external_id, url) on table public.work_refs to authenticated;
grant delete on table public.work_refs to authenticated;

create policy work_refs_select on public.work_refs for select to authenticated
  using (app.is_member(office_id));
create policy work_refs_insert on public.work_refs for insert to authenticated
  with check (app.is_member(office_id));
create policy work_refs_update on public.work_refs for update to authenticated
  using (app.is_member(office_id)) with check (app.is_member(office_id));
create policy work_refs_delete on public.work_refs for delete to authenticated
  using (app.is_member(office_id));

grant select on table public.checklist_items to authenticated;
grant insert (office_id, work_item_id, expected, from_name, status) on table public.checklist_items to authenticated;
grant update (expected, from_name, status) on table public.checklist_items to authenticated;
grant delete on table public.checklist_items to authenticated;

create policy checklist_items_select on public.checklist_items for select to authenticated
  using (app.is_member(office_id));
create policy checklist_items_insert on public.checklist_items for insert to authenticated
  with check (app.is_member(office_id));
create policy checklist_items_update on public.checklist_items for update to authenticated
  using (app.is_member(office_id)) with check (app.is_member(office_id));
create policy checklist_items_delete on public.checklist_items for delete to authenticated
  using (app.is_member(office_id));

-- Commission rates are office settings: the owner manages them; owner and agents (who check agency bills) read them.
grant select on table public.commission_rules to authenticated;
grant insert (office_id, carrier, line, rate_bps, effective_on, ends_on) on table public.commission_rules to authenticated;
grant update (carrier, line, rate_bps, effective_on, ends_on) on table public.commission_rules to authenticated;
grant delete on table public.commission_rules to authenticated;

create policy commission_rules_select on public.commission_rules for select to authenticated
  using (app.has_role(office_id, array['owner', 'agent']));
create policy commission_rules_insert on public.commission_rules for insert to authenticated
  with check (app.has_role(office_id, array['owner']));
create policy commission_rules_update on public.commission_rules for update to authenticated
  using (app.has_role(office_id, array['owner'])) with check (app.has_role(office_id, array['owner']));
create policy commission_rules_delete on public.commission_rules for delete to authenticated
  using (app.has_role(office_id, array['owner']));

revoke all on function app.work_items_closed_at(), app.limit_per_work_item() from public;

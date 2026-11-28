-- The access matrix: every table x every caller x select, insert, update, delete, against office A's rows.
-- Callers: each staff role of office A, each staff role of office B, a signed-in user with no staff row (stranger),
-- the anonymous caller, service_role, and office A's owner signed in with a password only (aal1, no second step),
-- who must be treated like a stranger. Each statement runs through tests.try, which always rolls it back, so
-- every cell starts from the same data. Outcomes: ok (rows affected or returned), none (ran, no rows),
-- denied (permission or RLS violation, SQLSTATE 42501).
-- Office B's staff and the stranger must never affect office A ('other'); anon is denied everything;
-- service_role (server code) can do everything.
begin;
select tests.seed();

create temp table spec (tbl text, op text, sql text,
  owner text, agent text, preparer text, front_desk text, other text);

insert into spec values
-- offices: staff read their office; only the owner edits settings; offices are created and removed by server code.
('offices', 'select', $$select 1 from public.offices where id = tests.id('office_a')$$,
  'ok', 'ok', 'ok', 'ok', 'none'),
('offices', 'insert', $$insert into public.offices (slug, name) values ('office-new', 'New Office')$$,
  'denied', 'denied', 'denied', 'denied', 'denied'),
('offices', 'update', $$update public.offices set settings = '{"lines": ["auto"]}' where id = tests.id('office_a')$$,
  'ok', 'none', 'none', 'none', 'none'),
('offices', 'delete', $$delete from public.offices where id = tests.id('office_c')$$,
  'denied', 'denied', 'denied', 'denied', 'denied'),
-- staff: everyone in the office sees the list; only the owner manages it.
('staff', 'select', $$select 1 from public.staff where office_id = tests.id('office_a')$$,
  'ok', 'ok', 'ok', 'ok', 'none'),
('staff', 'insert', $$insert into public.staff (office_id, user_id, name, role)
    values (tests.id('office_a'), tests.id('stranger'), 'New Person', 'agent')$$,
  'ok', 'denied', 'denied', 'denied', 'denied'),
('staff', 'update', $$update public.staff set name = 'Renamed' where id = tests.id('staff_a_agent')$$,
  'ok', 'none', 'none', 'none', 'none'),
('staff', 'delete', $$delete from public.staff where id = tests.id('staff_a_agent')$$,
  'ok', 'none', 'none', 'none', 'none'),
-- connections: owner only (and never the token; see 04_access.sql).
('connections', 'select', $$select id, system, status from public.connections where office_id = tests.id('office_a')$$,
  'ok', 'none', 'none', 'none', 'none'),
('connections', 'insert', $$insert into public.connections (office_id, system) values (tests.id('office_a'), 'qqcatalyst')$$,
  'ok', 'denied', 'denied', 'denied', 'denied'),
('connections', 'update', $$update public.connections set status = 'revoked' where id = tests.id('conn_a')$$,
  'ok', 'none', 'none', 'none', 'none'),
('connections', 'delete', $$delete from public.connections where id = tests.id('conn_a')$$,
  'ok', 'none', 'none', 'none', 'none'),
-- work_items: every staff role reads and writes; only the owner deletes.
('work_items', 'select', $$select 1 from public.work_items where office_id = tests.id('office_a')$$,
  'ok', 'ok', 'ok', 'ok', 'none'),
('work_items', 'insert', $$insert into public.work_items (office_id, type, label)
    values (tests.id('office_a'), 'renewal', 'Sample Insured')$$,
  'ok', 'ok', 'ok', 'ok', 'denied'),
('work_items', 'update', $$update public.work_items set next_step = 'Call back' where id = tests.id('wi_a')$$,
  'ok', 'ok', 'ok', 'ok', 'none'),
('work_items', 'delete', $$delete from public.work_items where id = tests.id('wi_bill_a')$$,
  'ok', 'none', 'none', 'none', 'none'),
-- work_refs and checklist_items: every staff role reads, writes and deletes.
('work_refs', 'select', $$select 1 from public.work_refs where office_id = tests.id('office_a')$$,
  'ok', 'ok', 'ok', 'ok', 'none'),
('work_refs', 'insert', $$insert into public.work_refs (office_id, work_item_id, system, kind, external_id)
    values (tests.id('office_a'), tests.id('wi_a'), 'btis', 'submission', 'SUB-1')$$,
  'ok', 'ok', 'ok', 'ok', 'denied'),
('work_refs', 'update', $$update public.work_refs set external_id = 'CL-a-2' where id = tests.id('ref_a')$$,
  'ok', 'ok', 'ok', 'ok', 'none'),
('work_refs', 'delete', $$delete from public.work_refs where id = tests.id('ref_a')$$,
  'ok', 'ok', 'ok', 'ok', 'none'),
('checklist_items', 'select', $$select 1 from public.checklist_items where office_id = tests.id('office_a')$$,
  'ok', 'ok', 'ok', 'ok', 'none'),
('checklist_items', 'insert', $$insert into public.checklist_items (office_id, work_item_id, expected, from_name)
    values (tests.id('office_a'), tests.id('wi_a'), '1099-NEC', 'Sample Payer')$$,
  'ok', 'ok', 'ok', 'ok', 'denied'),
('checklist_items', 'update', $$update public.checklist_items set status = 'received' where id = tests.id('chk_a')$$,
  'ok', 'ok', 'ok', 'ok', 'none'),
('checklist_items', 'delete', $$delete from public.checklist_items where id = tests.id('chk_a')$$,
  'ok', 'ok', 'ok', 'ok', 'none'),
-- transit_records (a tax document): every role sees the row's status, anyone can upload; owner and preparer change
-- it; nobody deletes directly (public.delete_transit does). Payload reads and delete_transit are in 04_access.sql.
('transit_records', 'select', $$select id, purpose, doc_status from public.transit_records where id = tests.id('tr_a')$$,
  'ok', 'ok', 'ok', 'ok', 'none'),
('transit_records', 'insert', $$insert into public.transit_records (office_id, work_item_id, purpose, payload, source)
    values (tests.id('office_a'), tests.id('wi_a'), 'tax_document', '\x00', 'front_desk')$$,
  'ok', 'ok', 'ok', 'ok', 'denied'),
('transit_records', 'update', $$update public.transit_records set doc_status = 'checked' where id = tests.id('tr_a')$$,
  'ok', 'none', 'ok', 'none', 'none'),
('transit_records', 'delete', $$delete from public.transit_records where id = tests.id('tr_a')$$,
  'denied', 'denied', 'denied', 'denied', 'denied'),
-- storage_deletions: server code only.
('storage_deletions', 'select', $$select 1 from public.storage_deletions where office_id = tests.id('office_a')$$,
  'denied', 'denied', 'denied', 'denied', 'denied'),
('storage_deletions', 'insert', $$insert into public.storage_deletions (office_id, storage_path, reason)
    values (tests.id('office_a'), tests.id('office_a') || '/x.enc', 'deleted')$$,
  'denied', 'denied', 'denied', 'denied', 'denied'),
('storage_deletions', 'update', $$update public.storage_deletions set done_at = now() where id = tests.id('sd_a')$$,
  'denied', 'denied', 'denied', 'denied', 'denied'),
('storage_deletions', 'delete', $$delete from public.storage_deletions where id = tests.id('sd_a')$$,
  'denied', 'denied', 'denied', 'denied', 'denied'),
-- commission_rules: owner manages; owner and agents read.
('commission_rules', 'select', $$select 1 from public.commission_rules where office_id = tests.id('office_a')$$,
  'ok', 'ok', 'none', 'none', 'none'),
('commission_rules', 'insert', $$insert into public.commission_rules (office_id, carrier, rate_bps)
    values (tests.id('office_a'), 'Carrier B', 1000)$$,
  'ok', 'denied', 'denied', 'denied', 'denied'),
('commission_rules', 'update', $$update public.commission_rules set rate_bps = 1500 where id = tests.id('com_a')$$,
  'ok', 'none', 'none', 'none', 'none'),
('commission_rules', 'delete', $$delete from public.commission_rules where id = tests.id('com_a')$$,
  'ok', 'none', 'none', 'none', 'none'),
-- activity: append-only. Staff read their office and add rows as themselves; nobody edits or deletes.
('activity', 'select', $$select 1 from public.activity where office_id = tests.id('office_a')$$,
  'ok', 'ok', 'ok', 'ok', 'none'),
('activity', 'insert', $$insert into public.activity (office_id, action, work_item_id)
    values (tests.id('office_a'), 'work.viewed', tests.id('wi_a'))$$,
  'ok', 'ok', 'ok', 'ok', 'denied'),
('activity', 'update', $$update public.activity set action = 'work.changed' where id = tests.id('act_a')$$,
  'denied', 'denied', 'denied', 'denied', 'denied'),
('activity', 'delete', $$delete from public.activity where id = tests.id('act_a')$$,
  'denied', 'denied', 'denied', 'denied', 'denied'),
-- upload_links: staff make, see and revoke links; only the owner deletes one.
('upload_links', 'select', $$select id, revoked from public.upload_links where id = tests.id('ul_a')$$,
  'ok', 'ok', 'ok', 'ok', 'none'),
('upload_links', 'insert', $$insert into public.upload_links (office_id, work_item_id, token_hash, expires_at)
    values (tests.id('office_a'), tests.id('wi_a'), sha256('\x01'::bytea), now() + interval '7 days')$$,
  'ok', 'ok', 'ok', 'ok', 'denied'),
('upload_links', 'update', $$update public.upload_links set revoked = true where id = tests.id('ul_a')$$,
  'ok', 'ok', 'ok', 'ok', 'none'),
('upload_links', 'delete', $$delete from public.upload_links where id = tests.id('ul_a')$$,
  'ok', 'none', 'none', 'none', 'none');

-- Every table appears with all four operations.
select tests.is(
  (select string_agg(tbl, ',' order by tbl) from (select tbl from spec group by tbl having count(distinct op) = 4) t),
  (select string_agg(c.relname, ',' order by c.relname) from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r')::text,
  'the matrix covers every table with select, insert, update and delete');

create temp table results (tbl text, op text, actor text, got text, want text);

do $$
declare
  s record;
  a text;
  want text;
  got text;
  actors text[] := array['a_owner', 'a_agent', 'a_preparer', 'a_front_desk',
                         'b_owner', 'b_agent', 'b_preparer', 'b_front_desk', 'stranger', 'anon', 'service_role',
                         'a_owner_aal1'];
  rows_out text[] := '{}';
begin
  for s in select * from spec order by tbl, op loop
    foreach a in array actors loop
      want := case a
        when 'a_owner' then s.owner when 'a_agent' then s.agent when 'a_preparer' then s.preparer
        when 'a_front_desk' then s.front_desk when 'anon' then 'denied' when 'service_role' then 'ok'
        else s.other end;
      if a = 'anon' then perform tests.act_as_anon();
      elsif a = 'service_role' then perform tests.act_as_service();
      elsif a = 'a_owner_aal1' then perform tests.act_as(tests.id('a_owner'), 'aal1');
      else perform tests.act_as(tests.id(a));
      end if;
      got := tests.try(s.sql);
      perform tests.act_as_postgres();
      insert into results values (s.tbl, s.op, a, got, want);
    end loop;
  end loop;
end $$;

select tests.is((select count(*) from results), (select count(*) * 12 from spec), 'every cell ran');
select tests.is(
  (select string_agg(format('%s %s as %s: got %s, want %s', tbl, op, actor, got, want), '; ')
   from results where got <> want),
  null, 'every cell of the matrix matches');

rollback;

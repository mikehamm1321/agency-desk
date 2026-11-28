-- Test fixtures: two offices (a, b) and an empty office c, a user of each staff role in each, and a signed-in user with no staff row
-- ("stranger"). Made-up names only. tests.seed() runs as postgres inside each test file's transaction.

-- Stable ids by name, so test SQL can say tests.id('wi_a').
create or replace function tests.id(p_name text) returns uuid
-- Deterministic, and shaped as an RFC 4122 version-4 UUID (version nibble 4, variant 8), so zod's uuid check accepts it.
language sql immutable as $$
  select (substr(h, 1, 12) || '4' || substr(h, 14, 3) || '8' || substr(h, 18, 15))::uuid
  from (select md5('agency-desk-test:' || p_name) as h) x
$$;

-- The signed-in users of the matrix, by name: <office>_<role>, plus stranger.
create or replace function tests.users() returns setof text
language sql immutable as $$
  select unnest(array['a_owner', 'a_agent', 'a_preparer', 'a_front_desk',
                      'b_owner', 'b_agent', 'b_preparer', 'b_front_desk', 'stranger'])
$$;

create or replace function tests.seed() returns void
language plpgsql as $$
declare
  o text;
  r text;
begin
  insert into auth.users (id, email)
  select tests.id(u), u || '@example.test' from tests.users() u;

  foreach o in array array['a', 'b'] loop
    insert into public.offices (id, slug, name, settings)
    values (tests.id('office_' || o), 'office-' || o, 'Sample Office ' || upper(o), '{"carriers": ["Carrier A"]}');

    foreach r in array array['owner', 'agent', 'preparer', 'front_desk'] loop
      insert into public.staff (id, office_id, user_id, name, role)
      values (tests.id('staff_' || o || '_' || r), tests.id('office_' || o), tests.id(o || '_' || r),
              'Sample ' || initcap(replace(r, '_', ' ')) || ' ' || upper(o), r);
    end loop;

    insert into public.connections (id, office_id, system, token_ciphertext, scopes, status)
    values (tests.id('conn_' || o), tests.id('office_' || o), 'email', '\x0102030405'::bytea,
            array['mail.read'], 'active');

    insert into public.work_items (id, office_id, type, label, assignee_id)
    values (tests.id('wi_' || o), tests.id('office_' || o), 'tax_season', 'Sample Client ' || upper(o),
            tests.id('staff_' || o || '_preparer'));
    insert into public.work_items (id, office_id, type, label, amount_due_cents)
    values (tests.id('wi_bill_' || o), tests.id('office_' || o), 'agency_bill', 'Carrier A statement', 123456);

    insert into public.work_refs (id, office_id, work_item_id, system, kind, external_id, url)
    values (tests.id('ref_' || o), tests.id('office_' || o), tests.id('wi_' || o), 'crosslink', 'return',
            'CL-' || o || '-1', 'https://example.test/return/1');

    insert into public.checklist_items (id, office_id, work_item_id, expected, from_name, status)
    values (tests.id('chk_' || o), tests.id('office_' || o), tests.id('wi_' || o), 'W-2', 'Sample Employer',
            'expected');

    insert into public.transit_records (id, office_id, work_item_id, purpose, payload, storage_path, tin_last4,
                                        form_type, tax_year, source)
    values (tests.id('tr_' || o), tests.id('office_' || o), tests.id('wi_' || o), 'tax_document',
            '\xdeadbeef'::bytea, tests.id('office_' || o) || '/tr-1.enc', '0000', 'W-2', 2026, 'client_link');
    insert into public.transit_records (id, office_id, purpose, payload)
    values (tests.id('trq_' || o), tests.id('office_' || o), 'quote_request', '\xcafe'::bytea);

    insert into public.commission_rules (id, office_id, carrier, line, rate_bps)
    values (tests.id('com_' || o), tests.id('office_' || o), 'Carrier A', 'commercial_auto', 1250);

    insert into public.activity (id, office_id, actor_kind, actor_user_id, action, work_item_id)
    values (tests.id('act_' || o), tests.id('office_' || o), 'staff', tests.id(o || '_owner'), 'work.created',
            tests.id('wi_' || o));

    insert into public.upload_links (id, office_id, work_item_id, token_hash, expires_at, created_by)
    values (tests.id('ul_' || o), tests.id('office_' || o), tests.id('wi_' || o), sha256(convert_to('token-' || o, 'UTF8')),
            now() + interval '14 days', tests.id(o || '_front_desk'));

    insert into public.storage_deletions (id, office_id, storage_path, reason)
    values (tests.id('sd_' || o), tests.id('office_' || o), tests.id('office_' || o) || '/old.enc', 'handed_off');
  end loop;

  -- Office C: no staff and no rows, so service_role can delete an office in the matrix.
  insert into public.offices (id, slug, name) values (tests.id('office_c'), 'office-c', 'Sample Office C');
end $$;

grant execute on all functions in schema tests to public;

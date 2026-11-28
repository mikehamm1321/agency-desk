-- Explicit access cases: office isolation, transit payloads, the append-only log, anon, connection tokens,
-- role escalation and cross-office references.
begin;
select tests.seed();

-- 1. Office A never sees office B, and B never sees A: for every staff user, every table, no row of the other office.
do $$
declare
  u text;
  t text;
  own uuid;
  n bigint;
  tables text[] := array['offices', 'staff', 'connections', 'work_items', 'work_refs', 'checklist_items',
                         'transit_records', 'commission_rules', 'activity', 'upload_links'];
begin
  for u in select x from tests.users() x where x <> 'stranger' loop
    own := tests.id(case when u like 'a\_%' then 'office_a' else 'office_b' end);
    perform tests.act_as(tests.id(u));
    foreach t in array tables loop
      n := tests.count(format('select 1 from public.%I where %I <> %L', t,
        case when t = 'offices' then 'id' else 'office_id' end, own));
      perform tests.act_as_postgres();
      perform tests.is(n, 0::bigint, format('%s sees no other office''s rows in %s', u, t));
      perform tests.act_as(tests.id(u));
    end loop;
    -- And sees its own office in the tables every role reads.
    n := tests.count(format('select 1 from public.work_items where office_id = %L', own));
    perform tests.act_as_postgres();
    perform tests.is(n, 2::bigint, format('%s sees its own work list', u));
  end loop;
end $$;

-- The stranger (signed in, no staff row) sees nothing anywhere.
select tests.act_as(tests.id('stranger'));
select tests.is(tests.count('select id from public.offices') + tests.count('select id from public.staff')
  + tests.count('select id from public.connections') + tests.count('select id from public.work_items')
  + tests.count('select id from public.work_refs') + tests.count('select id from public.checklist_items')
  + tests.count('select id from public.transit_records') + tests.count('select id from public.commission_rules')
  + tests.count('select id from public.activity') + tests.count('select id from public.upload_links'),
  0::bigint, 'a signed-in user with no staff row sees nothing');
select tests.act_as_postgres();

-- An inactive staff member is treated as no staff at all.
update public.staff set active = false where id = tests.id('staff_a_agent');
select tests.act_as(tests.id('a_agent'));
select tests.is(tests.count('select id from public.work_items'), 0::bigint, 'inactive staff see nothing');
select tests.is(tests.try($$insert into public.work_items (office_id, type, label)
  values (tests.id('office_a'), 'renewal', 'Sample')$$), 'denied', 'inactive staff cannot write');
select tests.act_as_postgres();
update public.staff set active = true where id = tests.id('staff_a_agent');

-- 2. Front desk never reads a transit payload; nobody reads it as a column; transit_payload() follows the roles.
do $$
declare u text;
begin
  for u in select * from tests.users() loop
    perform tests.act_as(tests.id(u));
    perform tests.is(tests.count('select payload from public.transit_records'), -1::bigint,
      format('%s cannot select transit payload', u));
    perform tests.is(tests.count('select storage_path from public.transit_records'), -1::bigint,
      format('%s cannot select transit storage_path', u));
    perform tests.is(tests.count('select * from public.transit_records'), -1::bigint,
      format('%s cannot select * from transit_records', u));
    perform tests.act_as_postgres();
  end loop;
end $$;

select tests.act_as(tests.id('a_front_desk'));
select tests.is(tests.try($$select * from public.transit_payload(tests.id('tr_a'))$$), 'denied',
  'front desk cannot open a tax document');
select tests.is(tests.try($$select * from public.transit_payload(tests.id('trq_a'))$$), 'denied',
  'front desk cannot open a quote request');
select tests.is(tests.try($$insert into public.transit_records (office_id, purpose, payload, source)
  values (tests.id('office_a'), 'tax_document', '\x00', 'front_desk')$$), 'ok', 'front desk can still upload');
select tests.act_as(tests.id('a_agent'));
select tests.is(tests.try($$select * from public.transit_payload(tests.id('tr_a'))$$), 'denied',
  'an agent cannot open a tax document');
select tests.is(tests.try($$select * from public.transit_payload(tests.id('trq_a'))$$), 'ok',
  'an agent can open a quote request');
select tests.is(tests.try($$update public.transit_records set expires_at = now() + interval '1 day'
  where id = tests.id('trq_a')$$), 'ok', 'an agent can change a quote request');
select tests.act_as(tests.id('a_preparer'));
select tests.is((select payload from public.transit_payload(tests.id('tr_a'))), '\xdeadbeef'::bytea,
  'a preparer opens a tax document');
select tests.act_as(tests.id('a_owner'));
select tests.is((select storage_path from public.transit_payload(tests.id('tr_a'))), tests.id('office_a') || '/tr-1.enc',
  'the owner opens a tax document');
select tests.act_as(tests.id('b_owner'));
select tests.is(tests.try($$select * from public.transit_payload(tests.id('tr_a'))$$), 'denied',
  'another office''s owner cannot open it');
select tests.act_as(tests.id('stranger'));
select tests.is(tests.try($$select * from public.transit_payload(tests.id('tr_a'))$$), 'denied',
  'a stranger cannot open it');
select tests.is(tests.try($$select * from public.transit_payload(gen_random_uuid())$$), 'denied',
  'an unknown id says the same as a forbidden one');
select tests.act_as_postgres();
select tests.is(
  (select count(*) from public.activity where action = 'transit.opened' and subject_id = tests.id('tr_a')
     and actor_user_id in (tests.id('a_preparer'), tests.id('a_owner'))),
  2::bigint, 'each payload opening is logged with who opened it');

-- 3. Activity cannot be edited or removed by anyone but service_role, and cannot be written as someone else.
do $$
declare u text;
begin
  for u in select * from tests.users() loop
    perform tests.act_as(tests.id(u));
    perform tests.is(tests.try(format($q$update public.activity set action = 'work.changed' where office_id = %L$q$,
      tests.id('office_a'))), 'denied', format('%s cannot update activity', u));
    perform tests.is(tests.try(format($q$delete from public.activity where office_id = %L$q$, tests.id('office_a'))),
      'denied', format('%s cannot delete activity', u));
    perform tests.is(tests.try('truncate public.activity'), 'denied', format('%s cannot truncate activity', u));
    perform tests.act_as_postgres();
  end loop;
end $$;
select tests.act_as(tests.id('a_agent'));
select tests.is(tests.try($$insert into public.activity (office_id, action, actor_user_id)
  values (tests.id('office_a'), 'work.viewed', tests.id('a_owner'))$$), 'denied', 'cannot log as another user');
select tests.is(tests.try($$insert into public.activity (office_id, action, actor_kind)
  values (tests.id('office_a'), 'work.viewed', 'system')$$), 'denied', 'cannot log as the system');
select tests.is(tests.try($$insert into public.activity (office_id, action, created_at)
  values (tests.id('office_a'), 'work.viewed', now() - interval '1 year')$$), 'denied', 'cannot backdate a log row');
select tests.is(tests.try($$insert into public.activity (office_id, action) values (tests.id('office_a'), 'work.viewed')$$),
  'ok', 'logs as itself');
insert into public.activity (office_id, action, work_item_id) values (tests.id('office_a'), 'work.opened', tests.id('wi_a'));
select tests.act_as_postgres();
select tests.ok(exists (select 1 from public.activity where action = 'work.opened'
  and actor_user_id = tests.id('a_agent') and actor_kind = 'staff' and created_at = now()),
  'a staff row records the user and the time from the server');
select tests.act_as_service();
select tests.is(tests.try($$delete from public.activity where id = tests.id('act_a')$$), 'ok',
  'service_role can remove activity (retention)');
select tests.act_as_postgres();

-- 4. Anon reads nothing and writes nothing, and cannot run the functions.
do $$
declare t text;
begin
  perform tests.act_as_anon();
  foreach t in array array['offices', 'staff', 'connections', 'work_items', 'work_refs', 'checklist_items',
                           'transit_records', 'commission_rules', 'activity', 'upload_links'] loop
    perform tests.is(tests.try(format('select id from public.%I', t)), 'denied', format('anon cannot read %s', t));
    perform tests.is(tests.try(format('select count(*) from public.%I', t)), 'denied', format('anon cannot count %s', t));
  end loop;
  perform tests.is(tests.try($q$select * from public.transit_payload(tests.id('tr_a'))$q$), 'denied',
    'anon cannot open a payload');
  perform tests.is(tests.try('select * from public.purge_expired_transit()'), 'denied', 'anon cannot purge');
  perform tests.is(tests.try($q$select app.is_member(tests.id('office_a'))$q$), 'denied', 'anon cannot call helpers');
  perform tests.act_as_postgres();
end $$;

-- 5. Connection tokens: unreadable by every staff role, the owner included; readable by service_role.
do $$
declare u text;
begin
  for u in select * from tests.users() loop
    perform tests.act_as(tests.id(u));
    perform tests.is(tests.count('select token_ciphertext from public.connections'), -1::bigint,
      format('%s cannot read connection tokens', u));
    perform tests.is(tests.try($q$update public.connections set token_ciphertext = '\x00'$q$), 'denied',
      format('%s cannot write connection tokens', u));
    perform tests.act_as_postgres();
  end loop;
end $$;
select tests.act_as_service();
select tests.is((select token_ciphertext from public.connections where id = tests.id('conn_a')), '\x0102030405'::bytea,
  'service_role reads the token');
select tests.act_as(tests.id('a_owner'));
select tests.is(tests.try($$update public.connections set status = 'active' where id = tests.id('conn_a')$$), 'denied',
  'the owner cannot mark a connection active (server code does)');
select tests.is(tests.try($$insert into public.connections (office_id, system, status)
  values (tests.id('office_a'), 'qqcatalyst', 'active')$$), 'denied', 'the owner cannot insert a status');
update public.connections set status = 'revoked' where id = tests.id('conn_a');
select tests.act_as_service();
select tests.is((select token_ciphertext from public.connections where id = tests.id('conn_a')), null::bytea,
  'disconnecting drops the token');
select tests.act_as_postgres();

-- 6. Role escalation.
select tests.act_as(tests.id('a_agent'));
select tests.is(tests.try($$update public.staff set role = 'owner' where user_id = tests.id('a_agent')$$), 'none',
  'an agent cannot make itself owner');
select tests.is(tests.try($$update public.staff set mfa_enrolled = true where user_id = tests.id('a_agent')$$), 'denied',
  'staff cannot mark their own MFA');
select tests.act_as(tests.id('a_owner'));
select tests.is(tests.try($$insert into public.staff (office_id, user_id, name, role)
  values (tests.id('office_b'), tests.id('a_owner'), 'Sneaky', 'owner')$$), 'denied',
  'an owner cannot add itself to another office');
select tests.is(tests.try($$update public.staff set role = 'front_desk' where office_id = tests.id('office_b')$$), 'none',
  'an owner cannot change another office''s staff');
select tests.is(tests.try($$update public.staff set office_id = tests.id('office_b') where id = tests.id('staff_a_agent')$$),
  'denied', 'staff cannot be moved between offices');
select tests.is(tests.try($$update public.work_items set office_id = tests.id('office_b') where id = tests.id('wi_a')$$),
  'denied', 'work cannot be moved between offices');
select tests.is(tests.try($$update public.work_items set type = 'agency_bill' where id = tests.id('wi_a')$$),
  'denied', 'a work item''s type is fixed');
select tests.is(tests.try($$update public.offices set slug = 'taken' where id = tests.id('office_a')$$),
  'denied', 'the owner cannot change the office slug');
select tests.is(tests.try($$update public.staff set role = 'preparer' where id = tests.id('staff_a_agent')$$), 'ok',
  'the owner changes a role');
select tests.act_as_postgres();

-- 7. Cross-office references are refused even within one's own office's rows.
select tests.act_as(tests.id('a_owner'));
select tests.is(tests.try($$insert into public.work_refs (office_id, work_item_id, system, kind, external_id)
  values (tests.id('office_a'), tests.id('wi_b'), 'btis', 'submission', 'SUB-9')$$), 'error:23503',
  'a ref cannot point at another office''s work item');
select tests.is(tests.try($$insert into public.checklist_items (office_id, work_item_id, expected)
  values (tests.id('office_a'), tests.id('wi_b'), 'W-2')$$), 'error:23503',
  'a checklist item cannot point at another office''s work item');
select tests.is(tests.try($$insert into public.transit_records (office_id, work_item_id, purpose, payload)
  values (tests.id('office_a'), tests.id('wi_b'), 'tax_document', '\x00')$$), 'error:23503',
  'a transit record cannot point at another office''s work item');
select tests.is(tests.try($$insert into public.upload_links (office_id, work_item_id, token_hash, expires_at)
  values (tests.id('office_a'), tests.id('wi_b'), sha256('\x02'::bytea), now() + interval '1 day')$$), 'error:23503',
  'an upload link cannot point at another office''s work item');
select tests.is(tests.try($$update public.work_items set assignee_id = tests.id('staff_b_agent') where id = tests.id('wi_a')$$),
  'error:23503', 'work cannot be assigned to another office''s staff');
select tests.act_as_postgres();

-- 8. Upload links: a revoked link stays revoked; uses are server code's.
select tests.act_as(tests.id('a_front_desk'));
select tests.is(tests.try($$update public.upload_links set uses = 0 where id = tests.id('ul_a')$$), 'denied',
  'staff cannot change link uses');
select tests.is(tests.count('select token_hash from public.upload_links'), -1::bigint, 'staff cannot read token hashes');
update public.upload_links set revoked = true where id = tests.id('ul_a');
select tests.is(tests.try($$update public.upload_links set revoked = false where id = tests.id('ul_a')$$), 'denied',
  'a revoked link cannot be revived');
select tests.act_as_postgres();

-- 10. Files: storage_path is set by server code only, always under the record's own office.
select tests.act_as(tests.id('a_front_desk'));
select tests.is(tests.try($$insert into public.transit_records (office_id, purpose, storage_path)
  values (tests.id('office_a'), 'tax_document', tests.id('office_b') || '/tr-1.enc')$$), 'denied',
  'front desk cannot set a file path');
select tests.is(tests.try($$insert into public.transit_records (office_id, purpose, storage_path)
  values (tests.id('office_a'), 'tax_document', tests.id('office_a') || '/mine.enc')$$), 'denied',
  'no staff role sets a file path, even its own office''s');
select tests.act_as(tests.id('a_preparer'));
select tests.is(tests.try($$update public.transit_records set storage_path = tests.id('office_b') || '/tr-1.enc'
  where id = tests.id('tr_a')$$), 'denied', 'a preparer cannot repoint a file');
select tests.act_as_service();
select tests.is(tests.try($$insert into public.transit_records (office_id, purpose, storage_path)
  values (tests.id('office_a'), 'tax_document', tests.id('office_b') || '/tr-1.enc')$$), 'error:23514',
  'even server code cannot file a record under another office''s path');
select tests.is(tests.try($$insert into public.transit_records (office_id, purpose, storage_path)
  values (tests.id('office_a'), 'tax_document', tests.id('office_a') || '/../' || tests.id('office_b') || '/x')$$),
  'error:23514', 'a path cannot climb out of its office');
select tests.is(tests.try($$insert into public.transit_records (office_id, purpose, storage_path)
  values (tests.id('office_a'), 'tax_document', 'x.enc')$$), 'error:23514', 'a path starts with its office id');
select tests.is(tests.try($$insert into public.transit_records (office_id, purpose, storage_path)
  values (tests.id('office_a'), 'tax_document', tests.id('office_a') || '/new.enc')$$), 'ok',
  'server code files a record under its own office');
select tests.is(tests.try($$insert into public.storage_deletions (office_id, storage_path, reason)
  values (tests.id('office_a'), tests.id('office_b') || '/x.enc', 'deleted')$$), 'error:23514',
  'a queued file deletion stays inside its office');
select tests.act_as_postgres();

-- 11. Deleting a transit record: never directly; through delete_transit with the same roles as opening it.
-- Each deletion is logged and its file queued in storage_deletions.
do $$
declare u text;
begin
  for u in select * from tests.users() loop
    perform tests.act_as(tests.id(u));
    perform tests.is(tests.try($q$delete from public.transit_records$q$), 'denied', format('%s cannot delete transit directly', u));
    perform tests.is(tests.count('select 1 from public.storage_deletions'), -1::bigint,
      format('%s cannot read storage_deletions', u));
    perform tests.act_as_postgres();
  end loop;
end $$;
select tests.act_as(tests.id('a_front_desk'));
select tests.is(tests.try($$select public.delete_transit(tests.id('tr_a'))$$), 'denied',
  'front desk cannot delete a tax document');
select tests.act_as(tests.id('a_agent'));
select tests.is(tests.try($$select public.delete_transit(tests.id('tr_a'))$$), 'denied',
  'an agent cannot delete a tax document');
select tests.act_as(tests.id('b_owner'));
select tests.is(tests.try($$select public.delete_transit(tests.id('tr_a'))$$), 'denied',
  'another office''s owner cannot delete it');
select tests.act_as(tests.id('a_preparer'), 'aal1');
select tests.is(tests.try($$select public.delete_transit(tests.id('tr_a'))$$), 'denied',
  'a preparer without two-step sign-in cannot delete it');
select tests.act_as(tests.id('a_preparer'));
select tests.is(tests.try($$select public.delete_transit(tests.id('tr_a'), 'expired')$$), 'error:22023',
  'staff cannot call a deletion a purge');
select tests.act_as(tests.id('a_agent'));
select public.delete_transit(tests.id('trq_a'), 'deleted');
select tests.act_as_postgres();
select tests.ok(not exists (select 1 from public.transit_records where id = tests.id('trq_a')),
  'an agent deletes a quote request');
select tests.ok(exists (select 1 from public.activity where action = 'transit.deleted' and subject_id = tests.id('trq_a')
  and actor_kind = 'staff' and actor_user_id = tests.id('a_agent')), 'the deletion is logged with who did it');
select tests.is((select count(*) from public.storage_deletions where storage_path like tests.id('office_a') || '/%'
  and reason <> 'handed_off'), 0::bigint, 'a record without a file queues no file deletion');
select tests.act_as(tests.id('a_preparer'));
select public.delete_transit(tests.id('tr_a'));
select tests.act_as_postgres();
select tests.is((select reason from public.storage_deletions where storage_path = tests.id('office_a') || '/tr-1.enc'),
  'handed_off', 'a handed-off document queues its file for deletion');
select tests.ok(exists (select 1 from public.activity where action = 'transit.deleted' and subject_id = tests.id('tr_a')
  and actor_user_id = tests.id('a_preparer')), 'the hand-off deletion is logged');
-- Server code deleting directly is still logged and queued.
select tests.act_as_service();
delete from public.transit_records where id = tests.id('tr_b');
select tests.act_as_postgres();
select tests.is((select reason from public.storage_deletions where storage_path = tests.id('office_b') || '/tr-1.enc'),
  'deleted', 'a direct server deletion queues its file');
select tests.ok(exists (select 1 from public.activity where action = 'transit.deleted' and subject_id = tests.id('tr_b')
  and actor_kind = 'system'), 'a direct server deletion is logged as the system');

-- 12. Two-step sign-in: a session with only a password (aal1) is no staff at all, whatever the role.
do $$
declare
  u text;
  t text;
  n bigint;
begin
  for u in select x from tests.users() x where x <> 'stranger' loop
    perform tests.act_as(tests.id(u), 'aal1');
    foreach t in array array['offices', 'staff', 'connections', 'work_items', 'work_refs', 'checklist_items',
                             'transit_records', 'commission_rules', 'activity', 'upload_links'] loop
      n := tests.count(format('select id from public.%I', t));
      perform tests.act_as_postgres();
      perform tests.is(n, 0::bigint, format('%s at aal1 sees nothing in %s', u, t));
      perform tests.act_as(tests.id(u), 'aal1');
    end loop;
    perform tests.is(tests.try(format($q$insert into public.work_items (office_id, type, label) values (%L, 'renewal', 'Sample')$q$,
      tests.id('office_' || left(u, 1)))), 'denied', format('%s at aal1 cannot write', u));
    perform tests.is(tests.try(format($q$select * from public.transit_payload(%L)$q$, tests.id('trq_b'))), 'denied',
      format('%s at aal1 cannot open a payload', u));
    perform tests.act_as_postgres();
  end loop;
end $$;
-- A token with no aal claim at all is treated the same.
select set_config('request.jwt.claims', json_build_object('sub', tests.id('a_owner'), 'role', 'authenticated')::text, true);
select set_config('role', 'authenticated', true);
select tests.is(tests.count('select id from public.work_items'), 0::bigint, 'a session without an aal claim sees nothing');
select tests.act_as_postgres();

-- 13. checked_by and checked_at are stamped by the database, never set by staff.
select tests.act_as(tests.id('a_preparer'));
select tests.is(tests.try($$update public.transit_records set checked_by = tests.id('staff_a_owner')
  where id = tests.id('tr_b')$$), 'denied', 'staff cannot set checked_by');
select tests.is(tests.try($$update public.transit_records set checked_at = now() - interval '1 day'
  where purpose = 'tax_document'$$), 'denied', 'staff cannot set checked_at');
select tests.act_as_postgres();
insert into public.transit_records (id, office_id, purpose, payload) values (tests.id('tr_check'), tests.id('office_a'),
  'tax_document', '\x00');
select tests.act_as(tests.id('a_preparer'));
update public.transit_records set doc_status = 'checked' where id = tests.id('tr_check');
select tests.act_as_postgres();
select tests.is((select checked_by from public.transit_records where id = tests.id('tr_check')), tests.id('staff_a_preparer'),
  'checking stamps the caller''s staff id');
select tests.is((select checked_at from public.transit_records where id = tests.id('tr_check')), now(),
  'checking stamps the time');
select tests.act_as(tests.id('a_owner'));
update public.transit_records set doc_status = 'needs_check' where id = tests.id('tr_check');
select tests.act_as_postgres();
select tests.is((select checked_by from public.transit_records where id = tests.id('tr_check')), null::uuid,
  'sending it back clears the stamp');

-- 14. Actions starting 'transit.' or 'system.' come only from the database's own functions.
select tests.act_as(tests.id('a_owner'));
select tests.is(tests.try($$insert into public.activity (office_id, action) values (tests.id('office_a'), 'transit.purged')$$),
  'denied', 'staff cannot forge a transit action');
select tests.is(tests.try($$insert into public.activity (office_id, action) values (tests.id('office_a'), 'system.login')$$),
  'denied', 'staff cannot forge a system action');
select tests.is(tests.try($$insert into public.activity (office_id, action) values (tests.id('office_a'), 'transit_note.added')$$),
  'ok', 'other actions are fine');

-- 15. Clients do not choose row ids; connections only to systems with a login (ConnectionSystem).
select tests.is(tests.try($$insert into public.work_items (id, office_id, type, label)
  values (gen_random_uuid(), tests.id('office_a'), 'renewal', 'Sample')$$), 'denied', 'work item ids come from the database');
select tests.is(tests.try($$insert into public.work_refs (id, office_id, work_item_id, system, kind, external_id)
  values (gen_random_uuid(), tests.id('office_a'), tests.id('wi_a'), 'btis', 'submission', 'S-1')$$), 'denied',
  'ref ids come from the database');
select tests.is(tests.try($$insert into public.checklist_items (id, office_id, work_item_id, expected)
  values (gen_random_uuid(), tests.id('office_a'), tests.id('wi_a'), 'W-2')$$), 'denied',
  'checklist ids come from the database');
select tests.is(tests.try($$insert into public.connections (office_id, system) values (tests.id('office_a'), 'btis')$$),
  'error:23514', 'BTIS gets no connection');
select tests.is(tests.try($$insert into public.connections (office_id, system) values (tests.id('office_a'), 'crosslink')$$),
  'error:23514', 'CrossLink gets no connection');
select tests.is(tests.try($$insert into public.connections (office_id, system) values (tests.id('office_a'), 'quoting')$$),
  'ok', 'a quoting API gets a connection');
select tests.act_as_postgres();

-- 9. A work item or office cannot be deleted while transit records hang off it; once they are handed off, the
-- work item takes its refs, checklist and links with it.
insert into public.transit_records (id, office_id, work_item_id, purpose, payload)
values (tests.id('tr_hold'), tests.id('office_a'), tests.id('wi_a'), 'tax_document', '\x00');
select tests.act_as_service();
select tests.is(tests.try($$delete from public.work_items where id = tests.id('wi_a')$$), 'error:23503',
  'a work item with a transit record cannot be deleted');
select tests.is(tests.try($$delete from public.offices where id = tests.id('office_a')$$), 'error:23503',
  'an office with transit records or activity cannot be deleted');
select tests.act_as(tests.id('a_preparer'));
select public.delete_transit(tests.id('tr_hold'));
select tests.act_as_service();
delete from public.work_items where id = tests.id('wi_a');
select tests.act_as_postgres();
select tests.is((select count(*) from public.work_refs where work_item_id = tests.id('wi_a'))
  + (select count(*) from public.checklist_items where work_item_id = tests.id('wi_a'))
  + (select count(*) from public.upload_links where work_item_id = tests.id('wi_a')), 0::bigint,
  'refs, checklist and links go with their work item');

-- An office with only activity left still cannot be deleted (the log outlives the work list).
insert into public.offices (id, slug, name) values (tests.id('office_d'), 'office-d', 'Sample Office D');
insert into public.activity (office_id, action) values (tests.id('office_d'), 'system.created');
select tests.act_as_service();
select tests.is(tests.try($$delete from public.offices where id = tests.id('office_d')$$), 'error:23503',
  'activity keeps its office');
select tests.act_as_postgres();

rollback;

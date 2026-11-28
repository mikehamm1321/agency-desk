-- Transit expiry: no record can be kept longer than TRANSIT_MAX_DAYS[purpose] (tax_document 7, quote_request 3,
-- email_attachment 1), and purge_expired_transit() removes expired records, logs each one and returns the storage
-- paths whose files must be deleted.
begin;
select tests.seed();

-- 1. Expiry beyond the purpose's maximum cannot be inserted; exactly the maximum can.
select tests.is(tests.try($$insert into public.transit_records (office_id, purpose, payload, expires_at)
  values (tests.id('office_a'), 'tax_document', '\x00', now() + interval '7 days 1 second')$$), 'error:23514',
  'a tax document cannot be kept past 7 days');
select tests.is(tests.try($$insert into public.transit_records (office_id, purpose, payload, expires_at)
  values (tests.id('office_a'), 'tax_document', '\x00', now() + interval '7 days')$$), 'ok',
  'a tax document can be kept 7 days');
select tests.is(tests.try($$insert into public.transit_records (office_id, purpose, payload, expires_at)
  values (tests.id('office_a'), 'quote_request', '\x00', now() + interval '3 days 1 second')$$), 'error:23514',
  'a quote request cannot be kept past 3 days');
select tests.is(tests.try($$insert into public.transit_records (office_id, purpose, payload, expires_at)
  values (tests.id('office_a'), 'quote_request', '\x00', now() + interval '3 days')$$), 'ok',
  'a quote request can be kept 3 days');
select tests.is(tests.try($$insert into public.transit_records (office_id, purpose, payload, expires_at)
  values (tests.id('office_a'), 'email_attachment', '\x00', now() + interval '1 day 1 second')$$), 'error:23514',
  'an email attachment cannot be kept past 1 day');
select tests.is(tests.try($$insert into public.transit_records (office_id, purpose, payload, expires_at)
  values (tests.id('office_a'), 'email_attachment', '\x00', now() + interval '1 day')$$), 'ok',
  'an email attachment can be kept 1 day');
select tests.is(tests.try($$insert into public.transit_records (office_id, purpose, payload, expires_at)
  values (tests.id('office_a'), 'tax_document', '\x00', now() - interval '1 second')$$), 'error:23514',
  'expiry is after creation');
select tests.is(tests.try($$insert into public.transit_records (office_id, purpose, payload, expires_at)
  values (tests.id('office_a'), 'other', '\x00', now() + interval '1 hour')$$), 'error:23514',
  'purpose is one of the contract''s TransitPurpose values');

-- 2. Without an expiry, a record gets its purpose's maximum.
insert into public.transit_records (id, office_id, purpose, payload)
values (tests.id('tr_default_tax'), tests.id('office_a'), 'tax_document', '\x00'),
       (tests.id('tr_default_quote'), tests.id('office_a'), 'quote_request', '\x00'),
       (tests.id('tr_default_mail'), tests.id('office_a'), 'email_attachment', '\x00');
select tests.is((select expires_at - created_at from public.transit_records where id = tests.id('tr_default_tax')),
  interval '7 days', 'default expiry of a tax document is 7 days');
select tests.is((select expires_at - created_at from public.transit_records where id = tests.id('tr_default_quote')),
  interval '3 days', 'default expiry of a quote request is 3 days');
select tests.is((select expires_at - created_at from public.transit_records where id = tests.id('tr_default_mail')),
  interval '1 day', 'default expiry of an email attachment is 1 day');
select tests.is((select doc_status from public.transit_records where id = tests.id('tr_default_tax')), 'uploaded',
  'a new tax document starts as uploaded');

-- 3. Staff cannot stretch an expiry, or the creation time it is measured from.
select tests.act_as(tests.id('a_preparer'));
select tests.is(tests.try($$update public.transit_records set expires_at = now() + interval '8 days'
  where id = tests.id('tr_a')$$), 'error:23514', 'a preparer cannot extend past the maximum');
select tests.is(tests.try($$update public.transit_records set created_at = now() + interval '30 days'
  where id = tests.id('tr_a')$$), 'denied', 'a preparer cannot move the creation time');
select tests.is(tests.try($$insert into public.transit_records (office_id, purpose, payload, created_at, expires_at)
  values (tests.id('office_a'), 'tax_document', '\x00', now() + interval '30 days', now() + interval '31 days')$$),
  'denied', 'staff cannot set the creation time');
select tests.act_as_postgres();

-- 4. Purge: expired records go (with one activity row each), live ones stay, the storage paths come back.
insert into public.transit_records (id, office_id, work_item_id, purpose, storage_path, created_at, expires_at)
values (tests.id('tr_old_a'), tests.id('office_a'), tests.id('wi_a'), 'tax_document', tests.id('office_a') || '/old.enc',
        now() - interval '8 days', now() - interval '1 day'),
       (tests.id('tr_old_b'), tests.id('office_b'), null, 'email_attachment', tests.id('office_b') || '/mail.enc',
        now() - interval '2 days', now() - interval '1 day');
insert into public.transit_records (id, office_id, purpose, payload, created_at, expires_at)
values (tests.id('tr_old_nofile'), tests.id('office_b'), 'quote_request', '\x00',
        now() - interval '4 days', now() - interval '1 day');

-- An expired record is already closed to everyone before the purge runs.
select tests.act_as(tests.id('a_owner'));
select tests.is(tests.try($$select * from public.transit_payload(tests.id('tr_old_a'))$$), 'denied',
  'an expired record cannot be opened');
select tests.act_as_postgres();

-- Only service_role can run the purge.
select tests.act_as(tests.id('a_owner'));
select tests.is(tests.try('select * from public.purge_expired_transit()'), 'denied', 'the owner cannot run the purge');
select tests.act_as_postgres();

select tests.act_as_service();
create temp table purged as select * from public.purge_expired_transit() as p(storage_path);
select tests.act_as_postgres();

select tests.is((select string_agg(storage_path, ',' order by storage_path) from purged),
  (select string_agg(p, ',' order by p) from unnest(array[tests.id('office_a') || '/old.enc',
     tests.id('office_b') || '/mail.enc']) p),
  'the purge returns the storage paths of expired records');
select tests.is(
  (select string_agg(storage_path, ',' order by storage_path) from public.storage_deletions where reason = 'expired'),
  (select string_agg(p, ',' order by p) from unnest(array[tests.id('office_a') || '/old.enc',
     tests.id('office_b') || '/mail.enc']) p),
  'the purge queues each expired file in storage_deletions');
select tests.is((select count(*) from public.transit_records
  where id in (tests.id('tr_old_a'), tests.id('tr_old_b'), tests.id('tr_old_nofile'))), 0::bigint,
  'expired records are gone');
select tests.is((select count(*) from public.transit_records where expires_at <= now()), 0::bigint,
  'no expired record is left');
select tests.is((select count(*) from public.transit_records
  where id in (tests.id('tr_a'), tests.id('trq_a'), tests.id('tr_default_tax'))), 3::bigint,
  'records still within their expiry stay');
select tests.is(
  (select string_agg(subject_id::text, ',' order by subject_id::text) from public.activity
   where action = 'transit.purged' and actor_kind = 'system' and actor_user_id is null
     and subject_table = 'transit_records'),
  (select string_agg(x::text, ',' order by x::text)
   from unnest(array[tests.id('tr_old_a'), tests.id('tr_old_b'), tests.id('tr_old_nofile')]) x),
  'each purged record has a system activity row');
select tests.is((select office_id from public.activity where subject_id = tests.id('tr_old_b')), tests.id('office_b'),
  'the purge row belongs to the record''s office');
select tests.is((select work_item_id from public.activity where subject_id = tests.id('tr_old_a')), tests.id('wi_a'),
  'the purge row keeps the work item reference');

-- Office A's staff see their own purge row and not office B's.
select tests.act_as(tests.id('a_owner'));
select tests.is(tests.count($$select 1 from public.activity where action = 'transit.purged'$$), 1::bigint,
  'office A sees only its own purge rows');
select tests.act_as_postgres();

-- 5. Upload links live at most UPLOAD_LINK_MAX_DAYS (120) and allow 1 to 500 uses (default 50).
select tests.act_as(tests.id('a_front_desk'));
select tests.is(tests.try($$insert into public.upload_links (office_id, work_item_id, token_hash, expires_at)
  values (tests.id('office_a'), tests.id('wi_a'), sha256('\x10'::bytea), now() + interval '120 days 1 second')$$),
  'error:23514', 'an upload link cannot live past 120 days');
select tests.is(tests.try($$insert into public.upload_links (office_id, work_item_id, token_hash, expires_at)
  values (tests.id('office_a'), tests.id('wi_a'), sha256('\x11'::bytea), 'infinity')$$),
  'error:23514', 'an upload link never lives forever');
select tests.is(tests.try($$insert into public.upload_links (office_id, work_item_id, token_hash, expires_at)
  values (tests.id('office_a'), tests.id('wi_a'), sha256('\x12'::bytea), now() + interval '120 days')$$),
  'ok', 'an upload link can live 120 days');
select tests.is(tests.try($$insert into public.upload_links (office_id, work_item_id, token_hash, expires_at, max_uses)
  values (tests.id('office_a'), tests.id('wi_a'), sha256('\x13'::bytea), now() + interval '1 day', 501)$$),
  'error:23514', 'at most 500 uses');
select tests.is(tests.try($$insert into public.upload_links (office_id, work_item_id, token_hash, expires_at, max_uses)
  values (tests.id('office_a'), tests.id('wi_a'), sha256('\x14'::bytea), now() + interval '1 day', 0)$$),
  'error:23514', 'at least 1 use');
select tests.is(tests.try($$insert into public.upload_links (office_id, work_item_id, token_hash, expires_at, max_uses)
  values (tests.id('office_a'), tests.id('wi_a'), sha256('\x15'::bytea), now() + interval '1 day', null)$$),
  'error:23502', 'max_uses is required');
select tests.act_as_postgres();
select tests.is((select max_uses from public.upload_links where id = tests.id('ul_a')), 50, 'max_uses defaults to 50');
select tests.act_as_service();
select tests.is(tests.try($$update public.upload_links set uses = 51 where id = tests.id('ul_a')$$), 'error:23514',
  'uses never pass max_uses');
select tests.act_as_postgres();

-- A second run finds nothing.
select tests.act_as_service();
select tests.is((select count(*) from public.purge_expired_transit()), 0::bigint, 'a second purge finds nothing');
select tests.act_as_postgres();

rollback;

-- No copies: no table may have a column that could hold a client, policy or tax record, an email body, a tax amount
-- or a full tax ID number (transit_records holds them only encrypted and only while they move).
-- Guard 1: an exact allowlist of every column (schema, table, column, type) in every schema we own; a new or changed
-- column fails here until it is reviewed and added. Guard 2: forbidden column names and types, as a second net.
begin;

-- Guard 1: the reviewed columns. Types are pg udt names (_text is text[]).
create function tests.column_allowlist() returns table (col text)
language sql immutable as $$
  select 'public.' || t || '.' || split_part(c, ' ', 1) || ' ' || split_part(c, ' ', 2)
  from (values
    ('offices', 'id uuid,slug text,name text,languages _text,work_retention_months int4,activity_retention_months int4,'
      || 'settings jsonb,created_at timestamptz,updated_at timestamptz'),
    ('staff', 'id uuid,office_id uuid,user_id uuid,name text,role text,mfa_enrolled bool,active bool,'
      || 'created_at timestamptz,updated_at timestamptz'),
    ('connections', 'id uuid,office_id uuid,system text,token_ciphertext bytea,scopes _text,status text,'
      || 'last_sync_at timestamptz,created_at timestamptz,updated_at timestamptz'),
    ('work_items', 'id uuid,office_id uuid,type text,status text,label text,language text,due_on date,'
      || 'assignee_id uuid,next_step text,amount_due_cents int8,created_at timestamptz,updated_at timestamptz,'
      || 'closed_at timestamptz,topic text'),
    ('work_refs', 'id uuid,office_id uuid,work_item_id uuid,system text,kind text,external_id text,url text,'
      || 'created_at timestamptz,updated_at timestamptz'),
    ('checklist_items', 'id uuid,office_id uuid,work_item_id uuid,expected text,from_name text,status text,'
      || 'created_at timestamptz,updated_at timestamptz'),
    ('commission_rules', 'id uuid,office_id uuid,carrier text,line text,rate_bps int4,effective_on date,ends_on date,'
      || 'created_at timestamptz,updated_at timestamptz'),
    ('activity', 'id uuid,office_id uuid,created_at timestamptz,actor_kind text,actor_user_id uuid,action text,'
      || 'work_item_id uuid,subject_table text,subject_id uuid,ref_system text,ref_external_id text'),
    ('transit_records', 'id uuid,office_id uuid,work_item_id uuid,purpose text,payload bytea,storage_path text,'
      || 'tin_last4 text,doc_status text,form_type text,tax_year int4,source text,handoff_route text,flags jsonb,'
      || 'checked_by uuid,checked_at timestamptz,created_at timestamptz,updated_at timestamptz,expires_at timestamptz'),
    ('storage_deletions', 'id uuid,office_id uuid,storage_path text,reason text,requested_at timestamptz,'
      || 'done_at timestamptz'),
    ('upload_links', 'id uuid,office_id uuid,work_item_id uuid,token_hash bytea,language text,expires_at timestamptz,'
      || 'revoked bool,uses int4,max_uses int4,created_by uuid,created_at timestamptz,updated_at timestamptz')
  ) as l(t, cols), unnest(string_to_array(cols, ',')) c
$$;

-- Every column in every schema we own (tables, views, materialized views, foreign tables).
create function tests.schema_columns() returns table (col text)
language sql stable as $$
  select c.table_schema || '.' || c.table_name || '.' || c.column_name || ' ' || c.udt_name
  from information_schema.columns c
  join pg_class t on t.relname = c.table_name
  join pg_namespace n on n.oid = t.relnamespace and n.nspname = c.table_schema
  where t.relkind in ('r', 'p', 'v', 'm', 'f')
    and c.table_schema not in ('pg_catalog', 'information_schema', 'auth', 'tests')
    and c.table_schema !~ '^pg_'
$$;

-- Differences: '+' a column that is not on the list, '-' a listed column that is gone or changed.
create function tests.column_drift() returns setof text
language sql stable as $$
  (select '+' || col from tests.schema_columns() except select '+' || col from tests.column_allowlist())
  union all
  (select '-' || col from tests.column_allowlist() except select '-' || col from tests.schema_columns())
  order by 1
$$;

select tests.is((select string_agg(d, ', ') from tests.column_drift() d), null,
  'every column in the schema is on the reviewed allowlist, with its type');

-- Guard 1 catches a new column, a changed type, and a table in another schema.
savepoint drift;
alter table public.work_items add column notes text;
alter table public.checklist_items alter column status type varchar(20);
create schema meta_drift;
create table meta_drift.copy (id uuid);
select tests.is((select string_agg(d, ', ') from tests.column_drift() d),
  '+meta_drift.copy.id uuid, +public.checklist_items.status varchar, +public.work_items.notes text, '
  || '-public.checklist_items.status text',
  'the allowlist reports new columns, changed types and other schemas');
rollback to savepoint drift;

-- Guard 2: forbidden names and types, outside transit_records.
create function tests.copy_columns() returns table (col text, why text)
language sql stable as $$
  with cols as (
    select c.table_schema, c.table_name, c.column_name, lower(c.column_name) as name, c.data_type, c.udt_name
    from information_schema.columns c
    join pg_class t on t.relname = c.table_name
    join pg_namespace n on n.oid = t.relnamespace and n.nspname = c.table_schema
    where t.relkind in ('r', 'p', 'v', 'm', 'f')
      and c.table_schema not in ('pg_catalog', 'information_schema', 'auth', 'tests')
      and c.table_schema !~ '^pg_'
      and not (c.table_schema = 'public' and c.table_name = 'transit_records')
  ), named as (
    select table_schema || '.' || table_name || '.' || column_name as col, 'name' as why, *
    from cols
    where (
        -- Substrings that never belong on the work list.
        name ~ '(ssn|social_security|dob|birth|premium|wage|salary|income|refund|amount|body|content|html|policy_data|payload|attachment)'
        -- Tax IDs as a word start: tin, tins, tin_full, ein, itin (but not "settings").
        or name ~ '(^|_)(tin|tins|ein|itin|taxpayer_id|tax_id)'
      )
      and not (table_schema = 'public' and table_name = 'work_items' and column_name = 'amount_due_cents')
      and not (table_schema = 'public' and table_name = 'commission_rules' and name ~ 'rate')
  ), typed as (
    select table_schema || '.' || table_name || '.' || column_name as col, 'type ' || udt_name as why, *
    from cols
    where udt_name in ('json', 'jsonb', 'bytea', 'xml', 'hstore', '_json', '_jsonb', '_bytea')
      and (table_schema || '.' || table_name || '.' || column_name) not in (
        'public.offices.settings',            -- office settings: carriers, lines, rates, branding
        'public.connections.token_ciphertext', -- encrypted OAuth token
        'public.upload_links.token_hash'       -- SHA-256 of an upload token
      )
  )
  select col, why from named
  union all
  select col, why from typed
  order by 1
$$;

select tests.is(
  (select string_agg(col || ' (' || why || ')', ', ') from tests.copy_columns()), null,
  'no table outside transit_records can hold a copy of a record, a body, an amount or a tax ID');

-- The check itself: it catches each kind of column it is meant to, and not "settings" or "tin_last4"-free names.
savepoint meta;
create table public.meta_copies (
  id uuid, office_id uuid, settings text, sorting text,
  ssn text, client_dob date, annual_premium bigint, wages_cents bigint, tax_amount bigint, email_body text,
  page_content text, policy_data text, tin text, payer_ein text, tin_last4 text, extra jsonb, file bytea
);
select tests.is(
  (select string_agg(split_part(col, '.', 3), ',' order by split_part(col, '.', 3)) from tests.copy_columns()),
  'annual_premium,client_dob,email_body,extra,file,page_content,payer_ein,policy_data,ssn,tax_amount,tin,tin_last4,wages_cents',
  'the no-copies check reports every forbidden column, including tin_last4 outside transit_records');
rollback to savepoint meta;

-- A view or a table in another schema is checked too.
savepoint meta2;
create schema meta_other;
create table meta_other.notes (body text);
select tests.is((select string_agg(col, ',') from tests.copy_columns()), 'meta_other.notes.body',
  'the no-copies check covers every schema');
rollback to savepoint meta2;

-- tin_last4 exists only on transit_records, as exactly four digits.
select tests.is(
  (select string_agg(table_name, ',') from information_schema.columns
   where table_schema = 'public' and column_name = 'tin_last4'),
  'transit_records', 'tin_last4 is only on transit_records');

-- The work list columns that are free text all refuse a full tax ID.
savepoint guards;
select tests.seed();
select tests.is(tests.try($$insert into public.work_items (office_id, type, label)
  values (tests.id('office_a'), 'renewal', 'Sample 123-45-6789')$$), 'error:23514', 'label refuses an SSN');
select tests.is(tests.try($$insert into public.work_items (office_id, type, label)
  values (tests.id('office_a'), 'renewal', 'Sample 123456789')$$), 'error:23514', 'label refuses an SSN without dashes');
select tests.is(tests.try($$insert into public.work_items (office_id, type, label, next_step)
  values (tests.id('office_a'), 'renewal', 'Sample', 'EIN 12-3456789')$$), 'error:23514', 'next_step refuses an EIN');
select tests.is(tests.try($$insert into public.work_items (office_id, type, label, next_step)
  values (tests.id('office_a'), 'renewal', 'Sample', 'Call 831-555-0100')$$), 'ok', 'next_step allows a phone number');
select tests.is(tests.try($$insert into public.checklist_items (office_id, work_item_id, expected, from_name)
  values (tests.id('office_a'), tests.id('wi_a'), 'W-2', 'Employer 98-7654321')$$), 'error:23514',
  'checklist from_name refuses an EIN');
select tests.is(tests.try($$insert into public.checklist_items (office_id, work_item_id, expected)
  values (tests.id('office_a'), tests.id('wi_a'), '123 45 6789')$$), 'error:23514', 'checklist expected refuses an SSN');
select tests.is(tests.try($$update public.staff set name = 'Sample 123-45-6789'
  where id = tests.id('staff_a_agent')$$), 'error:23514', 'staff name refuses an SSN');

-- The tax-ID guard itself (app.no_tax_id): any one non-digit between 3-2-4 groups, nine digits alone, EINs.
do $$
declare
  bad text[] := array['123-45-6789', '123.45.6789', '123/45/6789', '123 45 6789', '123_45_6789', '123a45b6789',
                      '123-456789', '12345-6789', 'x123456789y', 'id:123456789', '12-3456789', '12 3456789',
                      '12.3456789', 'SSN 123-45-6789 on file'];
  good text[] := array['Call 831-555-0100', '(831) 555-0100', '2026-11-28', 'POL-12345678', 'Sample Client',
                       '1234567890', '+18315550100', 'W-2', '1099-NEC', 'Box 12a', '12345678'];
  t text;
begin
  foreach t in array bad loop
    perform tests.ok(not app.no_tax_id(t), format('no_tax_id refuses %s', t));
  end loop;
  foreach t in array good loop
    perform tests.ok(app.no_tax_id(t), format('no_tax_id allows %s', t));
  end loop;
end $$;

-- References and commission rules refuse a tax ID too.
select tests.is(tests.try($$insert into public.work_refs (office_id, work_item_id, system, kind, external_id)
  values (tests.id('office_a'), tests.id('wi_a'), 'crosslink', 'return', '123-45-6789')$$), 'error:23514',
  'work_refs.external_id refuses an SSN');
select tests.is(tests.try($$insert into public.work_refs (office_id, work_item_id, system, kind, external_id, url)
  values (tests.id('office_a'), tests.id('wi_a'), 'crosslink', 'return', 'CL-9', 'https://example.test/?ssn=123456789')$$),
  'error:23514', 'work_refs.url refuses an SSN');
select tests.is(tests.try($$update public.work_refs set url = 'https://example.test/r/12-3456789'
  where id = tests.id('ref_a')$$), 'error:23514', 'work_refs.url refuses an EIN on update');
select tests.is(tests.try($$insert into public.activity (office_id, action, ref_system, ref_external_id)
  values (tests.id('office_a'), 'work.viewed', 'email', 'msg 123.45.6789')$$), 'error:23514',
  'activity.ref_external_id refuses an SSN');
select tests.is(tests.try($$insert into public.commission_rules (office_id, carrier, rate_bps)
  values (tests.id('office_a'), 'Carrier 98-7654321', 1000)$$), 'error:23514', 'commission_rules.carrier refuses an EIN');
select tests.is(tests.try($$insert into public.commission_rules (office_id, carrier, line, rate_bps)
  values (tests.id('office_a'), 'Carrier B', '123 45 6789', 1000)$$), 'error:23514', 'commission_rules.line refuses an SSN');

-- Office settings: known top-level keys only, nothing shaped like a tax ID anywhere inside.
select tests.is(tests.try($$update public.offices set settings = '{"carriers": ["A"], "lines": ["auto"], "rates": {},
  "branding": {}, "languages": ["en"], "retention": {}, "tax_software": "crosslink", "fill_route": "sheet",
  "timezone": "America/Los_Angeles"}' where id = tests.id('office_a')$$), 'ok', 'settings take the known keys');
select tests.is(tests.try($$update public.offices set settings = '{"clients": [{"name": "Sample"}]}'
  where id = tests.id('office_a')$$), 'error:23514', 'settings refuse an unknown key');
select tests.is(tests.try($$update public.offices set settings = '{"branding": {"note": "EIN 12-3456789"}}'
  where id = tests.id('office_a')$$), 'error:23514', 'settings refuse an EIN nested anywhere');
select tests.is(tests.try($$update public.offices set settings = '{"rates": {"x": 123456789}}'
  where id = tests.id('office_a')$$), 'error:23514', 'settings refuse a nine-digit number');
select tests.is(tests.try($$update public.offices set settings = '["carriers"]' where id = tests.id('office_a')$$),
  'error:23514', 'settings are an object');

-- Amounts: only agency bills carry one, and only the agency's own amount due.
select tests.is(tests.try($$insert into public.work_items (office_id, type, label, amount_due_cents)
  values (tests.id('office_a'), 'renewal', 'Sample', 100)$$), 'error:23514', 'amount_due_cents only on agency_bill');
select tests.is(tests.try($$insert into public.work_items (office_id, type, label, amount_due_cents)
  values (tests.id('office_a'), 'tax_season', 'Sample', 100)$$), 'error:23514', 'no amount on a tax season');
select tests.is(tests.try($$insert into public.work_items (office_id, type, label, amount_due_cents)
  values (tests.id('office_a'), 'agency_bill', 'Sample', 100)$$), 'ok', 'agency_bill takes an amount due');
select tests.is(tests.try($$insert into public.work_items (office_id, type, label, amount_due_cents)
  values (tests.id('office_a'), 'agency_bill', 'Sample', 9007199254740992)$$), 'error:23514',
  'amount_due_cents stays within a safe integer');
select tests.is(tests.try($$insert into public.work_items (office_id, type, label)
  values (tests.id('office_a'), 'renewal', repeat('x', 121))$$), 'error:23514', 'label is at most 120 characters');
select tests.is(tests.try($$insert into public.work_items (office_id, type, label)
  values (tests.id('office_a'), 'renewal', repeat('x', 120))$$), 'ok', 'label of 120 characters is fine');
select tests.is(tests.try($$insert into public.work_items (office_id, type, label)
  values (tests.id('office_a'), 'renewal', '')$$), 'error:23514', 'label is not empty');

-- Transit: tin_last4 is four digits, flags hold flag names only.
select tests.is(tests.try($$insert into public.transit_records (office_id, purpose, payload, tin_last4)
  values (tests.id('office_a'), 'tax_document', '\x00', '123456789')$$), 'error:23514', 'tin_last4 refuses a full number');
select tests.is(tests.try($$insert into public.transit_records (office_id, purpose, payload, tin_last4)
  values (tests.id('office_a'), 'quote_request', '\x00', '6789')$$), 'error:23514', 'tin_last4 only on tax documents');
select tests.is(tests.try($$insert into public.transit_records (office_id, purpose, payload, flags)
  values (tests.id('office_a'), 'tax_document', '\x00', '{"box1": ["reads_disagree", "unreadable"]}')$$), 'ok',
  'flags take field keys and FieldFlag names');
select tests.is(tests.try($$insert into public.transit_records (office_id, purpose, payload, flags)
  values (tests.id('office_a'), 'tax_document', '\x00', '{"box1": ["52000.00"]}')$$), 'error:23514',
  'flags refuse a value');
select tests.is(tests.try($$insert into public.transit_records (office_id, purpose, payload, flags)
  values (tests.id('office_a'), 'tax_document', '\x00', '{"box1": "52000.00"}')$$), 'error:23514',
  'flags refuse a value in place of a list');
select tests.is(tests.try($$insert into public.transit_records (office_id, purpose, payload, flags)
  values (tests.id('office_a'), 'tax_document', '\x00', '["unreadable"]')$$), 'error:23514', 'flags are an object');
select tests.is(tests.try($$insert into public.transit_records (office_id, purpose)
  values (tests.id('office_a'), 'tax_document')$$), 'error:23514', 'a transit record has a payload or a file');
-- Flag keys: reader field keys only (letters and digits, one optional dot), no run of three digits, no tax ID.
do $$
declare
  good text[] := array['box1', 'box12', 'box2bTotal', 'employerEin', 'states.stateId', 'box12.amount'];
  bad text[] := array['Box1', '1box', 'box_1', 'box 1', 'a.b.c', 'box123', 'x123456789', 'box12-34', 'states.',
                      'employer.12-3456789', repeat('a', 61)];
  k text;
begin
  foreach k in array good loop
    perform tests.ok(app.valid_field_flags(jsonb_build_object(k, jsonb_build_array('unreadable'))),
      format('flag key %s is allowed', k));
  end loop;
  foreach k in array bad loop
    perform tests.ok(not app.valid_field_flags(jsonb_build_object(k, jsonb_build_array('unreadable'))),
      format('flag key %s is refused', k));
  end loop;
end $$;
select tests.is(tests.try($$insert into public.transit_records (office_id, purpose, payload, flags)
  values (tests.id('office_a'), 'tax_document', '\x00', '{"x123456789": ["unreadable"]}')$$), 'error:23514',
  'a transit record refuses a flag key holding a number');
rollback to savepoint guards;

rollback;

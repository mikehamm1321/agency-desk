-- Every table has row-level security enabled and forced; the schema holds exactly the planned tables; anon has no
-- privilege on anything; every policy is for authenticated only; every security definer function pins search_path.
begin;

-- Tables without enabled and forced RLS, in every schema we own (not the Supabase shim's auth or the test helpers).
create function tests.tables_without_forced_rls() returns setof text
language sql stable as $$
  select n.nspname || '.' || c.relname
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p')
    and n.nspname not in ('pg_catalog', 'information_schema', 'auth', 'tests', 'pg_toast')
    and n.nspname !~ '^pg_temp'
    and not (c.relrowsecurity and c.relforcerowsecurity)
  order by 1
$$;

select tests.is(
  (select string_agg(t, ', ') from tests.tables_without_forced_rls() t), null,
  'every table has row-level security enabled and forced');

-- The check itself catches a table that only enables RLS, or has none.
savepoint meta;
create table public.meta_enabled_only (id int);
alter table public.meta_enabled_only enable row level security;
create table public.meta_no_rls (id int);
select tests.is(
  (select string_agg(t, ', ') from tests.tables_without_forced_rls() t),
  'public.meta_enabled_only, public.meta_no_rls',
  'the forced-RLS check reports tables without forced RLS');
rollback to savepoint meta;

-- Exactly the planned tables (anything else needs the lead; storage_deletions approved in the AD-014 review).
select tests.is(
  (select string_agg(c.relname, ',' order by c.relname)
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p')),
  'activity,checklist_items,commission_rules,connections,offices,staff,storage_deletions,transit_records,upload_links,work_items,work_refs',
  'public holds exactly the eleven planned tables');
select tests.is(
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'app' and c.relkind in ('r', 'p', 'v', 'm')),
  0::bigint, 'the app schema holds no tables or views');
select tests.is(
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('v', 'm', 'f')),
  0::bigint, 'public holds no views, materialized views or foreign tables (they would skip RLS)');

-- office_id on every row; created_at everywhere (requested_at on the deletion queue); updated_at everywhere but the
-- append-only log and the deletion queue.
select tests.is(
  (select string_agg(t.relname, ', ')
   from pg_class t join pg_namespace n on n.oid = t.relnamespace
   where n.nspname = 'public' and t.relkind = 'r' and t.relname <> 'offices'
     and not exists (select 1 from information_schema.columns c
                     where c.table_schema = 'public' and c.table_name = t.relname
                       and c.column_name = 'office_id' and c.is_nullable = 'NO')),
  null, 'every table but offices has office_id not null');
select tests.is(
  (select string_agg(t.relname, ', ')
   from pg_class t join pg_namespace n on n.oid = t.relnamespace
   where n.nspname = 'public' and t.relkind = 'r'
     and (not exists (select 1 from information_schema.columns c where c.table_schema = 'public'
                      and c.table_name = t.relname
                      and c.column_name = case when t.relname = 'storage_deletions' then 'requested_at' else 'created_at' end)
          or (t.relname not in ('activity', 'storage_deletions') and not exists (select 1 from information_schema.columns c
              where c.table_schema = 'public' and c.table_name = t.relname and c.column_name = 'updated_at')))),
  null, 'every table has created_at, and updated_at unless append-only');

-- Policies: only for authenticated (never public or anon).
select tests.is(
  (select string_agg(tablename || '.' || policyname, ', ') from pg_policies
   where schemaname = 'public' and roles <> array['authenticated']::name[]),
  null, 'every policy applies to authenticated only');
select tests.ok(
  (select count(*) from pg_policies where schemaname = 'public') >= 30, 'policies exist');

-- anon: no table or column privilege, no function it can run in public or app.
select tests.is(
  (select string_agg(c.relname, ', ')
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r'
     and (has_table_privilege('anon', c.oid, 'select, insert, update, delete, truncate, references, trigger')
          or has_any_column_privilege('anon', c.oid, 'select, insert, update, references'))),
  null, 'anon has no privilege on any table or column');
select tests.is(
  (select string_agg(p.proname, ', ')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'app') and has_function_privilege('anon', p.oid, 'execute')
     and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid
                     and d.deptype = 'e')),
  null, 'anon can run no function in public or app');
select tests.ok(not has_schema_privilege('anon', 'app', 'usage'), 'anon has no usage on the app schema');

-- No truncate, references or trigger for authenticated (truncate skips RLS).
select tests.is(
  (select string_agg(c.relname, ', ')
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r'
     and has_table_privilege('authenticated', c.oid, 'truncate, references, trigger')),
  null, 'authenticated cannot truncate, reference or add triggers');

-- Security definer functions pin search_path.
select tests.is(
  (select string_agg(n.nspname || '.' || p.proname, ', ')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'app') and p.prosecdef
     and not exists (select 1 from unnest(p.proconfig) cfg where cfg like 'search_path=%')),
  null, 'every security definer function sets search_path');

-- Only the intended public functions exist; authenticated can run transit_payload and delete_transit.
select tests.is(
  (select string_agg(p.proname, ',' order by p.proname)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'),
  'delete_transit,purge_expired_transit,transit_payload',
  'public functions are exactly delete_transit, purge_expired_transit and transit_payload');
select tests.ok(has_function_privilege('authenticated', 'public.transit_payload(uuid)', 'execute'),
  'authenticated can run transit_payload');
select tests.ok(has_function_privilege('authenticated', 'public.delete_transit(uuid, text)', 'execute'),
  'authenticated can run delete_transit');

-- SECURITY DEFINER functions and the tables are owned by a non-superuser role with BYPASSRLS, as Supabase's postgres
-- role is, so these tests exercise them the way they will run (the shim's db_owner).
select tests.is(
  (select string_agg(n.nspname || '.' || p.proname, ', ')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_roles r on r.oid = p.proowner
   where n.nspname in ('public', 'app') and p.prosecdef and (r.rolsuper or not r.rolbypassrls)),
  null, 'every security definer function is owned by a non-superuser with BYPASSRLS');
select tests.ok((select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'app') and p.prosecdef) >= 9, 'the security definer functions exist');
select tests.is(
  (select string_agg(c.relname, ', ')
   from pg_class c join pg_namespace n on n.oid = c.relnamespace join pg_roles r on r.oid = c.relowner
   where n.nspname = 'public' and c.relkind = 'r' and r.rolsuper),
  null, 'no table is owned by a superuser');
select tests.ok(not has_function_privilege('authenticated', 'public.purge_expired_transit()', 'execute'),
  'authenticated cannot run purge_expired_transit');
select tests.ok(has_function_privilege('service_role', 'public.purge_expired_transit()', 'execute'),
  'service_role can run purge_expired_transit');

rollback;

-- Supabase shim for local PostgreSQL 16 (tests only; never applied to a real Supabase project).
-- Recreates what Supabase provides before our migrations run: the API roles, the auth schema with auth.users,
-- auth.uid() / auth.jwt() / auth.role() reading request.jwt.claims as Supabase does, and Supabase's default
-- privileges (anon and authenticated get everything on new public tables and functions unless a migration revokes it).
-- Migrations and tests run as db_owner, a non-superuser role with BYPASSRLS, like Supabase's postgres role
-- (90_migrate_as_owner.sql), so the tables and SECURITY DEFINER functions are owned and tested as they will run.

-- Roles are cluster-wide and parallel worktrees share the cluster, so create them only if missing.
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated', 'service_role', 'db_owner'] loop
    begin
      execute format('create role %I nologin noinherit', r);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;
-- Change shared role rows only when they are not already right: parallel worktrees setting up their own databases
-- at the same moment otherwise collide on the same catalog rows ("tuple concurrently updated").
do $$
begin
  if not (select rolbypassrls from pg_roles where rolname = 'service_role') then alter role service_role bypassrls; end if;
  if (select rolbypassrls from pg_roles where rolname = 'anon') then alter role anon nobypassrls; end if;
  if (select rolbypassrls from pg_roles where rolname = 'authenticated') then alter role authenticated nobypassrls; end if;
  if exists (select 1 from pg_roles where rolname = 'db_owner' and (rolsuper or rolcreaterole or not rolbypassrls)) then
    alter role db_owner nosuperuser nocreaterole bypassrls;
  end if;
  if not pg_has_role('db_owner', 'anon', 'member') or not pg_has_role('db_owner', 'authenticated', 'member')
     or not pg_has_role('db_owner', 'service_role', 'member') then
    grant anon, authenticated, service_role to db_owner;
  end if;
end $$;
do $$ begin
  execute format('grant create, temporary on database %I to db_owner', current_database());
end $$;
grant create on schema public to db_owner;

create schema if not exists auth;
grant usage on schema auth to anon, authenticated, service_role, db_owner;

create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique
);

create or replace function auth.jwt() returns jsonb
language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')
  )::jsonb
$$;

create or replace function auth.uid() returns uuid
language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;

create or replace function auth.role() returns text
language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role')
  )::text
$$;

grant execute on function auth.jwt(), auth.uid(), auth.role() to anon, authenticated, service_role, db_owner;
grant all on table auth.users to db_owner;

-- Supabase's defaults for the public schema.
grant usage on schema public to anon, authenticated, service_role;
alter default privileges for role db_owner in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges for role db_owner in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges for role db_owner in schema public grant all on functions to anon, authenticated, service_role;

-- Test helpers -------------------------------------------------------------------------------------------------
create schema if not exists tests;
grant usage on schema tests to public;
grant create on schema tests to db_owner;

-- Act as a signed-in user (a row in auth.users), as the anonymous caller, as service_role, or reset to postgres.
-- Transaction-local, like PostgREST: every test file runs inside begin ... rollback.
-- p_aal is the session's assurance level: aal2 after two-step sign-in, aal1 after a password only.
create or replace function tests.act_as(p_user uuid, p_aal text default 'aal2') returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

create or replace function tests.act_as_anon() returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end $$;

create or replace function tests.act_as_service() returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $$;

create or replace function tests.act_as_postgres() returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', 'none', true);
end $$;

-- Assertions: a failed assertion raises, which fails the test file.
create or replace function tests.ok(p_cond boolean, p_msg text) returns void
language plpgsql as $$
begin
  if p_cond is distinct from true then
    raise exception 'not ok: %', p_msg;
  end if;
end $$;

create or replace function tests.is(p_got anyelement, p_want anyelement, p_msg text) returns void
language plpgsql as $$
begin
  if p_got is distinct from p_want then
    raise exception 'not ok: % (got %, want %)', p_msg, p_got, p_want;
  end if;
end $$;

-- Runs a statement as the current role and always rolls it back. Returns:
--   'ok'     the statement affected (or returned) at least one row
--   'none'   it ran but affected no rows
--   'denied' permission denied or a row-level security violation (SQLSTATE 42501)
--   'error:<sqlstate>' any other error (check violations, foreign keys...)
create or replace function tests.try(p_sql text) returns text
language plpgsql as $$
declare
  n bigint;
  result text;
begin
  begin
    execute p_sql;
    get diagnostics n = row_count;
    result := case when n > 0 then 'ok' else 'none' end;
    raise exception using errcode = 'P0099', message = 'tests.try rollback';
  exception
    when sqlstate 'P0099' then return result;
    when insufficient_privilege then return 'denied';
    when others then return 'error:' || sqlstate;
  end;
end $$;

-- Counts the rows a query returns as the current role; 'denied' becomes -1.
create or replace function tests.count(p_sql text) returns bigint
language plpgsql as $$
declare n bigint;
begin
  execute format('select count(*) from (%s) q', p_sql) into n;
  return n;
exception when insufficient_privilege then return -1;
end $$;

grant execute on all functions in schema tests to public;

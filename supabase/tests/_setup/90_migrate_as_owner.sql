-- From here on (migrations and test files), sessions in this test database start as db_owner: a non-superuser
-- with BYPASSRLS, like Supabase's postgres role. Tests reach the real superuser only through tests.act_as_postgres().
do $$ begin
  execute format('alter role postgres in database %I set role = %L', current_database(), 'db_owner');
end $$;

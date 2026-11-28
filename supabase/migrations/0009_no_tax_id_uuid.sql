-- A value that is exactly a UUID is not a tax ID (AD-031 finding): with a single non-digit allowed between digit groups,
-- about 4.4% of random UUIDs looked like an SSN (for example "...-123a-45b6789..."). Exact UUIDs are now accepted;
-- everything else is checked as before.
create or replace function app.no_tax_id(p text) returns boolean
language sql immutable set search_path = '' as $$
  select p is null
    or p ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or (
      p !~ '(^|[^0-9])[0-9]{3}[^0-9]?[0-9]{2}[^0-9]?[0-9]{4}([^0-9]|$)'
      and p !~ '(^|[^0-9])[0-9]{2}[^0-9][0-9]{7}([^0-9]|$)'
    )
$$;

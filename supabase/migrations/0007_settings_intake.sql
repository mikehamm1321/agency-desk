-- Office settings gain three keys for the quote intake (AD-031) and the public pages:
--   websites         the agency's own https origins allowed to embed the calculator and post requests
--   intake_email     the office mailbox that receives website quote requests (the mailbox is the system of record)
--   license_numbers  the agency's license numbers, shown on premium estimates as California requires
create or replace function app.valid_settings(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'object'
    and not exists (
      select 1 from jsonb_object_keys(p) k
      where k not in ('carriers', 'lines', 'rates', 'branding', 'languages', 'retention', 'tax_software',
                      'fill_route', 'timezone', 'websites', 'intake_email', 'license_numbers')
    )
    and app.no_tax_id(p::text)
$$;

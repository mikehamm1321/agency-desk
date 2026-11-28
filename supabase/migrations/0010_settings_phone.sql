-- Office settings gain `phone`: the agency's public phone number, shown in client-facing errors and next steps (AD-052).
create or replace function app.valid_settings(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'object'
    and not exists (
      select 1 from jsonb_object_keys(p) k
      where k not in ('carriers', 'lines', 'rates', 'branding', 'languages', 'retention', 'tax_software',
                      'fill_route', 'timezone', 'websites', 'intake_email', 'license_numbers', 'phone')
    )
    and app.no_tax_id(p::text)
$$;

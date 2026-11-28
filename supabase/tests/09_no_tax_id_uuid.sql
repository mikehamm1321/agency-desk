-- Exact UUIDs pass; SSN and EIN shapes, including ones embedded next to a UUID, are still refused.
do $$
declare bad int := 0; i int;
begin
  for i in 1..20000 loop
    if not app.no_tax_id(gen_random_uuid()::text) then bad := bad + 1; end if;
  end loop;
  if bad > 0 then raise exception '% random UUIDs were refused as tax IDs', bad; end if;
  if app.no_tax_id('123-45-6789') or app.no_tax_id('12-3456789') or app.no_tax_id('ref 123456789')
     or app.no_tax_id('3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e 123-45-6789') then
    raise exception 'tax ID shapes must still be refused';
  end if;
end $$;

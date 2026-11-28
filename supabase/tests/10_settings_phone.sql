do $$
begin
  if not app.valid_settings('{"phone": "(831) 555-0100"}'::jsonb) then raise exception 'phone must be accepted'; end if;
  if app.valid_settings('{"phone": "x", "fax": "y"}'::jsonb) then raise exception 'unknown keys must still be refused'; end if;
end $$;

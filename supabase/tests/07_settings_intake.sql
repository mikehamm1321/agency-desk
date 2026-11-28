-- The intake settings keys are accepted; unknown keys are still refused.
do $$
begin
  if not app.valid_settings('{"websites": ["https://agency.example"], "intake_email": "office@agency.example", "license_numbers": ["0A12345"]}'::jsonb) then
    raise exception 'intake settings keys must be accepted';
  end if;
  if app.valid_settings('{"websites": [], "notes": "x"}'::jsonb) then
    raise exception 'unknown settings keys must still be refused';
  end if;
end $$;

-- Row-numbered flag keys from the reader are accepted; bad shapes are still refused.
do $$
declare k text;
begin
  foreach k in array array['box1', 'box14a.label', 'states.0.box16', 'box12.3.code', 'months.12.premium'] loop
    if not app.valid_field_flags(jsonb_build_object(k, jsonb_build_array('reads_disagree'))) then
      raise exception 'flag key % must be accepted', k;
    end if;
  end loop;
  foreach k in array array['states.13.box16', 'states.0.1.box16', 'Box1', 'ssn_123456789', 'states..box16', 'a.b.c.d', 'x.123'] loop
    if app.valid_field_flags(jsonb_build_object(k, jsonb_build_array('reads_disagree'))) then
      raise exception 'flag key % must be refused', k;
    end if;
  end loop;
end $$;

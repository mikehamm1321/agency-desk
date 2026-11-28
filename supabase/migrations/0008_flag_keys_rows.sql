-- Field flag keys may name a row of a repeating group (AD-042): the reader writes `states.0.box16`, `box12.3.code`.
-- Accepted shapes: `box1`, `group.key`, `group.<row 0-12>.key`. Still no runs of 3+ digits and no tax ID shapes.
create or replace function app.valid_field_flags(f jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(f) = 'object' and not exists (
    select 1 from jsonb_each(f) e
    where char_length(e.key) > 60
       or e.key !~ '^[a-z][a-zA-Z0-9]*(\.([0-9]|1[0-2]))?(\.[a-z][a-zA-Z0-9]*)?$'
       or e.key ~ '[0-9]{3}'
       or not app.no_tax_id(e.key)
       or case when jsonb_typeof(e.value) <> 'array' then true
          else exists (
            select 1 from jsonb_array_elements(e.value) v
            where jsonb_typeof(v) <> 'string'
               or (v #>> '{}') not in ('reads_disagree', 'unreadable', 'check_failed', 'not_parsed')
          ) end
  )
$$;

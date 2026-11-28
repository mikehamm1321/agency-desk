-- Rows added in one transaction come back in the order they were added.
do $$
declare d1 timestamptz; d2 timestamptz;
begin
  if (select column_default from information_schema.columns
      where table_schema = 'public' and table_name = 'checklist_items' and column_name = 'created_at') not like 'clock_timestamp()%' then
    raise exception 'checklist_items.created_at must default to clock_timestamp()';
  end if;
  if (select column_default from information_schema.columns
      where table_schema = 'public' and table_name = 'work_refs' and column_name = 'created_at') not like 'clock_timestamp()%' then
    raise exception 'work_refs.created_at must default to clock_timestamp()';
  end if;
  d1 := clock_timestamp(); perform pg_sleep(0.001); d2 := clock_timestamp();
  if not d2 > d1 then raise exception 'clock_timestamp did not advance within a transaction'; end if;
end $$;

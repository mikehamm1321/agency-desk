-- AD-034: a work item gains `topic`, a short plain label for what the work is about, for example a quote request's
-- insurance line ("Auto", "Workers comp"). Never personal data: at most 40 characters, one line, no surrounding
-- spaces, and app.no_tax_id refuses anything shaped like a tax ID. Null when there is none.
alter table public.work_items add column topic text
  constraint work_items_topic_check check (
    char_length(topic) between 1 and 40
    and topic = btrim(topic)
    and topic !~ '[[:cntrl:]]'
    and app.no_tax_id(topic)
  );

-- Staff may set it when creating a work item (WorkCreate). It is not on WorkPatch, so it is not updatable.
grant insert (topic) on table public.work_items to authenticated;

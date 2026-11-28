-- Checklist items and refs added in one transaction keep the order they were added in (AD-024 finding): now() is the
-- transaction start time, so rows inserted together shared one timestamp and came back in random order. clock_timestamp()
-- advances within the transaction. Staff still cannot set created_at themselves (insert grants unchanged).
alter table public.checklist_items alter column created_at set default clock_timestamp();
alter table public.work_refs alter column created_at set default clock_timestamp();

-- Session id on every site event, so one visitor's page_view, task_start and
-- task_complete line up in the funnel. The events handler adds the same column
-- on its first request, so a database that already served a visitor has it.
ALTER TABLE shipsite_events ADD COLUMN sid TEXT;

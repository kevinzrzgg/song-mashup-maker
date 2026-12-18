-- Session id on every site event, so one visitor's page_view, task_start and
-- task_complete line up in the funnel. The column itself is created in
-- 0002_site_tables.sql (and the events handler adds it on its first request),
-- so every database already has it when this migration replays; adding it again
-- failed with "duplicate column name: sid". This step only indexes it.
CREATE INDEX IF NOT EXISTS idx_shipsite_events_sid ON shipsite_events (sid);

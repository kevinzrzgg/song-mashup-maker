-- Google display name and picture for the header identity chip.
-- Additive only: existing session rows keep working; both columns are nullable.
ALTER TABLE shipsite_sessions ADD COLUMN user_name TEXT;
ALTER TABLE shipsite_sessions ADD COLUMN user_picture TEXT;

-- The step "used after paying": one row per buyer, written by the Worker the
-- first time a paid feature runs on their active paid plan (first_paid_use).
CREATE TABLE IF NOT EXISTS paid_first_uses (
  user_id TEXT PRIMARY KEY,
  plan TEXT,
  occurred_at TEXT
);

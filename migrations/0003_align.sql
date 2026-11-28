DROP TABLE IF EXISTS rate_limit_buckets;
CREATE TABLE IF NOT EXISTS rate_limit_buckets (
  bucket_key TEXT PRIMARY KEY,
  hit_count INTEGER NOT NULL,
  window_start TEXT NOT NULL
);

DROP TABLE IF EXISTS mashups;
CREATE TABLE mashups (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  mode TEXT,
  fwd TEXT,
  level INTEGER,
  speed REAL,
  pitch INTEGER,
  file1_name TEXT,
  file2_name TEXT,
  duration_ms INTEGER,
  body_hash TEXT,
  created_at TEXT
);

CREATE TABLE IF NOT EXISTS export_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  mashup_id TEXT,
  body_hash TEXT,
  created_at TEXT
);

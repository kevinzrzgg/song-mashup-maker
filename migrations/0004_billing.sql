CREATE TABLE IF NOT EXISTS shipsite_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  tier TEXT NOT NULL,
  status TEXT NOT NULL,
  current_period_end TEXT,
  provider_id TEXT UNIQUE,
  checkout_session_id TEXT UNIQUE,
  customer_id TEXT,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS shipsite_subscriptions_user ON shipsite_subscriptions (user_id, status);

CREATE TABLE IF NOT EXISTS shipsite_webhook_events (
  id TEXT PRIMARY KEY,
  received_at INTEGER NOT NULL
);

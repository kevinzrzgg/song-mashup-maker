-- Credit packs: a one-time purchase granted as credits that never expire.
-- shipsite_user_credits holds each account's remaining credits.
-- shipsite_credit_grants deduplicates fulfillment: the checkout return route and
-- the signed provider webhook can both fire for one session, and the unique
-- source_id makes the second grant a no-op.
CREATE TABLE IF NOT EXISTS shipsite_user_credits (
  user_id TEXT PRIMARY KEY,
  credits INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS shipsite_credit_grants (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  source_id TEXT NOT NULL UNIQUE,
  credits INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

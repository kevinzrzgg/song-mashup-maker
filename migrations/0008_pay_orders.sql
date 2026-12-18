-- Opaque pre-redirect order record for Waffo checkout (preview/test).
-- Bound to the buyer's site session (user_id) or anonymous session (sid), this
-- site's project, the store, the tier, the approved period, amount and
-- currency, written before the buyer is redirected to the hosted checkout.
CREATE TABLE IF NOT EXISTS shipsite_pay_orders (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  sid TEXT,
  project TEXT NOT NULL,
  store_id TEXT NOT NULL,
  mode TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'waffo',
  tier TEXT NOT NULL,
  plan_interval TEXT NOT NULL,
  amount_usd REAL NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS shipsite_pay_orders_sid ON shipsite_pay_orders (sid);

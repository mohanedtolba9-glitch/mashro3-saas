-- Pending checkout intents for paid MASHRO3 plan changes.
CREATE TABLE IF NOT EXISTS plan_payment_intents (
 id TEXT PRIMARY KEY,
 store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
 owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 current_plan TEXT NOT NULL,
 requested_plan TEXT NOT NULL,
 amount_egp INTEGER NOT NULL CHECK(amount_egp > 0),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','completed','expired')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 completed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_plan_payment_intents_status ON plan_payment_intents(status,created_at DESC);

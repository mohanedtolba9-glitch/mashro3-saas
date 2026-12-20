-- Customer requests to move to another subscription plan.
CREATE TABLE IF NOT EXISTS plan_change_requests (
 id TEXT PRIMARY KEY,
 store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
 owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 current_plan TEXT NOT NULL,
 requested_plan TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 customer_note TEXT NOT NULL DEFAULT '',
 admin_note TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 decided_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_plan_change_requests_status ON plan_change_requests(status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_plan_change_requests_store ON plan_change_requests(store_id,created_at DESC);

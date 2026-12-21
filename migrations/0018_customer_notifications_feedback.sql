-- Customer-facing notifications and post-support feedback.
CREATE TABLE IF NOT EXISTS customer_notifications (
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
 kind TEXT NOT NULL DEFAULT 'general',
 title TEXT NOT NULL,
 message TEXT NOT NULL DEFAULT '',
 entity_id TEXT NOT NULL DEFAULT '',
 read_at TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_customer_notifications_user ON customer_notifications(user_id,read_at,created_at DESC);
CREATE TABLE IF NOT EXISTS customer_feedback (
 id TEXT PRIMARY KEY,
 store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
 owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
 message TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_customer_feedback_created ON customer_feedback(created_at DESC);

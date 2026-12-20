-- Manual subscription renewal requests with Telegram moderation.
CREATE TABLE IF NOT EXISTS renewal_requests (
 id TEXT PRIMARY KEY,
 store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
 owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 amount_egp INTEGER NOT NULL CHECK(amount_egp >= 0),
 payment_method TEXT NOT NULL CHECK(payment_method IN ('wallet','instapay','telda')),
 transaction_reference TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','notification_failed')),
 telegram_chat_id TEXT,
 telegram_message_id INTEGER,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 decided_at INTEGER,
 applied_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_renewal_requests_status ON renewal_requests(status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_renewal_requests_store ON renewal_requests(store_id,created_at DESC);

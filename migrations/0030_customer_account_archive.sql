-- Soft-archive customer accounts while retaining their operational history.
CREATE TABLE IF NOT EXISTS customer_account_archive_state (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 archived_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 archived_by TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_customer_archive_state_date ON customer_account_archive_state(archived_at DESC);

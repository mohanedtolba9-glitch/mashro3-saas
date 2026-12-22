-- Soft-archive customer accounts while retaining their operational history.
ALTER TABLE users ADD COLUMN archived_at TEXT;
CREATE INDEX IF NOT EXISTS idx_users_archived_at ON users(archived_at);

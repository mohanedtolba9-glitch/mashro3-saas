-- Account moderation, customer ban appeals, and administrative archive.
CREATE TABLE IF NOT EXISTS account_bans (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 reason TEXT NOT NULL,
 expires_at INTEGER,
 created_by TEXT NOT NULL DEFAULT 'platform-admin',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_account_bans_expiry ON account_bans(expires_at);
CREATE TABLE IF NOT EXISTS account_ban_appeals (
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 message TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 admin_note TEXT NOT NULL DEFAULT '',
 reviewed_by TEXT NOT NULL DEFAULT '',
 reviewed_at TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_ban_appeals_status ON account_ban_appeals(status,created_at DESC);
CREATE TABLE IF NOT EXISTS archived_accounts (
 id TEXT PRIMARY KEY,
 original_user_id TEXT NOT NULL,
 original_store_id TEXT NOT NULL DEFAULT '',
 owner_name TEXT NOT NULL DEFAULT '',
 owner_email TEXT NOT NULL,
 snapshot_json TEXT NOT NULL,
 deleted_by TEXT NOT NULL,
 deleted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_archived_accounts_email ON archived_accounts(owner_email,deleted_at DESC);

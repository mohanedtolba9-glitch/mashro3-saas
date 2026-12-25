-- Email verification, email-based password recovery, and per-device quick PIN login.
CREATE TABLE IF NOT EXISTS pending_email_verifications (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 code_hash TEXT NOT NULL,
 expires_at INTEGER NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0,
 created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pending_email_verifications_expiry ON pending_email_verifications(expires_at);
CREATE TABLE IF NOT EXISTS verified_email_accounts (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 verified_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS email_password_reset_codes (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 code_hash TEXT NOT NULL,
 expires_at INTEGER NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0,
 created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_email_password_reset_expiry ON email_password_reset_codes(expires_at);
CREATE TABLE IF NOT EXISTS customer_login_pins (
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 device_hash TEXT NOT NULL,
 pin_record TEXT NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0,
 locked_until INTEGER NOT NULL DEFAULT 0,
 expires_at INTEGER NOT NULL,
 created_at INTEGER NOT NULL DEFAULT (unixepoch()),
 updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
 PRIMARY KEY(user_id,device_hash)
);
CREATE INDEX IF NOT EXISTS idx_customer_login_pins_expiry ON customer_login_pins(expires_at);

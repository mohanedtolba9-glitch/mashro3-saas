-- Email accounts for BAYNZO merchants.
--
-- 1. Every request for a verification or reset code is recorded so it can be
--    throttled per address and per IP. The rows hold no code and no address,
--    only a salted hash of the throttle key, and they are pruned after a day.
-- 2. Existing merchants are marked verified. Their mailboxes are already the
--    ones the platform was created with, they must not be asked to confirm
--    anything mid-session, and they keep access to email password recovery.
--    New accounts verify with a code; nothing here removes access from anyone.
CREATE TABLE IF NOT EXISTS email_code_requests (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL,
  key_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_email_code_requests_key ON email_code_requests(scope, key_hash, created_at);
CREATE INDEX IF NOT EXISTS idx_email_code_requests_age ON email_code_requests(created_at);

INSERT OR IGNORE INTO verified_email_accounts(user_id, verified_at)
  SELECT id, COALESCE(CAST(strftime('%s', created_at) AS INTEGER) * 1000, unixepoch() * 1000) FROM users;

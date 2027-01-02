-- Optional two-factor authentication (TOTP) for merchant and platform-admin accounts.
--
-- Off for everyone until the account turns it on for itself, and never required by
-- the platform: an account without a row here signs in exactly as before.
--
--   totp_factors          one row per account, secret stored until confirmed_at is set
--   totp_recovery_codes   ten single-use codes, stored only as keyed hashes
--   totp_challenges       the short-lived ticket that sits between a correct password
--                         and the session, so the password step alone opens nothing
CREATE TABLE IF NOT EXISTS totp_factors (
  subject_type TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  secret TEXT NOT NULL,
  confirmed_at INTEGER,
  last_used_step INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER,
  PRIMARY KEY (subject_type, subject_id)
);

CREATE TABLE IF NOT EXISTS totp_recovery_codes (
  id TEXT PRIMARY KEY,
  subject_type TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  used_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_totp_recovery_subject ON totp_recovery_codes(subject_type, subject_id, used_at);

CREATE TABLE IF NOT EXISTS totp_challenges (
  id_hash TEXT PRIMARY KEY,
  subject_type TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_totp_challenges_expiry ON totp_challenges(expires_at);

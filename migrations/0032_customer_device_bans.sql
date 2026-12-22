-- Stable browser device identifiers and server-enforced device bans.
CREATE TABLE IF NOT EXISTS customer_devices (
 device_hash TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 device_label TEXT NOT NULL DEFAULT 'Browser device',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_customer_devices_user ON customer_devices(user_id,last_seen_at DESC);
CREATE TABLE IF NOT EXISTS session_devices (
 session_hash TEXT PRIMARY KEY REFERENCES sessions(id_hash) ON DELETE CASCADE,
 device_hash TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_session_devices_device ON session_devices(device_hash);
CREATE TABLE IF NOT EXISTS device_bans (
 device_hash TEXT PRIMARY KEY,
 reason TEXT NOT NULL,
 expires_at INTEGER,
 created_by TEXT NOT NULL DEFAULT 'platform-admin',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_device_bans_expiry ON device_bans(expires_at);

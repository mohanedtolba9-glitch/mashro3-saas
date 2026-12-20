CREATE TABLE IF NOT EXISTS admin_devices (
 device_id TEXT PRIMARY KEY,
 token_hash TEXT NOT NULL UNIQUE,
 device_name TEXT NOT NULL DEFAULT 'Unknown device',
 platform TEXT NOT NULL DEFAULT 'unknown',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_admin_devices_created ON admin_devices(created_at DESC);
CREATE TABLE IF NOT EXISTS admin_login_events (
 id TEXT PRIMARY KEY,
 email TEXT NOT NULL,
 event_type TEXT NOT NULL,
 device_name TEXT NOT NULL DEFAULT 'Unknown device',
 platform TEXT NOT NULL DEFAULT 'unknown',
 user_agent TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_admin_login_events_created ON admin_login_events(created_at DESC);

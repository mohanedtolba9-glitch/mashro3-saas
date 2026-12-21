-- Admin activity history and per-store audio/video permission controls.
CREATE TABLE IF NOT EXISTS admin_audit_logs (
 id TEXT PRIMARY KEY,
 actor_email TEXT NOT NULL,
 action TEXT NOT NULL,
 entity_type TEXT NOT NULL DEFAULT '',
 entity_id TEXT NOT NULL DEFAULT '',
 details_json TEXT NOT NULL DEFAULT '{}',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_entity ON admin_audit_logs(entity_type,entity_id,created_at DESC);
CREATE TABLE IF NOT EXISTS store_call_permissions (
 store_id TEXT PRIMARY KEY REFERENCES stores(id) ON DELETE CASCADE,
 voice_enabled INTEGER NOT NULL DEFAULT 0 CHECK(voice_enabled IN (0,1)),
 video_enabled INTEGER NOT NULL DEFAULT 0 CHECK(video_enabled IN (0,1)),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

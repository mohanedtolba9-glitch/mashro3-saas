-- Complete the service-status and self-service knowledge workflows.
CREATE TABLE IF NOT EXISTS marketing_campaigns (
 id TEXT PRIMARY KEY,
 store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
 title TEXT NOT NULL,
 channel TEXT NOT NULL DEFAULT 'whatsapp' CHECK(channel IN ('whatsapp','social','copy')),
 message TEXT NOT NULL,
 target_url TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','active','archived')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_marketing_campaigns_store ON marketing_campaigns(store_id,updated_at DESC);

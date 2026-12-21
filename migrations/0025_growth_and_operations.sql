-- Growth, customer retention, and platform operations foundation.
-- All customer-facing recovery and loyalty actions are opt-in and store-scoped.

CREATE TABLE IF NOT EXISTS marketing_links (
 id TEXT PRIMARY KEY,
 store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
 code TEXT NOT NULL UNIQUE,
 title TEXT NOT NULL,
 source TEXT NOT NULL DEFAULT 'direct',
 medium TEXT NOT NULL DEFAULT 'referral',
 campaign TEXT NOT NULL DEFAULT '',
 destination_path TEXT NOT NULL DEFAULT '',
 is_active INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_marketing_links_store ON marketing_links(store_id,created_at DESC);

CREATE TABLE IF NOT EXISTS marketing_events (
 id TEXT PRIMARY KEY,
 store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
 link_id TEXT REFERENCES marketing_links(id) ON DELETE SET NULL,
 event_type TEXT NOT NULL CHECK(event_type IN ('visit','signup','checkout_started','order_completed')),
 session_key TEXT NOT NULL DEFAULT '',
 order_id TEXT NOT NULL DEFAULT '',
 metadata_json TEXT NOT NULL DEFAULT '{}',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_marketing_events_store_date ON marketing_events(store_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_marketing_events_link ON marketing_events(link_id,event_type,created_at DESC);

CREATE TABLE IF NOT EXISTS abandoned_carts (
 id TEXT PRIMARY KEY,
 store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
 cart_token_hash TEXT NOT NULL,
 customer_name TEXT NOT NULL DEFAULT '',
 customer_phone TEXT NOT NULL DEFAULT '',
 customer_email TEXT NOT NULL DEFAULT '',
 items_json TEXT NOT NULL,
 subtotal_egp REAL NOT NULL DEFAULT 0,
 recovery_consent INTEGER NOT NULL DEFAULT 0 CHECK(recovery_consent IN (0,1)),
 status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','recovered','dismissed','expired')),
 last_reminder_at TEXT,
 recovered_order_id TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(store_id,cart_token_hash)
);
CREATE INDEX IF NOT EXISTS idx_abandoned_carts_store ON abandoned_carts(store_id,status,updated_at DESC);

CREATE TABLE IF NOT EXISTS storefront_loyalty_accounts (
 id TEXT PRIMARY KEY,
 store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
 customer_phone_hash TEXT NOT NULL,
 customer_name TEXT NOT NULL DEFAULT '',
 points_balance INTEGER NOT NULL DEFAULT 0 CHECK(points_balance>=0),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(store_id,customer_phone_hash)
);
CREATE INDEX IF NOT EXISTS idx_storefront_loyalty_store ON storefront_loyalty_accounts(store_id,points_balance DESC);

CREATE TABLE IF NOT EXISTS storefront_loyalty_ledger (
 id TEXT PRIMARY KEY,
 account_id TEXT NOT NULL REFERENCES storefront_loyalty_accounts(id) ON DELETE CASCADE,
 store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
 points_delta INTEGER NOT NULL,
 reason TEXT NOT NULL,
 order_id TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_storefront_loyalty_order ON storefront_loyalty_ledger(account_id,order_id,reason) WHERE order_id<>'';
CREATE INDEX IF NOT EXISTS idx_storefront_loyalty_ledger ON storefront_loyalty_ledger(store_id,created_at DESC);

CREATE TABLE IF NOT EXISTS platform_staff (
 id TEXT PRIMARY KEY,
 email TEXT NOT NULL UNIQUE COLLATE NOCASE,
 display_name TEXT NOT NULL,
 password_hash TEXT NOT NULL,
 is_active INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS platform_staff_permissions (
 staff_id TEXT NOT NULL REFERENCES platform_staff(id) ON DELETE CASCADE,
 permission_key TEXT NOT NULL,
 granted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(staff_id,permission_key)
);

CREATE TABLE IF NOT EXISTS export_jobs (
 id TEXT PRIMARY KEY,
 requested_by TEXT NOT NULL,
 export_type TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'completed' CHECK(status IN ('queued','completed','failed','expired')),
 file_name TEXT NOT NULL DEFAULT '',
 row_count INTEGER NOT NULL DEFAULT 0,
 error_code TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 expires_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_export_jobs_created ON export_jobs(created_at DESC);

CREATE TABLE IF NOT EXISTS support_metrics_daily (
 id TEXT PRIMARY KEY,
 metric_date TEXT NOT NULL,
 metric_key TEXT NOT NULL,
 metric_value REAL NOT NULL DEFAULT 0,
 metadata_json TEXT NOT NULL DEFAULT '{}',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(metric_date,metric_key)
);
CREATE INDEX IF NOT EXISTS idx_support_metrics_date ON support_metrics_daily(metric_date DESC);

CREATE TABLE IF NOT EXISTS platform_health_checks (
 id TEXT PRIMARY KEY,
 component TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('ok','degraded','failed')),
 latency_ms INTEGER,
 detail TEXT NOT NULL DEFAULT '',
 checked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_platform_health_component ON platform_health_checks(component,checked_at DESC);

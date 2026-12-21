-- Customer-success and automation observability foundation.
CREATE TABLE IF NOT EXISTS automation_events (
 id TEXT PRIMARY KEY,
 rule_key TEXT NOT NULL,
 entity_type TEXT NOT NULL DEFAULT '',
 entity_id TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'completed' CHECK(status IN ('completed','skipped','failed')),
 details_json TEXT NOT NULL DEFAULT '{}',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_automation_events_created ON automation_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_automation_events_rule ON automation_events(rule_key,created_at DESC);

CREATE TABLE IF NOT EXISTS customer_notes (
 id TEXT PRIMARY KEY,
 store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
 author_email TEXT NOT NULL,
 note TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_customer_notes_store ON customer_notes(store_id,created_at DESC);

CREATE TABLE IF NOT EXISTS feature_requests (
 id TEXT PRIMARY KEY,
 store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
 owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title TEXT NOT NULL,
 description TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','planned','in_progress','released','declined')),
 vote_count INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_feature_requests_status ON feature_requests(status,vote_count DESC,created_at DESC);

CREATE TABLE IF NOT EXISTS feature_request_votes (
 request_id TEXT NOT NULL REFERENCES feature_requests(id) ON DELETE CASCADE,
 store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(request_id,store_id)
);

CREATE TABLE IF NOT EXISTS loyalty_ledger (
 id TEXT PRIMARY KEY,
 store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
 owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 points INTEGER NOT NULL,
 reason TEXT NOT NULL,
 reference_id TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_loyalty_store ON loyalty_ledger(store_id,created_at DESC);

CREATE TABLE IF NOT EXISTS referral_codes (
 id TEXT PRIMARY KEY,
 store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
 code TEXT NOT NULL UNIQUE COLLATE NOCASE,
 reward_points INTEGER NOT NULL DEFAULT 0,
 is_active INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS referral_events (
 id TEXT PRIMARY KEY,
 referral_code_id TEXT NOT NULL REFERENCES referral_codes(id) ON DELETE CASCADE,
 referred_email TEXT NOT NULL DEFAULT '',
 referred_store_id TEXT REFERENCES stores(id) ON DELETE SET NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','qualified','rewarded','rejected')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_referral_events_code ON referral_events(referral_code_id,status);

CREATE TABLE IF NOT EXISTS subscription_addons (
 id TEXT PRIMARY KEY,
 code TEXT NOT NULL UNIQUE,
 name TEXT NOT NULL,
 description TEXT NOT NULL DEFAULT '',
 price_egp INTEGER NOT NULL CHECK(price_egp>=0),
 billing_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK(billing_cycle IN ('monthly','yearly','one_time')),
 is_active INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS store_addons (
 id TEXT PRIMARY KEY,
 store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
 addon_id TEXT NOT NULL REFERENCES subscription_addons(id),
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','paused','cancelled')),
 starts_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 ends_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_store_addons_store ON store_addons(store_id,status);

CREATE TABLE IF NOT EXISTS knowledge_articles (
 id TEXT PRIMARY KEY,
 title TEXT NOT NULL,
 category TEXT NOT NULL DEFAULT 'general',
 content TEXT NOT NULL,
 is_published INTEGER NOT NULL DEFAULT 0,
 sort_order INTEGER NOT NULL DEFAULT 0,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_knowledge_articles_published ON knowledge_articles(is_published,sort_order);

CREATE TABLE IF NOT EXISTS service_incidents (
 id TEXT PRIMARY KEY,
 title TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'investigating' CHECK(status IN ('investigating','identified','monitoring','resolved')),
 impact TEXT NOT NULL DEFAULT 'minor' CHECK(impact IN ('minor','major','critical')),
 message TEXT NOT NULL DEFAULT '',
 started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_service_incidents_status ON service_incidents(status,updated_at DESC);

CREATE TABLE IF NOT EXISTS subscription_invoices (
 id TEXT PRIMARY KEY,
 store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
 owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 amount_egp INTEGER NOT NULL CHECK(amount_egp>=0),
 description TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'paid' CHECK(status IN ('draft','pending','paid','void','refunded')),
 reference_id TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_subscription_invoices_store ON subscription_invoices(store_id,created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_automation_events_once ON automation_events(rule_key,entity_type,entity_id) WHERE status='completed';
CREATE UNIQUE INDEX IF NOT EXISTS idx_subscription_invoice_reference ON subscription_invoices(reference_id) WHERE reference_id<>'';

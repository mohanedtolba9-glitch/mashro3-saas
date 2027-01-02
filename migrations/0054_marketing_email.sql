-- Email marketing for a store: the popup that captures an address, the one-time
-- coupon it hands back, the abandoned cart the platform can recover, and the
-- merchant's own list of addresses.
--
-- Additive only. No existing table changes shape, and the two new columns on
-- orders are defaulted, so an order written by a bundle that predates this
-- migration still inserts cleanly.

CREATE TABLE IF NOT EXISTS store_marketing_settings (
  store_id TEXT PRIMARY KEY REFERENCES stores(id) ON DELETE CASCADE,
  popup_enabled INTEGER NOT NULL DEFAULT 0 CHECK(popup_enabled IN (0,1)),
  popup_headline TEXT NOT NULL DEFAULT '',
  popup_text TEXT NOT NULL DEFAULT '',
  discount_percent INTEGER NOT NULL DEFAULT 10 CHECK(discount_percent BETWEEN 0 AND 90),
  welcome_email INTEGER NOT NULL DEFAULT 1 CHECK(welcome_email IN (0,1)),
  abandoned_enabled INTEGER NOT NULL DEFAULT 1 CHECK(abandoned_enabled IN (0,1)),
  abandoned_delay_minutes INTEGER NOT NULL DEFAULT 60 CHECK(abandoned_delay_minutes BETWEEN 0 AND 10080),
  last_sweep_at INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- One row per address a store has captured. The address is unique per store,
-- never platform-wide: two stores may both know the same customer.
CREATE TABLE IF NOT EXISTS store_leads (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  email TEXT NOT NULL COLLATE NOCASE,
  source TEXT NOT NULL DEFAULT 'popup',
  coupon_code TEXT NOT NULL DEFAULT '',
  unsub_token TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'subscribed' CHECK(status IN ('subscribed','unsubscribed','bounced')),
  consent_at INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(store_id,email)
);
CREATE INDEX IF NOT EXISTS idx_store_leads_store ON store_leads(store_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_store_leads_token ON store_leads(unsub_token);

-- A cart the customer left behind, tied to the address that identifies them.
-- restore_token is the unguessable key in the recovery link, and it is also
-- what the storefront holds on to so a later cart change updates this row.
CREATE TABLE IF NOT EXISTS abandoned_carts (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  lead_id TEXT REFERENCES store_leads(id) ON DELETE SET NULL,
  email TEXT NOT NULL COLLATE NOCASE,
  items_json TEXT NOT NULL DEFAULT '[]',
  subtotal INTEGER NOT NULL DEFAULT 0,
  restore_token TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','sending','emailed','recovered','closed')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  emailed_at INTEGER,
  recovered_order_id TEXT
);
CREATE INDEX IF NOT EXISTS idx_abandoned_due ON abandoned_carts(status,updated_at);
CREATE INDEX IF NOT EXISTS idx_abandoned_store ON abandoned_carts(store_id,updated_at DESC);

-- The one-time code the popup hands out. max_uses is 1 for a first-order code,
-- and the checkout claims a use atomically before it writes the order.
CREATE TABLE IF NOT EXISTS store_coupons (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  code TEXT NOT NULL COLLATE NOCASE,
  discount_percent INTEGER NOT NULL CHECK(discount_percent BETWEEN 1 AND 90),
  lead_id TEXT,
  max_uses INTEGER NOT NULL DEFAULT 1,
  uses INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(store_id,code)
);

-- Every message the platform sends on a store's behalf, so the merchant can see
-- what went out, to whom, and what the transport said when it did not.
CREATE TABLE IF NOT EXISTS marketing_emails (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL,
  lead_id TEXT,
  kind TEXT NOT NULL,
  recipient TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK(status IN ('sent','failed','skipped')),
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_marketing_emails_store ON marketing_emails(store_id,created_at DESC);

-- Capture attempts per client, so one browser cannot fill a merchant's list.
CREATE TABLE IF NOT EXISTS marketing_capture_attempts (
  ip_hash TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL DEFAULT 0,
  window_started_at INTEGER NOT NULL
);

ALTER TABLE orders ADD COLUMN customer_email TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN discount_egp INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN coupon_code TEXT NOT NULL DEFAULT '';

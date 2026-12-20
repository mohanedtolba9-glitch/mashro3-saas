ALTER TABLE stores ADD COLUMN whatsapp_phone TEXT NOT NULL DEFAULT '';
ALTER TABLE stores ADD COLUMN payment_instructions TEXT NOT NULL DEFAULT '';
ALTER TABLE stores ADD COLUMN delivery_fee INTEGER NOT NULL DEFAULT 0 CHECK(delivery_fee>=0);

ALTER TABLE orders ADD COLUMN customer_phone_alt TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN governorate TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN district TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN latitude REAL;
ALTER TABLE orders ADD COLUMN longitude REAL;
ALTER TABLE orders ADD COLUMN payment_method TEXT NOT NULL DEFAULT 'cod';
ALTER TABLE orders ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'unpaid';
ALTER TABLE orders ADD COLUMN payment_note TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS admin_accounts (
  id TEXT PRIMARY KEY CHECK(id='primary'),
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS admin_recovery_codes (
  id TEXT PRIMARY KEY CHECK(id='primary'),
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_orders_payment ON orders(store_id,payment_status);

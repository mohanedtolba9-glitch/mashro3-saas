-- Platform coupon codes and global support/call availability.
CREATE TABLE IF NOT EXISTS subscription_coupons (
 id TEXT PRIMARY KEY,
 code TEXT NOT NULL UNIQUE COLLATE NOCASE,
 discount_percent INTEGER NOT NULL CHECK(discount_percent BETWEEN 1 AND 99),
 max_uses INTEGER NOT NULL CHECK(max_uses BETWEEN 1 AND 1000000),
 is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1)),
 expires_at INTEGER,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS coupon_redemptions (
 id TEXT PRIMARY KEY,
 coupon_id TEXT NOT NULL REFERENCES subscription_coupons(id) ON DELETE CASCADE,
 store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
 reference_id TEXT NOT NULL,
 reference_type TEXT NOT NULL CHECK(reference_type IN ('plan','renewal')),
 status TEXT NOT NULL DEFAULT 'reserved' CHECK(status IN ('reserved','redeemed','released')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(reference_type,reference_id)
);
CREATE INDEX IF NOT EXISTS idx_coupon_redemptions_coupon ON coupon_redemptions(coupon_id,status,created_at);
ALTER TABLE plan_payment_intents ADD COLUMN base_amount_egp INTEGER NOT NULL DEFAULT 0;
ALTER TABLE plan_payment_intents ADD COLUMN coupon_id TEXT;
ALTER TABLE plan_payment_intents ADD COLUMN coupon_code TEXT NOT NULL DEFAULT '';
ALTER TABLE plan_payment_intents ADD COLUMN coupon_discount_percent INTEGER NOT NULL DEFAULT 0;
ALTER TABLE renewal_requests ADD COLUMN base_amount_egp INTEGER NOT NULL DEFAULT 0;
ALTER TABLE renewal_requests ADD COLUMN coupon_id TEXT;
ALTER TABLE renewal_requests ADD COLUMN coupon_code TEXT NOT NULL DEFAULT '';
ALTER TABLE renewal_requests ADD COLUMN coupon_discount_percent INTEGER NOT NULL DEFAULT 0;
INSERT OR IGNORE INTO platform_settings(setting_key,setting_value) VALUES
 ('chat_availability','available'),
 ('voice_calls_enabled','0'),
 ('video_calls_enabled','0');

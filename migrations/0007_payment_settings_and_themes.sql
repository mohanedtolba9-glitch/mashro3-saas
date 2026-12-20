-- Platform-managed renewal payment destinations and tiered storefront themes.
CREATE TABLE IF NOT EXISTS platform_settings (
  setting_key TEXT PRIMARY KEY,
  setting_value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT OR IGNORE INTO platform_settings(setting_key,setting_value) VALUES
 ('payment_wallet_number','01013424033'),
 ('payment_instapay_username','mohanedtareq1926@intapay'),
 ('payment_telda_username','@mohaned192619');
ALTER TABLE stores ADD COLUMN theme_id TEXT NOT NULL DEFAULT 'classic-white';
ALTER TABLE plans ADD COLUMN theme_count INTEGER NOT NULL DEFAULT 3 CHECK(theme_count >= 3 AND theme_count <= 10);
UPDATE plans SET theme_count=CASE code WHEN 'free' THEN 3 WHEN 'starter' THEN 5 WHEN 'pro' THEN 7 WHEN 'business' THEN 10 ELSE 3 END;

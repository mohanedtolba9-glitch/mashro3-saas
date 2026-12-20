-- Subscription lifecycle and enforceable plan entitlements.
ALTER TABLE stores ADD COLUMN subscription_started_at INTEGER;
ALTER TABLE stores ADD COLUMN subscription_ends_at INTEGER;
ALTER TABLE plans ADD COLUMN products_limit INTEGER NOT NULL DEFAULT 10;
ALTER TABLE plans ADD COLUMN monthly_orders_limit INTEGER NOT NULL DEFAULT 30;
ALTER TABLE plans ADD COLUMN inventory_level TEXT NOT NULL DEFAULT 'basic';
ALTER TABLE plans ADD COLUMN analytics_level TEXT NOT NULL DEFAULT 'basic';
ALTER TABLE plans ADD COLUMN customization_level TEXT NOT NULL DEFAULT 'limited';
ALTER TABLE plans ADD COLUMN priority_support INTEGER NOT NULL DEFAULT 0;

UPDATE plans SET products_limit=10,monthly_orders_limit=30,inventory_level='basic',analytics_level='basic',customization_level='limited',priority_support=0 WHERE code='free';
UPDATE plans SET products_limit=50,monthly_orders_limit=200,inventory_level='basic',analytics_level='basic',customization_level='enhanced',priority_support=0 WHERE code='starter';
UPDATE plans SET products_limit=200,monthly_orders_limit=1000,inventory_level='advanced',analytics_level='advanced',customization_level='full',priority_support=1 WHERE code='pro';
UPDATE plans SET products_limit=-1,monthly_orders_limit=-1,inventory_level='advanced',analytics_level='advanced',customization_level='full',priority_support=2 WHERE code='business';

-- Existing stores get a fresh 30-day term from migration time.
UPDATE stores SET subscription_started_at=CAST(strftime('%s','now') AS INTEGER)*1000,
 subscription_ends_at=(CAST(strftime('%s','now') AS INTEGER)*1000)+2592000000
WHERE subscription_started_at IS NULL OR subscription_ends_at IS NULL;

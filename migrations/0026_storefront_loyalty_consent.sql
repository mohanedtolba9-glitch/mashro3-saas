-- Customer opt-in for storefront loyalty rewards.
ALTER TABLE orders ADD COLUMN loyalty_consent INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_orders_loyalty_consent ON orders(store_id,loyalty_consent,status);

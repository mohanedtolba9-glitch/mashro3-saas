ALTER TABLE stores ADD COLUMN subscription_paused_at INTEGER;
ALTER TABLE stores ADD COLUMN subscription_pause_until INTEGER;
CREATE INDEX IF NOT EXISTS idx_stores_pause_until ON stores(subscription_pause_until);

-- A customer needs to see where their order is without an account and without asking
-- the merchant. The link carries a random token, not the order number: the number is a
-- short per-store sequence a customer reads out loud, so anyone could walk it.
--
-- Existing orders get a token here so a customer who ordered before this shipped still
-- has a working link the first time the merchant sends one.
ALTER TABLE orders ADD COLUMN track_token TEXT NOT NULL DEFAULT '';

UPDATE orders SET track_token = lower(hex(randomblob(16))) WHERE track_token = '';

CREATE INDEX IF NOT EXISTS idx_orders_track_token ON orders(track_token);

-- The tracking page says when the order last moved, so a status change has to leave a
-- timestamp behind. Existing orders start from the moment they were placed.
ALTER TABLE orders ADD COLUMN updated_at TEXT NOT NULL DEFAULT '';
UPDATE orders SET updated_at = created_at WHERE updated_at = '';

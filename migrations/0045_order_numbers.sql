-- A customer needs an order number they can read out on the phone. The UUID stays the internal id
-- the API and the database use; this is a per-store sequence shown as #1042.
--
-- Applied once, through the deploy's ledger: this file contains an ALTER TABLE, which cannot run
-- twice, and the ledger is what makes that safe.
ALTER TABLE orders ADD COLUMN order_number INTEGER NOT NULL DEFAULT 0;

-- Existing orders are numbered per store in the order they were created, so a merchant's history
-- reads 1..n instead of a wall of zeroes.
UPDATE orders SET order_number = (
  SELECT COUNT(*) FROM orders earlier
  WHERE earlier.store_id = orders.store_id AND earlier.created_at <= orders.created_at
) WHERE order_number = 0;

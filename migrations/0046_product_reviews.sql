-- Reviews on a product, written by the customers who bought it.
--
-- The storefront had no way for a stranger to see that anyone had ever bought
-- anything: a product page showed a price and a stock count and nothing else.
-- A review is written against one stored order line, so only a buyer of that
-- product can leave one, and the row keeps the order it came from.
--
-- Nothing here is destructive: the table is new, so no existing product, order
-- or store changes shape.
CREATE TABLE IF NOT EXISTS product_reviews (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  -- The order the buyer proved with. Kept for the merchant's records and so a
  -- review can never be re-pointed at an order that did not contain the product.
  order_id TEXT NOT NULL,
  -- The buyer's phone, hashed. It is the identity that makes a review editable
  -- by the same customer and only once per product; the number itself is never
  -- stored here, so the table cannot leak a customer's phone.
  reviewer_phone_hash TEXT NOT NULL,
  -- First name only: a storefront shows this, never a full name.
  reviewer_name TEXT NOT NULL DEFAULT '',
  rating INTEGER NOT NULL CHECK(rating >= 1 AND rating <= 5),
  comment TEXT NOT NULL DEFAULT '',
  -- A merchant can hide a review from the storefront, never delete it. 'hidden'
  -- keeps the row and records who hid it and when.
  status TEXT NOT NULL DEFAULT 'visible' CHECK(status IN ('visible','hidden')),
  hidden_by TEXT NOT NULL DEFAULT '',
  hidden_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- One review per customer per product, whoever they are on any order.
CREATE UNIQUE INDEX IF NOT EXISTS idx_product_reviews_one_per_customer ON product_reviews(product_id, reviewer_phone_hash);
-- The storefront reads the visible reviews of one product, newest first.
CREATE INDEX IF NOT EXISTS idx_product_reviews_product ON product_reviews(product_id, status, created_at DESC);
-- The dashboard reads every review of one store.
CREATE INDEX IF NOT EXISTS idx_product_reviews_store ON product_reviews(store_id, created_at DESC);

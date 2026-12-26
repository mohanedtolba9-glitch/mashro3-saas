-- Product options: المقاس واللون, and one stock count per combination.
--
-- Until now a product was one row with one price and one stock number, so a
-- merchant selling clothes or shoes could not say "M is sold out" or "XL costs
-- 20 more". A product now carries up to a few option types, each with its
-- values, and one variant row per combination.
--
-- Everything here is additive: products without options keep working exactly as
-- they did, and the product's own stock column stays in use for them.
--
-- A variant is identified by its combination of values, joined in option order
-- with "|" (for example "M|أسود"). The label the merchant and the customer read
-- is the same values joined with " / ". Keying on the values, not on surrogate
-- ids, means re-saving a product keeps the stock of every combination whose
-- values did not change.

CREATE TABLE IF NOT EXISTS product_options (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  store_id TEXT NOT NULL,
  name TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_product_options_product ON product_options(product_id, position);

CREATE TABLE IF NOT EXISTS product_option_values (
  id TEXT PRIMARY KEY,
  option_id TEXT NOT NULL REFERENCES product_options(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  store_id TEXT NOT NULL,
  value TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_product_option_values_option ON product_option_values(option_id, position);

-- The CHECK is the oversell guard: two customers buying the last unit at the
-- same time both try to write stock-1, SQLite serialises the writes, and the
-- second one hits this constraint and rolls the whole order back with it.
CREATE TABLE IF NOT EXISTS product_variants (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  store_id TEXT NOT NULL,
  combination TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  stock INTEGER NOT NULL DEFAULT 0 CHECK(stock>=0),
  price_delta INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(product_id, combination)
);
CREATE INDEX IF NOT EXISTS idx_product_variants_product ON product_variants(product_id, active);
CREATE INDEX IF NOT EXISTS idx_product_variants_store ON product_variants(store_id);

-- The order line keeps the combination the customer chose, by id and by the
-- words they read, so an old order still says "تيشيرت — M / أسود" after the
-- merchant edits or retires the product.
ALTER TABLE order_items ADD COLUMN variant_id TEXT;
ALTER TABLE order_items ADD COLUMN variant_label TEXT;

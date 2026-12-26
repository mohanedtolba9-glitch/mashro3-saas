-- Several pictures on one product, in the order the merchant chose.
--
-- A product had a single image_url, which is not enough for anything with more
-- than one angle. The new table holds the extra pictures and their order; the
-- existing image_url column stays exactly as it is and keeps holding the cover,
-- so every reader that predates this (share cards, Open Graph tags, the card
-- image proxy, the storefront grid) still finds a picture where it always did.
--
-- Nothing is copied or rewritten here: a product with one image and no rows in
-- this table renders exactly as it did before.
CREATE TABLE IF NOT EXISTS product_images (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_product_images_product ON product_images(product_id, position);
CREATE INDEX IF NOT EXISTS idx_product_images_store ON product_images(store_id);

/* The pictures of a product, in order.
 *
 * products.image_url stays the cover: every existing reader (share cards, Open
 * Graph tags, the card image proxy, the storefront grid) reads it and none of
 * them has to change. product_images holds the ordered list, and the first row is
 * written back into image_url so the cover and the gallery can never disagree.
 *
 * A product with a single image and no rows here renders exactly as before, and
 * nothing is ever written for it.
 */
const MAX_IMAGES = 8;

export class ImageUrlError extends Error {}

export function normalizeImages(value) {
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value)) throw new ImageUrlError("images must be a list");
  const out = [];
  for (const raw of value.slice(0, MAX_IMAGES)) {
    const url = String(raw ?? "").trim().slice(0, 500);
    if (!url) continue;
    if (!/^https:\/\/\S+$/i.test(url)) throw new ImageUrlError("Image URL must start with https://");
    if (!out.includes(url)) out.push(url);
  }
  return out;
}

/* Replaces the stored list. Called only when the request carried one. */
export async function saveProductImages(env, { storeId, productId, images }) {
  await env.DB.prepare("DELETE FROM product_images WHERE product_id=? AND store_id=?").bind(productId, storeId).run();
  for (let position = 0; position < images.length; position += 1) {
    await env.DB.prepare("INSERT INTO product_images(id,product_id,store_id,url,position) VALUES(?,?,?,?,?)")
      .bind(crypto.randomUUID(), productId, storeId, images[position], position)
      .run();
  }
}

/* One query for a whole page of products, grouped by product id. */
export async function imagesByProduct(env, storeId) {
  const grouped = new Map();
  try {
    const rows = await env.DB.prepare("SELECT product_id,url FROM product_images WHERE store_id=? ORDER BY product_id ASC, position ASC, rowid ASC")
      .bind(storeId)
      .all();
    for (const row of rows.results || []) {
      if (!grouped.has(row.product_id)) grouped.set(row.product_id, []);
      grouped.get(row.product_id).push(row.url);
    }
  } catch (error) {
    // A store whose database predates the table still renders its single image.
    console.error("Product images unavailable", error?.message || error);
  }
  return grouped;
}

/* The cover for a product: its first stored image, else the old image_url. */
export function coverFor(product, grouped) {
  const list = grouped?.get(product.id) || [];
  return list.length ? list[0] : String(product.image_url || "");
}

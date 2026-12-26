/* The merchant's view of the reviews left on their products.
 *
 * A storefront only ever shows visible reviews; this list is the moderation view,
 * so it includes the ones the merchant hid and says who hid them. Reads are
 * scoped to the signed-in owner's store.
 */
import { json, fail, userFrom, getStore } from "./_lib.js";

export async function onRequestGet({ request, env }) {
  const user = await userFrom(request, env);
  if (!user) return fail("Please sign in", 401);
  const store = await getStore(env, user.id) || await env.DB.prepare("SELECT * FROM stores WHERE owner_id=? ORDER BY created_at DESC LIMIT 1").bind(user.id).first();
  if (!store) return fail("Store not found", 404);
  const rows = await env.DB.prepare(
    "SELECT r.id,r.product_id,r.reviewer_name,r.rating,r.comment,r.status,r.hidden_by,r.hidden_at,r.created_at,r.updated_at,p.name AS product_name FROM product_reviews r LEFT JOIN products p ON p.id=r.product_id WHERE r.store_id=? ORDER BY r.created_at DESC, r.rowid DESC LIMIT 300",
  )
    .bind(store.id)
    .all();
  const reviews = (rows.results || []).map((row) => ({
    id: row.id,
    product_id: row.product_id,
    product_name: row.product_name || "",
    name: String(row.reviewer_name || "").split(" ")[0] || "",
    rating: Number(row.rating),
    comment: row.comment || "",
    status: row.status === "hidden" ? "hidden" : "visible",
    hidden_by: row.hidden_by || "",
    hidden_at: row.hidden_at || null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }));
  const visible = reviews.filter((row) => row.status === "visible");
  const average = visible.length ? Math.round((visible.reduce((sum, row) => sum + row.rating, 0) / visible.length) * 10) / 10 : 0;
  return json({ reviews, totals: { all: reviews.length, visible: visible.length, hidden: reviews.length - visible.length, average } });
}

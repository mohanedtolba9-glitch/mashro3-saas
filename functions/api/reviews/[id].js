/* Hiding a review, and the only moderation a merchant has over one.
 *
 * A genuine review is never deleted: the row stays, its status becomes 'hidden',
 * and the merchant who hid it is recorded with the time. Hiding is reversible by
 * the same merchant; there is no route that removes the row.
 */
import { json, fail, body, userFrom, getStore } from "../_lib.js";

export async function onRequestPatch({ request, env, params }) {
  const user = await userFrom(request, env);
  if (!user) return fail("Please sign in", 401);
  const store = await getStore(env, user.id) || await env.DB.prepare("SELECT * FROM stores WHERE owner_id=? ORDER BY created_at DESC LIMIT 1").bind(user.id).first();
  if (!store) return fail("Store not found", 404);
  const data = await body(request);
  if (!data || typeof data.hidden !== "boolean") return fail("حدد إخفاء التقييم أو إظهاره");
  const existing = await env.DB.prepare("SELECT id,status FROM product_reviews WHERE id=? AND store_id=?").bind(params.id, store.id).first();
  if (!existing) return fail("Review not found", 404);
  const actor = String(user.email || user.id || "").slice(0, 190);
  if (data.hidden) {
    await env.DB.prepare("UPDATE product_reviews SET status='hidden',hidden_by=?,hidden_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND store_id=?")
      .bind(actor, params.id, store.id)
      .run();
  } else {
    await env.DB.prepare("UPDATE product_reviews SET status='visible',hidden_by='',hidden_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND store_id=?")
      .bind(params.id, store.id)
      .run();
  }
  const row = await env.DB.prepare("SELECT id,status,hidden_by,hidden_at FROM product_reviews WHERE id=?").bind(params.id).first();
  return json({ ok: true, review: { id: row.id, status: row.status, hidden_by: row.hidden_by || "", hidden_at: row.hidden_at || null } });
}

/* Deleting a genuine review is refused on purpose, with an explanation rather
   than a bare 405, so nobody mistakes it for a bug and adds one later. */
export async function onRequestDelete() {
  return fail("التقييمات الحقيقية متتحذفش. تقدر تخفيها من المتجر بس، والسجل بيفضل محفوظ.", 405);
}

/* POST /api/public/marketing/cart  - the cart a captured address left behind
   GET  /api/public/marketing/cart?t=<restore token>  - what that link restores

   The storefront keeps the restore token from the popup and posts the cart
   again whenever it changes, so the abandoned-cart email can name the products
   the customer actually picked. Prices are always read from the database here;
   the browser's numbers are never trusted or stored as a quote.
*/
import { json, fail, body, clean, getPublicStore } from "../../_lib.js";
import { cartByToken, snapshotCart } from "../../_marketing-email.js";

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const cart = await cartByToken(env, url.searchParams.get("t") || "");
  if (!cart) return fail("السلة غير موجودة", 404);
  let items = [];
  try { items = JSON.parse(cart.items_json || "[]"); } catch { items = []; }
  return json({
    ok: true,
    store_slug: cart.store_slug,
    store_name: cart.store_name,
    status: cart.status,
    items: items.map(line => ({ product_id: line.product_id, variant_id: line.variant_id || null, name: line.name, variant_label: line.variant_label || "", quantity: Number(line.quantity || 0) })),
  });
}

export async function onRequestPost({ request, env }) {
  const payload = await body(request);
  if (!payload) return fail("بيانات غير صحيحة");
  const cart = await cartByToken(env, payload.token);
  if (!cart) return fail("السلة غير موجودة", 404);
  const store = await getPublicStore(env, clean(payload.slug, 60));
  if (!store || store.id !== cart.store_id) return fail("المتجر غير متاح", 404);
  /* An emailed or recovered cart is finished: a late change from a stale tab
     must not put it back in the queue. */
  if (!["open", "sending"].includes(String(cart.status))) return json({ ok: true, ignored: true });
  const lead = { id: cart.lead_id, email: cart.email };
  const saved = await snapshotCart(env, { storeId: store.id, lead, items: payload.items || [] });
  return json({ ok: true, subtotal: saved?.subtotal ?? 0 });
}

/* POST /api/public/store/<slug>/coupon

   The checkout asks this before it places an order so the summary can show the
   discount while the customer is still looking at it. The answer is a preview:
   the order endpoint claims the code itself and recomputes the discount from
   its own subtotal, so a tampered preview buys nothing.
*/
import { json, fail, body, clean, getPublicStore } from "../../../_lib.js";
import { claimCoupon } from "../../../_marketing-email.js";

/* Preview only: claim and immediately release, so a code that is already used
   answers honestly without being consumed by looking at it. */
export async function onRequestPost({ request, env, params }) {
  const payload = await body(request);
  if (!payload) return fail("بيانات غير صحيحة");
  const store = await getPublicStore(env, params.slug);
  if (!store) return fail("المتجر غير متاح", 404);
  const code = clean(payload.code, 32).toUpperCase().replace(/\s+/g, "");
  if (!code) return fail("اكتب كود الخصم", 400);
  let coupon = null;
  try {
    coupon = await claimCoupon(env, store.id, code);
  } catch {
    return fail("التحقق من الكود غير متاح دلوقتي", 503);
  }
  if (!coupon) return fail("الكود غير صحيح أو اتستخدم قبل كده", 404);
  const { releaseCoupon } = await import("../../../_marketing-email.js");
  await releaseCoupon(env, coupon.id);
  const subtotal = Math.max(0, Number(payload.subtotal) || 0);
  const discount = Math.min(subtotal, Math.round(subtotal * Number(coupon.discount_percent || 0) / 100));
  return json({ ok: true, code: coupon.code, percent: Number(coupon.discount_percent || 0), discount });
}

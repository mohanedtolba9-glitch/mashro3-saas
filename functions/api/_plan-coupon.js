/* Discount codes on the plan payment page.
 *
 * A merchant who is paying for a plan types a code in the payment screen and the
 * discount is applied here, on the server. Nothing the browser sends is trusted:
 * the request carries a code and nothing else, the percentage comes from the
 * subscription_coupons row, and the amount is recomputed from the intent's own
 * pre-coupon price.
 *
 * The pre-coupon price is derived, never stored twice:
 *   - a one-time upgrade owes price(target tier) - price(current tier);
 *   - the legacy monthly path already stores its pre-coupon amount in
 *     base_amount_egp (see plan-payment-intents.js).
 * Deriving it means re-applying a different code always discounts the same
 * original price instead of compounding on the last discount.
 */

/* How a coupon row stands right now: null when it can be used, otherwise the
 * message and status the merchant sees. `usedCount` counts this intent's own
 * reservation out, so re-applying the code a merchant already holds is not
 * mistaken for the code being spent. */
export function couponProblem({coupon, usedCount = 0, now = Date.now()} = {}) {
  if (!coupon || Number(coupon.is_active) !== 1) {
    return {status: 404, message: "كود الخصم غير صحيح أو غير متاح"};
  }
  const expiresAt = Number(coupon.expires_at || 0);
  if (expiresAt > 0 && expiresAt <= Number(now)) {
    return {status: 400, message: "انتهت صلاحية كود الخصم"};
  }
  const maxUses = Number(coupon.max_uses);
  if (Number.isFinite(maxUses) && maxUses >= 0 && Number(usedCount) >= maxUses) {
    return {status: 409, message: "تم استخدام الحد الأقصى لهذا الكوبون"};
  }
  return null;
}

/* Whole pounds, the same rounding the rest of the money code uses. */
export function discountedAmount(base, percent) {
  const amount = Number(base);
  const rate = Number(percent);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  if (!Number.isFinite(rate) || rate <= 0) return Math.round(amount);
  const clamped = Math.min(99, rate);
  return Math.round(amount * (100 - clamped) / 100);
}

/* What the merchant owes before any code is applied.
 *
 * prices.oneTime maps a plan code to its one-time price. When the plans table
 * cannot supply a tier price (a database that has not had migration 0041), the
 * last resort is the stored amount, un-discounted when the intent already
 * carries a code, so a second code cannot stack on the first. */
export function preCouponAmount(intent, prices = {}) {
  const oneTime = prices.oneTime || {};
  const amount = Number(intent?.amount_egp || 0);
  const kind = String(intent?.grant_kind || "");

  if (kind === "one_time") {
    const target = Number(oneTime[intent.requested_plan] || 0);
    const credit = Math.max(0, Number(oneTime[intent.current_plan] || 0));
    const due = target - credit;
    if (Number.isFinite(due) && due > 0) return due;
  } else {
    const base = Number(intent?.base_amount_egp || 0);
    if (Number.isFinite(base) && base > 0) return base;
  }

  const percent = Number(intent?.coupon_discount_percent || 0);
  if (percent > 0 && percent < 100 && amount > 0) {
    return Math.round(amount * 100 / (100 - percent));
  }
  return amount;
}

/* The lines the payment screen shows once a code is applied. */
export function couponSummary({base, amount, code, percent}) {
  const before = Number(base || 0);
  const after = Number(amount || 0);
  return {
    code: String(code || ""),
    coupon_code: String(code || ""),
    discount_percent: Number(percent || 0),
    pre_coupon_amount_egp: before,
    amount_egp: after,
    discount_egp: Math.max(0, before - after)
  };
}

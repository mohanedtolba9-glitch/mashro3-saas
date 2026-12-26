/* The free tier is capped: the first N stores on it, platform-wide, and then it
 * closes and new merchants buy a paid tier.
 *
 * The cap is a platform setting (`free_tier_cap`, default 20) so it can change
 * without a deploy. It counts stores that are on the free plan and still alive —
 * active or suspended, not archived, cancelled or deleted.
 *
 * A place is freed when a store leaves the free plan: an upgrade changes
 * stores.plan, so the store stops counting and the next visitor can take the
 * place. That is intended — the cap limits how many stores sit on the free tier
 * at any time, not how many ever used it.
 */

export const DEFAULT_FREE_TIER_CAP = 20;

export function freeTierState({count, cap}) {
  const safeCap = Number.isInteger(Number(cap)) && Number(cap) >= 0 ? Number(cap) : DEFAULT_FREE_TIER_CAP;
  const safeCount = Math.max(0, Number(count) || 0);
  const remaining = Math.max(0, safeCap - safeCount);
  return {cap: safeCap, count: safeCount, remaining, open: remaining > 0};
}

export async function freeTierCap(env) {
  try {
    const row = await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='free_tier_cap'").first();
    const value = Number(row?.setting_value);
    return Number.isInteger(value) && value >= 0 ? value : DEFAULT_FREE_TIER_CAP;
  } catch {
    return DEFAULT_FREE_TIER_CAP;
  }
}

export async function freeTierCount(env) {
  try {
    const row = await env.DB.prepare(
      "SELECT COUNT(*) total FROM stores s WHERE s.plan='free' AND s.status IN ('active','suspended') " +
      "AND NOT EXISTS (SELECT 1 FROM archived_accounts a WHERE a.original_store_id=s.id OR a.original_user_id=s.owner_id)"
    ).first();
    return Number(row?.total || 0);
  } catch {
    try {
      const row = await env.DB.prepare("SELECT COUNT(*) total FROM stores WHERE plan='free' AND status IN ('active','suspended')").first();
      return Number(row?.total || 0);
    } catch {
      return 0;
    }
  }
}

export async function freeTierStatus(env) {
  return freeTierState({count: await freeTierCount(env), cap: await freeTierCap(env)});
}

/* The message a visitor sees when the free places are gone: it names the paid
 * tiers and their one-time prices straight from the plans table. */
export function freeTierClosedMessage(plans) {
  const paid = (plans || []).filter(plan => plan.code !== "free" && Number(plan.is_active) === 1)
    .sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0))
    .map(plan => `${plan.name} ${Number(plan.one_time_price || 0).toLocaleString("en-US")} جنيه`)
    .join(" · ");
  return "أماكن الباقة المجانية اتاخدت كلها." + (paid ? ` تقدر تفتح متجرك بباقة مدفوعة بدفعة واحدة: ${paid}.` : "") + " تواصل معانا لو محتاج مساعدة في الاختيار.";
}

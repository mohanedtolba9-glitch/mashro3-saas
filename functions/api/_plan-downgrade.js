/* What a store actually loses when it moves down a tier.
 *
 * BAYNZO sells a tier once, so a downgrade is not a smaller bill: it is the same
 * store giving up part of what it already paid for. That is why the merchant sees
 * this list before anything moves, and why every line here is a fact about his own
 * store (how many campaigns he has, how many products sit above the new limit)
 * rather than a generic feature table.
 *
 * The list is derived from the same catalogue the API gates read
 * (functions/api/_plan-catalog.js), so a capability cannot be lost on screen and
 * kept in the product, or the other way round.
 *
 * Nothing here deletes data. A downgrade closes screens and stops writes; the rows
 * stay where they are, which is what the merchant is told.
 */
import {FEATURES, PLAN_ORDER, planAllows, planRank, THEME_ACCESS} from "./_plan-catalog.js";

/* Display names for the ten themes, so a loss reads as "Royal Gold" instead of
 * "royal-gold". Ids are the ones THEME_ACCESS and the storefront use. */
export const THEME_NAMES = {
  "classic-white": "Classic White",
  "minimal-sand": "Minimal Sand",
  "clean-blue": "Clean Blue",
  "urban-dark": "Urban Night",
  "botanical": "Botanical",
  "royal-gold": "Royal Gold",
  "ocean-glass": "Ocean Glass",
  "obsidian-luxe": "Obsidian Luxe",
  "midnight-violet": "Midnight Violet",
  "emerald-elite": "Emerald Elite"
};

/* Short titles for the screen. The catalogue's own copy is a full sentence, which
 * is right on the pricing page and too long for a loss row. */
const SHORT_TITLES = {
  "theme-all": {ar: "كل القوالب العشرة", en: "All ten storefront themes"},
  "loyalty": {ar: "نقاط الولاء", en: "Loyalty points"},
  "referrals": {ar: "كود الإحالة", en: "Referral code"},
  "csv-export": {ar: "تصدير CSV", en: "CSV export"},
  "product-options": {ar: "خيارات المنتج (مقاس ولون)", en: "Product options (size and colour)"},
  "product-images-multiple": {ar: "أكتر من صورة للمنتج", en: "More than one photo per product"},
  "storefront-search-sort": {ar: "البحث والترتيب في المتجر", en: "Storefront search and sort"},
  "campaigns": {ar: "حملات التسويق", en: "Marketing campaigns"},
  "marketing-links": {ar: "روابط التسويق بعدّاد", en: "Marketing links with counters"},
  "analytics-advanced": {ar: "التحليلات المتقدمة", en: "Advanced analytics"},
  "inventory-advanced": {ar: "تنبيه المخزون وتوقع النفاد", en: "Low-stock alerts and the stockout forecast"},
  "support-priority": {ar: "أولوية في الدعم", en: "Support priority"},
  "product-reviews": {ar: "تقييمات العملاء", en: "Customer reviews"},
  "merchant-order-email": {ar: "إيميل الطلب لصاحب المتجر", en: "Order email to the merchant"},
  "setup-with-us": {ar: "تجهيز المتجر معانا", en: "Store setup with our team"},
  "support-top": {ar: "أعلى أولوية في الدعم", en: "Top-priority support"},
  "whatsapp-order-button": {ar: "زرار «اطلب على واتساب»", en: "The WhatsApp order button"}
};

/* What each lost capability actually does once the plan is lower. Every sentence
 * is the behaviour the code already has, not a warning written for the screen. */
const EFFECTS = {
  "theme-all": {ar: "مش هتقدر تختار غير القوالب التلاتة الأساسية.", en: "Only the three basic themes stay selectable."},
  "loyalty": {ar: "شاشة نقاط الولاء بتقفل. الرصيد المسجل مش بيتمسح.", en: "The loyalty screen closes. Recorded balances are not deleted."},
  "referrals": {ar: "كود الإحالة بيقف، ومفيش نقاط جديدة بتتحسب.", en: "The referral code stops earning new points."},
  "csv-export": {ar: "زرار تصدير CSV بيختفي من المنتجات والطلبات.", en: "The CSV export button disappears from products and orders."},
  "product-options": {ar: "الخيارات الموجودة بتفضل شغالة في المتجر، بس مش هتقدر تعدّلها أو تضيف خيارات جديدة.", en: "Existing options keep working on the storefront, but you cannot edit them or add new ones."},
  "product-images-multiple": {ar: "الصور الزيادة بتفضل ظاهرة، بس مش هتقدر تضيف صور جديدة.", en: "Extra photos stay visible, but you cannot add new ones."},
  "storefront-search-sort": {ar: "خانة البحث والترتيب بتختفي من واجهة المتجر.", en: "The search box and sort control disappear from the storefront."},
  "campaigns": {ar: "شاشة الحملات بتقفل. الحملات المحفوظة بتفضل في قاعدة البيانات.", en: "The campaigns screen closes. Saved campaigns stay in the database."},
  "marketing-links": {ar: "الروابط وعدّاداتها بتقف. الروابط المحفوظة بتفضل موجودة.", en: "The links and their counters stop. Saved links stay."},
  "analytics-advanced": {ar: "مبيعات آخر ٧ أيام وأفضل المنتجات بتختفي من اللوحة. الأرقام القديمة بتفضل محفوظة.", en: "Last 7 days of sales and the top products disappear from the dashboard. The old numbers stay stored."},
  "inventory-advanced": {ar: "تنبيه المخزون المنخفض وتوقع النفاد بيقفوا، والكمية لكل منتج بتفضل زي ما هي.", en: "Low-stock alerts and the stockout forecast stop; per-product stock is unchanged."},
  "support-priority": {ar: "تذاكرك بترجع للدور العادي مع باقي المتاجر.", en: "Your tickets go back to the normal queue."},
  "product-reviews": {ar: "التقييمات بتختفي من صفحة المنتج، ومش بتتمسح.", en: "Reviews disappear from the product page; they are not deleted."},
  "merchant-order-email": {ar: "إيميل الطلب بيقف. إشعار تليجرام بيفضل شغال.", en: "The order email stops. The Telegram alert keeps working."},
  "setup-with-us": {ar: "التجهيز مع فريق BAYNZO مش متاح على الباقة الأقل.", en: "Setup with the BAYNZO team is not available on the lower tier."},
  "support-top": {ar: "أعلى أولوية دعم مش متاحة.", en: "Top-priority support is not available."},
  "whatsapp-order-button": {ar: "زرار واتساب بيختفي من المنتج وصفحة الطلب.", en: "The WhatsApp button disappears from the product and the order page."}
};

/* Countable capabilities: what to count, and how the number reads. `key` is the
 * field the endpoint fills from the merchant's own rows. */
export const LOSS_COUNTERS = {
  "campaigns": {
    key: "campaigns",
    sql: "SELECT COUNT(*) total FROM marketing_campaigns WHERE store_id=?",
    ar: {one: "حملة واحدة محفوظة", two: "حملتين محفوظتين", few: "{n} حملات محفوظة", many: "{n} حملة محفوظة"},
    en: {one: "1 saved campaign", many: "{n} saved campaigns"}
  },
  "marketing-links": {
    key: "marketing_links",
    sql: "SELECT COUNT(*) total FROM marketing_links WHERE store_id=?",
    ar: {one: "رابط واحد متسجل", two: "رابطين متسجلين", few: "{n} روابط متسجلة", many: "{n} رابط متسجل"},
    en: {one: "1 tracked link", many: "{n} tracked links"}
  },
  "product-reviews": {
    key: "reviews",
    sql: "SELECT COUNT(*) total FROM product_reviews WHERE store_id=?",
    ar: {one: "تقييم واحد", two: "تقييمين", few: "{n} تقييمات", many: "{n} تقييم"},
    en: {one: "1 review", many: "{n} reviews"}
  },
  "loyalty": {
    key: "loyalty_accounts",
    sql: "SELECT COUNT(*) total FROM storefront_loyalty_accounts WHERE store_id=?",
    ar: {one: "حساب عميل واحد بالنقاط", two: "حسابين عملاء بالنقاط", few: "{n} حسابات عملاء بالنقاط", many: "{n} حساب عميل بالنقاط"},
    en: {one: "1 customer with points", many: "{n} customers with points"}
  },
  "referrals": {
    key: "referral_codes",
    sql: "SELECT COUNT(*) total FROM referral_codes WHERE store_id=?",
    ar: {one: "كود إحالة واحد", two: "كودين إحالة", few: "{n} أكواد إحالة", many: "{n} كود إحالة"},
    en: {one: "1 referral code", many: "{n} referral codes"}
  },
  "product-options": {
    key: "products_with_options",
    sql: "SELECT COUNT(DISTINCT product_id) total FROM product_options WHERE store_id=?",
    ar: {one: "منتج واحد عليه خيارات", two: "منتجين عليهم خيارات", few: "{n} منتجات عليهم خيارات", many: "{n} منتج عليهم خيارات"},
    en: {one: "1 product with options", many: "{n} products with options"}
  },
  "product-images-multiple": {
    key: "products_with_gallery",
    sql: "SELECT COUNT(DISTINCT product_id) total FROM product_images WHERE store_id=?",
    ar: {one: "منتج واحد بصور زيادة", two: "منتجين بصور زيادة", few: "{n} منتجات بصور زيادة", many: "{n} منتج بصور زيادة"},
    en: {one: "1 product with extra photos", many: "{n} products with extra photos"}
  }
};

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";

export function arabicNumber(value) {
  return String(Number(value) || 0).replace(/[0-9]/g, digit => AR_DIGITS[Number(digit)]);
}

/* Arabic counts in four buckets, the way the language actually counts. */
export function arabicCount(value, forms) {
  const n = Math.abs(Number(value) || 0);
  const filled = form => String(form || "").replace("{n}", arabicNumber(n));
  if (n === 1) return filled(forms.one);
  if (n === 2) return filled(forms.two);
  if (n >= 3 && n <= 10) return filled(forms.few);
  return filled(forms.many);
}

export function englishCount(value, forms) {
  const n = Math.abs(Number(value) || 0);
  return String((n === 1 ? forms.one : forms.many) || "").replace("{n}", String(n));
}

export function countLabel(value, forms) {
  const n = Number(value) || 0;
  if (!forms || n <= 0) return {ar: "", en: ""};
  return {ar: arabicCount(n, forms.ar), en: englishCount(n, forms.en)};
}

/* A downgrade is a strictly lower tier. Anything else is not this flow's business:
 * an upgrade is priced by _plan-pricing.js, and the same tier is a no-op. */
export function isDowngrade(fromPlan, toPlan) {
  const from = planRank(fromPlan);
  const to = planRank(toPlan);
  return from >= 0 && to >= 0 && to < from;
}

/* The theme a store falls back to when its own theme is not in the lower tier.
 * Classic White is the free default and is in every tier. */
export function themeFallback(targetPlan) {
  const id = "classic-white";
  return THEME_ACCESS[id] && planRank(targetPlan) >= PLAN_ORDER.indexOf(THEME_ACCESS[id]) ? id : null;
}

export function themeAllowedOn(themeId, targetPlan) {
  const tier = THEME_ACCESS[themeId];
  return Boolean(tier) && planRank(targetPlan) >= PLAN_ORDER.indexOf(tier);
}

/* The loss list for one store moving to `targetPlan`.
 *
 * store        the stores row (plan, theme_id, legacy_access)
 * currentPlan  the plans row the store is on now (or the code)
 * targetPlan   the plans row it would move to
 * counts       numbers already read from the merchant's own rows
 *
 * Returns [] when the move is not a downgrade, so a caller can use the length as
 * "is there anything to warn about".
 */
export function downgradeLosses({store, currentPlan, targetPlan, counts = {}}) {
  const losses = [];
  if (!store || !targetPlan) return losses;
  const current = currentPlan || store.plan;
  if (!isDowngrade(current, targetPlan)) return losses;

  /* 1. Capacity: products above the lower tier's limit. Nothing is hidden; the
   * merchant simply cannot add another product until he is back under the limit
   * (functions/api/products.js refuses the write, the storefront keeps showing
   * every product that is there now). */
  const limit = Number(targetPlan.products_limit ?? 0);
  const active = Number(counts.active_products || 0);
  if (limit >= 0 && active > limit) {
    const over = active - limit;
    losses.push({
      id: "product-limit",
      group: "store",
      ar: "منتجات فوق حد الباقة الجديدة",
      en: "Products over the new plan's limit",
      count: over,
      count_ar: arabicCount(over, {one: "منتج واحد فوق الحد", two: "منتجين فوق الحد", few: "{n} منتجات فوق الحد", many: "{n} منتج فوق الحد"}),
      count_en: englishCount(over, {one: "1 product over the limit", many: "{n} products over the limit"}),
      effect_ar: "منتجاتك الحالية (" + arabicNumber(active) + ") بتفضل ظاهرة في المتجر، بس مش هتقدر تضيف منتج جديد لحد ما العدد ينزل لـ" + arabicNumber(limit) + ".",
      effect_en: "Your " + active + " products stay live, but you cannot add another one until the count is back under " + limit + "."
    });
  }

  /* 2. The theme the store is wearing, when the lower tier does not include it. */
  const themeId = String(store.theme_id || "classic-white");
  if (!themeAllowedOn(themeId, targetPlan)) {
    const name = THEME_NAMES[themeId] || themeId;
    losses.push({
      id: "theme-reset",
      group: "store",
      ar: "قالب المتجر الحالي",
      en: "Your current store theme",
      count: null,
      count_ar: name,
      count_en: name,
      effect_ar: "هيرجع لقالب Classic White بعد النزول.",
      effect_en: "It falls back to Classic White after the downgrade."
    });
  }

  /* 3. Capabilities. A grandfathered store (legacy_access=1) keeps every feature
   * whatever tier it sits on, so for it the only real losses are capacity and the
   * theme: saying otherwise would be a false warning. */
  const grandfathered = Number(store.legacy_access) === 1;
  if (!grandfathered) {
    const themeAlreadyListed = losses.some(item => item.id === "theme-reset");
    for (const feature of FEATURES) {
      if (feature.id === "theme-all" && themeAlreadyListed) continue;
      if (!planAllows(current, feature.id)) continue;
      if (planAllows(targetPlan, feature.id)) continue;
      const title = SHORT_TITLES[feature.id] || {ar: feature.ar, en: feature.en};
      const counter = LOSS_COUNTERS[feature.id];
      const count = counter ? Number(counts[counter.key] || 0) : null;
      const label = counter ? countLabel(count, counter) : {ar: "", en: ""};
      const effect = EFFECTS[feature.id] || {ar: "", en: ""};
      losses.push({
        id: feature.id,
        group: feature.group,
        tier: feature.tier,
        ar: title.ar,
        en: title.en,
        count: counter ? count : null,
        count_ar: label.ar,
        count_en: label.en,
        effect_ar: effect.ar,
        effect_en: effect.en
      });
    }
  }

  return losses;
}

/* One line for a Telegram alert and for the request's note: what was agreed to be
 * lost, short enough to read on a phone. */
export function downgradeSummaryText(losses, {fromName, toName, language = "ar"} = {}) {
  const items = (losses || []).map(item => {
    const count = language === "ar" ? item.count_ar : item.count_en;
    const title = language === "ar" ? item.ar : item.en;
    return count ? title + " (" + count + ")" : title;
  });
  const head = language === "ar"
    ? "طلب نزول من " + (fromName || "") + " لـ" + (toName || "") + " · " + arabicNumber(items.length) + " بند"
    : "Downgrade from " + (fromName || "") + " to " + (toName || "") + " · " + items.length + " items";
  return [head, ...items].join(language === "ar" ? " — " : " — ");
}

/* Apply the lower tier. Deliberately separate from grantPlan(): nothing here is a
 * purchase, so no invoice is written and no amount is recorded as paid.
 *
 * - A one-time store stays one-time: no end date, no monthly price.
 * - A legacy monthly store keeps its own billing fields; only the tier and its
 *   monthly figure follow the plan it moved to, because that is what it pays for.
 * - A theme the lower tier does not include falls back to Classic White, which is
 *   what the merchant was told on the preview screen.
 */
export async function applyDowngrade(env, {store, requestedPlan, targetPlan, now = Date.now()}) {
  if (!store) return {ok: false, reason: "store_not_found"};
  const legacyMonthly = Number(store.subscription_ends_at || 0) > 0 || Number(store.monthly_price_egp || 0) > 0;
  const themeId = String(store.theme_id || "classic-white");
  const resetTheme = !themeAllowedOn(themeId, targetPlan);
  const themeValue = resetTheme ? (themeFallback(targetPlan) || "classic-white") : themeId;
  const monthly = Number(targetPlan?.monthly_price || 0);
  if (legacyMonthly) {
    await env.DB.prepare("UPDATE stores SET plan=?,monthly_price_egp=?,subscription_amount_egp=?,theme_id=? WHERE id=?")
      .bind(requestedPlan, monthly, monthly, themeValue, store.id).run();
  } else {
    await env.DB.prepare("UPDATE stores SET plan=?,monthly_price_egp=0,subscription_amount_egp=0,subscription_ends_at=NULL,theme_id=? WHERE id=?")
      .bind(requestedPlan, themeValue, store.id).run();
  }
  return {ok: true, theme_reset: resetTheme, theme_id: themeValue, legacy_monthly: legacyMonthly, applied_at: now};
}

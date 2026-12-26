/* Public pricing section for the BAYNZO landing page.
 *
 * Pure string renderer: it takes the plan rows and the feature catalogue from
 * GET /api/plans (which reads functions/api/_plan-catalog.js, the same file the
 * API gates enforce) and returns the four plan cards. No DOM access, so
 * scripts/test-plan-pricing.mjs can render it in Node and check every card.
 *
 * The store is sold once: each paid card shows one one-time price, and the free
 * plan has no end date. There is no monthly price and no annual total here.
 */

const PLAN_GLYPH = {free: "◇", starter: "✦", pro: "♛", business: "⬡"};

const COPY = {
  ar: {
    free: "مجانًا",
    noLimit: "من غير مدة",
    freeNote: "من غير بطاقة دفع ومن غير تجديد",
    once: "دفعة واحدة",
    onceNote: "بتدفع مرة واحدة · مفيش اشتراك شهري",
    products: "المنتجات",
    orders: "الطلبات",
    themes: "قوالب المتجر",
    unlimited: "بلا حد",
    included: "اللي بتاخده في الباقة",
    locked: "متاح في باقة أعلى",
    features: "ميزة",
    inherits: "وكل اللي في باقة",
    lockedMore: "كمان في باقات أعلى",
    newBadge: "جديد",
    ctaFree: "ابدأ مجانًا",
    ctaRequest: "اطلب",
    cardFree: "الباقة المجانية مفتوحة من غير مدة."
  },
  en: {
    free: "Free",
    noLimit: "no time limit",
    freeNote: "No card and no renewal",
    once: "one time",
    onceNote: "You pay once · no monthly subscription",
    products: "Products",
    orders: "Orders",
    themes: "Store themes",
    unlimited: "Unlimited",
    included: "What this plan includes",
    locked: "Available on a higher plan",
    features: "features",
    inherits: "Plus everything in",
    lockedMore: "more on the higher plans",
    newBadge: "New",
    ctaFree: "Start free",
    ctaRequest: "Request",
    cardFree: "The free plan never expires."
  }
};

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[ch]));
}

export function planMark(code) {
  return '<span class="plan-mark plan-mark-' + esc(code) + '" aria-label="' + esc(code) + '">' + (PLAN_GLYPH[code] || "◇") + "</span>";
}

/* Arabic counts a noun differently at 1, 2, 3-10 and 11+, so "7 ميزة" reads as a
 * mistake on a card. English keeps the digit and the plural. */
function featureCount(count, lang) {
  const n = Number(count) || 0;
  if (lang !== "ar") return n + " " + (n === 1 ? "feature" : "features");
  if (n === 2) return n + " ميزتين";
  if (n >= 3 && n <= 10) return n + " ميزات";
  return n + " ميزة";
}

/* The locked line counts what is not on this plan without naming every row. */
function lockedText(count, lang) {
  return lang === "ar"
    ? "+ " + featureCount(count, "ar") + " كمان في باقات أعلى"
    : "+ " + count + " more on the higher plans";
}

function label(feature, lang) {
  return lang === "ar" ? feature.ar : feature.en;
}

function capacityText(value, text) {
  return Number(value) < 0 ? text.unlimited : String(value);
}

function priceBlock(plan, copy, formatPrice) {
  const price = Number(plan.one_time_price || 0);
  if (plan.code === "free" || price === 0) {
    return '<div class="plan-public-price"><strong>' + copy.free + "</strong><small>" + copy.noLimit + "</small>" +
      '<span class="plan-once-tag">' + copy.freeNote + "</span></div>";
  }
  return '<div class="plan-public-price"><div class="price-main"><strong>' + formatPrice(price) + "</strong><span>" + copy.once + "</span></div>" +
    '<span class="plan-once-tag">' + copy.onceNote + "</span></div>";
}

function featureItem(feature, options) {
  const {lang, allowed, badge, upgradeTo} = options;
  const cls = allowed ? "plan-feature-item has" : "plan-feature-item missing";
  const icon = allowed ? "✓" : "✕";
  const badgeHtml = badge ? '<em class="plan-new-badge">' + badge + "</em>" : "";
  const tierHtml = allowed ? "" : '<b class="plan-feature-target">' + esc(upgradeTo) + "</b>";
  return '<li class="' + cls + '" data-feature="' + esc(feature.id) + '"><i aria-hidden="true">' + icon + "</i><span>" + esc(label(feature, lang)) + "</span>" + badgeHtml + tierHtml + "</li>";
}

/* One card's feature list: only what this plan actually gets.
 *
 * The four plans used to repeat every feature on every card, ticked or crossed,
 * which is why they read as the same plan four times. A card now lists the
 * features that first appear on this plan, one line that says it also carries
 * everything from the plan below, and one line that counts what is still locked.
 */
function featureBlock(plan, catalogue, copy, lang, planNames, previousPlanName) {
  const features = catalogue.features || [];
  const groups = catalogue.groups || [];
  const allowed = id => catalogue.allows(plan, id);
  const firstPlan = id => catalogue.firstPlan(id, catalogue.plans);
  const own = features.filter(feature => allowed(feature.id) && firstPlan(feature.id) === plan.code);
  const inheritedCount = features.filter(feature => allowed(feature.id)).length - own.length;
  const lockedCount = features.filter(feature => !allowed(feature.id)).length;

  const ownGroups = groups.map(group => {
    const items = own.filter(feature => feature.group === group.id);
    if (!items.length) return "";
    return '<div class="plan-feature-group"><h4>' + esc(lang === "ar" ? group.ar : group.en) + "</h4><ul>" +
      items.map(feature => featureItem(feature, {lang, allowed: true})).join("") + "</ul></div>";
  }).join("");

  const inheritsHtml = inheritedCount > 0 && previousPlanName
    ? '<p class="plan-inherits">↳ ' + copy.inherits + " <b>" + esc(previousPlanName) + "</b> <i>(" + featureCount(inheritedCount, lang) + ")</i></p>"
    : "";
  const lockedHtml = lockedCount > 0
    ? '<p class="plan-locked-note">' + lockedText(lockedCount, lang) + "</p>"
    : "";

  return '<div class="plan-feature-block">' +
    '<div class="plan-feature-title"><span>' + copy.included + "</span><b>" + featureCount(own.length, lang) + "</b></div>" +
    ownGroups + inheritsHtml + lockedHtml + "</div>";
}

/* catalogue: {features, groups, planCopy, planOrder} */
export function renderPricingSection(options) {
  const {plans = [], features = [], groups = [], planCopy = {}, lang = "ar", formatPrice = value => String(value)} = options;
  const copy = COPY[lang === "en" ? "en" : "ar"];
  const order = options.planOrder || plans.map(plan => plan.code);
  const ordered = plans.slice().sort((a, b) => order.indexOf(a.code) - order.indexOf(b.code));
  const nameOf = code => {
    const entry = planCopy[code] || {};
    return (lang === "ar" ? entry.ar : entry.en) || code;
  };
  const planNames = Object.fromEntries(plans.map(plan => [plan.code, nameOf(plan.code)]));
  const rank = code => order.indexOf(code);
  const catalogue = {
    features,
    groups,
    plans: ordered,
    allows: (plan, id) => {
      const feature = features.find(item => item.id === id);
      if (!feature) return false;
      const gate = feature.gate;
      if (gate && gate.kind === "field") {
        const value = plan?.[gate.field];
        if (gate.equals !== undefined) return String(value ?? "") === String(gate.equals);
        return Number(value ?? -1) >= Number(gate.min ?? 0);
      }
      return rank(plan.code) >= rank(feature.tier);
    },
    firstPlan: (id, list) => {
      const sorted = (list || ordered).slice().sort((a, b) => rank(a.code) - rank(b.code));
      const match = sorted.find(plan => catalogue.allows(plan, id));
      return match ? match.code : null;
    }
  };

  return ordered.map(plan => {
    const trial = plan.code === "free";
    const tagline = planCopy[plan.code] ? (lang === "ar" ? planCopy[plan.code].taglineAr : planCopy[plan.code].taglineEn) : "";
    const themes = Number(plan.theme_count || 0);
    return '<article class="card plan-public-card plan-public-' + esc(plan.code) + '" data-plan="' + esc(plan.code) + '">' +
      '<div class="plan-card-head">' + planMark(plan.code) + '<div><div class="eyebrow">' + esc(nameOf(plan.code)) + "</div>" +
      '<span class="plan-public-kicker">' + (trial ? copy.noLimit : copy.once) + "</span></div></div>" +
      priceBlock(plan, copy, formatPrice) +
      '<p class="plan-public-description">' + esc(tagline) + "</p>" +
      '<div class="plan-limits">' +
      "<div><span>" + copy.products + "</span><b>" + capacityText(plan.products_limit, copy) + "</b></div>" +
      "<div><span>" + copy.orders + "</span><b>" + capacityText(plan.monthly_orders_limit, copy) + "</b></div>" +
      "<div><span>" + copy.themes + "</span><b>" + (themes > 0 ? themes : "—") + "</b></div>" +
      "</div>" +
      featureBlock(plan, catalogue, copy, lang, planNames, planNames[ordered[ordered.indexOf(plan) - 1]?.code]) +
      '<a class="btn secondary plan-public-cta" href="/register">' + (trial ? copy.ctaFree : copy.ctaRequest + " " + esc(nameOf(plan.code))) + "</a>" +
      '<p class="plan-grace-note">' + (trial ? copy.cardFree : copy.onceNote) + "</p></article>";
  }).join("");
}

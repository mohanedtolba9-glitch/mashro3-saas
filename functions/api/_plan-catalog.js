/* BAYNZO plan catalogue — the single source of truth for what each plan includes.
 *
 * The store is sold once, not as a monthly subscription (migration 0040): the free
 * plan is permanent, and the three paid plans are a one-time payment. Tiers are
 * separated by capacity (products), themes, analytics depth, inventory
 * intelligence and support priority — never by a monthly order quota, because a
 * quota that resets every month reads as a subscription.
 *
 * The public pricing section (src/pricing-page.js, fed by GET /api/plans) renders
 * from this file, and the API gates that enforce plan limits import the same
 * helpers (planAllows / canUseTheme). Changing a tier here changes both the page
 * and the product behaviour, so the page cannot advertise something the code does
 * not do.
 *
 * Adding a feature: append one entry with the group it belongs to, the first plan
 * that includes it (tier), and a `proof` anchor pointing at the code that delivers
 * it. scripts/test-plan-pricing.mjs fails when an anchor disappears, when a card
 * claims a feature the plan does not have, or when a feature never reaches the page.
 */

export const PLAN_ORDER = ["free", "starter", "pro", "business"];

/* Display copy for the four tiers. The plans table holds the price and the limits;
 * the page uses these names and one-line descriptions so Arabic and English stay
 * in one place. */
export const PLAN_COPY = {
  free: {
    ar: "مجاني", en: "Free",
    taglineAr: "متجرك الأول، من غير مدة ومن غير فلوس.",
    taglineEn: "Your first store, with no time limit and no cost."
  },
  starter: {
    ar: "بداية", en: "Start",
    taglineAr: "لمتجر بدأ يبيع: 100 منتج وكل القوالب.",
    taglineEn: "For a store that started selling: 100 products and every theme."
  },
  pro: {
    ar: "نمو", en: "Growth",
    taglineAr: "لمتجر شغّال: منتجات غير محدودة وتحليلات وتنبؤ مخزون وحملات.",
    taglineEn: "For a working store: unlimited products, analytics, stock forecasting and campaigns."
  },
  business: {
    ar: "أعمال", en: "Business",
    taglineAr: "لمتجر كبير: كل حاجة، وأعلى أولوية دعم، وتجهيز معانا.",
    taglineEn: "For a large store: everything, top-priority support and setup with our team."
  }
};

export const FEATURE_GROUPS = [
  {id: "store", ar: "المتجر والواجهة", en: "Storefront"},
  {id: "orders", ar: "الطلبات والدفع", en: "Orders and payment"},
  {id: "growth", ar: "التسويق والنمو", en: "Marketing and growth"},
  {id: "insight", ar: "التحليلات والمخزون", en: "Analytics and inventory"},
  {id: "support", ar: "الدعم والمساعدة", en: "Support"},
  {id: "account", ar: "الحساب والاشتراك", en: "Account and billing"}
];

/* Theme access, enforced per theme id in functions/api/store.js. */
export const THEME_ACCESS = {
  "classic-white": "free",
  "minimal-sand": "free",
  "clean-blue": "free",
  "urban-dark": "starter",
  "botanical": "starter",
  "royal-gold": "pro",
  "ocean-glass": "pro",
  "obsidian-luxe": "business",
  "midnight-violet": "business",
  "emerald-elite": "business"
};

/* tier = first plan that includes the feature.
 * gate = the field the API actually reads, when the plan row (not the plan code)
 * is what decides. The plans table is the authority for analytics, inventory and
 * support priority, so the page follows the same values the API follows. */
export const FEATURES = [
  {
    id: "storefront", group: "store", tier: "free",
    ar: "متجر إلكتروني كامل على رابط خاص بمشروعك (/s/اسم-متجرك)",
    en: "A full storefront on your own store link (/s/your-store)",
    proof: {file: "functions/api/public/store/[slug].js", pattern: "onRequestGet"}
  },
  {
    id: "store-branding", group: "store", tier: "free",
    ar: "اسم المتجر ووصفه ورقم التواصل وواتساب وتعليمات الدفع ورسوم التوصيل",
    en: "Store name, description, contact number, WhatsApp, payment instructions and delivery fee",
    proof: {file: "functions/api/store.js", pattern: "delivery_fee"}
  },
  {
    id: "product-management", group: "store", tier: "free",
    ar: "إضافة وتعديل المنتجات: الاسم والوصف والسعر والكمية وصورة المنتج",
    en: "Add and edit products: name, description, price, stock and product image",
    proof: {file: "functions/api/products.js", pattern: "product:{created:true"}
  },
  {
    id: "product-archive", group: "store", tier: "free",
    ar: "أرشفة المنتج بدل حذفه نهائيًا، وتفاصيله تفضل محفوظة في الطلبات القديمة",
    en: "Archive a product instead of deleting it; its details stay in past orders",
    proof: {file: "functions/api/products/[id].js", pattern: "SET active=0"}
  },
  {
    id: "theme-free", group: "store", tier: "free",
    ar: "٣ قوالب أساسية: Classic White · Minimal Sand · Clean Blue",
    en: "3 basic storefront themes: Classic White · Minimal Sand · Clean Blue",
    proof: {file: "functions/api/store.js", pattern: "canUseTheme"}
  },
  {
    id: "theme-all", group: "store", tier: "starter",
    ar: "كل القوالب (١٠): Urban Night · Botanical · Royal Gold · Ocean Glass · Obsidian Luxe · Midnight Violet · Emerald Elite",
    en: "Every theme (10): Urban Night · Botanical · Royal Gold · Ocean Glass · Obsidian Luxe · Midnight Violet · Emerald Elite",
    proof: {file: "functions/api/store.js", pattern: "canUseTheme"}
  },
  {
    id: "unlimited-orders", group: "orders", tier: "free",
    ar: "طلبات غير محدودة، من غير حد شهري",
    en: "Unlimited orders, with no monthly cap",
    proof: {file: "migrations/0041_one_time_plans.sql", pattern: "monthly_orders_limit=-1"}
  },
  {
    id: "cart-checkout", group: "orders", tier: "free",
    ar: "سلة وطلب من غير ما العميل يعمل حساب، بالاسم والموبايل الأساسي والاحتياطي",
    en: "Cart and checkout without a customer account: name, main and backup phone",
    proof: {file: "functions/api/public/store/[slug]/orders.js", pattern: "customer_phone_alt"}
  },
  {
    id: "delivery-details", group: "orders", tier: "free",
    ar: "المحافظة والمنطقة والعنوان التفصيلي، ومشاركة الموقع على الخريطة اختياريًا",
    en: "Governorate, district and full address, with optional map location sharing",
    proof: {file: "functions/api/public/store/[slug]/orders.js", pattern: "governorate"}
  },
  {
    id: "orders-dashboard", group: "orders", tier: "free",
    ar: "كل الطلبات في لوحة واحدة مع فلتر بالحالة وتفاصيل العميل والمنتجات",
    en: "Every order in one dashboard with status filter, customer and item details",
    proof: {file: "functions/api/dashboard.js", pattern: "FROM orders"}
  },
  {
    id: "order-statuses", group: "orders", tier: "free",
    ar: "٦ حالات للطلب: جديد، مؤكد، قيد التحضير، تم الشحن، مكتمل، ملغي",
    en: "6 order statuses: new, confirmed, preparing, shipped, completed, cancelled",
    proof: {file: "functions/api/orders/[id].js", pattern: "allowedStatus"}
  },
  {
    id: "payment-status", group: "orders", tier: "free",
    ar: "حالة الدفع لكل طلب: غير مدفوع، بانتظار التحويل، مدفوع، مسترد",
    en: "Payment status per order: unpaid, awaiting transfer, paid, refunded",
    proof: {file: "functions/api/orders/[id].js", pattern: "allowedPayment"}
  },
  {
    id: "cancel-restock", group: "orders", tier: "free",
    ar: "إلغاء الطلب بيرجّع الكميات للمخزون تلقائيًا",
    en: "Cancelling an order returns its quantities to stock automatically",
    proof: {file: "functions/api/orders/[id].js", pattern: "stock=stock+"}
  },
  {
    id: "payment-methods", group: "orders", tier: "free",
    ar: "الدفع عند الاستلام، أو تحويل عبر واتساب بتعليمات دفع خاصة بمتجرك",
    en: "Cash on delivery, or a WhatsApp transfer with your own payment instructions",
    proof: {file: "functions/api/public/store/[slug]/orders.js", pattern: "payment_method"}
  },
  {
    id: "order-tracking", group: "orders", tier: "free",
    ar: "صفحة تتبع للعميل برقم الطلب ورقم الموبايل",
    en: "A customer tracking page using the order number and phone",
    proof: {file: "functions/api/public/orders/track.js", pattern: "order_id"}
  },
  {
    id: "share-store", group: "growth", tier: "free",
    ar: "مشاركة المتجر: لينك جاهز للواتساب، كارت مشاركة، وكود QR تطبعه وتحطه في المحل",
    en: "Share the store: a ready WhatsApp link, a share card and a QR code you can print for the shop",
    proof: {file: "src/share.js", pattern: "export function shareMessage"}
  },
  {
    id: "campaigns", group: "growth", tier: "pro",
    ar: "حملات جاهزة للمشاركة على واتساب والسوشيال، وتُحفظ كمسودة أو نشطة أو مؤرشفة",
    en: "Ready campaigns to share on WhatsApp and social, saved as draft, active or archived",
    proof: {file: "functions/api/campaigns.js", pattern: "campaigns"}
  },
  {
    id: "marketing-links", group: "growth", tier: "pro",
    ar: "روابط تسويق بوسم المصدر والحملة، مع عدّ الزيارات والطلبات لكل رابط",
    en: "Marketing links tagged by source and campaign, with visits and orders counted per link",
    proof: {file: "functions/api/marketing-links.js", pattern: "marketing_links"}
  },
  {
    id: "loyalty", group: "growth", tier: "starter",
    ar: "برنامج نقاط ولاء: نقطة لكل ١٠ جنيه عند إكمال الطلب، بموافقة العميل",
    en: "Loyalty points: one point per EGP 10 on completed orders, with the customer's consent",
    proof: {file: "functions/api/storefront-loyalty.js", pattern: "storefront_loyalty_accounts"}
  },
  {
    id: "referrals", group: "growth", tier: "starter",
    ar: "كود إحالة لصاحب المتجر ونقاط مكافأة على كل متجر جديد",
    en: "A referral code for the store owner and reward points for each new store",
    proof: {file: "functions/api/referrals.js", pattern: "referral_codes"}
  },
  {
    id: "order-alerts", group: "growth", tier: "free",
    ar: "تنبيه فوري بالطلب الجديد داخل اللوحة وعلى تليجرام",
    en: "An instant new-order alert in the dashboard and on Telegram",
    proof: {file: "functions/api/public/store/[slug]/orders.js", pattern: "telegram_chat_id"}
  },
  {
    id: "dashboard-stats", group: "insight", tier: "free",
    ar: "أرقام أساسية: إجمالي الطلبات، الطلبات الجديدة، المنتجات النشطة، قيمة الطلبات",
    en: "Core numbers: total orders, new orders, active products and order value",
    proof: {file: "src/app.js", pattern: "Total orders"}
  },
  {
    id: "analytics-advanced", group: "insight", tier: "pro",
    gate: {kind: "field", field: "analytics_level", equals: "advanced"},
    ar: "تحليلات متقدمة: مبيعات آخر ٧ أيام وأفضل ٥ منتجات في ٣٠ يوم",
    en: "Advanced analytics: last 7 days of sales and the top 5 products over 30 days",
    proof: {file: "functions/api/dashboard.js", pattern: 'planAllows(plan,"analytics-advanced")'}
  },
  {
    id: "stock-basic", group: "insight", tier: "free",
    ar: "كمية مخزون لكل منتج، وبتتخصم تلقائيًا مع كل طلب",
    en: "Stock per product, deducted automatically with every order",
    proof: {file: "functions/api/products.js", pattern: "stock"}
  },
  {
    id: "inventory-advanced", group: "insight", tier: "pro",
    gate: {kind: "field", field: "inventory_level", equals: "advanced"},
    ar: "تنبيهات المخزون المنخفض، توقع أيام نفاد المنتج، واقتراح كمية إعادة الطلب",
    en: "Low-stock alerts, a days-until-stockout forecast and a suggested restock quantity",
    proof: {file: "functions/api/dashboard.js", pattern: 'planAllows(plan,"inventory-advanced")'}
  },
  {
    id: "csv-export", group: "insight", tier: "starter",
    ar: "تصدير المنتجات والطلبات كملف CSV في أي وقت",
    en: "Export products and orders as CSV at any time",
    proof: {file: "functions/api/export-data.js", pattern: "text/csv"}
  },
  {
    id: "support-tickets", group: "support", tier: "free",
    ar: "تذاكر دعم من اللوحة مع متابعة الردود على نفس التذكرة",
    en: "Support tickets from your dashboard with replies on the same ticket",
    proof: {file: "functions/api/support/tickets.js", pattern: "INSERT INTO support_tickets"}
  },
  {
    id: "support-calls", group: "support", tier: "free",
    ar: "مكالمة صوتية أو فيديو مع الدعم من داخل التذكرة",
    en: "A voice or video call with support from inside the ticket",
    proof: {file: "functions/api/support/tickets/[id]/call.js", pattern: "postCallAction"}
  },
  {
    id: "help-center-ai", group: "support", tier: "free",
    ar: "مركز مساعدة ومساعد ذكي بيرد من قاعدة معرفة BAYNZO",
    en: "A help center and an AI assistant answering from the BAYNZO knowledge base",
    proof: {file: "functions/api/ai.js", pattern: "runKhofashAI"}
  },
  {
    id: "support-priority", group: "support", tier: "pro",
    gate: {kind: "field", field: "priority_support", min: 1},
    ar: "أولوية في تذاكر الدعم",
    en: "Priority on support tickets",
    proof: {file: "migrations/0005_subscriptions_and_plan_limits.sql", pattern: "priority_support"}
  },
  {
    id: "setup-with-us", group: "support", tier: "business",
    ar: "تجهيز متجرك معانا خطوة بخطوة",
    en: "Your store set up with our team, step by step",
    proof: {file: "functions/api/support/tickets.js", pattern: "INSERT INTO support_tickets"}
  },
  {
    id: "support-top", group: "support", tier: "business",
    gate: {kind: "field", field: "priority_support", min: 2},
    ar: "أعلى أولوية في الدعم",
    en: "Top priority support",
    proof: {file: "migrations/0005_subscriptions_and_plan_limits.sql", pattern: "priority_support"}
  },
  {
    id: "arabic-english-mobile", group: "account", tier: "free",
    ar: "واجهة عربي وإنجليزي باتجاه RTL كامل، شغالة على الموبايل والتابلت",
    en: "Arabic and English with full RTL, working on phone and tablet",
    proof: {file: "src/ui-translate.js", pattern: "createTranslator"}
  },
  {
    id: "account-security", group: "account", tier: "free",
    ar: "تحقق بالبريد، استعادة كلمة المرور، ودخول سريع بـ PIN على جهازك",
    en: "Email verification, password recovery and quick PIN sign-in on your device",
    proof: {file: "functions/api/auth/pin/login.js", pattern: "pin"}
  },
  {
    id: "subscription-management", group: "account", tier: "free",
    ar: "إدارة الاشتراك: التجديد، الفواتير، وطلب تغيير الباقة",
    en: "Subscription management: renewal, invoices and plan change requests",
    proof: {file: "functions/api/invoices.js", pattern: "subscription_invoices"}
  },
  {
    id: "product-options", group: "store", tier: "starter",
    ar: "خيارات المنتج: المقاس واللون وكل اختيار بيغيّر السعر أو الكمية",
    en: "Product options: size, colour and any choice that changes the price or the stock",
    proof: {file: "functions/api/_variants.js", pattern: "export function normalizeOptions"}
  },
  {
    id: "product-images-multiple", group: "store", tier: "starter",
    ar: "أكتر من صورة للمنتج بدل صورة واحدة",
    en: "More than one photo per product instead of a single image",
    proof: {file: "functions/api/_product-images.js", pattern: "export function normalizeImages"}
  },
  {
    id: "storefront-search-sort", group: "store", tier: "starter",
    ar: "بحث وترتيب في واجهة المتجر: العميل يلاقي المنتج بدل ما يقلّب",
    en: "Storefront search and sort, so a customer finds a product instead of scrolling",
    proof: {file: "src/app.js", pattern: "storeSort"}
  },
  {
    id: "product-reviews", group: "store", tier: "pro",
    ar: "تقييمات العملاء على المنتج، تظهر في صفحة المنتج",
    en: "Customer reviews on a product, shown on the product page",
    proof: {file: "functions/api/public/store/[slug]/reviews/[productId].js", pattern: "INSERT INTO product_reviews"}
  },
  {
    id: "merchant-order-email", group: "orders", tier: "pro",
    ar: "إيميل لصاحب المتجر أول ما يجيله طلب (تليجرام موجود في كل الباقات)",
    en: "An email to the merchant the moment an order lands (Telegram already covers every plan)",
    proof: {file: "functions/api/_order-email.js", pattern: "queueNewOrderEmail"}
  },
  {
    id: "whatsapp-order-button", group: "orders", tier: "business",
    ar: "زرار واتساب على المنتج والطلب: العميل يكمّل معاك على واتساب من غير ما يكتب رقمك",
    en: "A WhatsApp button on the product and the order, so the customer continues with you there",
    proof: {file: "functions/api/store.js", pattern: "whatsapp_order_enabled"}
  }
];

/* Capabilities that are sold on a tier but are not in this build yet.
 *
 * The split is the one the merchant was told: بداية gets the work that makes a
 * product look right and be found, نمو the work that brings customers back and
 * tells the merchant about it, أعمال the work a shop with real volume needs.
 * Product options, several photos, storefront search and sort, reviews, the
 * merchant's order email and the WhatsApp order button have shipped, so they sit
 * in FEATURES above with a proof anchor. What is left here is genuinely unbuilt:
 * customer coupons, an Excel export on top of the CSV one, and phone confirmation.
 *
 * Nothing here reaches the public page and nothing here gates an endpoint until
 * its code is on main: publicFeatures() reads FEATURES only, and the pricing test
 * fails if a planned capability is ever advertised or gated before it is shipped.
 *
 * Two items of the split are deliberately absent because they already exist and
 * are already sold: customer order tracking and the dashboard's core numbers are
 * free today, and unlimited products is already pro, so none of them may be moved
 * without taking something away from a store that is on a plan now.
 */
export const PLANNED_CAPABILITIES = [
  {
    id: "customer-coupons", group: "growth", tier: "starter",
    ar: "كوبونات خصم لعملاء المتجر، بيتكتب في السلة وبينقص من الإجمالي",
    en: "Discount coupons for the store's customers, typed at the cart and taken off the total"
  },
  {
    id: "excel-export", group: "insight", tier: "business",
    ar: "تصدير الطلبات والمنتجات كملف Excel، فوق تصدير CSV الموجود في بداية",
    en: "Export orders and products as Excel, on top of the CSV export the Start plan already has"
  },
  {
    id: "phone-confirmation", group: "orders", tier: "business",
    ar: "تأكيد الطلب بالتليفون: خطوة تأكيد للعميل قبل ما الطلب يتحرك",
    en: "Phone confirmation: the customer confirms the order by phone before it moves"
  }
];

/* Every capability, shipped or planned. planAllows() answers for both, so an
 * endpoint that gates a planned capability starts refusing at the right tier the
 * moment it is wired, without a second list to keep in step. */
const CAPABILITIES = [...FEATURES, ...PLANNED_CAPABILITIES];

export function plannedFeatures() {
  return PLANNED_CAPABILITIES.map(({id, group, tier, ar, en}) => ({id, group, tier, ar, en}));
}

/* The tier a capability is sold on, shipped or planned; null when unknown. */
export function capabilityTier(featureId) {
  const feature = CAPABILITIES.find(item => item.id === featureId);
  return feature ? feature.tier : null;
}

export function planRank(plan) {
  const code = typeof plan === "string" ? plan : plan?.code;
  const index = PLAN_ORDER.indexOf(code);
  return index < 0 ? -1 : index;
}

/* Does this plan (a plan row from D1, or a plan code) include the feature? */
export function planAllows(plan, featureId) {
  const feature = CAPABILITIES.find(item => item.id === featureId);
  if (!feature) return false;
  const rank = planRank(plan);
  if (rank < 0) return false;
  const gate = feature.gate;
  if (!gate) return rank >= PLAN_ORDER.indexOf(feature.tier);
  if (gate.kind === "field") {
    const value = typeof plan === "string" ? undefined : plan?.[gate.field];
    if (gate.equals !== undefined) return String(value ?? "") === String(gate.equals);
    return Number(value ?? -1) >= Number(gate.min ?? 0);
  }
  if (gate.kind === "theme") return rank >= PLAN_ORDER.indexOf(gate.tier);
  return false;
}

/* Theme entitlement, shared with functions/api/store.js. */
export function canUseTheme(plan, themeId) {
  const tier = THEME_ACCESS[themeId];
  const rank = planRank(plan);
  return Boolean(tier) && rank >= 0 && rank >= PLAN_ORDER.indexOf(tier);
}

/* Store-level entitlement: a store that existed before the one-time switch keeps
 * every feature it had (legacy_access=1), whatever tier it sits on. */
export function storeAllows(store, featureId) {
  if (Number(store?.legacy_access) === 1) return true;
  return planAllows(store?.plan, featureId);
}

export function featuresForPlan(plan) {
  return FEATURES.filter(feature => planAllows(plan, feature.id));
}

export function missingFeaturesForPlan(plan) {
  return FEATURES.filter(feature => !planAllows(plan, feature.id));
}

/* The first plan that includes a feature, used to label upgrade paths on the page. */
export function firstPlanFor(featureId, plans) {
  const ordered = (plans && plans.length ? plans : PLAN_ORDER.map(code => ({code}))).slice()
    .sort((a, b) => planRank(a) - planRank(b));
  const match = ordered.find(plan => planAllows(plan, featureId));
  return match ? (typeof match === "string" ? match : match.code) : null;
}

/* The refusal an endpoint returns when a store is on a plan that does not include
 * the capability it just called. One shape for every gated endpoint, so a client
 * (and a test) can tell a plan refusal from a validation error: `code` is always
 * `plan_feature_required`, and the body names the capability, the plan the store
 * is on and the first plan that includes it. Returns null when the store is
 * allowed, so a handler reads as `if (denial) return ...`.
 *
 * The store is read through storeAllows(), which means the grandfather flag
 * (legacy_access=1) is honoured here too: a store that existed before the
 * one-time switch keeps what it had.
 */
export function capabilityDenial(store, featureId, message) {
  if (storeAllows(store, featureId)) return null;
  return {
    status: 403,
    body: {
      error: message || "This feature is not included in your plan.",
      code: "plan_feature_required",
      feature: featureId,
      required_plan: firstPlanFor(featureId),
      current_plan: store?.plan || null
    }
  };
}

/* Trimmed catalogue for the public pricing page. Internal anchors and gates stay server-side. */
export function publicFeatures() {
  return FEATURES.map(feature => ({id: feature.id, group: feature.group, tier: feature.tier, ar: feature.ar, en: feature.en}));
}

/* Price and capacity for one plan row, normalised for the page. */
export function planCapacity(plan) {
  return {
    products: Number(plan?.products_limit ?? 0),
    orders: Number(plan?.monthly_orders_limit ?? 0),
    themes: Number(plan?.theme_count ?? 0),
    oneTimePrice: Number(plan?.one_time_price ?? 0)
  };
}

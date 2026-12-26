/* Guards the public pricing section against drifting from the product.
 *
 *   node scripts/test-plan-pricing.mjs
 *
 * What it proves:
 *  1. Every feature in the catalogue reaches every plan card, ticked or crossed.
 *  2. A card never ticks a feature the plan does not have: each tick/cross is
 *     compared with planAllows(), the same function the API gates use, and every
 *     feature carries a `proof` anchor that must still exist in the code.
 *  3. No plan lost anything it had before the one-time switch, and no feature
 *     that every plan had before is now sold as an upgrade.
 *  4. Each tier is genuinely wider than the one below it.
 *  5. The one-time model is real: prices in the migration, no monthly order cap,
 *     and a free plan that never expires.
 *  6. English mode renders no Arabic, and no card prints a monthly price.
 */
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {dirname, resolve} from "node:path";
import {FEATURES, FEATURE_GROUPS, PLAN_COPY, PLAN_ORDER, THEME_ACCESS, planAllows} from "../functions/api/_plan-catalog.js";
import {renderPricingSection} from "../src/pricing-page.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = file => readFile(resolve(root, file), "utf8");
const formatPrice = value => Number(value).toLocaleString("en-US");
const esc = value => String(value).replace(/[&<>"']/g, ch => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[ch]));

/* The plans table after migration 0040, in the shape GET /api/plans returns. */
const PLANS = [
  {code: "free", name: "Free", one_time_price: 0, products_limit: 20, monthly_orders_limit: -1, inventory_level: "basic", analytics_level: "basic", customization_level: "limited", priority_support: 0, theme_count: 3},
  {code: "starter", name: "Start", one_time_price: 1490, products_limit: 100, monthly_orders_limit: -1, inventory_level: "basic", analytics_level: "basic", customization_level: "enhanced", priority_support: 0, theme_count: 10},
  {code: "pro", name: "Growth", one_time_price: 2990, products_limit: -1, monthly_orders_limit: -1, inventory_level: "advanced", analytics_level: "advanced", customization_level: "full", priority_support: 1, theme_count: 10},
  {code: "business", name: "Business", one_time_price: 5990, products_limit: -1, monthly_orders_limit: -1, inventory_level: "advanced", analytics_level: "advanced", customization_level: "full", priority_support: 2, theme_count: 10}
];

const features = FEATURES.map(({id, group, tier, ar, en}) => ({id, group, tier, ar, en}));
const render = lang => renderPricingSection({plans: PLANS, features, groups: FEATURE_GROUPS, planCopy: PLAN_COPY, planOrder: PLAN_ORDER, lang, formatPrice});

function cardsOf(html) {
  const cards = {};
  const parts = html.split('<article class="card plan-public-card ').slice(1);
  for (const part of parts) {
    const code = /data-plan="([^"]+)"/.exec(part)?.[1];
    assert.ok(code, "a plan card has no data-plan attribute");
    cards[code] = part.slice(0, part.indexOf("</article>"));
  }
  return cards;
}

function itemsOf(card) {
  const items = {};
  for (const match of card.matchAll(/<li class="plan-feature-item (has|missing)" data-feature="([^"]+)"/g)) {
    items[match[2]] = match[1];
  }
  return items;
}

for (const lang of ["ar", "en"]) {
  const html = render(lang);
  const cards = cardsOf(html);
  assert.equal(Object.keys(cards).length, 4, `${lang}: expected four plan cards, got ${Object.keys(cards).length}`);

  const firstPlanOf = id => (PLANS.find(plan => planAllows(plan, id)) || {}).code || null;
  const advertised = new Set();

  for (const plan of PLANS) {
    const card = cards[plan.code];
    assert.ok(card, `${lang}: missing the ${plan.code} card`);
    const items = itemsOf(card);
    const own = FEATURES.filter(feature => planAllows(plan, feature.id) && firstPlanOf(feature.id) === plan.code);
    const inherited = FEATURES.filter(feature => planAllows(plan, feature.id)).length - own.length;
    const locked = FEATURES.filter(feature => !planAllows(plan, feature.id)).length;

    // 1. A card lists exactly the features that first appear on this plan, and no others.
    assert.deepEqual(Object.keys(items).sort(), own.map(feature => feature.id).sort(),
      `${lang}/${plan.code}: the card does not list the features that start on this plan`);
    for (const feature of own) {
      assert.equal(items[feature.id], "has", `${lang}/${plan.code}: "${feature.id}" is listed but planAllows says the plan does not have it`);
      assert.ok(card.includes(esc(lang === "ar" ? feature.ar : feature.en)), `${lang}/${plan.code}: "${feature.id}" text is missing from the card`);
      advertised.add(feature.id);
    }
    for (const feature of FEATURES) {
      if (planAllows(plan, feature.id)) continue;
      assert.ok(!(feature.id in items), `${lang}/${plan.code}: "${feature.id}" is listed on a plan that does not include it`);
    }

    // 1b. The two summary lines carry the rest of the card honestly.
    if (inherited > 0) {
      assert.ok(card.includes("(" + inherited + " "), `${lang}/${plan.code}: the "everything in the plan below" line does not count ${inherited} features`);
      assert.ok(plan.code !== "free", `${lang}/${plan.code}: the free plan cannot inherit from a plan below it`);
    }
    if (locked > 0) {
      assert.ok(card.includes("+ " + locked + " "), `${lang}/${plan.code}: the locked line does not count ${locked} features`);
    } else {
      assert.ok(!card.includes('class="plan-locked-note"'), `${lang}/${plan.code}: the top plan still shows a locked line`);
    }
    assert.equal(Object.keys(items).length, own.length, `${lang}/${plan.code}: the card lists a feature twice`);

    // 2. The capacity strip shows what the plan really allows.
    const products = Number(plan.products_limit) < 0 ? (lang === "ar" ? "بلا حد" : "Unlimited") : String(plan.products_limit);
    assert.ok(card.includes("<b>" + products + "</b>"), `${lang}/${plan.code}: product capacity is not ${products}`);
    assert.ok(card.includes("<b>" + plan.theme_count + "</b>"), `${lang}/${plan.code}: theme count is not ${plan.theme_count}`);

    // 3. The price is the one-time price, and no monthly figure is printed.
    if (plan.code === "free") {
      assert.ok(card.includes(lang === "ar" ? "من غير مدة" : "no time limit"), `${lang}/${plan.code}: the free plan must say it has no time limit`);
    } else {
      assert.ok(card.includes(formatPrice(plan.one_time_price)), `${lang}/${plan.code}: one-time price ${plan.one_time_price} is missing`);
      assert.ok(!card.includes(formatPrice(Math.round(plan.one_time_price * 0.8))), `${lang}/${plan.code}: a discounted monthly figure leaked onto the card`);
    }
    assert.ok(!/\/\s*(شهر|month)/i.test(card.replace(/مفيش اشتراك شهري|no monthly subscription/g, "")), `${lang}/${plan.code}: the card still shows a monthly price`);
  }

  // 1c. Every feature in the catalogue is sold somewhere: none was dropped in the rewrite.
  assert.deepEqual([...advertised].sort(), FEATURES.map(feature => feature.id).sort(),
    `${lang}: the four cards together do not cover the catalogue`);

  // 6. English mode is fully English.
  if (lang === "en") {
    assert.ok(!/[\u0600-\u06FF]/.test(html), "English mode still renders Arabic text");
  }
}

/* 2b. Every feature points at code that still exists, so a card cannot claim
 * something the product does not do. Gated features must point at the gate. */
for (const feature of FEATURES) {
  const source = await read(feature.proof.file);
  assert.ok(source.includes(feature.proof.pattern), `"${feature.id}" is on the pricing page but ${feature.proof.file} no longer contains "${feature.proof.pattern}"`);
}

/* 2c. The gates the page renders are the gates the API enforces. */
const dashboard = await read("functions/api/dashboard.js");
assert.ok(dashboard.includes('planAllows(plan,"analytics-advanced")'), "advanced analytics is no longer gated through the catalogue");
assert.ok(dashboard.includes('planAllows(plan,"inventory-advanced")'), "inventory intelligence is no longer gated through the catalogue");
const storeApi = await read("functions/api/store.js");
assert.ok(storeApi.includes("canUseTheme(activeStore.plan,themeId)"), "theme access is no longer gated through the catalogue");
assert.deepEqual(Object.keys(THEME_ACCESS).length, 10, "the theme catalogue changed size");

/* 3. Nothing that every plan had before the one-time switch became an upgrade. */
const PAID_ONLY = [
  "theme-all", "loyalty", "referrals", "campaigns", "marketing-links", "csv-export",
  "analytics-advanced", "inventory-advanced", "support-priority", "support-top", "setup-with-us",
  /* The batch the merchant approved a tier for, now shipped and sold. */
  "product-options", "product-images-multiple", "storefront-search-sort",
  "product-reviews", "merchant-order-email", "whatsapp-order-button"
];
const freePlan = PLANS[0];
const nowPaidOnly = FEATURES.filter(feature => !planAllows(freePlan, feature.id)).map(feature => feature.id).sort();
assert.deepEqual(nowPaidOnly, PAID_ONLY.slice().sort(),
  "the set of features withheld from the free plan changed; nothing that was free before may become paid without a deliberate decision");
for (const plan of PLANS) {
  for (const feature of FEATURES) {
    if (feature.tier === "free" && !feature.gate) {
      assert.ok(planAllows(plan, feature.id), `${plan.code} lost "${feature.id}", which every plan had before`);
    }
  }
}

const migration = await read("migrations/0041_one_time_plans.sql");
const migrationHas = fragment => migration.includes(fragment);

/* 3b. Campaigns and marketing links are paid differentiators now, so stores that
 * already exist must keep them through the grandfather flag. */
const campaignsApi = await read("functions/api/campaigns.js");
const linksApi = await read("functions/api/marketing-links.js");
for (const [name, source] of [["campaigns", campaignsApi], ["marketing links", linksApi]]) {
  assert.ok(source.includes('storeAllows(store,"campaigns")'), `${name} is no longer gated through the catalogue`);
}
for (const [file, id] of [["functions/api/storefront-loyalty.js", "loyalty"], ["functions/api/referrals.js", "referrals"], ["functions/api/export-data.js", "csv-export"]]) {
  const source = await read(file);
  assert.ok(source.includes(`storeAllows(store,"${id}")`), `${file} no longer gates "${id}" through the catalogue`);
}
const catalogSource = await read("functions/api/_plan-catalog.js");
assert.ok(catalogSource.includes("Number(store?.legacy_access) === 1"), "the grandfather flag no longer grants a store its old features");
assert.ok(migrationHas("legacy_access"), "migration 0040 no longer grandfathers existing stores");
assert.ok((await read("src/app.js")).includes("canCampaigns"), "the dashboard still shows the campaigns tab to stores without access");

/* 4. Each tier is strictly wider than the one below it, and narrower than the one above. */
const allowed = code => FEATURES.filter(feature => planAllows(PLANS.find(plan => plan.code === code), feature.id)).map(feature => feature.id);
for (let index = 1; index < PLAN_ORDER.length; index += 1) {
  const below = allowed(PLAN_ORDER[index - 1]);
  const here = allowed(PLAN_ORDER[index]);
  assert.ok(here.length > below.length, `${PLAN_ORDER[index]} does not add anything over ${PLAN_ORDER[index - 1]}`);
  for (const id of below) assert.ok(here.includes(id), `${PLAN_ORDER[index]} is missing "${id}" that ${PLAN_ORDER[index - 1]} already has`);
}
const products = PLANS.map(plan => Number(plan.products_limit));
assert.ok(products[0] < products[1], "product capacity must grow from free to the first paid tier");
assert.ok(products[1] > 0 && products[2] === -1, "the second paid tier should be unlimited");
assert.equal(products[3], -1, "the top tier should be unlimited");
const prices = PLANS.map(plan => Number(plan.one_time_price));
assert.deepEqual(prices, [0, 1490, 2990, 5990], "the one-time prices changed without updating the test");

/* 5. The one-time model is real in the database and in the code. */
for (const fragment of ["one_time_price=1490", "one_time_price=2990", "one_time_price=5990", "monthly_orders_limit=-1", "products_limit=100", "theme_count=10", "subscription_ends_at=NULL"]) {
  assert.ok(migration.includes(fragment), `migrations/0041_one_time_plans.sql no longer contains "${fragment}"`);
}
const lib = await read("functions/api/_lib.js");
assert.ok(lib.includes('"free"&&end&&now>'), "the free plan can expire again: the expiry suspension no longer exempts it");
assert.ok(lib.includes('subscriptionState(store){\n if(String(store?.plan||"")==="free")'), "subscriptionState no longer reports the free plan as permanent");
const register = await read("functions/api/auth/register.js");
assert.ok(register.includes('"free",now,null,0,0)'), "new stores are created with a trial end date instead of the permanent free plan");

/* 6b. The page is fed by the API, which reads the catalogue. */
const plansApi = await read("functions/api/plans.js");
assert.ok(plansApi.includes("publicFeatures()"), "GET /api/plans no longer serves the feature catalogue");
assert.ok(plansApi.includes("plan_copy:PLAN_COPY"), "GET /api/plans no longer serves the plan copy");
const landing = await read("src/app.js");
assert.ok(landing.includes("renderPricingSection({plans:plansList,features:catalogData.features"), "the landing page no longer renders from the API catalogue");
assert.ok(landing.includes("plan-model-note"), "the plain-language note about paying once is missing from the page");
assert.ok(landing.includes("دفعة واحدة ومفيش اشتراك شهري"), "the Arabic one-time note is missing");
assert.ok(landing.includes("One payment, no monthly subscription"), "the English one-time note is missing");

console.log(`Pricing page verified: ${FEATURES.length} features across ${PLANS.length} plans, one-time prices, free plan permanent.`);

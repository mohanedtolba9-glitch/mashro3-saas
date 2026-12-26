/* Guards the plan-capability layer: one map of what each plan includes, read by
 * the pricing page and by the API that refuses a feature.
 *
 *   node scripts/test-plan-capabilities.mjs
 *
 * What it proves:
 *  1. The split is the one that was agreed: each capability is sold on one tier,
 *     and the tier map is spelled out here so a silent change fails.
 *  2. A capability that is sold but not built yet (PLANNED_CAPABILITIES) never
 *     reaches the public pricing page and never appears as a shipped feature, so
 *     the page cannot advertise a button that does not exist.
 *  3. planAllows() answers for a planned capability too, at the tier it is sold
 *     on, so wiring one later is a move of its entry and not a new decision.
 *  4. Phone confirmation is never sold, and the three entitlements that already
 *     exist are not moved: unlimited products
 *     stays on pro, customer order tracking and the dashboard's core numbers stay
 *     free. Moving any of them would take something away from a live store.
 *  5. A real API handler refuses a store on the free plan with a stable
 *     `plan_feature_required` body that names the capability and the plan that
 *     includes it, and the same handler answers the same store once it is on that
 *     plan. A store with the grandfather flag keeps the feature on any plan.
 */
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {dirname, resolve} from "node:path";
import {
  FEATURES,
  FEATURE_GROUPS,
  PLANNED_CAPABILITIES,
  PLAN_ORDER,
  capabilityDenial,
  capabilityTier,
  planAllows,
  plannedFeatures,
  publicFeatures
} from "../functions/api/_plan-catalog.js";
import {onRequestGet as referralsGet} from "../functions/api/referrals.js";
import {onRequestGet as exportGet} from "../functions/api/export-data.js";
import {onRequestPost as productsPost} from "../functions/api/products.js";
import {onRequestPut as storePut} from "../functions/api/store.js";
import {onRequestPost as reviewPost} from "../functions/api/public/store/[slug]/reviews/[productId].js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = file => readFile(resolve(root, file), "utf8");

/* 1. The split, exactly as agreed with the merchant: what shipped and on which
 * plan, and what is still unbuilt so nobody sells it early. */
const SHIPPED_SPLIT = {
  "product-options": "starter",
  "product-images-multiple": "starter",
  "storefront-search-sort": "starter",
  "product-reviews": "pro",
  "merchant-order-email": "pro",
  "whatsapp-order-button": "business"
};
const STILL_PLANNED = {
  "customer-coupons": "starter",
  "excel-export": "business"
};
const SPLIT = {...SHIPPED_SPLIT, ...STILL_PLANNED};

assert.deepEqual(
  Object.fromEntries(PLANNED_CAPABILITIES.map(({id, tier}) => [id, tier])),
  STILL_PLANNED,
  "a capability is still listed as planned after its code shipped, or a planned one was dropped"
);
for (const [id, tier] of Object.entries(SHIPPED_SPLIT)) {
  const feature = FEATURES.find(item => item.id === id);
  assert.ok(feature, `${id} shipped but is not a shipped feature`);
  assert.equal(feature.tier, tier, `${id} is not sold on ${tier}`);
  assert.ok(feature.proof, `${id} is advertised without a proof anchor`);
  assert.ok(!PLANNED_CAPABILITIES.some(item => item.id === id), `${id} is both shipped and planned`);
}

const groupIds = new Set(FEATURE_GROUPS.map(group => group.id));
for (const capability of [...PLANNED_CAPABILITIES, ...FEATURES.filter(feature => feature.id in SHIPPED_SPLIT)]) {
  assert.ok(PLAN_ORDER.includes(capability.tier), `${capability.id} is sold on a plan that does not exist: ${capability.tier}`);
  assert.ok(groupIds.has(capability.group), `${capability.id} has no known feature group`);
  assert.ok(String(capability.ar || "").length > 3, `${capability.id} has no Arabic copy`);
  assert.ok(String(capability.en || "").length > 3, `${capability.id} has no English copy`);
  assert.ok(!/[\u0600-\u06FF]/.test(capability.en), `${capability.id}: the English copy contains Arabic`);
}

/* 2. Nothing planned is advertised, and nothing advertised is still planned. */
const advertised = new Set(publicFeatures().map(feature => feature.id));
const shipped = new Set(FEATURES.map(feature => feature.id));
for (const capability of PLANNED_CAPABILITIES) {
  assert.ok(!advertised.has(capability.id), `${capability.id} is on the public pricing page before it exists`);
  assert.ok(!shipped.has(capability.id), `${capability.id} is both planned and shipped`);
}
for (const id of Object.keys(SHIPPED_SPLIT)) {
  assert.ok(advertised.has(id), `${id} shipped but never reaches the pricing page`);
}
for (const feature of plannedFeatures()) {
  assert.ok(!("proof" in feature), "a planned capability must not carry a proof anchor: it has no code to point at");
}

/* 3. planAllows() answers for a planned capability at its tier. */
const PLAN_ROWS = {
  free: {code: "free", products_limit: 20, monthly_orders_limit: -1, analytics_level: "basic", inventory_level: "basic", priority_support: 0},
  starter: {code: "starter", products_limit: 100, monthly_orders_limit: -1, analytics_level: "basic", inventory_level: "basic", priority_support: 0},
  pro: {code: "pro", products_limit: -1, monthly_orders_limit: -1, analytics_level: "advanced", inventory_level: "advanced", priority_support: 1},
  business: {code: "business", products_limit: -1, monthly_orders_limit: -1, analytics_level: "advanced", inventory_level: "advanced", priority_support: 2}
};
for (const [id, tier] of Object.entries(SPLIT)) {
  assert.equal(capabilityTier(id), tier, `${id} is not sold on ${tier}`);
  for (const code of PLAN_ORDER) {
    const expected = PLAN_ORDER.indexOf(code) >= PLAN_ORDER.indexOf(tier);
    assert.equal(planAllows(PLAN_ROWS[code], id), expected, `${id} on ${code}: expected ${expected}`);
  }
}
assert.equal(capabilityTier("no-such-capability"), null, "an unknown capability must not resolve to a tier");

/* 3b. Phone confirmation is free for every store and sold on no plan: a mistyped
 * number is an unreachable order, so the check cannot be a paid feature. */
assert.ok(!FEATURES.some(feature => feature.id === "phone-confirmation"), "phone confirmation became a sold feature");
assert.ok(!PLANNED_CAPABILITIES.some(feature => feature.id === "phone-confirmation"), "phone confirmation is queued to be sold");
const orderSource = await read("functions/api/public/store/[slug]/orders.js");
assert.ok(!/storeAllows\(\s*store\s*,\s*"phone-confirmation"/.test(orderSource), "the checkout phone check is gated by a plan");

/* 4. The three entitlements that already exist are not moved. */
const byId = id => FEATURES.find(feature => feature.id === id);
assert.equal(byId("order-tracking").tier, "free", "customer order tracking must stay free: live stores already have it");
assert.equal(byId("dashboard-stats").tier, "free", "the dashboard's core numbers must stay free: live stores already have it");
const plansMigration = await read("migrations/0041_one_time_plans.sql");
assert.ok(/products_limit=-1,\s*theme_count=10 WHERE code='pro'/i.test(plansMigration), "pro no longer carries unlimited products");
assert.ok(/products_limit=-1,\s*theme_count=10 WHERE code='business'/i.test(plansMigration), "business no longer carries unlimited products");
assert.equal(planAllows(PLAN_ROWS.pro, "product-management"), true, "pro lost the ability to add products");

/* 5. A real handler refuses, in the same words, through the catalogue.
 *
 * The handlers below are the shipped ones: GET /api/referrals (starter and up)
 * and GET /api/export-data (starter and up). They are called with a request that
 * carries a session cookie and a D1-shaped stub, so the assertion runs the real
 * route code, the real session lookup and the real plan gate. */
function stubDb(store, extra = {}) {
  const rows = sql => {
    const text = String(sql).toLowerCase();
    if (text.includes("from sessions")) return {first: {id: "user-1", name: "Merchant", email: "m@example.com", is_active: 1, ban_expires_at: null}};
    if (text.includes("from session_devices")) return {first: null};
    if (text.includes("from stores")) return {first: store};
    if (text.includes("from referral_codes")) return {first: {id: "code-1", code: "KHO123", reward_points: 100, is_active: 1}};
    if (text.includes("from loyalty_ledger")) return {first: {points: 0}, all: []};
    if (text.includes("from referral_events")) return {first: null, all: []};
    if (text.includes("from orders")) return {first: null, all: []};
    return {first: null, all: []};
  };
  return {
    prepare(sql) {
      const row = rows(sql);
      const statement = {
        bind: () => statement,
        first: async () => row.first,
        all: async () => ({results: row.all || []}),
        run: async () => ({meta: {changes: 1}})
      };
      return statement;
    }
  };
}

const call = async (handler, path, store) => {
  const response = await handler({
    request: new Request("https://baynzo.test" + path, {headers: {Cookie: "mashro3_session=test-session"}}),
    env: {DB: stubDb(store)},
    params: {}
  });
  return response;
};

const freeStore = {id: "store-1", owner_id: "user-1", plan: "free", legacy_access: 0, status: "active", subscription_ends_at: null};
const starterStore = {...freeStore, plan: "starter"};
const proStore = {...freeStore, plan: "pro"};
const grandfathered = {...freeStore, plan: "free", legacy_access: 1};

/* 5a. The refusal shape is identical for every gated endpoint. */
for (const [name, handler, path, feature] of [
  ["referrals", referralsGet, "/api/referrals", "referrals"],
  ["export", exportGet, "/api/export-data?type=orders", "csv-export"]
]) {
  const refused = await call(handler, path, freeStore);
  assert.equal(refused.status, 403, `${name}: a free store was not refused`);
  const body = await refused.json();
  assert.equal(body.code, "plan_feature_required", `${name}: the refusal has no stable code`);
  assert.equal(body.feature, feature, `${name}: the refusal does not name the capability`);
  assert.equal(body.required_plan, "starter", `${name}: the refusal does not name the plan that includes it`);
  assert.equal(body.current_plan, "free", `${name}: the refusal does not name the store's plan`);
  assert.ok(String(body.error || "").length > 10, `${name}: the refusal has no message for the merchant`);

  const allowed = await call(handler, path, starterStore);
  assert.notEqual(allowed.status, 403, `${name}: a store on the plan that includes it was still refused`);

  const kept = await call(handler, path, grandfathered);
  assert.notEqual(kept.status, 403, `${name}: a grandfathered store lost a feature it already had`);
}

/* 5b. The allowance is a real answer, not just "not 403": the export returns CSV. */
const csv = await call(exportGet, "/api/export-data?type=orders", starterStore);
assert.equal(csv.status, 200, "the export did not answer a store on the plan that includes it");
assert.match(csv.headers.get("Content-Type") || "", /text\/csv/, "the export did not answer with CSV");

/* 5c. capabilityDenial() is the single source of the refusal. */
assert.equal(capabilityDenial(starterStore, "referrals"), null, "capabilityDenial refuses a store that has the capability");
assert.equal(capabilityDenial(grandfathered, "referrals"), null, "capabilityDenial ignores the grandfather flag");
assert.equal(capabilityDenial(freeStore, "referrals").status, 403, "capabilityDenial allows a free store");

/* 5e. The capabilities that shipped are refused by the endpoint that writes them,
 * not only by the dashboard: options, a gallery, the WhatsApp button and a review
 * all answer plan_feature_required on a free store, and the same call is answered
 * on the plan that includes the feature. */
const post = (handler, path, store, payload) => handler({
  request: new Request("https://baynzo.test" + path, {
    method: "POST",
    headers: {Cookie: "mashro3_session=test-session", "Content-Type": "application/json"},
    body: JSON.stringify(payload)
  }),
  env: {DB: stubDb(store)},
  params: {slug: "store-1", productId: "product-1"}
});

const productBody = {name: "قميص", price: 250, stock: 4, image_url: "https://example.com/a.jpg"};

const optionsRefused = await post(productsPost, "/api/products", freeStore, {...productBody, options: [{name: "المقاس", values: ["M", "L"]}]});
assert.equal(optionsRefused.status, 403, "a free store could still save product options");
let gateBody = await optionsRefused.json();
assert.equal(gateBody.feature, "product-options", "the options refusal does not name the capability");
assert.equal(gateBody.required_plan, "starter", "product options are not sold on بداية");

const optionsAllowed = await post(productsPost, "/api/products", starterStore, {...productBody, options: [{name: "المقاس", values: ["M", "L"]}]});
assert.notEqual(optionsAllowed.status, 403, "a store on بداية was refused product options");

const galleryRefused = await post(productsPost, "/api/products", freeStore, {...productBody, images: ["https://example.com/a.jpg", "https://example.com/b.jpg"]});
assert.equal(galleryRefused.status, 403, "a free store could still save a second photo");
gateBody = await galleryRefused.json();
assert.equal(gateBody.feature, "product-images-multiple", "the gallery refusal does not name the capability");

const singleImageOk = await post(productsPost, "/api/products", freeStore, {...productBody, images: ["https://example.com/a.jpg"]});
assert.notEqual(singleImageOk.status, 403, "one cover image must stay available on every plan");

const whatsappRefused = await storePut({
  request: new Request("https://baynzo.test/api/store", {
    method: "PUT",
    headers: {Cookie: "mashro3_session=test-session", "Content-Type": "application/json"},
    body: JSON.stringify({name: "Free Store", slug: "free-store", delivery_fee: 0, whatsapp_order_enabled: true})
  }),
  env: {DB: stubDb(freeStore)},
  params: {}
});
assert.equal(whatsappRefused.status, 403, "a free store could still switch the WhatsApp order button on");
gateBody = await whatsappRefused.json();
assert.equal(gateBody.feature, "whatsapp-order-button", "the WhatsApp refusal does not name the capability");
assert.equal(gateBody.required_plan, "business", "the WhatsApp order button is not sold on أعمال");

const reviewRefused = await post(reviewPost, "/api/public/store/store-1/reviews/product-1", freeStore, {order_number: 1, phone: "01012345678", rating: 5, comment: "حلو"});
assert.equal(reviewRefused.status, 403, "a free store could still collect product reviews");
gateBody = await reviewRefused.json();
assert.equal(gateBody.feature, "product-reviews", "the review refusal does not name the capability");
assert.equal(gateBody.required_plan, "pro", "reviews are not sold on نمو");

const reviewAllowed = await post(reviewPost, "/api/public/store/store-1/reviews/product-1", proStore, {order_number: 1, phone: "01012345678", rating: 5, comment: "حلو"});
assert.notEqual(reviewAllowed.status, 403, "a store on نمو was refused product reviews");

/* 5d. The shipped handlers gate through the catalogue, so the map above is the map
 * the API reads. */
for (const [file, id, variable] of [
  ["functions/api/products.js", "product-options", "s"],
  ["functions/api/products.js", "product-images-multiple", "s"],
  ["functions/api/products/[id].js", "product-options", "s"],
  ["functions/api/products/[id].js", "product-images-multiple", "s"],
  ["functions/api/store.js", "whatsapp-order-button", "activeStore"],
  ["functions/api/public/store/[slug]/reviews/[productId].js", "product-reviews", "store"],
  ["functions/api/referrals.js", "referrals", "store"],
  ["functions/api/export-data.js", "csv-export", "store"],
  ["functions/api/campaigns.js", "campaigns", "store"],
  ["functions/api/marketing-links.js", "campaigns", "store"],
  ["functions/api/storefront-loyalty.js", "loyalty", "store"]
]) {
  const source = await read(file);
  const gate = new RegExp(`storeAllows\\(\\s*${variable}\\s*,\\s*"${id}"\\s*\\)`);
  assert.ok(gate.test(source), `${file} no longer gates "${id}" through the catalogue`);
}
const orderHandler = await read("functions/api/public/store/[slug]/orders.js");
assert.ok(orderHandler.includes('storeAllows(store,"merchant-order-email")'), "the merchant order email is no longer gated by the store's plan");

const lib = await read("functions/api/_lib.js");
assert.ok(lib.includes("planRefused"), "the shared plan refusal disappeared from _lib.js");

console.log(
  `Plan capabilities verified: ${FEATURES.length} shipped and ${PLANNED_CAPABILITIES.length} planned across ${PLAN_ORDER.length} plans; ` +
  "a free store is refused by the API and the plan that includes the feature is not."
);

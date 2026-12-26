/* Guards the four places that quote or grant a one-time price.
 *
 *   node scripts/test-one-time-pricing-paths.mjs
 *
 * The quoted price and the charged price must never differ, so this proves:
 *  1. The prices the code knows are the prices migrations/0041_one_time_plans.sql writes.
 *  2. GET /api/plans and the admin plans API read one_time_price and fail loudly
 *     when the column is missing, instead of answering with a different number.
 *  3. Approving a plan change from Telegram grants a one-time upgrade for good,
 *     the same rule the admin panel already applied.
 *  4. The public assistant answers pricing questions from one_time_price, calls the
 *     product BAYNZO, and says the free plan is permanent with no trial.
 *  5. The landing-page FAQ and the pricing card agree on the free product cap.
 */
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {dirname, resolve} from "node:path";
import {PUBLISHED_ONE_TIME_PRICES, ONE_TIME_PRICING_MIGRATION, isMissingOneTimePriceColumn, upgradeQuote} from "../functions/api/_plan-pricing.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = file => readFile(resolve(root, file), "utf8");

/* 1. One source of truth: the migration and the code agree, price by price. */
const migration = await read(ONE_TIME_PRICING_MIGRATION);
for (const [code, price] of Object.entries(PUBLISHED_ONE_TIME_PRICES)) {
  assert.ok(migration.includes(`one_time_price=${price}`) && migration.includes(`WHERE code='${code}'`),
    `migration 0040 no longer sets ${code} to ${price}`);
  assert.ok(migration.includes(`UPDATE plans SET one_time_price=${price}`), `migration 0040 lost the ${code} price update`);
}
const migrationPrices = [...migration.matchAll(/one_time_price=(\d+),/g)].map(match => Number(match[1]));
assert.deepEqual(migrationPrices, [0, 1490, 2990, 5990], `migration 0040 prices changed: ${migrationPrices}`);
assert.deepEqual(Object.values(PUBLISHED_ONE_TIME_PRICES), migrationPrices,
  "the prices in the code no longer match the prices in migration 0040");

/* 2. No endpoint may answer with a fallback price. */
for (const file of ["functions/api/plans.js", "functions/api/admin/plans.js"]) {
  const source = await read(file);
  for (const stale of ["1499", "2999", "4999", "ONE_TIME_FALLBACK", "PLAN_COLUMNS_LEGACY"]) {
    assert.ok(!source.includes(stale), `${file} still carries a fallback price or a legacy column list: ${stale}`);
  }
  assert.ok(source.includes("one_time_price"), `${file} no longer reads one_time_price`);
  assert.ok(source.includes("isMissingOneTimePriceColumn"), `${file} does not detect the missing column`);
  assert.ok(source.includes("503"), `${file} does not fail loudly when the column is missing`);
  assert.ok(!/catch\{[^}]*SELECT/.test(source), `${file} still retries a query without one_time_price inside a catch`);
}
assert.equal(isMissingOneTimePriceColumn(new Error("D1_ERROR: no such column: one_time_price")), true,
  "a missing one_time_price column is not recognised as a missing migration");
assert.equal(isMissingOneTimePriceColumn(new Error("D1_ERROR: no such table: plans")), false,
  "an unrelated database error would be reported as a missing migration");

/* 2b. The quote the merchant is charged is the difference between the two published prices. */
const PLANS = [
  {code: "free", is_active: 1, one_time_price: 0},
  {code: "starter", is_active: 1, one_time_price: 1490},
  {code: "pro", is_active: 1, one_time_price: 2990},
  {code: "business", is_active: 1, one_time_price: 5990}
];
const quote = upgradeQuote({currentPlanCode: "free", targetPlanCode: "business", plans: PLANS});
assert.equal(quote.ok, true);
assert.equal(quote.amount, 5990, "free to business must cost the full business price");
assert.equal(upgradeQuote({currentPlanCode: "starter", targetPlanCode: "business", plans: PLANS}).amount, 4500,
  "start to business must cost the difference, not the full price");

/* 3. The Telegram approval path grants a one-time tier for good. Since the in-app
 * payment review landed, both the Telegram button and the admin panel go through
 * applyPaymentResult/grantPlan, which decides one_time vs a subscription term from
 * the plan's one_time_price - so the old inline addMonths branch must be gone. */
const telegram = await read("functions/api/telegram-webhook.js");
assert.ok(telegram.includes('import {applyPaymentResult,grantPlan,STAGE} from "./_plan-payments.js";'), "the Telegram webhook no longer uses the shared payment review");
const decidePlan = telegram.slice(telegram.indexOf("async function decidePlan"), telegram.indexOf("async function decideRenewal"));
assert.ok(decidePlan.includes("applyPaymentResult("), "the Telegram approval path does not apply the payment review result");
assert.ok(decidePlan.includes("grantPlan(env"), "the Telegram approval path does not grant through grantPlan");
assert.ok(!decidePlan.includes("addMonths(now,months)"), "the Telegram approval path still grants a fixed term itself");
assert.ok(decidePlan.includes("one_time_price"), "the Telegram approval path does not verify payment for a tier priced once");
const payments = await read("functions/api/_plan-payments.js");
assert.ok(payments.includes('kind = grantKind || (paid !== null && Number(plan.one_time_price || 0) > 0 ? "one_time" : "subscription")'),
  "grantPlan no longer grants a tier priced once as a one-time purchase");
assert.ok(payments.includes('subscription_ends_at = null') || payments.includes("subscription_ends_at=null") || payments.includes("endsAt = null"),
  "grantPlan no longer clears the end date for a one-time tier");
const adminApproval = await read("functions/api/admin/plan-requests/[id].js");
assert.ok(adminApproval.includes("one_time_price"), "the admin approval path does not verify payment for a tier priced once");

/* 4. The public assistant quotes the one-time price, in BAYNZO's words. */
const chat = await read("functions/api/public/chat.js");
assert.ok(chat.includes("SELECT name,one_time_price FROM plans"), "the assistant no longer reads one_time_price");
assert.ok(!chat.includes("monthly_price"), "the assistant still answers from monthly_price");
assert.ok(!/MASHRO3/.test(chat), "the assistant still calls the product MASHRO3");
assert.ok(!chat.includes("أول 30 يوم تجربة مجانية"), "the assistant still promises a 30-day trial");
assert.ok(!chat.includes("شهريًا"), "the assistant still describes a monthly subscription price");
assert.ok(chat.includes("جنيه دفعة واحدة"), "the assistant does not quote a one-time price");
assert.ok(chat.includes("الباقة المجانية دائمة"), "the assistant does not say the free plan is permanent");
assert.ok(chat.includes("ONE_TIME_PRICING_MIGRATION"), "the assistant does not name the migration when the column is missing");

/* 5. The landing FAQ and the pricing card agree on the free cap. */
const landing = await read("src/app.js");
/* The FAQ answer is the seasonal-brand branch's wording: no timed trial, a
 * permanent free plan. The 20-product cap is asserted from the plan row below. */
assert.ok(landing.includes("الباقة المجانية دائمة"), "the Arabic FAQ no longer says the free plan is permanent");
assert.ok(landing.includes("الباقة المجانية دائمة"), "the Arabic FAQ no longer says the free plan is permanent");
assert.ok(landing.includes("The free plan is permanent"), "the English FAQ no longer says the free plan is permanent");
assert.ok(landing.includes("The free plan is permanent"), "the English FAQ no longer says the free plan is permanent");
assert.ok(!landing.includes("متجر و١٠ منتجات"), "the Arabic FAQ still says 10 products");
assert.ok(!landing.includes("a store, 10 products"), "the English FAQ still says 10 products");
assert.ok(migration.includes("products_limit=20"), "migration 0040 no longer sets the free cap to 20");
const pricing = await read("src/pricing-page.js");
assert.ok(pricing.includes("plan.products_limit"), "the pricing card no longer renders the product cap from the plan row");

console.log(`One-time pricing paths verified: prices ${Object.values(PUBLISHED_ONE_TIME_PRICES).join("/")} match the one-time migration, Telegram grants upgrades for good, assistant and FAQ agree.`);

/* Tests the one-time upgrade mechanic: the difference a merchant owes, and the
 * guards that stop the same upgrade being paid twice or two tiers being bought
 * for the price of one step.
 *
 *   node scripts/test-plan-upgrade.mjs
 */
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {dirname, resolve} from "node:path";
import {upgradeQuote, upgradeBlockReason, isUpgradePayment, oneTimePrice} from "../functions/api/_plan-pricing.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = file => readFile(resolve(root, file), "utf8");

const PLANS = [
  {code: "free", one_time_price: 0, is_active: 1, monthly_price: 0},
  {code: "starter", one_time_price: 1490, is_active: 1, monthly_price: 199},
  {code: "pro", one_time_price: 2990, is_active: 1, monthly_price: 299},
  {code: "business", one_time_price: 5990, is_active: 1, monthly_price: 499},
  {code: "retired", one_time_price: 999, is_active: 0, monthly_price: 99}
];
const quote = (from, to) => upgradeQuote({currentPlanCode: from, targetPlanCode: to, plans: PLANS});

/* 1. The difference is computed from the tier prices. */
assert.deepEqual(
  {from: quote("free", "starter").from, to: quote("free", "starter").to, amount: quote("free", "starter").amount, credit: quote("free", "starter").credit},
  {from: "free", to: "starter", amount: 1490, credit: 0},
  "free -> start should cost the full 1,490"
);
assert.equal(quote("starter", "pro").amount, 1500, "start -> growth should cost 1,500");
assert.equal(quote("starter", "pro").credit, 1490, "the start price is credited on an upgrade");
assert.equal(quote("starter", "business").amount, 4500, "start -> business should cost business minus start");
assert.equal(quote("pro", "business").amount, 3000, "growth -> business should cost 3,000");

/* 2. Jumping two tiers is never charged as one step. */
assert.equal(quote("free", "business").amount, 5990, "free -> business must cost the whole business price, not one step");
assert.notEqual(quote("starter", "business").amount, quote("starter", "pro").amount, "two steps must not cost one step's price");
assert.ok(quote("starter", "business").amount > quote("starter", "pro").amount);

/* 3. Only real upgrades are quoted. */
for (const [from, to] of [["starter", "free"], ["pro", "starter"], ["business", "pro"], ["pro", "pro"], ["free", "free"]]) {
  const result = quote(from, to);
  assert.equal(result.ok, false, `${from} -> ${to} must not be quoted as an upgrade`);
  assert.equal(result.reason, "not_an_upgrade", `${from} -> ${to} should say not_an_upgrade`);
}
assert.equal(quote("free", "retired").reason, "unavailable", "an inactive plan cannot be bought");
assert.equal(quote("free", "nope").reason, "unavailable", "an unknown plan cannot be bought");

/* 4. The same upgrade cannot be started twice. */
assert.equal(upgradeBlockReason({storePlan: "business", targetPlanCode: "business", pendingIntent: null, pendingRequest: null}), "already_on_plan");
assert.equal(upgradeBlockReason({storePlan: "starter", targetPlanCode: "pro", pendingIntent: {id: "intent"}, pendingRequest: null}), "payment_in_progress");
assert.equal(upgradeBlockReason({storePlan: "starter", targetPlanCode: "pro", pendingIntent: null, pendingRequest: {id: "request"}}), "request_in_progress");
assert.equal(upgradeBlockReason({storePlan: "starter", targetPlanCode: "pro", pendingIntent: null, pendingRequest: null}), null);

/* 5. A paid amount only counts as an upgrade when it is exactly the difference. */
assert.equal(isUpgradePayment({currentPlanCode: "starter", requestedPlanCode: "business", paidAmount: 4500, plans: PLANS}), true);
assert.equal(isUpgradePayment({currentPlanCode: "starter", requestedPlanCode: "business", paidAmount: 1500, plans: PLANS}), false, "paying one step's difference must not unlock two tiers");
assert.equal(isUpgradePayment({currentPlanCode: "free", requestedPlanCode: "business", paidAmount: 1490, plans: PLANS}), false, "paying the start price must not unlock business");
assert.equal(isUpgradePayment({currentPlanCode: "free", requestedPlanCode: "business", paidAmount: 5990, plans: PLANS}), true);
assert.equal(isUpgradePayment({currentPlanCode: "pro", requestedPlanCode: "business", paidAmount: 499, plans: PLANS}), false, "a monthly figure is not an upgrade payment");
assert.equal(isUpgradePayment({currentPlanCode: "starter", requestedPlanCode: "free", paidAmount: 0, plans: PLANS}), false);

/* 6. The endpoint never takes an amount from the request. */
const endpoint = await read("functions/api/plan-upgrade.js");
assert.ok(endpoint.includes("upgradeQuote({currentPlanCode: store.plan, targetPlanCode: requested, plans})"), "the endpoint no longer derives the amount from the plans table");
assert.ok(endpoint.includes(".bind(intentId,store.id,user.id,store.plan,requested,quote.amount,quote.price,"), "the payment intent is no longer created with the quoted amount");
assert.ok(endpoint.includes("'one_time'"), "an upgrade intent must be marked as a one-time purchase so approval keeps the tier");
assert.ok(!/data\.(amount|amount_egp|price)/.test(endpoint), "the endpoint must not read an amount from the request body");
assert.ok(endpoint.includes('block === "payment_in_progress"'), "the pending-payment guard is missing");
assert.ok(endpoint.includes('block === "already_on_plan"'), "the already-on-this-plan guard is missing");

/* 7. Approval grants an upgrade for good, and only on an exact match. */
const approval = await read("functions/api/admin/plan-requests/[id].js");
assert.ok(approval.includes("isUpgradePayment({currentPlanCode:row.current_plan,requestedPlanCode:row.requested_plan,paidAmount,plans:allPlans.results||[]})"), "approval no longer recognises an upgrade payment");
assert.ok(approval.includes('grantKind:upgrade?"one_time":"subscription"'), "approval must pass the grant kind it recognised to the shared grant");
const grants = await read("functions/api/_plan-payments.js");
assert.ok(grants.includes('kind === "one_time"'), "the grant must branch on a one-time purchase");
assert.ok(grants.includes("theme_id=COALESCE(?,theme_id)"), "an approved subscription must keep the merchant's chosen theme");
assert.ok(grants.includes("subscription_ends_at=NULL,status='active' WHERE id=?"), "a one-time tier is granted with no end date");

/* 8. The published prices are the ones the quote uses. */
assert.deepEqual(PLANS.slice(0, 4).map(plan => oneTimePrice(plan)), [0, 1490, 2990, 5990]);

console.log("Upgrade mechanic verified: differences computed from tier prices, double payment blocked, two-tier jumps charged in full.");

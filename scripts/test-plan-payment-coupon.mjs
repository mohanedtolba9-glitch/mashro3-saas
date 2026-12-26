/* Guards the discount code a merchant types on the plan payment screen.
 *
 *   node scripts/test-plan-payment-coupon.mjs
 *
 * The code is the only thing the browser sends. Everything else — the percentage,
 * the price it applies to, the amount the merchant is told to transfer — is
 * recomputed on the server from the intent and the plans table, so these tests run
 * the real route handler against a real SQLite database built from schema.sql plus
 * the migrations:
 *
 *  1. A 20% code on a Free -> Start payment (1,490) makes the amount 1,192, and
 *     the intent records the code, the percentage and the discounted amount.
 *  2. The discount is taken off the tier difference, not the target price: a
 *     Start -> Business upgrade owes 4,500 and a 20% code makes it 3,600, never
 *     4,792 off the 5,990 list price.
 *  3. A second code replaces the first instead of stacking on it, and the intent
 *     still holds exactly one reserved use.
 *  4. Removing the code puts the full price back and releases the use.
 *  5. A wrong code, an expired code and a code past its usage limit are refused
 *     with the price left alone.
 *  6. The last use of a one-use code cannot be promised twice.
 *  7. A payment already sent for review cannot be re-priced.
 *  8. An approved discounted payment still grants the tier permanently, and the
 *     reserved use becomes a redeemed one.
 *  9. No client-sent amount is ever trusted: the request body carries no price.
 */
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {dirname, resolve} from "node:path";
import {createHash} from "node:crypto";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = file => readFile(resolve(root, file), "utf8");

const MIGRATIONS = [
  "0003_commerce_and_recovery.sql",
  "0004_owner_recovery.sql",
  "0005_subscriptions_and_plan_limits.sql",
  "0006_account_monthly_pricing.sql",
  "0007_payment_settings_and_themes.sql",
  "0008_customer_support.sql",
  "0009_renewal_requests.sql",
  "0010_support_agents.sql",
  "0011_plan_change_requests.sql",
  "0012_plan_payment_intents.sql",
  "0014_annual_subscriptions.sql",
  "0015_store_telegram_chat.sql",
  "0016_coupons_and_chat_controls.sql",
  "0017_admin_audit_and_call_permissions.sql",
  "0018_customer_notifications_feedback.sql",
  "0019_support_read_receipts_replies.sql",
  "0020_support_messenger_controls.sql",
  "0021_support_calls.sql",
  "0022_customer_success_automation.sql",
  "0023_customer_success_idempotency.sql",
  "0029_account_moderation_archive.sql",
  "0032_customer_device_bans.sql",
  "0036_email_auth_and_customer_quick_login.sql",
  "0037_support_owner_approvals_and_audit.sql",
  "0038_correct_legacy_support_message.sql",
  "0041_one_time_plans.sql",
  "0042_plan_payment_review.sql"
];

const db = new DatabaseSync(":memory:");
db.exec("PRAGMA foreign_keys=OFF");
db.exec(await read("schema.sql"));
for (const file of MIGRATIONS) db.exec(await read("migrations/" + file));

const env = {
  DB: {
    prepare(sql) {
      return {
        _params: [],
        bind(...params) { this._params = params; return this; },
        async first() {
          const row = db.prepare(sql).get(...this._params);
          return row === undefined ? null : row;
        },
        async all() { return {results: db.prepare(sql).all(...this._params)}; },
        async run() {
          const info = db.prepare(sql).run(...this._params);
          return {meta: {changes: Number(info.changes)}, changes: Number(info.changes)};
        }
      };
    },
    async batch(statements) {
      const out = [];
      for (const statement of statements) out.push(await statement.run());
      return out;
    }
  }
};

const {onRequestPost} = await import("../functions/api/plan-payment-coupon.js");
const {onRequestPost: cancelIntent} = await import("../functions/api/plan-payment-intents.js");
const {applyPaymentResult, STAGE, INTENT_TTL_MS} = await import("../functions/api/_plan-payments.js");
const {couponProblem, discountedAmount, preCouponAmount} = await import("../functions/api/_plan-coupon.js");

/* ---- fixtures ------------------------------------------------------------ */
let counter = 0;
const uuid = () => {
  counter += 1;
  return `bbbbbbbb-bbbb-4bbb-8bbb-${String(counter).padStart(12, "0")}`;
};

/* A signed-in merchant: the route reads the session cookie and resolves the user
 * exactly as it does in production. */
function seedStore({plan = "free"} = {}) {
  const userId = uuid(), storeId = uuid(), token = "token-" + userId;
  db.prepare("INSERT INTO users(id,name,email,password_hash,is_active) VALUES(?,?,?,?,1)").run(userId, "Owner", `owner-${userId}@example.invalid`, "x");
  db.prepare("INSERT INTO stores(id,owner_id,name,slug,plan,status) VALUES(?,?,?,?,?, 'active')").run(storeId, userId, "Test store", "store-" + storeId.slice(-8), plan);
  const hash = createHash("sha256").update(token).digest("hex");
  db.prepare("INSERT INTO sessions(id_hash,user_id,expires_at) VALUES(?,?,?)").run(hash, userId, Date.now() + 3600000);
  return {userId, storeId, cookie: `mashro3_session=${token}`};
}

function seedIntent({store, currentPlan = "free", requestedPlan = "starter", amount = 1490, base = 1490, grantKind = "one_time", stage = STAGE.CREATED, coupon = null, couponCode = "", couponPercent = 0}) {
  const intentId = uuid();
  db.prepare("INSERT INTO plan_payment_intents(id,store_id,owner_id,current_plan,requested_plan,amount_egp,billing_cycle,duration_months,base_amount_egp,stage,status,expires_at,grant_kind,coupon_id,coupon_code,coupon_discount_percent) VALUES(?,?,?,?,?,?, 'monthly',1,?,?, 'pending',?,?,?,?,?)")
    .run(intentId, store.storeId, store.userId, currentPlan, requestedPlan, amount, base, stage, Date.now() + INTENT_TTL_MS, grantKind, coupon, couponCode, couponPercent);
  return intentId;
}

function seedCoupon({code, percent = 20, maxUses = 100, active = 1, expiresAt = null}) {
  const couponId = uuid();
  db.prepare("INSERT INTO subscription_coupons(id,code,discount_percent,max_uses,is_active,expires_at) VALUES(?,?,?,?,?,?)")
    .run(couponId, code, percent, maxUses, active, expiresAt);
  return couponId;
}

async function post(store, payload) {
  const request = new Request("https://mashro3-saas.pages.dev/api/plan-payment-coupon", {
    method: "POST",
    headers: {"Content-Type": "application/json", Cookie: store.cookie},
    body: JSON.stringify(payload)
  });
  const response = await onRequestPost({request, env});
  return {status: response.status, body: await response.json()};
}

const intentRow = id => db.prepare("SELECT amount_egp,coupon_id,coupon_code,coupon_discount_percent,stage FROM plan_payment_intents WHERE id=?").get(id);
const redemptions = id => db.prepare("SELECT coupon_id,status FROM coupon_redemptions WHERE reference_type='plan' AND reference_id=?").all(id);

/* ---- 1. Twenty percent off a Free -> Start payment ------------------------ */
{
  const store = seedStore();
  const couponId = seedCoupon({code: "KHOFASH20", percent: 20});
  const intentId = seedIntent({store, amount: 1490, base: 1490});

  const result = await post(store, {code: "khofash20"});
  assert.equal(result.status, 200, "a live code must be accepted");
  assert.equal(result.body.amount_egp, 1192, "20% off 1,490 is 1,192");
  assert.equal(result.body.pre_coupon_amount_egp, 1490);
  assert.equal(result.body.discount_egp, 298);
  assert.equal(result.body.coupon_code, "KHOFASH20", "the code is stored in its canonical case");

  const intent = intentRow(intentId);
  assert.equal(Number(intent.amount_egp), 1192, "the intent carries the discounted amount");
  assert.equal(intent.coupon_code, "KHOFASH20");
  assert.equal(Number(intent.coupon_discount_percent), 20);
  assert.equal(intent.coupon_id, couponId);

  const holds = redemptions(intentId);
  assert.equal(holds.length, 1, "one redemption row per intent");
  assert.equal(holds[0].status, "reserved", "the use is held, not spent, until the owner approves");
  assert.equal(result.body.payment.amount_egp, 1192, "the payment screen is told the new amount");
  assert.equal(result.body.payment.coupon_code, "KHOFASH20");
}

/* ---- 2. The discount comes off the difference, not the list price --------- */
{
  const store = seedStore({plan: "starter"});
  seedCoupon({code: "SAVE20", percent: 20});
  const intentId = seedIntent({store, currentPlan: "starter", requestedPlan: "business", amount: 4500, base: 5990});

  const result = await post(store, {code: "SAVE20"});
  assert.equal(result.status, 200);
  assert.equal(result.body.pre_coupon_amount_egp, 4500, "the merchant owes the tier difference");
  assert.equal(result.body.amount_egp, 3600, "20% off the 4,500 difference, not off the 5,990 list price");
  assert.equal(Number(intentRow(intentId).amount_egp), 3600);
}

/* ---- 3. A second code replaces the first, it does not stack --------------- */
{
  const store = seedStore();
  seedCoupon({code: "FIRST20", percent: 20});
  const second = seedCoupon({code: "SECOND50", percent: 50});
  const intentId = seedIntent({store, amount: 1490, base: 1490});

  assert.equal((await post(store, {code: "FIRST20"})).body.amount_egp, 1192);
  const result = await post(store, {code: "SECOND50"});
  assert.equal(result.status, 200);
  assert.equal(result.body.amount_egp, 745, "50% off the original 1,490, not off 1,192");
  assert.equal(result.body.pre_coupon_amount_egp, 1490);

  const holds = redemptions(intentId);
  assert.equal(holds.length, 1, "still exactly one redemption row");
  assert.equal(holds[0].coupon_id, second, "and it now holds the second coupon");
  assert.equal(holds[0].status, "reserved");
}

/* ---- 4. Removing the code puts the full price back ------------------------ */
{
  const store = seedStore();
  seedCoupon({code: "TAKE20", percent: 20});
  const intentId = seedIntent({store, amount: 1490, base: 1490});
  await post(store, {code: "TAKE20"});

  const result = await post(store, {code: ""});
  assert.equal(result.status, 200);
  assert.equal(result.body.amount_egp, 1490, "the amount goes back to the full price");
  assert.equal(result.body.coupon_code, "");
  const intent = intentRow(intentId);
  assert.equal(Number(intent.amount_egp), 1490);
  assert.equal(intent.coupon_code, "");
  assert.equal(Number(intent.coupon_discount_percent), 0);
  assert.equal(redemptions(intentId)[0].status, "released", "the held use goes back to the pool");
}

/* ---- 5. Wrong, expired and exhausted codes leave the price alone ---------- */
{
  const store = seedStore();
  seedCoupon({code: "OLD20", percent: 20, expiresAt: Date.now() - 1000});
  const spent = seedCoupon({code: "SPENT10", percent: 10, maxUses: 1});
  const other = seedStore();
  const otherIntent = seedIntent({store: other, amount: 1490, base: 1490});
  db.prepare("INSERT INTO coupon_redemptions(id,coupon_id,store_id,reference_id,reference_type,status) VALUES(?,?,?,?,'plan','redeemed')").run(uuid(), spent, other.storeId, otherIntent);
  const intentId = seedIntent({store, amount: 1490, base: 1490});

  const wrong = await post(store, {code: "NOPE"});
  assert.equal(wrong.status, 404);
  assert.equal(wrong.body.error, "كود الخصم غير صحيح أو غير متاح");

  const expired = await post(store, {code: "OLD20"});
  assert.equal(expired.status, 400);
  assert.equal(expired.body.error, "انتهت صلاحية كود الخصم");

  const used = await post(store, {code: "SPENT10"});
  assert.equal(used.status, 409);
  assert.equal(used.body.error, "تم استخدام الحد الأقصى لهذا الكوبون");

  const intent = intentRow(intentId);
  assert.equal(Number(intent.amount_egp), 1490, "a refused code never moves the price");
  assert.equal(intent.coupon_code, "");
  assert.equal(redemptions(intentId).length, 0, "and never leaves a reservation behind");
}

/* ---- 6. The last use of a one-use code cannot be promised twice ---------- */
{
  const first = seedStore(), second = seedStore();
  const couponId = seedCoupon({code: "ONLYONE", percent: 30, maxUses: 1});
  seedIntent({store: first, amount: 1490, base: 1490});
  const secondIntent = seedIntent({store: second, amount: 1490, base: 1490});

  assert.equal((await post(first, {code: "ONLYONE"})).status, 200, "the first merchant takes the single use");
  const refused = await post(second, {code: "ONLYONE"});
  assert.equal(refused.status, 409, "the second merchant cannot hold the same use");
  assert.equal(Number(intentRow(secondIntent).amount_egp), 1490, "and is quoted the full price");
  assert.equal(redemptions(secondIntent).length, 0);
  assert.equal(db.prepare("SELECT COUNT(*) c FROM coupon_redemptions WHERE coupon_id=? AND status='reserved'").get(couponId).c, 1, "exactly one live hold exists");
}

/* ---- 7. A payment already sent for review cannot be re-priced ------------ */
{
  const store = seedStore();
  seedCoupon({code: "LATE20", percent: 20});
  const intentId = seedIntent({store, amount: 1490, base: 1490, stage: STAGE.AWAITING_REVIEW});
  const result = await post(store, {code: "LATE20"});
  assert.equal(result.status, 409, "the review copy of the amount is final");
  assert.equal(Number(intentRow(intentId).amount_egp), 1490);
}

/* ---- 8. A discounted payment still grants the tier permanently ----------- */
{
  const store = seedStore();
  const couponId = seedCoupon({code: "GRANT20", percent: 20});
  const intentId = seedIntent({store, amount: 1490, base: 1490});
  await post(store, {code: "GRANT20"});

  db.prepare("UPDATE plan_payment_intents SET stage='awaiting_review',submitted_at=?,reported_amount_egp=1192 WHERE id=?").run(Date.now(), intentId);
  const approved = await applyPaymentResult(env, {intentId, result: "paid", paidAmountEgp: 1192, actor: "owner@baynzo.test", source: "admin_panel"});
  assert.ok(approved.ok, "the discounted payment is approved");
  assert.equal(approved.grant.kind, "one_time", "a discount does not turn a one-time purchase into a subscription");

  const after = db.prepare("SELECT plan,subscription_ends_at FROM stores WHERE id=?").get(store.storeId);
  assert.equal(after.plan, "starter", "the tier is granted");
  assert.equal(after.subscription_ends_at, null, "and it does not expire");
  assert.equal(redemptions(intentId)[0].status, "redeemed", "the held use becomes a spent one");
  assert.equal(db.prepare("SELECT COUNT(*) c FROM subscription_invoices WHERE reference_id=?").get("plan:" + intentId).c, 1, "the invoice records the discounted payment");
  const invoice = db.prepare("SELECT amount_egp FROM subscription_invoices WHERE reference_id=?").get("plan:" + intentId);
  assert.equal(Number(invoice.amount_egp), 1192, "for the amount actually paid");
  assert.equal(couponId, redemptions(intentId)[0].coupon_id);
}

/* ---- 9. The request cannot set the price --------------------------------- */
{
  const store = seedStore();
  seedCoupon({code: "FIXED20", percent: 20});
  seedIntent({store, amount: 1490, base: 1490});
  const result = await post(store, {code: "FIXED20", amount_egp: 1, discount_percent: 99, total: 1});
  assert.equal(result.body.amount_egp, 1192, "an amount or percentage in the body is ignored");
}

/* ---- 10. The merchant can walk away before paying ----------------------- */
{
  const store = seedStore();
  const couponId = seedCoupon({code: "WALK20", percent: 20});
  const intentId = seedIntent({store, amount: 1490, base: 1490});
  await post(store, {code: "WALK20"});
  assert.equal(redemptions(intentId)[0].status, "reserved");

  /* No id in the body: the server takes the open intent from the session. */
  const response = await cancelIntent({
    request: new Request("https://mashro3-saas.pages.dev/api/plan-payment-intents", {
      method: "POST",
      headers: {"Content-Type": "application/json", Cookie: store.cookie},
      body: JSON.stringify({action: "cancel", intent_id: "not-a-real-intent"})
    }),
    env
  });
  const result = await response.json();
  assert.equal(result.cancelled, true, "the open attempt is cancelled");
  assert.equal(result.intent_id, intentId, "and it is the store's own open intent");
  assert.equal(intentRow(intentId).stage, STAGE.EXPIRED, "the store is free at once, not in 24 hours");
  assert.equal(redemptions(intentId)[0].status, "released", "the coupon use goes back to the pool");
  assert.equal(db.prepare("SELECT COUNT(*) c FROM coupon_redemptions WHERE coupon_id=? AND status='reserved'").get(couponId).c, 0);
  const again = await (await cancelIntent({
    request: new Request("https://mashro3-saas.pages.dev/api/plan-payment-intents", {method: "POST", headers: {"Content-Type": "application/json", Cookie: store.cookie}, body: JSON.stringify({action: "cancel"})}),
    env
  })).json();
  assert.equal(again.cancelled, false, "cancelling twice is a no-op");
}

/* ---- Pure helpers ------------------------------------------------------- */
{
  assert.equal(discountedAmount(1490, 20), 1192);
  assert.equal(discountedAmount(4500, 20), 3600);
  assert.equal(discountedAmount(1490, 0), 1490);
  assert.equal(discountedAmount(1490, 100), 15, "a 100% code is clamped to 99%");
  assert.equal(couponProblem({coupon: {is_active: 1, max_uses: 5}, usedCount: 4, now: 1}), null);
  assert.equal(couponProblem({coupon: {is_active: 1, max_uses: 5}, usedCount: 5, now: 1}).status, 409);
  assert.equal(couponProblem({coupon: {is_active: 0, max_uses: 5}, usedCount: 0, now: 1}).status, 404);
  assert.equal(preCouponAmount({grant_kind: "one_time", current_plan: "starter", requested_plan: "business", amount_egp: 3600, base_amount_egp: 5990, coupon_discount_percent: 20}, {oneTime: {starter: 1490, business: 5990}}), 4500, "the difference is derived, so a second code does not compound");
  assert.equal(preCouponAmount({grant_kind: "subscription", amount_egp: 159, base_amount_egp: 199}, {}), 199, "the legacy monthly path keeps its stored pre-coupon amount");
}

console.log("Plan payment coupons: all checks passed");

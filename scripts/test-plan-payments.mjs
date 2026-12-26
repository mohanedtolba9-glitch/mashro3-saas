/* Guards the in-app plan payment flow.
 *
 *   node scripts/test-plan-payments.mjs
 *
 * The old flow sent the merchant to an external page and asked it whether the
 * transfer had been verified; that page answered 404 for every intent, so a
 * paying merchant could never get a plan. These tests run the replacement
 * against a real SQLite database built from schema.sql plus the migrations:
 *
 *  1. Migration 0042 applies and adds the review columns and the proof table.
 *  2. A stale intent expires on a time basis with no coupon involved, so a
 *     merchant is never locked out of starting a new payment.
 *  3. Approving an intent grants the plan: one-time upgrades stay permanent (no
 *     addMonths(now, 1)), the legacy monthly path still adds its month, the
 *     plan_change_requests row is recorded, and the invoice is written.
 *  4. Rejecting records a reason the merchant can see and leaves the store alone.
 *  5. A merchant who declares a different amount is still granted the tier the
 *     admin approved, and the difference is recorded instead of silently failing.
 *  6. A repeated approval is a no-op (a gateway retry cannot grant twice).
 *  7. Nothing in the code can 404 its way into a dead end: no reference to the
 *     external payment page is left, and the admin panel, Telegram and the
 *     gateway endpoint all go through the same applyPaymentResult() seam.
 */
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFile, readdir} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {dirname, resolve} from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = file => readFile(resolve(root, file), "utf8");

/* The migration set the CI schema check already proves applies to a fresh
 * database, plus the new payment review migration. */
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
  "0036_email_auth_and_customer_quick_login.sql",
  "0037_support_owner_approvals_and_audit.sql",
  "0038_correct_legacy_support_message.sql",
  "0041_one_time_plans.sql",
  "0042_plan_payment_review.sql"
];

const db = new DatabaseSync(":memory:");
db.exec("PRAGMA foreign_keys=OFF");
db.exec(await read("schema.sql"));
for (const file of MIGRATIONS) {
  db.exec(await read("migrations/" + file));
}

/* A D1-shaped facade over the in-memory database. */
const env = {
  DB: {
    prepare(sql) {
      return {
        _params: [],
        bind(...params) {
          this._params = params;
          return this;
        },
        async first() {
          const row = db.prepare(sql).get(...this._params);
          return row === undefined ? null : row;
        },
        async all() {
          return {results: db.prepare(sql).all(...this._params)};
        },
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

const {
  expireStaleIntents,
  openIntentForStore,
  applyPaymentResult,
  grantPlan,
  intentPayload,
  grantKindFor,
  addMonths,
  STAGE,
  INTENT_TTL_MS
} = await import("../functions/api/_plan-payments.js");

/* ---- 1. The schema the flow needs ---------------------------------------- */
const intentColumns = new Set(db.prepare("PRAGMA table_info(plan_payment_intents)").all().map(row => row.name));
for (const column of ["stage", "expires_at", "submitted_at", "reviewed_at", "reviewed_by", "review_note", "payment_method", "reported_amount_egp", "paid_amount_egp", "proof_id", "grant_kind"]) {
  assert.ok(intentColumns.has(column), `plan_payment_intents is missing ${column}`);
}
assert.ok(
  db.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='table' AND name='plan_payment_proofs'").get().c === 1,
  "plan_payment_proofs table is missing"
);
const proofColumns = new Set(db.prepare("PRAGMA table_info(plan_payment_proofs)").all().map(row => row.name));
for (const column of ["intent_id", "mime_type", "image_base64", "reported_amount_egp", "method"]) {
  assert.ok(proofColumns.has(column), `plan_payment_proofs is missing ${column}`);
}

const plans = db.prepare("SELECT code,is_active,monthly_price,one_time_price FROM plans").all();
const priceOf = code => Number(plans.find(plan => plan.code === code)?.one_time_price || 0);
assert.equal(priceOf("starter"), 1490, "the Start tier must still cost 1,490 (prices are not part of this change)");
assert.equal(priceOf("free"), 0, "the free tier stays free");

/* ---- fixtures ------------------------------------------------------------ */
let counter = 0;
const uuid = () => {
  counter += 1;
  const tail = String(counter).padStart(12, "0");
  return `aaaaaaaa-aaaa-4aaa-8aaa-${tail}`;
};

function seedStore({plan = "free", name = "Test store"} = {}) {
  const userId = uuid(), storeId = uuid();
  db.prepare("INSERT INTO users(id,name,email,password_hash) VALUES(?,?,?,?)").run(userId, "Owner", `owner-${userId}@example.invalid`, "x");
  db.prepare("INSERT INTO stores(id,owner_id,name,slug,plan,status,subscription_ends_at,monthly_price_egp) VALUES(?,?,?,?,?, 'active',NULL,99)").run(storeId, userId, name, "store-" + storeId.slice(-8), plan);
  return {userId, storeId};
}

function seedIntent({store, requestedPlan = "starter", amount = 1490, grantKind = "one_time", stage = STAGE.CREATED, expiresAt = Date.now() + INTENT_TTL_MS, coupon = null}) {
  const intentId = uuid();
  db.prepare("INSERT INTO plan_payment_intents(id,store_id,owner_id,current_plan,requested_plan,amount_egp,billing_cycle,duration_months,base_amount_egp,stage,status,expires_at,grant_kind,reported_amount_egp,coupon_id) VALUES(?,?,?,?,?,?, 'monthly',1,?,?, 'pending',?,?,?,?)")
    .run(intentId, store.storeId, store.userId, "free", requestedPlan, amount, amount, stage, expiresAt, grantKind, null, coupon);
  return intentId;
}

/* ---- 2. A stale intent expires without a coupon --------------------------- */
{
  const store = seedStore();
  const stale = seedIntent({store, expiresAt: Date.now() - 1000});
  assert.ok(db.prepare("SELECT stage FROM plan_payment_intents WHERE id=?").get(stale).stage === STAGE.CREATED, "the fixture starts open");
  const expired = await expireStaleIntents(env, {storeId: store.storeId});
  assert.equal(expired, 1, "one stale intent should expire");
  const row = db.prepare("SELECT stage,status FROM plan_payment_intents WHERE id=?").get(stale);
  assert.equal(row.stage, STAGE.EXPIRED, "a stale intent must expire");
  assert.equal(row.status, "expired", "the legacy status follows the stage");
  assert.equal(await openIntentForStore(env, store.storeId), null, "an expired intent must not block a new payment");

  /* A coupon reservation attached to the abandoned intent is released. */
  db.prepare("INSERT INTO subscription_coupons(id,code,discount_percent,max_uses,is_active) VALUES('coupon-1','SAVE10',10,5,1)").run();
  const withCoupon = seedIntent({store, expiresAt: Date.now() - 500, coupon: "coupon-1"});
  db.prepare("INSERT INTO coupon_redemptions(id,coupon_id,store_id,reference_id,reference_type,status) VALUES('redemption-1','coupon-1',?,?,'plan','reserved')").run(store.storeId, withCoupon);
  await expireStaleIntents(env, {storeId: store.storeId});
  assert.equal(db.prepare("SELECT status FROM coupon_redemptions WHERE id='redemption-1'").get().status, "released", "the coupon reservation must be released");
}

/* ---- 3a. Approving a one-time upgrade grants it permanently --------------- */
{
  const store = seedStore();
  const intentId = seedIntent({store, requestedPlan: "starter", amount: 1490, grantKind: "one_time"});
  db.prepare("UPDATE plan_payment_intents SET stage='awaiting_review',submitted_at=?,reported_amount_egp=1490 WHERE id=?").run(Date.now(), intentId);
  const result = await applyPaymentResult(env, {intentId, result: "paid", paidAmountEgp: 1490, actor: "owner@baynzo.test", note: "transfer checked", source: "admin_panel"});
  assert.ok(result.ok, "the approval must succeed");
  assert.equal(result.grant.kind, "one_time", "a one-time upgrade is not a subscription");

  const intent = db.prepare("SELECT stage,status,paid_amount_egp,grant_kind FROM plan_payment_intents WHERE id=?").get(intentId);
  assert.equal(intent.stage, STAGE.APPROVED);
  assert.equal(intent.status, "completed", "the legacy status must read completed");
  assert.equal(Number(intent.paid_amount_egp), 1490);

  const after = db.prepare("SELECT plan,monthly_price_egp,subscription_ends_at,subscription_amount_egp FROM stores WHERE id=?").get(store.storeId);
  assert.equal(after.plan, "starter", "the store must actually move to the paid plan");
  assert.equal(after.subscription_ends_at, null, "a one-time upgrade must not get an end date");
  assert.equal(Number(after.monthly_price_egp), 0, "a one-time tier has no monthly price");
  assert.equal(Number(after.subscription_amount_egp), 1490, "the store records what it paid");

  const request = db.prepare("SELECT status,admin_note FROM plan_change_requests WHERE id=?").get(intentId);
  assert.equal(request.status, "approved", "approving the payment records the plan change request");
  const invoices = db.prepare("SELECT COUNT(*) c FROM subscription_invoices WHERE reference_id=?").get("plan:" + intentId).c;
  assert.equal(invoices, 1, "the payment is written to the invoice ledger");

  /* 6. A retry cannot grant twice. */
  const again = await applyPaymentResult(env, {intentId, result: "paid", paidAmountEgp: 1490, actor: "gateway", source: "gateway"});
  assert.equal(again.already, true, "a repeated approval is a no-op");
  assert.equal(db.prepare("SELECT COUNT(*) c FROM subscription_invoices WHERE reference_id=?").get("plan:" + intentId).c, 1, "no second invoice");
}

/* ---- 3b. The legacy monthly path still adds its month -------------------- */
{
  const store = seedStore();
  const intentId = seedIntent({store, requestedPlan: "starter", amount: 199, grantKind: "subscription"});
  db.prepare("UPDATE plan_payment_intents SET stage='awaiting_review' WHERE id=?").run(intentId);
  const before = Date.now();
  const result = await applyPaymentResult(env, {intentId, result: "paid", paidAmountEgp: 199, actor: "owner@baynzo.test", source: "admin_panel"});
  assert.ok(result.ok);
  assert.equal(result.grant.kind, "subscription");
  const after = db.prepare("SELECT plan,subscription_ends_at FROM stores WHERE id=?").get(store.storeId);
  assert.equal(after.plan, "starter");
  const expected = addMonths(before, 1);
  assert.ok(Math.abs(Number(after.subscription_ends_at) - expected) < 60000, "a monthly payment still grants one month");
  assert.ok(Number(after.subscription_ends_at) > before, "the month is in the future");
}

/* ---- 4. Rejecting records the reason the merchant sees ------------------- */
{
  const store = seedStore();
  const intentId = seedIntent({store, amount: 1490});
  db.prepare("UPDATE plan_payment_intents SET stage='awaiting_review',reported_amount_egp=1490 WHERE id=?").run(intentId);
  db.prepare("INSERT INTO subscription_coupons(id,code,discount_percent,max_uses,is_active) VALUES('coupon-2','SAVE20',20,5,1)").run();
  db.prepare("UPDATE plan_payment_intents SET coupon_id='coupon-2' WHERE id=?").run(intentId);
  db.prepare("INSERT INTO coupon_redemptions(id,coupon_id,store_id,reference_id,reference_type,status) VALUES('redemption-2','coupon-2',?,?,'plan','reserved')").run(store.storeId, intentId);

  const reason = "المبلغ المحوّل أقل من قيمة الباقة";
  const result = await applyPaymentResult(env, {intentId, result: "rejected", actor: "owner@baynzo.test", note: reason, source: "admin_panel"});
  assert.ok(result.ok);
  assert.equal(result.stage, STAGE.REJECTED);
  const intent = db.prepare("SELECT stage,status,review_note FROM plan_payment_intents WHERE id=?").get(intentId);
  assert.equal(intent.stage, STAGE.REJECTED);
  assert.equal(intent.review_note, reason, "the reason is stored on the intent");
  const request = db.prepare("SELECT status,admin_note FROM plan_change_requests WHERE id=?").get(intentId);
  assert.equal(request.status, "rejected");
  assert.equal(request.admin_note, reason, "the merchant's request history carries the reason");
  const notification = db.prepare("SELECT message FROM customer_notifications WHERE entity_id=? ORDER BY created_at DESC LIMIT 1").get(intentId);
  assert.ok(notification && notification.message.includes(reason), "the merchant is notified with the reason");
  assert.equal(db.prepare("SELECT plan FROM stores WHERE id=?").get(store.storeId).plan, "free", "a rejected payment must not move the store");
  assert.equal(db.prepare("SELECT status FROM coupon_redemptions WHERE id='redemption-2'").get().status, "released", "the coupon goes back");
}

/* ---- 5. A declared amount that differs is recorded, not silently dropped -- */
{
  const store = seedStore();
  const intentId = seedIntent({store, amount: 1490, grantKind: "one_time"});
  db.prepare("UPDATE plan_payment_intents SET stage='awaiting_review',reported_amount_egp=1000 WHERE id=?").run(intentId);
  const result = await applyPaymentResult(env, {intentId, result: "paid", actor: "owner@baynzo.test", note: "accepted a partial transfer", source: "admin_panel"});
  assert.ok(result.ok, "the admin can still approve after seeing a mismatch");
  const intent = db.prepare("SELECT paid_amount_egp FROM plan_payment_intents WHERE id=?").get(intentId);
  assert.equal(Number(intent.paid_amount_egp), 1000, "the amount actually paid is what is recorded");
  assert.equal(db.prepare("SELECT plan FROM stores WHERE id=?").get(store.storeId).plan, "starter", "the tier the admin approved is granted");
  assert.equal(db.prepare("SELECT subscription_ends_at FROM stores WHERE id=?").get(store.storeId).subscription_ends_at, null, "and it is still a one-time tier");
  const invoice = db.prepare("SELECT amount_egp FROM subscription_invoices WHERE reference_id=?").get("plan:" + intentId);
  assert.equal(Number(invoice.amount_egp), 1000, "the invoice records what was actually paid");
}

/* ---- 3c/5b. The amount test still recognises an upgrade without grant_kind - */
{
  const kind = grantKindFor({currentPlan: "free", requestedPlan: "business", paidAmountEgp: 5990, billingCycle: "monthly", durationMonths: 1, plans});
  assert.equal(kind.kind, "one_time", "paying the full one-time price is an upgrade");
  const monthly = grantKindFor({currentPlan: "free", requestedPlan: "starter", paidAmountEgp: 199, billingCycle: "monthly", durationMonths: 1, plans});
  assert.equal(monthly.kind, "subscription", "paying a monthly figure is a subscription");
  const yearly = grantKindFor({currentPlan: "free", requestedPlan: "starter", paidAmountEgp: 199, billingCycle: "yearly", durationMonths: 12, plans});
  assert.equal(yearly.months, 12, "a yearly intent grants twelve months");
}

/* ---- The free plan is granted permanently -------------------------------- */
{
  const store = seedStore({plan: "starter"});
  const granted = await grantPlan(env, {storeId: store.storeId, ownerId: store.userId, currentPlan: "starter", requestedPlan: "free", requestId: uuid(), silent: true, skipInvoice: true});
  assert.ok(granted.ok);
  const after = db.prepare("SELECT plan,subscription_ends_at FROM stores WHERE id=?").get(store.storeId);
  assert.equal(after.plan, "free");
  assert.equal(after.subscription_ends_at, null, "the free plan has no end date");
}

/* ---- The payment screen gets everything from the server ------------------- */
{
  const store = seedStore();
  const intentId = seedIntent({store, amount: 1490});
  db.prepare("INSERT OR REPLACE INTO platform_settings(setting_key,setting_value) VALUES('payment_wallet_number','01000000000'),('payment_instapay_username','pay@example.com')").run();
  const payload = await intentPayload(env, db.prepare("SELECT * FROM plan_payment_intents WHERE id=?").get(intentId), db.prepare("SELECT id,name FROM stores WHERE id=?").get(store.storeId));
  assert.equal(payload.amount_egp, 1490, "the screen shows the server-priced amount");
  assert.equal(payload.reference, intentId);
  assert.ok(payload.methods.some(method => method.id === "wallet" && method.value === "01000000000"), "the wallet number comes from platform settings");
  assert.ok(payload.methods.some(method => method.id === "instapay" && method.value === "pay@example.com"), "the InstaPay address comes from platform settings");
}

/* ---- 7. Nothing can 404 its way into a dead end --------------------------- */
const files = [];
async function walk(dir) {
  for (const entry of await readdir(resolve(root, dir), {withFileTypes: true})) {
    const path = dir + "/" + entry.name;
    if (entry.isDirectory()) await walk(path);
    else if (entry.name.endsWith(".js")) files.push(path);
  }
}
await walk("functions");
for (const file of files) {
  const source = await read(file);
  assert.ok(!source.includes("khofash-site"), `${file} still calls the external payment page`);
}

const intentsSource = await read("functions/api/plan-payment-intents.js");
assert.ok(!intentsSource.includes("payment_url"), "the intent endpoint must not hand back an external payment link");
assert.ok(intentsSource.includes("expireStaleIntents"), "the checkout frees itself from abandoned intents");
assert.ok(!intentsSource.includes("datetime('now','-1 day')"), "expiry is no longer a coupon-only side effect");

const confirmation = await read("functions/api/payment-confirmation.js");
assert.ok(confirmation.includes("applyPaymentResult"), "the gateway seam grants through the shared function");
assert.ok(confirmation.includes("PAYMENT_GATEWAY_SECRET"), "a gateway callback is authenticated");
assert.ok(!confirmation.includes("PAYMENT_STATUS"), "the external status lookup is gone");

const telegram = await read("functions/api/telegram-webhook.js");
assert.ok(telegram.includes("applyPaymentResult"), "the Telegram buttons act on the payment intent");
assert.ok(!telegram.includes("AND status='completed'"), "Telegram no longer waits on an external verification flag");

const adminDecision = await read("functions/api/admin/plan-payments/[id].js");
assert.ok(adminDecision.includes("applyPaymentResult"), "the admin panel decision uses the same seam");

const adminList = await read("functions/api/admin/plan-requests.js");
assert.ok(adminList.includes("proof_url"), "the admin list exposes the uploaded screenshot");
assert.ok(adminList.includes("amount_mismatch"), "the admin list flags an amount mismatch");

const app = await read("src/app.js");
assert.ok(app.includes("showPlanPayment"), "the app renders the in-app payment screen");
assert.ok(!app.includes("location.href=result.payment_url"), "no paid plan click leaves the app");
assert.ok(app.includes("/api/plan-payment-proof"), "the payment screen uploads the transfer screenshot");
assert.ok(app.includes("الدفع السابق مرفوض") && app.includes("previous.review_note"), "a rejected payment shows the merchant the reason");
assert.ok(app.includes("الدفع السابق لم يكتمل"), "an abandoned payment says it did not complete instead of offering a resume loop");
assert.ok(app.includes("الدفعة بانتظار مراجعة الإدارة"), "an uploaded payment shows the awaiting-review state");
assert.ok(app.includes("/api/admin/plan-payments/"), "the admin queue decides through the payment endpoint");

console.log("In-app plan payment: schema, expiry, approval, rejection, mismatch, idempotency and the single grant seam all validated");

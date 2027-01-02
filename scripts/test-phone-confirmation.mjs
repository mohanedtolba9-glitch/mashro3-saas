/* Phone confirmation at checkout, without an SMS gateway.
 *
 *   node scripts/test-phone-confirmation.mjs
 *
 * A wrong digit is what makes an order unreachable, so the customer types the number
 * twice and the server stores one canonical shape. These tests run the real order route
 * against a real SQLite database built from schema.sql plus the migrations:
 *
 *  1. The same number written two different ways is accepted, stored as +2010xxxxxxxx
 *     and marked confirmed.
 *  2. A mismatch is refused, and the refusal leaves no order and no stock change behind.
 *  3. A landline, a short number and a letter-only entry are refused.
 *  4. Arabic-Indic digits are the same number.
 *  5. A request without the second field (an older bundle) is still taken, and marked
 *     unconfirmed, so the merchant can see it was never checked.
 *  6. The merchant's order screen shows which numbers were confirmed.
 */
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {dirname, resolve} from "node:path";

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
  "0026_storefront_loyalty_consent.sql",
  "0027_subscription_pause.sql",
  "0029_account_moderation_archive.sql",
  "0032_customer_device_bans.sql",
  "0036_email_auth_and_customer_quick_login.sql",
  "0037_support_owner_approvals_and_audit.sql",
  "0038_correct_legacy_support_message.sql",
  "0041_one_time_plans.sql",
  "0042_plan_payment_review.sql",
  "0045_order_numbers.sql",
  "0047_product_options.sql",
  "0050_whatsapp_order_button.sql",
  "0051_order_track_token.sql",
  "0052_order_phone_confirmation.sql",
  "0053_product_low_stock_threshold.sql",
  "0054_marketing_email.sql"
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

const orderRoute = await import("../functions/api/public/store/[slug]/orders.js");

let counter = 0;
const uuid = () => {
  counter += 1;
  return `eeeeeeee-eeee-4eee-8eee-${String(counter).padStart(12, "0")}`;
};

const storeId = uuid(), productId = uuid();
db.prepare("INSERT INTO users(id,name,email,password_hash,is_active) VALUES(?,?,?,?,1)").run("owner-1", "Owner", "owner@example.invalid", "x");
db.prepare("INSERT INTO stores(id,owner_id,name,slug,plan,status,whatsapp_phone,delivery_fee) VALUES(?,?,'متجر هنودي','hanoudi-demo','free','active','',25)").run(storeId, "owner-1");
db.prepare("INSERT INTO products(id,store_id,name,price,stock,active) VALUES(?,?,'تيشيرت',175,10,1)").run(productId, storeId);

async function placeOrder({phone, confirm, withConfirmField = true} = {}) {
  const payload = {
    customer_name: "عميل",
    customer_phone: phone,
    customer_address: "شارع 1",
    governorate: "القاهرة",
    district: "مدينة نصر",
    payment_method: "cod",
    items: [{product_id: productId, quantity: 1}]
  };
  if (withConfirmField) payload.customer_phone_confirm = confirm;
  const request = new Request("https://mashro3-saas.pages.dev/api/public/store/hanoudi-demo/orders", {
    method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(payload)
  });
  const response = await orderRoute.onRequestPost({request, env, params: {slug: "hanoudi-demo"}});
  return {status: response.status, body: await response.json()};
}

const orderRow = id => db.prepare("SELECT customer_phone,customer_phone_confirmed FROM orders WHERE id=?").get(id);
const orderCount = () => db.prepare("SELECT COUNT(*) n FROM orders").get().n;
const stock = () => db.prepare("SELECT stock FROM products WHERE id=?").get(productId).stock;

/* ---- 1. The same number, written two ways --------------------------------- */
{
  const before = orderCount(), stockBefore = stock();
  const placed = await placeOrder({phone: "01012345678", confirm: "+20 101 234 5678"});
  assert.equal(placed.status, 201, JSON.stringify(placed.body));
  const row = orderRow(placed.body.order_id);
  assert.equal(row.customer_phone, "+201012345678", "the number is stored in one canonical shape");
  assert.equal(Number(row.customer_phone_confirmed), 1, "a number typed twice and matching is confirmed");
  assert.equal(orderCount(), before + 1);
  assert.equal(stock(), stockBefore - 1);
}

/* ---- 2. A mismatch is refused, and nothing is left behind ---------------- */
{
  const before = orderCount(), stockBefore = stock();
  const refused = await placeOrder({phone: "01012345678", confirm: "01012345670"});
  assert.equal(refused.status, 400);
  assert.match(refused.body.error, /الرقمين مش زي بعض/, "the customer is told the two entries disagree");
  assert.equal(orderCount(), before, "no order is created");
  assert.equal(stock(), stockBefore, "no stock is reserved");
}

/* ---- 3. Numbers that cannot receive a delivery call ---------------------- */
for (const bad of ["0223456789", "0101234", "010123456789", "abcdefghijk", ""]) {
  const refused = await placeOrder({phone: bad, confirm: bad});
  assert.equal(refused.status, 400, `${JSON.stringify(bad)} must be refused`);
  assert.match(refused.body.error, /رقم مصري صحيح/, `the message explains what is wrong for ${JSON.stringify(bad)}`);
}

/* ---- 4. Arabic-Indic digits are the same number -------------------------- */
{
  const placed = await placeOrder({phone: "٠١٠١٢٣٤٥٦٧٨", confirm: "01012345678"});
  assert.equal(placed.status, 201, JSON.stringify(placed.body));
  assert.equal(orderRow(placed.body.order_id).customer_phone, "+201012345678");
  assert.equal(Number(orderRow(placed.body.order_id).customer_phone_confirmed), 1);
}

/* ---- 5. An older bundle that does not send the second field -------------- */
{
  const placed = await placeOrder({phone: "01112345678", withConfirmField: false});
  assert.equal(placed.status, 201, "the order is still taken");
  assert.equal(Number(orderRow(placed.body.order_id).customer_phone_confirmed), 0, "and marked unconfirmed");
}

/* ---- 6. The merchant sees which numbers were confirmed ------------------- */
const app = await read("src/app.js");
assert.ok(app.includes('name="customer_phone_confirm"'), "the checkout asks for the number twice");
assert.match(app, /name="customer_phone_confirm" required/, "the second entry is required in the form");
assert.match(app, /Number\(o\.customer_phone_confirmed\)===1\?'<span class="pill green">الرقم مؤكد<\/span>':'<span class="pill red">الرقم غير مؤكد<\/span>'/, "the order card says whether the number was confirmed");
assert.match(app, /digitsOf\(data\.customer_phone\)===digitsOf\(data\.customer_phone_confirm\)/, "an obvious mismatch is caught before the request, in the field-by-field check");
assert.match(app, /الرقمين مش زي بعض/, "and the mismatch has its own message");

/* The canonical number is what the merchant's own WhatsApp link opens. */
const waLink = String(orderRow((await placeOrder({phone: "01012345678", confirm: "01012345678"})).body.order_id).customer_phone).replace(/\D/g, "");
assert.equal(waLink, "201012345678", "the stored number opens the customer's WhatsApp directly");

console.log("Phone confirmation verified: typed twice, one canonical shape, mismatches refused, unconfirmed visible to the merchant.");

/* The customer's own tracking page.
 *
 *   node scripts/test-order-tracking.mjs
 *
 * The link has to work without an account, and it has to be the only thing that grants
 * access to that order. So these tests run the real routes against a real SQLite
 * database built from schema.sql plus the migrations:
 *
 *  1. Placing an order mints a 32-hex token on the server and returns a /track?t= link.
 *  2. Two orders never share a token, and the token is not the order number.
 *  3. The token opens exactly that order: items, total, status.
 *  4. Nothing else comes back: no phone, no address, no internal id, no second order.
 *  5. A wrong token, an unknown token and a malformed token all get the same refusal,
 *     with no order data in it.
 *  6. The older order-number-plus-phone lookup still works, including for a number
 *     stored in a different shape.
 *  7. The page renders the four steps in order and marks the current one; a cancelled
 *     order says so instead of showing a step.
 *  8. The confirmation screen links to the order's own link.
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
const trackRoute = await import("../functions/api/public/orders/track.js");

/* ---- fixtures ------------------------------------------------------------ */
let counter = 0;
const uuid = () => {
  counter += 1;
  return `dddddddd-dddd-4ddd-8ddd-${String(counter).padStart(12, "0")}`;
};

const storeId = uuid(), productId = uuid();
db.prepare("INSERT INTO users(id,name,email,password_hash,is_active) VALUES(?,?,?,?,1)").run("owner-1", "Owner", "owner@example.invalid", "x");
db.prepare("INSERT INTO stores(id,owner_id,name,slug,plan,status,whatsapp_phone,delivery_fee) VALUES(?,?,'متجر هنودي','hanoudi-demo','free','active','',25)").run(storeId, "owner-1");
db.prepare("INSERT INTO products(id,store_id,name,price,stock,active) VALUES(?,?,'تيشيرت',175,50,1)").run(productId, storeId);

async function placeOrder({phone = "01012345678", items = [{product_id: productId, quantity: 2}]} = {}) {
  const request = new Request("https://mashro3-saas.pages.dev/api/public/store/hanoudi-demo/orders", {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({customer_name: "عميل", customer_phone: phone, customer_address: "شارع 1", governorate: "القاهرة", district: "مدينة نصر", payment_method: "cod", items})
  });
  const response = await orderRoute.onRequestPost({request, env, params: {slug: "hanoudi-demo"}});
  return {status: response.status, body: await response.json()};
}

const getTrack = async token => {
  const response = await trackRoute.onRequestGet({request: new Request(`https://mashro3-saas.pages.dev/api/public/orders/track?token=${encodeURIComponent(token)}`), env});
  return {status: response.status, body: await response.json()};
};

/* ---- 1 and 2. A token per order, minted on the server -------------------- */
const first = await placeOrder();
assert.equal(first.status, 201);
assert.match(first.body.tracking_url, /\/track\?t=[0-9a-f]{32}$/, "the confirmation carries a link with a 32-hex token");
const firstToken = first.body.tracking_url.split("t=")[1];
const firstRow = db.prepare("SELECT track_token,order_number FROM orders WHERE id=?").get(first.body.order_id);
assert.equal(firstRow.track_token, firstToken, "the token in the link is the one stored on the order");
assert.notEqual(firstToken, String(firstRow.order_number), "the link is never the order number");
assert.notEqual(firstToken, first.body.order_id, "the link is never the internal id");

const second = await placeOrder();
const secondToken = second.body.tracking_url.split("t=")[1];
assert.notEqual(secondToken, firstToken, "two orders never share a link");

/* ---- 3. The token opens that order --------------------------------------- */
const opened = await getTrack(firstToken);
assert.equal(opened.status, 200);
assert.equal(opened.body.order.order_number, first.body.order_number);
assert.equal(opened.body.order.total, first.body.total);
assert.equal(opened.body.order.status, "new");
assert.equal(opened.body.items.length, 1);
assert.equal(opened.body.items[0].product_name, "تيشيرت");
assert.equal(Number(opened.body.items[0].quantity), 2);

/* ---- 4. Nothing else comes back ------------------------------------------ */
const payload = JSON.stringify(opened.body);
for (const forbidden of ["customer_phone", "customer_address", "customer_name", "note", "01012345678", "شارع 1", "governorate", "district"]) {
  assert.ok(!payload.includes(forbidden), `the tracking payload must not carry ${forbidden}`);
}
assert.deepEqual(Object.keys(opened.body.order).sort(), ["created_at", "order_number", "payment_method", "payment_status", "status", "store_name", "total", "updated_at"], "the order is a whitelist, not the row");
assert.equal(opened.body.order.order_number, first.body.order_number, "the response carries this order and no other");
assert.equal(Object.keys(opened.body).sort().join(","), "items,order", "the response is the order and its items, nothing else");

/* ---- 5. Wrong, unknown and malformed tokens ------------------------------ */
const unknown = await getTrack("0".repeat(32));
assert.equal(unknown.status, 404);
assert.equal(unknown.body.order, undefined, "a refusal carries no order");
assert.equal(JSON.stringify(unknown.body).includes("order_number"), false);
for (const bad of ["", "abc", "../../etc/passwd", "zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz", "0".repeat(31)]) {
  const response = await getTrack(bad);
  assert.equal(response.status, 404, `a malformed token is refused: ${JSON.stringify(bad)}`);
}

/* ---- 6. The older lookup still works ------------------------------------- */
const postTrack = async (orderId, phone) => {
  const response = await trackRoute.onRequestPost({request: new Request("https://mashro3-saas.pages.dev/api/public/orders/track", {
    method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({order_id: orderId, phone})
  }), env});
  return {status: response.status, body: await response.json()};
};
const legacy = await postTrack(first.body.order_id, "01012345678");
assert.equal(legacy.status, 200, "the order number plus phone lookup still opens the order");
assert.equal(legacy.body.order.order_number, first.body.order_number);
const legacyShape = await postTrack(first.body.order_id, "+20 101 234 5678");
assert.equal(legacyShape.status, 200, "the same number typed another way still opens it");
const wrongPhone = await postTrack(first.body.order_id, "01099999999");
assert.equal(wrongPhone.status, 404, "a wrong phone is refused");
/* The confirmation screen shows "#1", so that is what the customer has to be able to
   type: the number on its own and the number with its hash both open the order. */
const byNumber = await postTrack(String(first.body.order_number), "01012345678");
assert.equal(byNumber.status, 200, "the order number alone opens the order");
assert.equal(byNumber.body.order.order_number, first.body.order_number);
const byHashNumber = await postTrack("#" + first.body.order_number, "01012345678");
assert.equal(byHashNumber.status, 200, "the number as the confirmation writes it, #1, opens the order");
const numberWrongPhone = await postTrack(String(first.body.order_number), "01099999999");
assert.equal(numberWrongPhone.status, 404, "the order number with a wrong phone is refused");
const notANumber = await postTrack("hello", "01012345678");
assert.equal(notANumber.status, 400, "something that is neither an order number nor an id is refused as input");

/* ---- 7. The page: four steps, current one marked ------------------------- */
const app = await read("src/app.js");
assert.match(app, /const ORDER_STEPS=\[\s*\{ar:"تم الاستلام"/, "the steps start at تم الاستلام");
const stepsBlock = app.slice(app.indexOf("const ORDER_STEPS=["), app.indexOf("];", app.indexOf("const ORDER_STEPS=[")));
const stepOrder = ["تم الاستلام", "قيد التجهيز", "تم الشحن", "تم التسليم"].map(step => stepsBlock.indexOf(step));
assert.deepEqual([...stepOrder].sort((a, b) => a - b), stepOrder, "the steps are in the order the order goes through them");
assert.ok(stepOrder.every(index => index > 0), "all four steps are present");
assert.match(app, /return \(\{new:0,confirmed:0,preparing:1,shipped:2,completed:3\}\)\[status\]\?\?-1;/, "each merchant status maps to one step");
assert.match(app, /index===current\?"current"/, "the current step is marked");
assert.match(app, /status==="cancelled"\)return '<div class="order-cancelled"/, "a cancelled order says so instead of showing a step");
assert.ok(app.includes('new URLSearchParams(location.search)') && app.includes('params.get("t")'), "the page reads the token from its own link");
assert.ok(!/orderTrackingHtml[\s\S]{0,4000}customer_phone/.test(app.slice(app.indexOf("function orderTrackingHtml"), app.indexOf("async function orderTrackingPage"))), "the tracking view never renders the customer's phone");

/* ---- 8. The confirmation links to the order's own link ------------------- */
assert.ok(app.includes("result.tracking_url"), "the confirmation uses the server's tracking link");

/* The migration gives every existing order a token, and no two the same. */
const backfill = await read("migrations/0051_order_track_token.sql");
assert.match(backfill, /UPDATE orders SET track_token = lower\(hex\(randomblob\(16\)\)\) WHERE track_token = ''/, "existing orders get a token too");
assert.match(backfill, /CREATE INDEX IF NOT EXISTS idx_orders_track_token/, "the token lookup is indexed");

console.log("Order tracking verified: unguessable link, that order only, no phone or address, four steps, legacy lookup intact.");

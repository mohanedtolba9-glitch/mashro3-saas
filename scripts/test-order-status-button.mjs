/* The order pill: it may only go green when the server has written the order.
 *
 *   node scripts/test-order-status-button.mjs
 *
 * What this proves:
 *   1. The button starts idle, pressable, with the total on it.
 *   2. Sending disables it (a second POST would be a second order) and says so.
 *   3. The green state is only reachable through succeed(), which the checkout calls
 *      after the endpoint answered with an order id; fail() is the only other ending.
 *   4. A failure is red, says it was not sent, and is pressable again in the same
 *      frame, so a dropped connection costs a tap and not a reload.
 *   5. The real order endpoint answers 201 with an order_id, and refuses a bad line
 *      without one, so the page's success condition matches what the server sends.
 *   6. The animation is decoration: it is aria-hidden, it takes no pointer events,
 *      and under reduced motion nothing travels.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import {
  ORDER_STATES, ORDER_SUCCESS_LABEL, ORDER_FAILED_LABEL, ORDER_SENDING_LABEL,
  orderStatusButtonMarkup, mountOrderStatusButton,
} from "../src/order-status-button.js";
import { extraTranslations } from "../src/ui-strings.js";

const read = path => readFileSync(path, "utf8");
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/* A button shaped like the one the page mounts, without a DOM. */
function fakeButton() {
  const label = { textContent: "" };
  const listeners = {};
  const attributes = {};
  const style = { values: {}, setProperty(name, value) { this.values[name] = value; } };
  const button = {
    dataset: {},
    disabled: false,
    style,
    type: "submit",
    querySelector: selector => (selector === ".order-pill-label" ? label : null),
    addEventListener: (name, handler) => { listeners[name] = handler; },
    setAttribute: (name, value) => { attributes[name] = value; },
    getAttribute: name => (name in attributes ? attributes[name] : null),
    getBoundingClientRect: () => ({ width: 340 }),
  };
  return { button, label, listeners, style };
}

/* ---------- 1. the markup ---------- */
const markup = orderStatusButtonMarkup({ label: "تأكيد الطلب · 200 ج.م" });
assert.ok(markup.includes('type="submit"'), "the pill submits the checkout form");
assert.ok(markup.includes('data-state="idle"'), "and starts idle");
assert.ok(!markup.includes('data-state="success"'), "nothing in the markup starts green");
assert.ok(markup.includes('aria-busy="false"'), "it is not busy until a request starts");
assert.equal((markup.match(/aria-hidden="true"/g) || []).length, 4, "the road, the truck, its glyph and the check are decoration");
assert.ok(markup.includes("order-pill-label\">تأكيد الطلب · 200 ج.م"), "the total is on the button");

/* ---------- 2 to 4. the state machine ---------- */
{
  const { button, label, listeners } = fakeButton();
  const pill = mountOrderStatusButton(button, { label: "تأكيد الطلب · 200 ج.م" });
  assert.equal(pill.state, ORDER_STATES.idle);
  assert.equal(button.disabled, false, "an idle button takes a press");
  assert.equal(label.textContent, "تأكيد الطلب · 200 ج.م");

  pill.setLabel("تأكيد الطلب · 175 ج.م");
  assert.equal(label.textContent, "تأكيد الطلب · 175 ج.م", "a coupon repaints the total");

  pill.setBusy(true);
  assert.equal(pill.state, ORDER_STATES.sending);
  assert.equal(button.disabled, true, "a second press cannot post a second order");
  assert.equal(button.getAttribute("aria-busy"), "true");
  assert.equal(label.textContent, ORDER_SENDING_LABEL);

  await pill.succeed({ holdMs: 5 });
  assert.equal(pill.state, ORDER_STATES.success, "succeed() is the only way to green");
  assert.equal(label.textContent, ORDER_SUCCESS_LABEL);
  assert.equal(button.disabled, false, "and the button is pressable again");

  pill.reset();
  assert.equal(pill.state, ORDER_STATES.idle);
  assert.equal(label.textContent, "تأكيد الطلب · 175 ج.م", "the total survives a reset");

  pill.setBusy(true);
  pill.fail({ holdMs: 60000 });
  assert.equal(pill.state, ORDER_STATES.failed);
  assert.equal(button.dataset.state, "failed");
  assert.equal(label.textContent, ORDER_FAILED_LABEL);
  assert.equal(button.disabled, false, "a failure never locks the button");
  assert.equal(pill.busy, false);
  assert.notEqual(pill.state, ORDER_STATES.success, "a failure is never green");
  listeners.pointerdown();
  assert.equal(pill.state, ORDER_STATES.idle, "a press on the red state returns the label at once");

  /* The red state clears itself when nobody presses. */
  const auto = fakeButton();
  const second = mountOrderStatusButton(auto.button, { label: "تأكيد الطلب" });
  second.fail({ holdMs: 5 });
  assert.equal(second.state, ORDER_STATES.failed);
  await wait(20);
  assert.equal(second.state, ORDER_STATES.idle, "the red state clears itself");
}

/* ---------- 5. the page is wired to the endpoint's answer ---------- */
const app = read("src/app.js");
assert.ok(app.includes('from "./order-status-button.js"'), "app.js imports the pill");
assert.ok(app.includes("orderStatusButtonMarkup({label:\"تأكيد الطلب · \"+money("), "the checkout mounts the pill with the total");
assert.ok(app.includes("if(!result||!result.order_id)throw"), "a 2xx with no order id is a failure, not a success");
assert.match(app, /await orderButton\.succeed\(\);/, "the green state follows the endpoint's answer");
assert.match(app, /catch\(err\)\{orderButton\.fail\(\);/, "every other ending is a visible failure");
assert.ok(app.indexOf("const result=await api(") < app.indexOf("await orderButton.succeed();"), "succeed() cannot run before the request is answered");
assert.ok(!/btn\.textContent="تم استلام/.test(app), "the old text swap is gone");
assert.ok(app.includes("if(orderButton.busy)return"), "one request at a time");
assert.ok(app.includes("orderButton.setLabel("), "the coupon repaints through the pill, not around it");

/* ---------- 5b. the endpoint it talks to ---------- */
const db = new DatabaseSync(":memory:");
db.exec("PRAGMA foreign_keys=OFF");
db.exec(read("schema.sql"));
for (const file of readdirSync("migrations").filter(name => /^\d{4}_.+\.sql$/.test(name)).sort()) {
  try { db.exec(read("migrations/" + file)); } catch {}
}
const makeStatement = (sql, params = []) => ({
  bind: (...args) => makeStatement(sql, args),
  async first() { const row = db.prepare(sql).get(...params); return row === undefined ? null : row; },
  async all() { return { results: db.prepare(sql).all(...params) }; },
  async run() { const info = db.prepare(sql).run(...params); return { meta: { changes: Number(info.changes) }, changes: Number(info.changes) }; },
});
const env = { DB: { prepare: sql => makeStatement(sql), async batch(statements) { const out = []; for (const statement of statements) out.push(await statement.run()); return out; } } };

db.prepare("INSERT INTO users(id,name,email,password_hash,is_active) VALUES(?,?,?,?,1)").run("owner-1", "Owner", "owner@example.invalid", "x");
db.prepare("INSERT INTO stores(id,owner_id,name,slug,plan,status,whatsapp_phone,delivery_fee) VALUES(?,?,'متجر','pill-demo','free','active','',25)").run("store-1", "owner-1");
db.prepare("INSERT INTO products(id,store_id,name,price,stock,active) VALUES(?,?,'تيشيرت',175,10,1)").run("product-1", "store-1");

const orderRoute = await import("../functions/api/public/store/[slug]/orders.js");
const place = async (items, phone = "01012345678") => {
  const request = new Request("https://baynzo.test/api/public/store/pill-demo/orders", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      customer_name: "عميل", customer_phone: phone, customer_phone_confirm: phone,
      customer_address: "شارع 1", governorate: "القاهرة", district: "مدينة نصر",
      payment_method: "cod", items,
    }),
  });
  const response = await orderRoute.onRequestPost({ request, env, params: { slug: "pill-demo" } });
  return { status: response.status, body: await response.json() };
};

const placed = await place([{ product_id: "product-1", quantity: 1 }]);
assert.equal(placed.status, 201, JSON.stringify(placed.body));
assert.ok(placed.body.order_id, "a placed order comes back with the id the button needs");
assert.equal(placed.body.ok, true);
assert.ok(placed.body.order_number >= 1, "and the number the customer reads out");

const refused = await place([{ product_id: "gone", quantity: 1 }]);
assert.equal(refused.status, 409, "a product that is no longer for sale is refused");
assert.equal(refused.body.order_id, undefined, "and there is no order id for the button to trust");

/* ---------- 6. the animation is decoration ---------- */
const css = read("src/order-status-button.css");
assert.ok(/@media \(prefers-reduced-motion:reduce\)/.test(css), "there is a reduced-motion branch");
assert.match(css, /\[data-state="sending"\] \.order-pill-truck\{animation:none/, "reduced motion does not drive the truck");
assert.match(css, /\.order-pill\[data-state="failed"\]\{animation:none\}/, "and does not shake");
assert.ok(css.includes("pointer-events:none"), "nothing in the pill takes a press from the button");
assert.ok(css.includes("overflow:hidden"), "the truck cannot paint outside the pill");
assert.ok(!/\.order-pill\{[^}]*pointer-events:none/.test(css), "the button itself still takes the press");

/* ---------- 7. the English side ---------- */
for (const value of [ORDER_SENDING_LABEL, ORDER_SUCCESS_LABEL, ORDER_FAILED_LABEL, "السيرفر مرجّعش رقم طلب. الطلب مش مؤكد — جرّب تاني."]) {
  assert.ok(Object.prototype.hasOwnProperty.call(extraTranslations, value), "no English row for: " + value);
  assert.ok(!/[\u0600-\u06FF]/.test(extraTranslations[value]), "the English side must be English: " + value);
}

console.log("Order pill: idle, sending, green only after the server named the order, red and pressable again on any failure, and an endpoint whose 201 carries the id it waits for.");

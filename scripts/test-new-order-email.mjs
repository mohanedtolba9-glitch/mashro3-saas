/* The merchant's new-order email.
 *
 * The order is committed before the mail is built, so the contract is:
 *   1. a committed order sends one Arabic email to the owner's account address,
 *      carrying the store, the order number, the customer and phone, the total
 *      and a link to that order in the dashboard;
 *   2. a mail failure never fails or removes the order;
 *   3. an environment with no transport configured still creates the order and
 *      sends nothing.
 */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { onRequestPost } from "../functions/api/public/store/[slug]/orders.js";

function freshDb() {
  const db = new DatabaseSync(":memory:");
  db.exec(`
CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT);
CREATE TABLE stores(id TEXT PRIMARY KEY,owner_id TEXT,name TEXT,slug TEXT,plan TEXT,status TEXT,subscription_pause_until INTEGER,subscription_paused_at INTEGER,subscription_ends_at INTEGER,whatsapp_phone TEXT,telegram_chat_id TEXT,delivery_fee INTEGER,payment_instructions TEXT);
CREATE TABLE plans(code TEXT PRIMARY KEY,name TEXT,monthly_price INTEGER,description TEXT,products_limit INTEGER,monthly_orders_limit INTEGER,inventory_level TEXT,analytics_level TEXT,customization_level TEXT,priority_support INTEGER,theme_count INTEGER);
CREATE TABLE products(id TEXT PRIMARY KEY,store_id TEXT,name TEXT,price INTEGER,stock INTEGER,active INTEGER,low_stock_threshold INTEGER);
CREATE TABLE product_variants(id TEXT PRIMARY KEY,product_id TEXT,store_id TEXT,combination TEXT,label TEXT,stock INTEGER,price_delta INTEGER,active INTEGER);
CREATE TABLE orders(id TEXT PRIMARY KEY,store_id TEXT,customer_name TEXT,customer_phone TEXT,customer_address TEXT,note TEXT,total INTEGER,status TEXT,customer_phone_alt TEXT,governorate TEXT,district TEXT,latitude REAL,longitude REAL,payment_method TEXT,payment_status TEXT,loyalty_consent INTEGER,created_at TEXT DEFAULT CURRENT_TIMESTAMP,order_number INTEGER,track_token TEXT NOT NULL DEFAULT '',updated_at TEXT,customer_phone_confirmed INTEGER NOT NULL DEFAULT 0,customer_email TEXT NOT NULL DEFAULT '',discount_egp INTEGER NOT NULL DEFAULT 0,coupon_code TEXT NOT NULL DEFAULT '');
CREATE TABLE order_items(id TEXT PRIMARY KEY,order_id TEXT,product_id TEXT,product_name TEXT,unit_price INTEGER,quantity INTEGER,variant_id TEXT,variant_label TEXT);
CREATE TABLE marketing_links(id TEXT PRIMARY KEY,store_id TEXT,code TEXT,is_active INTEGER);
CREATE TABLE marketing_events(id TEXT PRIMARY KEY,store_id TEXT,link_id TEXT,event_type TEXT,order_id TEXT,session_key TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,UNIQUE(link_id,event_type,session_key));
CREATE TABLE customer_notifications(id TEXT PRIMARY KEY,user_id TEXT,store_id TEXT,kind TEXT,title TEXT,message TEXT,entity_id TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE automation_events(id TEXT PRIMARY KEY,rule_key TEXT,entity_type TEXT,entity_id TEXT,status TEXT,details_json TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE platform_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT);
INSERT INTO users VALUES('owner-1','Store Owner','owner@example.com');
INSERT INTO stores VALUES('store-1','owner-1','متجر هدى','huda-store','pro','active',NULL,NULL,0,'01012345678','',25,'تحويل فودافون كاش');
INSERT INTO plans VALUES('pro','Growth',99,'Test',-1,200,'advanced','advanced','full',1,10);
INSERT INTO products VALUES('product-1','store-1','تيشيرت قطن',100,5,1,5);
`);
  return db;
}
function fakeEnv(db, extra = {}) {
  class Statement {
    constructor(sql) { this.sql = sql; this.args = []; }
    bind(...args) { this.args = args; return this; }
    first() { return db.prepare(this.sql).get(...this.args) || null; }
    all() { return { results: db.prepare(this.sql).all(...this.args) }; }
    async run() { const result = db.prepare(this.sql).run(...this.args); return { meta: { changes: Number(result.changes) } }; }
  }
  const DB = { prepare(sql) { return new Statement(sql); }, async batch(statements) { const out = []; for (const statement of statements) out.push(await statement.run()); return out; } };
  return { DB, ...extra };
}
const payload = {
  customer_name: "عميل تجريبي",
  customer_phone: "01098765432",
  customer_address: "12 شارع الاختبار",
  governorate: "القاهرة",
  district: "مدينة نصر",
  payment_method: "cod",
  items: [{ product_id: "product-1", quantity: 2 }],
};
function orderRequest() {
  return new Request("https://baynzo.test/api/public/store/huda-store/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
}

/* 1. A configured transport sends one message to the owner's address. */
{
  const db = freshDb();
  const sent = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => { sent.push({ url: String(url), body: JSON.parse(options.body) }); return new Response(JSON.stringify({ messageId: "brevo-1" }), { status: 201 }); };
  const env = fakeEnv(db, { EMAIL_DRIVER: "brevo", BREVO_API_KEY: "test-key" });
  const response = await onRequestPost({ request: orderRequest(), env, params: { slug: "huda-store" } });
  globalThis.fetch = realFetch;
  assert.equal(response.status, 201, "the order must still be created");
  const result = await response.json();
  assert.equal(sent.length, 1, "exactly one email per order");
  assert.equal(sent[0].url, "https://api.brevo.com/v3/smtp/email");
  const message = sent[0].body;
  assert.equal(message.to[0].email, "owner@example.com", "the mail goes to the address on the owner's account");
  assert.ok(message.subject.includes("#1"), "the subject names the order number: " + message.subject);
  assert.ok(message.subject.includes("متجر هدى"), "the subject names the store");
  assert.ok(message.textContent.includes("عميل تجريبي"), "the body names the customer");
  assert.ok(message.textContent.includes("01098765432"), "the body carries the customer's phone");
  assert.ok(message.textContent.includes("تيشيرت قطن"), "the body lists the product");
  assert.ok(message.textContent.includes("225"), "the body carries the order total (200 + 25 delivery): " + message.textContent);
  assert.ok(message.textContent.includes("/dashboard?order=" + result.order_id), "the body links to that order in the dashboard");
  assert.ok(message.htmlContent.includes("/dashboard?order=" + result.order_id), "the HTML body carries the same link");
  assert.equal(db.prepare("SELECT COUNT(*) n FROM orders").get().n, 1);
}

/* 2. A rejected send leaves the order exactly as it was. */
{
  const db = freshDb();
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("network down"); };
  const env = fakeEnv(db, { EMAIL_DRIVER: "brevo", BREVO_API_KEY: "test-key" });
  const response = await onRequestPost({ request: orderRequest(), env, params: { slug: "huda-store" } });
  globalThis.fetch = realFetch;
  assert.equal(response.status, 201, "a mail failure must not fail checkout");
  const result = await response.json();
  assert.ok(result.order_id);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM orders").get().n, 1, "the order is committed even when the mail is not sent");
  assert.equal(db.prepare("SELECT COUNT(*) n FROM order_items").get().n, 1);
  assert.equal(db.prepare("SELECT stock FROM products WHERE id='product-1'").get().stock, 3, "stock is reserved regardless of mail");
}

/* 3. No transport configured: the order is created and nothing is attempted. */
{
  const db = freshDb();
  let calls = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { calls += 1; return new Response("{}", { status: 200 }); };
  const env = fakeEnv(db, {});
  const response = await onRequestPost({ request: orderRequest(), env, params: { slug: "huda-store" } });
  globalThis.fetch = realFetch;
  assert.equal(response.status, 201);
  assert.equal(calls, 0, "an environment with no driver must not attempt a send");
  assert.equal(db.prepare("SELECT COUNT(*) n FROM orders").get().n, 1);
}

/* 4. An owner with no address on file is skipped, not an error. */
{
  const db = freshDb();
  db.exec("UPDATE users SET email='' WHERE id='owner-1'");
  const env = fakeEnv(db, { EMAIL_DRIVER: "brevo", BREVO_API_KEY: "test-key" });
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; return new Response("{}", { status: 200 }); };
  const response = await onRequestPost({ request: orderRequest(), env, params: { slug: "huda-store" } });
  globalThis.fetch = realFetch;
  assert.equal(response.status, 201);
  assert.equal(calls, 0);
}

console.log("New-order merchant email checks passed.");

/* 4. The email is sold on نمو: a store on a lower plan still takes the order, and
 * the merchant still gets the dashboard notice, but no email. */
{
  const db = freshDb();
  db.prepare("UPDATE stores SET plan='starter' WHERE id='store-1'").run();
  db.prepare("INSERT OR REPLACE INTO plans VALUES('starter','Start',99,'Test',100,200,'basic','basic','enhanced',0,10)").run();
  const sent = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => { sent.push({ url: String(url), body: JSON.parse(options.body) }); return new Response(JSON.stringify({ messageId: "brevo-2" }), { status: 201 }); };
  const env = fakeEnv(db, { EMAIL_DRIVER: "brevo", BREVO_API_KEY: "test-key" });
  const response = await onRequestPost({ request: orderRequest(), env, params: { slug: "huda-store" } });
  globalThis.fetch = realFetch;
  assert.equal(response.status, 201, "the order must still be created on a plan without the email");
  assert.equal(sent.length, 0, "a store on بداية must not receive the order email");
  assert.equal(db.prepare("SELECT COUNT(*) n FROM customer_notifications WHERE kind='new_order'").get().n, 1, "the dashboard notice must still be written");
}
console.log("merchant order email: نمو only, and the order never depends on it");

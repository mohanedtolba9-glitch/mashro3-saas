/* Email marketing: the popup's capture, the one-time code, the abandoned-cart
 * email and the merchant's own list.
 *
 *   node scripts/test-marketing-email.mjs
 *
 * What it proves, against the real migration and the real handlers:
 *   1. a capture writes one lead and one one-time code, and the same address
 *      asking again gets the same code instead of a second one;
 *   2. a store with the popup switched off refuses a capture and writes nothing;
 *   3. a cart snapshot is priced from the database, never from the browser;
 *   4. an order with a code pays the discount, the total is subtotal + delivery
 *      - discount, the code is spent, and a second order with it is refused;
 *   5. an order without a code is charged exactly what it was before;
 *   6. the sweep sends one abandoned-cart email per due cart, closes it, and a
 *      second sweep sends nothing;
 *   7. an unsubscribed address gets no email and its waiting cart is closed;
 *   8. one store never sees another store's leads or messages.
 *
 * No real mail leaves: the transport is the Brevo driver and fetch is stubbed,
 * so the test proves the request the provider would have received.
 */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { onRequestPost as captureLead } from "../functions/api/public/marketing/lead.js";
import { onRequestGet as readCart, onRequestPost as saveCart } from "../functions/api/public/marketing/cart.js";
import { onRequestGet as unsubscribe } from "../functions/api/public/marketing/unsubscribe.js";
import { onRequestPost as placeOrder } from "../functions/api/public/store/[slug]/orders.js";
import { onRequestPost as couponPreview } from "../functions/api/public/store/[slug]/coupon.js";
import { onRequestGet as marketingGet, onRequestPost as marketingPost } from "../functions/api/marketing-email.js";

const BASE_SCHEMA = `
CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT,is_active INTEGER DEFAULT 1);
CREATE TABLE account_bans(user_id TEXT PRIMARY KEY,reason TEXT,expires_at INTEGER);
CREATE TABLE session_devices(session_hash TEXT PRIMARY KEY,device_hash TEXT);
CREATE TABLE device_bans(device_hash TEXT PRIMARY KEY,expires_at INTEGER,reason TEXT);
CREATE TABLE customer_devices(device_hash TEXT PRIMARY KEY,last_seen_at TEXT);
CREATE TABLE sessions(id_hash TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER);
CREATE TABLE stores(id TEXT PRIMARY KEY,owner_id TEXT,name TEXT,slug TEXT,description TEXT,phone TEXT,plan TEXT,status TEXT,
  subscription_pause_until INTEGER,subscription_paused_at INTEGER,subscription_ends_at INTEGER,whatsapp_phone TEXT,
  telegram_chat_id TEXT,delivery_fee INTEGER,payment_instructions TEXT,theme_id TEXT,whatsapp_order_enabled INTEGER);
CREATE TABLE plans(code TEXT PRIMARY KEY,name TEXT,monthly_price INTEGER,description TEXT,products_limit INTEGER,
  monthly_orders_limit INTEGER,inventory_level TEXT,analytics_level TEXT,customization_level TEXT,priority_support INTEGER,theme_count INTEGER);
CREATE TABLE products(id TEXT PRIMARY KEY,store_id TEXT,name TEXT,price INTEGER,stock INTEGER,active INTEGER,image_url TEXT,low_stock_threshold INTEGER);
CREATE TABLE product_variants(id TEXT PRIMARY KEY,product_id TEXT,store_id TEXT,combination TEXT,label TEXT,stock INTEGER,price_delta INTEGER,active INTEGER);
CREATE TABLE orders(id TEXT PRIMARY KEY,store_id TEXT,customer_name TEXT,customer_phone TEXT,customer_address TEXT,note TEXT,total INTEGER,
  status TEXT,customer_phone_alt TEXT,governorate TEXT,district TEXT,latitude REAL,longitude REAL,payment_method TEXT,payment_status TEXT,
  loyalty_consent INTEGER,created_at TEXT DEFAULT CURRENT_TIMESTAMP,order_number INTEGER,track_token TEXT NOT NULL DEFAULT '',updated_at TEXT,
  customer_phone_confirmed INTEGER NOT NULL DEFAULT 0);
CREATE TABLE order_items(id TEXT PRIMARY KEY,order_id TEXT,product_id TEXT,product_name TEXT,unit_price INTEGER,quantity INTEGER,variant_id TEXT,variant_label TEXT);
CREATE TABLE marketing_links(id TEXT PRIMARY KEY,store_id TEXT,code TEXT,is_active INTEGER);
CREATE TABLE marketing_events(id TEXT PRIMARY KEY,store_id TEXT,link_id TEXT,event_type TEXT,order_id TEXT,session_key TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,UNIQUE(link_id,event_type,session_key));
CREATE TABLE customer_notifications(id TEXT PRIMARY KEY,user_id TEXT,store_id TEXT,kind TEXT,title TEXT,message TEXT,entity_id TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE automation_events(id TEXT PRIMARY KEY,rule_key TEXT,entity_type TEXT,entity_id TEXT,status TEXT,details_json TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE platform_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT);
`;

function freshDb() {
  const db = new DatabaseSync(":memory:");
  db.exec(BASE_SCHEMA);
  db.exec(readFileSync(new URL("../migrations/0054_marketing_email.sql", import.meta.url), "utf8"));
  db.exec(`
INSERT INTO users VALUES('owner-1','صاحب المتجر','owner@example.com',1);
INSERT INTO stores(id,owner_id,name,slug,description,phone,plan,status,whatsapp_phone,telegram_chat_id,delivery_fee,payment_instructions,theme_id,whatsapp_order_enabled)
  VALUES('store-1','owner-1','متجر هدى','huda-store','','',  'pro','active','','',25,'','classic-white',0);
INSERT INTO stores(id,owner_id,name,slug,description,phone,plan,status,whatsapp_phone,telegram_chat_id,delivery_fee,payment_instructions,theme_id,whatsapp_order_enabled)
  VALUES('store-2','owner-2','متجر تاني','other-store','','','free','active','','',0,'','classic-white',0);
INSERT INTO users VALUES('owner-2','صاحب تاني','other@example.com',1);
INSERT INTO plans VALUES('pro','Growth',99,'',-1,200,'advanced','advanced','full',1,10);
INSERT INTO plans VALUES('free','Free',0,'',10,30,'basic','basic','basic',0,3);
INSERT INTO products VALUES('product-1','store-1','تيشيرت قطن',100,10,1,'',5);
INSERT INTO products VALUES('product-2','store-2','منتج تاني',50,10,1,'',5);
`);
  return db;
}

function fakeEnv(db, extra = {}) {
  class Statement {
    constructor(sql) { this.sql = sql; this.args = []; }
    bind(...args) { this.args = args; return this; }
    first() { return db.prepare(this.sql).get(...this.args) ?? null; }
    all() { return { results: db.prepare(this.sql).all(...this.args) }; }
    async run() { const result = db.prepare(this.sql).run(...this.args); return { meta: { changes: Number(result.changes) } }; }
  }
  const DB = {
    prepare(sql) { return new Statement(sql); },
    async batch(statements) { const out = []; for (const statement of statements) out.push(await statement.run()); return out; },
  };
  return { DB, EMAIL_DRIVER: "brevo", BREVO_API_KEY: "test-key", ...extra };
}

/* Every outbound message is captured here: the test asserts on what the
   provider would have been asked to send, and nothing leaves the machine. */
const sent = [];
globalThis.fetch = async (url, options) => {
  if (String(url).includes("api.brevo.com")) {
    sent.push({ url: String(url), body: JSON.parse(options.body) });
    return { ok: true, status: 201, json: async () => ({ messageId: "test-" + sent.length }) };
  }
  if (String(url).includes("api.telegram.org")) return { ok: true, status: 200, json: async () => ({ ok: true }) };
  return { ok: false, status: 404, json: async () => ({}) };
};

const pending = [];
const waitUntil = promise => { pending.push(Promise.resolve(promise).catch(() => {})); };
async function flush() { while (pending.length) await pending.shift(); }

function jsonRequest(url, payload, headers = {}) {
  return new Request(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(payload) });
}
const base = "https://baynzo.test";
const ip = { "CF-Connecting-IP": "41.10.10.10" };

function sessionCookie(db, userId) {
  const token = "session-token-" + userId;
  const hash = createHash("sha256").update(token).digest("hex");
  db.prepare("INSERT OR REPLACE INTO sessions(id_hash,user_id,expires_at) VALUES(?,?,?)").run(hash, userId, Date.now() + 3600000);
  return "mashro3_session=" + token;
}

const db = freshDb();
const env = fakeEnv(db);

/* 1. the popup is off until the merchant turns it on */
{
  const response = await captureLead({ request: jsonRequest(base + "/api/public/marketing/lead", { slug: "huda-store", email: "sara@example.com" }, ip), env, waitUntil });
  assert.equal(response.status, 404, "a store with the popup off must refuse the capture");
  assert.equal(db.prepare("SELECT COUNT(*) n FROM store_leads").get().n, 0);
}

/* turn it on the way the dashboard does */
{
  const cookie = sessionCookie(db, "owner-1");
  const request = new Request(base + "/api/marketing-email", { method: "POST", headers: { "Content-Type": "application/json", cookie }, body: JSON.stringify({ action: "settings", popup_enabled: 1, discount_percent: 10, abandoned_delay_minutes: 0, popup_headline: "خصم ١٠٪ على أول طلب", popup_text: "سيب إيميلك" }) });
  const response = await marketingPost({ request, env });
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(Number(body.settings.popup_enabled), 1);
}

/* 2. a capture writes one lead and one code, and asking again returns the same code */
let firstCode = "";
{
  const response = await captureLead({ request: jsonRequest(base + "/api/public/marketing/lead", { slug: "huda-store", email: "Sara@Example.com ", items: [{ product_id: "product-1", quantity: 2 }] }, ip), env, waitUntil });
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.match(body.code, /^BAY10-[A-Z0-9]{4}$/);
  assert.equal(body.percent, 10);
  assert.equal(body.already, false);
  firstCode = body.code;
  await flush();
  assert.equal(db.prepare("SELECT COUNT(*) n FROM store_leads").get().n, 1, "one lead");
  assert.equal(db.prepare("SELECT COUNT(*) n FROM store_coupons").get().n, 1, "one coupon");
  assert.equal(db.prepare("SELECT email FROM store_leads").get().email, "sara@example.com", "the address is normalised");
  assert.equal(sent.length, 1, "one welcome email");
  assert.match(sent[0].body.subject, /كود خصمك/);
  assert.match(sent[0].body.htmlContent, /BAY10-/, "the code is in the message");
  assert.match(sent[0].body.htmlContent, /unsubscribe\?t=/, "every message carries an unsubscribe link");
  assert.equal(sent[0].body.to[0].email, "sara@example.com");
}
{
  const response = await captureLead({ request: jsonRequest(base + "/api/public/marketing/lead", { slug: "huda-store", email: "sara@example.com" }, ip), env, waitUntil });
  const body = await response.json();
  assert.equal(body.already, true);
  assert.equal(body.code, firstCode, "the same address gets the same code");
  await flush();
  assert.equal(sent.length, 1, "and no second welcome email");
  assert.equal(db.prepare("SELECT COUNT(*) n FROM store_coupons").get().n, 1);
}

/* 3. the cart snapshot is priced from the database, not from the browser */
let restoreToken = "";
{
  const row = db.prepare("SELECT restore_token,subtotal,items_json FROM abandoned_carts").get();
  assert.ok(row, "the capture saved the cart it was handed");
  assert.equal(row.subtotal, 200, "2 × 100 from the products table");
  restoreToken = row.restore_token;
  const response = await saveCart({ request: jsonRequest(base + "/api/public/marketing/cart", { slug: "huda-store", token: restoreToken, items: [{ product_id: "product-1", quantity: 1, price: 1 }] }), env });
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.subtotal, 100, "a price sent by the browser is ignored");
}
{
  const response = await readCart({ request: new Request(base + "/api/public/marketing/cart?t=" + restoreToken), env });
  const body = await response.json();
  assert.equal(body.store_slug, "huda-store");
  assert.equal(body.items.length, 1);
  assert.equal(body.items[0].product_id, "product-1");
}

/* 4. the code previews honestly, then an order spends it exactly once */
{
  const response = await couponPreview({ request: jsonRequest(base + "/api/public/store/huda-store/coupon", { code: firstCode.toLowerCase(), subtotal: 200 }), env, params: { slug: "huda-store" } });
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.discount, 20);
  assert.equal(db.prepare("SELECT uses FROM store_coupons").get().uses, 0, "a preview does not spend the code");
}

const orderPayload = {
  customer_name: "سارة",
  customer_phone: "01098765432",
  customer_phone_confirm: "01098765432",
  customer_address: "12 شارع الاختبار",
  governorate: "القاهرة",
  district: "مدينة نصر",
  payment_method: "cod",
  customer_email: "sara@example.com",
  items: [{ product_id: "product-1", quantity: 2 }],
};
{
  const response = await placeOrder({ request: jsonRequest(base + "/api/public/store/huda-store/orders", { ...orderPayload, coupon_code: firstCode }), env, params: { slug: "huda-store" }, waitUntil });
  const body = await response.json();
  assert.equal(response.status, 201, JSON.stringify(body));
  assert.equal(body.subtotal, 200);
  assert.equal(body.delivery_fee, 25);
  assert.equal(body.discount, 20);
  assert.equal(body.total, 205, "200 + 25 - 20");
  assert.equal(db.prepare("SELECT uses FROM store_coupons").get().uses, 1, "the code is spent");
  const order = db.prepare("SELECT total,discount_egp,coupon_code,customer_email FROM orders").get();
  assert.equal(order.discount_egp, 20);
  assert.equal(order.coupon_code, firstCode);
  assert.equal(order.customer_email, "sara@example.com");
  assert.equal(db.prepare("SELECT status FROM abandoned_carts").get().status, "recovered", "the order closes the cart the platform would have emailed");
  await flush();
}
{
  const response = await placeOrder({ request: jsonRequest(base + "/api/public/store/huda-store/orders", { ...orderPayload, coupon_code: firstCode }), env, params: { slug: "huda-store" }, waitUntil });
  const body = await response.json();
  assert.equal(response.status, 400, "a spent code is refused");
  assert.match(String(body.error), /كود الخصم/);
  await flush();
}

/* 5. an order with no code is charged exactly what it was before this feature */
{
  const response = await placeOrder({ request: jsonRequest(base + "/api/public/store/huda-store/orders", { ...orderPayload, customer_phone: "01098765433", customer_phone_confirm: "01098765433", coupon_code: "" }), env, params: { slug: "huda-store" }, waitUntil });
  const body = await response.json();
  assert.equal(response.status, 201, JSON.stringify(body));
  assert.equal(body.total, 225, "200 + 25, no discount");
  assert.equal(body.discount, 0);
  await flush();
}

/* 6. a due cart gets one email, and only one */
{
  db.prepare("DELETE FROM abandoned_carts").run();
  const now = Date.now();
  db.prepare("INSERT INTO abandoned_carts(id,store_id,lead_id,email,items_json,subtotal,restore_token,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?, 'open',?,?)")
    .run("cart-1", "store-1", db.prepare("SELECT id FROM store_leads").get().id, "sara@example.com",
      JSON.stringify([{ product_id: "product-1", name: "تيشيرت قطن", variant_label: "", unit_price: 100, quantity: 3 }]), 300, "restore-token-1", now - 40 * 60000, now - 40 * 60000);
  const before = sent.length;
  const cookie = sessionCookie(db, "owner-1");
  const request = new Request(base + "/api/marketing-email", { method: "POST", headers: { "Content-Type": "application/json", cookie }, body: JSON.stringify({ action: "sweep" }) });
  const response = await marketingPost({ request, env });
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.sent, 1, "one reminder");
  assert.equal(sent.length, before + 1);
  const message = sent[sent.length - 1].body;
  assert.match(message.subject, /لسه مستنياك/);
  assert.match(message.htmlContent, /تيشيرت قطن × 3/);
  assert.match(message.htmlContent, /\?restore=restore-token-1/, "the message carries the cart back");
  assert.equal(db.prepare("SELECT status FROM abandoned_carts WHERE id='cart-1'").get().status, "emailed");
  const again = await marketingPost({ request: new Request(base + "/api/marketing-email", { method: "POST", headers: { "Content-Type": "application/json", cookie }, body: JSON.stringify({ action: "sweep" }) }), env });
  assert.equal((await again.json()).sent, 0, "a second sweep sends nothing");
  assert.equal(sent.length, before + 1);
}

/* 7. an unsubscribed address is never emailed, and its waiting cart is closed */
{
  const unsubToken = db.prepare("SELECT unsub_token FROM store_leads").get().unsub_token;
  const response = await unsubscribe({ request: new Request(base + "/api/public/marketing/unsubscribe?t=" + unsubToken), env });
  assert.equal(response.status, 200);
  assert.equal(db.prepare("SELECT status FROM store_leads").get().status, "unsubscribed");
  db.prepare("UPDATE abandoned_carts SET status='open',emailed_at=NULL WHERE id='cart-1'").run();
  const before = sent.length;
  const cookie = sessionCookie(db, "owner-1");
  const sweep = await marketingPost({ request: new Request(base + "/api/marketing-email", { method: "POST", headers: { "Content-Type": "application/json", cookie }, body: JSON.stringify({ action: "sweep" }) }), env });
  assert.equal((await sweep.json()).sent, 0);
  assert.equal(sent.length, before, "no message to an address that left");
  assert.equal(db.prepare("SELECT status FROM abandoned_carts WHERE id='cart-1'").get().status, "closed");
}

/* 8. a store sees its own list only */
{
  const cookie = sessionCookie(db, "owner-2");
  const response = await marketingGet({ request: new Request(base + "/api/marketing-email", { headers: { cookie } }), env });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.leads.length, 0, "another store's address is not visible");
  assert.equal(body.stats.leads, 0);
  assert.equal(body.emails.length, 0);
  const csv = await marketingGet({ request: new Request(base + "/api/marketing-email?export=csv", { headers: { cookie } }), env });
  const text = await csv.text();
  assert.ok(!text.includes("sara@example.com"), "the export is scoped too");
}

/* 9. the merchant's own export carries the list, and a lead can be deleted */
{
  const cookie = sessionCookie(db, "owner-1");
  const response = await marketingGet({ request: new Request(base + "/api/marketing-email", { headers: { cookie } }), env });
  const body = await response.json();
  assert.equal(body.leads.length, 1);
  assert.equal(body.leads[0].email, "sara@example.com");
  assert.ok(body.stats.emails_sent >= 1);
  const csv = await (await marketingGet({ request: new Request(base + "/api/marketing-email?export=csv", { headers: { cookie } }), env })).text();
  assert.match(csv, /sara@example\.com/);
  const removed = await marketingPost({ request: new Request(base + "/api/marketing-email", { method: "POST", headers: { "Content-Type": "application/json", cookie }, body: JSON.stringify({ action: "delete_lead", id: body.leads[0].id }) }), env });
  assert.equal(removed.status, 200);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM store_leads").get().n, 0);
}

console.log("marketing email ok: capture, one-time code, cart snapshot, discount, sweep, unsubscribe, isolation");

/* Product options: المقاس واللون, and one stock count per combination.
 *
 * The contract:
 *   1. a merchant can give a product option types and a stock and price
 *      difference per combination, and re-saving keeps the stock of every
 *      combination whose values did not change;
 *   2. the storefront receives the options and the combinations, and a product
 *      whose combinations are all sold out stays on the shelf marked sold out;
 *   3. an order names a combination, the server prices it from the product plus
 *      that combination's difference, and the combination's stock comes down;
 *   4. a product with options cannot be bought without a combination, and a
 *      combination that has run out cannot be oversold - not even when two
 *      customers take the last unit at once, because the write that would take
 *      the stock below zero fails the transaction that also writes the order;
 *   5. a product without options behaves exactly as it did before.
 */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { saveProductOptions, loadProductOptions } from "../functions/api/_variants.js";
import { onRequestGet as storefront } from "../functions/api/public/store/[slug].js";
import { onRequestPost as placeOrder } from "../functions/api/public/store/[slug]/orders.js";

const SCHEMA = `
CREATE TABLE stores(id TEXT PRIMARY KEY,owner_id TEXT,name TEXT,slug TEXT,description TEXT,phone TEXT,whatsapp_phone TEXT,plan TEXT,status TEXT,subscription_pause_until INTEGER,subscription_paused_at INTEGER,subscription_ends_at INTEGER,delivery_fee INTEGER,payment_instructions TEXT,theme_id TEXT,telegram_chat_id TEXT);
CREATE TABLE plans(code TEXT PRIMARY KEY,name TEXT,monthly_price INTEGER,description TEXT,products_limit INTEGER,monthly_orders_limit INTEGER,inventory_level TEXT,analytics_level TEXT,customization_level TEXT,priority_support INTEGER,theme_count INTEGER);
CREATE TABLE products(id TEXT PRIMARY KEY,store_id TEXT,name TEXT,description TEXT,price INTEGER,stock INTEGER,image_url TEXT,active INTEGER,created_at TEXT DEFAULT CURRENT_TIMESTAMP,low_stock_threshold INTEGER);
CREATE TABLE product_options(id TEXT PRIMARY KEY,product_id TEXT,store_id TEXT,name TEXT,position INTEGER);
CREATE TABLE product_option_values(id TEXT PRIMARY KEY,option_id TEXT,product_id TEXT,store_id TEXT,value TEXT,position INTEGER);
CREATE TABLE product_variants(id TEXT PRIMARY KEY,product_id TEXT,store_id TEXT,combination TEXT,label TEXT,stock INTEGER CHECK(stock>=0),price_delta INTEGER,active INTEGER,created_at TEXT,updated_at TEXT,UNIQUE(product_id,combination));
CREATE TABLE orders(id TEXT PRIMARY KEY,store_id TEXT,customer_name TEXT,customer_phone TEXT,customer_address TEXT,note TEXT,total INTEGER,status TEXT,customer_phone_alt TEXT,governorate TEXT,district TEXT,latitude REAL,longitude REAL,payment_method TEXT,payment_status TEXT,loyalty_consent INTEGER,created_at TEXT DEFAULT CURRENT_TIMESTAMP,order_number INTEGER,track_token TEXT NOT NULL DEFAULT '',updated_at TEXT,customer_phone_confirmed INTEGER NOT NULL DEFAULT 0,customer_email TEXT NOT NULL DEFAULT '',discount_egp INTEGER NOT NULL DEFAULT 0,coupon_code TEXT NOT NULL DEFAULT '');
CREATE TABLE order_items(id TEXT PRIMARY KEY,order_id TEXT,product_id TEXT,product_name TEXT,unit_price INTEGER,quantity INTEGER,variant_id TEXT,variant_label TEXT);
CREATE TABLE marketing_links(id TEXT PRIMARY KEY,store_id TEXT,code TEXT,is_active INTEGER);
CREATE TABLE marketing_events(id TEXT PRIMARY KEY,store_id TEXT,link_id TEXT,event_type TEXT,order_id TEXT,session_key TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,UNIQUE(link_id,event_type,session_key));
CREATE TABLE customer_notifications(id TEXT PRIMARY KEY,user_id TEXT,store_id TEXT,kind TEXT,title TEXT,message TEXT,entity_id TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE automation_events(id TEXT PRIMARY KEY,rule_key TEXT,entity_type TEXT,entity_id TEXT,status TEXT,details_json TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE platform_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT);
INSERT INTO stores VALUES('store-1','owner-1','متجر هدى','huda-store','','','01012345678','starter','active',NULL,NULL,0,25,'',NULL,'');
INSERT INTO plans VALUES('starter','Starter',99,'',500,500,'basic','basic','enhanced',0,5);
INSERT INTO products VALUES('shirt','store-1','تيشيرت قطن','',300,0,'',1,CURRENT_TIMESTAMP,5);
INSERT INTO products VALUES('mug','store-1','كوب','',80,4,'',1,CURRENT_TIMESTAMP,5);
`;

function freshDb() {
  const db = new DatabaseSync(":memory:");
  db.exec(SCHEMA);
  return db;
}

/* The real D1 runs a batch as one transaction: a statement that fails rolls the
   whole batch back. The fake must do the same or the oversell test proves
   nothing. */
function fakeEnv(db, { overstateVariantStock = false } = {}) {
  class Statement {
    constructor(sql) { this.sql = sql; this.args = []; }
    bind(...args) { this.args = args; return this; }
    first() {
      if (overstateVariantStock && /FROM product_variants WHERE id=\?/.test(this.sql)) {
        const row = db.prepare(this.sql).get(...this.args) || null;
        return row ? { ...row, stock: 99 } : null;
      }
      return db.prepare(this.sql).get(...this.args) || null;
    }
    all() { return { results: db.prepare(this.sql).all(...this.args) }; }
    run() { const result = db.prepare(this.sql).run(...this.args); return { meta: { changes: Number(result.changes) } }; }
  }
  const DB = {
    prepare(sql) { return new Statement(sql); },
    async batch(statements) {
      db.exec("BEGIN");
      try {
        const out = [];
        for (const statement of statements) out.push(await statement.run());
        db.exec("COMMIT");
        return out;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
  return { DB };
}

const OPTIONS = [
  { name: "المقاس", values: ["S", "M"] },
  { name: "اللون", values: ["أسود", "أبيض"] },
];
const VARIANTS = [
  { values: ["S", "أسود"], stock: 2, price_delta: 0 },
  { values: ["S", "أبيض"], stock: 0, price_delta: 0 },
  { values: ["M", "أسود"], stock: 1, price_delta: 50 },
  { values: ["M", "أبيض"], stock: 5, price_delta: 0 },
];

/* 1. The merchant saves options and the per-combination stock. */
const db = freshDb();
const env = fakeEnv(db);
await saveProductOptions(env, { storeId: "store-1", productId: "shirt", price: 300, options: OPTIONS, variants: VARIANTS });

const saved = await loadProductOptions(env, ["shirt"]);
const shirt = saved.get("shirt");
assert.equal(shirt.options.length, 2);
assert.deepEqual(shirt.options[0], { ...shirt.options[0], name: "المقاس", values: ["S", "M"] });
assert.deepEqual(shirt.options[1].values, ["أسود", "أبيض"]);
assert.equal(shirt.variants.length, 4, "one variant per combination");
const mBlack = shirt.variants.find(variant => variant.label === "M / أسود");
assert.equal(mBlack.stock, 1);
assert.equal(mBlack.price_delta, 50);
assert.equal(db.prepare("SELECT stock FROM products WHERE id='shirt'").get().stock, 8, "the product's own stock is the sum of its combinations");

/* Re-saving with one combination changed keeps the others' stock. */
await saveProductOptions(env, {
  storeId: "store-1", productId: "shirt", price: 300, options: OPTIONS,
  variants: [{ values: ["S", "أسود"], stock: 7, price_delta: 0 }, { values: ["S", "أبيض"], stock: 0, price_delta: 0 }, { values: ["M", "أسود"], stock: 1, price_delta: 50 }, { values: ["M", "أبيض"], stock: 5, price_delta: 0 }],
});
const resaved = (await loadProductOptions(env, ["shirt"])).get("shirt");
assert.equal(resaved.variants.find(variant => variant.label === "S / أسود").stock, 7);
assert.equal(resaved.variants.find(variant => variant.label === "M / أبيض").stock, 5, "an untouched combination keeps its stock across a save");
assert.equal(db.prepare("SELECT COUNT(*) n FROM product_variants WHERE product_id='shirt'").get().n, 4, "saving again must not duplicate combinations");

/* 2. The storefront receives the options and the combinations. */
{
  const response = await storefront({ env, params: { slug: "huda-store" } });
  assert.equal(response.status, 200);
  const data = await response.json();
  const card = data.products.find(product => product.id === "shirt");
  assert.ok(card, "a product with stock in some combinations stays on the shelf");
  assert.equal(card.options.length, 2);
  assert.equal(card.variants.length, 4);
  assert.equal(card.stock, 13, "availability is the sum of the combinations");
  assert.ok(data.products.some(product => product.id === "mug"), "a product without options is untouched");
  assert.equal(data.products.find(product => product.id === "mug").stock, 4);
}

/* A product whose every combination is sold out stays on the shelf, marked sold
   out: a customer holding its link or its cart line finds the product, not a
   blank page. The card itself is covered by test-storefront-sold-out.mjs. */
{
  const empty = freshDb();
  const emptyEnv = fakeEnv(empty);
  await saveProductOptions(emptyEnv, { storeId: "store-1", productId: "shirt", price: 300, options: [{ name: "المقاس", values: ["S"] }], variants: [{ values: ["S"], stock: 0, price_delta: 0 }] });
  const data = await (await storefront({ env: emptyEnv, params: { slug: "huda-store" } })).json();
  const soldOut = data.products.find(product => product.id === "shirt");
  assert.ok(soldOut, "a fully sold-out combination set is still listed");
  assert.equal(soldOut.sold_out, true);
  assert.equal(soldOut.stock, 0);
}

/* 3. An order names a combination: priced from the server, stock comes down. */
const orderBody = (items) => new Request("https://baynzo.test/api/public/store/huda-store/orders", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ customer_name: "عميل", customer_phone: "01098765432", customer_address: "12 شارع الاختبار", governorate: "القاهرة", district: "مدينة نصر", payment_method: "cod", items }),
});
{
  const mBlackId = (await loadProductOptions(env, ["shirt"])).get("shirt").variants.find(variant => variant.label === "M / أسود").id;
  const response = await placeOrder({ request: orderBody([{ product_id: "shirt", variant_id: mBlackId, quantity: 1 }]), env, params: { slug: "huda-store" } });
  assert.equal(response.status, 201);
  const result = await response.json();
  assert.equal(result.total, 375, "300 + 50 price difference + 25 delivery");
  const line = db.prepare("SELECT unit_price,variant_id,variant_label FROM order_items WHERE order_id=?").get(result.order_id);
  assert.equal(line.unit_price, 350, "the combination's price difference is applied by the server");
  assert.equal(line.variant_label, "M / أسود");
  assert.equal(db.prepare("SELECT stock FROM product_variants WHERE id=?").get(mBlackId).stock, 0, "the combination's stock comes down");
  assert.equal(db.prepare("SELECT stock FROM products WHERE id='shirt'").get().stock, 13, "the product's own stock column is not what a combination sale draws from");
}

/* 4. A product with options cannot be bought without one. */
{
  const response = await placeOrder({ request: orderBody([{ product_id: "shirt", quantity: 1 }]), env, params: { slug: "huda-store" } });
  assert.equal(response.status, 409);
  assert.ok((await response.json()).error.includes("الخيارات"), "the refusal names the missing choice");
}

/* 5. The last unit cannot be sold twice. */
{
  const lastOne = freshDb();
  const lastEnv = fakeEnv(lastOne);
  await saveProductOptions(lastEnv, { storeId: "store-1", productId: "shirt", price: 300, options: [{ name: "المقاس", values: ["M"] }], variants: [{ values: ["M"], stock: 1, price_delta: 0 }] });
  const variantId = (await loadProductOptions(lastEnv, ["shirt"])).get("shirt").variants[0].id;
  const first = await placeOrder({ request: orderBody([{ product_id: "shirt", variant_id: variantId, quantity: 1 }]), env: lastEnv, params: { slug: "huda-store" } });
  assert.equal(first.status, 201);
  const second = await placeOrder({ request: orderBody([{ product_id: "shirt", variant_id: variantId, quantity: 1 }]), env: lastEnv, params: { slug: "huda-store" } });
  assert.equal(second.status, 409, "the second customer is refused, not oversold");
  assert.equal(lastOne.prepare("SELECT stock FROM product_variants WHERE id=?").get(variantId).stock, 0);
  assert.equal(lastOne.prepare("SELECT COUNT(*) n FROM orders").get().n, 1);
}

/* 5b. The race itself: both customers read stock 1, and the write that would go
   below zero fails the transaction that writes the order, so nothing is kept. */
{
  const race = freshDb();
  const setup = fakeEnv(race);
  await saveProductOptions(setup, { storeId: "store-1", productId: "shirt", price: 300, options: [{ name: "المقاس", values: ["M"] }], variants: [{ values: ["M"], stock: 1, price_delta: 0 }] });
  const variantId = (await loadProductOptions(setup, ["shirt"])).get("shirt").variants[0].id;
  // Someone else takes the unit after this request read the stock.
  race.prepare("UPDATE product_variants SET stock=0 WHERE id=?").run(variantId);
  const racing = fakeEnv(race, { overstateVariantStock: true });
  const response = await placeOrder({ request: orderBody([{ product_id: "shirt", variant_id: variantId, quantity: 1 }]), env: racing, params: { slug: "huda-store" } });
  assert.equal(response.status, 409, "a write that would oversell fails the whole transaction");
  assert.equal(race.prepare("SELECT COUNT(*) n FROM orders").get().n, 0, "the order is rolled back with it");
  assert.equal(race.prepare("SELECT COUNT(*) n FROM order_items").get().n, 0);
  assert.equal(race.prepare("SELECT stock FROM product_variants WHERE id=?").get(variantId).stock, 0);
}

/* 6. A product without options still sells the old way. */
{
  const plain = freshDb();
  const plainEnv = fakeEnv(plain);
  const response = await placeOrder({ request: orderBody([{ product_id: "mug", quantity: 2 }]), env: plainEnv, params: { slug: "huda-store" } });
  assert.equal(response.status, 201);
  assert.equal(plain.prepare("SELECT stock FROM products WHERE id='mug'").get().stock, 2);
  assert.equal(plain.prepare("SELECT variant_id FROM order_items").get().variant_id, null);
}

/* 7. Both product endpoints write the options. */
const createApi = await readFile(new URL("../functions/api/products.js", import.meta.url), "utf8");
const updateApi = await readFile(new URL("../functions/api/products/[id].js", import.meta.url), "utf8");
assert.ok(createApi.includes("saveProduct(") && updateApi.includes("saveProduct("), "creating and editing a product both persist its options");

console.log("Product options, per-combination stock and the oversell guard passed.");

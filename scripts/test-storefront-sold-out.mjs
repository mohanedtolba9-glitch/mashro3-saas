/* A sold-out product stays on the storefront shelf.
 *
 * The contract:
 *   1. a product with no stock left is still in the storefront's product list,
 *      flagged sold_out, so a customer who followed its link or left it in a
 *      cart finds the product and reads «نفدت الكمية» instead of nothing;
 *   2. a product with options is sold out only when every live combination is
 *      out, and it is not sold out while one combination still has stock;
 *   3. the stock number the customer sees is still the real availability, so the
 *      card's add-to-cart button is disabled exactly when nothing can be bought;
 *   4. archived products are still left out: the change is about stock only.
 */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { saveProductOptions } from "../functions/api/_variants.js";
import { onRequestGet as storefront } from "../functions/api/public/store/[slug].js";

const SCHEMA = `
CREATE TABLE stores(id TEXT PRIMARY KEY,owner_id TEXT,name TEXT,slug TEXT,description TEXT,phone TEXT,whatsapp_phone TEXT,plan TEXT,status TEXT,subscription_pause_until INTEGER,subscription_paused_at INTEGER,subscription_ends_at INTEGER,delivery_fee INTEGER,payment_instructions TEXT,theme_id TEXT,telegram_chat_id TEXT);
CREATE TABLE plans(code TEXT PRIMARY KEY,name TEXT,monthly_price INTEGER,description TEXT,products_limit INTEGER,monthly_orders_limit INTEGER,inventory_level TEXT,analytics_level TEXT,customization_level TEXT,priority_support INTEGER,theme_count INTEGER);
CREATE TABLE products(id TEXT PRIMARY KEY,store_id TEXT,name TEXT,description TEXT,price INTEGER,stock INTEGER,image_url TEXT,active INTEGER,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE product_options(id TEXT PRIMARY KEY,product_id TEXT,store_id TEXT,name TEXT,position INTEGER);
CREATE TABLE product_option_values(id TEXT PRIMARY KEY,option_id TEXT,product_id TEXT,store_id TEXT,value TEXT,position INTEGER);
CREATE TABLE product_variants(id TEXT PRIMARY KEY,product_id TEXT,store_id TEXT,combination TEXT,label TEXT,stock INTEGER CHECK(stock>=0),price_delta INTEGER,active INTEGER,created_at TEXT,updated_at TEXT,UNIQUE(product_id,combination));
INSERT INTO stores VALUES('store-1','owner-1','متجر هدى','huda-store','','','','free','active',NULL,NULL,0,0,'',NULL,'');
INSERT INTO plans VALUES('free','Free',0,'',20,-1,'basic','basic','limited',0,3);
INSERT INTO products VALUES('plain-out','store-1','تيشيرت نافد','',300,0,'',1,CURRENT_TIMESTAMP);
INSERT INTO products VALUES('plain-live','store-1','كوب','',80,4,'',1,CURRENT_TIMESTAMP);
INSERT INTO products VALUES('archived','store-1','منتج متشال','',50,9,'',0,CURRENT_TIMESTAMP);
INSERT INTO products VALUES('combo-out','store-1','جاكيت بخيارات','',500,0,'',1,CURRENT_TIMESTAMP);
INSERT INTO products VALUES('combo-live','store-1','تيشيرت بخيارات','',300,0,'',1,CURRENT_TIMESTAMP);
`;

function freshDb() {
  const db = new DatabaseSync(":memory:");
  db.exec(SCHEMA);
  return db;
}

/* The real D1 runs a batch as one transaction. The fake does the same so a save
   that fails part-way leaves nothing behind. */
function fakeEnv(db) {
  class Statement {
    constructor(sql) { this.sql = sql; this.args = []; }
    bind(...args) { this.args = args; return this; }
    first() { return db.prepare(this.sql).get(...this.args) || null; }
    all() { return { results: db.prepare(this.sql).all(...this.args) }; }
    run() { const result = db.prepare(this.sql).run(...this.args); return { meta: { changes: Number(result.changes) } }; }
  }
  return {
    DB: {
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
    },
  };
}

const db = freshDb();
const env = fakeEnv(db);

/* Every combination of the jacket is out; the shirt still has one combination left. */
await saveProductOptions(env, {
  storeId: "store-1", productId: "combo-out", price: 500,
  options: [{ name: "المقاس", values: ["M", "L"] }],
  variants: [{ values: ["M"], stock: 0, price_delta: 0 }, { values: ["L"], stock: 0, price_delta: 0 }],
});
await saveProductOptions(env, {
  storeId: "store-1", productId: "combo-live", price: 300,
  options: [{ name: "المقاس", values: ["M", "L"] }],
  variants: [{ values: ["M"], stock: 0, price_delta: 0 }, { values: ["L"], stock: 2, price_delta: 0 }],
});

const response = await storefront({ env, params: { slug: "huda-store" } });
assert.equal(response.status, 200);
const data = await response.json();
const byId = new Map(data.products.map(product => [product.id, product]));

/* 1 and 3: a plain product with no stock is on the shelf, marked sold out. */
const plainOut = byId.get("plain-out");
assert.ok(plainOut, "a sold-out product is still listed");
assert.equal(plainOut.sold_out, true, "the storefront says the product is sold out");
assert.equal(plainOut.stock, 0, "the stock it reports is the real availability");

const plainLive = byId.get("plain-live");
assert.equal(plainLive.sold_out, false);
assert.equal(plainLive.stock, 4);

/* 2: a product with options is sold out only when every combination is out. */
const comboOut = byId.get("combo-out");
assert.ok(comboOut, "a product whose combinations are all out is still listed");
assert.equal(comboOut.sold_out, true);
assert.equal(comboOut.stock, 0);
assert.equal(comboOut.variants.length, 2, "its combinations are still sent, each with its own stock");

const comboLive = byId.get("combo-live");
assert.ok(comboLive, "a product with one combination left is listed");
assert.equal(comboLive.sold_out, false);
assert.equal(comboLive.stock, 2);

/* 4: archived products are still excluded. */
assert.ok(!byId.has("archived"), "an archived product is still left out of the storefront");

/* The card the customer sees: the sold-out label replaces the stock pill and the
   add-to-cart button is disabled, while the details link still opens. */
const app = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
assert.ok(/const soldOut=Number\(x\.stock\)<=0;/.test(app), "the card derives one sold-out flag from the stock");
assert.ok(/soldOut\?"نفدت الكمية":"متاح · "\+Number\(x\.stock\)/.test(app), "the stock pill reads «نفدت الكمية» when the product is sold out");
assert.ok(/data-add="\$\{esc\(x\.id\)\}" \$\{soldOut\?"disabled":""\}/.test(app), "add-to-cart is disabled on a sold-out card");
assert.ok(/data-details="\$\{esc\(x\.id\)\}">تفاصيل المنتج/.test(app), "the details button stays available on a sold-out card");
assert.ok(!/" منتج متاح"/.test(app), "the product count no longer claims every listed product is available");

console.log("A sold-out product stays on the storefront, marked sold out, and archived products stay out.");

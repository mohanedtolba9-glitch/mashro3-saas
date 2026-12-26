/* Saving a product's combination stock is one transaction, and a failure says so.
 *
 * The merchant saw «حدث خطأ غير متوقع. حاول مرة أخرى.» on a save of the
 * per-combination stock, and the identical retry then worked. The save used to
 * run as three separate writes with a read in the middle:
 *
 *   - options batch, then a SELECT of the existing combinations, then a
 *     variants batch (INSERT for a combination the read did not know about),
 *     then the product's stock. Two saves in flight at once - a second tab, or
 *     a retry after the browser stopped waiting on a slow request - both read
 *     "no row" for a combination and both inserted it, so the second hit
 *     UNIQUE(product_id, combination). The worker threw, the response was not
 *     JSON, and the client showed its generic message;
 *   - a failure in any of the three writes left the product half-saved.
 *
 * The contract now:
 *   1. ten saves in a row all succeed, each as exactly one batch;
 *   2. a combination row that already exists is upserted, never a duplicate key;
 *   3. a failure part-way through leaves nothing changed - the product row, the
 *      options and the combinations are all as they were;
 *   4. a transient database error is retried once and the save lands;
 *   5. a real failure answers with a message that says what to do, not
 *      "unexpected error".
 */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { onRequestPut } from "../functions/api/products/[id].js";

const SCHEMA = `
CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT,is_active INTEGER DEFAULT 1);
CREATE TABLE sessions(id_hash TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER);
CREATE TABLE account_bans(user_id TEXT PRIMARY KEY,reason TEXT,expires_at INTEGER);
CREATE TABLE session_devices(session_hash TEXT PRIMARY KEY,device_hash TEXT);
CREATE TABLE device_bans(device_hash TEXT PRIMARY KEY,reason TEXT,expires_at INTEGER);
CREATE TABLE customer_devices(device_hash TEXT PRIMARY KEY,user_id TEXT,device_label TEXT,last_seen_at TEXT);
CREATE TABLE stores(id TEXT PRIMARY KEY,owner_id TEXT,name TEXT,slug TEXT,status TEXT,plan TEXT,subscription_ends_at INTEGER,subscription_paused_at INTEGER,subscription_pause_until INTEGER,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE products(id TEXT PRIMARY KEY,store_id TEXT,name TEXT,description TEXT DEFAULT '',price INTEGER DEFAULT 0,stock INTEGER DEFAULT 0,image_url TEXT DEFAULT '',active INTEGER DEFAULT 1,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE product_options(id TEXT PRIMARY KEY,product_id TEXT,store_id TEXT,name TEXT,position INTEGER);
CREATE TABLE product_option_values(id TEXT PRIMARY KEY,option_id TEXT,product_id TEXT,store_id TEXT,value TEXT,position INTEGER);
CREATE TABLE product_variants(id TEXT PRIMARY KEY,product_id TEXT,store_id TEXT,combination TEXT,label TEXT,stock INTEGER CHECK(stock>=0),price_delta INTEGER,active INTEGER,updated_at TEXT,UNIQUE(product_id,combination));
INSERT INTO users(id,name,email,is_active) VALUES('owner-1','Merchant','merchant@example.test',1);
INSERT INTO stores(id,owner_id,name,slug,status,plan,subscription_ends_at) VALUES('store-1','owner-1','Store','store-1','active','pro',9999999999999);
INSERT INTO products(id,store_id,name,description,price,stock,active) VALUES('shirt','store-1','تيشيرت قطن','',300,0,1);
`;

/* A database that behaves like D1's: a batch is one transaction, and a failure
   rolls all of it back. `arm` makes one statement fail, once. */
function makeEnv(db, { match = null, message = "", times = 0 } = {}) {
  let batches = 0;
  let armed = times;
  const shouldFail = (sql) => armed > 0 && match && match.test(sql);
  class Statement {
    constructor(sql) { this.sql = sql; this.args = []; }
    bind(...args) { this.args = args; return this; }
    first() { return db.prepare(this.sql).get(...this.args) || null; }
    all() { return { results: db.prepare(this.sql).all(...this.args) }; }
    run() {
      if (shouldFail(this.sql)) { armed -= 1; throw new Error(message); }
      const result = db.prepare(this.sql).run(...this.args);
      return { meta: { changes: Number(result.changes) } };
    }
  }
  const DB = {
    prepare(sql) { return new Statement(sql); },
    async batch(statements) {
      batches += 1;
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
  return { env: { DB }, batches: () => batches };
}

const token = "owner-session-token";
const hash = async (value) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)))].map(x => x.toString(16).padStart(2, "0")).join("");

async function fresh() {
  const db = new DatabaseSync(":memory:");
  db.exec(SCHEMA);
  db.prepare("INSERT INTO sessions(id_hash,user_id,expires_at) VALUES(?,?,?)").run(await hash(token), "owner-1", Date.now() + 3600000);
  return db;
}

const save = (env, body) => onRequestPut({
  request: new Request("https://baynzo.test/api/products/shirt", {
    method: "PUT",
    headers: { Cookie: "mashro3_session=" + token, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }),
  env,
  params: { id: "shirt" },
});

const stockOf = (db, combination) => db.prepare("SELECT stock,id FROM product_variants WHERE product_id='shirt' AND combination=?").get(combination);
const edit = (stockByCombination) => ({
  name: "تيشيرت قطن", description: "", price: 300, stock: Object.values(stockByCombination).reduce((a, b) => a + b, 0), image_url: "",
  options: [{ name: "المقاس", values: ["M", "L"] }],
  variants: Object.entries(stockByCombination).map(([combination, stock]) => ({ values: [combination], stock, price_delta: 0 })),
});

/* 1. Ten saves in a row, each one batch, each one landing. */
{
  const db = await fresh();
  const { env, batches } = makeEnv(db);
  for (let attempt = 1; attempt <= 10; attempt += 1) {
    const response = await save(env, edit({ M: attempt, L: 10 - attempt }));
    assert.equal(response.status, 200, `save ${attempt} must succeed`);
    assert.equal(batches(), attempt, `save ${attempt} must be one batch, not several writes`);
    assert.equal(stockOf(db, "M").stock, attempt);
    assert.equal(stockOf(db, "L").stock, 10 - attempt);
  }
  assert.equal(db.prepare("SELECT COUNT(*) n FROM product_variants WHERE product_id='shirt'").get().n, 2, "ten saves must not pile up combinations");
  assert.equal(db.prepare("SELECT COUNT(*) n FROM product_options WHERE product_id='shirt'").get().n, 1, "ten saves must not pile up option types");
}

/* 2. A combination row another save already wrote is updated in place. This is
   the row the old read-then-insert could miss and then collide with. */
{
  const db = await fresh();
  const { env } = makeEnv(db);
  await save(env, edit({ M: 3, L: 4 }));
  const firstId = stockOf(db, "M").id;
  db.prepare("UPDATE product_variants SET stock=99 WHERE product_id='shirt' AND combination='M'").run();
  const response = await save(env, edit({ M: 7, L: 4 }));
  assert.equal(response.status, 200, "a save over an existing combination must not collide");
  assert.equal(stockOf(db, "M").stock, 7);
  assert.equal(stockOf(db, "M").id, firstId, "the combination keeps its row, so old orders still point at it");
}

/* 3. A failure part-way through changes nothing. */
{
  const db = await fresh();
  await save(makeEnv(db).env, edit({ M: 2, L: 5 }));
  const before = {
    product: db.prepare("SELECT name,price,stock FROM products WHERE id='shirt'").get(),
    variants: db.prepare("SELECT combination,stock FROM product_variants WHERE product_id='shirt' ORDER BY combination").all(),
    options: db.prepare("SELECT name FROM product_options WHERE product_id='shirt'").all(),
  };
  const failing = makeEnv(db, { match: /UPDATE products SET stock=\? WHERE id=\? AND store_id=\?/, message: "CHECK constraint failed: stock", times: 1 });
  const response = await save(failing.env, { ...edit({ M: 40, L: 41 }), name: "اسم جديد", price: 999 });
  assert.equal(response.status, 500);
  assert.deepEqual(db.prepare("SELECT name,price,stock FROM products WHERE id='shirt'").get(), before.product, "the product row is untouched");
  assert.deepEqual(db.prepare("SELECT combination,stock FROM product_variants WHERE product_id='shirt' ORDER BY combination").all(), before.variants, "the combinations are untouched");
  assert.deepEqual(db.prepare("SELECT name FROM product_options WHERE product_id='shirt'").all(), before.options, "the option types are untouched");
}

/* 4. A transient database error is retried once, and the save lands whole. */
{
  const db = await fresh();
  const flaky = makeEnv(db, { match: /UPDATE products SET stock=\? WHERE id=\? AND store_id=\?/, message: "D1_ERROR: database is locked: SQLITE_BUSY", times: 1 });
  const response = await save(flaky.env, edit({ M: 6, L: 1 }));
  assert.equal(response.status, 200, "a locked database must not surface as a failed save");
  assert.equal(flaky.batches(), 2, "the retry is exactly one more attempt");
  assert.equal(stockOf(db, "M").stock, 6);
  assert.equal(db.prepare("SELECT stock FROM products WHERE id='shirt'").get().stock, 7);
}

/* 5. A real failure answers with a message that says what to do. */
{
  const db = await fresh();
  const failing = makeEnv(db, { match: /UPDATE products SET stock=\? WHERE id=\? AND store_id=\?/, message: "CHECK constraint failed: stock", times: 1 });
  const response = await save(failing.env, edit({ M: 1, L: 1 }));
  const payload = await response.json();
  assert.equal(response.status, 500);
  assert.equal(payload.code, "product_save_failed", "the failure carries a stable code");
  assert.ok(payload.error.includes("مفيش حاجة اتغيرت"), "the message says nothing changed");
  assert.ok(payload.error.includes("جرّب"), "the message says what to do next");
  assert.ok(!/غير متوقع/.test(payload.error), "the message is not the generic one");
}

console.log("Combination stock saves in one transaction, ten in a row, and fails with a message that says what to do.");

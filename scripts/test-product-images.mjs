/* Several images on a product, without breaking the one-image products already
 * in every store.
 *
 * The promise this test protects is the one that matters most: a product whose
 * picture lives in products.image_url and has no rows in product_images keeps
 * that picture, keeps rendering it, and an edit that does not mention images
 * (a stock fix, a price change from another screen) never empties a gallery.
 */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { normalizeImages, saveProductImages, imagesByProduct, coverFor, ImageUrlError } from "../functions/api/_product-images.js";
import { onRequestPut } from "../functions/api/products/[id].js";

const db = new DatabaseSync(":memory:");
db.exec(`
CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT,is_active INTEGER DEFAULT 1);
CREATE TABLE sessions(id_hash TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER);
CREATE TABLE account_bans(user_id TEXT PRIMARY KEY,reason TEXT,expires_at INTEGER);
CREATE TABLE session_devices(session_hash TEXT PRIMARY KEY,device_hash TEXT);
CREATE TABLE device_bans(device_hash TEXT PRIMARY KEY,reason TEXT,expires_at INTEGER);
CREATE TABLE customer_devices(device_hash TEXT PRIMARY KEY,user_id TEXT,device_label TEXT,last_seen_at TEXT);
CREATE TABLE stores(id TEXT PRIMARY KEY,owner_id TEXT,name TEXT,slug TEXT,plan TEXT,status TEXT,subscription_ends_at INTEGER,subscription_paused_at INTEGER,subscription_pause_until INTEGER,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE products(id TEXT PRIMARY KEY,store_id TEXT,name TEXT,description TEXT DEFAULT '',price INTEGER DEFAULT 0,stock INTEGER DEFAULT 0,image_url TEXT DEFAULT '',active INTEGER DEFAULT 1,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE product_images(id TEXT PRIMARY KEY,product_id TEXT NOT NULL,store_id TEXT NOT NULL,url TEXT NOT NULL,position INTEGER NOT NULL DEFAULT 0,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
INSERT INTO users(id,name,email,is_active) VALUES('owner-1','Merchant','merchant@example.test',1);
INSERT INTO stores(id,owner_id,name,slug,plan,status,subscription_ends_at) VALUES('store-1','owner-1','Store','store-1','pro','active',9999999999999);
INSERT INTO products(id,store_id,name,price,stock,image_url) VALUES('single','store-1','صورة واحدة',100,5,'https://cdn.example.test/one.jpg');
INSERT INTO products(id,store_id,name,price,stock,image_url) VALUES('multi','store-1','ثلاث صور',200,5,'https://cdn.example.test/a.jpg');
INSERT INTO products(id,store_id,name,price,stock,image_url) VALUES('none','store-1','بدون صورة',50,5,'');
`);
class Statement {
  constructor(sql) { this.sql = sql; this.args = []; }
  bind(...args) { this.args = args; return this; }
  first() { return db.prepare(this.sql).get(...this.args) || null; }
  all() { return { results: db.prepare(this.sql).all(...this.args) }; }
  async run() { const result = db.prepare(this.sql).run(...this.args); return { meta: { changes: Number(result.changes) } }; }
}
const env = { DB: { prepare: (sql) => new Statement(sql), async batch(items) { const out = []; for (const item of items) out.push(await item.run()); return out; } } };
const token = "owner-session-token";
const hash = async (value) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)))].map((x) => x.toString(16).padStart(2, "0")).join("");
db.prepare("INSERT INTO sessions(id_hash,user_id,expires_at) VALUES(?,?,?)").run(await hash(token), "owner-1", Date.now() + 3600000);
const put = (id, body) => onRequestPut({ request: new Request("https://baynzo.test/api/products/" + id, { method: "PUT", headers: { Cookie: "mashro3_session=" + token, "Content-Type": "application/json" }, body: JSON.stringify(body) }), env, params: { id } });
const images = (id) => db.prepare("SELECT url,position FROM product_images WHERE product_id=? ORDER BY position").all(id);
const product = (id) => db.prepare("SELECT * FROM products WHERE id=?").get(id);

/* The list is validated and trimmed on the server. */
assert.deepEqual(normalizeImages(["https://a.test/1.jpg", "https://a.test/1.jpg", " ", "https://a.test/2.jpg"]), ["https://a.test/1.jpg", "https://a.test/2.jpg"], "duplicates and blanks are dropped");
assert.equal(normalizeImages(Array.from({ length: 12 }, (_, i) => "https://a.test/" + i + ".jpg")).length, 8, "a product keeps at most eight images");
assert.equal(normalizeImages(undefined), null, "a request that does not mention images returns null");
for (const bad of ["http://a.test/1.jpg", "javascript:alert(1)", "ftp://a.test/x.jpg"]) {
  assert.throws(() => normalizeImages([bad]), ImageUrlError, bad + " must be refused");
}

/* An existing single-image product has no rows and keeps its picture. */
assert.equal(images("single").length, 0, "a product that never had extra images has no rows");
assert.equal(coverFor(product("single"), await imagesByProduct(env, "store-1")), "https://cdn.example.test/one.jpg", "the cover of a single-image product is its image_url");

/* An edit that does not mention images leaves the picture alone. */
const stockFix = await put("single", { name: "صورة واحدة", description: "", price: 100, stock: 9, image_url: "https://cdn.example.test/one.jpg" });
assert.equal(stockFix.status, 200);
assert.equal(product("single").image_url, "https://cdn.example.test/one.jpg", "a stock fix must not drop the picture");
assert.equal(product("single").stock, 9);
assert.equal(images("single").length, 0, "a stock fix must not invent image rows");

/* Three images, in the order they were given, and the first one is the cover. */
const created = await put("multi", { name: "ثلاث صور", description: "", price: 200, stock: 5, images: ["https://cdn.example.test/b.jpg", "https://cdn.example.test/c.jpg", "https://cdn.example.test/a.jpg"] });
assert.equal(created.status, 200);
assert.deepEqual(images("multi").map((row) => row.url), ["https://cdn.example.test/b.jpg", "https://cdn.example.test/c.jpg", "https://cdn.example.test/a.jpg"], "the order the merchant chose is the order stored");
assert.deepEqual(images("multi").map((row) => row.position), [0, 1, 2]);
assert.equal(product("multi").image_url, "https://cdn.example.test/b.jpg", "the first image becomes the cover in image_url");

/* Reordering is a save with the list in the new order. */
const reordered = await put("multi", { name: "ثلاث صور", description: "", price: 200, stock: 5, images: ["https://cdn.example.test/c.jpg", "https://cdn.example.test/b.jpg", "https://cdn.example.test/a.jpg"] });
assert.equal(reordered.status, 200);
assert.deepEqual(images("multi").map((row) => row.url), ["https://cdn.example.test/c.jpg", "https://cdn.example.test/b.jpg", "https://cdn.example.test/a.jpg"], "reordering rewrites the positions");
assert.equal(product("multi").image_url, "https://cdn.example.test/c.jpg", "the new first image becomes the cover");

/* Removing every image leaves the product without a picture, not with a stale one. */
const emptied = await put("multi", { name: "ثلاث صور", description: "", price: 200, stock: 5, images: [] });
assert.equal(emptied.status, 200);
assert.equal(images("multi").length, 0, "an explicit empty list removes the extra images");
assert.equal(product("multi").image_url, "", "and the cover goes with them");

/* A bad link is refused before anything is written. */
const beforeBad = images("single").length;
const bad = await put("single", { name: "صورة واحدة", description: "", price: 100, stock: 9, images: ["http://a.test/insecure.jpg"] });
assert.equal(bad.status, 400, "an insecure image link is refused");
assert.equal(images("single").length, beforeBad, "a refused save writes nothing");
assert.equal(product("single").image_url, "https://cdn.example.test/one.jpg", "a refused save keeps the old picture");

/* The grouped read is one query and keeps each product's own order. */
await saveProductImages(env, { storeId: "store-1", productId: "multi", images: ["https://cdn.example.test/1.jpg", "https://cdn.example.test/2.jpg", "https://cdn.example.test/3.jpg"] });
const grouped = await imagesByProduct(env, "store-1");
assert.deepEqual(grouped.get("multi"), ["https://cdn.example.test/1.jpg", "https://cdn.example.test/2.jpg", "https://cdn.example.test/3.jpg"], "the gallery keeps its order in the grouped read");
assert.equal(grouped.get("single"), undefined, "a product with no rows is simply absent");
assert.equal(coverFor(product("none"), grouped), "", "a product with no picture still has an empty cover, not a broken one");

console.log("product images: ordered, first is the cover, single-image products untouched");

/* Share feature: the product photo the share card draws.
 *
 * The card is drawn on a canvas in the dashboard. Drawing a photo that lives on
 * the merchant's own image host taints the canvas, and a tainted canvas cannot
 * be exported as a PNG. This route serves the photo of one product of one store
 * from our own origin so the download works, and it must not become a general
 * proxy for any URL a caller supplies.
 */

import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { onRequestGet } from "../functions/api/public/store/[slug]/card-image.js";

const db = new DatabaseSync(":memory:");
db.exec(`
CREATE TABLE stores(id TEXT PRIMARY KEY,name TEXT,slug TEXT,status TEXT,subscription_pause_until INTEGER,subscription_paused_at INTEGER,subscription_ends_at INTEGER);
CREATE TABLE products(id TEXT PRIMARY KEY,store_id TEXT,image_url TEXT,active INTEGER);
INSERT INTO stores VALUES('store-1','متجر هنودي','hanoudi-store','active',NULL,NULL,NULL);
INSERT INTO stores VALUES('store-2','متجر تاني','other-store','active',NULL,NULL,NULL);
INSERT INTO products VALUES('product-1','store-1','https://cdn.example.com/tshirt.jpg',1);
INSERT INTO products VALUES('product-2','store-1','http://cdn.example.com/plain.jpg',1);
INSERT INTO products VALUES('product-3','store-1','',1);
INSERT INTO products VALUES('product-4','store-2','https://cdn.example.com/other.jpg',1);
INSERT INTO products VALUES('product-5','store-1','https://cdn.example.com/pdf.jpg',0);
`);

class Statement {
  constructor(sql) { this.sql = sql; this.args = []; }
  bind(...args) { this.args = args; return this; }
  first() { return db.prepare(this.sql).get(...this.args) || null; }
  all() { return { results: db.prepare(this.sql).all(...this.args) }; }
  async run() { const result = db.prepare(this.sql).run(...this.args); return { meta: { changes: Number(result.changes) } }; }
}
const env = { DB: { prepare: (sql) => new Statement(sql) } };
const ORIGIN = "https://mashro3-saas.pages.dev";

const calls = [];
let upstreamReply = () => new Response(new Uint8Array([1, 2, 3, 4]), { headers: { "Content-Type": "image/jpeg" } });
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  calls.push({ url: String(input), init });
  return upstreamReply();
};

async function callCardImage(query, slug = "hanoudi-store") {
  const request = new Request(`${ORIGIN}/api/public/store/${slug}/card-image${query}`);
  return onRequestGet({ request, env, params: { slug } });
}

/* --- the product's own photo is served from our origin ------------------- */
const response = await callCardImage("?product=product-1");
assert.equal(response.status, 200);
assert.equal(response.headers.get("Content-Type"), "image/jpeg");
assert.equal(response.headers.get("Access-Control-Allow-Origin"), "*", "the canvas needs CORS to stay clean");
assert.equal(response.headers.get("Cross-Origin-Resource-Policy"), "cross-origin");
assert.match(response.headers.get("Cache-Control") || "", /max-age=86400/);
assert.equal(new Uint8Array(await response.arrayBuffer()).length, 4, "the image bytes are passed through");
assert.equal(calls.length, 1);
assert.equal(calls[0].url, "https://cdn.example.com/tshirt.jpg", "only the stored image URL is fetched");

/* --- it is not an open proxy -------------------------------------------- */
calls.length = 0;
const sneaky = await callCardImage("?product=product-1&url=https://evil.example.com/x.jpg");
assert.equal(sneaky.status, 200);
assert.equal(calls.length, 1);
assert.equal(calls[0].url, "https://cdn.example.com/tshirt.jpg", "a url parameter is ignored");

/* --- another store's product is refused --------------------------------- */
calls.length = 0;
const foreign = await callCardImage("?product=product-4");
assert.equal(foreign.status, 404, "a product from another store is not served");
assert.equal(calls.length, 0, "nothing is fetched for a foreign product");

/* --- unusable image values ---------------------------------------------- */
assert.equal((await callCardImage("?product=product-2")).status, 404, "an http image is refused");
assert.equal((await callCardImage("?product=product-3")).status, 404, "a product without an image is refused");
assert.equal((await callCardImage("?product=product-5")).status, 404, "an inactive product is refused");
assert.equal((await callCardImage("")).status, 404, "a request without a product is refused");
assert.equal((await callCardImage("?product=product-1", "no-such-store")).status, 404, "an unknown store is refused");

/* --- upstream failures --------------------------------------------------- */
upstreamReply = () => new Response("not an image", { headers: { "Content-Type": "text/html" } });
assert.equal((await callCardImage("?product=product-1")).status, 415, "a non-image response is refused");

upstreamReply = () => new Response(new Uint8Array(7 * 1024 * 1024), { headers: { "Content-Type": "image/png" } });
assert.equal((await callCardImage("?product=product-1")).status, 413, "an oversized image is refused");

upstreamReply = () => { throw new Error("network down"); };
assert.equal((await callCardImage("?product=product-1")).status, 404, "a network failure degrades to not-found");

upstreamReply = () => new Response("missing", { status: 404, headers: { "Content-Type": "image/jpeg" } });
assert.equal((await callCardImage("?product=product-1")).status, 404, "an upstream error is not passed through as an image");

globalThis.fetch = realFetch;

console.log("Share-card product image proxy (same-origin, CORS, scoped to the store, size and type limits) verified.");

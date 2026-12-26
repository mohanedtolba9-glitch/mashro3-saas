/* Share feature: the raw HTML of /s/<slug> and /s/<slug>/p/<product-id>.
 *
 * WhatsApp and Facebook read the HTML the server returns and never run the
 * storefront's JavaScript, so the preview tags have to be in that HTML. This
 * test fetches those routes with no browser, exactly like a crawler, and reads
 * the tags out of the response body.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { onRequest, parseStorefrontPath } from "../functions/s/[[path]].js";

const SHELL = readFileSync(new URL("../src/index.html", import.meta.url), "utf8");

const db = new DatabaseSync(":memory:");
db.exec(`
CREATE TABLE stores(id TEXT PRIMARY KEY,owner_id TEXT,name TEXT,slug TEXT,description TEXT,phone TEXT,whatsapp_phone TEXT,
  plan TEXT,status TEXT,theme_id TEXT,delivery_fee INTEGER,payment_instructions TEXT,
  subscription_pause_until INTEGER,subscription_paused_at INTEGER,subscription_ends_at INTEGER);
CREATE TABLE products(id TEXT PRIMARY KEY,store_id TEXT,name TEXT,description TEXT,price INTEGER,stock INTEGER,image_url TEXT,active INTEGER,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
INSERT INTO stores(id,owner_id,name,slug,description,phone,whatsapp_phone,plan,status,theme_id,delivery_fee,payment_instructions,subscription_pause_until,subscription_paused_at,subscription_ends_at)
  VALUES('store-1','owner-1','متجر هنودي','hanoudi-store','ملابس وأحذية رياضية بأسعار مناسبة','01000000000','201000000000','starter','active','urban-dark',25,'',NULL,NULL,NULL);
INSERT INTO stores(id,owner_id,name,slug,description,phone,whatsapp_phone,plan,status,theme_id,delivery_fee,payment_instructions,subscription_pause_until,subscription_paused_at,subscription_ends_at)
  VALUES('store-2','owner-2','Plain Store','plain-store','','', '', 'free','active','classic-white',0,'',NULL,NULL,NULL);
INSERT INTO stores(id,owner_id,name,slug,description,phone,whatsapp_phone,plan,status,theme_id,delivery_fee,payment_instructions,subscription_pause_until,subscription_paused_at,subscription_ends_at)
  VALUES('store-3','owner-3','Risky "Store" <script>','risky-store','وصف فيه "علامات" و <script>alert(1)</script>','','', 'free','active','classic-white',0,'',NULL,NULL,NULL);
INSERT INTO products(id,store_id,name,description,price,stock,image_url,active) VALUES
  ('product-1','store-1','تيشيرت BAYNZO','تيشيرت قطن 100%',175,7,'https://cdn.example.com/tshirt.jpg',1),
  ('product-2','store-1','كوتشي رياضي','',450,0,'https://cdn.example.com/shoes.jpg',1),
  ('product-3','store-1','منتج بدون صورة','وصف',90,3,'',1),
  ('product-4','store-2','Plain product','',100,4,'http://insecure.example.com/p.jpg',1);
`);

class Statement {
  constructor(sql) { this.sql = sql; this.args = []; }
  bind(...args) { this.args = args; return this; }
  first() { return db.prepare(this.sql).get(...this.args) || null; }
  all() { return { results: db.prepare(this.sql).all(...this.args) }; }
  async run() { const result = db.prepare(this.sql).run(...this.args); return { meta: { changes: Number(result.changes) } }; }
}

const env = {
  DB: { prepare: (sql) => new Statement(sql), async batch(statements) { const out = []; for (const statement of statements) out.push(await statement.run()); return out; } },
  ASSETS: { fetch: async () => new Response(SHELL, { headers: { "Content-Type": "text/html" } }) },
};

const ORIGIN = "https://mashro3-saas.pages.dev";

async function fetchRoute(path) {
  const url = `${ORIGIN}${path}`;
  const segments = new URL(url).pathname.split("/").slice(2);
  const response = await onRequest({ request: new Request(url), env, params: { path: segments } });
  return { response, html: await response.text() };
}

/* Read one tag's content attribute out of the raw HTML. */
function metaContent(html, attr, name) {
  const pattern = new RegExp(`<meta[^>]*\\b${attr}="${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]*>`, "i");
  const tag = html.match(pattern);
  if (!tag) return null;
  const content = tag[0].match(/content="([^"]*)"/i);
  return content ? content[1] : null;
}

function countMeta(html, attr, name) {
  const pattern = new RegExp(`<meta[^>]*\\b${attr}="${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]*>`, "gi");
  return (html.match(pattern) || []).length;
}

function decode(value) {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/* --- path parsing ------------------------------------------------------- */
assert.deepEqual(parseStorefrontPath(["hanoudi-store"]), { slug: "hanoudi-store" });
assert.deepEqual(parseStorefrontPath(["hanoudi-store", "p", "product-1"]), { slug: "hanoudi-store", productId: "product-1" });
assert.equal(parseStorefrontPath(["hanoudi-store", "nope", "x"]).invalid, true);
assert.deepEqual(parseStorefrontPath([]), { slug: "" });

/* --- storefront --------------------------------------------------------- */
const store = await fetchRoute("/s/hanoudi-store");
assert.equal(store.response.status, 200, "storefront route must answer 200");
assert.match(store.response.headers.get("Content-Type") || "", /text\/html/);

assert.equal(decode(metaContent(store.html, "property", "og:title")), "متجر هنودي", "og:title is the store name");
assert.equal(decode(metaContent(store.html, "property", "og:type")), "website");
assert.equal(decode(metaContent(store.html, "property", "og:site_name")), "BAYNZO");
assert.equal(decode(metaContent(store.html, "property", "og:url")), `${ORIGIN}/s/hanoudi-store`, "og:url is the absolute store URL");
assert.equal(decode(metaContent(store.html, "property", "og:image")), "https://cdn.example.com/tshirt.jpg", "og:image is the first product photo");
assert.match(metaContent(store.html, "property", "og:image") || "", /^https:\/\//, "og:image must be an absolute https URL");
assert.ok((decode(metaContent(store.html, "property", "og:description") || "")).includes("ملابس"), "og:description carries the store description");
assert.equal(metaContent(store.html, "name", "twitter:card"), "summary_large_image");
assert.equal(decode(metaContent(store.html, "name", "twitter:image")), "https://cdn.example.com/tshirt.jpg", "twitter:image is absolute");
assert.ok((decode(metaContent(store.html, "name", "twitter:title") || "")).includes("متجر هنودي"));
assert.ok(store.html.includes(`<link rel="canonical" href="${ORIGIN}/s/hanoudi-store">`), "canonical link points at the store");
assert.ok(/<title>[^<]*متجر هنودي[^<]*<\/title>/.test(store.html), "document title names the store");

assert.equal(countMeta(store.html, "property", "og:title"), 1, "the platform-wide og:title must be replaced, not duplicated");
assert.equal(countMeta(store.html, "property", "og:image"), 1, "exactly one og:image");
assert.ok(!store.html.includes("BAYNZO — متجرك الإلكتروني بطريقتك"), "the generic landing-page og:title must be gone");
assert.ok(store.html.includes("/app.js"), "the storefront app still boots from the same HTML");

/* --- product page ------------------------------------------------------- */
const product = await fetchRoute("/s/hanoudi-store/p/product-1");
assert.equal(product.response.status, 200);
assert.equal(decode(metaContent(product.html, "property", "og:type")), "product");
assert.equal(decode(metaContent(product.html, "property", "og:title")), "تيشيرت BAYNZO · متجر هنودي", "product preview names the product and the store");
assert.equal(decode(metaContent(product.html, "property", "og:image")), "https://cdn.example.com/tshirt.jpg", "product preview uses the product photo");
assert.equal(decode(metaContent(product.html, "property", "og:url")), `${ORIGIN}/s/hanoudi-store/p/product-1`, "og:url is the product URL");
assert.equal(decode(metaContent(product.html, "property", "product:price:amount")), "175");
assert.equal(decode(metaContent(product.html, "property", "product:price:currency")), "EGP");
assert.equal(decode(metaContent(product.html, "property", "product:availability")), "instock");
assert.equal(metaContent(product.html, "name", "twitter:card"), "summary_large_image");
assert.ok((decode(metaContent(product.html, "property", "og:description") || "")).includes("تيشيرت قطن"));

const soldOut = await fetchRoute("/s/hanoudi-store/p/product-2");
assert.equal(soldOut.response.status, 200, "a shared product link keeps working after it sells out");
assert.equal(decode(metaContent(soldOut.html, "property", "product:availability")), "outofstock");
assert.equal(decode(metaContent(soldOut.html, "property", "og:image")), "https://cdn.example.com/shoes.jpg");

/* --- fallbacks ---------------------------------------------------------- */
const noPhoto = await fetchRoute("/s/hanoudi-store/p/product-3");
assert.equal(decode(metaContent(noPhoto.html, "property", "og:image")), `${ORIGIN}/baynzo-mark.png`, "a product without a photo falls back to the store image");

const plain = await fetchRoute("/s/plain-store");
assert.equal(decode(metaContent(plain.html, "property", "og:image")), `${ORIGIN}/baynzo-mark.png`, "a store without photos falls back to the brand image");
assert.match(metaContent(plain.html, "property", "og:image") || "", /^https:\/\//);
const plainDescription = decode(metaContent(plain.html, "property", "og:description") || "");
assert.ok(plainDescription.includes("Plain Store"), "an empty description becomes a readable Arabic one");

const insecure = await fetchRoute("/s/plain-store/p/product-4");
assert.equal(decode(metaContent(insecure.html, "property", "og:image")), `${ORIGIN}/baynzo-mark.png`, "an http image is not used in a preview");

/* --- escaping ----------------------------------------------------------- */
const risky = await fetchRoute("/s/risky-store");
assert.equal(risky.response.status, 200);
const riskyDescription = metaContent(risky.html, "property", "og:description") || "";
assert.ok(!riskyDescription.includes("<script>"), "meta content must not contain raw markup");
assert.ok(riskyDescription.includes("&lt;script&gt;"), "meta content is HTML-escaped");
assert.ok(!/<meta[^>]*og:title[^>]*>[^<]*<script>/.test(risky.html));

/* --- missing pages ------------------------------------------------------ */
const missingStore = await fetchRoute("/s/no-such-store");
assert.equal(missingStore.response.status, 404);
assert.match(missingStore.html, /noindex/, "a missing store is not indexed");
assert.equal(metaContent(missingStore.html, "property", "og:title"), null, "a missing store has no preview tags");

const missingProduct = await fetchRoute("/s/hanoudi-store/p/not-a-product");
assert.equal(missingProduct.response.status, 404);
assert.match(missingProduct.html, /noindex/);

const badSlug = await fetchRoute("/s/a");
assert.equal(badSlug.response.status, 404, "a slug shorter than the store rules is rejected");

/* --- method handling ---------------------------------------------------- */
const post = await onRequest({ request: new Request(`${ORIGIN}/s/hanoudi-store`, { method: "POST" }), env, params: { path: ["hanoudi-store"] } });
assert.equal(post.status, 405);

console.log("Storefront preview meta tags (store, product, fallbacks, escaping, 404s) verified in raw HTML.");

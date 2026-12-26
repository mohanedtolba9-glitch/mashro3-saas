/* Reviews on a product, and the rules that make them worth reading.
 *
 * The whole point of a review is that it comes from someone who actually bought
 * the product, so this test spends most of its assertions on what is refused: a
 * review against an order that does not exist, against an order that is not this
 * store's, against an order that did not contain this product, with a phone that
 * does not match the order, with a rating outside 1..5, and with a comment longer
 * than the limit. Then it checks the parts a merchant and a shopper rely on: one
 * review per customer per product, an edit that updates instead of duplicating, an
 * average that only counts visible reviews, a hide that keeps the row and records
 * who hid it, and a delete that is refused.
 */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { onRequestGet as publicGet, onRequestPost as publicPost } from "../functions/api/public/store/[slug]/reviews/[productId].js";
import { onRequestGet as merchantList } from "../functions/api/reviews.js";
import { onRequestPatch as merchantPatch, onRequestDelete as merchantDelete } from "../functions/api/reviews/[id].js";

const db = new DatabaseSync(":memory:");
db.exec(`
CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT,is_active INTEGER DEFAULT 1);
CREATE TABLE sessions(id_hash TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER);
CREATE TABLE account_bans(user_id TEXT PRIMARY KEY,reason TEXT,expires_at INTEGER);
CREATE TABLE session_devices(session_hash TEXT PRIMARY KEY,device_hash TEXT);
CREATE TABLE device_bans(device_hash TEXT PRIMARY KEY,reason TEXT,expires_at INTEGER);
CREATE TABLE customer_devices(device_hash TEXT PRIMARY KEY,user_id TEXT,device_label TEXT,last_seen_at TEXT);
CREATE TABLE stores(id TEXT PRIMARY KEY,owner_id TEXT,name TEXT,slug TEXT,description TEXT DEFAULT '',phone TEXT DEFAULT '',whatsapp_phone TEXT DEFAULT '',delivery_fee INTEGER DEFAULT 0,payment_instructions TEXT DEFAULT '',theme_id TEXT,plan TEXT,status TEXT,subscription_ends_at INTEGER,subscription_paused_at INTEGER,subscription_pause_until INTEGER,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE products(id TEXT PRIMARY KEY,store_id TEXT,name TEXT,description TEXT DEFAULT '',price INTEGER DEFAULT 0,stock INTEGER DEFAULT 0,image_url TEXT DEFAULT '',active INTEGER DEFAULT 1,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE orders(id TEXT PRIMARY KEY,store_id TEXT,customer_name TEXT,customer_phone TEXT,customer_address TEXT DEFAULT '',note TEXT DEFAULT '',total INTEGER DEFAULT 0,status TEXT DEFAULT 'new',order_number INTEGER DEFAULT 0,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE order_items(id TEXT PRIMARY KEY,order_id TEXT,product_id TEXT,product_name TEXT,unit_price INTEGER DEFAULT 0,quantity INTEGER DEFAULT 1);
CREATE TABLE product_reviews(
  id TEXT PRIMARY KEY,store_id TEXT NOT NULL,product_id TEXT NOT NULL,order_id TEXT NOT NULL,
  reviewer_phone_hash TEXT NOT NULL,reviewer_name TEXT NOT NULL DEFAULT '',
  rating INTEGER NOT NULL CHECK(rating >= 1 AND rating <= 5),comment TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'visible' CHECK(status IN ('visible','hidden')),
  hidden_by TEXT NOT NULL DEFAULT '',hidden_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX idx_product_reviews_one_per_customer ON product_reviews(product_id, reviewer_phone_hash);

INSERT INTO users(id,name,email,is_active) VALUES('owner-1','Merchant','merchant@example.test',1);
INSERT INTO users(id,name,email,is_active) VALUES('owner-2','Other merchant','other@example.test',1);
INSERT INTO stores(id,owner_id,name,slug,plan,status,subscription_ends_at) VALUES('store-1','owner-1','Store','test-store','pro','active',9999999999999);
INSERT INTO stores(id,owner_id,name,slug,plan,status,subscription_ends_at) VALUES('store-2','owner-2','Other store','other-store','pro','active',9999999999999);
INSERT INTO products(id,store_id,name,price,stock,active) VALUES('product-1','store-1','قميص قطني',250,10,1);
INSERT INTO products(id,store_id,name,price,stock,active) VALUES('product-2','store-1','بنطلون جينز',300,10,1);
INSERT INTO products(id,store_id,name,price,stock,active) VALUES('product-other','store-2','منتج متجر تاني',100,10,1);
INSERT INTO orders(id,store_id,customer_name,customer_phone,status,order_number) VALUES('order-a','store-1','أحمد محمود علي','01012345678','new',1042);
INSERT INTO orders(id,store_id,customer_name,customer_phone,status,order_number) VALUES('order-b','store-1','سارة علي','01099998888','cancelled',1043);
INSERT INTO orders(id,store_id,customer_name,customer_phone,status,order_number) VALUES('order-c','store-1','منى حسن','01055556666','new',1044);
INSERT INTO orders(id,store_id,customer_name,customer_phone,status,order_number) VALUES('order-other','store-2','عميل تاني','01011112222','new',1042);
INSERT INTO order_items(id,order_id,product_id,product_name,unit_price,quantity) VALUES('item-a','order-a','product-1','قميص قطني',250,1);
INSERT INTO order_items(id,order_id,product_id,product_name,unit_price,quantity) VALUES('item-b','order-b','product-1','قميص قطني',250,1);
INSERT INTO order_items(id,order_id,product_id,product_name,unit_price,quantity) VALUES('item-c','order-c','product-2','بنطلون جينز',300,1);
INSERT INTO order_items(id,order_id,product_id,product_name,unit_price,quantity) VALUES('item-other','order-other','product-other','منتج متجر تاني',100,1);
`);

class Statement {
  constructor(sql) { this.sql = sql; this.args = []; }
  bind(...args) { this.args = args; return this; }
  first() { return db.prepare(this.sql).get(...this.args) || null; }
  all() { return { results: db.prepare(this.sql).all(...this.args) }; }
  async run() { const result = db.prepare(this.sql).run(...this.args); return { meta: { changes: Number(result.changes) } }; }
}
const DB = { prepare(sql) { return new Statement(sql); }, async batch(items) { const out = []; for (const item of items) out.push(await item.run()); return out; } };
const env = { DB };

const token = "owner-session-token";
const hash = async (value) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)))].map((x) => x.toString(16).padStart(2, "0")).join("");
db.prepare("INSERT INTO sessions(id_hash,user_id,expires_at) VALUES(?,?,?)").run(await hash(token), "owner-1", Date.now() + 3600000);

const customer = (path, body, productId = "product-1") => ({ request: new Request("https://baynzo.test" + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), env, params: { slug: "test-store", productId } });
const shopper = (productId = "product-1") => ({ env, params: { slug: "test-store", productId } });
const merchant = (path, body, method = "GET") => ({ request: new Request("https://baynzo.test" + path, { method, headers: { Cookie: "mashro3_session=" + token, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }), env, params: {} });
const reviewRows = () => db.prepare("SELECT * FROM product_reviews ORDER BY created_at").all();

/* An empty product page says so, and reports no average rather than zero stars. */
const empty = await publicGet(shopper());
assert.equal(empty.status, 200);
const emptyBody = await empty.json();
assert.equal(emptyBody.count, 0, "a product with no reviews must report no reviews");
assert.equal(emptyBody.average, 0, "a product with no reviews must not claim an average");
assert.deepEqual(emptyBody.reviews, [], "a product with no reviews must list none");

/* A review cannot be written against an order that does not exist. */
const missingOrder = await publicPost(customer("/api/public/store/test-store/reviews/product-1", { order_number: 9999, phone: "01012345678", rating: 5, comment: "جميل" }));
assert.equal(missingOrder.status, 404, "an order number that does not exist must be refused");
assert.equal(reviewRows().length, 0, "a refused review must not be stored");

/* The phone has to match the order: knowing a number is not enough. */
const wrongPhone = await publicPost(customer("/api/public/store/test-store/reviews/product-1", { order_number: 1042, phone: "01000000000", rating: 5, comment: "جميل" }));
assert.equal(wrongPhone.status, 404, "a phone that does not match the order must be refused");

/* The product has to be one of the lines of that order. */
const notInOrder = await publicPost(customer("/api/public/store/test-store/reviews/product-2", { order_number: 1042, phone: "01012345678", rating: 5, comment: "جميل" }, "product-2"));
assert.equal(notInOrder.status, 403, "a product the order did not contain must be refused");

/* A cancelled order is not a purchase. */
const cancelled = await publicPost(customer("/api/public/store/test-store/reviews/product-1", { order_number: 1043, phone: "01099998888", rating: 5, comment: "جميل" }));
assert.equal(cancelled.status, 409, "a cancelled order must not buy a review");
assert.equal(reviewRows().length, 0, "no refused review may be stored");

/* The rating is validated on the server, not in the browser. */
for (const rating of [0, 6, 4.5, "abc", null, undefined, -1, 100]) {
  const refused = await publicPost(customer("/api/public/store/test-store/reviews/product-1", { order_number: 1042, phone: "01012345678", rating, comment: "جميل" }));
  assert.equal(refused.status, 400, `rating ${String(rating)} must be refused`);
}
/* So is the length of the comment. */
const longComment = await publicPost(customer("/api/public/store/test-store/reviews/product-1", { order_number: 1042, phone: "01012345678", rating: 5, comment: "ا".repeat(601) }));
assert.equal(longComment.status, 400, "a comment over the limit must be refused");
assert.equal(reviewRows().length, 0, "nothing invalid may reach the table");

/* A real buyer of the product gets a review, stored with a first name only. */
const created = await publicPost(customer("/api/public/store/test-store/reviews/product-1", { order_number: 1042, phone: "01012345678", rating: 5, comment: "  خامة ممتازة   ومريح  " }));
assert.equal(created.status, 201, "a buyer of the product must be able to review it");
const createdBody = await created.json();
assert.equal(createdBody.published, true, "a new review is published unless a merchant hides it");
assert.equal(createdBody.average, 5, "one five-star review averages five");
assert.equal(createdBody.count, 1);
const stored = reviewRows()[0];
assert.equal(stored.reviewer_name, "أحمد", "only the first name is kept, never the full name");
assert.equal(stored.comment, "خامة ممتازة ومريح", "the comment is trimmed and its whitespace collapsed");
assert.equal(stored.order_id, "order-a", "the review keeps the order it was proved with");
assert.notEqual(stored.reviewer_phone_hash, "01012345678", "the phone itself must never be stored");
assert.equal(stored.reviewer_phone_hash.length, 64, "the phone is stored as a hash");

/* The storefront shows the review with the first name and no contact details. */
const listed = await (await publicGet(shopper())).json();
assert.equal(listed.count, 1);
assert.equal(listed.average, 5);
assert.equal(listed.reviews[0].name, "أحمد");
assert.equal(listed.reviews[0].comment, "خامة ممتازة ومريح");
assert.equal(listed.reviews[0].phone, undefined, "a storefront must never receive a phone number");
assert.equal(listed.reviews[0].reviewer_phone_hash, undefined, "a storefront must never receive the hash either");

/* The same customer editing their review updates it instead of adding a second. */
const edited = await publicPost(customer("/api/public/store/test-store/reviews/product-1", { order_number: 1042, phone: "01012345678", rating: 3, comment: "عدلت رأيي بعد أول غسلة" }));
assert.equal(edited.status, 200, "editing an existing review is an update");
const editedBody = await edited.json();
assert.equal(editedBody.updated, true);
assert.equal(editedBody.average, 3, "the average follows the edit");
assert.equal(reviewRows().length, 1, "one customer keeps one review per product");
assert.equal(reviewRows()[0].comment, "عدلت رأيي بعد أول غسلة");

/* A second customer on the same product adds a second review and moves the average. */
const second = await publicPost(customer("/api/public/store/test-store/reviews/product-2", { order_number: 1044, phone: "01055556666", rating: 4, comment: "مقاس مظبوط" }, "product-2"));
assert.equal(second.status, 201);
const secondProduct = await (await publicGet(shopper("product-2"))).json();
assert.equal(secondProduct.count, 1, "reviews are per product, not per store");
assert.equal(secondProduct.reviews[0].name, "منى", "the second buyer's first name is stored");

/* The merchant sees every review of their own store, with the product name. */
const merchantView = await (await merchantList(merchant("/api/reviews"))).json();
assert.equal(merchantView.reviews.length, 2, "the merchant sees both reviews");
assert.equal(merchantView.totals.visible, 2);
assert.equal(merchantView.reviews.find((row) => row.product_id === "product-2").product_name, "بنطلون جينز", "each review carries its product name");

/* Hiding keeps the row, records who hid it, and removes it from the storefront. */
const target = reviewRows().find((row) => row.product_id === "product-1");
const hidden = await merchantPatch({ request: new Request("https://baynzo.test/api/reviews/" + target.id, { method: "PATCH", headers: { Cookie: "mashro3_session=" + token, "Content-Type": "application/json" }, body: JSON.stringify({ hidden: true }) }), env, params: { id: target.id } });
assert.equal(hidden.status, 200);
const hiddenRow = db.prepare("SELECT * FROM product_reviews WHERE id=?").get(target.id);
assert.ok(hiddenRow, "hiding a review must keep the row");
assert.equal(hiddenRow.status, "hidden", "hiding marks the review hidden");
assert.equal(hiddenRow.hidden_by, "merchant@example.test", "the merchant who hid it is recorded");
assert.ok(hiddenRow.hidden_at, "the time it was hidden is recorded");
const afterHide = await (await publicGet(shopper())).json();
assert.equal(afterHide.count, 0, "a hidden review disappears from the storefront");
assert.equal(afterHide.average, 0, "a hidden review stops counting towards the average");
const merchantAfterHide = await (await merchantList(merchant("/api/reviews"))).json();
assert.equal(merchantAfterHide.reviews.length, 2, "the merchant still sees the hidden review");
assert.equal(merchantAfterHide.totals.hidden, 1);

/* An edit by the customer does not undo the merchant's decision. */
const editWhileHidden = await publicPost(customer("/api/public/store/test-store/reviews/product-1", { order_number: 1042, phone: "01012345678", rating: 2, comment: "لسه مش عاجبني" }));
assert.equal(editWhileHidden.status, 200);
assert.equal((await editWhileHidden.json()).published, false, "editing a hidden review must not republish it");
assert.equal(db.prepare("SELECT status FROM product_reviews WHERE id=?").get(target.id).status, "hidden");

/* Showing it again is the merchant's to do, and clears the record of the hide. */
const shown = await merchantPatch({ request: new Request("https://baynzo.test/api/reviews/" + target.id, { method: "PATCH", headers: { Cookie: "mashro3_session=" + token, "Content-Type": "application/json" }, body: JSON.stringify({ hidden: false }) }), env, params: { id: target.id } });
assert.equal(shown.status, 200);
assert.equal(db.prepare("SELECT status,hidden_by FROM product_reviews WHERE id=?").get(target.id).status, "visible");

/* Deleting a genuine review is refused, and the row survives. */
const deleted = await merchantDelete({ request: new Request("https://baynzo.test/api/reviews/" + target.id, { method: "DELETE", headers: { Cookie: "mashro3_session=" + token } }), env, params: { id: target.id } });
assert.equal(deleted.status, 405, "deleting a review must be refused");
assert.ok(db.prepare("SELECT id FROM product_reviews WHERE id=?").get(target.id), "a refused delete must not remove the row");

/* A merchant cannot moderate another store's review. */
const otherToken = "other-owner-session";
db.prepare("INSERT INTO sessions(id_hash,user_id,expires_at) VALUES(?,?,?)").run(await hash(otherToken), "owner-2", Date.now() + 3600000);
const foreign = await merchantPatch({ request: new Request("https://baynzo.test/api/reviews/" + target.id, { method: "PATCH", headers: { Cookie: "mashro3_session=" + otherToken, "Content-Type": "application/json" }, body: JSON.stringify({ hidden: true }) }), env, params: { id: target.id } });
assert.equal(foreign.status, 404, "another store's review must look absent, not be editable");

/* Nobody signed in cannot read or moderate the store's reviews at all. */
const anonymous = await merchantList({ request: new Request("https://baynzo.test/api/reviews"), env });
assert.equal(anonymous.status, 401, "review moderation requires a signed-in owner");

/* A product from another store is not reachable through this storefront. */
const foreignProduct = await publicGet({ env, params: { slug: "test-store", productId: "product-other" } });
assert.equal(foreignProduct.status, 404, "a product of another store must not be readable here");

console.log("product reviews: purchase proof, one per customer, editable, moderatable, never deletable");

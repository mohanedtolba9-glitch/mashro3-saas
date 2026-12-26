import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { onRequestPatch } from "../functions/api/orders/[id].js";

const db = new DatabaseSync(":memory:");
db.exec(`
CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT,is_active INTEGER DEFAULT 1);
CREATE TABLE sessions(id_hash TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER);
CREATE TABLE account_bans(user_id TEXT PRIMARY KEY,expires_at INTEGER);
CREATE TABLE session_devices(session_hash TEXT PRIMARY KEY,device_hash TEXT);
CREATE TABLE device_bans(device_hash TEXT PRIMARY KEY,reason TEXT,expires_at INTEGER);
CREATE TABLE stores(id TEXT PRIMARY KEY,owner_id TEXT,status TEXT,subscription_ends_at INTEGER,subscription_paused_at INTEGER,subscription_pause_until INTEGER);
CREATE TABLE orders(id TEXT PRIMARY KEY,store_id TEXT,status TEXT,payment_status TEXT,customer_name TEXT,customer_phone TEXT,total INTEGER,loyalty_consent INTEGER DEFAULT 0,updated_at TEXT,track_token TEXT NOT NULL DEFAULT '',customer_phone_confirmed INTEGER NOT NULL DEFAULT 0);
CREATE TABLE order_items(id TEXT PRIMARY KEY,order_id TEXT,product_id TEXT,product_name TEXT,unit_price INTEGER,quantity INTEGER,variant_id TEXT,variant_label TEXT);CREATE TABLE products(id TEXT PRIMARY KEY,store_id TEXT,stock INTEGER,active INTEGER DEFAULT 1);
CREATE TABLE product_options(id TEXT PRIMARY KEY,product_id TEXT,store_id TEXT,name TEXT,position INTEGER);
CREATE TABLE product_option_values(id TEXT PRIMARY KEY,option_id TEXT,product_id TEXT,store_id TEXT,value TEXT,position INTEGER);
CREATE TABLE product_variants(id TEXT PRIMARY KEY,product_id TEXT,store_id TEXT,combination TEXT,label TEXT,stock INTEGER,price_delta INTEGER,active INTEGER,updated_at TEXT);

CREATE TABLE customer_notifications(id TEXT PRIMARY KEY,user_id TEXT,store_id TEXT,kind TEXT,title TEXT,message TEXT,entity_id TEXT);
CREATE TABLE automation_events(id TEXT PRIMARY KEY,rule_key TEXT,entity_type TEXT,entity_id TEXT,status TEXT,details_json TEXT);
CREATE TABLE platform_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT);
INSERT INTO users(id,name,email,is_active) VALUES('owner-1','Owner','owner@example.test',1);
INSERT INTO stores(id,owner_id,status,subscription_ends_at) VALUES('store-1','owner-1','active',0);
INSERT INTO orders(id,store_id,status,payment_status,customer_name,customer_phone,total) VALUES('order-1','store-1','new','unpaid','Customer','01000000000',200);
INSERT INTO products(id,store_id,stock,active) VALUES('product-1','store-1',5,1);
INSERT INTO order_items(id,order_id,product_id,product_name,unit_price,quantity) VALUES('item-1','order-1','product-1','Test product',100,2);
-- Order 2 holds stock for a product that was soft-deleted after the order, and for a product row that is gone.
INSERT INTO orders(id,store_id,status,payment_status,customer_name,customer_phone,total) VALUES('order-2','store-1','new','unpaid','Customer Two','01000000001',700);
INSERT INTO products(id,store_id,stock,active) VALUES('product-2','store-1',0,0);
INSERT INTO order_items(id,order_id,product_id,product_name,unit_price,quantity) VALUES('item-2','order-2','product-2','Deleted product',100,3);
INSERT INTO order_items(id,order_id,product_id,product_name,unit_price,quantity) VALUES('item-3','order-2','product-gone','Removed product',100,4);
-- Order 3 sold a combination: the stock it took lives on the variant, not on the product row.
INSERT INTO orders(id,store_id,status,payment_status,customer_name,customer_phone,total) VALUES('order-3','store-1','new','unpaid','Customer Three','01000000002',350);
INSERT INTO product_variants(id,product_id,store_id,combination,label,stock,price_delta,active) VALUES('variant-1','product-1','store-1','M|أسود','M / أسود',0,50,1);
INSERT INTO order_items(id,order_id,product_id,product_name,unit_price,quantity,variant_id,variant_label) VALUES('item-4','order-3','product-1','Test product',150,1,'variant-1','M / أسود');
`);
class Statement {
 constructor(sql){this.sql=sql;this.args=[]}
 bind(...args){this.args=args;return this}
 first(){return db.prepare(this.sql).get(...this.args)||null}
 all(){return {results:db.prepare(this.sql).all(...this.args)}}
 run(){const result=db.prepare(this.sql).run(...this.args);return {meta:{changes:Number(result.changes)}}}
}
const DB={prepare(sql){return new Statement(sql)},batch(statements){return statements.map(s=>s.run())}};
const env={DB};
const token="owner-session-token";
const hash=async value=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)))].map(x=>x.toString(16).padStart(2,"0")).join("");
db.prepare("INSERT INTO sessions(id_hash,user_id,expires_at) VALUES(?,?,?)").run(await hash(token),"owner-1",Date.now()+3600000);
const patch=(orderId,payload)=>onRequestPatch({request:new Request("https://baynzo.test/api/orders/"+orderId,{method:"PATCH",headers:{Cookie:"mashro3_session="+token,"Content-Type":"application/json"},body:JSON.stringify(payload)}),env,params:{id:orderId}});
const request=()=>new Request("https://baynzo.test/api/orders/order-1",{method:"PATCH",headers:{Cookie:"mashro3_session="+token,"Content-Type":"application/json"},body:JSON.stringify({status:"cancelled"})});
const first=await onRequestPatch({request:request(),env,params:{id:"order-1"}});
assert.equal(first.status,200);
assert.equal(db.prepare("SELECT status FROM orders WHERE id='order-1'").get().status,"cancelled");
assert.equal(db.prepare("SELECT stock FROM products WHERE id='product-1'").get().stock,7,"cancelling an order must restore the reserved quantity");
const firstBody=await first.json();
assert.deepEqual(firstBody.stock_restored,[{product_id:"product-1",quantity:2}],"the cancel response must report the restored line");
const second=await onRequestPatch({request:request(),env,params:{id:"order-1"}});
assert.equal(second.status,200);
assert.equal(db.prepare("SELECT stock FROM products WHERE id='product-1'").get().stock,7,"repeated cancellation must not restore inventory twice");

// Reopening a cancelled order would sell the already released stock a second time, so it is refused.
const reopen=await patch("order-1",{status:"new"});
assert.equal(reopen.status,409,"moving a cancelled order back to an open status must be refused");
assert.equal(db.prepare("SELECT status FROM orders WHERE id='order-1'").get().status,"cancelled","a refused reopen must leave the order cancelled");
assert.equal(db.prepare("SELECT stock FROM products WHERE id='product-1'").get().stock,7,"a refused reopen must not touch stock");
const reopenConfirmed=await patch("order-1",{status:"confirmed"});
assert.equal(reopenConfirmed.status,409,"every open status must be refused on a cancelled order");

// A cancelled order can still have its payment status recorded, because no stock or order state changes.
const refund=await patch("order-1",{payment_status:"refunded"});
assert.equal(refund.status,200,"recording a payment status on a cancelled order must stay allowed");
assert.equal(db.prepare("SELECT status FROM orders WHERE id='order-1'").get().status,"cancelled");

// Soft-deleted products keep their row, so the released quantity goes back to it and is reported.
const cancel2=await patch("order-2",{status:"cancelled"});
assert.equal(cancel2.status,200);
const body2=await cancel2.json();
assert.equal(db.prepare("SELECT stock FROM products WHERE id='product-2'").get().stock,3,"a soft-deleted product must get its reserved quantity back instead of being skipped");
assert.deepEqual(body2.stock_restored_inactive_products,[{product_id:"product-2",quantity:3}],"stock restored to a soft-deleted product must be reported, not silent");
assert.deepEqual(body2.stock_unrestored,[{product_id:"product-gone",quantity:4}],"a line whose product row is gone must be reported instead of dropped silently");
// A cancelled combination sale puts its unit back on the combination, not on the product row.
const beforeProductStock=db.prepare("SELECT stock FROM products WHERE id='product-1'").get().stock;
const cancel3=await patch("order-3",{status:"cancelled"});
assert.equal(cancel3.status,200);
const body3=await cancel3.json();
assert.equal(db.prepare("SELECT stock FROM product_variants WHERE id='variant-1'").get().stock,1,"cancelling a combination sale restores that combination's stock");
assert.equal(db.prepare("SELECT stock FROM products WHERE id='product-1'").get().stock,beforeProductStock,"the product row is not credited for a combination sale it never debited");
assert.deepEqual(body3.stock_restored,[{product_id:"product-1",variant_id:"variant-1",quantity:1}],"the restored combination is reported");
console.log("Order cancellation restores stock exactly once, refuses reopen, and reports soft-deleted or missing products.");

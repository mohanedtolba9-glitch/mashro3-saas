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
CREATE TABLE orders(id TEXT PRIMARY KEY,store_id TEXT,status TEXT,payment_status TEXT,customer_name TEXT,customer_phone TEXT,total INTEGER,loyalty_consent INTEGER DEFAULT 0);
CREATE TABLE order_items(id TEXT PRIMARY KEY,order_id TEXT,product_id TEXT,product_name TEXT,unit_price INTEGER,quantity INTEGER);
CREATE TABLE products(id TEXT PRIMARY KEY,store_id TEXT,stock INTEGER);
CREATE TABLE customer_notifications(id TEXT PRIMARY KEY,user_id TEXT,store_id TEXT,kind TEXT,title TEXT,message TEXT,entity_id TEXT);
CREATE TABLE automation_events(id TEXT PRIMARY KEY,rule_key TEXT,entity_type TEXT,entity_id TEXT,status TEXT,details_json TEXT);
CREATE TABLE platform_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT);
INSERT INTO users(id,name,email,is_active) VALUES('owner-1','Owner','owner@example.test',1);
INSERT INTO stores(id,owner_id,status,subscription_ends_at) VALUES('store-1','owner-1','active',0);
INSERT INTO orders(id,store_id,status,payment_status,customer_name,customer_phone,total) VALUES('order-1','store-1','new','unpaid','Customer','01000000000',200);
INSERT INTO products(id,store_id,stock) VALUES('product-1','store-1',5);
INSERT INTO order_items(id,order_id,product_id,product_name,unit_price,quantity) VALUES('item-1','order-1','product-1','Test product',100,2);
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
const request=()=>new Request("https://baynzo.test/api/orders/order-1",{method:"PATCH",headers:{Cookie:"mashro3_session="+token,"Content-Type":"application/json"},body:JSON.stringify({status:"cancelled"})});
const first=await onRequestPatch({request:request(),env,params:{id:"order-1"}});
assert.equal(first.status,200);
assert.equal(db.prepare("SELECT status FROM orders WHERE id='order-1'").get().status,"cancelled");
assert.equal(db.prepare("SELECT stock FROM products WHERE id='product-1'").get().stock,7,"cancelling an order must restore the reserved quantity");
const second=await onRequestPatch({request:request(),env,params:{id:"order-1"}});
assert.equal(second.status,200);
assert.equal(db.prepare("SELECT stock FROM products WHERE id='product-1'").get().stock,7,"repeated cancellation must not restore inventory twice");
console.log("Order cancellation restores stock exactly once.");

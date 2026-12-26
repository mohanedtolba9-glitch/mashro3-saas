/* A stopped merchant must be told the truth, and must still reach their open orders.
 *
 * The dashboard returned orders:[] and the copy "انتهى اشتراك متجرك" for every suspended
 * store, including one whose subscription is paid and current, and including a store that
 * was only paused for a week. This test checks the four reasons are distinguished and that
 * open orders stay visible while the storefront is closed.
 */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { onRequestGet as dashboard } from "../functions/api/dashboard.js";

const db = new DatabaseSync(":memory:");
db.exec(`
CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT,is_active INTEGER DEFAULT 1);
CREATE TABLE sessions(id_hash TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER);
CREATE TABLE account_bans(user_id TEXT PRIMARY KEY,reason TEXT,expires_at INTEGER);
CREATE TABLE session_devices(session_hash TEXT PRIMARY KEY,device_hash TEXT);
CREATE TABLE device_bans(device_hash TEXT PRIMARY KEY,reason TEXT,expires_at INTEGER);
CREATE TABLE customer_devices(device_hash TEXT PRIMARY KEY,user_id TEXT,device_label TEXT,last_seen_at TEXT);
CREATE TABLE platform_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT);
CREATE TABLE customer_notifications(id TEXT PRIMARY KEY,user_id TEXT,store_id TEXT,kind TEXT,title TEXT,message TEXT,entity_id TEXT);
CREATE TABLE automation_events(id TEXT PRIMARY KEY,rule_key TEXT,entity_type TEXT,entity_id TEXT,status TEXT,details_json TEXT);
CREATE TABLE stores(id TEXT PRIMARY KEY,owner_id TEXT,name TEXT,slug TEXT,status TEXT,plan TEXT,subscription_started_at INTEGER,subscription_ends_at INTEGER,subscription_paused_at INTEGER,subscription_pause_until INTEGER,suspension_reason TEXT NOT NULL DEFAULT '',suspended_at INTEGER,suspended_by TEXT NOT NULL DEFAULT '',created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE orders(id TEXT PRIMARY KEY,store_id TEXT,customer_name TEXT,customer_phone TEXT,customer_address TEXT,total INTEGER,status TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,track_token TEXT NOT NULL DEFAULT '',updated_at TEXT,customer_phone_confirmed INTEGER NOT NULL DEFAULT 0);
CREATE TABLE order_items(id TEXT PRIMARY KEY,order_id TEXT,product_id TEXT,product_name TEXT,unit_price INTEGER,quantity INTEGER,variant_id TEXT,variant_label TEXT);
INSERT INTO users(id,name,email,is_active) VALUES('owner-1','Merchant','merchant@example.test',1);
INSERT INTO sessions(id_hash,user_id,expires_at) VALUES('session-hash','owner-1',9999999999999);
INSERT INTO stores(id,owner_id,name,slug,status,plan,subscription_started_at,subscription_ends_at) VALUES('store-1','owner-1','Merchant Store','merchant-store','suspended','pro',1,9999999999999);
INSERT INTO orders(id,store_id,customer_name,customer_phone,customer_address,total,status) VALUES('order-open','store-1','Open Customer','01000000001','Address',250,'new');
INSERT INTO orders(id,store_id,customer_name,customer_phone,customer_address,total,status) VALUES('order-done','store-1','Old Customer','01000000002','Address',100,'completed');
INSERT INTO order_items(id,order_id,product_id,product_name,unit_price,quantity) VALUES('item-1','order-open','product-1','Product one',250,1);
`);
class Statement {
 constructor(sql){this.sql=sql;this.args=[]}
 bind(...args){this.args=args;return this}
 async first(){return db.prepare(this.sql).get(...this.args)||null}
 async all(){return {results:db.prepare(this.sql).all(...this.args)}}
 async run(){const result=db.prepare(this.sql).run(...this.args);return {meta:{changes:Number(result.changes)}}}
}
const DB={prepare(sql){return new Statement(sql)},async batch(items){const results=[];for(const item of items)results.push(await item.run());return results}};
const env={DB};
const token="owner-session-token";
const hash=async value=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)))].map(x=>x.toString(16).padStart(2,"0")).join("");
db.prepare("INSERT INTO sessions(id_hash,user_id,expires_at) VALUES(?,?,?)").run(await hash(token),"owner-1",Date.now()+3600000);
const load=async()=>{
 const response=await dashboard({request:new Request("https://baynzo.test/api/dashboard",{headers:{Cookie:"mashro3_session="+token}}),env});
 assert.equal(response.status,200,"the dashboard must answer a signed-in merchant whose store is stopped");
 return response.json();
};
const day=24*60*60*1000;

/* Suspended by an admin while the subscription is paid: say so, and keep the open orders. */
db.prepare("UPDATE stores SET status='suspended',suspension_reason='Payment dispute under review',suspended_at=?,suspended_by='reviewer@example.test' WHERE id='store-1'").run(Date.now());
let data=await load();
assert.equal(data.suspended,true,"a suspended merchant must get the suspended payload");
assert.equal(data.renewal_required,false,"a paid, admin-suspended store must not be told its subscription expired");
assert.equal(data.suspension.reason,"admin_suspended");
assert.equal(data.suspension.admin_reason,"Payment dispute under review","the admin's reason must reach the merchant");
assert.equal(data.suspension.suspended_by,undefined);
assert.equal(data.orders.length,1,"a suspended merchant must still see their open orders");
assert.equal(data.orders[0].id,"order-open","only open orders belong on the suspended screen");
assert.equal(data.orders[0].items_summary,"Product one × 1","the open order keeps its line items");

/* Paused for a week: a pause is not an expired subscription. */
const pauseUntil=Date.now()+5*day;
db.prepare("UPDATE stores SET subscription_pause_until=?,subscription_paused_at=? WHERE id='store-1'").run(pauseUntil,Date.now());
data=await load();
assert.equal(data.suspended,true);
assert.equal(data.renewal_required,false,"a paused store must not be told its subscription expired");
assert.equal(data.suspension.reason,"paused");
assert.equal(Number(data.suspension.paused_until),pauseUntil,"a paused merchant must see when the store comes back");
assert.equal(data.orders.length,1,"a paused merchant keeps their open orders");

/* A ban is its own reason, with the ban text. */
db.prepare("UPDATE stores SET subscription_pause_until=NULL,subscription_paused_at=NULL,suspension_reason='account_banned' WHERE id='store-1'").run();
db.prepare("INSERT INTO account_bans(user_id,reason,expires_at) VALUES('owner-1','Chargeback fraud',NULL)").run();
data=await load();
assert.equal(data.suspension.reason,"account_banned");
assert.equal(data.suspension.ban_reason,"Chargeback fraud","the ban reason must reach the merchant");
assert.equal(data.renewal_required,false,"a banned account must not be told its subscription expired");
db.prepare("DELETE FROM account_bans WHERE user_id='owner-1'").run();

/* An actually expired subscription still asks for a renewal. */
db.prepare("UPDATE stores SET subscription_ends_at=?,suspension_reason='subscription_expired' WHERE id='store-1'").run(Date.now()-10*day);
data=await load();
assert.equal(data.renewal_required,true,"an expired subscription must ask for a renewal");
assert.equal(data.suspension.reason,"subscription_expired");

console.log("A stopped merchant is told the real reason (admin suspension, pause, ban, expiry) and keeps their open orders while the storefront is closed.");

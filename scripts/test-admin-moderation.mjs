/* Moderation must close the storefront, and nothing may destroy a merchant's history.
 *
 * A ban used to lock the owner out while getPublicStore (which never looks at users)
 * kept serving the store and taking orders. Hard delete used to run DELETE FROM users
 * and let the schema cascade wipe the store, products, orders and order lines. This test
 * checks that a ban closes the storefront, that lifting the ban reopens it, and that the
 * delete endpoint refuses to destroy anything and archives instead.
 */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { onRequestPatch as moderateUser } from "../functions/api/admin/users/[id].js";
import { onRequestDelete as deleteStore } from "../functions/api/admin/[id].js";
import { getPublicStore } from "../functions/api/_lib.js";

const db = new DatabaseSync(":memory:");
db.exec(`
CREATE TABLE admin_accounts(id TEXT PRIMARY KEY,email TEXT);
CREATE TABLE admin_sessions(token_hash TEXT PRIMARY KEY,expires_at INTEGER);
CREATE TABLE admin_devices(token_hash TEXT PRIMARY KEY,last_seen_at TEXT);
CREATE TABLE admin_audit_logs(id TEXT PRIMARY KEY,actor_email TEXT,action TEXT,entity_type TEXT,entity_id TEXT,details_json TEXT);
CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT,is_active INTEGER DEFAULT 1);
CREATE TABLE sessions(id_hash TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER);
CREATE TABLE account_bans(user_id TEXT PRIMARY KEY,reason TEXT,expires_at INTEGER,created_by TEXT DEFAULT 'platform-admin',created_at TEXT DEFAULT CURRENT_TIMESTAMP,updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE stores(id TEXT PRIMARY KEY,owner_id TEXT,name TEXT,slug TEXT,status TEXT,plan TEXT,subscription_started_at INTEGER,subscription_ends_at INTEGER,subscription_paused_at INTEGER,subscription_pause_until INTEGER,suspension_reason TEXT NOT NULL DEFAULT '',suspended_at INTEGER,suspended_by TEXT NOT NULL DEFAULT '',created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE products(id TEXT PRIMARY KEY,store_id TEXT,name TEXT,active INTEGER DEFAULT 1,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE product_options(id TEXT PRIMARY KEY,product_id TEXT,store_id TEXT,name TEXT,position INTEGER);
CREATE TABLE product_option_values(id TEXT PRIMARY KEY,option_id TEXT,product_id TEXT,store_id TEXT,value TEXT,position INTEGER);
CREATE TABLE product_variants(id TEXT PRIMARY KEY,product_id TEXT,store_id TEXT,combination TEXT,label TEXT,stock INTEGER,price_delta INTEGER,active INTEGER,updated_at TEXT);

CREATE TABLE orders(id TEXT PRIMARY KEY,store_id TEXT,total INTEGER,status TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,track_token TEXT NOT NULL DEFAULT '',updated_at TEXT,customer_phone_confirmed INTEGER NOT NULL DEFAULT 0);
CREATE TABLE order_items(id TEXT PRIMARY KEY,order_id TEXT,product_name TEXT,quantity INTEGER);
CREATE TABLE support_tickets(id TEXT PRIMARY KEY,store_id TEXT,subject TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE support_messages(id TEXT PRIMARY KEY,ticket_id TEXT,message TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE subscription_invoices(id TEXT PRIMARY KEY,store_id TEXT,amount_egp INTEGER,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE customer_notifications(id TEXT PRIMARY KEY,store_id TEXT,kind TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE customer_feedback(id TEXT PRIMARY KEY,store_id TEXT,rating INTEGER,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE archived_accounts(id TEXT PRIMARY KEY,original_user_id TEXT NOT NULL,original_store_id TEXT NOT NULL DEFAULT '',owner_name TEXT NOT NULL DEFAULT '',owner_email TEXT NOT NULL,snapshot_json TEXT NOT NULL,deleted_by TEXT NOT NULL,deleted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE customer_account_archive_state(user_id TEXT PRIMARY KEY,archived_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,archived_by TEXT NOT NULL DEFAULT '');
INSERT INTO admin_accounts(id,email) VALUES('primary','admin@example.test');
INSERT INTO users(id,name,email,is_active) VALUES('owner-1','Merchant','merchant@example.test',1);
INSERT INTO stores(id,owner_id,name,slug,status,plan,subscription_started_at,subscription_ends_at) VALUES('store-1','owner-1','Merchant Store','merchant-store','active','free',1,9999999999999);
INSERT INTO products(id,store_id,name) VALUES('product-1','store-1','Product one');
INSERT INTO orders(id,store_id,total,status) VALUES('order-1','store-1',250,'new');
INSERT INTO order_items(id,order_id,product_name,quantity) VALUES('item-1','order-1','Product one',1);
INSERT INTO sessions(id_hash,user_id,expires_at) VALUES('session-hash','owner-1',9999999999999);
`);
class Statement {
 constructor(sql){this.sql=sql;this.args=[]}
 bind(...args){this.args=args;return this}
 first(){return db.prepare(this.sql).get(...this.args)||null}
 all(){return {results:db.prepare(this.sql).all(...this.args)}}
 async run(){const result=db.prepare(this.sql).run(...this.args);return {meta:{changes:Number(result.changes)}}}
}
const DB={prepare(sql){return new Statement(sql)},async batch(items){const results=[];for(const item of items)results.push(await item.run());return results}};
const env={DB};
const token="admin-session-token";
const hash=async value=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)))].map(x=>x.toString(16).padStart(2,"0")).join("");
db.prepare("INSERT INTO admin_sessions(token_hash,expires_at) VALUES(?,?)").run(await hash(token),Date.now()+3600000);
db.prepare("INSERT INTO admin_devices(token_hash) VALUES(?)").run(await hash(token));
const store=()=>db.prepare("SELECT * FROM stores WHERE id='store-1'").get();
const headers={Cookie:"mashro3_admin="+token,"Content-Type":"application/json"};
const moderate=(body)=>moderateUser({request:new Request("https://baynzo.test/api/admin/users/owner-1",{method:"PATCH",headers,body:JSON.stringify(body)}),env,params:{id:"owner-1"}});

assert.ok(await getPublicStore(env,"merchant-store"),"the storefront serves before any moderation");

/* A ban closes the storefront, not only the owner's sign-in. */
const banned=await moderate({action:"ban",reason:"Chargeback fraud",duration_days:null});
assert.equal(banned.status,200);
assert.equal(db.prepare("SELECT is_active FROM users WHERE id='owner-1'").get().is_active,0,"a ban must lock the owner out");
assert.equal(db.prepare("SELECT COUNT(*) total FROM sessions WHERE user_id='owner-1'").get().total,0,"a ban must end the owner's sessions");
assert.equal(store().status,"suspended","a ban must suspend the store, otherwise the storefront keeps selling");
assert.equal(store().subscription_pause_until,null,"a banned store must not carry a pause window that would reactivate it");
assert.equal(store().suspension_reason,"account_banned","a ban must record why the store stopped");
assert.equal(await getPublicStore(env,"merchant-store"),null,"a banned merchant's storefront must stop serving");
assert.equal(db.prepare("SELECT COUNT(*) total FROM products WHERE store_id='store-1'").get().total,1,"a ban must not delete products");

/* Lifting the ban reopens the storefront. */
const unbanned=await moderate({action:"unban"});
assert.equal(unbanned.status,200);
assert.equal(db.prepare("SELECT is_active FROM users WHERE id='owner-1'").get().is_active,1);
assert.equal(store().status,"active","lifting a ban must reopen the storefront");
assert.equal(store().suspension_reason,"","lifting a ban must clear the suspension reason");
assert.ok(await getPublicStore(env,"merchant-store"));

/* Delete without the server-side confirmation destroys nothing. */
const refused=await deleteStore({request:new Request("https://baynzo.test/api/admin/store-1",{method:"DELETE",headers}),env,params:{id:"store-1"}});
assert.equal(refused.status,409,"delete without the store slug confirmation must be refused");
assert.ok(db.prepare("SELECT id FROM users WHERE id='owner-1'").get(),"a refused delete must not remove the merchant");
assert.ok(store(),"a refused delete must not remove the store");
assert.equal(db.prepare("SELECT COUNT(*) total FROM products WHERE store_id='store-1'").get().total,1);

/* Delete with the confirmation archives instead of destroying. */
const archived=await deleteStore({request:new Request("https://baynzo.test/api/admin/store-1?confirm=merchant-store",{method:"DELETE",headers}),env,params:{id:"store-1"}});
assert.equal(archived.status,200);
assert.equal((await archived.json()).deleted,false,"the delete endpoint must never report a destructive delete");
assert.ok(db.prepare("SELECT id FROM users WHERE id='owner-1'").get(),"the merchant row must survive");
assert.ok(store(),"the store row must survive");
assert.equal(db.prepare("SELECT COUNT(*) total FROM products WHERE store_id='store-1'").get().total,1,"products must survive");
assert.equal(db.prepare("SELECT COUNT(*) total FROM orders WHERE store_id='store-1'").get().total,1,"orders must survive");
assert.equal(db.prepare("SELECT COUNT(*) total FROM archived_accounts WHERE original_user_id='owner-1'").get().total,1,"the archived snapshot must be kept");
assert.equal(db.prepare("SELECT is_active FROM users WHERE id='owner-1'").get().is_active,0);
assert.equal(store().status,"suspended","the archived storefront must stop serving");
assert.equal(await getPublicStore(env,"merchant-store"),null);

console.log("A ban suspends the storefront and records why; lifting it reopens the store; the delete endpoint refuses to destroy and archives behind a server-side confirmation.");

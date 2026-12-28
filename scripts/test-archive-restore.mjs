/* Regression test for the archive/restore feature.
 *
 * Archiving used to leave stores.status alone, so an archived owner lost access
 * while the public storefront kept taking real orders. These checks fail if the
 * archive path stops suspending the store, if a suspended store can stay publicly
 * reachable, if restore does not bring the storefront back, if restore duplicates
 * or overwrites rows, or if the archived list stops being admin-only.
 */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { onRequestPatch } from "../functions/api/admin/users/[id].js";
import { onRequestGet as archivedList } from "../functions/api/admin/archived-accounts.js";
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
CREATE TABLE stores(id TEXT PRIMARY KEY,owner_id TEXT,name TEXT,slug TEXT,status TEXT,plan TEXT,subscription_started_at INTEGER,subscription_ends_at INTEGER,subscription_paused_at INTEGER,subscription_pause_until INTEGER,suspension_reason TEXT NOT NULL DEFAULT '',suspended_at INTEGER,suspended_by TEXT NOT NULL DEFAULT '');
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
INSERT INTO users(id,name,email,is_active) VALUES('owner-1','Baynzo Test Owner','baynzotest1013@guerrillamailblock.com',1);
INSERT INTO stores(id,owner_id,name,slug,status,plan,subscription_started_at,subscription_ends_at) VALUES('store-1','owner-1','Baynzo Test Store','baynzo-test-owner','active','free',1,9999999999999);
INSERT INTO products(id,store_id,name) VALUES('product-1','store-1','Product one');
INSERT INTO products(id,store_id,name) VALUES('product-2','store-1','Product two');
INSERT INTO orders(id,store_id,total,status) VALUES('order-1','store-1',250,'new');
INSERT INTO order_items(id,order_id,product_name,quantity) VALUES('item-1','order-1','Product one',1);
INSERT INTO order_items(id,order_id,product_name,quantity) VALUES('item-2','order-1','Product two',1);
INSERT INTO support_tickets(id,store_id,subject) VALUES('ticket-1','store-1','Delivery question');
INSERT INTO support_messages(id,ticket_id,message) VALUES('message-1','ticket-1','Where is my order?');
INSERT INTO subscription_invoices(id,store_id,amount_egp) VALUES('invoice-1','store-1',99);
INSERT INTO customer_notifications(id,store_id,kind) VALUES('notification-1','store-1','new_order');
INSERT INTO customer_feedback(id,store_id,rating) VALUES('feedback-1','store-1',5);
INSERT INTO sessions(id_hash,user_id,expires_at) VALUES('session-hash','owner-1',9999999999999);
INSERT INTO users(id,name,email,is_active) VALUES('owner-3','Working Owner','working@example.test',1);
INSERT INTO stores(id,owner_id,name,slug,status,plan,subscription_started_at,subscription_ends_at) VALUES('store-3','owner-3','Working Store','working-store','active','free',1,9999999999999);
INSERT INTO users(id,name,email,is_active) VALUES('owner-2','Paused Owner','paused@example.test',1);
INSERT INTO stores(id,owner_id,name,slug,status,plan,subscription_started_at,subscription_ends_at,subscription_paused_at,subscription_pause_until) VALUES('store-2','owner-2','Paused Store','paused-store','suspended','free',1,9999999999999,1,9999999999999);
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
const adminToken="admin-session-token";
const hash=async value=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)))].map(x=>x.toString(16).padStart(2,"0")).join("");
db.prepare("INSERT INTO admin_sessions(token_hash,expires_at) VALUES(?,?)").run(await hash(adminToken),Date.now()+3600000);
db.prepare("INSERT INTO admin_devices(token_hash) VALUES(?)").run(await hash(adminToken));

const adminRequest=(path,body,method="PATCH",cookie=true)=>new Request("https://baynzo.test"+path,{method,headers:cookie?{Cookie:"mashro3_admin="+adminToken,"Content-Type":"application/json"}:{"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined});
const moderate=(userId,action)=>onRequestPatch({request:adminRequest("/api/admin/users/"+userId,{action}),env,params:{id:userId}});
const store=id=>db.prepare("SELECT * FROM stores WHERE id=?").get(id);

/* Before archiving, the storefront is public. */
assert.ok(await getPublicStore(env,"baynzo-test-owner"),"the active storefront must be publicly reachable before archiving");

/* 1. Archiving suspends the store and takes the storefront offline. */
const archived=await moderate("owner-1","archive");
assert.equal(archived.status,200,"archiving an active customer must succeed");
assert.equal(store("store-1").status,"suspended","archiving must suspend the store, not only the owner");
assert.equal(store("store-1").subscription_pause_until,null,"an archived store must not carry a pause window, because a suspended store with subscription_pause_until keeps serving");
assert.equal(await getPublicStore(env,"baynzo-test-owner"),null,"the storefront must stop serving the moment the account is archived");
assert.equal(db.prepare("SELECT is_active FROM users WHERE id='owner-1'").get().is_active,0,"the owner must lose sign-in access");
assert.equal(db.prepare("SELECT COUNT(*) total FROM sessions WHERE user_id='owner-1'").get().total,0,"archiving must end the owner's sessions");
assert.equal(db.prepare("SELECT COUNT(*) total FROM customer_account_archive_state WHERE user_id='owner-1'").get().total,1,"archiving must write the archive marker");
assert.equal(db.prepare("SELECT COUNT(*) total FROM archived_accounts WHERE original_user_id='owner-1'").get().total,1,"archiving must keep the snapshot");
assert.equal(db.prepare("SELECT COUNT(*) total FROM products WHERE store_id='store-1'").get().total,2,"archiving must not delete products");
assert.equal(db.prepare("SELECT COUNT(*) total FROM orders WHERE store_id='store-1'").get().total,1,"archiving must not delete orders");

/* 2. The archived list is admin-only and reports what the snapshot kept. */
const anonymous=await archivedList({request:adminRequest("/api/admin/archived-accounts",null,"GET",false),env});
assert.equal(anonymous.status,401,"the archived account list must refuse anonymous callers");
const listed=await (await archivedList({request:adminRequest("/api/admin/archived-accounts",null,"GET"),env})).json();
assert.equal(listed.archives.length,1,"the archived list must return the archived account");
const row=listed.archives[0];
assert.equal(row.owner_email,"baynzotest1013@guerrillamailblock.com");
assert.equal(row.store_name,"Baynzo Test Store");
assert.equal(row.products_count,2,"the archived list must count snapshot products");
assert.equal(row.orders_count,1,"the archived list must count snapshot orders");
assert.equal(row.order_items_count,2,"the archived list must count snapshot order items");
assert.equal(row.invoices_count,1,"the archived list must count snapshot invoices");
assert.ok(row.archived_at,"the archived list must report the archived date");
assert.equal(row.archived_by,"admin@example.test","the archived list must report who archived the account");

/* 3. Restoring brings the owner and the storefront back without duplicating rows. */
const restored=await moderate("owner-1","restore");
assert.equal(restored.status,200,"restoring an archived customer must succeed");
assert.equal(store("store-1").status,"active","restoring must activate the store so the storefront sells again");
assert.equal(store("store-1").subscription_pause_until,null,"restoring must clear the archive pause window");
assert.equal(db.prepare("SELECT is_active FROM users WHERE id='owner-1'").get().is_active,1,"restoring must let the owner sign in again");
assert.equal(db.prepare("SELECT COUNT(*) total FROM customer_account_archive_state WHERE user_id='owner-1'").get().total,0,"restoring must clear the archive marker");
assert.ok(await getPublicStore(env,"baynzo-test-owner"),"the storefront must serve again after restore");
assert.equal(db.prepare("SELECT COUNT(*) total FROM products WHERE store_id='store-1'").get().total,2,"restoring must not duplicate products");
assert.equal(db.prepare("SELECT COUNT(*) total FROM orders WHERE store_id='store-1'").get().total,1,"restoring must not duplicate orders");
assert.equal(db.prepare("SELECT COUNT(*) total FROM order_items WHERE order_id='order-1'").get().total,2,"restoring must not duplicate order items");
assert.equal(db.prepare("SELECT COUNT(*) total FROM archived_accounts WHERE original_user_id='owner-1'").get().total,1,"restoring must not write a second snapshot");

/* 4. Restore is idempotent: a second call changes nothing and says why. */
const again=await moderate("owner-1","restore");
assert.equal(again.status,409,"restoring an account that is not archived must be rejected");
const againError=(await again.json()).error;
assert.match(againError,/مش موقوف/,"the rejection must say the account is not stopped");
assert.match(againError,/\p{Script=Arabic}/u,"the rejection is Arabic, the language the console speaks");
assert.equal(store("store-1").status,"active","a repeated restore must not change the store");
assert.equal(db.prepare("SELECT is_active FROM users WHERE id='owner-1'").get().is_active,1);

/* 5. Restoring a customer who is working normally fails cleanly. */
const notArchived=await moderate("owner-3","restore");
assert.equal(notArchived.status,409,"restoring a customer who is working normally must fail cleanly");
assert.equal(store("store-3").status,"active","a rejected restore must not touch the store");

/* 6. A store that was only temporarily paused is offline while paused, and archiving must
   leave it offline for good: a pause window would let it reactivate itself while its owner
   is still archived. */
assert.equal(await getPublicStore(env,"paused-store"),null,"a temporarily paused store is offline while its pause runs");
assert.equal((await moderate("owner-2","archive")).status,200,"archiving a temporarily paused store must succeed");
assert.equal(store("store-2").status,"suspended","an archived paused store stays suspended");
assert.equal(store("store-2").subscription_pause_until,null,"the archive must clear the pause window, otherwise the storefront reactivates itself when the pause expires");
assert.equal(await getPublicStore(env,"paused-store"),null,"an archived paused store must never come back online on its own");

/* 7. Re-archiving after a restore works, so the archive log does not block a second archive. */
const reArchived=await moderate("owner-1","archive");
assert.equal(reArchived.status,200,"a restored customer must be archivable again");
assert.equal(store("store-1").status,"suspended","re-archiving must suspend the store again");
assert.equal(await getPublicStore(env,"baynzo-test-owner"),null,"re-archiving must take the storefront offline again");
const duplicate=await moderate("owner-1","archive");
assert.equal(duplicate.status,409,"archiving an already archived customer must be rejected");

console.log("Archive suspends the store and takes the storefront offline for good; restore brings it back active without duplicating rows; restore is idempotent; the archived list is admin-only.");

/* One screen for every stopped account, and one restore that returns each of them.
 *
 * A merchant can be stopped four ways: archived, banned, suspended by an admin, or paused
 * temporarily. The admin panel used to show these in different places (or nowhere), and
 * there was no way back for a suspended or paused account. This test checks the unified
 * list labels each state with its date, actor and reason, and that restore returns all
 * four to normal working order, is idempotent, and refuses an account that is not stopped.
 */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { onRequestGet as stoppedList } from "../functions/api/admin/stopped-accounts.js";
import { onRequestPatch } from "../functions/api/admin/users/[id].js";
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
`);
const future = Date.now() + 200 * 24 * 60 * 60 * 1000;
const people = [
  { id: "owner-archived", email: "archived@example.test", store: "store-archived", slug: "archived-store", state: "archived" },
  { id: "owner-banned", email: "banned@example.test", store: "store-banned", slug: "banned-store", state: "banned" },
  { id: "owner-suspended", email: "suspended@example.test", store: "store-suspended", slug: "suspended-store", state: "suspended" },
  { id: "owner-paused", email: "paused@example.test", store: "store-paused", slug: "paused-store", state: "paused" },
  { id: "owner-fine", email: "fine@example.test", store: "store-fine", slug: "fine-store", state: "active" }
];
for (const person of people) {
  db.prepare("INSERT INTO users(id,name,email,is_active) VALUES(?,?,?,1)").run(person.id, person.id, person.email);
  db.prepare("INSERT INTO stores(id,owner_id,name,slug,status,plan,subscription_started_at,subscription_ends_at) VALUES(?,?,?,?,?,?,?,?)").run(person.store, person.id, person.store, person.slug, person.state === "active" ? "active" : "suspended", "free", 1, future);
  db.prepare("INSERT INTO products(id,store_id,name) VALUES(?,?,?)").run("product-" + person.id, person.store, "Product " + person.id);
}
db.prepare("UPDATE users SET is_active=0 WHERE id='owner-archived'").run();
db.prepare("INSERT INTO customer_account_archive_state(user_id,archived_by) VALUES('owner-archived','archiver@example.test')").run();
db.prepare("INSERT INTO archived_accounts(id,original_user_id,original_store_id,owner_name,owner_email,snapshot_json,deleted_by) VALUES('archive-1','owner-archived','store-archived','Archived Owner','archived@example.test',?, 'archiver@example.test')").run(JSON.stringify({ products: [{ id: "product-owner-archived" }], orders: [], order_items: [], subscription_invoices: [{ id: "invoice-1" }] }));
db.prepare("UPDATE stores SET suspension_reason='account_archived',suspended_at=?,suspended_by='archiver@example.test' WHERE id='store-archived'").run(Date.now());
db.prepare("UPDATE users SET is_active=0 WHERE id='owner-banned'").run();
db.prepare("INSERT INTO account_bans(user_id,reason,expires_at,created_by) VALUES('owner-banned','Chargeback fraud',NULL,'banner@example.test')").run();
db.prepare("UPDATE stores SET suspension_reason='account_banned',suspended_at=?,suspended_by='banner@example.test' WHERE id='store-banned'").run(Date.now());
db.prepare("UPDATE stores SET suspension_reason='Payment dispute under review',suspended_at=?,suspended_by='reviewer@example.test' WHERE id='store-suspended'").run(Date.now());
const pauseStart = Date.now() - 2 * 24 * 60 * 60 * 1000;
db.prepare("UPDATE stores SET subscription_paused_at=?,subscription_pause_until=?,suspended_at=?,suspended_by='pauser@example.test' WHERE id='store-paused'").run(pauseStart, future, pauseStart);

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
const request=(path,body,cookie=true)=>new Request("https://baynzo.test"+path,{method:body?"PATCH":"GET",headers:cookie?{Cookie:"mashro3_admin="+adminToken,"Content-Type":"application/json"}:{"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined});
const restore=userId=>onRequestPatch({request:request("/api/admin/users/"+userId,{action:"restore"}),env,params:{id:userId}});
const store=id=>db.prepare("SELECT * FROM stores WHERE id=?").get(id);

/* The list is admin-only. */
assert.equal((await stoppedList({request:request("/api/admin/stopped-accounts",null,false),env})).status,401,"the stopped account list must refuse anonymous callers");
const listed=await (await stoppedList({request:request("/api/admin/stopped-accounts"),env})).json();
assert.equal(listed.accounts.length,4,"the list must show every stopped account and only those");
const byEmail=Object.fromEntries(listed.accounts.map(row=>[row.owner_email,row]));
assert.equal(byEmail["archived@example.test"].state,"archived");
assert.equal(byEmail["banned@example.test"].state,"banned");
assert.equal(byEmail["suspended@example.test"].state,"suspended");
assert.equal(byEmail["paused@example.test"].state,"paused");
assert.equal(byEmail["fine@example.test"],undefined,"a working account must not appear");
assert.equal(byEmail["archived@example.test"].products_count,1,"an archived row must report what the snapshot kept");
assert.equal(byEmail["archived@example.test"].invoices_count,1);
assert.equal(byEmail["archived@example.test"].stopped_by,"archiver@example.test","an archived row must name who archived it");
assert.ok(byEmail["archived@example.test"].stopped_at,"an archived row must carry the date it was archived");
assert.equal(byEmail["banned@example.test"].reason,"Chargeback fraud","a banned row must carry the ban reason");
assert.equal(byEmail["banned@example.test"].stopped_by,"banner@example.test","a banned row must name who banned it");
assert.equal(byEmail["suspended@example.test"].reason,"Payment dispute under review","a suspended row must carry the admin's reason");
assert.equal(byEmail["suspended@example.test"].stopped_by,"reviewer@example.test");
assert.equal(byEmail["paused@example.test"].reason,"paused","a paused row must say it is paused");
assert.equal(listed.counts.archived,1);
assert.equal(listed.counts.banned,1);
assert.equal(listed.counts.suspended,1);
assert.equal(listed.counts.paused,1);

/* Archived: restore clears the marker, the owner signs in and the storefront sells again. */
const archived=await (await restore("owner-archived")).json();
assert.equal(archived.previous_state,"archived");
assert.equal(db.prepare("SELECT COUNT(*) total FROM customer_account_archive_state WHERE user_id='owner-archived'").get().total,0);
assert.equal(db.prepare("SELECT is_active FROM users WHERE id='owner-archived'").get().is_active,1);
assert.equal(store("store-archived").status,"active");
assert.ok(await getPublicStore(env,"archived-store"),"an archived storefront must serve again after restore");

/* Banned: restore clears the ban, the owner signs in and the storefront sells again. */
const banned=await (await restore("owner-banned")).json();
assert.equal(banned.previous_state,"banned");
assert.equal(db.prepare("SELECT COUNT(*) total FROM account_bans WHERE user_id='owner-banned'").get().total,0,"restore must clear the ban");
assert.equal(db.prepare("SELECT is_active FROM users WHERE id='owner-banned'").get().is_active,1);
assert.equal(store("store-banned").status,"active","restoring a banned account must reopen its storefront");
assert.ok(await getPublicStore(env,"banned-store"));

/* Suspended by an admin: restore reopens the store and keeps the subscription dates. */
const suspendedBefore=store("store-suspended").subscription_ends_at;
const suspended=await (await restore("owner-suspended")).json();
assert.equal(suspended.previous_state,"suspended");
assert.equal(store("store-suspended").status,"active","restoring a suspended store must set it active");
assert.equal(store("store-suspended").suspension_reason,"","restoring must clear the suspension reason");
assert.equal(store("store-suspended").subscription_ends_at,suspendedBefore,"restoring a suspension must not move the subscription dates");
assert.ok(await getPublicStore(env,"suspended-store"));

/* Paused: restore clears both pause columns and gives the paused time back. */
const pausedBefore=store("store-paused").subscription_ends_at;
const paused=await (await restore("owner-paused")).json();
assert.equal(paused.previous_state,"paused");
assert.equal(store("store-paused").status,"active");
assert.equal(store("store-paused").subscription_paused_at,null,"restoring a pause must clear the pause start");
assert.equal(store("store-paused").subscription_pause_until,null,"restoring a pause must clear the pause end");
assert.ok(store("store-paused").subscription_ends_at>pausedBefore,"restoring a pause early must return the paused time to the subscription");
assert.ok(await getPublicStore(env,"paused-store"));

/* Idempotent: restoring a working account changes nothing and says why. */
const again=await restore("owner-suspended");
assert.equal(again.status,409,"restoring an account that is not stopped must be rejected");
const againError=(await again.json()).error;
assert.match(againError,/مش موقوف/,"the rejection must say the account is not stopped");
assert.match(againError,/\p{Script=Arabic}/u,"the rejection is Arabic, the language the console speaks");
assert.equal(store("store-suspended").status,"active","a rejected restore must not change the store");
const working=await restore("owner-fine");
assert.equal(working.status,409,"restoring a working account must fail cleanly");
assert.equal(store("store-fine").status,"active");
assert.equal(db.prepare("SELECT is_active FROM users WHERE id='owner-fine'").get().is_active,1);

/* The list empties out once every account is working again. */
const after=await (await stoppedList({request:request("/api/admin/stopped-accounts"),env})).json();
assert.equal(after.accounts.length,0,"the list must be empty once every account is restored");

console.log("Stopped accounts list archived, banned, suspended and paused states with date, actor and reason; restore returns all four, is idempotent, and refuses working accounts.");

/* Lifting a ban has to reopen the store, not only the sign-in.
 *
 * A ban closes the storefront (status='suspended', suspension_reason='account_banned') as well
 * as the account. Approving a ban appeal used to restore the user row and leave the store
 * suspended, so a merchant who was cleared came back to "Store subscription is inactive" (403)
 * on support, notifications, campaigns and export. This test drives the real appeal handler and
 * the real unban action, then asks getStore - the gate those endpoints use - whether the store
 * is usable again.
 */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { onRequestPatch as reviewAppeal } from "../functions/api/admin/ban-appeals/[id].js";
import { onRequestPatch as customerAction } from "../functions/api/admin/users/[id].js";
import { getStore } from "../functions/api/_lib.js";

const db = new DatabaseSync(":memory:");
db.exec(`
CREATE TABLE admin_accounts(id TEXT PRIMARY KEY,email TEXT);
CREATE TABLE admin_sessions(token_hash TEXT PRIMARY KEY,expires_at INTEGER);
CREATE TABLE admin_devices(token_hash TEXT PRIMARY KEY,last_seen_at TEXT);
CREATE TABLE admin_audit_logs(id TEXT PRIMARY KEY,actor_email TEXT,action TEXT,entity_type TEXT,entity_id TEXT,details_json TEXT);
CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT,is_active INTEGER DEFAULT 1);
CREATE TABLE sessions(id_hash TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER);
CREATE TABLE account_bans(user_id TEXT PRIMARY KEY,reason TEXT,expires_at INTEGER,created_by TEXT DEFAULT 'platform-admin',created_at TEXT DEFAULT CURRENT_TIMESTAMP,updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE account_ban_appeals(id TEXT PRIMARY KEY,user_id TEXT,email TEXT,message TEXT,status TEXT DEFAULT 'pending',admin_note TEXT DEFAULT '',reviewed_by TEXT DEFAULT '',reviewed_at TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE stores(id TEXT PRIMARY KEY,owner_id TEXT,name TEXT,slug TEXT,status TEXT NOT NULL DEFAULT 'active',plan TEXT NOT NULL DEFAULT 'free',subscription_started_at INTEGER,subscription_ends_at INTEGER,monthly_price_egp INTEGER NOT NULL DEFAULT 0,subscription_paused_at INTEGER,subscription_pause_until INTEGER,suspension_reason TEXT NOT NULL DEFAULT '',suspended_at INTEGER,suspended_by TEXT NOT NULL DEFAULT '',created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE customer_notifications(id TEXT PRIMARY KEY,user_id TEXT,store_id TEXT,kind TEXT,title TEXT,message TEXT,entity_id TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
INSERT INTO admin_accounts(id,email) VALUES('primary','admin@example.test');
`);

const future = Date.now() + 200 * 24 * 60 * 60 * 1000;
const past = Date.now() - 40 * 24 * 60 * 60 * 1000;
const people = [
  { id: "owner-free", email: "free@example.test", store: "store-free", ends: null },
  { id: "owner-paid", email: "paid@example.test", store: "store-paid", ends: future },
  { id: "owner-expired", email: "expired@example.test", store: "store-expired", ends: past }
];
for (const person of people) {
  db.prepare("INSERT INTO users(id,name,email,is_active) VALUES(?,?,?,0)").run(person.id, person.id, person.email);
  db.prepare("INSERT INTO stores(id,owner_id,name,slug,status,plan,subscription_started_at,subscription_ends_at,suspension_reason,suspended_at,suspended_by) VALUES(?,?,?,?,?,?,?,?,?,?,?)").run(person.store, person.id, person.store, person.store, "suspended", person.ends ? "starter" : "free", Date.now() - 1000, person.ends, "account_banned", Date.now(), "banner@example.test");
  db.prepare("INSERT INTO account_bans(user_id,reason,expires_at,created_by) VALUES(?,?,?,?)").run(person.id, "Chargeback fraud", null, "banner@example.test");
  db.prepare("INSERT INTO account_ban_appeals(id,user_id,email,message,status) VALUES(?,?,?,?,'pending')").run("appeal-" + person.id, person.id, person.email, "Please review");
}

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
const request=body=>new Request("https://baynzo.test/api/admin",{method:"PATCH",headers:{Cookie:"mashro3_admin="+adminToken,"Content-Type":"application/json"},body:JSON.stringify(body)});
const storeRow=id=>db.prepare("SELECT * FROM stores WHERE id=?").get(id);

/* An approved appeal clears the ban and reopens the store the ban closed. */
const approved=await (await reviewAppeal({request:request({status:"approved",admin_note:"Cleared on review"}),env,params:{id:"appeal-owner-free"}})).json();
assert.equal(approved.status,"approved");
assert.equal(approved.store_status,"active","an approved appeal must report the store as active again");
assert.equal(db.prepare("SELECT COUNT(*) total FROM account_bans WHERE user_id='owner-free'").get().total,0,"the ban row must be gone");
assert.equal(db.prepare("SELECT is_active FROM users WHERE id='owner-free'").get().is_active,1,"the owner must be able to sign in");
const freeStore=storeRow("store-free");
assert.equal(freeStore.status,"active","the storefront must reopen with the account");
assert.equal(freeStore.suspension_reason,"","the ban reason must not linger on the store");
assert.equal(freeStore.suspended_at,null);
assert.ok(await getStore(env,"owner-free"),"getStore must return the store, which is what support, notifications, campaigns and export check");

/* A paid store that still has cover comes back the same way. */
const paid=await (await reviewAppeal({request:request({status:"approved"}),env,params:{id:"appeal-owner-paid"}})).json();
assert.equal(paid.store_status,"active");
assert.ok(await getStore(env,"owner-paid"),"a store with a live paid period must be usable after an approved appeal");

/* A paid store whose period already ran out stays closed, and the answer says why. */
const expired=await (await reviewAppeal({request:request({status:"approved"}),env,params:{id:"appeal-owner-expired"}})).json();
assert.equal(expired.store_status,"suspended","an expired subscription must not be revived by lifting a ban");
assert.equal(storeRow("store-expired").suspension_reason,"subscription_expired");
assert.equal(await getStore(env,"owner-expired"),null,"an expired store must stay closed until it is renewed");
assert.equal(db.prepare("SELECT is_active FROM users WHERE id='owner-expired'").get().is_active,1,"the owner may still sign in to renew");

/* A rejected appeal changes nothing: the store stays closed and the ban stays on record. */
db.prepare("UPDATE users SET is_active=0 WHERE id='owner-free'").run();
db.prepare("UPDATE stores SET status='suspended',suspension_reason='account_banned',suspended_at=?,suspended_by='banner@example.test' WHERE id='store-free'").run(Date.now());
db.prepare("INSERT INTO account_bans(user_id,reason,expires_at,created_by) VALUES('owner-free','Chargeback fraud',NULL,'banner@example.test')").run();
db.prepare("UPDATE account_ban_appeals SET status='pending',admin_note='',reviewed_by='',reviewed_at=NULL WHERE id='appeal-owner-free'").run();
const rejected=await (await reviewAppeal({request:request({status:"rejected",admin_note:"Not enough evidence"}),env,params:{id:"appeal-owner-free"}})).json();
assert.equal(rejected.status,"rejected");
assert.equal(rejected.store_status,null,"a rejected appeal must not report a store change");
assert.equal(storeRow("store-free").status,"suspended","a rejected appeal must leave the storefront closed");
assert.equal(await getStore(env,"owner-free"),null);

/* The admin unban action uses the same rule: the store comes back with the account. */
db.prepare("UPDATE users SET is_active=1 WHERE id='owner-free'").run();
const unbanned=await (await customerAction({request:request({action:"unban"}),env,params:{id:"owner-free"}})).json();
assert.equal(unbanned.banned,false);
assert.equal(unbanned.store_status,"active","the admin unban action must reopen the store too");
assert.equal(storeRow("store-free").status,"active");
assert.ok(await getStore(env,"owner-free"),"the merchant must be able to open their dashboard after an unban");

/* Every decision is on the audit trail with the store it changed. */
const audit=db.prepare("SELECT details_json FROM admin_audit_logs WHERE action='ban_appeal_reviewed' AND entity_id='appeal-owner-free' AND details_json LIKE '%store-free%' ORDER BY rowid DESC LIMIT 1").get();
assert.ok(audit,"an appeal review must be audited");
assert.equal(JSON.parse(audit.details_json).store_id,"store-free","the audit entry must name the store it reopened");

console.log("PASS: an approved ban appeal and an admin unban reopen the storefront, an expired subscription stays closed, and a rejected appeal changes nothing");

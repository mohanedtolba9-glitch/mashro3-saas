/* Synthetic payment-test stores must be removable, and nothing else may be.
 *
 * Every "create test payment request" run leaves a real merchant, store, plan intent and
 * change request behind, so repeated checks pile up stores that look like customers. This
 * test checks the cleanup endpoint needs the confirmation word, removes only the synthetic
 * test identity, and leaves a real merchant untouched.
 */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { onRequestDelete } from "../functions/api/admin/plan-requests/test.js";

const db = new DatabaseSync(":memory:");
db.exec("PRAGMA foreign_keys=ON");
db.exec(`
CREATE TABLE admin_accounts(id TEXT PRIMARY KEY,email TEXT);
CREATE TABLE admin_sessions(token_hash TEXT PRIMARY KEY,expires_at INTEGER);
CREATE TABLE admin_devices(token_hash TEXT PRIMARY KEY,last_seen_at TEXT);
CREATE TABLE admin_audit_logs(id TEXT PRIMARY KEY,actor_email TEXT,action TEXT,entity_type TEXT,entity_id TEXT,details_json TEXT);
CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT,is_active INTEGER DEFAULT 1);
CREATE TABLE sessions(id_hash TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER);
CREATE TABLE stores(id TEXT PRIMARY KEY,owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,name TEXT,slug TEXT,status TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE plan_change_requests(id TEXT PRIMARY KEY,owner_id TEXT REFERENCES users(id) ON DELETE CASCADE);
CREATE TABLE plan_payment_intents(id TEXT PRIMARY KEY,owner_id TEXT REFERENCES users(id) ON DELETE CASCADE);
CREATE TABLE archived_accounts(id TEXT PRIMARY KEY,original_user_id TEXT);
CREATE TABLE customer_account_archive_state(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE);
INSERT INTO admin_accounts(id,email) VALUES('primary','admin@example.test');
INSERT INTO users(id,name,email) VALUES('test-1','BAYNZO Payment Test','payment-test-aaaa1111@example.invalid');
INSERT INTO stores(id,owner_id,name,slug) VALUES('store-test-1','test-1','BAYNZO TEST · aaaa1111','baynzo-payment-test-aaaa1111');
INSERT INTO plan_payment_intents(id,owner_id) VALUES('intent-1','test-1');
INSERT INTO plan_change_requests(id,owner_id) VALUES('request-1','test-1');
INSERT INTO users(id,name,email) VALUES('test-2','BAYNZO Payment Test','payment-test-bbbb2222@example.invalid');
INSERT INTO stores(id,owner_id,name,slug) VALUES('store-test-2','test-2','BAYNZO TEST · bbbb2222','baynzo-payment-test-bbbb2222');
INSERT INTO users(id,name,email) VALUES('real-1','Real Merchant','owner@realshop.example');
INSERT INTO stores(id,owner_id,name,slug) VALUES('store-real','real-1','Real Store','real-store');
INSERT INTO users(id,name,email) VALUES('real-2','Test Shop Owner','payments@realshop.example');
INSERT INTO stores(id,owner_id,name,slug) VALUES('store-real-2','real-2','BAYNZO TESTER Store','baynzo-tester-store');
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
const call=(url,cookie=true)=>onRequestDelete({request:new Request(url,{method:"DELETE",headers:cookie?{Cookie:"mashro3_admin="+token}:{}}),env});

/* Admin-only. */
assert.equal((await call("https://baynzo.test/api/admin/plan-requests/test?confirm=BAYNZO_TEST_CLEANUP",false)).status,401,"cleanup must be admin-only");

/* No confirmation, no deletion. */
assert.equal((await call("https://baynzo.test/api/admin/plan-requests/test")).status,409,"cleanup without the confirmation word must be refused");
assert.ok(db.prepare("SELECT id FROM users WHERE id='test-1'").get(),"a refused cleanup must delete nothing");

/* With the confirmation it removes exactly the synthetic test stores. */
const result=await (await call("https://baynzo.test/api/admin/plan-requests/test?confirm=BAYNZO_TEST_CLEANUP")).json();
assert.equal(result.removed,2,"cleanup must remove both synthetic test stores");
assert.equal(db.prepare("SELECT COUNT(*) total FROM users WHERE id IN ('test-1','test-2')").get().total,0,"test merchants must be gone");
assert.equal(db.prepare("SELECT COUNT(*) total FROM stores WHERE id IN ('store-test-1','store-test-2')").get().total,0,"test stores must be gone");
assert.equal(db.prepare("SELECT COUNT(*) total FROM plan_payment_intents WHERE owner_id='test-1'").get().total,0,"test payment intents must be gone");
assert.equal(db.prepare("SELECT COUNT(*) total FROM plan_change_requests WHERE owner_id='test-1'").get().total,0,"test change requests must be gone");
assert.ok(db.prepare("SELECT id FROM stores WHERE id='store-real'").get(),"a real merchant must survive cleanup");
assert.ok(db.prepare("SELECT id FROM stores WHERE id='store-real-2'").get(),"a store merely named like a test store must survive cleanup");
assert.ok(db.prepare("SELECT id FROM users WHERE id='real-2'").get());

console.log("Test-store cleanup is admin-only, refuses without the confirmation word, removes only the synthetic payment-test identity, and leaves real merchants alone.");

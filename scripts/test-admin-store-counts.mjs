import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { onRequestGet as insightsGet } from "../functions/api/admin/insights.js";
import { onRequestGet as segmentsGet } from "../functions/api/admin/segments.js";

const db=new DatabaseSync(":memory:");
db.exec(`
CREATE TABLE admin_accounts(id TEXT PRIMARY KEY,email TEXT);
CREATE TABLE admin_sessions(token_hash TEXT PRIMARY KEY,expires_at INTEGER);
CREATE TABLE admin_devices(token_hash TEXT PRIMARY KEY,last_seen_at TEXT);
CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT,is_active INTEGER DEFAULT 1);
CREATE TABLE stores(id TEXT PRIMARY KEY,owner_id TEXT,name TEXT,slug TEXT,plan TEXT,status TEXT,subscription_cycle TEXT,subscription_ends_at INTEGER,monthly_price_egp INTEGER,subscription_amount_egp INTEGER,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE customer_account_archive_state(user_id TEXT PRIMARY KEY,archived_at TEXT);
CREATE TABLE products(id TEXT PRIMARY KEY,store_id TEXT,active INTEGER);
CREATE TABLE orders(id TEXT PRIMARY KEY,store_id TEXT,total INTEGER,payment_status TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,track_token TEXT NOT NULL DEFAULT '',updated_at TEXT,customer_phone_confirmed INTEGER NOT NULL DEFAULT 0);
CREATE TABLE support_tickets(id TEXT PRIMARY KEY,store_id TEXT,owner_id TEXT,status TEXT,priority TEXT,subject TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE support_messages(id TEXT PRIMARY KEY,ticket_id TEXT,sender_type TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
INSERT INTO admin_accounts(id,email) VALUES('primary','admin@example.test');
INSERT INTO users(id,name,email) VALUES('owner-live','Live Owner','live@example.test');
INSERT INTO stores(id,owner_id,name,slug,plan,status,subscription_ends_at) VALUES('store-live','owner-live','Live Store','live-store','pro','active',9999999999999);
`);
for(let n=1;n<=3;n++){
 db.prepare("INSERT INTO users(id,name,email) VALUES(?,?,?)").run("archived-owner-"+n,"Archived "+n,"archived"+n+"@example.test");
 db.prepare("INSERT INTO stores(id,owner_id,name,slug,plan,status,subscription_ends_at) VALUES(?,?,?,?,?,?,?)").run("archived-store-"+n,"archived-owner-"+n,"Archived Store "+n,"archived-store-"+n,"pro","active",9999999999999);
 db.prepare("INSERT INTO customer_account_archive_state(user_id,archived_at) VALUES(?,CURRENT_TIMESTAMP)").run("archived-owner-"+n);
}
class Statement{
 constructor(sql){this.sql=sql;this.args=[]}
 bind(...args){this.args=args;return this}
 first(){return db.prepare(this.sql).get(...this.args)||null}
 all(){return {results:db.prepare(this.sql).all(...this.args)}}
 async run(){const result=db.prepare(this.sql).run(...this.args);return {meta:{changes:Number(result.changes)}}}
}
const DB={prepare(sql){return new Statement(sql)},async batch(items){const results=[];for(const item of items)results.push(await item.run());return results}};
const env={DB};
const token="admin-session-token",hash=async value=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)))].map(x=>x.toString(16).padStart(2,"0")).join("");
db.prepare("INSERT INTO admin_sessions(token_hash,expires_at) VALUES(?,?)").run(await hash(token),Date.now()+3600000);
db.prepare("INSERT INTO admin_devices(token_hash) VALUES(?)").run(await hash(token));
const request=new Request("https://baynzo.test/api/admin/insights",{headers:{Cookie:"mashro3_admin="+token}});
const insights=await (await insightsGet({request,env})).json();
assert.equal(insights.summary.stores,1,"insights must count active, non-archived store records only");
assert.equal(insights.summary.active,1,"archived owners must not inflate active store count");
const segments=await (await segmentsGet({request:new Request("https://baynzo.test/api/admin/segments?segment=all_active",{headers:{Cookie:"mashro3_admin="+token}}),env})).json();
assert.equal(segments.segments.all_active.count,1,"all-active segment count must exclude archived owners");
assert.equal(segments.stores.length,1);
console.log("Admin insights and segment counts exclude archived owner accounts.");

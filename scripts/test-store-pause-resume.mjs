/* Pause, resume, activation and plan changes must tell the truth.
 *
 * Pausing a store left no way to cancel it, and "Activate" set status='active' while the
 * pause window was still in the future, so getPublicStore kept returning 404 behind a green
 * active pill. A plan change also wiped the merchant's theme, handed out a fresh month and
 * reactivated a suspended store. This test pins all four behaviours.
 */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { onRequestPatch as updateStore } from "../functions/api/admin/[id].js";
import { getPublicStore } from "../functions/api/_lib.js";

const db = new DatabaseSync(":memory:");
db.exec(`
CREATE TABLE admin_accounts(id TEXT PRIMARY KEY,email TEXT);
CREATE TABLE admin_sessions(token_hash TEXT PRIMARY KEY,expires_at INTEGER);
CREATE TABLE admin_devices(token_hash TEXT PRIMARY KEY,last_seen_at TEXT);
CREATE TABLE admin_audit_logs(id TEXT PRIMARY KEY,actor_email TEXT,action TEXT,entity_type TEXT,entity_id TEXT,details_json TEXT);
CREATE TABLE sessions(id_hash TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER);
CREATE TABLE plans(code TEXT PRIMARY KEY,name TEXT,is_active INTEGER,monthly_price INTEGER);
CREATE TABLE stores(id TEXT PRIMARY KEY,owner_id TEXT,name TEXT,slug TEXT,status TEXT,plan TEXT,theme_id TEXT DEFAULT 'classic-white',monthly_price_egp INTEGER,subscription_cycle TEXT,subscription_amount_egp INTEGER,subscription_started_at INTEGER,subscription_ends_at INTEGER,subscription_paused_at INTEGER,subscription_pause_until INTEGER,suspension_reason TEXT NOT NULL DEFAULT '',suspended_at INTEGER,suspended_by TEXT NOT NULL DEFAULT '',telegram_chat_id TEXT DEFAULT '',created_at TEXT DEFAULT CURRENT_TIMESTAMP);
INSERT INTO admin_accounts(id,email) VALUES('primary','admin@example.test');
INSERT INTO plans(code,name,is_active,monthly_price) VALUES('free','Trial',1,99),('starter','Starter',1,199),('pro','Pro',1,349),('business','Business',1,699);
`);
const day=24*60*60*1000;
const endsAt=Date.now()+10*day;
db.prepare("INSERT INTO stores(id,owner_id,name,slug,status,plan,theme_id,monthly_price_egp,subscription_cycle,subscription_amount_egp,subscription_started_at,subscription_ends_at) VALUES('store-1','owner-1','Store','store-1','active','pro','royal-gold',349,'monthly',349,?,?)").run(Date.now(),endsAt);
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
const patch=body=>updateStore({request:new Request("https://baynzo.test/api/admin/store-1",{method:"PATCH",headers:{Cookie:"mashro3_admin="+token,"Content-Type":"application/json"},body:JSON.stringify(body)}),env,params:{id:"store-1"}});

/* Pausing closes the storefront and records who paused it. */
assert.equal((await patch({pause_days:7})).status,200);
assert.equal(store().status,"suspended");
assert.ok(store().subscription_pause_until>Date.now()+6*day,"a pause must set a pause window");
assert.equal(store().suspended_by,"admin@example.test","a pause must record who paused the store");
assert.equal(await getPublicStore(env,"store-1"),null,"a paused storefront must stop serving");

/* Activating while a pause is pending must clear the pause, or the storefront stays dark. */
assert.equal((await patch({status:"active"})).status,200);
assert.equal(store().status,"active","activating a paused store must set it active");
assert.equal(store().subscription_pause_until,null,"activating must clear the pending pause window");
assert.equal(store().subscription_paused_at,null,"activating must clear the pause start");
assert.ok(await getPublicStore(env,"store-1"),"an activated store must actually serve again");

/* Resume now: clears both pause columns and returns the paused time to the subscription. */
const pausedAt=Date.now()-2*day;
db.prepare("UPDATE stores SET status='suspended',subscription_paused_at=?,subscription_pause_until=? WHERE id='store-1'").run(pausedAt,Date.now()+5*day);
const beforeResume=store().subscription_ends_at;
assert.equal((await patch({resume:true})).status,200);
assert.equal(store().status,"active","resuming must set the store active");
assert.equal(store().subscription_pause_until,null,"resuming must clear the pause window");
assert.equal(store().subscription_paused_at,null,"resuming must clear the pause start");
const extended=store().subscription_ends_at-beforeResume;
assert.ok(extended>1.9*day&&extended<2.1*day,"resuming early must return the paused time to the subscription, got "+extended+"ms");
assert.ok(await getPublicStore(env,"store-1"));
const noPause=await patch({resume:true});
assert.equal(noPause.status,409,"resuming a store that is not paused must be refused cleanly");

/* A plan change keeps the theme, the dates and the status. */
db.prepare("UPDATE stores SET status='suspended',theme_id='royal-gold',subscription_ends_at=?,subscription_started_at=? WHERE id='store-1'").run(endsAt,endsAt-30*day);
assert.equal((await patch({plan:"business"})).status,200);
assert.equal(store().theme_id,"royal-gold","a plan change must keep a theme the new plan allows");
assert.equal(store().subscription_ends_at,endsAt,"a plan change must not move the subscription end date");
assert.equal(store().subscription_started_at,endsAt-30*day,"a plan change must not restart the subscription");
assert.equal(store().status,"suspended","a plan change must not reactivate a suspended store");
assert.equal(Number(store().monthly_price_egp),699,"a plan change must update what the merchant pays");

/* Downgrading below the theme's tier falls back to the plan's own theme. */
assert.equal((await patch({plan:"free"})).status,200);
assert.equal(store().theme_id,"classic-white","a downgrade must not leave a theme the new plan does not allow");
assert.equal(store().subscription_ends_at,endsAt,"a downgrade must not move the subscription end date");
assert.equal(store().status,"suspended");

console.log("Pause records who paused; activate clears the pending pause so the storefront really serves; resume returns the paused time; a plan change keeps theme, dates and status.");

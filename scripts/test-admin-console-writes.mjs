/* Every write the admin console sends must be handled, and must change what it claims.
 *
 * The console and the API drifted apart one action at a time, and each drift looked the
 * same from the owner's chair: the dialog closed, the screen refreshed, and nothing had
 * changed. These assertions drive each handler with the exact method and body the console
 * sends (native-app/lib/screens/*.dart) and then check the database and the storefront.
 */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { onRequestPatch as moderateUser } from "../functions/api/admin/users/[id].js";
import { onRequestPost as restoreStore } from "../functions/api/admin/archived-accounts/[id]/restore.js";
import { onRequestGet as stoppedAccounts } from "../functions/api/admin/stopped-accounts.js";
import { onRequestPost as recordExpense } from "../functions/api/admin/finance.js";
import { onRequestPatch as decidePayment } from "../functions/api/admin/plan-payments/[id].js";
import { onRequestPatch as patchTicket } from "../functions/api/admin/support/[id].js";
import { onRequestGet as readRules, onRequestPatch as saveRule } from "../functions/api/admin/automation-rules.js";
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
CREATE TABLE orders(id TEXT PRIMARY KEY,store_id TEXT,total INTEGER,status TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE archived_accounts(id TEXT PRIMARY KEY,original_user_id TEXT NOT NULL,original_store_id TEXT NOT NULL DEFAULT '',owner_name TEXT NOT NULL DEFAULT '',owner_email TEXT NOT NULL,snapshot_json TEXT NOT NULL,deleted_by TEXT NOT NULL,deleted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE customer_account_archive_state(user_id TEXT PRIMARY KEY,archived_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,archived_by TEXT NOT NULL DEFAULT '');
CREATE TABLE support_tickets(id TEXT PRIMARY KEY,store_id TEXT,owner_id TEXT,subject TEXT,status TEXT DEFAULT 'open',priority TEXT DEFAULT 'normal',created_at TEXT DEFAULT CURRENT_TIMESTAMP,updated_at TEXT);
CREATE TABLE support_ticket_blocks(ticket_id TEXT PRIMARY KEY,reason TEXT,blocked_by TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE support_messages(id TEXT PRIMARY KEY,ticket_id TEXT,sender_type TEXT,sender_id TEXT,message TEXT,reply_to_id TEXT,read_at TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE support_ticket_trash(ticket_id TEXT PRIMARY KEY,deleted_by TEXT,reason TEXT,deleted_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE support_ticket_preferences(ticket_id TEXT,actor_id TEXT,actor_type TEXT,is_pinned INTEGER,is_muted INTEGER,is_archived INTEGER,updated_at TEXT,PRIMARY KEY(ticket_id,actor_id,actor_type));
CREATE TABLE platform_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT,updated_at TEXT);
CREATE TABLE automation_events(id TEXT PRIMARY KEY,rule_key TEXT,entity_type TEXT,entity_id TEXT,status TEXT,details_json TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE platform_expenses(id TEXT PRIMARY KEY,amount_egp INTEGER,category TEXT,description TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE plan_payment_intents(id TEXT PRIMARY KEY,store_id TEXT,owner_id TEXT,current_plan TEXT,requested_plan TEXT,amount_egp INTEGER,reported_amount_egp INTEGER,stage TEXT);
CREATE TABLE customer_notifications(id TEXT PRIMARY KEY,store_id TEXT,kind TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
INSERT INTO admin_accounts(id,email) VALUES('primary','admin@example.test');
INSERT INTO users(id,name,email,is_active) VALUES('owner-1','Merchant','merchant@example.test',1);
INSERT INTO stores(id,owner_id,name,slug,status,plan,subscription_started_at,subscription_ends_at) VALUES('store-1','owner-1','Merchant Store','merchant-store','active','free',1,9999999999999);
INSERT INTO products(id,store_id,name) VALUES('product-1','store-1','Product one');
INSERT INTO sessions(id_hash,user_id,expires_at) VALUES('session-hash','owner-1',9999999999999);
INSERT INTO support_tickets(id,store_id,owner_id,subject) VALUES('ticket-1','store-1','owner-1','Where is my order');
`);
class Statement {
 constructor(sql){this.sql=sql;this.args=[]}
 bind(...args){this.args=args;return this}
 first(){return db.prepare(this.sql).get(...this.args)||null}
 async all(){return {results:db.prepare(this.sql).all(...this.args)}}
 async run(){const result=db.prepare(this.sql).run(...this.args);return {meta:{changes:Number(result.changes)}}}
}
const DB={prepare(sql){return new Statement(sql)},async batch(items){const results=[];for(const item of items)results.push(await item.run());return results}};
const env={DB};
const token="admin-session-token";
const hash=async value=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)))].map(x=>x.toString(16).padStart(2,"0")).join("");
db.prepare("INSERT INTO admin_sessions(token_hash,expires_at) VALUES(?,?)").run(await hash(token),Date.now()+3600000);
db.prepare("INSERT INTO admin_devices(token_hash) VALUES(?)").run(await hash(token));

const headers={Cookie:"mashro3_admin="+token,"Content-Type":"application/json"};
const store=()=>db.prepare("SELECT * FROM stores WHERE id='store-1'").get();
const owner=()=>db.prepare("SELECT * FROM users WHERE id='owner-1'").get();
const call=(handler,path,method,body,params)=>handler({request:new Request("https://baynzo.test"+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)}),env,params});

/* ── 1. Suspend, exactly as the customer detail panel sends it ────────────────
   customers_screen.dart: PATCH /api/admin/users/<owner id>
   {action:"suspend", reason:"<typed reason>", days:<1..3650>}                     */
assert.ok(await getPublicStore(env,"merchant-store"),"the storefront serves before the account is stopped");
const suspended=await call(moderateUser,"/api/admin/users/owner-1","PATCH",{action:"suspend",reason:"Baynzo review: test suspension",days:7},{id:"owner-1"});
const suspendedBody=await suspended.json();
assert.equal(suspended.status,200,`suspend must be accepted, got ${suspended.status} ${JSON.stringify(suspendedBody)}`);
assert.equal(suspendedBody.banned,true,"suspend must report that the account was stopped");
assert.equal(suspendedBody.store_status,"suspended","suspend must report the storefront as suspended");
assert.equal(owner().is_active,0,"a suspended owner must not be able to sign in");
assert.equal(db.prepare("SELECT COUNT(*) total FROM sessions WHERE user_id='owner-1'").get().total,0,"a suspension must end the owner's sessions");
assert.equal(store().status,"suspended","a suspended account's storefront must stop serving");
assert.equal(await getPublicStore(env,"merchant-store"),null,"a suspended storefront must answer 404");
const ban=db.prepare("SELECT * FROM account_bans WHERE user_id='owner-1'").get();
assert.ok(ban,"a suspension must be recorded with its reason and expiry");
assert.equal(ban.reason,"Baynzo review: test suspension","the typed reason must be the one recorded");
assert.ok(Number(ban.expires_at)>Date.now(),"a 7-day suspension must carry a future expiry");

/* The stopped accounts list the console shows must carry the row, with the label and
   reason the console reads (stop_reason / reason_text). */
const stoppedResponse=await call(stoppedAccounts,"/api/admin/stopped-accounts","GET",undefined,{});
assert.equal(stoppedResponse.status,200);
const stoppedList=(await stoppedResponse.json()).accounts;
const row=stoppedList.find(x=>x.store_id==="store-1");
assert.ok(row,"a suspended account must appear in الحسابات الموقوفة");
assert.equal(row.stop_reason,"ban","the console labels the row from stop_reason");
assert.equal(row.reason_text,"Baynzo review: test suspension","the console shows the typed reason from reason_text");

/* ── 2. Restore, exactly as the console sends it ──────────────────────────────
   customers_screen.dart and stopped_accounts_screen.dart:
   POST /api/admin/archived-accounts/<store id> with no body                        */
const restored=await call(restoreStore,"/api/admin/archived-accounts/store-1/restore","POST",undefined,{id:"store-1"});
const restoredBody=await restored.json();
assert.equal(restored.status,200,`restore must be accepted, got ${restored.status} ${JSON.stringify(restoredBody)}`);
assert.equal(restoredBody.restored,true,"restore must report that the account is running again");
assert.equal(owner().is_active,1,"a restored owner must be able to sign in");
assert.equal(store().status,"active","a restored storefront must serve again");
assert.equal(db.prepare("SELECT COUNT(*) total FROM account_bans WHERE user_id='owner-1'").get().total,0,"restoring must lift the suspension record");
assert.ok(await getPublicStore(env,"merchant-store"),"a restored storefront must answer 200");

/* Restoring something that is not stopped is refused by name, not silently accepted. */
const alreadyRunning=await call(restoreStore,"/api/admin/archived-accounts/store-1/restore","POST",undefined,{id:"store-1"});
assert.equal(alreadyRunning.status,409,"restoring a running account must say so");

/* ── 3. Finance: the expense form's category is a key, the ledger stores a label ──
   finance_screen.dart: POST /api/admin/finance {type:"expense",amount_egp,description,category:"hosting"} */
const expense=await call(recordExpense,"/api/admin/finance","POST",{type:"expense",amount_egp:250,description:"Hosting for December",category:"hosting"},{});
assert.equal(expense.status,201,"the expense form must be accepted");
const savedExpense=db.prepare("SELECT * FROM platform_expenses ORDER BY created_at DESC").get();
assert.equal(savedExpense.amount_egp,250,"the amount must be the one typed");
assert.equal(savedExpense.category,"استضافة وخدمات","the category key must be stored as the ledger's label");
/* The older body spelling keeps working for anything still sending it. */
const legacyExpense=await call(recordExpense,"/api/admin/finance","POST",{amount:100,description:"Legacy caller",category:"أخرى"},{});
assert.equal(legacyExpense.status,201,"a caller sending amount and an Arabic category must still be accepted");

/* ── 4. Approving a payment intent: the console says "confirmed" ─────────────
   requests_screen.dart: PATCH /api/admin/plan-payments/<id> {decision:"confirmed"} */
const confirmed=await call(decidePayment,"/api/admin/plan-payments/intent-missing","PATCH",{decision:"confirmed"},{id:"intent-missing"});
const confirmedBody=await confirmed.json();
assert.equal(confirmed.status,404,`confirmed must reach the intent lookup, got ${confirmed.status} ${JSON.stringify(confirmedBody)}`);
assert.equal(confirmedBody.error,"Payment intent not found","a confirmed decision must not be rejected as an unknown decision");
const nonsense=await call(decidePayment,"/api/admin/plan-payments/intent-missing","PATCH",{decision:"maybe"},{id:"intent-missing"});
assert.equal(nonsense.status,400,"an unknown decision must still be refused");

/* ── 5. Blocking a support conversation: the console sends {blocked:true} ─────
   support_screen.dart: PATCH /api/admin/support/<ticket id> {blocked:true} */
const blocked=await call(patchTicket,"/api/admin/support/ticket-1","PATCH",{blocked:true},{id:"ticket-1"});
const blockedBody=await blocked.json();
assert.equal(blocked.status,200,`blocking a conversation must be accepted, got ${blocked.status} ${JSON.stringify(blockedBody)}`);
assert.equal(blockedBody.blocked,true);
assert.equal(db.prepare("SELECT COUNT(*) total FROM support_ticket_blocks WHERE ticket_id='ticket-1'").get().total,1,"the block must be recorded");
const unblocked=await call(patchTicket,"/api/admin/support/ticket-1","PATCH",{blocked:false},{id:"ticket-1"});
assert.equal(unblocked.status,200,"unblocking must be accepted");
assert.equal(db.prepare("SELECT COUNT(*) total FROM support_ticket_blocks WHERE ticket_id='ticket-1'").get().total,0,"unblocking must clear the block");

/* ── 6. An automation rule toggled one at a time ─────────────────────────────
   automation_screen.dart: PATCH /api/admin/automation-rules {rule_key, enabled:0|1} */
const toggle=await call(saveRule,"/api/admin/automation-rules","PATCH",{rule_key:"automation_welcome_notification",enabled:0},{});
const toggleBody=await toggle.json();
assert.equal(toggle.status,200,`a single rule toggle must be accepted, got ${toggle.status} ${JSON.stringify(toggleBody)}`);
assert.equal(db.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='automation_welcome_notification'").get().setting_value,"0","the toggled rule must be saved as off");
const rules=await (await call(readRules,"/api/admin/automation-rules","GET",undefined,{})).json();
const rule=rules.rules.find(x=>x.key==="automation_welcome_notification");
assert.equal(rule.rule_key,"automation_welcome_notification","the list must name each rule the way the console reads it");
assert.equal(rule.enabled,false,"the list must show the saved state");

/* ── 7. Every write route the console calls exists with the method it uses ─────
   A table of what native-app/lib/screens/*.dart actually sends. If a route file is
   renamed, loses a method or is deleted, this fails before an owner clicks the button. */
import { readdir } from "node:fs/promises";
const CONSOLE_WRITES=[
  ["/api/admin/ai","POST"],
  ["/api/admin/automation-rules","PATCH"],
  ["/api/admin/chat/:p","PATCH"],
  ["/api/admin/coupons","POST"],
  ["/api/admin/coupons","PATCH"],
  ["/api/admin/finance","POST"],
  ["/api/admin/plans","PATCH"],
  ["/api/admin/plan-requests/:p","PATCH"],
  ["/api/admin/plan-requests/test","POST"],
  ["/api/admin/plan-payments/:p","PATCH"],
  ["/api/admin/renewals/:p","PATCH"],
  ["/api/admin/settings","PATCH"],
  ["/api/admin/stores","POST"],
  ["/api/admin/support","POST"],
  ["/api/admin/support/:p","PATCH"],
  ["/api/admin/support/:p/call","POST"],
  ["/api/admin/support/agents","POST"],
  ["/api/admin/support/requests/:p","PATCH"],
  ["/api/admin/telegram/config","POST"],
  ["/api/admin/telegram/config","DELETE"],
  ["/api/admin/telegram/setup","POST"],
  ["/api/admin/users/:p","PATCH"],
  ["/api/admin/users/:p/devices","PATCH"],
  ["/api/admin/:p","PATCH"],
  ["/api/admin/archived-accounts/:p/restore","POST"],
];
const routes=new Map();
const walk=async dir=>{for(const entry of await readdir(dir,{withFileTypes:true})){const path=dir+"/"+entry.name;if(entry.isDirectory()){await walk(path);continue}if(!path.endsWith(".js"))continue;const source=await (await import("node:fs/promises")).readFile(path,"utf8");const methods=[...source.matchAll(/export\s+(?:async\s+)?(?:function|const)\s+onRequest(\w+)/g)].map(m=>m[1].toUpperCase());if(!methods.length)continue;const url="/api"+path.slice("functions/api".length,-3).replace(/\[\w+\]/g,":p").replace(/\/index$/,"");routes.set(url,new Set(methods))}};
await walk("functions/api");
for(const [pattern,method] of CONSOLE_WRITES){
  const methods=routes.get(pattern);
  assert.ok(methods,`the console writes to ${pattern} but no route file answers it`);
  assert.ok(methods.has(method),`the console sends ${method} ${pattern} but the route exports only ${[...methods].join(", ")}`);
}

console.log("Every console write is handled: suspend stops the account and its storefront and appears in the stopped list, restore brings both back, the expense, payment, block and automation bodies are the ones the console sends.");

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import * as agentRequests from "../functions/api/support/requests.js";
import * as adminRequests from "../functions/api/admin/support/requests.js";
import * as decideRequest from "../functions/api/admin/support/requests/[id].js";
import * as supportList from "../functions/api/admin/support.js";
import * as supportTicket from "../functions/api/admin/support/[id].js";
import * as supportTrash from "../functions/api/admin/support-trash.js";
import * as supportAgents from "../functions/api/admin/support/agents.js";
import * as supportAgentStatus from "../functions/api/admin/support/agents/[id].js";
import * as supportAgentMe from "../functions/api/support/auth/me.js";
import * as supportAgentLogin from "../functions/api/support/auth/login.js";
import { passwordRecord } from "../functions/api/_lib.js";
import * as supportCalls from "../functions/api/admin/support/[id]/call.js";
import * as supportAudit from "../functions/api/admin/support/audit.js";
import * as adminStore from "../functions/api/admin/[id].js";
import * as adminRenewals from "../functions/api/admin/renewals.js";

const sqlite = new DatabaseSync(":memory:");
sqlite.exec("PRAGMA foreign_keys=ON");
sqlite.exec(`
CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT,is_active INTEGER DEFAULT 1);
CREATE TABLE stores(id TEXT PRIMARY KEY,owner_id TEXT NOT NULL REFERENCES users(id),name TEXT,slug TEXT,status TEXT DEFAULT 'active',plan TEXT DEFAULT 'pro',subscription_started_at INTEGER,subscription_ends_at INTEGER,monthly_price_egp INTEGER,subscription_cycle TEXT,subscription_amount_egp INTEGER);
CREATE TABLE sessions(id TEXT PRIMARY KEY,user_id TEXT);
CREATE TABLE admin_accounts(id TEXT PRIMARY KEY,email TEXT);
CREATE TABLE admin_sessions(token_hash TEXT PRIMARY KEY,expires_at INTEGER);
CREATE TABLE admin_devices(token_hash TEXT PRIMARY KEY,last_seen_at TEXT);
CREATE TABLE support_agents(id TEXT PRIMARY KEY,name TEXT,email TEXT,password_hash TEXT,is_active INTEGER DEFAULT 1,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE support_agent_sessions(token_hash TEXT PRIMARY KEY,agent_id TEXT NOT NULL REFERENCES support_agents(id),expires_at INTEGER NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE support_tickets(id TEXT PRIMARY KEY,store_id TEXT,owner_id TEXT,subject TEXT,category TEXT,status TEXT,priority TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE support_messages(id TEXT PRIMARY KEY,ticket_id TEXT,sender_type TEXT,sender_id TEXT,message TEXT,reply_to_id TEXT,read_at TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE support_ticket_trash(ticket_id TEXT PRIMARY KEY,deleted_by TEXT,reason TEXT,deleted_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE support_message_trash(message_id TEXT PRIMARY KEY,ticket_id TEXT,deleted_by TEXT,reason TEXT,deleted_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE support_ticket_blocks(ticket_id TEXT PRIMARY KEY,reason TEXT,blocked_by TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE support_message_reactions(id TEXT PRIMARY KEY,message_id TEXT,actor_id TEXT,actor_type TEXT,emoji TEXT,UNIQUE(message_id,actor_id,actor_type,emoji));
CREATE TABLE support_ticket_preferences(ticket_id TEXT,actor_id TEXT,actor_type TEXT,is_pinned INTEGER DEFAULT 0,is_muted INTEGER DEFAULT 0,is_archived INTEGER DEFAULT 0,updated_at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(ticket_id,actor_id,actor_type));
CREATE TABLE admin_audit_logs(id TEXT PRIMARY KEY,actor_email TEXT,action TEXT,entity_type TEXT,entity_id TEXT,details_json TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE customer_notifications(id TEXT PRIMARY KEY,user_id TEXT,store_id TEXT,kind TEXT,title TEXT,message TEXT,entity_id TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE automation_events(id TEXT PRIMARY KEY,rule_key TEXT,entity_type TEXT,entity_id TEXT,status TEXT,details_json TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE platform_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT);
`);
sqlite.exec(`
INSERT INTO users(id,name,email) VALUES('owner-1','Store Owner','owner@example.test'),('owner-2','Other Owner','other@example.test');
INSERT INTO stores(id,owner_id,name,slug,status,plan,subscription_ends_at,subscription_cycle,monthly_price_egp,subscription_amount_egp) VALUES('store-1','owner-1','Test Store','test-store','active','pro',0,'monthly',500,500),('store-2','owner-2','Other Store','other-store','active','pro',0,'monthly',500,500);
INSERT INTO support_agents(id,name,email,password_hash,is_active) VALUES('agent-1','Support Agent','agent@example.test','unused',1);
INSERT INTO support_tickets(id,store_id,owner_id,subject,category,status,priority) VALUES('ticket-1','store-1','owner-1','Test ticket','general','open','normal');
INSERT INTO support_tickets(id,store_id,owner_id,subject,category,status,priority) VALUES('ticket-2','store-2','owner-2','Other ticket','general','open','normal');
INSERT INTO support_messages(id,ticket_id,sender_type,sender_id,message) VALUES('message-1','ticket-1','customer','owner-1','Need help');
INSERT INTO admin_accounts(id,email) VALUES('primary','admin@example.test');
`);
sqlite.exec(await readFile("migrations/0037_support_owner_approvals_and_audit.sql","utf8"));

class Statement {
 constructor(sql){this.sql=sql;this.args=[]}
 bind(...args){this.args=args;return this}
 first(){return sqlite.prepare(this.sql).get(...this.args)||null}
 all(){return {results:sqlite.prepare(this.sql).all(...this.args)}}
 run(){const r=sqlite.prepare(this.sql).run(...this.args);return {meta:{changes:Number(r.changes)}}}
}
const DB={prepare(sql){return new Statement(sql)},batch(stmts){sqlite.exec("BEGIN");try{const out=stmts.map(s=>s.run());sqlite.exec("COMMIT");return out}catch(e){sqlite.exec("ROLLBACK");throw e}}};
const env={DB};
const hash=async value=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)))].map(x=>x.toString(16).padStart(2,"0")).join("");
const agentToken="agent-test-token",adminToken="admin-test-token";
sqlite.prepare("INSERT INTO support_agent_sessions(token_hash,agent_id,expires_at) VALUES(?,?,?)").run(await hash(agentToken),"agent-1",Date.now()+3600000);
sqlite.prepare("INSERT INTO admin_sessions(token_hash,expires_at) VALUES(?,?)").run(await hash(adminToken),Date.now()+3600000);
sqlite.prepare("INSERT INTO admin_devices(token_hash) VALUES(?)").run(await hash(adminToken));
const req=(token,method="GET",body)=>new Request("https://baynzo.test/api/test",{method,headers:{Cookie:token.startsWith("agent")?"mashro3_support="+token:"mashro3_admin="+token,"Content-Type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})});
const call=async(handler,token,method="GET",body,params={id:"ticket-1"})=>handler({request:req(token,method,body),env,params});
const json=async response=>({status:response.status,body:await response.json()});

// Full support-agent lifecycle: create -> list -> authenticate -> deactivate -> session revoked.
const newAgent=await json(await call(supportAgents.onRequestPost,adminToken,"POST",{name:"Lifecycle Agent",email:"lifecycle@example.test",password:"temporary-password-123"}));
assert.equal(newAgent.status,201,"admin must be able to create a support agent");
const createdAgentId=newAgent.body.agent.id;
const listedAgents=await json(await call(supportAgents.onRequestGet,adminToken));
assert.equal(listedAgents.status,200);
assert.ok(listedAgents.body.agents.some(agent=>agent.id===createdAgentId&&agent.email==="lifecycle@example.test"),"created agent must appear in the admin list");
const lifecyclePassword="temporary-password-123";
await sqlite.prepare("UPDATE support_agents SET password_hash=? WHERE id=?").run(await passwordRecord(lifecyclePassword),createdAgentId);
const loginResponse=await supportAgentLogin.onRequestPost({request:new Request("https://baynzo.test/api/support/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:"lifecycle@example.test",password:lifecyclePassword})}),env});
assert.equal(loginResponse.status,200,"newly created support agent must sign in through the real login endpoint");
const setCookie=loginResponse.headers.get("Set-Cookie")||"";
const lifecycleToken=decodeURIComponent(setCookie.match(/mashro3_support=([^;]+)/)?.[1]||"");
assert.ok(lifecycleToken.length>=32,"real login endpoint must issue a support session cookie");
const authenticatedRequest=()=>new Request("https://baynzo.test/api/support/auth/me",{headers:{Cookie:"mashro3_support="+encodeURIComponent(lifecycleToken)}});
assert.equal((await json(await supportAgentMe.onRequestGet({request:authenticatedRequest(),env}))).status,200,"session issued by real login must authenticate");
assert.equal((await json(await call(supportAgentStatus.onRequestPatch,adminToken,"PATCH",{is_active:false},{id:createdAgentId}))).status,200,"admin must be able to deactivate the created agent");
const afterDeactivate=await json(await call(supportAgents.onRequestGet,adminToken));
assert.equal(afterDeactivate.body.agents.find(agent=>agent.id===createdAgentId).is_active,0,"deactivated agent must remain listed as inactive");
assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM support_agent_sessions WHERE agent_id=?").get(createdAgentId).n,0,"deactivation must delete every session for the agent");
assert.equal((await json(await supportAgentMe.onRequestGet({request:authenticatedRequest(),env}))).status,401,"the exact cookie token issued by real login must receive 401 after deactivation");


assert.equal(typeof agentRequests.onRequestPatch,"undefined","support agents must have no request-edit endpoint");
assert.equal((await json(await call(agentRequests.onRequestPost,"no-session","POST",{request_type:"suspend_account",ticket_id:"ticket-1",store_id:"store-2",reason:"documented"}))).status,401);
const created=await json(await call(agentRequests.onRequestPost,agentToken,"POST",{request_type:"suspend_account",ticket_id:"ticket-1",store_id:"store-2",reason:"Documented policy concern"}));
assert.equal(created.status,201);
assert.equal(sqlite.prepare("SELECT status FROM support_owner_action_requests WHERE id=?").get(created.body.request.id).status,"pending");
const createdTarget=sqlite.prepare("SELECT store_id,owner_id FROM support_owner_action_requests WHERE id=?").get(created.body.request.id);
assert.equal(createdTarget.store_id,"store-1","server must derive target store from ticket-1, ignoring forged store_id=store-2");
assert.equal(createdTarget.owner_id,"owner-1","server must derive owner from the ticket's store");
assert.equal(sqlite.prepare("SELECT status FROM stores WHERE id='store-1'").get().status,"active","request submission must not suspend account");
assert.equal(sqlite.prepare("SELECT subscription_ends_at FROM stores WHERE id='store-1'").get().subscription_ends_at,0,"request submission must not renew subscription");

assert.equal((await json(await call(adminRequests.onRequestGet,agentToken))).status,403);
assert.equal((await json(await call(supportAudit.onRequestGet,agentToken))).status,403);
assert.equal((await json(await call(supportTrash.onRequestGet,agentToken))).status,403);
assert.equal((await json(await call(supportAgents.onRequestGet,agentToken))).status,401);
assert.equal((await json(await call(adminRenewals.onRequestGet,agentToken))).status,401);
assert.equal((await json(await call(adminStore.onRequestPatch,agentToken,"PATCH",{status:"suspended"},{id:"store-1"}))).status,401);
assert.equal((await json(await call(supportCalls.onRequestGet,agentToken))).status,403);
assert.equal((await json(await call(supportList.onRequestPost,agentToken,"POST",{store_id:"store-1",subject:"Another ticket",message:"No"}))).status,403);

const detail=await json(await call(supportTicket.onRequestGet,agentToken));
assert.equal(detail.status,200);
for(const key of ["revenue_30d","orders_count","products_count","store_plan","store_status","subscription_ends_at","monthly_price_egp"])assert.equal(key in detail.body.ticket,false,"support ticket payload must omit "+key);
assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM support_agent_audit_logs WHERE action='ticket_opened'").get().n,1);
sqlite.prepare("INSERT INTO support_tickets(id,store_id,owner_id,subject,category,status,priority) VALUES('ticket-trash','store-1','owner-1','Deleted conversation','general','open','normal')").run();
sqlite.prepare("INSERT INTO support_ticket_trash(ticket_id,deleted_by,reason) VALUES('ticket-trash','admin@example.test','removed')").run();
assert.equal((await json(await call(supportTicket.onRequestGet,agentToken,"GET",undefined,{id:"ticket-trash"}))).status,404,"support agents must not open trashed conversations");
const listed=await json(await call(supportList.onRequestGet,agentToken));
assert.equal(listed.status,200);
assert.equal(listed.body.tickets.some(x=>x.id==="ticket-trash"),false,"support agents must not list trashed conversations");

const reply=await json(await call(supportTicket.onRequestPatch,agentToken,"PATCH",{message:"We are reviewing this issue",status:"in_progress"}));
assert.equal(reply.status,200);
assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM support_messages WHERE sender_type='admin'").get().n,1);
assert.equal(sqlite.prepare("SELECT action FROM support_agent_audit_logs WHERE action='ticket_reply_sent'").get().action,"ticket_reply_sent");
const priorityAttempt=await json(await call(supportTicket.onRequestPatch,agentToken,"PATCH",{priority:"urgent"}));
assert.equal(priorityAttempt.status,403,"support agents must not change ticket priority");
assert.equal(sqlite.prepare("SELECT priority FROM support_tickets WHERE id='ticket-1'").get().priority,"normal");

for(const action of ["delete_conversation","restore_conversation","delete_message","restore_message","block","unblock","react","unreact","pin","mute","archive"]){
 const result=await json(await call(supportTicket.onRequestPatch,agentToken,"PATCH",{action,message_id:"message-1",emoji:"👍",enabled:true}));
 assert.equal(result.status,403,"support role must not execute "+action);
}
assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM support_ticket_trash").get().n,1,"the pre-existing trashed ticket must remain untouched");
assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM support_message_trash").get().n,0);
assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM support_ticket_blocks").get().n,0);

const ownRequests=await json(await call(agentRequests.onRequestGet,agentToken));
assert.equal(ownRequests.status,200);
assert.equal(ownRequests.body.requests.length,1);
const adminQueue=await json(await call(adminRequests.onRequestGet,adminToken));
assert.equal(adminQueue.status,200);
sqlite.prepare("UPDATE admin_accounts SET email='agent@example.test' WHERE id='primary'").run();
assert.equal((await json(await call(decideRequest.onRequestPatch,adminToken,"PATCH",{decision:"approved"},{id:created.body.request.id}))).status,403,"requester identity must not approve its own request");
assert.equal(sqlite.prepare("SELECT status FROM support_owner_action_requests WHERE id=?").get(created.body.request.id).status,"pending");
sqlite.prepare("UPDATE admin_accounts SET email='admin@example.test' WHERE id='primary'").run();
const approved=await json(await call(decideRequest.onRequestPatch,adminToken,"PATCH",{decision:"approved"},{id:created.body.request.id}));
assert.equal(approved.status,200);
assert.equal(sqlite.prepare("SELECT status FROM stores WHERE id='store-1'").get().status,"suspended");
assert.ok(sqlite.prepare("SELECT decided_by_email,decided_at,applied_at FROM support_owner_action_requests WHERE id=?").get(created.body.request.id).applied_at);
assert.equal((await json(await call(decideRequest.onRequestPatch,adminToken,"PATCH",{decision:"approved"},{id:created.body.request.id}))).status,409,"approved action must not run twice");

sqlite.prepare("UPDATE stores SET status='active',subscription_ends_at=0,subscription_cycle='yearly' WHERE id='store-1'").run();
const rejectedRequest=await json(await call(agentRequests.onRequestPost,agentToken,"POST",{request_type:"renew_subscription",ticket_id:"ticket-2",store_id:"store-1",reason:"Customer requested a subscription renewal"}));
assert.equal(rejectedRequest.status,201);
const rejected=await json(await call(decideRequest.onRequestPatch,adminToken,"PATCH",{decision:"rejected",reason:"Insufficient information"},{id:rejectedRequest.body.request.id}));
assert.equal(rejected.status,200);
assert.equal(sqlite.prepare("SELECT status FROM support_owner_action_requests WHERE id=?").get(rejectedRequest.body.request.id).status,"rejected");
assert.equal(sqlite.prepare("SELECT store_id,owner_id FROM support_owner_action_requests WHERE id=?").get(rejectedRequest.body.request.id).store_id,"store-2","ticket-2 must resolve to store-2 despite forged store_id=store-1");
assert.equal(sqlite.prepare("SELECT subscription_ends_at FROM stores WHERE id='store-2'").get().subscription_ends_at,0,"rejection must not renew subscription");
const renewal=await json(await call(agentRequests.onRequestPost,agentToken,"POST",{request_type:"renew_subscription",ticket_id:"ticket-1",store_id:"store-2",reason:"Customer requested a subscription renewal"}));
assert.equal(renewal.status,201);
assert.equal(sqlite.prepare("SELECT store_id FROM support_owner_action_requests WHERE id=?").get(renewal.body.request.id).store_id,"store-1","renewal target must be derived from ticket-1, not forged store_id=store-2");
const before=Date.now();
const renewed=await json(await call(decideRequest.onRequestPatch,adminToken,"PATCH",{decision:"approved"},{id:renewal.body.request.id}));
assert.equal(renewed.status,200);
assert.equal(sqlite.prepare("SELECT subscription_cycle FROM stores WHERE id='store-1'").get().subscription_cycle,"yearly");
assert.ok(Number(sqlite.prepare("SELECT subscription_ends_at FROM stores WHERE id='store-1'").get().subscription_ends_at)>before+360*24*60*60*1000,"yearly renewal must extend the existing yearly cycle");
assert.equal(sqlite.prepare("SELECT action FROM support_agent_audit_logs WHERE action='approval_request_created'").get().action,"approval_request_created");

const audit=await json(await call(supportAudit.onRequestGet,adminToken));
assert.equal(audit.status,200);
assert.ok(audit.body.events.some(x=>x.action==="ticket_opened"));
assert.ok(audit.body.events.some(x=>x.action==="ticket_reply_sent"));
assert.ok(audit.body.events.some(x=>x.action==="approval_request_created"));
assert.ok(audit.body.events.some(x=>x.actor_type==="admin"&&x.action==="support_owner_request_approved"),"unified audit must include admin approval decisions");
assert.ok(audit.body.events.some(x=>x.actor_type==="admin"&&x.action==="support_owner_request_rejected"),"unified audit must include admin rejection decisions");
console.log("Support role integration checks passed: request-only behavior, admin approvals, one-time execution, audit events, and denied privileged routes.");

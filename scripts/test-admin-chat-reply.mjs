import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { onRequestGet, onRequestPatch, onRequestPost } from "../functions/api/admin/chat/[id].js";
import { onRequestGet as guestThread } from "../functions/api/public/chat.js";

/* The admin console sends a reply with PATCH. This route answered only GET and POST,
   so every reply typed in the console died as 405 Method Not Allowed and the customer
   never heard back. These assertions hold the route to the whole path: the console's
   PATCH is accepted, the reply is stored as an admin message, and the customer's own
   session reads it back from the public chat endpoint. */

const db=new DatabaseSync(":memory:");
db.exec(`
CREATE TABLE admin_accounts(id TEXT PRIMARY KEY,email TEXT,password_hash TEXT);
CREATE TABLE admin_sessions(token_hash TEXT PRIMARY KEY,expires_at INTEGER);
CREATE TABLE admin_devices(token_hash TEXT PRIMARY KEY,device_id TEXT,last_seen_at TEXT);
CREATE TABLE guest_chats(
 id TEXT PRIMARY KEY,guest_token_hash TEXT NOT NULL,guest_name TEXT NOT NULL,
 guest_email TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'open',
 needs_human INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE guest_chat_messages(
 id TEXT PRIMARY KEY,
 chat_id TEXT NOT NULL REFERENCES guest_chats(id) ON DELETE CASCADE,
 sender_type TEXT NOT NULL,message TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE platform_settings(setting_key TEXT PRIMARY KEY,setting_value TEXT,updated_at TEXT);
INSERT INTO admin_accounts(id,email,password_hash) VALUES('primary','admin@example.test','x');
INSERT INTO platform_settings(setting_key,setting_value) VALUES('chat_availability','available');
`);
class Statement{
 constructor(sql){this.sql=sql;this.args=[]}
 bind(...args){this.args=args;return this}
 first(){return db.prepare(this.sql).get(...this.args)||null}
 all(){return {results:db.prepare(this.sql).all(...this.args)}}
 run(){const result=db.prepare(this.sql).run(...this.args);return {meta:{changes:Number(result.changes)}}}
}
const env={DB:{prepare:sql=>new Statement(sql),batch:items=>items.map(item=>item.run())}};
const sha=async value=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)))].map(x=>x.toString(16).padStart(2,"0")).join("");
const adminToken="admin-session-token",guestToken="guest-session-token";
db.prepare("INSERT INTO admin_sessions(token_hash,expires_at) VALUES(?,?)").run(await sha(adminToken),Date.now()+3600000);
db.prepare("INSERT INTO guest_chats(id,guest_token_hash,guest_name,status,needs_human) VALUES(?,?,?,?,?)")
 .run("chat-waiting",await sha(guestToken),"زائر الموقع","waiting_agent",1);
db.prepare("INSERT INTO guest_chat_messages(id,chat_id,sender_type,message) VALUES(?,?,?,?)")
 .run("msg-guest-1","chat-waiting","customer","hi");
const thread=(method,payload,{cookie=true}={})=>({
 request:new Request("https://baynzo.test/api/admin/chat/chat-waiting",{
  method,
  headers:{...(cookie?{Cookie:"mashro3_admin="+adminToken}:{}),"Content-Type":"application/json"},
  body:payload?JSON.stringify(payload):undefined
 }),
 env,
 params:{id:"chat-waiting"}
});
const messages=()=>db.prepare("SELECT sender_type,message FROM guest_chat_messages WHERE chat_id='chat-waiting' ORDER BY created_at,rowid").all()
 .map(row=>({sender_type:row.sender_type,message:row.message}));

// A console that is not signed in gets the same refusal on PATCH as on POST, not a 405.
assert.equal((await onRequestPatch(thread("PATCH",{message:"مرحبا"},{cookie:false}))).status,401,"PATCH must ask for the admin session, not refuse the method");

// The reply the owner types in the console is stored as an admin message.
const sent=await onRequestPatch(thread("PATCH",{message:"أهلاً بيك، تحت أمرك في أي وقت."}));
assert.equal(sent.status,200,"the console's PATCH reply must be accepted");
assert.equal((await sent.json()).ok,true);
const stored=messages();
assert.equal(stored.length,2);
assert.deepEqual(stored[1],{sender_type:"admin",message:"أهلاً بيك، تحت أمرك في أي وقت."});

// The customer's own session reads that reply back: the message actually reaches them.
const guestResponse=await guestThread({
 request:new Request("https://baynzo.test/api/public/chat?chat_id=chat-waiting&token="+guestToken),
 env,
 params:{}
});
assert.equal(guestResponse.status,200);
const guest=await guestResponse.json();
const customerSees=guest.messages.filter(m=>m.sender_type==="admin").map(m=>m.message);
assert.deepEqual(customerSees,["أهلاً بيك، تحت أمرك في أي وقت."],"the reply must show up in the customer's thread");
assert.equal(guest.chat.needs_human,0,"an answered thread must stop asking for a human");
assert.equal(guest.chat.status,"waiting_customer");

// The browser console still writes with POST, and closing a thread adds no empty message.
const posted=await onRequestPost(thread("POST",{message:"تم إرسال الرد."}));
assert.equal(posted.status,200,"POST from the browser console must keep working");
const closed=await onRequestPatch(thread("PATCH",{status:"resolved"}));
assert.equal(closed.status,200);
assert.equal(messages().length,3,"closing a conversation must not add a message row");
assert.equal(db.prepare("SELECT status FROM guest_chats WHERE id='chat-waiting'").get().status,"resolved");

// A reply typed into a conversation that no longer exists is refused, not stored nowhere.
const missing=await onRequestPatch({request:thread("PATCH",{message:"مرحبا"}).request,env,params:{id:"chat-gone"}});
assert.equal(missing.status,404);

// Console controls with nothing behind them are refused by name rather than reported saved.
for(const action of ["pin","mute","trash","block","restore","react","delete"]){
 const refused=await onRequestPatch(thread("PATCH",{action,message_id:"msg-guest-1",enabled:true}));
 assert.equal(refused.status,400,`${action} must not report success`);
 assert.equal(messages().length,3,`${action} must not write a message`);
}

console.log("Admin chat reply: PATCH accepted, reply stored, and the customer reads it back");

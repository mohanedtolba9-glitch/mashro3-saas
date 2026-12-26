import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { onRequestGet as requestsGet } from "../functions/api/admin/support/requests.js";
import { onRequestGet as auditGet } from "../functions/api/admin/support/audit.js";

const db=new DatabaseSync(":memory:");
db.exec(`
CREATE TABLE admin_accounts(id TEXT PRIMARY KEY,email TEXT);
CREATE TABLE admin_sessions(token_hash TEXT PRIMARY KEY,expires_at INTEGER);
CREATE TABLE admin_devices(token_hash TEXT PRIMARY KEY,last_seen_at TEXT);
INSERT INTO admin_accounts(id,email) VALUES('primary','admin@example.test');
`);
class Statement{
 constructor(sql){this.sql=sql;this.args=[]}
 bind(...args){this.args=args;return this}
 first(){return db.prepare(this.sql).get(...this.args)||null}
 all(){return {results:db.prepare(this.sql).all(...this.args)}}
 async run(){const result=db.prepare(this.sql).run(...this.args);return {meta:{changes:Number(result.changes)}}}
}
const DB={prepare(sql){return new Statement(sql)},async batch(items){const results=[];for(const item of items)results.push(await item.run());return results}};
const token="admin-migration-guard-token",hash=async value=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)))].map(x=>x.toString(16).padStart(2,"0")).join("");
db.prepare("INSERT INTO admin_sessions(token_hash,expires_at) VALUES(?,?)").run(await hash(token),Date.now()+3600000);
db.prepare("INSERT INTO admin_devices(token_hash) VALUES(?)").run(await hash(token));
const env={DB},request=new Request("https://baynzo.test/api/admin/support/requests",{headers:{Cookie:"mashro3_admin="+token}});
const requests=await requestsGet({request,env});
assert.equal(requests.status,503,"missing support approvals migration must return explicit 503, not Worker 1101/500");
assert.match((await requests.json()).error,/migration 0037/);
const audit=await auditGet({request:new Request("https://baynzo.test/api/admin/support/audit",{headers:{Cookie:"mashro3_admin="+token}}),env});
assert.equal(audit.status,503,"missing audit migration must return explicit 503, not Worker 1101/500");
assert.match((await audit.json()).error,/migration 0037/);
console.log("Support approval and audit APIs return a clear migration-required 503 when migration 0037 is absent.");

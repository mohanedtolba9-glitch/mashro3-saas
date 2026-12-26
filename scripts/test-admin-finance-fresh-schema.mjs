/* A database built only from this repository must be able to serve the admin
 * finance endpoint. Production had four tables (platform_expenses, guest_chats,
 * guest_chat_messages, telegram_plan_notifications) that scripts/ensure-theme-schema.mjs
 * created by hand, so a fresh database without them answered /api/admin/finance
 * with a 500. migrations/0039 adds them; this test proves the fresh schema is
 * complete, that 0039 is idempotent, and that the real handlers work on it.
 */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { onRequestGet, onRequestPost } from "../functions/api/admin/finance.js";

const db = new DatabaseSync(":memory:");
db.exec("PRAGMA foreign_keys = ON");
db.exec(readFileSync("schema.sql", "utf8"));
const migrations = readdirSync("migrations").filter(name => name.endsWith(".sql")).sort();
for (const file of migrations) db.exec(readFileSync(`migrations/${file}`, "utf8"));
assert.ok(migrations.includes("0039_missing_platform_tables.sql"), "migration 0039 must exist");

/* Running the migration a second time must not change anything. */
db.exec(readFileSync("migrations/0039_missing_platform_tables.sql", "utf8"));

const tables = ["platform_expenses", "guest_chats", "guest_chat_messages", "telegram_plan_notifications"];
for (const table of tables) {
  const row = db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type='table' AND name=?").get(table);
  assert.equal(Number(row.n), 1, `a fresh database must create ${table}`);
}
const indexes = ["idx_platform_expenses_created", "idx_guest_chats_updated", "idx_guest_chat_messages_chat"];
for (const index of indexes) {
  const row = db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type='index' AND name=?").get(index);
  assert.equal(Number(row.n), 1, `a fresh database must create ${index}`);
}

class Statement {
  constructor(sql) { this.sql = sql; this.args = []; }
  bind(...args) { this.args = args; return this; }
  first() { return db.prepare(this.sql).get(...this.args) || null; }
  all() { return { results: db.prepare(this.sql).all(...this.args) }; }
  run() { const result = db.prepare(this.sql).run(...this.args); return { meta: { changes: Number(result.changes) } }; }
}
const DB = {
  prepare(sql) { return new Statement(sql); },
  batch(statements) {
    db.exec("BEGIN");
    try { const out = statements.map(statement => statement.run()); db.exec("COMMIT"); return out; }
    catch (error) { db.exec("ROLLBACK"); throw error; }
  },
};
const env = { DB };

const digest = async text => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text))))].map(x => x.toString(16).padStart(2, "0")).join("");
const adminToken = "admin-test-token";
db.prepare("INSERT INTO admin_accounts(id,email,password_hash) VALUES('primary','admin@example.test','unused')").run();
db.prepare("INSERT INTO admin_sessions(token_hash,expires_at) VALUES(?,?)").run(await digest(adminToken), Date.now() + 3600000);

const call = (handler, token, method = "GET", body) => handler({
  request: new Request("https://baynzo.test/api/admin/finance", {
    method,
    headers: token ? { Cookie: `mashro3_admin=${token}`, "Content-Type": "application/json" } : { "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }),
  env,
});
const json = async response => ({ status: response.status, body: await response.json() });

assert.equal((await json(await call(onRequestGet, ""))).status, 401, "finance must stay behind the admin session");

const empty = await json(await call(onRequestGet, adminToken));
assert.equal(empty.status, 200, "the finance endpoint must answer 200 on a fresh database");
assert.ok(Array.isArray(empty.body.entries), "finance must return an entries array");
assert.ok(Array.isArray(empty.body.monthly), "finance must return a monthly array");
assert.match(String(empty.body.summary.current_month), /^\d{4}-\d{2}$/, "finance must report the current month");

const created = await json(await call(onRequestPost, adminToken, "POST", { amount_egp: 250.5, category: "استضافة وخدمات", description: "اختبار المصروفات" }));
assert.equal(created.status, 201, "an admin must be able to record an expense");
assert.equal(Number(db.prepare("SELECT COUNT(*) n FROM platform_expenses").get().n), 1);

const filled = await json(await call(onRequestGet, adminToken));
assert.equal(filled.status, 200);
assert.equal(filled.body.entries.length, 1, "the new expense must appear in the ledger");
assert.equal(filled.body.summary.expenses, 250.5, "the expense must land in the summary");
const month = filled.body.monthly.find(row => row.month === filled.body.summary.current_month);
assert.equal(month.expenses, 250.5, "the expense must land in the current month");

console.log(`Admin finance verified on a fresh database: ${migrations.length} migrations, four restored tables, expense ledger round trip`);

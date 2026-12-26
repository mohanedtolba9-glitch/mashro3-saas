/* Guards the platform administrator's coupon editing.
 *
 *   node scripts/test-admin-coupon-editing.mjs
 *
 * The console used to create a coupon and switch it off, and nothing else: a
 * personal code created with 100 uses could not be cut to one, a wrong
 * percentage could not be corrected, an end date could not be added or removed,
 * and a code made by mistake could not be deleted. These tests run the real
 * route handler against a real SQLite database built from schema.sql and the
 * migrations:
 *
 *  1. The list carries the code, percentage, uses so far, the limit, the end
 *     date and the active state the console shows.
 *  2. Cutting a 100-use code to one use changes only the limit: the percentage
 *     and the missing end date stay exactly as they were.
 *  3. The percentage can be changed on its own, and the use limit survives it.
 *  4. An end date can be set, moved and cleared.
 *  5. The active switch still works, and is audited under its own action name.
 *  6. Bad values are refused and leave the row untouched.
 *  7. An unused coupon deletes outright; a used one needs the console's
 *     confirmation, and then goes with its usage history.
 *  8. A coupon edit without an administrator session is refused with 401.
 */
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {dirname, resolve} from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = file => readFile(resolve(root, file), "utf8");

const MIGRATIONS = [
  "0003_commerce_and_recovery.sql",
  "0004_owner_recovery.sql",
  "0005_subscriptions_and_plan_limits.sql",
  "0006_account_monthly_pricing.sql",
  "0007_payment_settings_and_themes.sql",
  "0008_customer_support.sql",
  "0009_renewal_requests.sql",
  "0010_support_agents.sql",
  "0011_plan_change_requests.sql",
  "0012_plan_payment_intents.sql",
  "0013_admin_app_devices.sql",
  "0014_annual_subscriptions.sql",
  "0015_store_telegram_chat.sql",
  "0016_coupons_and_chat_controls.sql",
  "0017_admin_audit_and_call_permissions.sql",
  "0018_customer_notifications_feedback.sql",
  "0019_support_read_receipts_replies.sql",
  "0020_support_messenger_controls.sql",
  "0021_support_calls.sql",
  "0022_customer_success_automation.sql",
  "0023_customer_success_idempotency.sql",
  "0029_account_moderation_archive.sql",
  "0032_customer_device_bans.sql",
  "0036_email_auth_and_customer_quick_login.sql",
  "0037_support_owner_approvals_and_audit.sql",
  "0038_correct_legacy_support_message.sql",
  "0041_one_time_plans.sql",
  "0042_plan_payment_review.sql"
];

const db = new DatabaseSync(":memory:");
db.exec("PRAGMA foreign_keys=OFF");
db.exec(await read("schema.sql"));
for (const file of MIGRATIONS) db.exec(await read("migrations/" + file));

const env = {
  DB: {
    prepare(sql) {
      return {
        _params: [],
        bind(...params) { this._params = params; return this; },
        async first() {
          const row = db.prepare(sql).get(...this._params);
          return row === undefined ? null : row;
        },
        async all() { return {results: db.prepare(sql).all(...this._params)}; },
        async run() {
          const info = db.prepare(sql).run(...this._params);
          return {meta: {changes: Number(info.changes)}, changes: Number(info.changes)};
        }
      };
    },
    async batch(statements) {
      const out = [];
      for (const statement of statements) out.push(await statement.run());
      return out;
    }
  }
};

const {onRequestGet, onRequestPatch, onRequestDelete} = await import("../functions/api/admin/coupons.js");

/* ---- an administrator session -------------------------------------------- */
const token = "admin-session-token-for-coupon-tests";
const hash = async value => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)))]
  .map(x => x.toString(16).padStart(2, "0")).join("");
db.prepare("INSERT OR IGNORE INTO admin_accounts(id,email,password_hash) VALUES('primary','owner@baynzo.test','x')").run();
db.prepare("INSERT INTO admin_sessions(token_hash,expires_at) VALUES(?,?)").run(await hash(token), Date.now() + 3600000);
db.prepare("INSERT INTO admin_devices(token_hash,expires_at) VALUES(?,?)").run(await hash(token), Date.now() + 3600000);

const request = (method, body, query = "", {signedIn = true} = {}) => new Request(`https://baynzo.test/api/admin/coupons${query}`, {
  method,
  headers: {
    "Content-Type": "application/json",
    ...(signedIn ? {Cookie: "mashro3_admin=" + token} : {})
  },
  body: body === undefined ? undefined : JSON.stringify(body)
});

/* ---- fixtures ------------------------------------------------------------ */
db.prepare("INSERT INTO subscription_coupons(id,code,discount_percent,max_uses,is_active,expires_at) VALUES(?,?,?,?,?,?)")
  .run("coupon-misk", "MISK20", 20, 100, 1, null);
db.prepare("INSERT INTO subscription_coupons(id,code,discount_percent,max_uses,is_active,expires_at) VALUES(?,?,?,?,?,?)")
  .run("coupon-used", "USED10", 10, 5, 1, null);
db.prepare("INSERT INTO users(id,name,email,password_hash) VALUES('user-1','Merchant','merchant@example.test','x')").run();
db.prepare("INSERT INTO stores(id,owner_id,name,slug) VALUES('store-1','user-1','Store','store')").run();
db.prepare("INSERT INTO coupon_redemptions(id,coupon_id,store_id,reference_id,reference_type,status) VALUES(?,?,?,?,?,?)")
  .run("redemption-1", "coupon-used", "store-1", "intent-1", "plan", "redeemed");

const couponRow = id => db.prepare("SELECT * FROM subscription_coupons WHERE id=?").get(id);
const auditActions = () => db.prepare("SELECT action,details_json FROM admin_audit_logs ORDER BY created_at,rowid").all().map(r => r.action);

/* 1. The list the console renders. */
{
  const listed = await (await onRequestGet({request: request("GET"), env})).json();
  const misk = listed.coupons.find(c => c.code === "MISK20");
  const used = listed.coupons.find(c => c.code === "USED10");
  assert.ok(misk && used, "both coupons must be listed");
  assert.equal(misk.discount_percent, 20);
  assert.equal(misk.max_uses, 100);
  assert.equal(misk.is_active, 1);
  assert.equal(misk.expires_at, null);
  assert.equal(Number(misk.used_count), 0);
  assert.equal(Number(used.used_count), 1, "uses so far must count redeemed uses");
  assert.equal(Number(used.reserved_count), 0);
}

/* 2. The personal coupon: 100 uses down to one, everything else untouched. */
{
  const response = await onRequestPatch({request: request("PATCH", {id: "coupon-misk", max_uses: 1}), env});
  assert.equal(response.status, 200);
  const row = couponRow("coupon-misk");
  assert.equal(row.max_uses, 1, "the use limit must be one");
  assert.equal(row.discount_percent, 20, "the percentage must not move");
  assert.equal(row.expires_at, null, "an absent end date must stay absent");
  assert.equal(row.is_active, 1, "the coupon must stay active");
  assert.ok(auditActions().includes("coupon_updated"), "the edit must be audited");
}

/* 3. The percentage alone, with the use limit surviving it. */
{
  const response = await onRequestPatch({request: request("PATCH", {id: "coupon-misk", discount_percent: 25}), env});
  assert.equal(response.status, 200);
  const row = couponRow("coupon-misk");
  assert.equal(row.discount_percent, 25);
  assert.equal(row.max_uses, 1, "changing the percentage must not reset the use limit");
}

/* 4. An end date: set, moved, cleared. */
{
  const first = Date.UTC(2027, 0, 31, 23, 59, 59);
  const second = Date.UTC(2027, 5, 30, 23, 59, 59);
  assert.equal((await onRequestPatch({request: request("PATCH", {id: "coupon-misk", expires_at: first}), env})).status, 200);
  assert.equal(couponRow("coupon-misk").expires_at, first);
  assert.equal((await onRequestPatch({request: request("PATCH", {id: "coupon-misk", expires_at: second}), env})).status, 200);
  assert.equal(couponRow("coupon-misk").expires_at, second);
  assert.equal((await onRequestPatch({request: request("PATCH", {id: "coupon-misk", expires_at: null}), env})).status, 200);
  assert.equal(couponRow("coupon-misk").expires_at, null, "a null end date must clear it");
}

/* 5. The active switch keeps its own audit name. */
{
  assert.equal((await onRequestPatch({request: request("PATCH", {id: "coupon-misk", is_active: false}), env})).status, 200);
  assert.equal(couponRow("coupon-misk").is_active, 0);
  assert.ok(auditActions().includes("coupon_deactivated"));
  assert.equal((await onRequestPatch({request: request("PATCH", {id: "coupon-misk", is_active: true}), env})).status, 200);
  assert.equal(couponRow("coupon-misk").is_active, 1);
  assert.ok(auditActions().includes("coupon_activated"));
}

/* 6. Bad values are refused, and the row is left alone. */
{
  const before = couponRow("coupon-misk");
  for (const [payload, why] of [
    [{id: "coupon-misk", discount_percent: 0}, "a zero percentage"],
    [{id: "coupon-misk", discount_percent: 100}, "a 100% discount"],
    [{id: "coupon-misk", discount_percent: "abc"}, "a non-numeric percentage"],
    [{id: "coupon-misk", max_uses: 0}, "a zero use limit"],
    [{id: "coupon-misk", max_uses: 1.5}, "a fractional use limit"],
    [{id: "coupon-misk", expires_at: "not-a-date"}, "an unreadable end date"],
    [{id: "coupon-misk", is_active: "yes"}, "a non-boolean switch"],
    [{id: "coupon-misk"}, "no field at all"]
  ]) {
    const response = await onRequestPatch({request: request("PATCH", payload), env});
    assert.equal(response.status, 400, `${why} must be refused`);
    assert.deepEqual(couponRow("coupon-misk"), before, `${why} must leave the coupon untouched`);
  }
  const missing = await onRequestPatch({request: request("PATCH", {id: "no-such-coupon", max_uses: 2}), env});
  assert.equal(missing.status, 404, "an unknown coupon must answer 404");
}

/* 7. Deleting: an unused coupon goes at once, a used one needs confirmation. */
{
  db.prepare("INSERT INTO subscription_coupons(id,code,discount_percent,max_uses,is_active) VALUES(?,?,?,?,?)")
    .run("coupon-spare", "SPARE5", 5, 10, 1);
  const deleted = await onRequestDelete({request: request("DELETE", undefined, "?id=coupon-spare"), env});
  assert.equal(deleted.status, 200);
  assert.equal(couponRow("coupon-spare"), undefined, "an unused coupon must be gone");

  const refused = await onRequestDelete({request: request("DELETE", undefined, "?id=coupon-used"), env});
  assert.equal(refused.status, 409, "a used coupon must need confirmation");
  assert.ok(couponRow("coupon-used"), "the refused coupon must still exist");

  const forced = await onRequestDelete({request: request("DELETE", undefined, "?id=coupon-used&force=1"), env});
  assert.equal(forced.status, 200);
  assert.equal(couponRow("coupon-used"), undefined);
  assert.equal(
    db.prepare("SELECT COUNT(*) count FROM coupon_redemptions WHERE coupon_id=?").get("coupon-used").count,
    0,
    "the usage history of a deleted coupon goes with it"
  );
  assert.ok(auditActions().includes("coupon_deleted"));
}

/* 8. No administrator session, no edit. */
{
  const response = await onRequestPatch({request: request("PATCH", {id: "coupon-misk", max_uses: 9}, "", {signedIn: false}), env});
  assert.equal(response.status, 401);
  assert.equal(couponRow("coupon-misk").max_uses, 1, "an unsigned request must not change the coupon");
  const deletion = await onRequestDelete({request: request("DELETE", undefined, "?id=coupon-misk", {signedIn: false}), env});
  assert.equal(deletion.status, 401);
  assert.ok(couponRow("coupon-misk"), "an unsigned request must not delete the coupon");
}

console.log("Coupon editing: list shape, use limit, percentage, end date, active switch, validation, deletion and authorization all hold");

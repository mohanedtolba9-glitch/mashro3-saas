/* Regression test for the merchant recovery-code entry on /login.
 *
 * The admin console could mint a per-store 8-digit recovery code ("كود استعادة",
 * 15 minutes, single use) but /login had no screen where a merchant could enter it:
 * the only password reset there was the 6-digit email flow, whose endpoint rejects
 * an 8-digit code. This test pins the three things that were missing:
 *   1. the form posts {email, code, password} to /api/auth/recovery/reset,
 *   2. the 8-digit path is reachable from /login and is not the 6-digit form,
 *   3. the backend accepts that shape and returns its own errors for bad codes.
 */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { buildDictionary, createTranslator } from "../src/ui-translate.js";
import {
  RECOVERY_CODE_ENDPOINT,
  recoveryCodeToggleHtml,
  recoveryCodePanelHtml,
  readRecoveryCodeForm,
  validateRecoveryCodeForm,
  submitRecoveryCode
} from "../src/owner-recovery.js";
import { onRequestPost } from "../functions/api/auth/recovery/reset.js";
import { verifyPassword } from "../functions/api/_lib.js";

const app = await readFile(new URL("../src/app.js", import.meta.url), "utf8");

/* ---- 1. The form posts to the recovery endpoint with the backend's shape ---- */

assert.equal(RECOVERY_CODE_ENDPOINT, "/api/auth/recovery/reset");

const form = new FormData();
form.set("email", " BaynzoTest1013@GuerrillaMailBlock.com ");
form.set("code", " 1234 5678 ");
form.set("password", "NewPass-2026!");
const values = readRecoveryCodeForm(form);
assert.deepEqual(values, {
  email: "baynzotest1013@guerrillamailblock.com",
  code: "12345678",
  password: "NewPass-2026!"
}, "the form must trim the email and strip spaces pasted into the code");
assert.equal(validateRecoveryCodeForm(values), null);

const calls = [];
const stubApi = async (url, options) => { calls.push({ url, options }); return { ok: true, message: "Password updated." }; };
await submitRecoveryCode(stubApi, values);
assert.equal(calls.length, 1);
assert.equal(calls[0].url, "/api/auth/recovery/reset");
assert.equal(calls[0].options.method, "POST");
assert.deepEqual(JSON.parse(calls[0].options.body), {
  email: "baynzotest1013@guerrillamailblock.com",
  code: "12345678",
  password: "NewPass-2026!"
}, "the request body must carry exactly email, code and password");

/* The 8-character minimum and the 8-digit code are enforced before the request. */
assert.equal(validateRecoveryCodeForm({ email: "owner@example.com", code: "1234567", password: "0123456789" }).field, "code");
assert.equal(validateRecoveryCodeForm({ email: "owner@example.com", code: "123456789", password: "0123456789" }).field, "code");
assert.equal(validateRecoveryCodeForm({ email: "owner@example.com", code: "12345678", password: "1234567" }).field, "password");
assert.equal(validateRecoveryCodeForm({ email: "owner@example.com", code: "12345678", password: "12345678" }), null);
assert.equal(validateRecoveryCodeForm({ email: "not-an-email", code: "12345678", password: "0123456789" }).field, "email");

/* ---- 2. The 8-digit path is reachable from /login ---- */

const panel = recoveryCodePanelHtml();
assert.match(panel, /name="code"[^>]*inputmode="numeric"/);
assert.match(panel, /name="code"[^>]*pattern="\[0-9\]\{8\}"/, "the code field must accept exactly 8 digits");
assert.match(panel, /name="code"[^>]*maxlength="8"/);
assert.match(panel, /name="password"[^>]*minlength="8"/, "the new password must enforce the 8-character minimum");
assert.ok(!/\[0-9\]\{6\}/.test(panel), "the recovery-code form must not use the 6-digit email-reset shape");

const toggle = recoveryCodeToggleHtml();
assert.match(toggle, /id="ownerCodeToggle"/);
assert.match(toggle, /id="ownerCodeRecovery"/);

assert.match(app, /import \{[^}]*recoveryCodeToggleHtml[^}]*\} from "\.\/owner-recovery\.js"/);
assert.match(app, /'\+recoveryCodeToggleHtml\(\)\+'/, "/login must render the recovery-code entry point");
assert.match(app, /\$\("#ownerCodeToggle"\)\.onclick/, "the entry point must open the recovery-code form");
assert.match(app, /area\.innerHTML=recoveryCodePanelHtml\(\)/);
assert.match(app, /submitRecoveryCode\(api,values\)/);
assert.match(app, /path==="\/login"\)authPage\("login"\)/);

const loginMarkup = app.slice(app.indexOf('id="ownerForgot"'), app.indexOf('id="banAppealToggle"'));
assert.match(loginMarkup, /'\+recoveryCodeToggleHtml\(\)\+'/, "the entry point must sit with the other sign-in recovery options, inside the sign-in markup string");

/* English mode renders the whole panel: every Arabic label has a dictionary pair. */
function extractTranslations(text) {
  const writes = [];
  for (const block of text.matchAll(/Object\.assign\(translations,\s*\{([\s\S]*?)\n\}\);/g)) {
    for (const entry of block[1].matchAll(/"((?:[^"\\]|\\.)*)"\s*:\s*"((?:[^"\\]|\\.)*)"/g)) {
      writes.push([block.index + entry.index, JSON.parse(`"${entry[1]}"`), JSON.parse(`"${entry[2]}"`)]);
    }
  }
  for (const entry of text.matchAll(/translations\["((?:[^"\\]|\\.)*)"\]\s*=\s*"((?:[^"\\]|\\.)*)"/g)) {
    writes.push([entry.index, JSON.parse(`"${entry[1]}"`), JSON.parse(`"${entry[2]}"`)]);
  }
  writes.sort((a, b) => a[0] - b[0]);
  const pairs = {};
  for (const [, key, value] of writes) pairs[key] = value;
  return pairs;
}
const toEnglish = createTranslator(buildDictionary(extractTranslations(app), "en"));
const arabicLabels = [...`${toggle}${panel}`.matchAll(/>([^<>]+)</g)].map(match => match[1]).filter(text => /[\u0600-\u06FF]/.test(text));
assert.ok(arabicLabels.length >= 6, `expected the Arabic labels of the recovery form, found ${arabicLabels.length}`);
for (const label of arabicLabels) {
  const rendered = toEnglish(label);
  assert.ok(!/[\u0600-\u06FF]/.test(rendered), `English mode leaves Arabic on the recovery screen: "${label}" -> "${rendered}"`);
}

/* ---- 3. The backend accepts that shape and reports its own errors ---- */

const db = new DatabaseSync(":memory:");
db.exec(`
CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT,password_hash TEXT,is_active INTEGER DEFAULT 1);
CREATE TABLE owner_recovery_codes(user_id TEXT PRIMARY KEY,code_hash TEXT,expires_at INTEGER,attempts INTEGER DEFAULT 0,created_at INTEGER);
CREATE TABLE sessions(id_hash TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER);
INSERT INTO users(id,email,password_hash,is_active) VALUES('owner-1','owner@example.test','old:10000:old',1);
INSERT INTO sessions(id_hash,user_id,expires_at) VALUES('session-1','owner-1',9999999999999);
`);
class Statement {
  constructor(sql) { this.sql = sql; this.args = []; }
  bind(...args) { this.args = args; return this; }
  first() { return db.prepare(this.sql).get(...this.args) || null; }
  all() { return { results: db.prepare(this.sql).all(...this.args) }; }
  run() { const result = db.prepare(this.sql).run(...this.args); return { meta: { changes: Number(result.changes) } }; }
}
const env = { DB: { prepare(sql) { return new Statement(sql); }, batch(statements) { return statements.map(statement => statement.run()); } } };
const sha256 = async value => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(value))))].map(x => x.toString(16).padStart(2, "0")).join("");
const seed = async (code, { expiresIn = 15 * 60 * 1000, attempts = 0 } = {}) => {
  db.prepare("INSERT INTO owner_recovery_codes(user_id,code_hash,expires_at,attempts,created_at) VALUES(?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET code_hash=excluded.code_hash,expires_at=excluded.expires_at,attempts=excluded.attempts")
    .run("owner-1", await sha256(code), Date.now() + expiresIn, attempts, Date.now());
};
const post = payload => onRequestPost({
  request: new Request("https://baynzo.test/api/auth/recovery/reset", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  }),
  env
});

await seed("12345678");
const wrong = await post({ email: "owner@example.test", code: "87654321", password: "NewPass-2026!" });
assert.equal(wrong.status, 400);
assert.equal((await wrong.json()).error, "Email or recovery code is incorrect", "a wrong code must surface the backend's own message");
assert.equal(db.prepare("SELECT attempts FROM owner_recovery_codes WHERE user_id='owner-1'").get().attempts, 1);

const shortCode = await post({ email: "owner@example.test", code: "123456", password: "NewPass-2026!" });
assert.equal(shortCode.status, 400);
assert.match((await shortCode.json()).error, /8-digit recovery code/, "the 6-digit email-reset shape must be rejected here");

const shortPassword = await post({ email: "owner@example.test", code: "12345678", password: "1234567" });
assert.equal(shortPassword.status, 400);
assert.match((await shortPassword.json()).error, /at least 8 characters/);
/* Eight is enough here now, the same as sign-up: the reset must not ask for more. */
const eightPassword = await post({ email: "owner@example.test", code: "12345678", password: "12345678" });
assert.equal(eightPassword.status, 200, "an eight-character password must be accepted by the recovery reset");

await seed("12345678", { expiresIn: -1000 });
const expired = await post({ email: "owner@example.test", code: "12345678", password: "NewPass-2026!" });
assert.equal(expired.status, 400);
assert.match((await expired.json()).error, /invalid or expired/);

await seed("12345678", { attempts: 5 });
const locked = await post({ email: "owner@example.test", code: "12345678", password: "NewPass-2026!" });
assert.equal(locked.status, 429);
assert.match((await locked.json()).error, /Too many attempts/);

await seed("12345678");
const ok = await post({ email: "Owner@Example.Test", code: "12345678", password: "NewPass-2026!" });
assert.equal(ok.status, 200);
assert.equal((await ok.json()).ok, true);
const record = db.prepare("SELECT password_hash FROM users WHERE id='owner-1'").get().password_hash;
assert.equal(await verifyPassword("NewPass-2026!", record), true, "the recovery reset must set the new password");
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM owner_recovery_codes").get().n, 0, "a used code must be deleted");
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sessions").get().n, 0, "a password change must end the account's sessions");

const reused = await post({ email: "owner@example.test", code: "12345678", password: "AnotherPass-2026!" });
assert.equal(reused.status, 400, "a single-use code must not work twice");

console.log("Merchant recovery code: /login reaches an 8-digit form that posts {email, code, password} to /api/auth/recovery/reset; the endpoint accepts it once and reports its own errors.");

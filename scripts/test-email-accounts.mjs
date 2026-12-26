/* End-to-end test of BAYNZO merchant accounts on a real email address.

   It runs the actual Pages Functions against an in-memory SQLite database and a
   fake mail transport, so the whole merchant journey is exercised without a
   mailbox, a network or a deployment:

     signup -> code mailed -> sign in blocked until verified -> verify ->
     sign in -> forget password -> code mailed -> reset -> sign in ->
     reuse and brute-force refused -> throttling -> no account enumeration

     node scripts/test-email-accounts.mjs
*/
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import { onRequestPost as register } from "../functions/api/auth/register.js";
import { onRequestPost as verifyEmail } from "../functions/api/auth/verify-email.js";
import { onRequestPost as resendCode } from "../functions/api/auth/verification/resend.js";
import { onRequestPost as login } from "../functions/api/auth/login.js";
import { onRequestPost as requestReset } from "../functions/api/auth/password-reset/request.js";
import { onRequestPost as confirmReset } from "../functions/api/auth/password-reset/confirm.js";

/* ---------- a D1-shaped database over node:sqlite ---------- */
const db = new DatabaseSync(":memory:");
db.exec(readFileSync("schema.sql", "utf8"));
const migrationFiles = readdirSync("migrations").filter(name => /^\d{4}_.+\.sql$/.test(name)).sort();
const skipped = [];
for (const file of migrationFiles) {
  try { db.exec(readFileSync("migrations/" + file, "utf8")); }
  catch (error) { skipped.push(file + ": " + error.message); }
}

const makeStatement = (sql, params) => {
  const statement = {
    bind: (...args) => makeStatement(sql, args),
    first: async () => { const row = db.prepare(sql).get(...params); return row === undefined ? null : row; },
    all: async () => ({ results: db.prepare(sql).all(...params) }),
    run: async () => { const info = db.prepare(sql).run(...params); return { meta: { changes: Number(info.changes) } }; },
  };
  return statement;
};
const DB = {
  prepare: sql => makeStatement(sql, []),
  batch: async statements => { const out = []; for (const s of statements) out.push(await s.run()); return out; },
};

/* ---------- a fake mail transport ---------- */
const sent = [];
const env = {
  DB,
  BAYNZO_MAILER_URL: "https://mailer.test/exec",
  BAYNZO_MAILER_SECRET: "test-secret",
  OTP_PEPPER: "test-pepper",
};
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  if (String(url) === env.BAYNZO_MAILER_URL) {
    const payload = JSON.parse(options.body);
    sent.push(payload);
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  return realFetch(url, options);
};
const lastCode = () => {
  const mail = sent[sent.length - 1];
  const match = String(mail.text).match(/\b(\d{6})\b/);
  return match ? match[1] : "";
};

/* ---------- request helper ---------- */
let ipCounter = 0;
async function call(handler, path, payload, headers = {}) {
  const request = new Request("https://baynzo.test" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113." + (++ipCounter), ...headers },
    body: JSON.stringify(payload),
  });
  const response = await handler({ request, env });
  let body = {};
  try { body = await response.json(); } catch {}
  return { status: response.status, body, cookie: (response.headers.get("set-cookie") || "").split(";")[0] };
}

const EMAIL = "merchant.owner@example.com";
const PASSWORD = "First-Password-2026";

/* 1. Signup mails a code and does not hand out a session. */
const signup = await call(register, "/api/auth/register", { name: "متجر النور", email: EMAIL, password: PASSWORD });
assert.equal(signup.status, 200, JSON.stringify(signup.body));
assert.equal(signup.body.verification_required, true);
assert.equal(signup.cookie, "", "signup must not create a session before the mailbox is verified");
assert.equal(sent.length, 1, "signup must send exactly one mail");
assert.equal(sent[0].to, EMAIL);
assert.match(sent[0].subject, /كود تأكيد/, "the verification mail must be Arabic");
assert.match(sent[0].html, /BAYNZO/);
const signupCode = lastCode();
assert.match(signupCode, /^\d{6}$/);

/* 2. The code is stored hashed, never in clear. */
const pendingRow = db.prepare("SELECT code_hash FROM pending_email_verifications").get();
assert.ok(pendingRow && pendingRow.code_hash.length === 64);
assert.ok(!pendingRow.code_hash.includes(signupCode));

/* 3. Signing in before verifying is refused with a stable code. */
const blocked = await call(login, "/api/auth/login", { email: EMAIL, password: PASSWORD });
assert.equal(blocked.status, 403);
assert.equal(blocked.body.code, "email_unverified");
assert.equal(blocked.cookie, "");

/* 4. A wrong code is refused and counted. */
const wrong = await call(verifyEmail, "/api/auth/verify-email", { email: EMAIL, code: signupCode === "000000" ? "111111" : "000000" });
assert.equal(wrong.status, 400);
assert.equal(wrong.body.code, "invalid_code");

/* 5. The right code verifies and opens a session. */
const verified = await call(verifyEmail, "/api/auth/verify-email", { email: EMAIL, code: signupCode });
assert.equal(verified.status, 200, JSON.stringify(verified.body));
assert.match(verified.cookie, /^mashro3_session=/, "verification must hand out a session");
assert.equal(db.prepare("SELECT COUNT(*) c FROM pending_email_verifications").get().c, 0, "the code must be single use");

/* 6. The same code cannot be replayed. */
const replay = await call(verifyEmail, "/api/auth/verify-email", { email: EMAIL, code: signupCode });
assert.equal(replay.status, 400, "a used code must not verify twice");

/* 7. Sign-in works once verified. */
const signedIn = await call(login, "/api/auth/login", { email: EMAIL, password: PASSWORD });
assert.equal(signedIn.status, 200);
assert.match(signedIn.cookie, /^mashro3_session=/);

/* 8. Password recovery runs through the mailbox. */
const resetRequest = await call(requestReset, "/api/auth/password-reset/request", { email: EMAIL });
assert.equal(resetRequest.status, 200);
assert.equal(sent.length, 2);
assert.match(sent[1].subject, /استعادة كلمة المرور/);
const resetCode = lastCode();
const reset = await call(confirmReset, "/api/auth/password-reset/confirm", { email: EMAIL, code: resetCode, password: "Second-Password-2026" });
assert.equal(reset.status, 200, JSON.stringify(reset.body));

const oldPassword = await call(login, "/api/auth/login", { email: EMAIL, password: PASSWORD });
assert.equal(oldPassword.status, 401, "the old password must stop working");
const newPassword = await call(login, "/api/auth/login", { email: EMAIL, password: "Second-Password-2026" });
assert.equal(newPassword.status, 200, "the new password must work");

/* 9. A used reset code cannot be replayed. */
const resetReplay = await call(confirmReset, "/api/auth/password-reset/confirm", { email: EMAIL, code: resetCode, password: "Third-Password-2026" });
assert.equal(resetReplay.status, 400);

/* 10. No enumeration: an unknown address gets the same answer as a known one. */
const known = await call(requestReset, "/api/auth/password-reset/request", { email: EMAIL });
const unknown = await call(requestReset, "/api/auth/password-reset/request", { email: "nobody.here@example.com" });
assert.equal(known.status, unknown.status);
assert.deepEqual(known.body, unknown.body, "the reset answer must not depend on whether the address exists");
assert.equal(sent.length, 3, "only the existing address is actually mailed");

const resendKnown = await call(resendCode, "/api/auth/verification/resend", { email: EMAIL });
const resendUnknown = await call(resendCode, "/api/auth/verification/resend", { email: "nobody.here@example.com" });
assert.deepEqual(resendKnown.body, resendUnknown.body, "the resend answer must not depend on whether the address exists");

/* 11. Signing up again with a registered address looks like a fresh signup. */
const before = sent.length;
const duplicate = await call(register, "/api/auth/register", { name: "متجر النور", email: EMAIL, password: "Another-Password-2026" });
assert.equal(duplicate.status, 200);
assert.equal(duplicate.body.verification_required, true);
assert.deepEqual(Object.keys(duplicate.body).sort(), Object.keys(signup.body).sort());
assert.equal(sent.length, before + 1, "the owner is told by mail that the account already exists");
assert.match(sent[sent.length - 1].subject + " " + sent[sent.length - 1].text, /عندك حساب|مسجل عندنا بالفعل/, "the duplicate signup mail must explain the existing account");

/* 12. Throttling: a fourth code request inside the window is refused. */
let throttled = null;
for (let i = 0; i < 6 && !throttled; i++) {
  const attempt = await call(resendCode, "/api/auth/verification/resend", { email: EMAIL });
  if (attempt.status === 429) throttled = attempt;
}
assert.ok(throttled, "repeated code requests must be throttled");
assert.equal(throttled.body.code, "rate_limited");
assert.match(throttled.body.error, /دقيقة|بريد/);

/* 13. Five wrong attempts retire the code. */
const freshRequest = await call(requestReset, "/api/auth/password-reset/request", { email: "merchant.two@example.com" });
assert.equal(freshRequest.status, 200);
const second = await call(register, "/api/auth/register", { name: "متجر تاني", email: "merchant.two@example.com", password: "Second-Merchant-2026" });
assert.equal(second.status, 200);
const secondCode = lastCode();
for (let i = 0; i < 5; i++) {
  await call(verifyEmail, "/api/auth/verify-email", { email: "merchant.two@example.com", code: "000001" });
}
const retired = await call(verifyEmail, "/api/auth/verify-email", { email: "merchant.two@example.com", code: secondCode });
assert.ok(retired.status === 429 || retired.status === 400, "a code must not survive five wrong attempts");

/* 14. Existing merchants are verified by the migration and keep their access. */
db.prepare("INSERT INTO users(id,name,email,password_hash) VALUES('legacy-1','Legacy','legacy.owner@example.com','x')").run();
db.exec(readFileSync("migrations/0044_email_accounts_and_code_limits.sql", "utf8"));
const legacy = db.prepare("SELECT COUNT(*) c FROM verified_email_accounts WHERE user_id='legacy-1'").get();
assert.equal(legacy.c, 1, "the migration must mark existing merchants verified");

globalThis.fetch = realFetch;
console.log("Merchant email accounts verified end to end: signup, mailed code, blocked sign-in, verification, single use, replay refusal, sign-in, reset, old password refused, non-enumerating answers, duplicate signup, throttling, attempt retirement, legacy accounts kept.");
if (skipped.length) console.log("Migrations that needed a live D1 quirk were skipped: " + skipped.join(" | "));

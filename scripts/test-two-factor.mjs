/* Optional two-factor authentication (TOTP), end to end through the real routes.
 *
 *   node scripts/test-two-factor.mjs
 *
 * The TOTP codes here are computed with node:crypto, not with the platform's own
 * helper, so the test proves the implementation agrees with an independent one
 * rather than with itself.
 *
 * What it covers:
 *  1. A merchant account is created and signed in exactly as before.
 *  2. An account that never turned 2FA on signs in exactly as before: one request,
 *     one session, no challenge.
 *  3. Setting it up returns a secret, an otpauth URL and a QR symbol, and enabling
 *     needs a correct code from that secret.
 *  4. With it on, a correct password alone creates no session; the answer carries a
 *     challenge instead.
 *  5. The right code finishes the sign-in, a wrong one does not, and the same code
 *     cannot be used twice.
 *  6. A recovery code signs in once and only once.
 *  7. Turning it off needs the password AND a current code; a wrong password is
 *     refused even with the right code.
 *  8. After it is off, sign-in is one step again.
 *  9. The admin account has the same feature on its own sign-in.
 * 10. Five wrong codes kill the challenge.
 */
import assert from "node:assert/strict";
import {createHash, createHmac} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {dirname, resolve} from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => readFile(resolve(root, file), "utf8");

const MIGRATIONS = [
  "0002_admin_security.sql",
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
  "0026_storefront_loyalty_consent.sql",
  "0027_subscription_pause.sql",
  "0029_account_moderation_archive.sql",
  "0032_customer_device_bans.sql",
  "0036_email_auth_and_customer_quick_login.sql",
  "0037_support_owner_approvals_and_audit.sql",
  "0038_correct_legacy_support_message.sql",
  "0041_one_time_plans.sql",
  "0042_plan_payment_review.sql",
  "0044_email_accounts_and_code_limits.sql",
  "0045_order_numbers.sql",
  "0047_product_options.sql",
  "0048_product_images.sql",
  "0050_whatsapp_order_button.sql",
  "0051_order_track_token.sql",
  "0052_order_phone_confirmation.sql",
  "0053_product_low_stock_threshold.sql",
  "0055_totp_two_factor.sql",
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
        },
      };
    },
    async batch(statements) {
      const out = [];
      for (const statement of statements) out.push(await statement.run());
      return out;
    },
  },
};

const register = await import("../functions/api/auth/register.js");
const login = await import("../functions/api/auth/login.js");
const adminLogin = await import("../functions/api/admin/auth/login.js");
const status = await import("../functions/api/auth/2fa/status.js");
const setup = await import("../functions/api/auth/2fa/setup.js");
const enable = await import("../functions/api/auth/2fa/enable.js");
const disable = await import("../functions/api/auth/2fa/disable.js");
const pinSetup = await import("../functions/api/auth/pin/setup.js");
const pinLogin = await import("../functions/api/auth/pin/login.js");
const ownerRecovery = await import("../functions/api/auth/recovery/reset.js");
const adminRecovery = await import("../functions/api/admin/auth/recovery/reset.js");
const verify = await import("../functions/api/auth/2fa/verify.js");
const adminSetup = await import("../functions/api/admin/auth/2fa/setup.js");
const adminEnable = await import("../functions/api/admin/auth/2fa/enable.js");
const adminVerifyStatus = await import("../functions/api/admin/auth/2fa/status.js");
const {passwordRecord} = await import("../functions/api/_lib.js");

/* ---- an independent TOTP, so the test is not the code checking itself ------ */
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32Decode(text) {
  let bits = 0, value = 0;
  const out = [];
  for (const char of String(text).toUpperCase().replace(/[^A-Z2-7]/g, "")) {
    value = (value << 5) | B32.indexOf(char);
    bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 0xff); bits -= 8; }
  }
  return Buffer.from(out);
}
function totpNow(secret, offsetSteps = 0) {
  const step = Math.floor(Date.now() / 30000) + offsetSteps;
  const buffer = Buffer.alloc(8);
  buffer.writeUInt32BE(Math.floor(step / 2 ** 32), 0);
  buffer.writeUInt32BE(step >>> 0, 4);
  const mac = createHmac("sha1", base32Decode(secret)).update(buffer).digest();
  const offset = mac[mac.length - 1] & 0x0f;
  const binary = ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return String(binary % 1e6).padStart(6, "0");
}

/* ---- request helper ------------------------------------------------------- */
let ipCounter = 0;
const nextIp = () => "203.0.113." + (++ipCounter % 250);
async function call(handler, method, path, payload, {cookie = "", ip = nextIp(), headers: extra = {}} = {}) {
  const headers = {"Content-Type": "application/json", "CF-Connecting-IP": ip, "User-Agent": "TwoFactorTest/1.0", ...extra};
  if (cookie) headers.Cookie = cookie;
  const request = new Request("https://baynzo.test" + path, {
    method,
    headers,
    body: method === "GET" ? undefined : JSON.stringify(payload ?? {}),
  });
  const response = await handler({request, env});
  let body = {};
  try { body = await response.json(); } catch {}
  const setCookie = (response.headers.get("set-cookie") || "").split(";")[0];
  return {status: response.status, body, cookie: setCookie};
}

const EMAIL = "twofactor.owner@example.com";
const PASSWORD = "merchant-pass-2027";

/* ---- 1. a merchant account, created exactly as before -------------------- */
const signup = await call(register.onRequestPost, "POST", "/api/auth/register", {name: "متجر تجربة", email: EMAIL, password: PASSWORD});
assert.equal(signup.status, 200, JSON.stringify(signup.body));
assert.ok(signup.cookie.startsWith("mashro3_session="), "signup without a mail driver signs the merchant in");

/* ---- 2. an account without 2FA signs in exactly as before ---------------- */
const plain = await call(login.onRequestPost, "POST", "/api/auth/login", {email: EMAIL, password: PASSWORD});
assert.equal(plain.status, 200);
assert.equal(plain.body.two_factor_required, undefined, "no challenge is raised for an account that never opted in");
assert.ok(plain.cookie.startsWith("mashro3_session="), "and the session is handed out in one step");

/* A quick PIN is set now, while the account has no second factor, so the case
   below is about an account that had one and then turned 2FA on. */
const pinDevice = {"X-KHOFASH-DEVICE": "device-abc-123"};
const pinBefore = await call(pinSetup.onRequestPost, "POST", "/api/auth/pin/setup", {pin: "123456"}, {cookie: plain.cookie, headers: pinDevice, ip: "198.51.100.77"});
assert.equal(pinBefore.status, 200, "a PIN can be set while 2FA is off: " + JSON.stringify(pinBefore.body));

/* ---- 3. setup and enable ------------------------------------------------- */
const anonymousSetup = await call(setup.onRequestPost, "POST", "/api/auth/2fa/setup", {});
assert.equal(anonymousSetup.status, 401, "setup needs a session");

const started = await call(setup.onRequestPost, "POST", "/api/auth/2fa/setup", {}, {cookie: plain.cookie});
assert.equal(started.status, 200, JSON.stringify(started.body));
assert.match(started.body.secret, /^[A-Z2-7]{20,}$/, "the secret is base32");
assert.match(started.body.otpauth_url, /^otpauth:\/\/totp\/BAYNZO%3A/, "the app can be pointed at it with a URI");
assert.match(started.body.qr_svg, /^<svg/, "the QR symbol is drawn by the platform");

const wrongEnable = await call(enable.onRequestPost, "POST", "/api/auth/2fa/enable", {code: "000000"}, {cookie: plain.cookie});
assert.equal(wrongEnable.status, 400, "a wrong code does not enable anything");

const enabled = await call(enable.onRequestPost, "POST", "/api/auth/2fa/enable", {code: totpNow(started.body.secret)}, {cookie: plain.cookie});
assert.equal(enabled.status, 200, JSON.stringify(enabled.body));
assert.equal(enabled.body.recovery_codes.length, 10, "ten recovery codes are issued once");
const recoveryCodes = enabled.body.recovery_codes;
const afterEnable = await call(status.onRequestGet, "GET", "/api/auth/2fa/status", null, {cookie: plain.cookie});
assert.equal(afterEnable.body.enabled, true);
assert.equal(afterEnable.body.recovery_codes_left, 10);

/* ---- 3b. the quick PIN cannot be a way around the second factor --------- */
const pinLoginNow = await call(pinLogin.onRequestPost, "POST", "/api/auth/pin/login", {email: EMAIL, pin: "123456"}, {headers: pinDevice, ip: "198.51.100.77"});
assert.equal(pinLoginNow.status, 403, "once 2FA is on, the quick PIN is refused");
assert.equal(pinLoginNow.body.code, "two_factor_enabled");
assert.equal(pinLoginNow.cookie, "", "and it opens no session");

/* ---- 4. a correct password alone creates no session ---------------------- */
const twoStep = await call(login.onRequestPost, "POST", "/api/auth/login", {email: EMAIL, password: PASSWORD});
assert.equal(twoStep.status, 200);
assert.equal(twoStep.body.two_factor_required, true, "the answer asks for the code");
assert.match(twoStep.body.challenge, /^[0-9a-f]{64}$/, "the challenge is a 32-byte token");
assert.equal(twoStep.cookie, "", "and no session cookie is set");

/* ---- 5. the code finishes it, once --------------------------------------- */
const badCode = await call(verify.onRequestPost, "POST", "/api/auth/2fa/verify", {challenge: twoStep.body.challenge, code: "000000"});
assert.equal(badCode.status, 401, "a wrong code is refused");
assert.equal(badCode.body.code, "invalid_code");

const goodCode = totpNow(started.body.secret);
const signedIn = await call(verify.onRequestPost, "POST", "/api/auth/2fa/verify", {challenge: twoStep.body.challenge, code: goodCode});
assert.equal(signedIn.status, 200, JSON.stringify(signedIn.body));
assert.ok(signedIn.cookie.startsWith("mashro3_session="), "the session is handed out after the code");

const replayLogin = await call(login.onRequestPost, "POST", "/api/auth/login", {email: EMAIL, password: PASSWORD});
const replay = await call(verify.onRequestPost, "POST", "/api/auth/2fa/verify", {challenge: replayLogin.body.challenge, code: goodCode});
assert.equal(replay.status, 401, "the same six digits cannot be used twice");

const expiredChallenge = await call(verify.onRequestPost, "POST", "/api/auth/2fa/verify", {challenge: twoStep.body.challenge, code: totpNow(started.body.secret)});
assert.equal(expiredChallenge.status, 401, "a challenge that was already used is gone");
assert.equal(expiredChallenge.body.code, "challenge_expired");

/* ---- 6. a recovery code signs in once ------------------------------------ */
const recoveryLogin = await call(login.onRequestPost, "POST", "/api/auth/login", {email: EMAIL, password: PASSWORD});
const withRecovery = await call(verify.onRequestPost, "POST", "/api/auth/2fa/verify", {challenge: recoveryLogin.body.challenge, code: recoveryCodes[0]});
assert.equal(withRecovery.status, 200, JSON.stringify(withRecovery.body));
assert.equal(withRecovery.body.recovery_code_used, true);
assert.ok(withRecovery.cookie.startsWith("mashro3_session="));
const left = await call(status.onRequestGet, "GET", "/api/auth/2fa/status", null, {cookie: plain.cookie});
assert.equal(left.body.recovery_codes_left, 9, "one recovery code is spent");

const reuseLogin = await call(login.onRequestPost, "POST", "/api/auth/login", {email: EMAIL, password: PASSWORD});
const reused = await call(verify.onRequestPost, "POST", "/api/auth/2fa/verify", {challenge: reuseLogin.body.challenge, code: recoveryCodes[0]});
assert.equal(reused.status, 401, "the same recovery code is refused the second time");

/* ---- 7. turning it off needs both factors -------------------------------- */
const wrongPassword = await call(disable.onRequestPost, "POST", "/api/auth/2fa/disable", {password: "not-the-password", code: totpNow(started.body.secret)}, {cookie: plain.cookie});
assert.equal(wrongPassword.status, 403, "the password is required even with a valid code");
const wrongCodeOff = await call(disable.onRequestPost, "POST", "/api/auth/2fa/disable", {password: PASSWORD, code: "000000"}, {cookie: plain.cookie});
assert.equal(wrongCodeOff.status, 400, "the code is required even with the right password");
const turnedOff = await call(disable.onRequestPost, "POST", "/api/auth/2fa/disable", {password: PASSWORD, code: totpNow(started.body.secret, 1)}, {cookie: plain.cookie});
assert.equal(turnedOff.status, 200, JSON.stringify(turnedOff.body));
const statusOff = await call(status.onRequestGet, "GET", "/api/auth/2fa/status", null, {cookie: plain.cookie});
assert.equal(statusOff.body.enabled, false);

/* ---- 8. one step again --------------------------------------------------- */
const backToOne = await call(login.onRequestPost, "POST", "/api/auth/login", {email: EMAIL, password: PASSWORD});
assert.equal(backToOne.status, 200);
assert.equal(backToOne.body.two_factor_required, undefined);
assert.ok(backToOne.cookie.startsWith("mashro3_session="));

/* ---- 9. the admin account has the same feature --------------------------- */
db.prepare("INSERT OR REPLACE INTO admin_accounts(id,email,password_hash) VALUES('primary','admin@example.invalid',?)")
  .run(await passwordRecord("admin-password-2027"));
const adminIn = await call(adminLogin.onRequestPost, "POST", "/api/admin/auth/login", {email: "admin@example.invalid", password: "admin-password-2027"});
assert.equal(adminIn.status, 200, JSON.stringify(adminIn.body));
assert.ok(adminIn.cookie.startsWith("mashro3_admin="), "the admin signs in in one step while 2FA is off");

const adminStarted = await call(adminSetup.onRequestPost, "POST", "/api/admin/auth/2fa/setup", {}, {cookie: adminIn.cookie});
assert.equal(adminStarted.status, 200, JSON.stringify(adminStarted.body));
const adminEnabled = await call(adminEnable.onRequestPost, "POST", "/api/admin/auth/2fa/enable", {code: totpNow(adminStarted.body.secret)}, {cookie: adminIn.cookie});
assert.equal(adminEnabled.status, 200, JSON.stringify(adminEnabled.body));
const adminStatus = await call(adminVerifyStatus.onRequestGet, "GET", "/api/admin/auth/2fa/status", null, {cookie: adminIn.cookie});
assert.equal(adminStatus.body.enabled, true);

const adminTwoStep = await call(adminLogin.onRequestPost, "POST", "/api/admin/auth/login", {email: "admin@example.invalid", password: "admin-password-2027"});
assert.equal(adminTwoStep.body.two_factor_required, true, "the admin sign-in asks for the code too");
assert.equal(adminTwoStep.cookie, "");
const adminDone = await call(verify.onRequestPost, "POST", "/api/auth/2fa/verify", {challenge: adminTwoStep.body.challenge, code: totpNow(adminStarted.body.secret)});
assert.equal(adminDone.status, 200, JSON.stringify(adminDone.body));
assert.ok(adminDone.cookie.startsWith("mashro3_admin="), "and the admin session is created by the same code step");

/* ---- 10. five wrong codes kill the challenge ----------------------------- */
/* The merchant turned 2FA off above, so the admin account (still on) is the one
   that carries this case. */
const dying = await call(adminLogin.onRequestPost, "POST", "/api/admin/auth/login", {email: "admin@example.invalid", password: "admin-password-2027"});
assert.equal(dying.body.two_factor_required, true);
let lastAttempt = null;
for (let attempt = 1; attempt <= 5; attempt += 1) {
  lastAttempt = await call(verify.onRequestPost, "POST", "/api/auth/2fa/verify", {challenge: dying.body.challenge, code: "00000" + attempt});
}
assert.equal(lastAttempt.status, 429, "the fifth wrong code ends the challenge");
assert.equal(lastAttempt.body.code, "too_many_attempts");
const afterDeath = await call(verify.onRequestPost, "POST", "/api/auth/2fa/verify", {challenge: dying.body.challenge, code: "123456"});
assert.equal(afterDeath.status, 401, "the challenge is gone, so the right code would not help either");
assert.equal(afterDeath.body.code, "challenge_expired");

/* ---- 11. a lost phone is not a permanent lockout -------------------------- */
const sha256 = (value) => createHash("sha256").update(String(value)).digest("hex");

/* The merchant turns it on again... */
const againSetup = await call(setup.onRequestPost, "POST", "/api/auth/2fa/setup", {}, {cookie: plain.cookie});
assert.equal(againSetup.status, 200, JSON.stringify(againSetup.body));
const againEnable = await call(enable.onRequestPost, "POST", "/api/auth/2fa/enable", {code: totpNow(againSetup.body.secret)}, {cookie: plain.cookie});
assert.equal(againEnable.status, 200, JSON.stringify(againEnable.body));
assert.equal((await call(login.onRequestPost, "POST", "/api/auth/login", {email: EMAIL, password: PASSWORD})).body.two_factor_required, true);

/* ...and then loses both the app and the printed codes. The admin issues the
   eight-digit owner recovery code, which is the documented way back in. */
db.prepare("INSERT OR REPLACE INTO owner_recovery_codes(user_id,code_hash,expires_at,attempts,created_at) VALUES(?,?,?,0,?)")
  .run(db.prepare("SELECT id FROM users WHERE email=?").get(EMAIL).id, sha256("87654321"), Date.now() + 900000, Date.now());
const rescued = await call(ownerRecovery.onRequestPost, "POST", "/api/auth/recovery/reset", {email: EMAIL, code: "87654321", password: "brand-new-pass-2027"});
assert.equal(rescued.status, 200, JSON.stringify(rescued.body));
assert.equal(rescued.body.two_factor_cleared, true, "the recovery code also lifts the second factor");
const afterRescue = await call(login.onRequestPost, "POST", "/api/auth/login", {email: EMAIL, password: "brand-new-pass-2027"});
assert.equal(afterRescue.status, 200);
assert.equal(afterRescue.body.two_factor_required, undefined, "and the merchant is back to one step");

/* The admin's own way back: the code arrives on his Telegram, and it clears the
   admin factor so a lost authenticator cannot close the only admin account. */
db.prepare("INSERT OR REPLACE INTO admin_recovery_codes(id,code_hash,expires_at,attempts,created_at) VALUES('primary',?,?,0,?)")
  .run(sha256("654321"), Date.now() + 300000, Date.now());
const adminRescued = await call(adminRecovery.onRequestPost, "POST", "/api/admin/auth/recovery/reset", {code: "654321", email: "admin2@example.invalid", password: "admin-password-2028"});
assert.equal(adminRescued.status, 200, JSON.stringify(adminRescued.body));
assert.equal(adminRescued.body.two_factor_cleared, true);
const adminAfter = await call(adminLogin.onRequestPost, "POST", "/api/admin/auth/login", {email: "admin2@example.invalid", password: "admin-password-2028"});
assert.equal(adminAfter.status, 200);
assert.equal(adminAfter.body.two_factor_required, undefined, "the admin is back to one step");
assert.ok(adminAfter.cookie.startsWith("mashro3_admin="));

console.log("Two-factor checks passed: opt-in setup with a QR symbol, enable needs a code, a correct password alone opens nothing, the right code signs in once, recovery codes work once, the quick PIN cannot skip the second factor, disabling needs the password and a code, the admin account has the same second step, and a lost phone is recoverable through the admin-issued recovery code.");

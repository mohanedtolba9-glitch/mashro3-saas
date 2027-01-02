/* The six-box code field: the parts that can be checked without a browser, and the
 * endpoints it talks to, run against a real SQLite database.
 *
 *   node scripts/test-otp-field.mjs
 *
 * What this proves:
 *   1. The pure helpers: Arabic-Indic digits become the digits the server accepts,
 *      a pasted code fills from the first box, Backspace walks back, arrows move.
 *   2. The markup: six boxes, one labelled group, one-time-code on the first box,
 *      a hidden input the form still reads, and an error that is a role="alert".
 *   3. The page uses the field in all three places a code is typed, and the old
 *      single input is gone.
 *   4. The countdown: it starts, it disables, it comes back, and the server's own
 *      retry_after_seconds wins over the local wait.
 *   5. The endpoints: a wrong code is refused and counted, five wrong codes stop
 *      the attempts, the right code hands out a session, and a code is never
 *      accepted twice.
 *   6. Reduced motion and screen-reader affordances exist in the stylesheet.
 *   7. Every string the field shows can be read in English.
 *
 * The browser behaviour (focus moving, paste, the fall itself) is verified in a real
 * headless Chrome run, not here: see the screenshots and the run recorded with the
 * patch.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import {
  OTP_LENGTH, OTP_RESEND_SECONDS, OTP_LABEL, OTP_HINT, OTP_RESEND_LABEL, OTP_WAITING_LABEL, OTP_INCOMPLETE,
  otpDigits, otpFill, otpKeyPlan, formatCountdown, otpFieldMarkup, mountResendButton,
} from "../src/otp-field.js";
import { extraTranslations } from "../src/ui-strings.js";
import { hashCode, MAX_CODE_ATTEMPTS, enforceRateLimit, tooManyRequests } from "../functions/api/_otp.js";
import { onRequestPost as verifyEmail } from "../functions/api/auth/verify-email.js";

const read = path => readFileSync(path, "utf8");

/* ---------- 1. the helpers ---------- */
assert.equal(OTP_LENGTH, 6);
assert.equal(otpDigits("٠١٢٣٤٥"), "012345", "Arabic-Indic digits are the same code");
assert.equal(otpDigits("۱۲۳۴۵۶"), "123456", "Persian digits are the same code");
assert.equal(otpDigits("4a8-b3 2"), "4832", "letters and spaces are dropped");
assert.equal(otpDigits("12345678"), "123456", "a longer paste is capped at six");

const pasted = otpFill(["", "", "", "", "", ""], "902134", 4, 6);
assert.deepEqual(pasted.boxes, ["9", "0", "2", "1", "3", "4"], "a full code pasted in the middle still fills from the first box");
assert.equal(pasted.focus, 5, "and the caret ends on the last box");
assert.deepEqual(otpFill(["1", "", "", "", "", ""], "7", 2, 6).boxes, ["1", "", "7", "", "", ""], "one digit lands where the caret is");
assert.deepEqual(otpFill(["1", "2", "", "", "", ""], "34", 2, 6).boxes, ["1", "2", "3", "4", "", ""], "a short paste keeps what is already there");

assert.deepEqual(otpKeyPlan({ key: "Backspace", index: 2, value: "7", length: 6 }), { clear: 2, focus: 1 }, "Backspace clears the digit and walks back one box");
assert.deepEqual(otpKeyPlan({ key: "Backspace", index: 0, value: "7", length: 6 }), { clear: 0, focus: 0 }, "and the first box has nowhere to walk back to");
assert.deepEqual(otpKeyPlan({ key: "Backspace", index: 2, value: "", length: 6 }), { clear: 1, focus: 1 }, "Backspace on an empty box goes back");
assert.deepEqual(otpKeyPlan({ key: "Backspace", index: 0, value: "", length: 6 }), { clear: 0, focus: 0 }, "and stops at the first box");
assert.deepEqual(otpKeyPlan({ key: "ArrowRight", index: 5, value: "", length: 6 }), { focus: 5 });
assert.deepEqual(otpKeyPlan({ key: "Home", index: 3, length: 6 }), { focus: 0 });
assert.equal(otpKeyPlan({ key: "a", index: 1, value: "", length: 6 }), null);

assert.equal(formatCountdown(59), "0:59");
assert.equal(formatCountdown(60), "1:00");
assert.equal(formatCountdown(-3), "0:00");

/* ---------- 2. the markup ---------- */
const markup = otpFieldMarkup("probe", { label: OTP_LABEL, name: "code" });
assert.equal((markup.match(/class="otp-box"/g) || []).length, 6, "six boxes");
assert.ok(markup.includes('role="group"'), "the boxes are one labelled group");
assert.ok(markup.includes('aria-labelledby="probe-label"'), "the group is named by its label");
assert.ok(markup.includes('aria-label="الرقم 1 من 6"'), "each box says which digit it is");
assert.ok(markup.includes('autocomplete="one-time-code"'), "the first box can be filled from a message");
assert.equal((markup.match(/autocomplete="one-time-code"/g) || []).length, 1, "only the first box claims the one-time code");
assert.ok(markup.includes('type="hidden" name="code"'), "the form still submits one code value");
assert.ok(markup.includes('role="alert"'), "the error is announced");
assert.ok(markup.includes('aria-live="polite"'), "and there is a quiet status line");
assert.ok(markup.includes("dir=\"ltr\""), "digits read left to right even on an Arabic page");

/* ---------- 3. the page uses it everywhere a code is typed ---------- */
const app = read("src/app.js");
assert.ok(app.includes('from "./otp-field.js"'), "app.js imports the field");
assert.equal((app.match(/mountOtpField\(/g) || []).length, 2, "the shared code step and the reset form mount it");
assert.equal((app.match(/mountVerifyEmailStep\(/g) || []).length, 3, "and the step is defined once and used after sign-up and after a sign-in");
assert.ok(!app.includes('id="verifyEmailCode"'), "the old single sign-up input is gone");
assert.ok(!app.includes('id="loginVerifyCode"'), "the old single sign-in input is gone");
assert.ok(!/id="loginVerifyForm"/.test(app), "the old sign-in code form is gone");
assert.ok(app.includes('otpFieldMarkup("ownerResetOtp"'), "the reset form uses the same boxes");
assert.ok(app.includes("mountResendButton(resend"), "the resend button is the countdown one");
assert.ok(app.includes("onEnter(){verify()}"), "Enter verifies the code instead of submitting the sign-up form");
assert.ok(app.includes('err.code==="invalid_code"||err.code==="too_many_attempts"'), "only a wrong code clears what was typed");
assert.ok(app.includes("err.retryAfterSeconds||OTP_RESEND_SECONDS"), "the server's own wait wins over the local one");
assert.ok(app.includes("error.retryAfterSeconds=Number(d.retry_after_seconds)"), "api() carries the server's retry window");

/* ---------- 4. the countdown ---------- */
const button = { disabled: false, textContent: "", dataset: {} };
const countdown = mountResendButton(button, { seconds: 2 });
assert.equal(button.textContent, OTP_RESEND_LABEL, "the button starts with its label");
assert.equal(countdown.start(2) > 0, true, "the countdown starts");
assert.equal(button.disabled, true, "and disables the button");
assert.match(button.textContent, /^إعادة الإرسال بعد 0:0[12]$/, "and shows the time left");
assert.equal(OTP_WAITING_LABEL.replace("{time}", "0:05"), "إعادة الإرسال بعد 0:05");
countdown.stop();
countdown.paint();
assert.equal(button.disabled, false, "stopping re-opens the button");
assert.equal(button.textContent, OTP_RESEND_LABEL, "and restores the label");

/* ---------- 5. the endpoints ---------- */
const db = new DatabaseSync(":memory:");
db.exec(read("schema.sql"));
for (const file of readdirSync("migrations").filter(name => /^\d{4}_.+\.sql$/.test(name)).sort()) {
  try { db.exec(read("migrations/" + file)); } catch {}
}
const makeStatement = (sql, params = []) => ({
  bind: (...args) => makeStatement(sql, args),
  async first() { const row = db.prepare(sql).get(...params); return row === undefined ? null : row; },
  async all() { return { results: db.prepare(sql).all(...params) }; },
  async run() { const info = db.prepare(sql).run(...params); return { meta: { changes: Number(info.changes) }, changes: Number(info.changes) }; },
});
const env = {
  DB: {
    prepare: sql => makeStatement(sql),
    async batch(statements) { const out = []; for (const statement of statements) out.push(await statement.run()); return out; },
  },
};

const email = "merchant@example.invalid";
db.prepare("INSERT INTO users(id,name,email,password_hash,is_active) VALUES(?,?,?,?,1)").run("u1", "Merchant", email, "x");
const rightCode = "123456";
db.prepare("INSERT INTO pending_email_verifications(user_id,code_hash,expires_at,attempts,created_at) VALUES(?,?,?,0,?)")
  .run("u1", await hashCode(env, "verify", email, rightCode), Date.now() + 60000, Date.now());

const post = (path, payload, handler) => handler({
  request: new Request("https://baynzo.test" + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }),
  env,
  params: {},
});

const wrong = await post("/api/auth/verify-email", { email, code: "000000" }, verifyEmail);
assert.equal(wrong.status, 400, "a wrong code is refused");
assert.equal((await wrong.json()).code, "invalid_code");
assert.equal(Number(db.prepare("SELECT attempts FROM pending_email_verifications WHERE user_id='u1'").get().attempts), 1, "the wrong attempt is counted");

for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt += 1) {
  await post("/api/auth/verify-email", { email, code: "111111" }, verifyEmail);
}
const exhausted = await post("/api/auth/verify-email", { email, code: rightCode }, verifyEmail);
assert.equal(exhausted.status, 429, "after five wrong codes even the right one waits for a new code");
assert.equal((await exhausted.json()).code, "too_many_attempts");

/* A fresh code, and the real one gets in. */
db.prepare("UPDATE pending_email_verifications SET attempts=0, code_hash=? WHERE user_id='u1'")
  .run(await hashCode(env, "verify", email, rightCode));
const accepted = await post("/api/auth/verify-email", { email, code: rightCode }, verifyEmail);
assert.equal(accepted.status, 200, "the right code verifies the mailbox");
assert.match(accepted.headers.get("set-cookie") || "", /mashro3_session=/, "and signs the merchant in");
assert.equal(db.prepare("SELECT COUNT(*) n FROM pending_email_verifications").get().n, 0, "the code is used up");

const replay = await post("/api/auth/verify-email", { email, code: rightCode }, verifyEmail);
assert.equal(replay.status, 400, "the same code cannot be used twice");

/* The server's throttle is what the countdown is allowed to show. */
const limited = await enforceRateLimit(env, { profile: "code", email: "another@example.invalid", ip: "203.0.113.9" });
assert.equal(limited.allowed, true);
for (let hit = 0; hit < 3; hit += 1) await enforceRateLimit(env, { profile: "code", email: "another@example.invalid", ip: "203.0.113.9" });
const refused = await enforceRateLimit(env, { profile: "code", email: "another@example.invalid", ip: "203.0.113.9" });
assert.equal(refused.allowed, false, "the fourth code in a quarter of an hour is refused");
assert.ok(refused.retry_after_seconds > 0, "and says how long to wait");
const body = tooManyRequests(refused.retry_after_seconds);
assert.equal(body.retry_after_seconds, refused.retry_after_seconds, "the 429 body carries that wait to the page");
assert.ok(OTP_RESEND_SECONDS < refused.retry_after_seconds, "the local wait is shorter than the server's, so the button re-opens before the server would refuse again");

/* ---------- 6. reduced motion and the screen reader ---------- */
const css = read("src/otp-field.css");
assert.ok(/@media \(prefers-reduced-motion:reduce\)/.test(css), "there is a reduced-motion branch");
assert.match(css, /\.otp-field\.is-error \.otp-boxes\{animation:otp-shake/, "reduced motion gets a short shake instead of the fall");
assert.match(css, /\.otp-ghost\{display:none\}/, "and no flying digits");
assert.ok(css.includes(".otp-ghosts{position:fixed") && css.includes("pointer-events:none"), "the animation never takes a tap");
assert.ok(css.includes('.otp-box[aria-invalid="true"]'), "the invalid boxes are marked in red as well as announced");
const field = read("src/otp-field.js");
assert.ok(field.includes('setAttribute("aria-invalid", "true")'), "the error marks every box invalid");
assert.ok(field.includes("readOnly"), "busy locks the boxes without dropping the focus");
assert.ok(field.includes("event.preventDefault();\n      if (typeof options.onEnter"), "Enter is taken from the form behind the boxes");

/* ---------- 7. the English side ---------- */
for (const value of [OTP_HINT, OTP_WAITING_LABEL, OTP_INCOMPLETE, OTP_LABEL, OTP_RESEND_LABEL, "بعتنالك كود جديد.", "جاري التأكيد..."]) {
  assert.ok(Object.prototype.hasOwnProperty.call(extraTranslations, value), "no English row for: " + value);
  assert.ok(!/[\u0600-\u06FF]/.test(extraTranslations[value]), "the English side must be English: " + value);
}

console.log("Code field: six boxes that accept a pasted Arabic-Indic code, a fall on a wrong code and a shake under reduced motion, a countdown that follows the server, and an endpoint that counts wrong codes and refuses a used one.");

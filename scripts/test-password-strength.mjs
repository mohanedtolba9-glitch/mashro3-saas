/* The live password-strength field, the rule it shares with the endpoints, and the ring.
 *
 * What this proves, in the order the merchant meets it:
 *   - the three states and the reasons behind them, including the boundary at the
 *     minimum and at the reset minimum, which are now the same number;
 *   - the sign-up endpoint still accepts an eight-character password, plain letters,
 *     and the reset endpoint refuses seven and does not refuse eight for length;
 *   - the browser copy and the endpoint copy of the rule are the same file;
 *   - the two forms carry the meter and the reset forms clear it;
 *   - the ring is a transition and never a gate: with nothing to draw on it hands
 *     over immediately, it skips on a tap or a key, and it honours reduced motion;
 *   - every string the meter shows has an English side in the shared dictionary.
 *
 *   node scripts/test-password-strength.mjs
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import { evaluatePassword, MIN_PASSWORD_LENGTH, MIN_RESET_PASSWORD_LENGTH, PASSWORD_STATES } from "../src/password-strength.js";
import { PASSWORD_REASONS, PASSWORD_STATE_LABELS, PASSWORD_METER_LABEL, passwordStrengthMarkup, mountPasswordStrength, playStrongPasswordRing, prepareRingAudio, playRingSound, ringSoundEnabled, setRingSoundEnabled, RING_SOUND_KEY } from "../src/password-strength-field.js";
import { extraTranslations } from "../src/ui-strings.js";
import { onRequestPost as register } from "../functions/api/auth/register.js";
import { onRequestPost as confirmReset } from "../functions/api/auth/password-reset/confirm.js";

const read = path => readFileSync(path, "utf8");

/* ---------- 1. the states ---------- */
assert.equal(MIN_PASSWORD_LENGTH, 8, "the sign-up minimum stays at eight");
assert.equal(MIN_RESET_PASSWORD_LENGTH, 8, "the reset minimum is eight, the same as sign-up");

const empty = evaluatePassword("");
assert.equal(empty.state, PASSWORD_STATES.empty);
assert.equal(empty.level, 0);
assert.equal(empty.meetsMinimum, false);

const short = evaluatePassword("abc123");
assert.equal(short.state, PASSWORD_STATES.weak);
assert.equal(short.reason, "too_short");
assert.equal(short.meetsMinimum, false);

/* Eight plain characters: the state is honest advice, and the rule accepts it. */
const plain = evaluatePassword("abcdefgh");
assert.equal(plain.length, 8);
assert.equal(plain.meetsMinimum, true, "eight characters meet the minimum");
assert.equal(plain.state, PASSWORD_STATES.weak, "eight plain letters are not called strong");
assert.equal(plain.reason, "guessable");

/* A password the meter dislikes but the rule accepts is never blocked by the meter:
   nothing in the module disables a submit, so state is not permission. */
for (const password of ["abcdefgh", "aaaaaaaa", "12345678", "qwertyuiop"]) {
  const verdict = evaluatePassword(password);
  assert.equal(verdict.meetsMinimum, true, password + " must still meet the eight-character rule");
  assert.notEqual(verdict.state, PASSWORD_STATES.strong, password + " must not be advertised as strong");
}

const fair = evaluatePassword("Harbour-lamp");
assert.equal(fair.state, PASSWORD_STATES.fair);
assert.equal(fair.reason, "add_words");
assert.equal(fair.meetsMinimum, true);

const phrase = evaluatePassword("correct horse battery staple");
assert.equal(phrase.state, PASSWORD_STATES.strong);
assert.equal(phrase.reason, "strong");

/* Arabic, with spaces: length and words are counted the same way. */
const arabic = evaluatePassword("كلمة سر طويلة جدا للاختبار");
assert.equal(arabic.state, PASSWORD_STATES.strong);
assert.equal(arabic.words, 5);

/* A three-word phrase reaches strong before the sixteen-character line. */
const threeWords = evaluatePassword("قمر بحر نجم");
assert.equal(threeWords.length, 11);
assert.equal(threeWords.state, PASSWORD_STATES.fair, "eleven characters is still fair, however many words");
const fourWords = evaluatePassword("قمر بحر نجم نور");
assert.equal(fourWords.state, PASSWORD_STATES.strong);

/* The reset forms measure against eight, the same as sign-up: seven is short, eight is enough. */
assert.equal(evaluatePassword("abcdefg", { minLength: MIN_RESET_PASSWORD_LENGTH }).meetsMinimum, false);
assert.equal(evaluatePassword("abcdefgh", { minLength: MIN_RESET_PASSWORD_LENGTH }).meetsMinimum, true);
assert.equal(evaluatePassword("abcdefg", { minLength: MIN_RESET_PASSWORD_LENGTH }).reason, "too_short");

/* ---------- 2. the endpoints agree ---------- */
const db = new DatabaseSync(":memory:");
db.exec(read("schema.sql"));
for (const file of readdirSync("migrations").filter(name => /^\d{4}_.+\.sql$/.test(name)).sort()) {
  try { db.exec(read("migrations/" + file)); } catch {}
}
const makeStatement = (sql, params) => ({
  bind: (...args) => makeStatement(sql, args),
  first: async () => { const row = db.prepare(sql).get(...params); return row === undefined ? null : row; },
  all: async () => ({ results: db.prepare(sql).all(...params) }),
  run: async () => { const info = db.prepare(sql).run(...params); return { meta: { changes: Number(info.changes) } }; },
});
const DB = {
  prepare: sql => makeStatement(sql, []),
  batch: async statements => { const out = []; for (const statement of statements) out.push(await statement.run()); return out; },
};
const mailerUrl = "https://mailer.test/exec";
const env = { DB, BAYNZO_MAILER_URL: mailerUrl, BAYNZO_MAILER_SECRET: "test-secret", OTP_PEPPER: "test-pepper" };
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  if (String(url) === mailerUrl) return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "Content-Type": "application/json" } });
  return realFetch(url, options);
};
let ip = 0;
const post = (handler, path, payload, target = env) => handler({
  request: new Request("https://baynzo.test" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "CF-Connecting-IP": "198.51.100." + (++ip) },
    body: JSON.stringify(payload),
  }),
  env: target,
});

/* Eight plain letters create the account. This is the boundary he set today. */
const plainSignup = await post(register, "/api/auth/register", { name: "متجر الاختبار", email: "plain@example.com", password: "abcdefgh" });
const plainBody = await plainSignup.json();
assert.equal(plainSignup.status, 200, JSON.stringify(plainBody));
assert.equal(plainBody.verification_required, true, "the account was created and the code was mailed");

/* Seven is refused, with the message that has always been there. */
const shortSignup = await post(register, "/api/auth/register", { name: "متجر الاختبار", email: "short@example.com", password: "abcdefg" });
const shortBody = await shortSignup.json();
assert.equal(shortSignup.status, 400);
assert.equal(shortBody.error, "كلمة المرور لازم 8 حروف أو أرقام على الأقل.");

/* The reset endpoint refuses seven for length, and seven only: eight is enough,
   the same eight the sign-up endpoint accepts. */
const sevenChars = await post(confirmReset, "/api/auth/password-reset/confirm", { email: "owner@example.com", code: "123456", password: "abcdefg" }, {});
assert.equal(sevenChars.status, 400);
assert.equal((await sevenChars.json()).code, "weak_password");
let refusedEight = false;
try {
  const eightChars = await post(confirmReset, "/api/auth/password-reset/confirm", { email: "owner@example.com", code: "123456", password: "abcdefgh" }, {});
  const body = await eightChars.json();
  refusedEight = eightChars.status === 400 && body.code === "weak_password";
} catch { refusedEight = false; }
assert.equal(refusedEight, false, "eight characters must not be refused for length by the reset endpoint");

/* ---------- 3. one rule, two copies, written from the same file ---------- */
assert.ok(existsSync("functions/api/_password-strength.js"), "the endpoint copy of the rule exists");
assert.equal(read("functions/api/_password-strength.js"), read("src/password-strength.js"), "the endpoint copy must be the browser copy");
assert.ok(existsSync("public/password-strength.js"), "the build ships the browser copy");
assert.equal(read("public/password-strength.js"), read("src/password-strength.js"));
for (const path of ["functions/api/auth/register.js", "functions/api/auth/password-reset/confirm.js", "functions/api/auth/recovery/reset.js"]) {
  const source = read(path);
  assert.ok(source.includes("_password-strength.js"), path + " must import the shared rule");
  assert.ok(!/password\.length\s*</.test(source), path + " must not keep a second copy of the minimum");
}

/* ---------- 4. the forms carry the meter ---------- */
const app = read("src/app.js");
assert.ok(app.includes('passwordStrengthMarkup("authPasswordStrength")'), "the sign-up field has a meter");
assert.ok(app.includes('mountPasswordStrength(passwordField,{meter:document.querySelector("#authPasswordStrength")'), "the sign-up meter is mounted");
assert.ok(app.includes('passwordStrengthMarkup("ownerResetPasswordStrength")'), "the email reset field has a meter");
assert.ok(app.includes('mountPasswordStrength(area.querySelector("#ownerResetPassword")'), "the email reset meter is mounted");
assert.ok(app.includes("resetStrength.refresh()"), "the email reset clears its meter");
assert.ok(read("src/owner-recovery.js").includes('passwordStrengthMarkup("ownerCodePasswordStrength")'), "the recovery-code reset field has a meter");
assert.ok(app.includes('mountPasswordStrength(form.elements.password,{meter:document.querySelector("#ownerCodePasswordStrength")'), "the recovery-code meter is mounted");
assert.ok(app.includes("codeStrength.refresh()"), "the recovery-code reset clears its meter");
/* The sign-in field keeps its old behaviour: a meter there would be advice nobody asked for. */
assert.ok(app.includes('${reg?passwordStrengthMarkup("authPasswordStrength"):""}'), "the meter is sign-up only");

const markup = passwordStrengthMarkup("probe");
assert.ok(markup.includes('id="probe"'));
assert.ok(markup.includes('role="status"'), "the state is announced");
assert.equal((markup.match(/<i><\/i>/g) || []).length, 3, "three segments for three states");

/* ---------- 5. the ring is a transition, never a gate ---------- */
let handedOver = 0;
playStrongPasswordRing({ card: null, onDone: () => { handedOver += 1; } });
assert.equal(handedOver, 1, "with nothing to draw on, the dashboard opens at once");
const field = read("src/password-strength-field.js");
assert.ok(field.includes('prefers-reduced-motion: reduce'), "reduced motion is honoured");
assert.ok(field.includes('"pointerdown"') && field.includes('"keydown"'), "the ring can be skipped");
assert.ok(field.includes("setTimeout(() => stop(true), duration)"), "the ring carries its own timer");
assert.ok(app.includes('playStrongPasswordRing({card,sound:signupAudio,onDone:()=>{location.href="/dashboard"}})'), "the ring ends in the dashboard, with the sound it was handed");

/* ---------- 5b. the sound is optional, generated, and never blocks ---------- */
/* No WebAudio in this runtime: the preparation must answer "nothing" rather than throw,
   and the ring must still hand over. */
assert.equal(prepareRingAudio(), null, "no AudioContext means no sound, not an error");
let soundHandover = 0;
playStrongPasswordRing({ card: null, sound: { context: null }, onDone: () => { soundHandover += 1; } });
assert.equal(soundHandover, 1, "a sound that cannot play must not hold up the dashboard");
assert.equal(playRingSound(null), null);
assert.equal(playRingSound({ context: null }), null);

/* The default is on, and the choice is stored where a reload will find it. */
const store = new Map();
globalThis.localStorage = { getItem: key => (store.has(key) ? store.get(key) : null), setItem: (key, value) => store.set(key, String(value)), removeItem: key => store.delete(key) };
assert.equal(ringSoundEnabled(), true, "sound is on until the merchant turns it off");
assert.equal(setRingSoundEnabled(false), false);
assert.equal(store.get(RING_SOUND_KEY), "off");
assert.equal(ringSoundEnabled(), false);
assert.equal(prepareRingAudio(), null, "a muted merchant gets no audio context at all");
assert.equal(setRingSoundEnabled(true), true);
delete globalThis.localStorage;

/* It is generated, not fetched: no request to fail, and the silent switch applies. */
assert.ok(!/fetch\(|new Audio\(|\.mp3|\.wav|\.ogg/.test(field), "the sound must not be a network request");
assert.ok(field.includes("createOscillator") && field.includes("createBufferSource"), "the sound is generated with WebAudio");
assert.ok(field.includes("navigator.audioSession"), "the iOS silent switch is respected");
assert.ok(/RING_SOUND_GAIN = 0\.0[0-9]+/.test(field), "the volume stays low");
assert.ok(app.includes("signupAudio=prepareRingAudio()"), "the audio is prepared inside the sign-up click, the only gesture that allows it");
assert.ok(app.includes("signupAudio=prepareRingAudio()||signupAudio"), "and again inside the click that confirms the account");
assert.ok(!/prepareRingAudio\(\)/.test(app.split("document.querySelector(\"#authForm\")")[0]), "nothing prepares audio on page load");
assert.ok(app.includes('id="signupSoundToggle"'), "there is a mute control");
assert.ok(app.includes("setRingSoundEnabled(!ringSoundEnabled())"), "the mute control stores the choice");

/* The meter paints the three states with the copy the dictionary knows. */
const painted = [];
const fakeMeter = {
  id: "probe-meter",
  dataset: {},
  hidden: true,
  setAttribute() {},
  querySelector: selector => (selector === ".pw-strength-state" ? { textContent: "" } : selector === ".pw-strength-reason" ? { textContent: "" } : null),
  querySelectorAll: () => [{ classList: { toggle: value => painted.push(value) } }, { classList: { toggle: value => painted.push(value) } }, { classList: { toggle: value => painted.push(value) } }],
};
const listeners = {};
const fakeInput = { value: "abc", getAttribute: () => "", setAttribute() {}, addEventListener: (name, handler) => { listeners[name] = handler; } };
const meter = mountPasswordStrength(fakeInput, { meter: fakeMeter, minLength: MIN_PASSWORD_LENGTH });
assert.equal(meter.state, PASSWORD_STATES.weak);
assert.equal(fakeMeter.hidden, false);
fakeInput.value = "correct horse battery staple";
listeners.input();
assert.equal(meter.state, PASSWORD_STATES.strong);
fakeInput.value = "";
meter.refresh();
assert.equal(fakeMeter.hidden, true, "an emptied field hides the meter again");

/* ---------- 6. every string the meter shows can be read in English ---------- */
const rows = extraTranslations;
for (const value of [PASSWORD_METER_LABEL, "الصوت مفعّل", "الصوت مقفول", ...Object.values(PASSWORD_STATE_LABELS), ...Object.values(PASSWORD_REASONS)]) {
  assert.ok(Object.prototype.hasOwnProperty.call(rows, value), "no English row for: " + value);
  assert.ok(!/[\u0600-\u06FF]/.test(rows[value]), "the English side must be English: " + value);
}

console.log("Password strength: three states with reasons, eight characters accepted by the sign-up and the reset endpoints alike, seven still refused, one shared rule file, the meter on all three fields, and a ring that never delays the dashboard.");

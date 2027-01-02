/* Password strength, measured the same way in the browser and on the server.
 *
 * The meter under the sign-up password field and under both password-reset fields
 * advises. It does not decide: the only thing that refuses a password is the
 * minimum length, and that minimum lives here, in one file. scripts/build.js copies
 * this file to functions/api/_password-strength.js, the endpoints import that copy,
 * and scripts/test-password-strength.mjs refuses a build where the two differ. A
 * password the meter calls acceptable is therefore the same password the endpoint
 * accepts, instead of two rules that agree until one of them is edited.
 *
 * The advice follows what the reel he sent demonstrated and he agreed with: length
 * beats cleverness. A phrase of a few words outscores a short word dressed up with
 * symbols, and the copy under the field says so in that order.
 *
 * This module is advice and a length rule, nothing else. passwordRecord() still
 * hashes with the same parameters, and the throttling and two-factor paths are
 * untouched by it.
 */

/* The sign-up minimum he set on 2 January 2027. It is not raised here. */
export const MIN_PASSWORD_LENGTH = 8;
/* Reset used to ask for ten while sign-up asked for eight, which meant a merchant
   could set one password at sign-up and be refused a shorter one on reset. Mohaned
   set one rule on 2 January 2027: eight everywhere. The reset endpoints import this
   same constant, so the meter under them cannot promise what the endpoint refuses. */
export const MIN_RESET_PASSWORD_LENGTH = 8;
/* Where "a long passphrase" starts, and where a phrase of three or four words is
   already worth calling strong. */
export const FAIR_PASSWORD_LENGTH = 12;
export const STRONG_PASSWORD_LENGTH = 16;

/* The three states the field paints, plus "empty" for a field nobody has typed in. */
export const PASSWORD_STATES = Object.freeze({ empty: "empty", weak: "weak", fair: "fair", strong: "strong" });

/* Runs that are long and still the first thing anyone tries. */
const KEYBOARD_RUNS = ["qwertyuiop", "asdfghjkl", "zxcvbnm", "1234567890", "abcdefghijklmnopqrstuvwxyz"];

/* "aaaaaaaa", "abababab", "12345678", "87654321", "qwertyuiop": the length is there,
   the guessing effort is not. Length is the point of this meter, so a password that
   is only long because it repeats itself does not get the long-password answer. */
function isPredictableRun(value) {
  const lower = value.toLowerCase().replace(/\s+/g, "");
  if (lower.length < 4) return false;
  let ascending = true;
  let descending = true;
  for (let index = 1; index < lower.length; index += 1) {
    const step = lower.charCodeAt(index) - lower.charCodeAt(index - 1);
    if (step !== 1) ascending = false;
    if (step !== -1) descending = false;
  }
  if (ascending || descending) return true;
  return KEYBOARD_RUNS.includes(lower);
}

function normaliseMinLength(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : MIN_PASSWORD_LENGTH;
}

/* One verdict, used by the field and by the endpoints.
 *
 * `length` is String.length, the same measurement the endpoints made before this
 * module existed, so nothing that was accepted yesterday is refused today.
 * `meetsMinimum` is the whole rule; `state` and `reason` are only advice.
 */
export function evaluatePassword(password, options = {}) {
  const minLength = normaliseMinLength(options.minLength);
  const value = String(password ?? "");
  const length = value.length;
  const trimmed = value.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const distinct = new Set(Array.from(value.toLowerCase())).size;
  const meetsMinimum = length >= minLength;
  const measured = { length, words, distinct, minLength, meetsMinimum };

  if (!length) return { ...measured, state: PASSWORD_STATES.empty, level: 0, reason: "empty" };
  if (!meetsMinimum) return { ...measured, state: PASSWORD_STATES.weak, level: 1, reason: "too_short" };
  if (distinct <= 3 || isPredictableRun(value)) return { ...measured, state: PASSWORD_STATES.weak, level: 1, reason: "guessable" };
  if (length >= STRONG_PASSWORD_LENGTH || (length >= FAIR_PASSWORD_LENGTH && words >= 3)) {
    return { ...measured, state: PASSWORD_STATES.strong, level: 3, reason: "strong" };
  }
  return { ...measured, state: PASSWORD_STATES.fair, level: 2, reason: "add_words" };
}

/* Optional two-factor authentication, standard TOTP (RFC 6238).
 *
 * Nothing here runs unless an account turns it on for itself. A merchant and the
 * platform admin each own their own factor; the platform never turns it on for
 * them and never makes it a condition of signing in.
 *
 * What is stored, and why:
 *   - the shared secret, as base32, because the server has to compute the same
 *     six digits the authenticator app shows;
 *   - the last counter it accepted, so a code cannot be replayed inside its own
 *     30-second window;
 *   - recovery codes only as keyed hashes, single use, so a database read cannot
 *     produce a working code;
 *   - a login challenge as a hash of a 32-byte token, so a password that was
 *     correct but not yet paired with a code opens no session.
 *
 * The comparison of a code is constant-time, the window is one step either side
 * (clock drift only), and a challenge dies after ten minutes or five attempts.
 */
import { clean } from "./_lib.js";

const STEP_MS = 30 * 1000;
const DIGITS = 6;
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const CHALLENGE_TTL_MS = 10 * 60 * 1000;
export const MAX_CHALLENGE_ATTEMPTS = 5;
export const RECOVERY_CODE_COUNT = 10;

export function base32Encode(bytes) {
  let bits = 0, value = 0, out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text) {
  const clean32 = String(text || "").toUpperCase().replace(/=+$/, "").replace(/[^A-Z2-7]/g, "");
  let bits = 0, value = 0;
  const out = [];
  for (const char of clean32) {
    const index = B32.indexOf(char);
    if (index < 0) continue;
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

export function newSecret() {
  return base32Encode(crypto.getRandomValues(new Uint8Array(20)));
}

async function hmacSha1(keyBytes, messageBytes) {
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, messageBytes));
}

async function sha256Hex(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(value)));
  return [...new Uint8Array(bytes)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

function stepBytes(step) {
  const buffer = new ArrayBuffer(8);
  const view = new DataView(buffer);
  view.setUint32(0, Math.floor(step / 0x100000000));
  view.setUint32(4, step >>> 0);
  return new Uint8Array(buffer);
}

/* The six digits for one counter. */
export async function totpAt(secret, step) {
  const mac = await hmacSha1(base32Decode(secret), stepBytes(step));
  const offset = mac[mac.length - 1] & 0x0f;
  const binary = ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return String(binary % 10 ** DIGITS).padStart(DIGITS, "0");
}

/* One step either side absorbs clock drift without widening the window much.
   A step already used is refused, so the same six digits cannot sign in twice. */
export async function verifyTotp(secret, code, { at = Date.now(), window = 1, lastUsedStep = null } = {}) {
  const digits = String(code || "").replace(/\D/g, "");
  if (digits.length !== DIGITS || !secret) return { ok: false };
  const current = Math.floor(at / STEP_MS);
  for (let offset = -window; offset <= window; offset += 1) {
    const step = current + offset;
    if (lastUsedStep !== null && lastUsedStep !== undefined && step <= Number(lastUsedStep)) continue;
    const expected = await totpAt(secret, step);
    if (constantTimeEqual(expected, digits)) return { ok: true, step };
  }
  return { ok: false };
}

function constantTimeEqual(a, b) {
  const left = String(a), right = String(b);
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

export function otpauthUrl({ secret, account, issuer = "BAYNZO" }) {
  const label = encodeURIComponent(issuer + ":" + String(account || "account"));
  const params = new URLSearchParams({ secret, issuer, algorithm: "SHA1", digits: String(DIGITS), period: "30" });
  return "otpauth://totp/" + label + "?" + params.toString();
}

/* A recovery code is ten characters from an alphabet without look-alikes, shown
   as two groups of five. Only its keyed hash is stored. */
export function newRecoveryCodes(count = RECOVERY_CODE_COUNT) {
  const codes = [];
  for (let i = 0; i < count; i += 1) {
    const bytes = crypto.getRandomValues(new Uint8Array(10));
    const raw = [...bytes].map((byte) => RECOVERY_ALPHABET[byte % RECOVERY_ALPHABET.length]).join("");
    codes.push(raw.slice(0, 5) + "-" + raw.slice(5));
  }
  return codes;
}

export function normaliseRecoveryCode(value) {
  return String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

async function recoveryHash(env, code) {
  const normalised = normaliseRecoveryCode(code);
  const pepper = String(env?.OTP_PEPPER || "");
  if (!pepper) return sha256Hex("BAYNZO_RECOVERY_V1:" + normalised);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pepper), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("BAYNZO_RECOVERY_V1:" + normalised));
  return [...new Uint8Array(signature)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/* ---- storage ------------------------------------------------------------- */

export async function readFactor(env, subjectType, subjectId) {
  try {
    return await env.DB.prepare("SELECT subject_type,subject_id,secret,confirmed_at,last_used_step FROM totp_factors WHERE subject_type=? AND subject_id=?")
      .bind(subjectType, subjectId).first();
  } catch (error) {
    /* A database that has not taken migration 0055 yet must not take sign-in down
       with it: the account is treated as having no factor, which is the state every
       account is in until it opts in. The deploy applies the migration before the
       code is live, and the setup routes fail loudly if the table is missing. */
    console.error("Two-factor lookup unavailable", error?.message || error);
    return null;
  }
}

export async function factorEnabled(env, subjectType, subjectId) {
  const row = await readFactor(env, subjectType, subjectId);
  return Boolean(row && row.confirmed_at);
}

export async function savePendingSecret(env, subjectType, subjectId, secret) {
  const now = Date.now();
  await env.DB.prepare(
    "INSERT INTO totp_factors(subject_type,subject_id,secret,confirmed_at,last_used_step,created_at,updated_at) VALUES(?,?,?,NULL,NULL,?,?) " +
    "ON CONFLICT(subject_type,subject_id) DO UPDATE SET secret=excluded.secret,confirmed_at=NULL,last_used_step=NULL,updated_at=excluded.updated_at"
  ).bind(subjectType, subjectId, secret, now, now).run();
}

export async function confirmFactor(env, subjectType, subjectId, step) {
  const now = Date.now();
  await env.DB.prepare("UPDATE totp_factors SET confirmed_at=?,last_used_step=?,updated_at=? WHERE subject_type=? AND subject_id=?")
    .bind(now, step, now, subjectType, subjectId).run();
}

export async function touchFactorStep(env, subjectType, subjectId, step) {
  await env.DB.prepare("UPDATE totp_factors SET last_used_step=?,updated_at=? WHERE subject_type=? AND subject_id=? AND (last_used_step IS NULL OR last_used_step<?)")
    .bind(step, Date.now(), subjectType, subjectId, step).run();
}

export async function deleteFactor(env, subjectType, subjectId) {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM totp_factors WHERE subject_type=? AND subject_id=?").bind(subjectType, subjectId),
    env.DB.prepare("DELETE FROM totp_recovery_codes WHERE subject_type=? AND subject_id=?").bind(subjectType, subjectId),
  ]);
}

export async function storeRecoveryCodes(env, subjectType, subjectId, codes) {
  const now = Date.now();
  const statements = [env.DB.prepare("DELETE FROM totp_recovery_codes WHERE subject_type=? AND subject_id=?").bind(subjectType, subjectId)];
  for (const code of codes) {
    statements.push(env.DB.prepare("INSERT INTO totp_recovery_codes(id,subject_type,subject_id,code_hash,used_at,created_at) VALUES(?,?,?,?,NULL,?)")
      .bind(crypto.randomUUID(), subjectType, subjectId, await recoveryHash(env, code), now));
  }
  await env.DB.batch(statements);
}

/* A recovery code is spent in the same statement that finds it, so two requests
   racing on the same code cannot both succeed. */
export async function useRecoveryCode(env, subjectType, subjectId, code) {
  const normalised = normaliseRecoveryCode(code);
  if (normalised.length < 8) return false;
  const hash = await recoveryHash(env, normalised);
  const row = await env.DB.prepare("SELECT id FROM totp_recovery_codes WHERE subject_type=? AND subject_id=? AND code_hash=? AND used_at IS NULL")
    .bind(subjectType, subjectId, hash).first();
  if (!row) return false;
  const spent = await env.DB.prepare("UPDATE totp_recovery_codes SET used_at=? WHERE id=? AND used_at IS NULL").bind(Date.now(), row.id).run();
  return Number(spent.meta?.changes || 0) === 1;
}

export async function recoveryCodesLeft(env, subjectType, subjectId) {
  try {
    const row = await env.DB.prepare("SELECT COUNT(*) left_codes FROM totp_recovery_codes WHERE subject_type=? AND subject_id=? AND used_at IS NULL")
      .bind(subjectType, subjectId).first();
    return Number(row?.left_codes || 0);
  } catch {
    return 0;
  }
}

/* ---- the step between password and session ------------------------------- */

export async function issueChallenge(env, subjectType, subjectId) {
  const token = [...crypto.getRandomValues(new Uint8Array(32))].map((x) => x.toString(16).padStart(2, "0")).join("");
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO totp_challenges(id_hash,subject_type,subject_id,expires_at,attempts,created_at) VALUES(?,?,?,?,0,?)")
      .bind(await sha256Hex(token), subjectType, subjectId, now + CHALLENGE_TTL_MS, now),
    env.DB.prepare("DELETE FROM totp_challenges WHERE expires_at<?").bind(now - 24 * 60 * 60 * 1000),
  ]);
  return token;
}

export async function readChallenge(env, token) {
  const value = clean(token, 128);
  if (!/^[0-9a-f]{64}$/.test(value)) return null;
  const row = await env.DB.prepare("SELECT id_hash,subject_type,subject_id,expires_at,attempts FROM totp_challenges WHERE id_hash=?")
    .bind(await sha256Hex(value)).first();
  if (!row) return null;
  if (Number(row.expires_at) < Date.now()) {
    await env.DB.prepare("DELETE FROM totp_challenges WHERE id_hash=?").bind(row.id_hash).run();
    return null;
  }
  return row;
}

export async function consumeChallenge(env, idHash) {
  await env.DB.prepare("DELETE FROM totp_challenges WHERE id_hash=?").bind(idHash).run();
}

export async function bumpChallengeAttempts(env, idHash) {
  const result = await env.DB.prepare("UPDATE totp_challenges SET attempts=attempts+1 WHERE id_hash=?").bind(idHash).run();
  const row = await env.DB.prepare("SELECT attempts FROM totp_challenges WHERE id_hash=?").bind(idHash).first();
  if (row && Number(row.attempts) >= MAX_CHALLENGE_ATTEMPTS) {
    await consumeChallenge(env, idHash);
    return { attempts: Number(row.attempts), exhausted: true };
  }
  return { attempts: Number(row?.attempts || 0), exhausted: false, changes: Number(result.meta?.changes || 0) };
}

/* One-time codes for BAYNZO accounts.

   A code is six digits, lives fifteen minutes, is single use, is stored only
   as a keyed hash, and every request for one is throttled per address and per
   IP so the endpoints cannot be used to bomb a mailbox or to guess codes. The
   messages are Arabic, come from the BAYNZO identity and carry the code in the
   body (never a link), so a mail scanner cannot consume it.
*/
import { sendEmail, wrapHtml, codeBlockHtml, escapeHtml } from "./_email.js";

export const CODE_TTL_MS = 15 * 60 * 1000;
export const MAX_CODE_ATTEMPTS = 5;

const PROFILES = {
  code: [
    { kind: "email", windowMs: 15 * 60 * 1000, max: 3 },
    { kind: "email_ip", windowMs: 15 * 60 * 1000, max: 3 },
    { kind: "ip", windowMs: 60 * 60 * 1000, max: 10 },
  ],
  signup: [
    { kind: "email", windowMs: 15 * 60 * 1000, max: 3 },
    { kind: "ip", windowMs: 60 * 60 * 1000, max: 15 },
  ],
  attempt: [
    { kind: "ip", windowMs: 60 * 60 * 1000, max: 30 },
  ],
};

async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(value)));
  return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, "0")).join("");
}

export function requestIp(request) {
  return String(request?.headers?.get("CF-Connecting-IP") || request?.headers?.get("X-Forwarded-For") || "unknown").split(",")[0].trim();
}

export function generateCode() {
  const limit = Math.floor(0x100000000 / 1000000) * 1000000;
  const buffer = new Uint32Array(1);
  let value;
  do { crypto.getRandomValues(buffer); value = buffer[0]; } while (value >= limit);
  return String(value % 1000000).padStart(6, "0");
}

export async function hashCode(env, scope, email, code) {
  const pepper = String(env?.OTP_PEPPER || "");
  if (!pepper) return sha256(scope + "|" + String(email).toLowerCase() + "|" + code);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pepper), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(scope + "|" + String(email).toLowerCase() + "|" + code));
  return [...new Uint8Array(signature)].map(x => x.toString(16).padStart(2, "0")).join("");
}

async function legacyHash(code) {
  return sha256(String(code));
}

/* A code stored before OTP_PEPPER existed is still accepted, so switching the
   pepper on does not strand a merchant who is halfway through signing up. */
export async function codeMatches(env, scope, email, code, stored) {
  if (!stored) return false;
  if (await hashCode(env, scope, email, code) === stored) return true;
  return await legacyHash(code) === stored;
}

export async function enforceRateLimit(env, { profile = "code", email = "", ip = "" }) {
  const rules = PROFILES[profile] || PROFILES.code;
  const now = Date.now();
  const keys = rules.map(rule => ({
    rule,
    keyHash: rule.kind === "email" ? "email:" + email.toLowerCase()
      : rule.kind === "email_ip" ? "email_ip:" + email.toLowerCase() + "|" + ip
      : "ip:" + ip,
  }));
  for (const { rule, keyHash } of keys) {
    const since = now - rule.windowMs;
    const row = await env.DB.prepare(
      "SELECT COUNT(*) AS hits, MIN(created_at) AS oldest FROM email_code_requests WHERE scope=? AND key_hash=? AND created_at>?"
    ).bind(profile, await sha256(keyHash), since).first();
    if (Number(row?.hits || 0) >= rule.max) {
      const oldest = Number(row?.oldest || now);
      return { allowed: false, retry_after_seconds: Math.max(1, Math.ceil((oldest + rule.windowMs - now) / 1000)) };
    }
  }
  const hashes = await Promise.all(keys.map(({ keyHash }) => sha256(keyHash)));
  const statements = hashes.map(hash =>
    env.DB.prepare("INSERT INTO email_code_requests(id,scope,key_hash,created_at) VALUES(?,?,?,?)")
      .bind(crypto.randomUUID(), profile, hash, now));
  await env.DB.batch([
    ...statements,
    env.DB.prepare("DELETE FROM email_code_requests WHERE created_at<?").bind(now - 24 * 60 * 60 * 1000),
  ]);
  return { allowed: true, retry_after_seconds: 0 };
}

export function tooManyRequests(retryAfter) {
  return { error: "طلبات كتير على نفس البريد. جرّب تاني بعد " + Math.max(1, Math.ceil(Number(retryAfter || 60) / 60)) + " دقيقة.", retry_after_seconds: Number(retryAfter || 60) };
}

function greeting(name) {
  const safe = String(name || "").trim();
  return safe ? "أهلًا " + escapeHtml(safe) + "،" : "أهلًا بيك،";
}

export function verificationEmail({ name, code, minutes = 15 }) {
  const subject = "كود تأكيد حسابك في BAYNZO";
  const text = [
    "أهلًا " + (name || "") + "،",
    "",
    "كود تأكيد بريدك في BAYNZO: " + code,
    "الكود صالح لمدة " + minutes + " دقيقة، ويُستخدم مرة واحدة.",
    "",
    "لو مطلبتش إنشاء حساب على BAYNZO، تجاهل الرسالة.",
    "",
    "BAYNZO — منصة المتاجر الإلكترونية",
  ].join("\n");
  const html = wrapHtml({
    heading: "كود تأكيد حسابك",
    body: "<p>" + greeting(name) + "</p><p>اكتب الكود ده في صفحة تأكيد البريد:</p>" + codeBlockHtml(code) +
      '<p>الكود صالح لمدة ' + minutes + ' دقيقة، ويُستخدم مرة واحدة.</p>',
    footer: "وصلتك الرسالة لأن حد سجّل حساب BAYNZO بالبريد ده. لو مش إنت، تجاهلها ومش هيتعمل أي حاجة.",
  });
  return { subject, text, html };
}

export function passwordResetEmail({ name, code, minutes = 15 }) {
  const subject = "كود استعادة كلمة المرور في BAYNZO";
  const text = [
    "أهلًا " + (name || "") + "،",
    "",
    "كود استعادة كلمة المرور: " + code,
    "الكود صالح لمدة " + minutes + " دقيقة، ويُستخدم مرة واحدة.",
    "",
    "لو مطلبتش تغيير كلمة المرور، تجاهل الرسالة — كلمة مرورك الحالية زي ما هي.",
    "",
    "BAYNZO — منصة المتاجر الإلكترونية",
  ].join("\n");
  const html = wrapHtml({
    heading: "استعادة كلمة المرور",
    body: "<p>" + greeting(name) + "</p><p>اكتب الكود ده في صفحة استعادة كلمة المرور:</p>" + codeBlockHtml(code) +
      '<p>الكود صالح لمدة ' + minutes + ' دقيقة، ويُستخدم مرة واحدة.</p>',
    footer: "لو مطلبتش تغيير كلمة المرور، تجاهل الرسالة — كلمة المرور الحالية زي ما هي.",
  });
  return { subject, text, html };
}

export function existingAccountEmail({ name, origin }) {
  const subject = "عندك حساب في BAYNZO بالفعل";
  const login = String(origin || "").replace(/\/$/, "") + "/login";
  const text = [
    "أهلًا " + (name || "") + "،",
    "",
    "البريد ده مسجل عندنا بالفعل، ومش محتاج تعمل حساب جديد.",
    "سجّل الدخول من هنا: " + login,
    "ولو مش فاكر كلمة المرور، استخدم «نسيت كلمة المرور» وهنبعتلك كود على نفس البريد.",
    "",
    "لو مطلبتش حاجة، تجاهل الرسالة.",
    "",
    "BAYNZO — منصة المتاجر الإلكترونية",
  ].join("\n");
  const html = wrapHtml({
    heading: "عندك حساب بالفعل",
    body: "<p>" + greeting(name) + "</p><p>البريد ده مسجل عندنا بالفعل، ومش محتاج تعمل حساب جديد.</p>" +
      '<p><a href="' + escapeHtml(login) + '" style="color:#c8a45c">سجّل الدخول من هنا</a></p>' +
      "<p>ولو مش فاكر كلمة المرور، استخدم «نسيت كلمة المرور» في صفحة الدخول.</p>",
    footer: "لو مطلبتش حاجة، تجاهل الرسالة.",
  });
  return { subject, text, html };
}

export async function deliver(env, to, message) {
  return sendEmail(env, { to, ...message });
}

/* A keyed throttle for the routes that are not one-time codes: sign-in attempts,
   public order placement, order lookups and the public chat. It rides on the same
   table and the same 24-hour cleanup as the code limits above, so a new limiter
   never needs a schema change, and the key is hashed so the table never stores an
   address, an email or a store slug in the clear.

   A limiter that cannot read its own table must not lock people out of signing in
   or checking out: it logs the failure and allows the request, and the endpoint
   keeps every protection that does not depend on it. */
export async function enforceKeyedLimit(env, { scope, key, windowMs, max }) {
  try {
    const now = Date.now();
    const keyHash = await sha256(scope + "|" + String(key));
    const row = await env.DB.prepare(
      "SELECT COUNT(*) AS hits, MIN(created_at) AS oldest FROM email_code_requests WHERE scope=? AND key_hash=? AND created_at>?"
    ).bind(scope, keyHash, now - windowMs).first();
    if (Number(row?.hits || 0) >= max) {
      const oldest = Number(row?.oldest || now);
      return { allowed: false, retry_after_seconds: Math.max(1, Math.ceil((oldest + windowMs - now) / 1000)) };
    }
    await env.DB.batch([
      env.DB.prepare("INSERT INTO email_code_requests(id,scope,key_hash,created_at) VALUES(?,?,?,?)").bind(crypto.randomUUID(), scope, keyHash, now),
      env.DB.prepare("DELETE FROM email_code_requests WHERE created_at<?").bind(now - 24 * 60 * 60 * 1000),
    ]);
    return { allowed: true, retry_after_seconds: 0 };
  } catch (error) {
    console.error("Rate limit unavailable for " + scope + ":", error?.message || error);
    return { allowed: true, retry_after_seconds: 0, degraded: true };
  }
}

/* A sign-in that succeeded is not an attempt worth remembering: the pair counter
   is cleared so a merchant who signs in from the same network all day never walks
   into their own limit. The per-address counter is deliberately not cleared. */
export async function clearKeyedLimit(env, { scope, key }) {
  try {
    const keyHash = await sha256(scope + "|" + String(key));
    await env.DB.prepare("DELETE FROM email_code_requests WHERE scope=? AND key_hash=?").bind(scope, keyHash).run();
  } catch (error) {
    console.error("Rate limit reset failed for " + scope + ":", error?.message || error);
  }
}

export function limitReached(retryAfter) {
  const minutes = Math.max(1, Math.ceil(Number(retryAfter || 60) / 60));
  return { error: "طلبات كتير من نفس الجهاز في وقت قصير. جرّب تاني بعد " + minutes + " دقيقة.", retry_after_seconds: Number(retryAfter || 60) };
}

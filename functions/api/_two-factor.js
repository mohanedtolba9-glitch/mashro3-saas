/* The four routes each account uses to manage its own second factor, plus the
 * one route that finishes a sign-in with a code.
 *
 * Merchant and admin share this module so the two surfaces cannot drift: the same
 * rules, the same storage, the same wording. `scope` decides which session the
 * caller must already hold ("user" or "admin"), and the login-completion route
 * decides from the challenge itself, because at that point there is no session.
 *
 * Everything is opt-in. An account with no confirmed factor signs in exactly as it
 * did before this existed, and no route here can switch the factor on for someone
 * else: each one acts on the caller's own subject id, taken from the session.
 */
import { json, fail, body, clean, userFrom, adminFrom, createSession, createAdminSession, verifyPassword, checkAdminPassword } from "./_lib.js";
import { enforceKeyedLimit, clearKeyedLimit, limitReached, requestIp } from "./_otp.js";
import { qrSvg } from "../_share.js";
import {
  newSecret, otpauthUrl, verifyTotp, savePendingSecret, readFactor, confirmFactor, deleteFactor,
  storeRecoveryCodes, useRecoveryCode, recoveryCodesLeft, newRecoveryCodes, issueChallenge,
  readChallenge, consumeChallenge, bumpChallengeAttempts, touchFactorStep, MAX_CHALLENGE_ATTEMPTS,
} from "./_totp.js";

async function subjectFor(request, env, scope) {
  if (scope === "admin") {
    const admin = await adminFrom(request, env);
    return admin ? { type: "admin", id: "primary", email: admin.email } : null;
  }
  const user = await userFrom(request, env);
  return user ? { type: "user", id: user.id, email: user.email } : null;
}

const NOT_SIGNED_IN = "سجّل الدخول الأول عشان تدير التحقق بخطوتين.";

export async function handleStatus({ request, env, scope }) {
  const subject = await subjectFor(request, env, scope);
  if (!subject) return fail(NOT_SIGNED_IN, 401);
  const factor = await readFactor(env, subject.type, subject.id);
  return json({
    enabled: Boolean(factor && factor.confirmed_at),
    pending: Boolean(factor && !factor.confirmed_at),
    recovery_codes_left: factor && factor.confirmed_at ? await recoveryCodesLeft(env, subject.type, subject.id) : 0,
  });
}

/* A fresh secret every time this is called, held as pending until a code from it
 * is confirmed. Nothing about the account's sign-in changes until then. */
export async function handleSetup({ request, env, scope }) {
  const subject = await subjectFor(request, env, scope);
  if (!subject) return fail(NOT_SIGNED_IN, 401);
  const existing = await readFactor(env, subject.type, subject.id);
  if (existing && existing.confirmed_at) return fail("التحقق بخطوتين مفعّل بالفعل على الحساب ده. لو عايز تغيّره، اقفله الأول.", 409, "already_enabled");
  const secret = newSecret();
  await savePendingSecret(env, subject.type, subject.id, secret);
  const url = otpauthUrl({ secret, account: subject.email || subject.id });
  return json({
    ok: true,
    secret,
    otpauth_url: url,
    /* Rendered here so the browser needs no QR library and no third-party call:
       the symbol is drawn from this platform's own encoder. */
    qr_svg: qrSvg(url, { margin: 2 }),
    account: subject.email || "",
  });
}

export async function handleEnable({ request, env, scope }) {
  const subject = await subjectFor(request, env, scope);
  if (!subject) return fail(NOT_SIGNED_IN, 401);
  const data = await body(request);
  if (!data) return fail("الطلب غير صالح.");
  const code = clean(data.code, 12);
  const factor = await readFactor(env, subject.type, subject.id);
  if (!factor) return fail("ابدأ الإعداد الأول، وبعدها اكتب الكود اللي ظهر في التطبيق.", 409, "setup_required");
  if (factor.confirmed_at) return fail("التحقق بخطوتين مفعّل بالفعل على الحساب ده.", 409, "already_enabled");
  const check = await verifyTotp(factor.secret, code, {});
  if (!check.ok) return fail("الكود غلط. اكتب الكود اللي ظاهر دلوقتي في تطبيق المصادقة.", 400, "invalid_code");
  /* The step is deliberately not recorded as used here: the merchant normally signs
     in again with the same six digits within the same thirty seconds, and refusing
     that would make the feature look broken right after it was turned on. The replay
     guard starts at the first sign-in, which is the place it protects. */
  await confirmFactor(env, subject.type, subject.id, null);
  const codes = newRecoveryCodes();
  await storeRecoveryCodes(env, subject.type, subject.id, codes);
  return json({
    ok: true,
    enabled: true,
    recovery_codes: codes,
    message: "التحقق بخطوتين اتفعّل. احفظ أكواد الاستعادة دي في مكان آمن — مش هتظهر تاني، وكل كود بيشتغل مرة واحدة.",
  });
}

/* Turning it off needs both factors: the password proves the person, the current
 * code (or one recovery code) proves the authenticator. A stolen session alone can
 * therefore not switch the protection off. */
export async function handleDisable({ request, env, scope }) {
  const subject = await subjectFor(request, env, scope);
  if (!subject) return fail(NOT_SIGNED_IN, 401);
  const data = await body(request);
  if (!data) return fail("الطلب غير صالح.");
  const password = String(data.password || "");
  const code = clean(data.code, 20);
  if (!password) return fail("اكتب كلمة المرور الأول.", 400, "password_required");
  const limit = await enforceKeyedLimit(env, { scope: "totp_disable_ip", key: "ip:" + requestIp(request), windowMs: 15 * 60 * 1000, max: 10 });
  if (!limit.allowed) return fail(limitReached(limit.retry_after_seconds).error, 429, "rate_limited");
  const factor = await readFactor(env, subject.type, subject.id);
  if (!factor || !factor.confirmed_at) return fail("التحقق بخطوتين مش مفعّل على الحساب ده.", 409, "not_enabled");
  const passwordOk = subject.type === "admin"
    ? await checkAdminPassword(subject.email, password, env)
    : await (async () => {
        const row = await env.DB.prepare("SELECT password_hash FROM users WHERE id=?").bind(subject.id).first();
        return Boolean(row && await verifyPassword(password, row.password_hash));
      })();
  if (!passwordOk) return fail("كلمة المرور غير صحيحة.", 403, "invalid_password");
  const check = await verifyTotp(factor.secret, code, { lastUsedStep: factor.last_used_step });
  const recoveryOk = check.ok ? false : await useRecoveryCode(env, subject.type, subject.id, code);
  if (!check.ok && !recoveryOk) return fail("الكود غلط. اكتب الكود الحالي من التطبيق أو كود استعادة.", 400, "invalid_code");
  await deleteFactor(env, subject.type, subject.id);
  return json({ ok: true, enabled: false, message: "التحقق بخطوتين اتقفل. تقدر تفعّله تاني في أي وقت من نفس المكان." });
}

/* The second step of a sign-in, for either surface. The challenge is the only
 * thing the request carries besides the code: the account is read from it, so a
 * code cannot be aimed at somebody else's session. */
export async function handleVerify({ request, env }) {
  const data = await body(request);
  if (!data) return fail("الطلب غير صالح.");
  const challenge = await readChallenge(env, data.challenge);
  if (!challenge) return fail("انتهت صلاحية الخطوة التانية. سجّل الدخول من جديد.", 401, "challenge_expired");
  const limit = await enforceKeyedLimit(env, { scope: "totp_verify_ip", key: "ip:" + requestIp(request), windowMs: 15 * 60 * 1000, max: 20 });
  if (!limit.allowed) return fail(limitReached(limit.retry_after_seconds).error, 429, "rate_limited");
  const factor = await readFactor(env, challenge.subject_type, challenge.subject_id);
  if (!factor || !factor.confirmed_at) {
    await consumeChallenge(env, challenge.id_hash);
    return fail("التحقق بخطوتين مش مفعّل على الحساب ده دلوقتي. سجّل الدخول من جديد.", 409, "not_enabled");
  }
  const code = clean(data.code, 20);
  const check = await verifyTotp(factor.secret, code, { lastUsedStep: factor.last_used_step });
  const usedRecovery = check.ok ? false : await useRecoveryCode(env, challenge.subject_type, challenge.subject_id, code);
  if (!check.ok && !usedRecovery) {
    const bump = await bumpChallengeAttempts(env, challenge.id_hash);
    return fail(
      bump.exhausted
        ? "محاولات كتير على الكود. سجّل الدخول من جديد وابعت كود جديد."
        : "الكود غلط أو انتهت صلاحيته. جرّب الكود اللي ظاهر دلوقتي في التطبيق.",
      bump.exhausted ? 429 : 401,
      bump.exhausted ? "too_many_attempts" : "invalid_code",
    );
  }
  if (check.ok) await touchFactorStep(env, challenge.subject_type, challenge.subject_id, check.step);
  await consumeChallenge(env, challenge.id_hash);

  if (challenge.subject_type === "admin") {
    const cookie = await createAdminSession(env, request, { name: "Admin device", platform: "web" }, false);
    return new Response(JSON.stringify({ ok: true, scope: "admin", recovery_code_used: usedRecovery }), {
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Set-Cookie": cookie },
    });
  }

  const user = await env.DB.prepare("SELECT u.id,u.email,u.is_active,b.reason ban_reason,b.expires_at ban_expires_at FROM users u LEFT JOIN account_bans b ON b.user_id=u.id WHERE u.id=?")
    .bind(challenge.subject_id).first();
  if (!user || !user.is_active) return fail("الحساب ده مش نشط. كلّم الدعم على البريد.", 403, "account_inactive");
  if (user.ban_reason !== null && user.ban_reason !== undefined && (user.ban_expires_at === null || Number(user.ban_expires_at) > Date.now())) {
    return fail("تم إيقاف الحساب. تواصل مع الدعم من صفحة تسجيل الدخول.", 403, "account_banned");
  }
  /* The password step's counter is only cleared once both steps are done, so a
     correct password followed by wrong codes keeps costing attempts. */
  await clearKeyedLimit(env, { scope: "login_pair", key: "pair:" + String(user.email || "").toLowerCase() + "|" + requestIp(request) });
  const sessionCookie = await createSession(user.id, env, request);
  return new Response(JSON.stringify({ ok: true, scope: "user", recovery_code_used: usedRecovery }), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Set-Cookie": sessionCookie },
  });
}

/* Issued by the two sign-in routes once the password is known to be correct. */
export async function startChallenge(env, subjectType, subjectId) {
  return issueChallenge(env, subjectType, subjectId);
}

export { MAX_CHALLENGE_ATTEMPTS };

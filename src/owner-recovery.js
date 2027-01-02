/* Merchant recovery-code entry for /login.
 *
 * The platform administrator mints a per-store 8-digit code in /admin ("كود استعادة",
 * valid for 15 minutes, single use) for a merchant who lost their password. The
 * backend endpoint /api/auth/recovery/reset takes the account email, the 8-digit
 * code and the new password. Before this module, /login only offered the 6-digit
 * email reset (/api/auth/password-reset/confirm), which rejects an 8-digit code, so
 * an admin could mint codes that no merchant could ever redeem.
 *
 * The markup is Arabic, like the rest of the sign-in page; the app's Arabic/English
 * toggle translates these labels through the shared dictionary in app.js.
 */

import { passwordStrengthMarkup } from "./password-strength-field.js";
import { MIN_RESET_PASSWORD_LENGTH } from "./password-strength.js";

export const RECOVERY_CODE_ENDPOINT = "/api/auth/recovery/reset";
export const RECOVERY_CODE_LENGTH = 8;
/* The reset endpoints ask for ten, so the field measures against the same ten the
   server will apply, from the one file both sides read. */
export const MIN_RECOVERY_PASSWORD_LENGTH = MIN_RESET_PASSWORD_LENGTH;

/* Entry button shown next to the email password reset on /login. */
export function recoveryCodeToggleHtml(){
  return '<button class="text-button" id="ownerCodeToggle" type="button">نسيت كلمة المرور؟ عندك كود استعادة من إدارة المنصة؟</button><div id="ownerCodeRecovery" hidden></div>';
}

/* The merchant-facing form the entry button reveals. */
export function recoveryCodePanelHtml(){
  return '<div class="recovery-panel" id="ownerCodePanel">'
    +'<p class="muted small">تواصل مع إدارة المنصة واطلب كود استعادة لحساب متجرك. الكود صالح لمدة 15 دقيقة ويستخدم مرة واحدة.</p>'
    +'<form id="ownerCodeForm" novalidate>'
    +'<div class="field"><label for="ownerCodeEmail">البريد الإلكتروني للحساب</label>'
    +'<input id="ownerCodeEmail" name="email" type="email" required maxlength="190" autocomplete="email"></div>'
    +'<div class="field"><label for="ownerCode">كود الاستعادة المكوّن من 8 أرقام</label>'
    +'<input id="ownerCode" name="code" inputmode="numeric" pattern="[0-9]{8}" maxlength="8" required autocomplete="one-time-code" dir="ltr"></div>'
    +'<div class="field"><label for="ownerCodePassword">كلمة المرور الجديدة (10 أحرف على الأقل)</label>'
    +'<input id="ownerCodePassword" name="password" type="password" minlength="10" required autocomplete="new-password">'
    +passwordStrengthMarkup("ownerCodePasswordStrength")+'</div>'
    +'<button class="btn full" type="submit">تغيير كلمة المرور</button>'
    +'<div id="ownerCodeMsg" role="status"></div>'
    +'</form></div>';
}

/* Normalize what the merchant typed. Codes are pasted with stray spaces often enough to strip them. */
export function readRecoveryCodeForm(formData){
  const value = key => String(formData?.get?.(key) ?? "");
  return {
    email: value("email").trim().toLowerCase(),
    code: value("code").replace(/\s+/g, ""),
    password: value("password")
  };
}

/* Client-side checks before the request: a wrong shape only wastes one of the code's five attempts. */
export function validateRecoveryCodeForm(values){
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) return { field: "email", message: "اكتب البريد الإلكتروني للحساب بشكل صحيح." };
  if (!new RegExp(`^[0-9]{${RECOVERY_CODE_LENGTH}}$`).test(values.code)) return { field: "code", message: "كود الاستعادة لازم يكون 8 أرقام." };
  if (values.password.length < MIN_RECOVERY_PASSWORD_LENGTH) return { field: "password", message: "كلمة المرور الجديدة لازم تكون 10 أحرف على الأقل." };
  return null;
}

/* POST exactly what the backend reads: email, code, password. */
export async function submitRecoveryCode(api, values){
  return api(RECOVERY_CODE_ENDPOINT, {
    method: "POST",
    body: JSON.stringify({ email: values.email, code: values.code, password: values.password })
  });
}

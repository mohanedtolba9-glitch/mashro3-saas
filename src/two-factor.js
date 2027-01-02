/* Two-factor authentication in the dashboard and the admin panel.
 *
 * Everything here is opt-in and lives where the account manages its own security:
 * a merchant finds it at the bottom of Store settings, the platform admin at the
 * bottom of the control panel. An account that never touches it signs in exactly
 * as it did before.
 *
 * The server owns every decision: the secret, the QR payload, whether a code is
 * right, and the recovery codes (which are shown once, here, and never again).
 * This module only paints what the server answered.
 */

const LABELS = {
  title: "التحقق بخطوتين",
  introOff: "اختياري، ومش مفعّل على الحساب ده. لما تفعّله، تسجيل الدخول بيطلب كود من تطبيق المصادقة (Google Authenticator أو أي تطبيق TOTP) بعد كلمة المرور.",
  introOn: "مفعّل على الحساب ده: تسجيل الدخول بيطلب كود من تطبيق المصادقة بعد كلمة المرور، وأكواد الاستعادة بتشتغل لو فقدت التطبيق.",
  introSetup: "اختياري. امسح الكود واكتب أول كود من التطبيق عشان التفعيل يتم.",
  off: "غير مفعّل",
  on: "مفعّل",
  start: "تفعيل التحقق بخطوتين",
  scan: "١. افتح تطبيق المصادقة على تليفونك وامسح الكود ده.",
  manual: "أو اكتب المفتاح ده يدويًا في التطبيق:",
  copy: "نسخ",
  copied: "تم النسخ",
  enterCode: "٢. اكتب الكود اللي ظهر في التطبيق (٦ أرقام).",
  confirm: "تأكيد وتفعيل",
  cancel: "إلغاء",
  saving: "جاري التحقق...",
  recoveryTitle: "أكواد الاستعادة",
  recoveryIntro: "احفظ الأكواد دي في مكان آمن. كل كود بيشتغل مرة واحدة لو فقدت التطبيق، ومش هتظهر تاني.",
  recoveryCopy: "نسخ كل الأكواد",
  recoveryLeft: "أكواد الاستعادة المتبقية: ",
  done: "تمام، حفظتهم",
  disableTitle: "إيقاف التحقق بخطوتين",
  disableIntro: "محتاج كلمة المرور وكود حالي من التطبيق (أو كود استعادة) عشان تقفله. جلسة مسروقة لوحدها مش هتقدر تقفله.",
  password: "كلمة المرور",
  code: "الكود الحالي أو كود استعادة",
  codeShort: "كود التحقق (٦ أرقام)",
  challengeCode: "الكود من التطبيق (أو كود استعادة)",
  disable: "إيقاف التحقق بخطوتين",
  challengeTitle: "خطوة تحقق إضافية",
  challengeIntro: "التحقق بخطوتين مفعّل على الحساب ده. اكتب الكود من تطبيق المصادقة، أو كود استعادة.",
  challengeSubmit: "تأكيد الدخول",
};

const esc0 = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function panel(inner, { tone = "" } = {}) {
  return '<section class="card two-factor-card" style="margin-top:18px' + (tone ? ";border-color:#8b6b32" : "") + '">' + inner + "</section>";
}

/* The badge has to be readable at a glance and unmistakable between the two
   states, so it carries its own colours instead of the shared .pill class: a
   solid green "مفعّل" can never be confused with the outlined grey "غير مفعّل",
   on a light dashboard card or on the dark admin one. */
const BADGE_ON = 'style="background:#1f7a4d;color:#ffffff;border:1px solid #1f7a4d;font-weight:700"';
const BADGE_OFF = 'style="background:transparent;color:#6b7787;border:1px solid #c9d2dc"';

function head(pill, { on = false, intro = LABELS.introOff } = {}) {
  const badge = '<span class="pill" ' + (on ? BADGE_ON : BADGE_OFF) + '>' + pill + '</span>';
  return '<div class="content-head"><div><div class="eyebrow">ACCOUNT SECURITY</div><h3>' + LABELS.title +
    '</h3><p class="muted small">' + intro + '</p></div>' + badge + '</div>';
}

/* The merchant's settings tab and the admin panel both call this with the slot
   element the page rendered. `api` is the app's own fetch wrapper, so the session
   cookie, the error shape and the JSON parsing stay identical to the rest of the
   console. */
export async function mountTwoFactorSettings(container, { scope = "user", api, esc = esc0 } = {}) {
  if (!container) return;
  const base = scope === "admin" ? "/api/admin/auth/2fa" : "/api/auth/2fa";

  const load = async () => {
    container.innerHTML = panel(head("…") + '<p class="muted small">جاري التحميل...</p>');
    let status;
    try {
      status = await api(base + "/status");
    } catch (error) {
      container.innerHTML = panel(head("—", { intro: "" }) + '<p class="error">' + esc(error.message || "تعذر تحميل الحالة.") + "</p>");
      return;
    }
    if (status.enabled) renderEnabled(status);
    else renderDisabled();
  };

  const renderDisabled = () => {
    container.innerHTML = panel(
      head(LABELS.off, { on: false }) +
      '<div class="actions"><button class="btn" id="tfStart" type="button">' + LABELS.start + '</button></div><div id="tfSetupArea"></div>',
    );
    const start = container.querySelector("#tfStart");
    if (start) start.onclick = () => startSetup(start);
  };

  const startSetup = async (button) => {
    const area = container.querySelector("#tfSetupArea");
    button.disabled = true;
    area.innerHTML = '<p class="muted small">جاري تجهيز المفتاح...</p>';
    let setup;
    try {
      setup = await api(base + "/setup", { method: "POST", body: "{}" });
    } catch (error) {
      area.innerHTML = '<p class="error">' + esc(error.message) + "</p>";
      button.disabled = false;
      return;
    }
    area.innerHTML =
      '<div class="two-factor-setup">' +
      '<p class="muted small">' + LABELS.scan + "</p>" +
      '<div class="two-factor-qr" style="max-width:240px;background:#fff;padding:10px;border-radius:12px">' + (setup.qr_svg || "") + "</div>" +
      '<p class="muted small" style="margin-top:12px">' + LABELS.manual + "</p>" +
      '<p><code dir="ltr" id="tfSecret">' + esc(setup.secret) + '</code> <button type="button" class="btn ghost small" id="tfCopySecret">' + LABELS.copy + "</button></p>" +
      '<p class="muted small">' + LABELS.enterCode + "</p>" +
      '<div class="field"><label for="tfCode">' + LABELS.codeShort + '</label><input id="tfCode" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" dir="ltr"></div>' +
      '<div class="actions"><button class="btn" type="button" id="tfConfirm">' + LABELS.confirm + '</button><button class="btn ghost" type="button" id="tfCancel">' + LABELS.cancel + "</button></div>" +
      '<div id="tfSetupMsg" data-verbatim></div></div>';
    const secretButton = area.querySelector("#tfCopySecret");
    if (secretButton) {
      secretButton.onclick = async () => {
        try {
          await navigator.clipboard.writeText(String(setup.secret || ""));
          secretButton.textContent = LABELS.copied;
        } catch {
          secretButton.textContent = "انسخ يدويًا";
        }
      };
    }
    const cancel = area.querySelector("#tfCancel");
    if (cancel) cancel.onclick = () => { area.innerHTML = ""; button.disabled = false; };
    const confirm = area.querySelector("#tfConfirm");
    const message = area.querySelector("#tfSetupMsg");
    if (confirm) {
      confirm.onclick = async () => {
        const code = String(area.querySelector("#tfCode")?.value || "").trim();
        if (!/^[0-9]{6}$/.test(code)) { message.className = "error"; message.textContent = "اكتب الكود المكوّن من ٦ أرقام."; return; }
        confirm.disabled = true;
        message.className = "muted small";
        message.textContent = LABELS.saving;
        try {
          const result = await api(base + "/enable", { method: "POST", body: JSON.stringify({ code }) });
          renderRecoveryCodes(result.recovery_codes || []);
        } catch (error) {
          message.className = "error";
          message.textContent = error.message;
          confirm.disabled = false;
        }
      };
    }
  };

  const renderRecoveryCodes = (codes) => {
    container.innerHTML = panel(
      head(LABELS.on, { on: true, intro: LABELS.introOn }) +
      "<h4>" + LABELS.recoveryTitle + "</h4>" +
      '<p class="muted small">' + LABELS.recoveryIntro + "</p>" +
      '<pre dir="ltr" class="two-factor-codes" style="white-space:pre-wrap;font-size:15px;line-height:1.9">' + esc(codes.join("\n")) + "</pre>" +
      '<div class="actions"><button type="button" class="btn secondary small" id="tfCopyCodes">' + LABELS.recoveryCopy + '</button><button type="button" class="btn" id="tfRecoveryDone">' + LABELS.done + "</button></div>",
      { tone: "warn" },
    );
    const copy = container.querySelector("#tfCopyCodes");
    if (copy) {
      copy.onclick = async () => {
        try {
          await navigator.clipboard.writeText(codes.join("\n"));
          copy.textContent = LABELS.copied;
        } catch {
          copy.textContent = "انسخ يدويًا";
        }
      };
    }
    const done = container.querySelector("#tfRecoveryDone");
    if (done) done.onclick = () => load();
  };

  const renderEnabled = (status) => {
    container.innerHTML = panel(
      head(LABELS.on, { on: true, intro: LABELS.introOn }) +
      '<p class="muted small">' + LABELS.recoveryLeft + "<b>" + Number(status.recovery_codes_left || 0) + "</b></p>" +
      "<details class=\"two-factor-disable\"><summary>" + LABELS.disableTitle + "</summary>" +
      '<p class="muted small">' + LABELS.disableIntro + "</p>" +
      '<div class="field"><label for="tfPassword">' + LABELS.password + '</label><input id="tfPassword" type="password" autocomplete="current-password"></div>' +
      '<div class="field"><label for="tfDisableCode">' + LABELS.code + '</label><input id="tfDisableCode" autocomplete="one-time-code" dir="ltr" maxlength="14"></div>' +
      '<div class="actions"><button class="btn danger" type="button" id="tfDisable">' + LABELS.disable + "</button></div>" +
      '<div id="tfDisableMsg" data-verbatim></div></details>',
    );
    const button = container.querySelector("#tfDisable");
    const message = container.querySelector("#tfDisableMsg");
    if (button) {
      button.onclick = async () => {
        const password = String(container.querySelector("#tfPassword")?.value || "");
        const code = String(container.querySelector("#tfDisableCode")?.value || "").trim();
        if (!password) { message.className = "error"; message.textContent = "اكتب كلمة المرور."; return; }
        if (!code) { message.className = "error"; message.textContent = "اكتب الكود الحالي أو كود استعادة."; return; }
        button.disabled = true;
        message.className = "muted small";
        message.textContent = LABELS.saving;
        try {
          await api(base + "/disable", { method: "POST", body: JSON.stringify({ password, code }) });
          load();
        } catch (error) {
          message.className = "error";
          message.textContent = error.message;
          button.disabled = false;
        }
      };
    }
  };

  await load();
}

/* The code step both sign-in screens show once the password was accepted. It is
   rendered into the message area the form already uses, so no page has to grow a
   second form. */
export function startTwoFactorChallenge({ result, container, api, esc = esc0, onDone } = {}) {
  if (!container || !result?.challenge) return;
  container.className = "";
  container.innerHTML =
    '<div class="recovery-panel" style="margin-top:12px"><h3 style="font-size:17px;margin:0 0 8px">' + LABELS.challengeTitle + "</h3>" +
    '<p class="muted small">' + LABELS.challengeIntro + "</p>" +
    '<form id="tfChallengeForm"><div class="field"><label for="tfChallengeCode">' + LABELS.challengeCode + '</label>' +
    '<input id="tfChallengeCode" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="14" dir="ltr" required autofocus></div>' +
    '<button class="btn full" type="submit">' + LABELS.challengeSubmit + "</button>" +
    '<div id="tfChallengeMsg" data-verbatim></div></form></div>';
  const form = container.querySelector("#tfChallengeForm");
  const message = container.querySelector("#tfChallengeMsg");
  const input = container.querySelector("#tfChallengeCode");
  if (input) input.focus();
  form.onsubmit = async (event) => {
    event.preventDefault();
    const code = String(input.value || "").trim();
    if (!code) { message.className = "error"; message.textContent = "اكتب الكود الأول."; return; }
    const button = form.querySelector("button");
    button.disabled = true;
    message.className = "muted small";
    message.textContent = LABELS.saving;
    try {
      await api("/api/auth/2fa/verify", { method: "POST", body: JSON.stringify({ challenge: result.challenge, code }) });
      if (typeof onDone === "function") onDone();
    } catch (error) {
      message.className = "error";
      message.textContent = esc(error.message);
      button.disabled = false;
      input.select?.();
    }
  };
}

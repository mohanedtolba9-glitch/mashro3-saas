/* BAYNZO outbound email.

   One identity sends every BAYNZO message: baynzo.team@gmail.com with the
   BAYNZO display name. The transport is configuration, never a code change:

     EMAIL_DRIVER=apps_script   BAYNZO_MAILER_URL + BAYNZO_MAILER_SECRET
     EMAIL_DRIVER=smtp          GMAIL_SMTP_USER + GMAIL_SMTP_APP_PASSWORD
     EMAIL_DRIVER=brevo         BREVO_API_KEY
     EMAIL_DRIVER=sendgrid      SENDGRID_API_KEY

   With no EMAIL_DRIVER the first credential present wins, and the Google
   gateway is preferred. That order is deliberate: a message whose From header
   is a @gmail.com address may only be sent from Google's own servers. Gmail
   refuses mail that carries a @gmail.com From and arrives from another
   provider, and Yahoo and AOL enforce the same policy, so a transactional
   provider can only ever send this identity from its own domain (see
   docs/BAYNZO_EMAIL_SETUP.md).

   MAIL_FROM_EMAIL, MAIL_FROM_NAME and MAIL_REPLY_TO override the identity
   without touching code, so the day BAYNZO has its own domain the switch is
   configuration only.
*/
import { smtpSend } from "./_smtp.js";

export const SUPPORT_EMAIL = "baynzo.team@gmail.com";
export const SUPPORT_NAME = "BAYNZO";
const REQUEST_TIMEOUT_MS = 12000;

export function senderIdentity(env) {
  const email = String(env?.MAIL_FROM_EMAIL || SUPPORT_EMAIL).trim().toLowerCase();
  const name = String(env?.MAIL_FROM_NAME || SUPPORT_NAME).trim() || SUPPORT_NAME;
  const replyTo = String(env?.MAIL_REPLY_TO || env?.MAIL_FROM_EMAIL || SUPPORT_EMAIL).trim().toLowerCase();
  return { email, name, replyTo };
}

export function emailDriver(env) {
  const requested = String(env?.EMAIL_DRIVER || "").trim().toLowerCase();
  if (["apps_script", "smtp", "brevo", "sendgrid"].includes(requested)) {
    return credentialFor(env, requested) ? requested : "";
  }
  for (const driver of ["apps_script", "smtp", "brevo", "sendgrid"]) if (credentialFor(env, driver)) return driver;
  return "";
}

function credentialFor(env, driver) {
  if (driver === "apps_script") return !!(env?.BAYNZO_MAILER_URL && env?.BAYNZO_MAILER_SECRET);
  if (driver === "smtp") return !!(env?.GMAIL_SMTP_USER && env?.GMAIL_SMTP_APP_PASSWORD);
  if (driver === "brevo") return !!env?.BREVO_API_KEY;
  if (driver === "sendgrid") return !!env?.SENDGRID_API_KEY;
  return false;
}

export function emailConfigured(env) {
  return emailDriver(env) !== "";
}

export function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(value || "").trim());
}

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* The one shell every BAYNZO email uses: RTL Arabic, black and gold, the
   message in the middle and the sender named at the bottom. */
export function wrapHtml({ title, heading, body, footer }) {
  return [
    '<div dir="rtl" style="margin:0;padding:24px;background:#0b0b0c;font-family:\'Noto Sans Arabic\',Tahoma,Arial,sans-serif">',
    '<div style="max-width:520px;margin:0 auto;background:#131316;border:1px solid #2a2a2f;border-radius:18px;padding:28px;color:#f4f1ea">',
    '<div style="letter-spacing:3px;font-size:12px;color:#c8a45c;margin-bottom:18px">BAYNZO</div>',
    `<h1 style="margin:0 0 14px;font-size:21px;color:#ffffff">${escapeHtml(heading || title)}</h1>`,
    `<div style="font-size:15px;line-height:1.9;color:#e8e4da">${body}</div>`,
    `<div style="margin-top:22px;padding-top:16px;border-top:1px solid #2a2a2f;font-size:12px;line-height:1.8;color:#9a968c">${footer || "رسالة تلقائية من منصة BAYNZO."}</div>`,
    "</div></div>",
  ].join("");
}

export function codeBlockHtml(code) {
  return `<div style="margin:18px 0;text-align:center"><span dir="ltr" style="display:inline-block;font-size:30px;letter-spacing:10px;font-weight:700;color:#c8a45c">${escapeHtml(code)}</span></div>`;
}

async function post(url, headers, payload) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  let data = {};
  try { data = await response.json(); } catch { data = {}; }
  return { ok: response.ok, status: response.status, data };
}

export async function sendEmail(env, message) {
  const driver = emailDriver(env);
  if (!driver) throw new Error("Email delivery is not configured.");
  const to = String(message?.to || "").trim().toLowerCase();
  if (!validEmail(to)) throw new Error("A valid recipient address is required.");
  const identity = senderIdentity(env);
  const subject = String(message?.subject || "BAYNZO").slice(0, 180);
  const text = String(message?.text || "").slice(0, 20000);
  const html = String(message?.html || wrapHtml({ heading: subject, body: `<p>${escapeHtml(text)}</p>` }));
  const replyTo = String(message?.replyTo || identity.replyTo).trim().toLowerCase();

  if (driver === "apps_script") {
    const result = await post(String(env.BAYNZO_MAILER_URL), {}, {
      secret: String(env.BAYNZO_MAILER_SECRET),
      to, subject, text, html,
      fromName: identity.name,
      replyTo,
    });
    if (!result.ok || result.data?.ok !== true) throw new Error("Email gateway rejected the message.");
    return { ok: true, driver };
  }

  if (driver === "smtp") {
    // Loaded here so the module can be imported by the Node tests too: only the
    // Workers runtime resolves the cloudflare:sockets specifier. A runtime that
    // cannot provide it says so instead of failing as a generic send error.
    let connect;
    try { ({ connect } = await import("cloudflare:sockets")); }
    catch (error) { throw new Error("The SMTP transport is unavailable in this runtime (" + String(error?.message || error) + "). Use EMAIL_DRIVER=apps_script."); }
    const result = await smtpSend({
      connect,
      host: String(env.GMAIL_SMTP_HOST || "smtp.gmail.com"),
      port: Number(env.GMAIL_SMTP_PORT || 465),
      user: String(env.GMAIL_SMTP_USER),
      password: String(env.GMAIL_SMTP_APP_PASSWORD),
      from: identity.email,
      fromName: identity.name,
      to,
      subject,
      text,
      html,
      replyTo,
    });
    return { ok: true, driver, id: result.id };
  }

  if (driver === "brevo") {
    const result = await post("https://api.brevo.com/v3/smtp/email", { "api-key": String(env.BREVO_API_KEY), accept: "application/json" }, {
      sender: { email: identity.email, name: identity.name },
      replyTo: { email: replyTo, name: identity.name },
      to: [{ email: to }],
      subject,
      htmlContent: html,
      textContent: text,
      headers: { "X-Mailer": "BAYNZO" },
    });
    if (!result.ok) throw new Error("Email provider rejected the message.");
    return { ok: true, driver, id: result.data?.messageId || "" };
  }

  const result = await post("https://api.sendgrid.com/v3/mail/send", { Authorization: "Bearer " + String(env.SENDGRID_API_KEY) }, {
    personalizations: [{ to: [{ email: to }] }],
    from: { email: identity.email, name: identity.name },
    reply_to: { email: replyTo, name: identity.name },
    subject,
    content: [{ type: "text/plain", value: text }, { type: "text/html", value: html }],
  });
  if (!result.ok) throw new Error("Email provider rejected the message.");
  return { ok: true, driver, id: result.data?.message_id || "" };
}

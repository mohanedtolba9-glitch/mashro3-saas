/* Temporary diagnostic: which mail keys does the Function actually see at runtime?
 *
 * Reports booleans only - never a value, a prefix or a length. Delete this route in the
 * deployment after it has answered once.
 */
const KEYS = ["EMAIL_DRIVER", "GMAIL_SMTP_USER", "GMAIL_SMTP_APP_PASSWORD", "OTP_PEPPER", "MAIL_FROM_EMAIL", "BAYNZO_MAILER_URL"];

export async function onRequestGet({ env }) {
  const present = {};
  for (const key of KEYS) present[key] = typeof env?.[key] === "string" && env[key].length > 0;
  return new Response(JSON.stringify({ checked_at: new Date().toISOString(), present }), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}

/* POST /api/public/marketing/lead

   The storefront popup posts here: an address, the store, and whatever is in
   the cart at that moment. The answer is the one-time code the popup shows.

   The browser never decides the discount and never sees another customer's
   data: the code is minted here, the cart is priced here, and the same address
   asking twice gets the same code back instead of a second one.

   Nothing here may break a storefront: a store with the popup switched off, a
   database without the migration, or a mail transport that is not configured
   answers with a refusal the popup can display, not a 500.
*/
import { json, fail, body, clean, getPublicStore } from "../../_lib.js";
import { enforceKeyedLimit, requestIp } from "../../_otp.js";
import {
  buildWelcomeEmail,
  ensureLead,
  maybeSweep,
  normalizeEmail,
  readMarketingSettings,
  sendMarketingMessage,
  snapshotCart,
} from "../../_marketing-email.js";

async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(value)));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

/* Eight captures an hour from one client is plenty for a real shopper and not
   enough to fill a merchant's list with junk. */
async function captureLimited(request, env, storeId) {
  const client = request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For") || "unknown";
  const key = await sha256("BAYNZO_LEAD_V1:" + storeId + ":" + client);
  const now = Date.now();
  try {
    const row = await env.DB.prepare("SELECT attempts,window_started_at FROM marketing_capture_attempts WHERE ip_hash=?").bind(key).first();
    if (!row) {
      await env.DB.prepare("INSERT INTO marketing_capture_attempts(ip_hash,attempts,window_started_at) VALUES(?,1,?)").bind(key, now).run();
      return false;
    }
    if (now - Number(row.window_started_at || 0) > 60 * 60 * 1000) {
      await env.DB.prepare("UPDATE marketing_capture_attempts SET attempts=1,window_started_at=? WHERE ip_hash=?").bind(now, key).run();
      return false;
    }
    if (Number(row.attempts || 0) >= 8) return true;
    await env.DB.prepare("UPDATE marketing_capture_attempts SET attempts=attempts+1 WHERE ip_hash=?").bind(key).run();
    return false;
  } catch {
    /* A missing table must not turn a capture into an error. */
    return false;
  }
}

export async function onRequestPost({ request, env, waitUntil }) {
  const payload = await body(request);
  if (!payload) return fail("بيانات غير صحيحة");
  const store = await getPublicStore(env, clean(payload.slug, 60));
  if (!store) return fail("المتجر غير متاح", 404);
  const settings = await readMarketingSettings(env, store.id);
  if (!settings.available || !Number(settings.popup_enabled)) return fail("العرض غير متاح حاليًا", 404);
  const email = normalizeEmail(payload.email);
  if (!email) return fail("اكتب إيميل صحيح");
  if (await captureLimited(request, env, store.id)) return fail("محاولات كثيرة من نفس الجهاز. حاول تاني بعد شوية.", 429);
  /* The popup is public and writes a row per address, so the address itself carries
     a ceiling too, through the same helper the sign-in and checkout routes use. */
  const captureCap = await enforceKeyedLimit(env, { scope: "capture_ip", key: "ip:" + requestIp(request), windowMs: 60 * 60 * 1000, max: 12 });
  if (!captureCap.allowed) return fail("محاولات كثيرة من نفس الاتصال. حاول تاني بعد شوية.", 429, "rate_limited");

  let result;
  try {
    result = await ensureLead(env, { storeId: store.id, email, source: clean(payload.source, 20) || "popup", percent: Number(settings.discount_percent) });
  } catch (error) {
    console.log("Lead capture failed", store.id, error?.message || error);
    return fail("تعذر حفظ الإيميل دلوقتي. حاول تاني.", 503);
  }
  if (result.error) return fail("اكتب إيميل صحيح");

  const origin = new URL(request.url).origin;
  let cart = null;
  try {
    if (Array.isArray(payload.items) && payload.items.length) cart = await snapshotCart(env, { storeId: store.id, lead: result.lead, items: payload.items });
  } catch (error) {
    console.log("Cart snapshot on capture failed", store.id, error?.message || error);
  }

  /* The welcome message is sent once, to a new address, and only when the
     merchant asked for it. A returning address gets the code again on screen
     without a second email. */
  if (result.created && Number(settings.welcome_email)) {
    const message = buildWelcomeEmail({ store, lead: result.lead, coupon: result.coupon, origin });
    const task = sendMarketingMessage(env, { store, lead: result.lead, kind: "welcome", subject: message.subject, text: message.text, html: message.html });
    if (typeof waitUntil === "function") waitUntil(task);
    else await task;
  }

  /* The storefront is the one place that reliably sees traffic, so a capture is
     also a chance to run the abandoned-cart sweep for this store. */
  const sweep = maybeSweep(env, store.id, origin);
  if (typeof waitUntil === "function") waitUntil(sweep);
  else await sweep.catch(() => {});

  const coupon = result.coupon;
  return json({
    ok: true,
    email,
    code: coupon?.code || "",
    percent: Number(coupon?.discount_percent || 0),
    already: !result.created,
    restore_token: cart?.restore_token || "",
    message: coupon
      ? result.created
        ? "تم! كود الخصم بتاعك جاهز."
        : "أنت مسجل عندنا بالفعل، وده كود الخصم بتاعك."
      : "أنت مسجل عندنا بالفعل، وكود الخصم بتاعك اتستخدم.",
  });
}

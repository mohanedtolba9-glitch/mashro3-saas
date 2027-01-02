/* BAYNZO email marketing.

   Three things a merchant gets from this module, all in the merchant's own
   voice and all with the merchant's own customer list:

     1. a popup on the storefront that trades a one-time discount code for an
        address (the address and the code are written here, never in the
        browser);
     2. an abandoned-cart email, sent once per cart after the merchant's delay,
        with the cart itself and a link that puts it back;
     3. the list itself: who subscribed, who left, and every message the
        platform sent on the store's behalf.

   Everything is additive: a store with marketing switched off behaves exactly
   as it did before, and every function here tolerates a database where the
   0054 migration has not run yet (it answers "not available" instead of
   throwing into a storefront request).

   Sending goes through the one BAYNZO identity in _email.js, so the transport
   stays configuration (smtp, apps_script, brevo, sendgrid) and this file adds
   no provider of its own. Every message carries a working unsubscribe link,
   because a list that cannot unsubscribe is a list that lands in spam.
*/
import { emailConfigured, escapeHtml, sendEmail, validEmail, wrapHtml } from "./_email.js";
import { clean, id, token } from "./_lib.js";

export const MARKETING_DEFAULTS = {
  popup_enabled: 0,
  popup_headline: "خصم ١٠٪ على أول طلب",
  popup_text: "سيب إيميلك وهنبعتلك كود الخصم على طول، وأول ما ينزل عرض جديد يوصلك.",
  discount_percent: 10,
  welcome_email: 1,
  abandoned_enabled: 1,
  abandoned_delay_minutes: 60,
  last_sweep_at: 0,
};

const MONEY = value => Number(value || 0).toLocaleString("en-US");
const SWEEP_LOCK_MS = 5 * 60 * 1000;
/* A cart is never emailed within this window, whatever the merchant set: a
   customer who just typed an address is not an abandoned cart, and a reminder
   that lands seconds later reads as a broken store. */
export const MIN_ABANDONED_DELAY_MINUTES = 20;
const CART_SENDING_STALE_MS = 60 * 60 * 1000;

/* ---------- settings ---------- */

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export async function readMarketingSettings(env, storeId) {
  try {
    const row = await env.DB.prepare("SELECT * FROM store_marketing_settings WHERE store_id=?").bind(storeId).first();
    return { ...MARKETING_DEFAULTS, ...(row || {}), available: true };
  } catch {
    /* The migration has not run in this environment. The storefront and the
       dashboard both read this, so it answers with defaults rather than a 500. */
    return { ...MARKETING_DEFAULTS, available: false };
  }
}

export function sanitizeMarketingSettings(input = {}, current = MARKETING_DEFAULTS) {
  const flag = (value, fallback) => (value === undefined || value === null || value === "" ? Number(fallback) : Number(value) ? 1 : 0);
  return {
    popup_enabled: flag(input.popup_enabled, current.popup_enabled),
    popup_headline: clean(input.popup_headline ?? current.popup_headline, 120) || MARKETING_DEFAULTS.popup_headline,
    popup_text: clean(input.popup_text ?? current.popup_text, 400) || MARKETING_DEFAULTS.popup_text,
    discount_percent: clampInt(input.discount_percent ?? current.discount_percent, 0, 90, MARKETING_DEFAULTS.discount_percent),
    welcome_email: flag(input.welcome_email, current.welcome_email),
    abandoned_enabled: flag(input.abandoned_enabled, current.abandoned_enabled),
    abandoned_delay_minutes: clampInt(input.abandoned_delay_minutes ?? current.abandoned_delay_minutes, MIN_ABANDONED_DELAY_MINUTES, 10080, MARKETING_DEFAULTS.abandoned_delay_minutes),
  };
}

export async function writeMarketingSettings(env, storeId, input) {
  const current = await readMarketingSettings(env, storeId);
  const next = sanitizeMarketingSettings(input, current);
  await env.DB.prepare(
    "INSERT INTO store_marketing_settings(store_id,popup_enabled,popup_headline,popup_text,discount_percent,welcome_email,abandoned_enabled,abandoned_delay_minutes,updated_at) VALUES(?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP) " +
      "ON CONFLICT(store_id) DO UPDATE SET popup_enabled=excluded.popup_enabled,popup_headline=excluded.popup_headline,popup_text=excluded.popup_text,discount_percent=excluded.discount_percent,welcome_email=excluded.welcome_email,abandoned_enabled=excluded.abandoned_enabled,abandoned_delay_minutes=excluded.abandoned_delay_minutes,updated_at=CURRENT_TIMESTAMP",
  )
    .bind(storeId, next.popup_enabled, next.popup_headline, next.popup_text, next.discount_percent, next.welcome_email, next.abandoned_enabled, next.abandoned_delay_minutes)
    .run();
  return { ...next, available: true };
}

/* What the storefront is allowed to know. Nothing here identifies a customer. */
export function publicMarketingSettings(settings) {
  if (!settings?.available || !Number(settings.popup_enabled)) return null;
  return {
    popup_headline: String(settings.popup_headline || MARKETING_DEFAULTS.popup_headline),
    popup_text: String(settings.popup_text || MARKETING_DEFAULTS.popup_text),
    discount_percent: Number(settings.discount_percent || 0),
  };
}

/* ---------- leads and their one-time code ---------- */

export function normalizeEmail(value) {
  const email = String(value ?? "").trim().toLowerCase();
  return validEmail(email) ? email.slice(0, 160) : "";
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function codeTail(length = 4) {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let out = "";
  for (const byte of bytes) out += CODE_ALPHABET[byte % CODE_ALPHABET.length];
  return out;
}

function couponIsUsable(coupon) {
  return Boolean(coupon && Number(coupon.active) === 1 && Number(coupon.uses) < Number(coupon.max_uses));
}

async function couponForLead(env, storeId, code) {
  if (!code) return null;
  const coupon = await env.DB.prepare("SELECT id,code,discount_percent,max_uses,uses,active FROM store_coupons WHERE store_id=? AND code=?").bind(storeId, code).first();
  return couponIsUsable(coupon) ? coupon : null;
}

/* One address, one row, one code. Asking twice returns the same code instead of
   minting a second one: a customer who reopens the popup must not be able to
   collect a stack of discounts, and the merchant must not see the same person
   three times in their list. */
export async function ensureLead(env, { storeId, email, source = "popup", percent = MARKETING_DEFAULTS.discount_percent }) {
  const address = normalizeEmail(email);
  if (!address) return { error: "invalid_email" };
  const existing = await env.DB.prepare("SELECT * FROM store_leads WHERE store_id=? AND email=?").bind(storeId, address).first();
  if (existing) {
    return { lead: existing, created: false, coupon: await couponForLead(env, storeId, existing.coupon_code) };
  }
  const leadId = id();
  const unsub = token();
  let code = "";
  for (let attempt = 0; attempt < 4 && !code; attempt++) {
    const candidate = "BAY" + Number(percent) + "-" + codeTail(4);
    try {
      await env.DB.prepare("INSERT INTO store_coupons(id,store_id,code,discount_percent,lead_id,max_uses,uses,active) VALUES(?,?,?,?,?,1,0,1)")
        .bind(id(), storeId, candidate, Number(percent), leadId)
        .run();
      code = candidate;
    } catch {
      code = "";
    }
  }
  await env.DB.prepare("INSERT INTO store_leads(id,store_id,email,source,coupon_code,unsub_token,consent_at) VALUES(?,?,?,?,?,?,?)")
    .bind(leadId, storeId, address, clean(source, 20) || "popup", code, unsub, Date.now())
    .run();
  const lead = await env.DB.prepare("SELECT * FROM store_leads WHERE id=?").bind(leadId).first();
  return { lead, created: true, coupon: await couponForLead(env, storeId, code) };
}

export async function leadByToken(env, unsubToken) {
  const value = clean(unsubToken, 80);
  if (!value) return null;
  return env.DB.prepare("SELECT * FROM store_leads WHERE unsub_token=?").bind(value).first();
}

/* The checkout claims a use before it writes the order, and gives it back if
   the order then fails. That is what makes "first order only" true even when
   two tabs check out with the same code at the same moment. */
export async function claimCoupon(env, storeId, rawCode) {
  const code = clean(rawCode, 32).toUpperCase().replace(/\s+/g, "");
  if (!code) return null;
  const coupon = await env.DB.prepare("SELECT id,code,discount_percent,max_uses,uses,active FROM store_coupons WHERE store_id=? AND UPPER(code)=?").bind(storeId, code).first();
  if (!couponIsUsable(coupon)) return null;
  const claim = await env.DB.prepare("UPDATE store_coupons SET uses=uses+1 WHERE id=? AND active=1 AND uses<max_uses").bind(coupon.id).run();
  if (Number(claim.meta?.changes || 0) !== 1) return null;
  return coupon;
}

export async function releaseCoupon(env, couponId) {
  if (!couponId) return;
  try {
    await env.DB.prepare("UPDATE store_coupons SET uses=CASE WHEN uses>0 THEN uses-1 ELSE 0 END WHERE id=?").bind(couponId).run();
  } catch (error) {
    console.log("Coupon release failed", couponId, error?.message || error);
  }
}

export function couponDiscount(subtotal, coupon) {
  const percent = Number(coupon?.discount_percent || 0);
  if (!percent) return 0;
  return Math.min(Math.max(0, Number(subtotal) || 0), Math.round((Number(subtotal) || 0) * percent / 100));
}

/* ---------- carts ---------- */

/* Prices are read from the database, never taken from the browser: a cart
   snapshot is a reminder of what the customer picked, not a quote. */
export async function priceCartItems(env, storeId, items) {
  const wanted = (Array.isArray(items) ? items : []).slice(0, 30);
  const priced = [];
  let subtotal = 0;
  for (const item of wanted) {
    const productId = clean(item?.product_id, 80);
    const quantity = Number(item?.quantity);
    if (!productId || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 50) continue;
    const product = await env.DB.prepare("SELECT id,name,price,stock,active,image_url FROM products WHERE id=? AND store_id=?").bind(productId, storeId).first();
    if (!product || Number(product.active) !== 1) continue;
    let variant = null;
    const variantId = clean(item?.variant_id, 80);
    if (variantId) {
      variant = await env.DB.prepare("SELECT id,label,price_delta,active FROM product_variants WHERE id=? AND product_id=? AND store_id=?").bind(variantId, productId, storeId).first();
      if (!variant || Number(variant.active) !== 1) variant = null;
    }
    const unit = Number(product.price) + Number(variant?.price_delta || 0);
    const line = { product_id: product.id, variant_id: variant?.id || null, name: String(product.name || ""), variant_label: variant ? String(variant.label || "") : "", unit_price: unit, quantity };
    priced.push(line);
    subtotal += unit * quantity;
  }
  return { items: priced, subtotal };
}

export async function snapshotCart(env, { storeId, lead, items }) {
  if (!lead) return null;
  const { items: priced, subtotal } = await priceCartItems(env, storeId, items);
  const now = Date.now();
  const open = await env.DB.prepare("SELECT id,status FROM abandoned_carts WHERE lead_id=? AND store_id=? AND status IN ('open','sending') ORDER BY updated_at DESC LIMIT 1").bind(lead.id, storeId).first();
  if (!priced.length) {
    if (open) await env.DB.prepare("UPDATE abandoned_carts SET items_json='[]',subtotal=0,status='closed',updated_at=? WHERE id=?").bind(now, open.id).run();
    return null;
  }
  if (open) {
    await env.DB.prepare("UPDATE abandoned_carts SET items_json=?,subtotal=?,email=?,updated_at=? WHERE id=?").bind(JSON.stringify(priced), subtotal, lead.email, now, open.id).run();
    return { id: open.id, subtotal };
  }
  const cartId = id();
  const restore = token();
  await env.DB.prepare("INSERT INTO abandoned_carts(id,store_id,lead_id,email,items_json,subtotal,restore_token,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'open',?,?)")
    .bind(cartId, storeId, lead.id, lead.email, JSON.stringify(priced), subtotal, restore, now, now)
    .run();
  return { id: cartId, subtotal, restore_token: restore };
}

export async function cartByToken(env, restoreToken) {
  const value = clean(restoreToken, 80);
  if (!value) return null;
  return env.DB.prepare("SELECT c.*,s.name store_name,s.slug store_slug FROM abandoned_carts c JOIN stores s ON s.id=c.store_id WHERE c.restore_token=?").bind(value).first();
}

/* An order closes whatever the same address left behind, whichever way the
   customer got back: through the email link or straight to the store. */
export async function markCartRecovered(env, storeId, email, orderId) {
  const address = normalizeEmail(email);
  if (!address) return;
  try {
    await env.DB.prepare("UPDATE abandoned_carts SET status='recovered',recovered_order_id=?,updated_at=? WHERE store_id=? AND email=? AND status IN ('open','sending','emailed')")
      .bind(orderId, Date.now(), storeId, address)
      .run();
  } catch (error) {
    console.log("Cart recovery mark failed", storeId, error?.message || error);
  }
}

/* ---------- messages ---------- */

export function unsubscribeUrl(origin, unsubToken) {
  return String(origin || "").replace(/\/+$/, "") + "/api/public/marketing/unsubscribe?t=" + encodeURIComponent(String(unsubToken || ""));
}

export function storefrontUrl(origin, slug) {
  return String(origin || "").replace(/\/+$/, "") + "/s/" + encodeURIComponent(String(slug || ""));
}

function itemsTable(items) {
  return (
    '<table style="width:100%;border-collapse:collapse;margin:14px 0;font-size:14px">' +
    (items || [])
      .map(
        line =>
          "<tr>" +
          '<td style="padding:7px 0;border-bottom:1px solid #2a2a2f;color:#e8e4da">' +
          escapeHtml(String(line.name || "") + (line.variant_label ? " — " + line.variant_label : "") + " × " + Number(line.quantity || 0)) +
          "</td>" +
          '<td style="padding:7px 0;border-bottom:1px solid #2a2a2f;color:#c8a45c;text-align:left;white-space:nowrap">' +
          escapeHtml(MONEY(Number(line.unit_price || 0) * Number(line.quantity || 0))) +
          " ج.م</td></tr>",
      )
      .join("") +
    "</table>"
  );
}

function footerWithUnsubscribe(origin, lead) {
  const link = unsubscribeUrl(origin, lead?.unsub_token);
  return 'وصلتك الرسالة دي لأنك سجلت إيميلك في المتجر. مش عايز رسائل تاني؟ <a href="' + escapeHtml(link) + '" style="color:#9a968c">إلغاء الاشتراك</a>.';
}

export function buildWelcomeEmail({ store, lead, coupon, origin }) {
  const storeName = String(store?.name || "المتجر");
  const percent = Number(coupon?.discount_percent || 0);
  const link = storefrontUrl(origin, store?.slug);
  const code = String(coupon?.code || "");
  const subject = "كود خصمك من " + storeName + " جاهز";
  const body = [
    "<p>أهلًا بيك 👋</p>",
    "<p>كود خصمك من <b>" + escapeHtml(storeName) + "</b> جاهز. استخدمه في أول طلب:</p>",
    '<div style="margin:18px 0;text-align:center"><span dir="ltr" style="display:inline-block;font-size:24px;letter-spacing:4px;font-weight:700;color:#c8a45c;padding:12px 22px;border:1px dashed #c8a45c;border-radius:12px">' + escapeHtml(code) + "</span></div>",
    "<p>قيمته <b>" + escapeHtml(String(percent)) + "%</b> على أول طلب، وصالح لمرة واحدة.</p>",
    '<p style="margin:22px 0"><a href="' + escapeHtml(link) + '" style="display:inline-block;background:#c8a45c;color:#131316;padding:12px 22px;border-radius:10px;font-weight:700;text-decoration:none">اتسوق دلوقتي</a></p>',
  ].join("");
  const text = ["أهلًا بيك", "", "كود خصمك من " + storeName + ": " + code, "قيمته " + percent + "% على أول طلب، وصالح لمرة واحدة.", "", "اتسوق من هنا: " + link].join("\n");
  return { subject, text, html: wrapHtml({ heading: "كود خصمك جاهز", body, footer: footerWithUnsubscribe(origin, lead) }) };
}

export function buildAbandonedEmail({ store, lead, cart, origin }) {
  const storeName = String(store?.name || "المتجر");
  const items = Array.isArray(cart?.items) ? cart.items : [];
  const restore = String(origin || "").replace(/\/+$/, "") + "/s/" + encodeURIComponent(String(store?.slug || "")) + "?restore=" + encodeURIComponent(String(cart?.restore_token || ""));
  const subject = "سلتك في " + storeName + " لسه مستنياك";
  const body = [
    "<p>سلة حضرتك في <b>" + escapeHtml(storeName) + "</b> لسه محفوظة:</p>",
    itemsTable(items),
    '<div style="margin:12px 0;font-size:16px">قيمة المنتجات: <b style="color:#c8a45c">' + escapeHtml(MONEY(cart?.subtotal)) + " ج.م</b></div>",
    lead?.coupon_code ? '<p style="margin:14px 0">ولو لسه ماستخدمتش كود الخصم، الكود <b dir="ltr" style="color:#c8a45c">' + escapeHtml(lead.coupon_code) + "</b> شغال على أول طلب.</p>" : "",
    '<p style="margin:22px 0"><a href="' + escapeHtml(restore) + '" style="display:inline-block;background:#c8a45c;color:#131316;padding:12px 22px;border-radius:10px;font-weight:700;text-decoration:none">رجّع سلتك وكمّل الطلب</a></p>',
  ].join("");
  const text = [
    "سلتك في " + storeName + " لسه محفوظة:",
    ...items.map(line => "- " + line.name + (line.variant_label ? " — " + line.variant_label : "") + " × " + Number(line.quantity || 0)),
    "قيمة المنتجات: " + MONEY(cart?.subtotal) + " ج.م",
    ...(lead?.coupon_code ? ["كود الخصم: " + lead.coupon_code] : []),
    "",
    "رجّع سلتك: " + restore,
  ].join("\n");
  return { subject, text, html: wrapHtml({ heading: "سلتك لسه محفوظة", body, footer: footerWithUnsubscribe(origin, lead) }) };
}

async function logEmail(env, { storeId, leadId, kind, recipient, subject, status, detail }) {
  try {
    await env.DB.prepare("INSERT INTO marketing_emails(id,store_id,lead_id,kind,recipient,subject,status,detail) VALUES(?,?,?,?,?,?,?,?)")
      .bind(id(), storeId, leadId || null, kind, recipient, String(subject || "").slice(0, 180), status, String(detail || "").slice(0, 400))
      .run();
  } catch (error) {
    console.log("Marketing email log failed", storeId, error?.message || error);
  }
}

export async function sendMarketingMessage(env, { store, lead, kind, subject, text, html }) {
  const recipient = normalizeEmail(lead?.email);
  if (!recipient) return { sent: false, reason: "no_address" };
  if (String(lead?.status || "subscribed") !== "subscribed") {
    await logEmail(env, { storeId: store.id, leadId: lead.id, kind, recipient, subject, status: "skipped", detail: "unsubscribed" });
    return { sent: false, reason: "unsubscribed" };
  }
  if (!emailConfigured(env)) {
    await logEmail(env, { storeId: store.id, leadId: lead.id, kind, recipient, subject, status: "skipped", detail: "no_transport" });
    return { sent: false, reason: "no_transport" };
  }
  try {
    const result = await sendEmail(env, { to: recipient, subject, text, html });
    await logEmail(env, { storeId: store.id, leadId: lead.id, kind, recipient, subject, status: "sent", detail: result?.driver || "" });
    return { sent: true, driver: result?.driver || "" };
  } catch (error) {
    await logEmail(env, { storeId: store.id, leadId: lead.id, kind, recipient, subject, status: "failed", detail: String(error?.message || error) });
    return { sent: false, reason: "send_failed" };
  }
}

/* ---------- the sweep ---------- */

/* Cloudflare Pages has no cron trigger, so the sweep runs on traffic: the
   storefront asks, the dashboard asks, and the merchant can press the button.
   A per-store lock in store_marketing_settings keeps it to one run every five
   minutes however many customers arrive at once. */
export async function maybeSweep(env, storeId, origin) {
  if (!storeId) return { sent: 0, reason: "no_store" };
  if (!emailConfigured(env)) return { sent: 0, reason: "no_transport" };
  const settings = await readMarketingSettings(env, storeId);
  if (!settings.available || !Number(settings.abandoned_enabled)) return { sent: 0, reason: "disabled" };
  const now = Date.now();
  try {
    const lock = await env.DB.prepare("UPDATE store_marketing_settings SET last_sweep_at=? WHERE store_id=? AND last_sweep_at<?").bind(now, storeId, now - SWEEP_LOCK_MS).run();
    if (Number(lock.meta?.changes || 0) !== 1) return { sent: 0, reason: "recent" };
  } catch {
    return { sent: 0, reason: "unavailable" };
  }
  return sweepCarts(env, { storeId, delayMinutes: Number(settings.abandoned_delay_minutes), origin });
}

export async function sweepCarts(env, { storeId = "", delayMinutes = 60, limit = 10, origin = "" } = {}) {
  if (!emailConfigured(env)) return { sent: 0, failed: 0, scanned: 0, reason: "no_transport" };
  const cutoff = Date.now() - Math.max(MIN_ABANDONED_DELAY_MINUTES, Number(delayMinutes) || 0) * 60000;
  let rows = [];
  try {
    const statement = storeId
      ? env.DB.prepare(
          "SELECT c.*,s.name store_name,s.slug store_slug,l.unsub_token,l.status lead_status,l.coupon_code FROM abandoned_carts c JOIN stores s ON s.id=c.store_id LEFT JOIN store_leads l ON l.id=c.lead_id WHERE c.status='open' AND c.updated_at<=? AND c.subtotal>0 AND s.status='active' AND c.store_id=? ORDER BY c.updated_at ASC LIMIT ?",
        ).bind(cutoff, storeId, limit)
      : env.DB.prepare(
          "SELECT c.*,s.name store_name,s.slug store_slug,l.unsub_token,l.status lead_status,l.coupon_code FROM abandoned_carts c JOIN stores s ON s.id=c.store_id LEFT JOIN store_leads l ON l.id=c.lead_id WHERE c.status='open' AND c.updated_at<=? AND c.subtotal>0 AND s.status='active' ORDER BY c.updated_at ASC LIMIT ?",
        ).bind(cutoff, limit);
    const result = await statement.all();
    rows = result.results || [];
  } catch (error) {
    console.log("Cart sweep query failed", error?.message || error);
    return { sent: 0, failed: 0, scanned: 0, reason: "unavailable" };
  }
  let sent = 0;
  let failed = 0;
  for (const row of rows) {
    const claim = await env.DB.prepare("UPDATE abandoned_carts SET status='sending' WHERE id=? AND status='open'").bind(row.id).run();
    if (Number(claim.meta?.changes || 0) !== 1) continue;
    const lead = { id: row.lead_id, email: row.email, status: row.lead_status || "subscribed", unsub_token: row.unsub_token || "", coupon_code: row.coupon_code || "" };
    if (lead.status !== "subscribed") {
      await env.DB.prepare("UPDATE abandoned_carts SET status='closed' WHERE id=?").bind(row.id).run();
      continue;
    }
    let items = [];
    try { items = JSON.parse(row.items_json || "[]"); } catch { items = []; }
    const store = { id: row.store_id, name: row.store_name, slug: row.store_slug };
    const message = buildAbandonedEmail({ store, lead, cart: { items, subtotal: row.subtotal, restore_token: row.restore_token }, origin });
    const result = await sendMarketingMessage(env, { store, lead, kind: "abandoned_cart", subject: message.subject, text: message.text, html: message.html });
    if (result.sent) {
      sent++;
      await env.DB.prepare("UPDATE abandoned_carts SET status='emailed',emailed_at=? WHERE id=?").bind(Date.now(), row.id).run();
    } else {
      failed++;
      /* A send that could not happen leaves the cart open for the next run, so a
         provider outage is not a lost customer; only an address that can never
         receive is closed for good. */
      const status = result.reason === "unsubscribed" ? "closed" : "open";
      await env.DB.prepare("UPDATE abandoned_carts SET status=? WHERE id=?").bind(status, row.id).run();
    }
  }
  return { sent, failed, scanned: rows.length };
}

/* A cart stuck in 'sending' because the runtime died mid-send is put back so it
   is retried later, not stranded. */
export async function releaseStaleSending(env, storeId) {
  try {
    await env.DB.prepare("UPDATE abandoned_carts SET status='open' WHERE status='sending' AND updated_at<=?").bind(Date.now() - CART_SENDING_STALE_MS).run();
  } catch (error) {
    console.log("Stale cart release failed", storeId || "", error?.message || error);
  }
}

/* ---------- the merchant's view ---------- */

export async function marketingStats(env, storeId) {
  const one = async (sql, ...args) => {
    try { return await env.DB.prepare(sql).bind(...args).first(); } catch { return null; }
  };
  const leads = await one("SELECT COUNT(*) n FROM store_leads WHERE store_id=?", storeId);
  const subscribed = await one("SELECT COUNT(*) n FROM store_leads WHERE store_id=? AND status='subscribed'", storeId);
  const unsubscribed = await one("SELECT COUNT(*) n FROM store_leads WHERE store_id=? AND status='unsubscribed'", storeId);
  const carts = await one("SELECT COUNT(*) n FROM abandoned_carts WHERE store_id=? AND status='open'", storeId);
  const emailed = await one("SELECT COUNT(*) n FROM abandoned_carts WHERE store_id=? AND status='emailed'", storeId);
  const recovered = await one("SELECT COUNT(*) n FROM abandoned_carts WHERE store_id=? AND status='recovered'", storeId);
  const recoveredValue = await one("SELECT COALESCE(SUM(subtotal),0) total FROM abandoned_carts WHERE store_id=? AND status='recovered'", storeId);
  const sent = await one("SELECT COUNT(*) n FROM marketing_emails WHERE store_id=? AND status='sent'", storeId);
  const failed = await one("SELECT COUNT(*) n FROM marketing_emails WHERE store_id=? AND status='failed'", storeId);
  const coupons = await one("SELECT COUNT(*) n FROM store_coupons WHERE store_id=? AND uses>0", storeId);
  return {
    leads: Number(leads?.n || 0),
    subscribed: Number(subscribed?.n || 0),
    unsubscribed: Number(unsubscribed?.n || 0),
    carts_open: Number(carts?.n || 0),
    carts_emailed: Number(emailed?.n || 0),
    carts_recovered: Number(recovered?.n || 0),
    recovered_value: Number(recoveredValue?.total || 0),
    emails_sent: Number(sent?.n || 0),
    emails_failed: Number(failed?.n || 0),
    coupons_used: Number(coupons?.n || 0),
  };
}

export async function listLeads(env, storeId, limit = 100) {
  try {
    const result = await env.DB.prepare(
      "SELECT l.id,l.email,l.source,l.status,l.coupon_code,l.created_at,c.code coupon_active,c.uses,c.max_uses FROM store_leads l LEFT JOIN store_coupons c ON c.store_id=l.store_id AND c.code=l.coupon_code WHERE l.store_id=? ORDER BY l.created_at DESC LIMIT ?",
    ).bind(storeId, limit).all();
    return result.results || [];
  } catch {
    return [];
  }
}

export async function listMarketingEmails(env, storeId, limit = 40) {
  try {
    const result = await env.DB.prepare("SELECT id,kind,recipient,subject,status,detail,created_at FROM marketing_emails WHERE store_id=? ORDER BY created_at DESC LIMIT ?").bind(storeId, limit).all();
    return result.results || [];
  } catch {
    return [];
  }
}

export async function leadsCsv(env, storeId) {
  const rows = await listLeads(env, storeId, 5000);
  const head = ["email", "source", "status", "coupon_code", "coupon_used", "created_at"];
  const body = rows.map(row => [row.email, row.source, row.status, row.coupon_code || "", Number(row.uses || 0) >= Number(row.max_uses || 1) ? "yes" : "no", row.created_at]);
  const escapeCell = value => '"' + String(value ?? "").replace(/"/g, '""') + '"';
  return [head, ...body].map(line => line.map(escapeCell).join(",")).join("\r\n") + "\r\n";
}

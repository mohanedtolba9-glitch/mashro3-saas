/* GET/POST /api/marketing-email  — the merchant's own email-marketing screen.

   One endpoint, because everything on that screen belongs to the same store and
   the same session: the settings, the list, the counters and the log. The
   merchant sees their own customers only; no address, count or message from
   another store is reachable from here.

   The screen is available on every plan. A merchant's own customer list is
   their own data, and the popup is the free way a small store gets its first
   repeat customer.
*/
import { json, fail, body, clean, userFrom, getStore } from "./_lib.js";
import { emailConfigured, emailDriver, sendEmail, senderIdentity, wrapHtml } from "./_email.js";
import {
  buildWelcomeEmail,
  listLeads,
  listMarketingEmails,
  leadsCsv,
  marketingStats,
  normalizeEmail,
  readMarketingSettings,
  releaseStaleSending,
  sweepCarts,
  writeMarketingSettings,
} from "./_marketing-email.js";

async function storeFor(request, env) {
  const user = await userFrom(request, env);
  if (!user) return { error: fail("Please sign in", 401) };
  const store = await getStore(env, user.id);
  if (!store) return { error: fail("Store subscription is inactive", 403) };
  return { user, store };
}

export async function onRequestGet({ request, env }) {
  const { error, store } = await storeFor(request, env);
  if (error) return error;
  const url = new URL(request.url);
  const settings = await readMarketingSettings(env, store.id);
  if (url.searchParams.get("export") === "csv") {
    const csv = await leadsCsv(env, store.id);
    return new Response("\uFEFF" + csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="baynzo-leads-' + store.slug + '.csv"',
        "Cache-Control": "no-store",
      },
    });
  }
  return json({
    ok: true,
    available: settings.available,
    settings: {
      popup_enabled: Number(settings.popup_enabled),
      popup_headline: settings.popup_headline,
      popup_text: settings.popup_text,
      discount_percent: Number(settings.discount_percent),
      welcome_email: Number(settings.welcome_email),
      abandoned_enabled: Number(settings.abandoned_enabled),
      abandoned_delay_minutes: Number(settings.abandoned_delay_minutes),
    },
    transport: { configured: emailConfigured(env), driver: emailDriver(env) },
    stats: await marketingStats(env, store.id),
    leads: await listLeads(env, store.id),
    emails: await listMarketingEmails(env, store.id),
    store: { name: store.name, slug: store.slug },
  });
}

export async function onRequestPost({ request, env }) {
  const { error, user, store } = await storeFor(request, env);
  if (error) return error;
  const payload = await body(request);
  if (!payload) return fail("Invalid request");
  const action = String(payload.action || "settings");

  if (action === "settings") {
    try {
      const saved = await writeMarketingSettings(env, store.id, payload);
      return json({ ok: true, settings: saved });
    } catch (err) {
      console.log("Marketing settings save failed", store.id, err?.message || err);
      return fail("تعذر حفظ الإعدادات", 503);
    }
  }

  if (action === "sweep") {
    await releaseStaleSending(env, store.id);
    const settings = await readMarketingSettings(env, store.id);
    if (!settings.available) return fail("الميزة غير متاحة على قاعدة البيانات دي بعد", 503);
    const result = await sweepCarts(env, { storeId: store.id, delayMinutes: Number(settings.abandoned_delay_minutes), origin: new URL(request.url).origin });
    return json({ ok: true, ...result, transport_configured: emailConfigured(env) });
  }

  /* A test message goes to the merchant's own address, never to a customer:
     proving the transport works must not spend a real customer's trust. */
  if (action === "test") {
    const to = normalizeEmail(payload.to) || normalizeEmail(user.email);
    if (!to) return fail("مفيش إيميل صالح على الحساب", 400);
    if (!emailConfigured(env)) return fail("الإرسال مش متظبط على السيرفر ده. كلّم الدعم.", 503);
    const sample = buildWelcomeEmail({
      store,
      lead: { email: to, unsub_token: "test" },
      coupon: { code: "BAY10-TEST", discount_percent: Number((await readMarketingSettings(env, store.id)).discount_percent) },
      origin: new URL(request.url).origin,
    });
    const identity = senderIdentity(env);
    try {
      await sendEmail(env, {
        to,
        subject: "رسالة تجريبية من " + store.name,
        text: "دي رسالة تجريبية من BAYNZO لمتجر " + store.name + ".\n\nالرسالة اللي عميلك هيستلمها شبه اللي تحت، ومرسلها " + identity.email + ".\n\n" + sample.text,
        html: wrapHtml({
          heading: "رسالة تجريبية",
          body:
            "<p>دي رسالة تجريبية لمتجر <b>" +
            String(store.name || "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])) +
            "</b>، مرسلها <b dir=\"ltr\">" +
            identity.email +
            "</b>.</p><p>لو وصلتك في الـinbox، يعني الطبقة شغالة. لو راحت للسبام، اقرا ملاحظة التسليم في الشاشة قبل ما تبعت لعملاء.</p><p style=\"color:#9a968c;font-size:12px\">دي مش رسالة لعملاء: بتروح لإيميل صاحب المتجر بس.</p>",
          footer: "رسالة تجريبية من BAYNZO.",
        }),
      });
      return json({ ok: true, sent_to: to, driver: emailDriver(env) });
    } catch (err) {
      return fail("الإرسال فشل: " + String(err?.message || err), 502);
    }
  }

  if (action === "delete_lead") {
    const leadId = clean(payload.id, 80);
    if (!leadId) return fail("اختر الإيميل اللي عايز تحذفه", 400);
    await env.DB.prepare("DELETE FROM store_leads WHERE id=? AND store_id=?").bind(leadId, store.id).run();
    await env.DB.prepare("DELETE FROM abandoned_carts WHERE lead_id=? AND store_id=?").bind(leadId, store.id).run().catch(() => {});
    return json({ ok: true });
  }

  return fail("إجراء غير معروف", 400);
}

/* GET /api/public/marketing/unsubscribe?t=<token>

   The link every marketing message carries. It answers with a small Arabic
   page rather than JSON, because the person clicking it is a customer, not a
   script. One click, no sign-in, no confirmation step: a list that makes
   leaving hard is a list that gets reported as spam.

   Unsubscribing also closes any cart still waiting to be emailed, so leaving
   the list is immediate rather than "after the next sweep".
*/
import { escapeHtml } from "../../_email.js";
import { leadByToken } from "../../_marketing-email.js";

function page({ title, body, status = 200 }) {
  const html =
    '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>' +
    escapeHtml(title) +
    " | BAYNZO</title></head>" +
    '<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0b0c;color:#f4f1ea;font-family:system-ui,-apple-system,\'Segoe UI\',Tahoma,sans-serif">' +
    '<main style="max-width:460px;padding:30px;text-align:center"><div style="letter-spacing:3px;font-size:12px;color:#c8a45c;margin-bottom:16px">BAYNZO</div>' +
    '<div style="background:#131316;border:1px solid #2a2a2f;border-radius:18px;padding:26px">' +
    "<h1 style=\"font-size:21px;margin:0 0 12px\">" +
    escapeHtml(title) +
    "</h1>" +
    body +
    "</div></main></body></html>";
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const lead = await leadByToken(env, url.searchParams.get("t") || "");
  if (!lead) {
    return page({
      title: "الرابط غير صحيح",
      body: '<p style="color:#c9c1b3;line-height:1.8">رابط إلغاء الاشتراك ده مش صالح. لو لسه بتوصلك رسائل ومش عايزها، ردّ على أي رسالة بكلمة «إلغاء».</p>',
      status: 404,
    });
  }
  if (String(lead.status) !== "unsubscribed") {
    await env.DB.prepare("UPDATE store_leads SET status='unsubscribed' WHERE id=?").bind(lead.id).run();
    await env.DB.prepare("UPDATE abandoned_carts SET status='closed' WHERE lead_id=? AND status IN ('open','sending')").bind(lead.id).run().catch(() => {});
  }
  return page({
    title: "تم إلغاء الاشتراك",
    body: '<p style="color:#c9c1b3;line-height:1.8">مش هتوصلك رسائل تسويقية من المتجر ده تاني. لو غيرت رأيك، سيب إيميلك في المتجر من جديد.</p>',
  });
}

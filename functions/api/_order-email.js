/* The merchant's new-order email.

   A store owner should not have to keep the dashboard open to learn that an
   order arrived. This sends one Arabic message per order to the address on the
   owner's account: the store, the order number, the customer and their phone,
   what was ordered, the total and a link straight to the order.

   The order is already committed to D1 before this runs, so nothing here may
   fail the checkout. A missing owner address, a transport that is not
   configured in this environment, a provider rejection or a timeout is logged
   and dropped; the caller never sees an exception.

   Delivery goes through the one BAYNZO identity in _email.js, so the transport
   stays configuration (smtp, apps_script, brevo, sendgrid) and this file adds
   no provider of its own.
*/
import { emailConfigured, escapeHtml, sendEmail, wrapHtml } from "./_email.js";

const money = value => Number(value || 0).toLocaleString("en-US");

export function orderLink(origin, orderId) {
  const base = String(origin || "").replace(/\/+$/, "");
  return base + "/dashboard?order=" + encodeURIComponent(String(orderId || ""));
}

function orderNumber(order) {
  return order?.number ? "#" + order.number : "#" + String(order?.id || "").slice(0, 8);
}

function lineLabel(line) {
  const variant = String(line?.variant_label || "").trim();
  return variant ? String(line?.name || "") + " — " + variant : String(line?.name || "");
}

/* Both bodies are built here so the message a merchant reads and the message a
   text-only mail client shows say the same thing. */
export function buildNewOrderEmail({ store, order }) {
  const storeName = String(store?.name || "متجرك");
  const number = orderNumber(order);
  const link = String(order?.link || "");
  const items = Array.isArray(order?.items) ? order.items : [];
  const payment = order?.payment_method === "whatsapp" ? "تحويل عبر واتساب" : "الدفع عند الاستلام";
  const address = [order?.governorate, order?.district, order?.address].filter(Boolean).join(" · ");
  const phone = [order?.phone, order?.phone_alt].filter(Boolean).join(" / ");

  const rows = [
    ["العميل", order?.customer],
    ["الهاتف", phone],
    ["العنوان", address],
    ["طريقة الدفع", payment],
  ].filter(([, value]) => String(value || "").trim());

  const itemsHtml = items.length
    ? '<table style="width:100%;border-collapse:collapse;margin:14px 0;font-size:14px">' +
      items.map(line =>
        '<tr>' +
        '<td style="padding:7px 0;border-bottom:1px solid #2a2a2f;color:#e8e4da">' + escapeHtml(lineLabel(line)) + " × " + Number(line?.quantity || 0) + "</td>" +
        '<td style="padding:7px 0;border-bottom:1px solid #2a2a2f;color:#c8a45c;text-align:left;white-space:nowrap">' + escapeHtml(money(Number(line?.unit_price || 0) * Number(line?.quantity || 0))) + " ج.م</td>" +
        "</tr>").join("") +
      "</table>"
    : "";

  const body = [
    "<p>وصل طلب جديد في متجر <b>" + escapeHtml(storeName) + "</b>.</p>",
    '<p style="font-size:17px;margin:10px 0">رقم الطلب: <b style="color:#c8a45c">' + escapeHtml(number) + "</b></p>",
    rows.map(([label, value]) =>
      '<div style="margin:6px 0"><span style="color:#9a968c">' + escapeHtml(label) + ":</span> <b>" + escapeHtml(value) + "</b></div>").join(""),
    itemsHtml,
    '<div style="margin:14px 0;padding-top:12px;border-top:1px solid #2a2a2f;font-size:17px">الإجمالي: <b style="color:#c8a45c">' + escapeHtml(money(order?.total)) + " ج.م</b></div>",
    link ? '<p style="margin:20px 0"><a href="' + escapeHtml(link) + '" style="display:inline-block;background:#c8a45c;color:#131316;padding:12px 22px;border-radius:10px;font-weight:700;text-decoration:none">افتح الطلب في لوحة التحكم</a></p>' : "",
    '<p style="color:#9a968c;font-size:12px">الطلب محفوظ في لوحة التحكم حتى لو مقدرتش تفتحه من هنا.</p>',
  ].join("");

  const text = [
    "طلب جديد في " + storeName,
    "رقم الطلب: " + number,
    ...rows.map(([label, value]) => label + ": " + value),
    ...(items.length ? ["المنتجات:", ...items.map(line => "- " + lineLabel(line) + " × " + Number(line?.quantity || 0) + " = " + money(Number(line?.unit_price || 0) * Number(line?.quantity || 0)) + " ج.م")] : []),
    "الإجمالي: " + money(order?.total) + " ج.م",
    ...(link ? ["رابط الطلب: " + link] : []),
  ].join("\n");

  return {
    subject: "طلب جديد " + number + " في " + storeName,
    text,
    html: wrapHtml({ heading: "طلب جديد " + number, body, footer: "رسالة تلقائية من BAYNZO — طلب جديد في متجرك." }),
  };
}

/* Resolve the owner's address, skip cleanly when this environment cannot send,
   and send. Never throws: the caller treats an email as an extra, not a step. */
export async function sendNewOrderEmail(env, { store, order }) {
  const ownerId = String(store?.owner_id || "");
  if (!ownerId) {
    console.log("New-order email skipped: the store has no owner id", store?.id);
    return { sent: false, reason: "no_owner" };
  }
  const owner = await env.DB.prepare("SELECT email FROM users WHERE id=?").bind(ownerId).first();
  const to = String(owner?.email || "").trim().toLowerCase();
  if (!to) {
    console.log("New-order email skipped: the owner has no address on file", ownerId);
    return { sent: false, reason: "no_owner_email" };
  }
  if (!emailConfigured(env)) {
    console.log("New-order email skipped: no email driver is configured in this environment");
    return { sent: false, reason: "email_not_configured" };
  }
  const message = buildNewOrderEmail({ store, order });
  const result = await sendEmail(env, { to, subject: message.subject, text: message.text, html: message.html });
  return { sent: true, driver: result?.driver || "" };
}

/* The send must never sit in front of the customer's confirmation: when the
   runtime gives us waitUntil the work continues after the response, and in a
   test or a runtime without it the caller awaits a promise that cannot reject. */
export function queueNewOrderEmail(env, { store, order }) {
  return sendNewOrderEmail(env, { store, order }).catch(error => {
    console.log("New-order email failed: " + String(error?.message || error));
    return { sent: false, reason: "send_failed" };
  });
}

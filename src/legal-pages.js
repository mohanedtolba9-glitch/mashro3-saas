/* Renders the BAYNZO public policy pages (terms, privacy, contact) and the
 * shared footer that links to them.
 *
 * The pages are real routes handled in app.js, not hash fragments, so
 * /terms, /privacy and /contact each load and render their own document.
 * Text comes from legal-content.js so Arabic and English stay side by side.
 */
import { LEGAL_PAGES, LAST_UPDATED } from "./legal-content.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ar = lang => lang !== "en";

/* A phone number kept in platform settings may arrive as 01013424033 or
 * +201013424033; wa.me needs the international form with no plus or zeros. */
export function whatsappLink(raw) {
  let digits = String(raw || "").replace(/[^\d]/g, "");
  if (!digits) return "";
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = "20" + digits.slice(1);
  return digits.length >= 10 ? "https://wa.me/" + digits : "";
}
export function whatsappDisplay(raw) {
  const link = whatsappLink(raw);
  if (!link) return "";
  const digits = link.slice("https://wa.me/".length);
  const local = digits.startsWith("20") ? "0" + digits.slice(2) : digits;
  return local.replace(/(\d{4})(\d{3})(\d{4})/, "$1 $2 $3");
}

export const SUPPORT_EMAIL_FALLBACK = "baynzo.team@gmail.com";

export function siteFooter(lang, options = {}) {
  const isAr = ar(lang);
  const email = options.email || SUPPORT_EMAIL_FALLBACK;
  const wa = whatsappLink(options.whatsapp);
  const waText = whatsappDisplay(options.whatsapp);
  const storeLine = options.storeName
    ? `<span class="site-footer-store">${esc(options.storeName)}</span>`
    : `<span class="site-footer-brand"><img src="/baynzo-mark.svg" alt="" width="18" height="18">BAYNZO<span class="gold">.</span></span>`;
  return `<footer class="site-footer"><div class="wrap site-footer-inner">
 <div class="site-footer-about">${storeLine}<p>${isAr ? "متجرك الإلكتروني، بطريقتك." : "Your online store, your way."}</p></div>
 <nav class="site-footer-links" aria-label="${isAr ? "روابط الموقع" : "Site links"}">
  <a href="/terms">${isAr ? "شروط الاستخدام" : "Terms of use"}</a>
  <a href="/privacy">${isAr ? "سياسة الخصوصية" : "Privacy policy"}</a>
  <a href="/contact">${isAr ? "تواصل معنا" : "Contact us"}</a>
  ${options.hideTrack ? "" : `<a href="/track">${isAr ? "تتبع طلب" : "Track an order"}</a>`}
 </nav>
 <div class="site-footer-contact">
  <a href="mailto:${esc(email)}" dir="ltr">${esc(email)}</a>
  ${wa ? `<a href="${esc(wa)}" dir="ltr" rel="noopener">WhatsApp ${esc(waText)}</a>` : ""}
 </div>
 <div class="site-footer-legal">© ${new Date().getFullYear()} BAYNZO${options.storeName ? "" : " — " + (isAr ? "منصة متاجر إلكترونية" : "an online store platform")}</div>
</div></footer>`;
}

function sectionHtml(section, isAr) {
  const head = isAr ? section.h[0] : section.h[1];
  const paras = section.p.map(p => `<p>${esc(isAr ? p[0] : p[1])}</p>`).join("");
  return `<section class="legal-section"><h2>${esc(head)}</h2>${paras}</section>`;
}

function contactChannels(isAr, contact) {
  const email = contact?.support_email || SUPPORT_EMAIL_FALLBACK;
  const wa = whatsappLink(contact?.support_whatsapp);
  const waText = whatsappDisplay(contact?.support_whatsapp);
  const rows = [
    `<a class="contact-channel" href="mailto:${esc(email)}"><span class="contact-channel-icon" aria-hidden="true">✉</span><span><b>${isAr ? "البريد الإلكتروني" : "Email"}</b><small dir="ltr">${esc(email)}</small></span></a>`,
    wa ? `<a class="contact-channel" href="${esc(wa)}" rel="noopener"><span class="contact-channel-icon" aria-hidden="true">✆</span><span><b>WhatsApp</b><small dir="ltr">${esc(waText)}</small></span></a>` : "",
    `<a class="contact-channel" href="/dashboard"><span class="contact-channel-icon" aria-hidden="true">▤</span><span><b>${isAr ? "مركز المساعدة" : "Help centre"}</b><small>${isAr ? "من لوحة التحكم، لتذاكر الدعم ومتابعتها" : "In your dashboard, for support tickets"}</small></span></a>`,
    `<a class="contact-channel" href="/track"><span class="contact-channel-icon" aria-hidden="true">◎</span><span><b>${isAr ? "تتبع طلب" : "Order tracking"}</b><small>${isAr ? "لعملاء المتاجر: رقم الطلب ورقم الهاتف" : "For store customers: order number and phone"}</small></span></a>`
  ].filter(Boolean).join("");
  return `<div class="contact-channels">${rows}</div>`;
}

function contactForm(isAr) {
  return `<section class="legal-section contact-form-section">
 <h2>${isAr ? "ابعتلنا رسالة" : "Send us a message"}</h2>
 <p>${isAr ? "اكتب رسالتك وبنوصلها لفريق الدعم. لو كتبت بريدك نقدر نرد عليك عليه." : "Write your message and it reaches the support team. Add your email and we can reply to it."}</p>
 <form id="contactForm" class="contact-form">
  <div class="contact-form-grid">
   <div class="field"><label for="contactName">${isAr ? "اسمك" : "Your name"}</label><input id="contactName" name="name" maxlength="80" autocomplete="name"></div>
   <div class="field"><label for="contactEmail">${isAr ? "بريدك الإلكتروني" : "Your email"}</label><input id="contactEmail" name="email" type="email" maxlength="160" autocomplete="email"></div>
  </div>
  <div class="field"><label for="contactMessage">${isAr ? "رسالتك" : "Your message"}</label><textarea id="contactMessage" name="message" rows="5" maxlength="2000" required placeholder="${isAr ? "اكتب تفاصيل سؤالك أو المشكلة..." : "Tell us what you need help with..."}"></textarea></div>
  <button class="btn" type="submit">${isAr ? "إرسال الرسالة" : "Send message"}</button>
  <p id="contactFormStatus" class="contact-form-status" role="status"></p>
 </form>
</section>`;
}

export function legalPageHtml(kind, options = {}) {
  const lang = options.lang === "en" ? "en" : "ar";
  const isAr = ar(lang);
  const page = LEGAL_PAGES[kind];
  if (!page) return "";
  const contact = options.contact || {};
  const title = isAr ? page.titleAr : page.titleEn;
  const eyebrow = isAr ? page.eyebrowAr : page.eyebrowEn;
  const intro = isAr ? page.introAr : page.introEn;
  const body = kind === "contact"
    ? contactChannels(isAr, contact) + contactForm(isAr)
    : page.sections.map(s => sectionHtml(s, isAr)).join("");
  const updated = `<p class="legal-updated">${isAr ? "آخر تحديث" : "Last updated"}: ${isAr ? LAST_UPDATED.ar : LAST_UPDATED.en}</p>`;
  return `<div id="publicSite" data-site-theme="none">
<header class="top wrap landing-top"><a class="brand baynzo-brand" href="/"><img class="brand-icon" src="/baynzo-mark.svg" alt="BAYNZO"><span class="brand-word">BAYNZO</span></a><nav class="nav legal-nav"><a href="/">${isAr ? "الرئيسية" : "Home"}</a><a href="/terms">${isAr ? "الشروط" : "Terms"}</a><a href="/privacy">${isAr ? "الخصوصية" : "Privacy"}</a><a href="/contact">${isAr ? "تواصل" : "Contact"}</a><a class="btn" href="/register">${isAr ? "ابدأ مجانًا" : "Start for free"}</a></nav></header>
<main class="wrap legal-page">
 <div class="eyebrow">${esc(eyebrow)}</div>
 <h1>${esc(title)}</h1>
 <p class="legal-intro">${esc(intro)}</p>
 ${kind === "contact" ? "" : updated}
 ${body}
</main>
${siteFooter(lang, { email: contact.support_email, whatsapp: contact.support_whatsapp })}
</div>`;
}

/* The contact form opens a support conversation through the same guest-chat API
 * the site chat widget uses, so messages land in the support inbox that already
 * exists instead of a second channel nobody reads. */
export function mountContactForm(apiCall, lang) {
  const form = document.querySelector("#contactForm");
  if (!form) return;
  const isAr = ar(lang);
  const status = document.querySelector("#contactFormStatus");
  form.onsubmit = async event => {
    event.preventDefault();
    const button = form.querySelector("button[type=submit]");
    const values = Object.fromEntries(new FormData(form));
    const message = String(values.message || "").trim();
    if (!message) { status.className = "contact-form-status error"; status.textContent = isAr ? "اكتب رسالتك الأول." : "Write your message first."; return; }
    button.disabled = true;
    status.className = "contact-form-status";
    status.textContent = isAr ? "جاري الإرسال..." : "Sending...";
    try {
      await apiCall("/api/public/chat", {
        method: "POST",
        body: JSON.stringify({ action: "start", name: String(values.name || "").trim() || (isAr ? "زائر الموقع" : "Site visitor"), email: String(values.email || "").trim(), message })
      });
      form.reset();
      status.className = "contact-form-status success";
      status.textContent = isAr ? "وصلتنا رسالتك. هنرد عليك في أقرب وقت." : "Your message reached us. We will reply as soon as we can.";
    } catch (error) {
      status.className = "contact-form-status error";
      status.textContent = isAr ? "تعذر إرسال الرسالة الآن. جرّب تاني أو ابعتلنا على البريد." : "Could not send the message. Try again or email us instead.";
    } finally {
      button.disabled = false;
    }
  };
}

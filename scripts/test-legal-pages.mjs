/* Regression test for the public policy pages and the footer that links to them.
 *
 * /terms, /privacy and /contact used to fall through the router to the landing
 * page: the URLs answered 200 with the home page, so a store owner (and anyone
 * checking the platform before running ads) found no terms, no privacy policy and
 * no way to reach a human. The contract now:
 *   1. three real routes, each rendering its own page in Arabic and English;
 *   2. a footer with links to all three on every public screen, including storefronts;
 *   3. the operator is named as an individual and no entity or legal claim is invented;
 *   4. the contact page uses the email and WhatsApp number the platform is
 *      configured with, not literals baked into the page;
 *   5. the privacy page says plainly that there is no self-serve deletion.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { LEGAL_PAGES } from "../src/legal-content.js";
import { legalPageHtml, siteFooter, whatsappLink, whatsappDisplay } from "../src/legal-pages.js";

const app = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
const css = await readFile(new URL("../src/style.css", import.meta.url), "utf8");
const build = await readFile(new URL("../scripts/build.js", import.meta.url), "utf8");
const contact = await readFile(new URL("../functions/api/public/support-contact.js", import.meta.url), "utf8");

/* 1. Routes. Each path is handled before the landing fallback. */
for (const kind of ["terms", "privacy", "contact"]) {
  assert.ok(app.includes(`path==="/${kind}"`), `/${kind} must have its own route`);
}
assert.match(app, /else if\(path==="\/contact"\)policyPage\("contact"\);[\s\S]*?else landing\(\);/, "the policy routes must be reached before the landing fallback");
assert.match(app, /async function policyPage\(kind\)\{/, "the policy routes render through one handler");

/* 2. Footer. Mounted from shell() so a new public page cannot ship without it. */
assert.match(app, /function shell\(content\)\{[\s\S]*?mountSiteFooter\(\)/, "every public page mounts the footer from shell()");
assert.ok(app.includes('document.querySelector(".site-footer")'), "a page that renders its own footer is not given a second one");
const footer = siteFooter("ar", { email: "baynzo.team@gmail.com", whatsapp: "01013424033" });
for (const href of ["/terms", "/privacy", "/contact"]) {
  assert.ok(footer.includes(`href="${href}"`), `the footer must link to ${href}`);
}
assert.ok(footer.includes("wa.me/201013424033"), "the footer carries the platform WhatsApp when one is configured");
assert.ok(!siteFooter("ar", { email: "baynzo.team@gmail.com" }).includes("wa.me/"), "an unset WhatsApp number leaves the footer to email only");
const storeFooter = app.match(/<footer class="store-footer">[\s\S]*?<\/footer>/);
assert.ok(storeFooter, "the storefront footer still renders");
for (const href of ["/terms", "/privacy", "/contact"]) {
  assert.ok(storeFooter[0].includes(`href="${href}"`), `a merchant storefront must link to ${href}`);
}

/* 3. Pages render in both languages, with their own title and the footer. */
for (const kind of ["terms", "privacy", "contact"]) {
  for (const lang of ["ar", "en"]) {
    const html = legalPageHtml(kind, { lang, contact: { support_email: "baynzo.team@gmail.com", support_whatsapp: "01013424033" } });
    assert.ok(html.length > 1200, `${kind} (${lang}) must render real content`);
    assert.ok(html.includes("<h1>"), `${kind} (${lang}) needs a page title`);
    assert.ok(html.includes('class="site-footer"'), `${kind} (${lang}) ends with the shared footer`);
    assert.ok(!html.includes("[object Object]"), `${kind} (${lang}) must not leak template objects`);
  }
}
assert.ok(legalPageHtml("terms", { lang: "ar" }).includes("شروط الاستخدام"), "the Arabic terms page is in Arabic");
assert.ok(legalPageHtml("terms", { lang: "en" }).includes("Terms of use"), "the English terms page is in English");
assert.ok(legalPageHtml("terms", { lang: "en" }).includes("شروط") === false, "the English page does not mix in Arabic headings");

/* 4. An individual operator, and nothing left in brackets. The owner has no
 * company, no commercial register and no company postal address, and cannot
 * register one at his age in Egypt, so the pages name him as a person and invent
 * no entity. A bracketed placeholder is the one thing a customer must never see. */
const terms = legalPageHtml("terms", { lang: "ar" });
const privacy = legalPageHtml("privacy", { lang: "ar" });
const termsEn = legalPageHtml("terms", { lang: "en" });
const privacyEn = legalPageHtml("privacy", { lang: "en" });
for (const [label, html] of [["terms ar", terms], ["terms en", termsEn], ["privacy ar", privacy], ["privacy en", privacyEn]]) {
  assert.ok(!/\[[^\]]{2,}\]/.test(html), `${label} must not show a bracketed placeholder`);
}
for (const html of [terms, privacy]) assert.ok(html.includes("مهند"), "the operator is named as an individual");
for (const html of [termsEn, privacyEn]) assert.ok(html.includes("Mohaned"), "the English pages name the same operator");
/* The owner asked for his first name only on these pages. */
for (const html of [terms, privacy, termsEn, privacyEn]) {
  for (const fullName of ["مهند طلبه", "Mohaned Talba"]) assert.ok(!html.includes(fullName), `the operator's family name must not appear (${fullName})`);
}
for (const invented of ["ش.م.م", "S.A.E", "شركة مساهمة", "LLC", "Inc."]) {
  assert.ok(!terms.includes(invented) && !privacy.includes(invented), `no invented legal entity form (${invented})`);
}
assert.ok(!/القانون المصري|Egyptian law/.test(terms), "governing law is not asserted before the owner confirms it");

/* 5. The pages state what the product actually does. */
assert.ok(terms.includes("دفعة واحدة"), "the one-time plan payment is described");
assert.ok(terms.includes("تحويل يدوي"), "plan payment is described as a manual transfer");
assert.ok(terms.includes("مفيش بوابة دفع بالبطاقة"), "the absence of card payments is stated");
assert.ok(terms.includes("مفيش تجديد تلقائي"), "the one-time payment is stated to renew nothing");
assert.ok(terms.includes("عمولة"), "no commission on a merchant's sales is stated");
assert.ok(terms.includes("الاسترجاع") && terms.includes("7 أيام"), "the refund policy is written with its window");
assert.ok(terms.includes("مسؤولية حضرتك"), "the merchant's own responsibility is stated plainly");
assert.ok(privacy.includes("Cloudflare"), "the privacy page names where data is stored");
assert.ok(privacy.includes("معرّف جلسة عشوائي"), "analytics are described as a random session id");
assert.ok(privacy.includes("مفيش دلوقتي زر حذف ذاتي"), "the missing self-serve deletion is stated, not promised away");
assert.ok(privacy.includes("CSV"), "the real CSV export path is described");

/* 6. Contact details come from configuration, and the only route published on the
 * policy pages is the support email. The owner asked for his phone and WhatsApp
 * number to stay off these three pages, so a configured number must not render
 * one, neither in the contact cards nor in the footer. */
const withNumber = legalPageHtml("contact", { lang: "ar", contact: { support_email: "support@example.com", support_whatsapp: "+201000000001" } });
assert.ok(withNumber.includes("mailto:support@example.com"), "the contact page uses the configured support email");
assert.ok(!withNumber.includes("wa.me"), "a configured number must not put WhatsApp back on the contact page");
for (const kind of ["terms", "privacy", "contact"]) {
  for (const lang of ["ar", "en"]) {
    const html = legalPageHtml(kind, { lang, contact: { support_email: "baynzo.team@gmail.com", support_whatsapp: "01013424033" } });
    assert.ok(html.includes("baynzo.team@gmail.com"), `${kind} (${lang}) offers the support email`);
    for (const secret of ["wa.me", "WhatsApp 0101", "0101 342 4033", "01013424033", "201013424033", "+201013424033"]) {
      assert.ok(!html.includes(secret), `${kind} (${lang}) must not publish ${secret}`);
    }
  }
}
assert.match(contact, /support_whatsapp_number/, "the support-contact endpoint still reads the number from platform settings for the rest of the site");

/* 7. Number normalisation for wa.me. */
assert.equal(whatsappLink("01013424033"), "https://wa.me/201013424033");
assert.equal(whatsappLink("+201013424033"), "https://wa.me/201013424033");
assert.equal(whatsappLink("00201013424033"), "https://wa.me/201013424033");
assert.equal(whatsappLink(""), "");
assert.equal(whatsappDisplay("01013424033"), "0101 342 4033");

/* 8. Build and styling. */
assert.ok(build.includes('"legal-pages.js"') && build.includes('"legal-content.js"'), "the build ships both policy modules");
assert.match(css, /\.site-footer\{/, "the footer has its own styles");
assert.match(css, /\.legal-section\{/, "policy sections are styled");
assert.match(css, /@media\(max-width:800px\)\{[^}]*\.site-footer-inner\{grid-template-columns:1fr\}/, "the footer stacks on a phone");

/* 9. Content is complete in both languages. */
for (const [kind, page] of Object.entries(LEGAL_PAGES)) {
  assert.ok(page.titleAr && page.titleEn, `${kind} has a title in both languages`);
  assert.ok(page.introAr && page.introEn, `${kind} has an intro in both languages`);
  for (const section of page.sections) {
    assert.equal(section.h.length, 2, `${kind} section headings are bilingual`);
    for (const paragraph of section.p) assert.equal(paragraph.length, 2, `${kind} paragraphs are bilingual`);
  }
}
assert.ok(LEGAL_PAGES.terms.sections.length >= 8 && LEGAL_PAGES.privacy.sections.length >= 8, "both policies cover their ground");

console.log("Legal pages: 3 routes, bilingual content, shared footer, no invented legal facts.");

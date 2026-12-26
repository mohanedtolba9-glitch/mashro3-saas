/* Regression test for the storefront credit line.
 *
 * Every public storefront ends with one quiet credit line under the merchant's
 * own footer: "اتعمل بـ BAYNZO", linking to the BAYNZO landing page. It has to
 * stay inside the storefront footer, stay a link, and stay Arabic, because the
 * growth loop only works if it renders on every store without a merchant having
 * to do anything. The stylesheet half of the test keeps the line small: footer
 * type size, no underline until hover, and no page-level emphasis.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
const css = await readFile(new URL("../src/style.css", import.meta.url), "utf8");

/* The storefront footer is rendered in exactly one place. */
const footers = app.match(/<footer class="store-footer">[\s\S]*?<\/footer>/g) || [];
assert.equal(footers.length, 1, `expected one storefront footer, found ${footers.length}`);
const footer = footers[0];

assert.match(footer, /<a class="store-footer-credit" href="\/"/, "the credit must be a link to the landing page");
assert.match(footer, /target="_blank"/, "the credit opens the way the store's other outgoing links do");
assert.match(footer, /rel="noopener"/, "the new-tab link must not leak the store window");
assert.ok(footer.includes("اتعمل بـ BAYNZO"), "the credit line must read اتعمل بـ BAYNZO");
assert.match(footer, /<span>\$\{esc\(store\.name\)\}<\/span>/, "the merchant's own name stays the first thing in the footer");
assert.ok(footer.indexOf("store.name") < footer.indexOf("store-footer-credit"), "the credit comes after the merchant's name, never above their content");
assert.ok(!/Powered by BAYNZO/.test(footer), "the old English credit must not come back alongside the Arabic one");

/* Styling: the credit keeps the footer's own type size and the store accent. */
assert.match(css, /\.store-footer \.store-footer-credit\{[^}]*color:var\(--store-accent,var\(--gold\)\)/, "the credit takes the store accent colour");
assert.match(css, /\.store-footer \.store-footer-credit\{[^}]*text-decoration:none/, "the credit is not underlined until it is hovered");
assert.match(css, /\.store-footer \.store-footer-credit\{[^}]*direction:rtl/, "the credit keeps its own right-to-left direction in the English UI too");
assert.match(css, /\.store-footer\{[^}]*font-size:11px/, "the footer stays at its small type size");

/* The views that are not the storefront page are generated elsewhere. */
for (const path of ["../functions/_qr.js", "../functions/_png.js", "../src/share.js"]) {
  const source = await readFile(new URL(path, import.meta.url), "utf8");
  assert.ok(!source.includes("store-footer"), `${path} must not depend on the storefront footer markup`);
}

console.log("Storefront credit line verified: Arabic, linked to the landing page, inside the merchant footer, quiet type.");

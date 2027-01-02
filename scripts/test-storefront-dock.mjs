/* Guards the storefront's bottom bar.
 *
 *   node scripts/test-storefront-dock.mjs
 *
 * The bar is the one piece of chrome a customer sees on every store, so this test
 * pins the things that make it safe on a real phone:
 *
 *  1. It is built from the store's own data: the cart badge and the WhatsApp /
 *     contact destination are the store's, and the bar is mounted only on a
 *     storefront.
 *  2. Glass where the browser can blur, a solid surface where it cannot: a store is
 *     never left with a washed-out bar over its own colours.
 *  3. Right-to-left safe: position and the badge use logical properties, so the
 *     Arabic storefront is not laid out as a mirrored mistake.
 *  4. The current item is raised, and a reader who asked for less motion gets no
 *     movement at all.
 *  5. Nothing that was on the storefront before this bar is gone: the header cart
 *     button, the floating cart, the WhatsApp order button and the BAYNZO credit
 *     line all still ship.
 */
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {dirname, resolve} from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = file => readFile(resolve(root, file), "utf8");
const app = await read("src/app.js");
const css = await read("src/style.css");

/* ---- 1. The bar is built from the store's own data ----------------------- */
assert.ok(app.includes("function storeDockMarkup()"), "the storefront bar has no markup builder");
assert.ok(app.includes("function mountStoreDock()"), "the storefront bar has no behaviour");
assert.ok(/renderStore[\s\S]{0,9000}\$\{storeDockMarkup\(\)\}/.test(app), "the storefront does not render the bar");
assert.ok(/updateCart\(\);\n mountStoreDock\(\);/.test(app), "the storefront does not mount the bar");

const markup = app.slice(app.indexOf("function storeDockMarkup()"), app.indexOf("function mountStoreDock()"));
for (const id of ["products", "cart", "track", "contact"]) {
  assert.ok(markup.includes('{id:"' + id + '"'), "the bar has no " + id + " destination");
}
assert.ok(markup.includes("storeWhatsappOrderHref(null)"), "the contact destination ignores the store's own WhatsApp number");
assert.ok(markup.includes('href:waHref||"/contact"'), "a store without WhatsApp has no contact destination");
assert.ok(markup.includes("data-dock-badge"), "the cart destination has no badge");
assert.ok(markup.includes('aria-label="'), "the bar or its items have no accessible name");
assert.ok(markup.includes('aria-current="page"'), "the current destination is not marked for assistive tech");
assert.ok(markup.includes("STORE_DOCK_ICONS"), "the icons are not the inline set");
assert.ok(!/<img/.test(markup), "the bar loads an image instead of using an inline icon");

/* The badge is kept current by the cart the store already had. */
assert.ok(/const dockBadge=document\.querySelector\("\[data-dock-badge\]"\)/.test(app), "the badge is never updated");
assert.ok(app.includes('dockCart.setAttribute("aria-label"'), "the cart destination does not announce its count");

/* ---- 2. Glass, and a solid surface where glass is not available ---------- */
const dockCss = css.slice(css.indexOf("/* ---------- Storefront bottom bar"));
assert.ok(dockCss.includes("backdrop-filter:blur("), "the bar has no glass");
assert.ok(dockCss.includes("-webkit-backdrop-filter"), "Safari would render a flat bar");
assert.ok(/@supports not \(\(backdrop-filter/.test(dockCss), "there is no fallback for a browser without backdrop-filter");
assert.ok(dockCss.includes("--dock-solid"), "the fallback has no solid colour to fall back to");
assert.ok(/@supports not[\s\S]{0,400}\.store-dock-glass\{background:var\(--dock-solid\)/.test(dockCss), "the fallback does not paint the bar solid");

/* Readable ink on both kinds of theme: the three light themes get dark ink. */
for (const theme of ["theme-classic-white", "theme-minimal-sand", "theme-clean-blue"]) {
  assert.ok(dockCss.includes("." + theme), "the bar ignores the " + theme + " theme and would be unreadable on it");
}
assert.ok(/--dock-ink:#17202b/.test(dockCss), "the light themes have no dark ink for the bar");

/* ---- 3. Right to left --------------------------------------------------- */
assert.ok(/\.store-dock\{[^}]*inset-inline:0/.test(dockCss), "the bar is positioned with a physical side, so RTL would misplace it");
assert.ok(dockCss.includes("inset-inline-end"), "the badge is positioned with a physical side");
for (const selector of [".store-dock{", ".store-dock-glass{", ".store-dock-item{", ".store-dock-badge{"]) {
  const start = dockCss.indexOf(selector);
  assert.ok(start >= 0, "the bar has no " + selector + " rule");
  const block = dockCss.slice(start, dockCss.indexOf("}", start));
  assert.ok(!/(^|[;{])\s*(left|right|margin-left|margin-right|padding-left|padding-right):/.test(block), selector + " lays the bar out with a physical side");
}

/* ---- 4. The raised bubble, and less motion when asked for --------------- */
assert.ok(/\.store-dock-item\.is-active \.store-dock-icon\{[^}]*transform:translateY\(-/.test(dockCss), "the current destination is not raised");
assert.ok(dockCss.includes("prefers-reduced-motion"), "the bar ignores the reduced-motion preference");
assert.ok(/prefers-reduced-motion[\s\S]{0,220}\.store-dock-icon/.test(dockCss), "the reduced-motion rule does not cover the bar's movement");
assert.ok(dockCss.includes("env(safe-area-inset-bottom)"), "the bar ignores the phone's home indicator");
assert.ok(/\.store-shell\.has-store-dock\{padding-bottom:calc\(104px/.test(dockCss), "the page content can end underneath the bar");
assert.ok(/\.store-shell\.has-store-dock \.cart-dock\{bottom:calc\(92px/.test(dockCss), "the floating cart sits underneath the bar");
assert.ok(/body\.store-dock-page #mashro3ChatRoot\{bottom:/.test(dockCss), "the chat button overlaps the bar");

/* ---- 5. Nothing that was there before is gone --------------------------- */
assert.ok(app.includes('id="cartOpen"'), "the header cart button was removed");
assert.ok(app.includes('class="cart-dock" id="cartDock"'), "the floating cart was removed");
assert.ok(app.includes("wa-order-btn"), "the WhatsApp order button was removed");
assert.ok(app.includes("store-footer-credit"), "the BAYNZO credit line was removed");
assert.ok(app.includes('id="storeSearch"') && app.includes('id="storeSort"'), "storefront search and sort were removed");
assert.ok(app.includes('class="store-shell theme-'), "the storefront theme wrapper was removed");

console.log("storefront dock: glass with a solid fallback, RTL-safe, reduced motion respected, nothing removed");

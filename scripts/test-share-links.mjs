/* Share feature: the WhatsApp share link, the QR/image URLs the dashboard uses,
 * and the share-card layout.
 *
 * The merchant taps "شارك على واتساب" and WhatsApp opens with a ready Arabic
 * message that contains the store name and the store link. These are the exact
 * shapes the dashboard builds, checked without a browser.
 */

import assert from "node:assert/strict";
import {
  productUrl,
  qrImageUrl,
  shareCardFileName,
  shareCardLayout,
  shareMessage,
  storeUrl,
  whatsappShareUrl,
} from "../src/share.js";

const ORIGIN = "https://mashro3-saas.pages.dev";

/* --- URLs --------------------------------------------------------------- */
assert.equal(storeUrl(ORIGIN, "hanoudi-store"), `${ORIGIN}/s/hanoudi-store`);
assert.equal(storeUrl(`${ORIGIN}/`, "hanoudi-store"), `${ORIGIN}/s/hanoudi-store`, "a trailing slash does not double up");
assert.equal(productUrl(ORIGIN, "hanoudi-store", "product-1"), `${ORIGIN}/s/hanoudi-store/p/product-1`);

/* --- WhatsApp message --------------------------------------------------- */
const arabic = shareMessage({ origin: ORIGIN, slug: "hanoudi-store", name: "متجر هنودي", lang: "ar" });
assert.ok(arabic.includes("متجر هنودي"), "the Arabic message names the store");
assert.ok(arabic.includes(`${ORIGIN}/s/hanoudi-store`), "the Arabic message carries the store link");
assert.ok(arabic.split("\n").length >= 3, "the message is a few short lines, not one blob");
assert.ok(/[\u0600-\u06FF]/.test(arabic), "the message is Arabic by default");
assert.ok(arabic.startsWith("🛍️"), "the message opens with a shop emoji so it reads as a shop, not a bare link");

const english = shareMessage({ origin: ORIGIN, slug: "hanoudi-store", name: "Hanoudi Store", lang: "en" });
assert.ok(english.includes("Hanoudi Store") && english.includes(`${ORIGIN}/s/hanoudi-store`));
assert.ok(!/[\u0600-\u06FF]/.test(english), "English mode produces no Arabic text");

const unnamed = shareMessage({ origin: ORIGIN, slug: "hanoudi-store", name: "  ", lang: "ar" });
assert.ok(unnamed.includes(`${ORIGIN}/s/hanoudi-store`), "a store with no name still produces a usable message");
assert.ok(!unnamed.includes("  "), "whitespace is tidied up");

const productMessage = shareMessage({
  origin: ORIGIN,
  slug: "hanoudi-store",
  name: "متجر هنودي",
  lang: "ar",
  product: { id: "product-1", name: "تيشيرت BAYNZO" },
});
assert.ok(productMessage.includes("تيشيرت BAYNZO"), "a product message names the product");
assert.ok(productMessage.includes(`${ORIGIN}/s/hanoudi-store/p/product-1`), "a product message links to the product page");

/* --- wa.me link --------------------------------------------------------- */
const wa = whatsappShareUrl({ origin: ORIGIN, slug: "hanoudi-store", name: "متجر هنودي", lang: "ar" });
assert.ok(wa.startsWith("https://wa.me/?text="), "the button opens WhatsApp's share sheet");
assert.equal(wa.split("text=").length, 2, "exactly one text parameter");
const encoded = wa.slice("https://wa.me/?text=".length);
assert.ok(!/\s/.test(encoded), "the text is URL-encoded (no raw spaces)");
assert.ok(!encoded.includes("+"), "spaces are %20-encoded, so Arabic stays intact");
assert.equal(decodeURIComponent(encoded), arabic, "the encoded text round-trips to the same message");
assert.ok(decodeURIComponent(encoded).includes("متجر هنودي"));
assert.equal(whatsappShareUrl({ origin: ORIGIN, slug: "hanoudi-store", name: "متجر هنودي" }).includes("https://wa.me/?text="), true);

/* --- dashboard image URLs ----------------------------------------------- */
assert.equal(qrImageUrl("hanoudi-store"), "/api/public/store/hanoudi-store/qr?size=1024&format=png");
assert.equal(qrImageUrl("hanoudi-store", { size: 2048, download: true }), "/api/public/store/hanoudi-store/qr?size=2048&format=png&download=1");
assert.equal(qrImageUrl("hanoudi-store", { format: "svg" }), "/api/public/store/hanoudi-store/qr?size=1024&format=svg");
assert.ok(qrImageUrl("store with spaces").includes("store%20with%20spaces"), "the slug is encoded");

assert.equal(shareCardFileName("hanoudi-store"), "baynzo-hanoudi-store-card.png");
assert.equal(shareCardFileName("hanoudi-store", { product: { id: "product-1234abcd" } }), "baynzo-hanoudi-store-product1-card.png");
assert.equal(shareCardFileName("hanoudi-store", { product: { id: "aa3d4f67-80bd-4c48-9423-e862944e23ed" } }), "baynzo-hanoudi-store-aa3d4f67-card.png", "a UUID product id is shortened");
assert.match(shareCardFileName("weird/slug"), /^baynzo-weird-slug-card\.png$/);

/* --- share card layout -------------------------------------------------- */
const layout = shareCardLayout();
assert.equal(layout.width, 1080, "story card width");
assert.equal(layout.height, 1920, "story card height");
assert.equal(layout.image.width, layout.image.height, "the product photo sits in a square frame");
assert.ok(layout.image.x >= 0 && layout.image.y >= 0, "the photo frame starts inside the card");
assert.ok(layout.image.x + layout.image.width <= layout.width, "the photo frame fits horizontally");
assert.ok(layout.image.y + layout.image.height < layout.url.y, "the photo frame ends above the URL band");
assert.ok(layout.url.y + layout.url.height <= layout.height - layout.pad + 1, "the URL band fits above the bottom padding");
assert.ok(layout.url.x + layout.url.width <= layout.width, "the URL band fits horizontally");
assert.ok(layout.product.y > layout.image.y + layout.image.height, "the product name sits under the photo");
assert.ok(layout.product.y < layout.url.y, "the product name sits above the URL band");
assert.ok(layout.title.y < layout.image.y, "the store name sits above the photo");
assert.ok(layout.brand.y < layout.title.y, "the brand row is at the very top");
assert.ok(layout.footer.y <= layout.height - layout.pad + 1, "the footer stays inside the card");
assert.equal(layout.title.maxLines, 2, "a long store name wraps to two lines and then stops");

/* The layout scales with the canvas instead of hard-coding pixels. */
const scaled = shareCardLayout(1080, 1350);
assert.equal(scaled.width, 1080);
assert.ok(scaled.url.y < layout.url.y, "a shorter canvas moves the URL band up");
assert.ok(scaled.url.y + scaled.url.height <= 1350);

console.log("Share links (WhatsApp message, wa.me encoding, QR/image URLs, card layout) verified.");

/* Shared storefront preview + QR helpers.
 *
 * A store link pasted into WhatsApp or Facebook used to preview as a bare URL,
 * because the storefront is a single-page app and the preview crawlers do not
 * run JavaScript. These helpers build the Open Graph / Twitter card metadata
 * that the server renders into the HTML for /s/<slug> and for a single
 * product, plus the QR image the merchant prints for the shop.
 *
 * Everything here is dependency-free and free to run: the QR symbol is encoded
 * in this repository (functions/_qr.js) and written as a PNG or SVG here.
 */

import { qrMatrix } from "./_qr.js";
import { encodeGrayscalePng } from "./_png.js";

export const SITE_NAME = "BAYNZO";
export const FALLBACK_IMAGE_PATH = "/baynzo-mark.png";
const MAX_DESCRIPTION = 190;

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function trimText(value, max = MAX_DESCRIPTION) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return (space > max * 0.6 ? cut.slice(0, space) : cut).trim() + "…";
}

export function storefrontPath(slug) {
  return `/s/${encodeURIComponent(String(slug))}`;
}

export function productPath(slug, productId) {
  return `${storefrontPath(slug)}/p/${encodeURIComponent(String(productId))}`;
}

/* Absolute https image URL, or null when the value cannot be used in a preview. */
export function absoluteImageUrl(origin, raw) {
  const value = String(raw ?? "").trim();
  if (!value) return null;
  if (/^https:\/\/[^\s]+$/i.test(value)) return value;
  if (value.startsWith("/")) return new URL(value, origin).toString();
  if (/^http:\/\//i.test(value)) return null; // previews need https; http images are dropped
  return null;
}

function priceText(price) {
  const amount = Number(price ?? 0);
  return Number.isFinite(amount) ? String(Math.round(amount)) : "0";
}

/* Preview metadata for a storefront. */
export function buildStoreMeta({ origin, store, products = [] }) {
  const name = String(store?.name || "").trim() || "متجر على BAYNZO";
  const withImage = products.find((product) => absoluteImageUrl(origin, product.image_url));
  const image = (withImage && absoluteImageUrl(origin, withImage.image_url)) || new URL(FALLBACK_IMAGE_PATH, origin).toString();
  const description =
    trimText(store?.description) ||
    `اطلب أونلاين من ${name} والدفع عند الاستلام${products.length ? ` · ${products.length} منتج متاح` : ""}.`;
  return {
    kind: "store",
    title: `${name} | ${SITE_NAME}`,
    shareTitle: name,
    description,
    url: new URL(storefrontPath(store.slug), origin).toString(),
    image,
    imageAlt: name,
    type: "website",
    siteName: SITE_NAME,
    locale: "ar_AR",
  };
}

/* Preview metadata for a single product page. */
export function buildProductMeta({ origin, store, product }) {
  const storeName = String(store?.name || "").trim() || "متجر على BAYNZO";
  const productName = String(product?.name || "").trim() || "منتج";
  const image = absoluteImageUrl(origin, product?.image_url) || new URL(FALLBACK_IMAGE_PATH, origin).toString();
  const description =
    trimText(product?.description) ||
    `${productName} من ${storeName} · ${priceText(product?.price)} جنيه · الدفع عند الاستلام.`;
  return {
    kind: "product",
    title: `${productName} · ${storeName} | ${SITE_NAME}`,
    shareTitle: `${productName} · ${storeName}`,
    description,
    url: new URL(productPath(store.slug, product.id), origin).toString(),
    image,
    imageAlt: productName,
    type: "product",
    siteName: SITE_NAME,
    locale: "ar_AR",
    price: priceText(product?.price),
    currency: "EGP",
    availability: Number(product?.stock) > 0 ? "instock" : "outofstock",
  };
}

/* The <head> block that preview crawlers read. Values are escaped. */
export function renderMetaTags(meta) {
  const tags = [
    `<meta name="description" content="${escapeHtml(meta.description)}">`,
    `<link rel="canonical" href="${escapeHtml(meta.url)}">`,
    `<meta property="og:type" content="${escapeHtml(meta.type)}">`,
    `<meta property="og:site_name" content="${escapeHtml(meta.siteName)}">`,
    `<meta property="og:title" content="${escapeHtml(meta.shareTitle)}">`,
    `<meta property="og:description" content="${escapeHtml(meta.description)}">`,
    `<meta property="og:image" content="${escapeHtml(meta.image)}">`,
    `<meta property="og:image:alt" content="${escapeHtml(meta.imageAlt)}">`,
    `<meta property="og:url" content="${escapeHtml(meta.url)}">`,
    `<meta property="og:locale" content="${escapeHtml(meta.locale)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${escapeHtml(meta.shareTitle)}">`,
    `<meta name="twitter:description" content="${escapeHtml(meta.description)}">`,
    `<meta name="twitter:image" content="${escapeHtml(meta.image)}">`,
  ];
  if (meta.kind === "product") {
    tags.push(
      `<meta property="product:price:amount" content="${escapeHtml(meta.price)}">`,
      `<meta property="product:price:currency" content="${escapeHtml(meta.currency)}">`,
      `<meta property="product:availability" content="${escapeHtml(meta.availability)}">`
    );
  }
  tags.push(`<title>${escapeHtml(meta.title)}</title>`);
  return tags.join("");
}

/* Replace the platform-wide preview tags in the app shell with this page's own. */
export function injectMeta(html, meta) {
  const stripped = String(html)
    .replace(/<meta\b[^>]*\b(?:property|name)\s*=\s*"(?:og:[^"]*|twitter:[^"]*|description)"[^>]*>\s*/gi, "")
    .replace(/<title>[\s\S]*?<\/title>\s*/i, "");
  const block = renderMetaTags(meta);
  if (/<\/head>/i.test(stripped)) return stripped.replace(/<\/head>/i, `${block}</head>`);
  return `${block}${stripped}`;
}

const DARK = 0;
const LIGHT = 255;

/* Render the QR symbol as a PNG (default 1024 px, print friendly). */
export async function qrPng(text, { size = 1024, margin = 4 } = {}) {
  const { size: modules, modules: matrix } = qrMatrix(text);
  const total = modules + margin * 2;
  const scale = Math.max(1, Math.floor(size / total));
  const pixels = new Uint8Array(size * size).fill(LIGHT);
  const offset = Math.floor((size - scale * total) / 2);
  for (let y = 0; y < modules; y++) {
    for (let x = 0; x < modules; x++) {
      if (!matrix[y][x]) continue;
      const left = offset + (x + margin) * scale;
      const top = offset + (y + margin) * scale;
      for (let dy = 0; dy < scale; dy++) {
        const row = (top + dy) * size + left;
        pixels.fill(DARK, row, row + scale);
      }
    }
  }
  return encodeGrayscalePng(size, size, pixels);
}

/* Render the same symbol as SVG so it stays sharp at any print size. */
export function qrSvg(text, { margin = 4 } = {}) {
  const { size, modules } = qrMatrix(text);
  const total = size + margin * 2;
  let path = "";
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (modules[y][x]) path += `M${x + margin} ${y + margin}h1v1h-1z`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${total * 10}" height="${total * 10}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="${total}" height="${total}" fill="#ffffff"/><path d="${path}" fill="#000000"/></svg>`;
}

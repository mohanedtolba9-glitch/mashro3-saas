/* Store sharing helpers used by the merchant dashboard.
 *
 * Three things a merchant does with a store link: send it on WhatsApp, print a
 * QR code for the shop, and post a share card as a story. This module holds the
 * URL shapes and the card layout so they can be tested without a browser.
 */

export function storeUrl(origin, slug) {
  return `${String(origin).replace(/\/$/, "")}/s/${encodeURIComponent(String(slug))}`;
}

export function productUrl(origin, slug, productId) {
  return `${storeUrl(origin, slug)}/p/${encodeURIComponent(String(productId))}`;
}

/* The Arabic-first WhatsApp message: store name, what to do, then the link. */
export function shareMessage({ origin, slug, name, lang = "ar", product }) {
  const link = product ? productUrl(origin, slug, product.id) : storeUrl(origin, slug);
  const storeName = String(name || "").trim() || (lang === "ar" ? "متجري" : "My store");
  if (lang === "ar") {
    const head = product
      ? `🛍️ ${String(product.name || "").trim() || storeName} من ${storeName}`
      : `🛍️ متجر ${storeName}`;
    return `${head}\nاطلب أونلاين والدفع عند الاستلام 👇\n${link}`;
  }
  const head = product ? `🛍️ ${String(product.name || "").trim() || storeName} from ${storeName}` : `🛍️ ${storeName}`;
  return `${head}\nOrder online, pay on delivery 👇\n${link}`;
}

export function whatsappShareUrl(options) {
  return `https://wa.me/?text=${encodeURIComponent(shareMessage(options))}`;
}

export function qrImageUrl(slug, { size = 1024, format = "png", download = false } = {}) {
  const params = new URLSearchParams({ size: String(size), format });
  if (download) params.set("download", "1");
  return `/api/public/store/${encodeURIComponent(String(slug))}/qr?${params.toString()}`;
}

export function shareCardFileName(slug, { product } = {}) {
  const base = `baynzo-${String(slug || "store").replace(/[^a-z0-9-]/gi, "-")}`;
  const short = product ? String(product.id || "").replace(/[^a-z0-9]/gi, "").slice(0, 8) : "";
  return short ? `${base}-${short}-card.png` : `${base}-card.png`;
}

/* Layout for the 1080x1920 story card. Shared so the drawing code and the test
 * agree on the same numbers. */
export function shareCardLayout(width = 1080, height = 1920) {
  const pad = Math.round(width * 0.078);
  const innerWidth = width - pad * 2;
  const imageSize = innerWidth;
  const brandY = pad;
  const titleY = brandY + Math.round(height * 0.062);
  const imageY = titleY + Math.round(height * 0.155);
  const productY = imageY + imageSize + Math.round(height * 0.045);
  const urlHeight = Math.round(height * 0.058);
  const urlY = height - pad - urlHeight - Math.round(height * 0.055);
  return {
    width,
    height,
    pad,
    brand: { x: width - pad, y: brandY, fontSize: Math.round(width * 0.032) },
    title: {
      x: width - pad,
      y: titleY,
      maxWidth: innerWidth,
      fontSize: Math.round(width * 0.082),
      lineHeight: Math.round(width * 0.11),
      maxLines: 2,
    },
    image: { x: pad, y: imageY, width: imageSize, height: imageSize, radius: Math.round(width * 0.04) },
    product: {
      x: width - pad,
      y: productY,
      maxWidth: innerWidth,
      fontSize: Math.round(width * 0.045),
      lineHeight: Math.round(width * 0.062),
      maxLines: 2,
    },
    price: { x: pad, y: productY, fontSize: Math.round(width * 0.05) },
    url: { x: pad, y: urlY, width: innerWidth, height: urlHeight, fontSize: Math.round(width * 0.031) },
    footer: { x: width - pad, y: height - pad, fontSize: Math.round(width * 0.03) },
  };
}

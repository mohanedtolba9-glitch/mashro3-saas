/* Same-origin copy of a product photo, used by the share-card canvas.
 *
 * Drawing a photo that lives on another host taints the canvas, and a tainted
 * canvas cannot be exported as a PNG, so the merchant's "download share card"
 * button would fail. This route serves the photo of one product that belongs to
 * this store from our own origin, with CORS open. It is not a general proxy:
 * the only URL it will ever fetch is the image_url stored on that product.
 *
 * GET /api/public/store/<slug>/card-image?product=<product-id>
 */

import { getPublicStore } from "../../../_lib.js";

const MAX_BYTES = 6 * 1024 * 1024;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"];

function notFound() {
  return new Response("Image not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

export async function onRequestGet({ request, env, params }) {
  const productId = new URL(request.url).searchParams.get("product") || "";
  if (!productId) return notFound();
  const store = await getPublicStore(env, params.slug);
  if (!store) return notFound();
  const product = await env.DB.prepare("SELECT image_url FROM products WHERE id=? AND store_id=? AND active=1")
    .bind(productId, store.id)
    .first();
  const imageUrl = String(product?.image_url || "").trim();
  if (!/^https:\/\/[^\s]+$/i.test(imageUrl)) return notFound();

  let upstream;
  try {
    upstream = await fetch(imageUrl, { headers: { Accept: "image/*" }, cf: { cacheTtl: 86400 } });
  } catch {
    return notFound();
  }
  if (!upstream.ok) return notFound();
  const contentType = (upstream.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  if (!ALLOWED_TYPES.includes(contentType)) {
    return new Response("Unsupported image type", { status: 415, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  const body = await upstream.arrayBuffer();
  if (body.byteLength > MAX_BYTES) {
    return new Response("Image too large", { status: 413, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  return new Response(body, {
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=86400",
      "Access-Control-Allow-Origin": "*",
      "Cross-Origin-Resource-Policy": "cross-origin",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

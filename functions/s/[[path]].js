/* Server-rendered preview for storefronts and product pages.
 *
 * /s/<slug> and /s/<slug>/p/<product-id> are single-page routes, so the HTML
 * the server returned used to be the generic app shell: a store link shared on
 * WhatsApp or Facebook previewed as a bare link with the platform's own title.
 * This function answers those two routes with the same app shell plus the real
 * Open Graph and Twitter card tags in the HTML itself, so the preview crawlers
 * (which never run JavaScript) see the store name, the product photo and the
 * store URL. The app shell still boots the normal storefront afterwards.
 */

import { getPublicStore } from "../api/_lib.js";
import { buildProductMeta, buildStoreMeta, escapeHtml, injectMeta, storefrontPath } from "../_share.js";

const SLUG_PATTERN = /^[a-z0-9-]{3,40}$/i;
const PRODUCT_COLUMNS = "id,name,description,price,stock,image_url";

function htmlResponse(body, status = 200) {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": status === 200 ? "public, max-age=60, s-maxage=300" : "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function notFoundPage(message, storeSlug) {
  const link = storeSlug ? `<a class="btn" href="${escapeHtml(storefrontPath(storeSlug))}">افتح المتجر</a>` : `<a class="btn" href="/">العودة للرئيسية</a>`;
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>الصفحة غير موجودة | BAYNZO</title></head><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#08131e;color:#f8f5ef;font-family:system-ui,-apple-system,'Segoe UI',sans-serif"><main style="max-width:420px;padding:28px;text-align:center"><div style="color:#d4af37;letter-spacing:.3em;font-size:12px">BAYNZO</div><h1 style="font-size:22px;margin:12px 0">${escapeHtml(message)}</h1><p style="color:#c9c1b3;line-height:1.7">الرابط اللي فتحته مش موجود أو المتجر مش متاح حاليًا.</p>${link}</main></body></html>`;
}

/* Split /s/<slug> and /s/<slug>/p/<product-id> out of the catch-all segments. */
export function parseStorefrontPath(segments = []) {
  const parts = (segments || []).filter((part) => part !== "");
  if (parts.length === 0) return { slug: "" };
  if (parts.length === 1) return { slug: parts[0] };
  if (parts.length === 3 && parts[1] === "p") return { slug: parts[0], productId: parts[2] };
  return { slug: parts[0], invalid: true };
}

async function appShell(env, url) {
  const shellUrl = new URL("/index.html", url);
  const response = await env.ASSETS.fetch(new Request(shellUrl.toString(), { headers: { Accept: "text/html" } }));
  if (!response.ok) throw new Error(`app shell unavailable (${response.status})`);
  return response.text();
}

export async function onRequest({ request, env, params }) {
  const method = request.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
  }

  const url = new URL(request.url);
  const { slug, productId, invalid } = parseStorefrontPath(params.path || []);
  if (invalid || !SLUG_PATTERN.test(slug)) return htmlResponse(notFoundPage("الرابط غير صحيح"), 404);

  const store = await getPublicStore(env, slug);
  if (!store) return htmlResponse(notFoundPage("المتجر غير متاح"), 404);

  const products = await env.DB.prepare(
    `SELECT ${PRODUCT_COLUMNS} FROM products WHERE store_id=? AND active=1 AND stock>0 ORDER BY created_at DESC`
  ).bind(store.id).all();
  const visibleProducts = products.results || [];

  let meta;
  if (productId) {
    const product = await env.DB.prepare(
      `SELECT ${PRODUCT_COLUMNS} FROM products WHERE id=? AND store_id=? AND active=1`
    ).bind(productId, store.id).first();
    if (!product) return htmlResponse(notFoundPage("المنتج غير متاح", store.slug), 404);
    meta = buildProductMeta({ origin: url.origin, store, product });
  } else {
    meta = buildStoreMeta({ origin: url.origin, store, products: visibleProducts });
  }

  let shell;
  try {
    shell = await appShell(env, url);
  } catch {
    return htmlResponse(notFoundPage("تعذر تحميل المتجر", store.slug), 503);
  }

  return htmlResponse(injectMeta(shell, meta));
}

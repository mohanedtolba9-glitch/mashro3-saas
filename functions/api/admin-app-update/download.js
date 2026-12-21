const RELEASE_ASSET = "https://github.com/mohanedtolba9-glitch/mashro3-saas/releases/download/v1.1.40/khofash-admin-windows-x64.zip";
const CACHE_KEY = "https://mashro3-saas.pages.dev/__edge-cache/khofash-admin-v1.1.40-windows-x64.zip";

export async function onRequest({ request, waitUntil }) {
  const method = request.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
  }

  // Preserve byte-range semantics for interrupted downloads. Range requests
  // are sent upstream directly; complete downloads are cached at the edge.
  const range = request.headers.get("Range");
  if (range) {
    const upstream = await fetch(RELEASE_ASSET, {
      headers: { Range: range, ...(request.headers.has("If-Range") ? { "If-Range": request.headers.get("If-Range") } : {}) },
      redirect: "follow"
    });
    const headers = new Headers(upstream.headers);
    headers.set("Cache-Control", "private, no-store");
    headers.set("Accept-Ranges", "bytes");
    headers.set("Content-Disposition", 'attachment; filename="khofash-admin-windows-x64.zip"');
    return new Response(method === "HEAD" ? null : upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers
    });
  }

  const cache = caches.default;
  const key = new Request(CACHE_KEY, { method: "GET" });
  let response = await cache.match(key);
  if (!response) {
    const upstream = await fetch(RELEASE_ASSET, { redirect: "follow" });
    if (!upstream.ok) {
      return new Response("Update package is temporarily unavailable.", {
        status: upstream.status,
        headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" }
      });
    }
    const headers = new Headers(upstream.headers);
    headers.set("Cache-Control", "public, max-age=86400, s-maxage=604800, immutable");
    headers.set("Accept-Ranges", "bytes");
    headers.set("Content-Disposition", 'attachment; filename="khofash-admin-windows-x64.zip"');
    headers.set("X-KHOFASH-Update-Delivery", "cloudflare-edge");
    response = new Response(upstream.body, { status: 200, headers });
    waitUntil(cache.put(key, response.clone()));
  }

  const headers = new Headers(response.headers);
  headers.set("Accept-Ranges", "bytes");
  headers.set("Content-Disposition", 'attachment; filename="khofash-admin-windows-x64.zip"');
  headers.set("X-KHOFASH-Update-Delivery", "cloudflare-edge");
  return new Response(method === "HEAD" ? null : response.body, { status: 200, headers });
}

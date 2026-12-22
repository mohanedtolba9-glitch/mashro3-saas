const RELEASE_ASSET = "https://github.com/mohanedtolba9-glitch/mashro3-saas/releases/download/v1.1.59/khofash-admin-windows-x64.zip";

export async function onRequest({ request }) {
  const method = request.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    return new Response("Method Not Allowed", {
      status: 405,
      headers: { Allow: "GET, HEAD", "Cache-Control": "no-store" }
    });
  }

  // Never serve a previously cached installer package. The updater validates
  // the SHA-256 digest from the live manifest before handing the ZIP to the installer.
  const headers = new Headers({ "Cache-Control": "no-store, no-cache, must-revalidate", "Pragma": "no-cache", "Accept-Ranges": "bytes", "Content-Disposition": 'attachment; filename="khofash-admin-windows-x64.zip"' });
  const range = request.headers.get("Range");
  const upstreamHeaders = range ? { Range: range, ...(request.headers.has("If-Range") ? { "If-Range": request.headers.get("If-Range") } : {}) } : {};
  const upstream = await fetch(RELEASE_ASSET, {
    method,
    headers: upstreamHeaders,
    cache: "no-store",
    redirect: "follow"
  });
  if (!upstream.ok && upstream.status !== 206) {
    return new Response("Update package is temporarily unavailable.", {
      status: upstream.status,
      headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" }
    });
  }
  for (const name of ["Content-Length", "Content-Range", "ETag", "Last-Modified"]) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(method === "HEAD" ? null : upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers
  });
}

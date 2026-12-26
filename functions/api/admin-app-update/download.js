// Serves the Windows update package for the release the published manifest advertises.
//
// This handler used to pin a release tag in source (v1.1.62). The release workflow
// then moved the manifest to v1.2.0 while the pin stayed where it was, so the endpoint
// kept streaming the old ZIP and every download failed the updater's SHA-256 check
// against the published manifest. The tag now comes from release.js, which the release
// workflow writes in the same commit as the manifest and its checksum, so the bytes
// served here are always the asset the manifest hashes.
import { releaseVersion } from "./release.js";

const RELEASE_OWNER = "mohanedtolba9-glitch";
const RELEASE_REPO = "mashro3-saas";
const ASSET_NAME = "khofash-admin-windows-x64.zip";

export function releaseAssetUrl(version) {
  return `https://github.com/${RELEASE_OWNER}/${RELEASE_REPO}/releases/download/v${version}/${ASSET_NAME}`;
}

export function isReleaseVersion(version) {
  return typeof version === "string" && /^\d+\.\d+\.\d+$/.test(version);
}

export async function onRequest({ request }) {
  const method = request.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    return new Response("Method Not Allowed", {
      status: 405,
      headers: { Allow: "GET, HEAD", "Cache-Control": "no-store" }
    });
  }

  if (!isReleaseVersion(releaseVersion)) {
    return new Response("Update package is temporarily unavailable.", {
      status: 503,
      headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" }
    });
  }

  // Never serve a previously cached installer package. The updater validates
  // the SHA-256 digest from the live manifest before handing the ZIP to the installer.
  const headers = new Headers({
    "Cache-Control": "no-store, no-cache, must-revalidate",
    Pragma: "no-cache",
    "Accept-Ranges": "bytes",
    "Content-Disposition": `attachment; filename="${ASSET_NAME}"`,
    "X-Admin-App-Version": releaseVersion
  });
  const range = request.headers.get("Range");
  const upstreamHeaders = range
    ? { Range: range, ...(request.headers.has("If-Range") ? { "If-Range": request.headers.get("If-Range") } : {}) }
    : {};
  const upstream = await fetch(releaseAssetUrl(releaseVersion), {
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

// Guards the native admin updater against the drift that shipped v1.2.0: the manifest
// advertised one release's SHA-256 while the download endpoint streamed a different
// release's ZIP, so every update failed its checksum check.
//
// The rules this test enforces:
//   1. The endpoint asks GitHub for the release named by release.js.
//   2. release.js and the published manifest always name the same version.
//   3. The manifest carries a well-formed digest and the production download URL.
//   4. No release tag is pinned in the handler source again.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { onRequest, releaseAssetUrl } from "../functions/api/admin-app-update/download.js";
import { releaseVersion } from "../functions/api/admin-app-update/release.js";

const PRODUCTION_URL = "https://mashro3-saas.pages.dev/api/admin-app-update/download";
const ASSET_NAME = "khofash-admin-windows-x64.zip";

const sourceManifestText = await readFile(new URL("../src/admin-app-update.json", import.meta.url), "utf8");
const builtManifestText = await readFile(new URL("../public/admin-app-update.json", import.meta.url), "utf8");
const sourceManifest = JSON.parse(sourceManifestText);
const builtManifest = JSON.parse(builtManifestText);

assert.equal(
  builtManifestText.replace(/\s+/g, " ").trim(),
  sourceManifestText.replace(/\s+/g, " ").trim(),
  "public/admin-app-update.json must be the built copy of src/admin-app-update.json"
);
assert.equal(builtManifest.latest_version, sourceManifest.latest_version, "built and source manifests disagree on the version");

assert.match(sourceManifest.latest_version, /^\d+\.\d+\.\d+$/, "manifest latest_version must be a bare semver release");
assert.match(sourceManifest.windows_sha256, /^[a-f0-9]{64}$/, "manifest windows_sha256 must be a lowercase SHA-256 digest");
assert.equal(sourceManifest.windows_url, PRODUCTION_URL, "manifest must point Windows clients at the production download endpoint");

assert.match(releaseVersion, /^\d+\.\d+\.\d+$/, "release.js must export a bare semver release");
assert.equal(
  releaseVersion,
  sourceManifest.latest_version,
  `download endpoint serves v${releaseVersion} but the manifest advertises v${sourceManifest.latest_version}`
);
assert.equal(
  releaseAssetUrl(releaseVersion),
  `https://github.com/mohanedtolba9-glitch/mashro3-saas/releases/download/v${releaseVersion}/${ASSET_NAME}`,
  "download endpoint must resolve the release asset for the manifest version"
);

const handlerSource = await readFile(new URL("../functions/api/admin-app-update/download.js", import.meta.url), "utf8");
assert.doesNotMatch(
  handlerSource,
  /releases\/download\/v\d/,
  "the download handler must not pin a release tag in source; it must follow release.js"
);

const upstreamCalls = [];
const zipPrefix = new Uint8Array([0x50, 0x4b, 0x03, 0x04]);
function stubUpstream(status, body, extraHeaders = {}) {
  globalThis.fetch = async (url, options) => {
    upstreamCalls.push({ url: String(url), options });
    return new Response(body, {
      status,
      headers: { "Content-Length": String(body ? body.byteLength : 0), ...extraHeaders }
    });
  };
}

stubUpstream(200, zipPrefix, { ETag: '"asset-etag"', "Last-Modified": "Wed, 23 Dec 2026 10:11:27 GMT" });
const download = await onRequest({
  request: new Request(PRODUCTION_URL, { method: "GET", headers: { Range: "bytes=0-3", "If-Range": '"asset-etag"' } })
});
assert.equal(upstreamCalls.length, 1, "one upstream fetch per download");
assert.equal(upstreamCalls[0].url, releaseAssetUrl(releaseVersion), "endpoint must stream the release asset named by release.js");
assert.equal(upstreamCalls[0].options.headers.Range, "bytes=0-3", "byte ranges must be forwarded to the release asset");
assert.equal(upstreamCalls[0].options.headers["If-Range"], '"asset-etag"', "If-Range must be forwarded to the release asset");
assert.equal(download.status, 200);
assert.equal(download.headers.get("Content-Disposition"), `attachment; filename="${ASSET_NAME}"`);
assert.equal(download.headers.get("Accept-Ranges"), "bytes");
assert.equal(download.headers.get("X-Admin-App-Version"), releaseVersion);
assert.equal(download.headers.get("ETag"), '"asset-etag"', "upstream validators must be passed through");
const downloaded = new Uint8Array(await download.arrayBuffer());
assert.deepEqual(Array.from(downloaded), Array.from(zipPrefix), "the served bytes must be the upstream asset bytes");

stubUpstream(200, zipPrefix);
const head = await onRequest({ request: new Request(PRODUCTION_URL, { method: "HEAD" }) });
assert.equal(head.status, 200);
assert.equal(await head.text(), "", "HEAD must not return a body");

stubUpstream(404, new Uint8Array());
const missing = await onRequest({ request: new Request(PRODUCTION_URL) });
assert.equal(missing.status, 404, "a missing release asset must not be reported as a successful download");
assert.match(await missing.text(), /temporarily unavailable/i);

const rejected = await onRequest({ request: new Request(PRODUCTION_URL, { method: "POST" }) });
assert.equal(rejected.status, 405);
assert.equal(upstreamCalls.length, 3, "a rejected method must not reach GitHub");

console.log(
  `PASS: updater endpoint streams the v${releaseVersion} release asset, the manifest advertises the same version, ` +
    `ranges and HEAD are forwarded, and no release tag is pinned in source.`
);

/* QR code for a storefront, generated on the platform.
 *
 * The merchant prints this and puts it in the shop so customers can open the
 * store by pointing a phone camera at it. No external QR service is used: the
 * symbol is encoded in functions/_qr.js and returned as a PNG or as an SVG
 * (the SVG stays sharp at any print size).
 *
 * GET /api/public/store/<slug>/qr?size=1024&format=png|svg&download=1
 */

import { getPublicStore } from "../../../_lib.js";
import { qrPng, qrSvg, storefrontPath } from "../../../../_share.js";

const MIN_SIZE = 128;
const MAX_SIZE = 2048;

function downloadHeaders(filename) {
  return { "Content-Disposition": `attachment; filename="${filename}"` };
}

export async function onRequestGet({ request, env, params }) {
  const url = new URL(request.url);
  const store = await getPublicStore(env, params.slug);
  if (!store) return new Response("Store not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });

  const requested = Number(url.searchParams.get("size") || 1024);
  const size = Math.min(MAX_SIZE, Math.max(MIN_SIZE, Number.isFinite(requested) ? Math.round(requested) : 1024));
  const format = (url.searchParams.get("format") || "png").toLowerCase();
  const wantsDownload = url.searchParams.get("download") === "1";
  const storeUrl = new URL(storefrontPath(store.slug), url.origin).toString();
  const filename = `baynzo-${store.slug}-qr`;

  if (format === "svg") {
    return new Response(qrSvg(storeUrl), {
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "public, max-age=3600",
        ...(wantsDownload ? downloadHeaders(`${filename}.svg`) : {}),
      },
    });
  }

  const png = await qrPng(storeUrl, { size });
  return new Response(png, {
    headers: {
      "Content-Type": "image/png",
      "Content-Length": String(png.length),
      "Cache-Control": "public, max-age=3600",
      "X-QR-Target": storeUrl,
      ...(wantsDownload ? downloadHeaders(`${filename}.png`) : {}),
    },
  });
}

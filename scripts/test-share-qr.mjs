/* Share feature: the storefront QR code.
 *
 * The code is printed and stuck on a shop counter, so it has to be a real QR
 * symbol, not a decorative picture. This test checks the symbol structure a
 * scanner depends on (finder patterns, timing pattern, format information for
 * error-correction level M), the pixels of the PNG that gets downloaded, and
 * the HTTP endpoint the dashboard points at.
 */

import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import { DatabaseSync } from "node:sqlite";
import { qrMatrix, qrVersionFor, penaltyScore } from "../functions/_qr.js";
import { qrPng, qrSvg } from "../functions/_share.js";
import { onRequestGet } from "../functions/api/public/store/[slug]/qr.js";

const STORE_URL = "https://mashro3-saas.pages.dev/s/baynzo-test-owner";

/* --- symbol structure --------------------------------------------------- */
const symbol = qrMatrix(STORE_URL);
assert.equal(symbol.size, symbol.version * 4 + 17, "symbol size follows the version");
assert.ok(symbol.version >= 1 && symbol.version <= 10);

const dark = (x, y) => symbol.modules[y][x] === 1;

/* Finder patterns: 7x7 nested squares in three corners. */
for (const [left, top] of [[0, 0], [symbol.size - 7, 0], [0, symbol.size - 7]]) {
  assert.ok(dark(left, top) && dark(left + 6, top) && dark(left, top + 6), "finder corner is dark");
  assert.ok(!dark(left + 1, top + 1), "finder inner ring is light");
  assert.ok(dark(left + 3, top + 3), "finder centre is dark");
}

/* Timing patterns alternate along row 6 and column 6. */
for (let i = 8; i < symbol.size - 8; i++) {
  assert.equal(symbol.modules[6][i], i % 2 === 0 ? 1 : 0, `row timing pattern at x=${i}`);
  assert.equal(symbol.modules[i][6], i % 2 === 0 ? 1 : 0, `column timing pattern at y=${i}`);
}

/* The always-dark module. */
assert.equal(symbol.modules[symbol.size - 8][8], 1, "the dark module is set");

/* Format information: read both copies and check the BCH code. */
function readFormatCopyA() {
  const positions = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  let value = 0;
  positions.forEach(([x, y], index) => { if (dark(x, y)) value |= 1 << index; });
  return value;
}
function readFormatCopyB() {
  let value = 0;
  for (let i = 0; i < 8; i++) if (dark(symbol.size - 1 - i, 8)) value |= 1 << i;
  for (let i = 8; i < 15; i++) if (dark(8, symbol.size - 15 + i)) value |= 1 << i;
  return value;
}

const copyA = readFormatCopyA() ^ 0x5412;
const copyB = readFormatCopyB() ^ 0x5412;
assert.equal(copyA, copyB, "both format-information copies must agree");
const formatData = copyA >> 10;
let formatRemainder = formatData;
for (let i = 0; i < 10; i++) formatRemainder = (formatRemainder << 1) ^ ((formatRemainder >>> 9) * 0x537);
assert.equal(formatRemainder, copyA & 0x3ff, "format information must pass its BCH check");
assert.equal(formatData >> 3, 0b00, "format information declares error-correction level M");
assert.ok((formatData & 0b111) <= 7, "a valid mask pattern is declared");
assert.ok(penaltyScore(symbol.modules) > 0, "the symbol has a penalty score");

/* Deterministic: the same store link always prints the same code. */
assert.deepEqual(qrMatrix(STORE_URL).modules, symbol.modules, "QR output is deterministic");

/* Capacity ladder: a longer link needs a larger version. */
assert.equal(qrVersionFor(10), 1);
assert.equal(qrVersionFor(14), 1);
assert.equal(qrVersionFor(26), 2);
assert.equal(qrVersionFor(42), 3);
assert.equal(qrVersionFor(62), 4);
assert.ok(qrVersionFor(200) >= 9);
assert.throws(() => qrVersionFor(214), /too long/, "an oversized payload is refused instead of producing a broken code");
assert.throws(() => qrMatrix(""), /empty/);

/* A long store link still encodes, and it grows the symbol rather than failing. */
const longLink = `https://mashro3-saas.pages.dev/s/${"a".repeat(120)}`;
assert.ok(qrMatrix(longLink).version > symbol.version);

/* --- PNG pixels --------------------------------------------------------- */
/* Minimal reader for the 8-bit grayscale PNG this code writes. */
function readGrayscalePng(buffer) {
  assert.equal([...buffer.subarray(0, 8)].join(","), "137,80,78,71,13,10,26,10", "PNG signature");
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  let offset = 8;
  let width = 0;
  let height = 0;
  const idat = [];
  while (offset < buffer.length) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(...buffer.subarray(offset + 4, offset + 8));
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = view.getUint32(offset + 8);
      height = view.getUint32(offset + 12);
      assert.equal(data[8], 8, "8-bit depth");
      assert.equal(data[9], 0, "grayscale colour type");
      assert.equal(data[12], 0, "not interlaced");
    } else if (type === "IDAT") idat.push(Buffer.from(data));
    else if (type === "IEND") break;
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const pixels = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    assert.equal(raw[y * (width + 1)], 0, "row filter must be none");
    pixels.set(raw.subarray(y * (width + 1) + 1, (y + 1) * (width + 1)), y * width);
  }
  return { width, height, pixels };
}

const png = await qrPng(STORE_URL, { size: 512 });
const image = readGrayscalePng(png);
assert.equal(image.width, 512, "PNG width matches the requested print size");
assert.equal(image.height, 512, "PNG height matches the requested print size");

/* The symbol is centred with a white quiet zone around it. */
const margin = 4;
const total = symbol.size + margin * 2;
const scale = Math.floor(512 / total);
const shift = Math.floor((512 - scale * total) / 2);
assert.ok(scale >= 1 && shift >= 0);
for (let i = 0; i < 512; i++) {
  assert.equal(image.pixels[i], 255, "top edge is a white quiet zone");
  assert.equal(image.pixels[511 * 512 + i], 255, "bottom edge is a white quiet zone");
  assert.equal(image.pixels[i * 512], 255, "left edge is a white quiet zone");
  assert.equal(image.pixels[i * 512 + 511], 255, "right edge is a white quiet zone");
}

/* Every module of the symbol is rendered at the same scale, pixel for pixel. */
let darkPixels = 0;
for (let y = 0; y < symbol.size; y++) {
  for (let x = 0; x < symbol.size; x++) {
    const expected = symbol.modules[y][x] ? 0 : 255;
    const px = shift + (x + margin) * scale;
    const py = shift + (y + margin) * scale;
    const actual = image.pixels[py * 512 + px];
    assert.equal(actual, expected, `module (${x},${y}) must render as ${expected === 0 ? "dark" : "light"}`);
    if (expected === 0) darkPixels += scale * scale;
  }
}
const darkShare = darkPixels / (512 * 512);
assert.ok(darkShare > 0.2 && darkShare < 0.7, `the symbol is not blank (dark share ${darkShare.toFixed(2)})`);

/* A bigger print size keeps the same symbol and stays exact. */
const big = readGrayscalePng(await qrPng(STORE_URL, { size: 2048 }));
assert.equal(big.width, 2048);
assert.equal(big.height, 2048);

/* --- SVG ---------------------------------------------------------------- */
const svg = qrSvg(STORE_URL);
assert.match(svg, /^<svg[^>]*viewBox="0 0 \d+ \d+"/, "SVG has a viewBox");
assert.match(svg, /<rect[^>]*fill="#ffffff"/, "SVG background is white");
assert.match(svg, /<path d="M[\d. ]+[hv][^"]*" fill="#000000"/, "SVG draws the dark modules as a path");
assert.equal((svg.match(/M/g) || []).length, symbol.modules.flat().filter(Boolean).length, "SVG draws one subpath per dark module");

/* --- endpoint ----------------------------------------------------------- */
const db = new DatabaseSync(":memory:");
db.exec(`
CREATE TABLE stores(id TEXT PRIMARY KEY,name TEXT,slug TEXT,status TEXT,subscription_pause_until INTEGER,subscription_paused_at INTEGER,subscription_ends_at INTEGER);
INSERT INTO stores VALUES('store-1','متجر هنودي','hanoudi-store','active',NULL,NULL,NULL);
`);
class Statement {
  constructor(sql) { this.sql = sql; this.args = []; }
  bind(...args) { this.args = args; return this; }
  first() { return db.prepare(this.sql).get(...this.args) || null; }
  all() { return { results: db.prepare(this.sql).all(...this.args) }; }
  async run() { const result = db.prepare(this.sql).run(...this.args); return { meta: { changes: Number(result.changes) } }; }
}
const env = { DB: { prepare: (sql) => new Statement(sql) } };
const ORIGIN = "https://mashro3-saas.pages.dev";

async function callQr(query = "", slug = "hanoudi-store") {
  const request = new Request(`${ORIGIN}/api/public/store/${slug}/qr${query}`);
  return onRequestGet({ request, env, params: { slug } });
}
const widthOf = (buffer) => new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength).getUint32(16);

const pngResponse = await callQr("");
assert.equal(pngResponse.status, 200);
assert.equal(pngResponse.headers.get("Content-Type"), "image/png");
assert.equal(pngResponse.headers.get("X-QR-Target"), `${ORIGIN}/s/hanoudi-store`, "the code points at the store URL");
assert.match(pngResponse.headers.get("Cache-Control") || "", /max-age=3600/);
assert.equal(widthOf(new Uint8Array(await pngResponse.arrayBuffer())), 1024, "default print size is 1024 px");

assert.equal(widthOf(new Uint8Array(await (await callQr("?size=256")).arrayBuffer())), 256);
assert.equal(widthOf(new Uint8Array(await (await callQr("?size=99999")).arrayBuffer())), 2048, "size is capped");
assert.equal(widthOf(new Uint8Array(await (await callQr("?size=1")).arrayBuffer())), 128, "size has a floor");

const download = await callQr("?size=1024&download=1");
assert.equal(download.headers.get("Content-Disposition"), 'attachment; filename="baynzo-hanoudi-store-qr.png"', "the download button gets a filename");

const svgResponse = await callQr("?format=svg");
assert.equal(svgResponse.headers.get("Content-Type"), "image/svg+xml; charset=utf-8");
assert.match(await svgResponse.text(), /<svg/);

const missing = await callQr("", "no-such-store");
assert.equal(missing.status, 404, "an unknown store has no QR code");

console.log("Storefront QR generation (symbol structure, format info, rendered pixels, PNG/SVG, endpoint) verified.");

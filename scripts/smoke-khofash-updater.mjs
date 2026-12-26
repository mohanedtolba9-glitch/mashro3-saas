import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const expectedVersion = JSON.parse(await readFile(new URL('../src/admin-app-update.json', import.meta.url), 'utf8')).latest_version;
const base = 'https://mashro3-saas.pages.dev';
const assetName = 'khofash-admin-windows-x64.zip';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// A deploy that started moments ago can still be serving the previous manifest, and a
// deploy superseded by a newer push is not a failure as long as the live site reaches
// the version this run published. Wait for that, then hold the bytes to it.
let manifest;
let deployedVersion = 'none';
for (let attempt = 1; attempt <= 40; attempt++) {
  const manifestResponse = await fetch(base + '/admin-app-update.json', { cache: 'no-store' });
  if (manifestResponse.ok) {
    manifest = await manifestResponse.json();
    deployedVersion = manifest.latest_version;
    if (manifest.latest_version === expectedVersion) break;
  }
  manifest = undefined;
  if (attempt === 40) {
    throw new Error('Deployed manifest did not reach ' + expectedVersion + ' within 10 minutes (last seen: ' + deployedVersion + ')');
  }
  console.log('Live manifest is at ' + deployedVersion + ', waiting for ' + expectedVersion + ' (attempt ' + attempt + '/40)');
  await sleep(15000);
}
if (manifest.windows_url !== base + '/api/admin-app-update/download') throw new Error('Unexpected Windows download URL: ' + manifest.windows_url);
if (!/^[a-f0-9]{64}$/i.test(manifest.windows_sha256 || '')) throw new Error('Manifest Windows SHA-256 is missing or malformed');
async function fetchWithRetry(url, options, label) {
  let lastError;
  for (let attempt = 1; attempt <= 40; attempt++) {
    try {
      const response = await fetch(url, { ...options, cache: 'no-store' });
      if (response.ok || response.status === 206) return response;
      lastError = new Error(label + ' HTTP ' + response.status);
      await response.body?.cancel();
      if (attempt === 40 || (response.status < 500 && response.status !== 404)) throw lastError;
    } catch (error) {
      lastError = error;
      if (attempt === 40) throw error;
    }
    console.log(label + ' not ready (' + (lastError?.message || 'network error') + '), retry ' + attempt + '/40');
    await sleep(15000);
  }
  throw lastError || new Error(label + ' failed');
}

const rangeHeaders = { Range: 'bytes=0-3' };
const range = await fetchWithRetry(manifest.windows_url, { headers: rangeHeaders }, 'Windows updater range request');
if (range.status !== 206) throw new Error('Windows updater range request expected HTTP 206, got ' + range.status);
const disposition = range.headers.get('content-disposition') || '';
if (!disposition.includes(assetName)) throw new Error('Unexpected download filename: ' + disposition);
if (range.headers.get('accept-ranges') !== 'bytes') throw new Error('Updater endpoint does not advertise byte ranges');
const prefix = new Uint8Array(await range.arrayBuffer());
if (prefix.length !== 4 || prefix[0] !== 0x50 || prefix[1] !== 0x4b || prefix[2] !== 0x03 || prefix[3] !== 0x04) {
  throw new Error('Updater response does not begin with a ZIP local-file header: ' + Array.from(prefix).join(','));
}

const head = await fetchWithRetry(manifest.windows_url, { method: 'HEAD', headers: rangeHeaders }, 'Windows updater HEAD request');
if (head.status !== 200 && head.status !== 206) throw new Error('Windows updater HEAD expected HTTP 200 or 206, got ' + head.status);
if (!(head.headers.get('content-disposition') || '').includes(assetName)) throw new Error('Windows updater HEAD response filename is missing');

// Hash the complete bytes actually served by the production endpoint. Stream the
// response so large installer ZIPs do not need to be held in memory at once.
const full = await fetchWithRetry(manifest.windows_url, {}, 'Full Windows updater download');
if (full.status !== 200) throw new Error('Full Windows updater download expected HTTP 200, got ' + full.status);
if (!(full.headers.get('content-disposition') || '').includes(assetName)) throw new Error('Full download filename mismatch');
const hash = createHash('sha256');
let totalBytes = 0;
let firstBytes = [];
for await (const chunk of full.body) {
  const buffer = Buffer.from(chunk);
  if (firstBytes.length < 4) firstBytes.push(...buffer.subarray(0, 4 - firstBytes.length));
  totalBytes += buffer.length;
  hash.update(buffer);
}
if (totalBytes < 4 || firstBytes.join(',') !== '80,75,3,4') throw new Error('Full download is not a valid ZIP stream');
const actualSha256 = hash.digest('hex');
if (actualSha256.toLowerCase() !== manifest.windows_sha256.toLowerCase()) {
  throw new Error('Windows updater SHA-256 mismatch: manifest=' + manifest.windows_sha256 + ', downloaded=' + actualSha256 + ', bytes=' + totalBytes);
}
console.log('PASS: live manifest version, URL, ZIP signature, filename, range/HEAD behavior, full download size (' + totalBytes + ' bytes), and SHA-256 ' + actualSha256 + ' verified.');

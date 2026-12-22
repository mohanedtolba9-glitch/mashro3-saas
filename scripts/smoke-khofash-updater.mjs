import { readFile } from 'node:fs/promises';
const expectedVersion = JSON.parse(await readFile(new URL('../src/admin-app-update.json', import.meta.url), 'utf8')).latest_version;
const base = 'https://mashro3-saas.pages.dev';
const manifestResponse = await fetch(base + '/admin-app-update.json', { cache: 'no-store' });
if (!manifestResponse.ok) throw new Error('Updater manifest HTTP ' + manifestResponse.status);
const manifest = await manifestResponse.json();
if (manifest.latest_version !== expectedVersion) throw new Error('Updater version mismatch: deployed ' + manifest.latest_version + ', source ' + expectedVersion);
if (manifest.windows_url !== base + '/api/admin-app-update/download') throw new Error('Unexpected Windows download URL: ' + manifest.windows_url);

// The native Windows workflow publishes the ZIP as a GitHub Release asset.
// Pages deployment can finish before that separate build completes, so retry
// temporary 404/5xx responses rather than failing a healthy Pages deployment.
const rangeHeaders = { Range: 'bytes=0-3' };
let response;
let lastStatus = 0;
for (let attempt = 1; attempt <= 40; attempt++) {
  response = await fetch(manifest.windows_url, { headers: rangeHeaders, cache: 'no-store' });
  lastStatus = response.status;
  if (response.status === 206) break;
  await response.body?.cancel();
  if (attempt === 40 || (response.status < 500 && response.status !== 404)) {
    throw new Error('Windows updater range request expected HTTP 206, got ' + response.status);
  }
  console.log('Windows release asset not ready yet (HTTP ' + response.status + '), retry ' + attempt + '/40');
  await new Promise(resolve => setTimeout(resolve, 15000));
}
if (lastStatus !== 206) throw new Error('Windows updater asset did not become available in time.');

const disposition = response.headers.get('content-disposition') || '';
if (!disposition.includes('khofash-admin-windows-x64.zip')) throw new Error('Unexpected download filename: ' + disposition);
if (response.headers.get('accept-ranges') !== 'bytes') throw new Error('Updater endpoint does not advertise byte ranges');
const bytes = new Uint8Array(await response.arrayBuffer());
if (bytes.length !== 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b || bytes[2] !== 0x03 || bytes[3] !== 0x04) {
  throw new Error('Updater response does not begin with a ZIP local-file header: ' + Array.from(bytes).join(','));
}

const head = await fetch(manifest.windows_url, { method: 'HEAD', headers: rangeHeaders, cache: 'no-store' });
if (head.status !== 206) throw new Error('Windows updater HEAD/range expected HTTP 206, got ' + head.status);
if (!(head.headers.get('content-disposition') || '').includes('khofash-admin-windows-x64.zip')) {
  throw new Error('Windows updater HEAD response filename is missing');
}
console.log('PASS: live manifest version, Windows download URL, ranged ZIP signature, filename, Accept-Ranges, and HEAD response verified.');

const base = 'https://mashro3-saas.pages.dev';
const manifestResponse = await fetch(base + '/admin-app-update.json', { cache: 'no-store' });
if (!manifestResponse.ok) throw new Error('Updater manifest HTTP ' + manifestResponse.status);
const manifest = await manifestResponse.json();
if (manifest.latest_version !== '1.1.40') throw new Error('Unexpected updater version: ' + manifest.latest_version);
if (manifest.windows_url !== base + '/api/admin-app-update/download') throw new Error('Unexpected Windows download URL: ' + manifest.windows_url);

const rangeHeaders = { Range: 'bytes=0-3' };
const response = await fetch(manifest.windows_url, { headers: rangeHeaders, cache: 'no-store' });
if (response.status !== 206) throw new Error('Windows updater range request expected HTTP 206, got ' + response.status);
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

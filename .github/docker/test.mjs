import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { prepareWebDir } from './prepare-web.mjs';
import { startWorkerServer } from './worker-server.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'abi-docker-'));
const dataDir = path.join(tmpDir, 'data');
const wwwDir = path.join(tmpDir, 'www');
fs.mkdirSync(wwwDir, { recursive: true });

for (const f of ['index.html', 'constants.js', 'cloud.js', 'counter.js', 'untis-push.js', 'untis.js']) {
  fs.copyFileSync(path.join(ROOT, f), path.join(wwwDir, f));
}

try {
  // 1. Build-Transformation auf Kopie der echten Dateien prüfen
  prepareWebDir(wwwDir);
  const patchedHtml = fs.readFileSync(path.join(wwwDir, 'index.html'), 'utf8');
  assert.match(patchedHtml, /connect-src 'self';/);
  assert.ok(!patchedHtml.includes('.workers.dev'));

  // 2. Lokalen Worker-Server starten, Persistenz und Origin-Schutz prüfen
  let srv = await startWorkerServer({ dataDir, port: 0, enableCron: false });
  const base = `http://127.0.0.1:${srv.port}`;

  assert.equal((await fetch(`${base}/healthz`)).status, 200);
  assert.deepEqual(await (await fetch(`${base}/api/count/hit`, { method: 'POST', headers: { Origin: base } })).json(), { ok: true, total: 1 });
  assert.deepEqual(await (await fetch(`${base}/api/count/count`, { headers: { 'Sec-Fetch-Site': 'same-origin' } })).json(), { ok: true, total: 1 });

  const id = 'AbCdEfGhIjKlMnOpQrStUvWx', dev = '1234567890abcdef', cipher = 'B'.repeat(80);
  const saved = await (await fetch(`${base}/api/backup/save`, {
    method: 'POST',
    headers: { Origin: base },
    body: JSON.stringify({ id, dev, data: cipher, start: 1 }),
  })).json();
  assert.equal(saved.rev, 1);

  const { key: vapidKey } = await (await fetch(`${base}/api/push/key`, { headers: { 'Sec-Fetch-Site': 'same-origin' } })).json();
  assert.ok(vapidKey && vapidKey.length >= 80);
  assert.equal(await (await fetch(`${base}/api/untis/ping`, { headers: { 'Sec-Fetch-Site': 'same-origin' } })).text(), 'ok');

  // Fremde Seiten, Cross-Site-GETs und nackte POSTs erhalten 403
  assert.equal((await fetch(`${base}/api/count/hit`, { method: 'POST', headers: { Origin: 'https://evil.example' } })).status, 403);
  assert.equal((await fetch(`${base}/api/push/key`, { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
  assert.equal((await fetch(`${base}/api/count/hit`, { method: 'POST' })).status, 403);

  // Neustart: SQLite-Daten bleiben erhalten
  await srv.close();
  srv = await startWorkerServer({ dataDir, port: 0, enableCron: false });
  const base2 = `http://127.0.0.1:${srv.port}`;

  assert.deepEqual(await (await fetch(`${base2}/api/count/count`, { headers: { 'Sec-Fetch-Site': 'same-origin' } })).json(), { ok: true, total: 1 });
  const loaded = await (await fetch(`${base2}/api/backup/load`, { method: 'POST', headers: { Origin: base2 }, body: JSON.stringify({ id }) })).json();
  assert.equal(loaded.list[0].data, cipher);
  assert.equal((await (await fetch(`${base2}/api/push/key`, { headers: { 'Sec-Fetch-Site': 'same-origin' } })).json()).key, vapidKey);

  // 3. Transformiertes Frontend spricht direkt mit dem lokalen Worker-Server
  const ctx = {
    location: { protocol: 'http:', hostname: '127.0.0.1', origin: base2, pathname: '/' },
    performance: { getEntriesByType: () => [{ type: 'navigate' }] },
    document: { referrer: '', visibilityState: 'visible', querySelectorAll: () => [], addEventListener() {} },
    addEventListener() {},
    setTimeout() {},
    Date,
    fetch: (url, init) => fetch(url, { ...init, headers: { ...(init?.headers || {}), Origin: base2 } }),
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(wwwDir, 'counter.js'), 'utf8') + ';this.C = Counter;', ctx);
  await ctx.C.start();
  assert.equal(ctx.C._t.text(), '2 Aufrufe');

  await srv.close();
  console.log('ok  Docker-Worker-Server, SQLite-Persistenz, Origin-Schutz und Frontend-Umbau geprüft');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

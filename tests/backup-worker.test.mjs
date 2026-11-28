// Prüft den Sicherungs-Worker ohne Netzwerk und ohne Cloudflare:
//   node tests/backup-worker.test.mjs        (braucht Node 22.5 oder neuer, wegen node:sqlite)
// worker/backup-worker.js läuft gegen eine echte SQLite-Datenbank (Attrappe der D1-Schnittstelle): CORS und Origin,
// Anlegen nur mit start, ein Gerät zur Zeit, fünf Stände, Grenzen, Löschen, Verfall, und was gespeichert wird.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = path.join(dir, 'tests', '.backup-worker-copy.mjs');
fs.writeFileSync(tmp, fs.readFileSync(path.join(dir, 'worker', 'backup-worker.js'), 'utf8'));
const worker = (await import(pathToFileURL(tmp).href)).default;
fs.unlinkSync(tmp);

let n = 0;
const t = async (name, f) => { await f(); n++; console.log('ok  ' + name); };

// ---------- Attrappe: D1 auf echter SQLite-Datenbank ----------
function d1() {
  const db = new DatabaseSync(':memory:'), sql = [];
  const bind = (a) => a.map((v) => (v === undefined ? null : v));
  const stmt = (q, args = []) => ({
    q, args,
    bind: (...a) => stmt(q, bind(a)),
    async first() { sql.push(q); return db.prepare(q).get(...args) || null; },
    async all() { sql.push(q); return { results: db.prepare(q).all(...args), success: true }; },
    async run() { sql.push(q); if (/^SELECT/.test(q)) return { results: db.prepare(q).all(...args), meta: { changes: 0 } }; const r = db.prepare(q).run(...args); return { results: [], success: true, meta: { changes: Number(r.changes) } }; },
  });
  return {
    db, sql,
    prepare: (q) => stmt(q),
    async batch(list) { // wie D1: eine Transaktion
      db.exec('BEGIN');
      try {
        const out = [];
        for (const s of list) out.push(await s.run());
        db.exec('COMMIT');
        return out;
      } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}

const PAGES = 'https://maximilian-stapper.github.io', W = 'https://backup-worker.maximilian-stapper.workers.dev';
const ID = 'A'.repeat(24), ID2 = 'B'.repeat(24), DEV = 'd'.repeat(16), DEV2 = 'e'.repeat(16), data = (s) => s.repeat(60);
const raw = (env, p, o = {}) =>
  worker.fetch(new Request(W + p, { method: o.method || 'POST', headers: { ...(o.origin === null ? {} : { Origin: o.origin || PAGES }), ...o.headers }, body: o.body }), env);
const post = async (env, p, b) => {
  const r = await raw(env, p, { body: typeof b === 'string' ? b : JSON.stringify(b) });
  return { status: r.status, ...(await r.json()) };
};
const save = (env, o = {}) => post(env, '/save', { id: ID, dev: DEV, data: data('x'), ...o });
// Uhr des Workers verstellen
const RealDate = Date;
const at = async (iso, f) => {
  const now = new RealDate(iso).getTime();
  globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } };
  try { return await f(); } finally { globalThis.Date = RealDate; }
};
const rows = (env, q) => env.DB.db.prepare(q).all().map((r) => ({ ...r }));

await t('CORS: Vorabanfrage beantwortet, fremde oder fehlende Origin abgewiesen, Datenbank unberührt', async () => {
  const env = { DB: d1() };
  const pre = await raw(env, '/save', { method: 'OPTIONS' });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('Access-Control-Allow-Origin'), PAGES);
  for (const origin of ['https://evil.example', null, 'http://localhost:8765']) assert.equal((await raw(env, '/load', { origin, body: JSON.stringify({ id: ID }) })).status, 403);
  assert.deepEqual(env.DB.sql, []);
});

await t('/ping, fehlende Datenbank, falsche Adresse oder Methode', async () => {
  const ping = async (env) => (await raw(env, '/ping', { method: 'GET' })).json();
  assert.deepEqual(await ping({ DB: d1() }), { ok: true, db: true });
  assert.deepEqual(await ping({}), { ok: false, db: false });
  assert.equal((await save({})).code, 'DB');
  const env = { DB: d1() };
  assert.equal((await post(env, '/sonstwas', { id: ID })).status, 404);
  for (const p of ['/save', '/load', '/head', '/delete', '/touch']) assert.equal((await raw(env, p, { method: 'GET' })).status, 404);
});

await t('Ungültige Eingaben: Kennung, Gerät, Daten, zu groß, kein JSON', async () => {
  const env = { DB: d1() };
  const bad = [
    'kein json', '', '[]', 'null', { }, { id: 'kurz' }, { id: ID + 'x' }, { id: "' OR 1=1 --aaaaaaaaaaaaa" },
    { id: ID, data: data('x'), start: 1 }, { id: ID, dev: 'x', data: data('x'), start: 1 },
    { id: ID, dev: DEV, start: 1 }, { id: ID, dev: DEV, data: 'kurz', start: 1 }, { id: ID, dev: DEV, data: 'ä'.repeat(60), start: 1 },
    { id: ID, dev: DEV, data: { x: 1 }, start: 1 }, { id: ID, dev: DEV, data: 'x'.repeat(40001), start: 1 }, { id: ID, dev: DEV, data: 'x'.repeat(22001), start: 1 },
  ];
  for (const b of bad) {
    const r = await post(env, '/save', b);
    assert.equal(r.status, 400, JSON.stringify(b).slice(0, 60));
    assert.equal(r.code, 'INPUT');
  }
  assert.equal((await post(env, '/save', 'x'.repeat(50000))).code, 'INPUT');
  assert.equal((await save(env, { data: 'x'.repeat(22000), start: 1 })).ok, true, 'genau an der Grenze geht');
  assert.equal((await save(env, { data: 'x'.repeat(22001) })).code, 'INPUT', 'am Anlegetag nur kleine Stände');
  await at('2027-01-05T12:00:00Z', async () => {
    assert.equal((await save(env, { data: 'x'.repeat(40000) })).ok, true, 'danach bis zur vollen Grenze');
    assert.equal((await save(env, { data: 'x'.repeat(40001) })).code, 'INPUT');
  });
});

await t('Ohne start wird nie etwas angelegt (GONE); mit start ja, danach ohne', async () => {
  const env = { DB: d1() };
  const r = await save(env);
  assert.equal(r.status, 410);
  assert.equal(r.code, 'GONE');
  assert.equal((await post(env, '/load', { id: ID })).code, 'GONE');
  assert.equal((await post(env, '/touch', { id: ID, dev: DEV })).code, 'GONE');
  assert.equal((await post(env, '/head', { id: ID, dev: DEV })).code, 'GONE');
  assert.deepEqual(rows(env, 'SELECT * FROM acct'), []);
  assert.equal((await save(env, { start: 1 })).ok, true);
  assert.equal((await save(env, { data: data('y') })).ok, true);
  const l = await post(env, '/load', { id: ID });
  assert.deepEqual(l.list.map((s) => s.data), [data('y')], 'am selben Tag ersetzt');
});

await t('Version: gesichert wird nur auf der neuesten (base), sonst STALE; mehrere Geräte nacheinander', async () => {
  const env = { DB: d1() };
  assert.equal((await save(env, { start: 1, data: data('a') })).rev, 1);
  assert.deepEqual(await post(env, '/head', { id: ID, dev: DEV }), { status: 200, ok: true, rev: 1, mine: true });
  assert.deepEqual(await post(env, '/head', { id: ID, dev: DEV2 }), { status: 200, ok: true, rev: 1, mine: false });
  assert.equal((await save(env, { dev: DEV2, base: 1, data: data('b') })).rev, 2);
  const r = await save(env, { base: 1, data: data('c') });
  assert.deepEqual([r.status, r.code], [409, 'STALE']);
  assert.equal((await save(env, { base: 2, data: data('c') })).rev, 3);
  for (const base of [0, 2, 4, 99, -1]) assert.equal((await save(env, { base })).code, 'STALE', String(base));
  const l = await post(env, '/load', { id: ID });
  assert.equal(l.rev, 3);
  assert.deepEqual(l.list.map((s) => s.data), [data('c')], 'Gerätewechsel am selben Tag braucht keinen eigenen Platz');
  assert.equal((await save(env, { base: 3, slot: 1, data: data('d') })).rev, 4);
  assert.deepEqual((await post(env, '/load', { id: ID })).list.map((s) => s.data), [data('d'), data('c')]);
  assert.deepEqual((await post(env, '/load', { id: ID, n: 1 })).list.map((s) => s.data), [data('d')]);
  assert.equal((await save({ DB: d1() }, { base: 1 })).code, 'GONE', 'base legt nie an');
});

await t('Zwei Geräte sichern genau gleichzeitig: eins gewinnt, das andere bekommt STALE und schreibt nichts', async () => {
  const good = d1(), env = { DB: good };
  await save(env, { start: 1, data: data('a') });
  let once = true;
  const racy = { DB: { ...good, batch: async (l) => {
    if (once) { once = false; assert.equal((await save(env, { dev: DEV2, base: 1, data: data('b') })).rev, 2); }
    return good.batch(l);
  } } };
  assert.equal((await save(racy, { base: 1, data: data('c') })).code, 'STALE');
  const l = await post(env, '/load', { id: ID });
  assert.deepEqual([l.rev, l.list.map((s) => s.data)], [2, [data('b')]]);
});

await t('Datenbank von vor der Versionsnummer: Spalte nachgerüstet, Stände bleiben, neue App baut darauf auf', async () => {
  const env = { DB: d1() }, h = createHash('sha256').update(ID).digest('hex');
  env.DB.db.exec('CREATE TABLE acct (id TEXT PRIMARY KEY, dev TEXT NOT NULL, made TEXT NOT NULL, seen TEXT NOT NULL, n INTEGER NOT NULL, k INTEGER NOT NULL) WITHOUT ROWID; CREATE TABLE snap (id TEXT NOT NULL, slot TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (id, slot))');
  env.DB.db.prepare('INSERT INTO acct VALUES (?, ?, ?, ?, 4, 5)').run(h, DEV, '2026-11-28', '2026-11-28');
  env.DB.db.prepare('INSERT INTO snap VALUES (?, ?, ?)').run(h, '2026-11-28.00005', data('a'));
  env.DB.db.exec('ALTER TABLE acct ADD COLUMN rev INTEGER NOT NULL DEFAULT 0');
  assert.deepEqual(await post(env, '/head', { id: ID, dev: DEV }), { status: 200, ok: true, rev: 0, mine: true });
  await at('2026-11-29T12:00:00Z', async () => assert.equal((await save(env, { base: 0, data: data('b') })).rev, 1));
  assert.equal((await post(env, '/load', { id: ID })).list.length, 2);
});

await t('Ältere App-Version (ohne base): ein Gerät zur Zeit, das zweite bekommt MOVED, bis es übernimmt', async () => {
  const env = { DB: d1() };
  await save(env, { start: 1, data: data('a') });
  const m = await save(env, { dev: DEV2, data: data('b') });
  assert.equal(m.status, 409);
  assert.equal(m.code, 'MOVED');
  assert.equal((await post(env, '/touch', { id: ID, dev: DEV2 })).code, 'MOVED');
  assert.equal((await save(env, { dev: DEV2, data: data('b'), start: 1 })).ok, true);
  assert.equal((await save(env, { data: data('c') })).code, 'MOVED');
  const l = await post(env, '/load', { id: ID });
  assert.deepEqual(l.list.map((s) => s.data), [data('b'), data('a')], 'Übernehmen legt einen neuen Stand an und überschreibt den alten nicht');
});

await t('slot: 1 sichert als eigenen Stand statt den von heute zu überschreiben, ohne das Gerät zu wechseln', async () => {
  const env = { DB: d1() };
  await save(env, { start: 1, data: data('a') });
  await save(env, { slot: 1, data: data('b') });
  await save(env, { data: data('c') });
  assert.deepEqual((await post(env, '/load', { id: ID })).list.map((s) => s.data), [data('c'), data('a')]);
  assert.equal((await save(env, { slot: 1, dev: DEV2 })).code, 'MOVED');
});

await t('Nur die letzten fünf Stände bleiben, neuester zuerst; Tag nach deutscher Zeit', async () => {
  const env = { DB: d1() };
  await at('2026-11-28T23:30:00Z', () => save(env, { start: 1, data: data('0') })); // in Deutschland schon der 29.
  for (let i = 1; i <= 6; i++) await at(`2026-12-0${i}T12:00:00Z`, () => save(env, { data: data(String(i)) }));
  const l = await post(env, '/load', { id: ID });
  assert.deepEqual(l.list.map((s) => s.data[0]), ['6', '5', '4', '3', '2']);
  assert.deepEqual(l.list.map((s) => s.day), ['2026-12-06', '2026-12-05', '2026-12-04', '2026-12-03', '2026-12-02']);
  const e2 = { DB: d1() };
  assert.equal((await at('2026-11-28T23:30:00Z', () => save(e2, { start: 1 }))).day, '2026-11-29');
  assert.equal((await at('2026-07-01T22:30:00Z', () => save(e2, { start: 1 }))).day, '2026-07-02', 'Sommerzeit');
});

await t('Getrennte Einträge: fremde Kennung sieht und löscht nichts', async () => {
  const env = { DB: d1() };
  await save(env, { start: 1, data: data('a') });
  await save(env, { id: ID2, dev: DEV2, start: 1, data: data('b') });
  assert.deepEqual((await post(env, '/load', { id: ID2 })).list.map((s) => s.data), [data('b')]);
  await post(env, '/delete', { id: ID2 });
  assert.equal((await post(env, '/load', { id: ID2 })).code, 'GONE');
  assert.equal((await post(env, '/load', { id: ID })).list.length, 1);
});

await t('Löschen entfernt alles, auch mehrfach; danach legt ein Gerät nicht still neu an', async () => {
  const env = { DB: d1() };
  await save(env, { start: 1 });
  assert.equal((await post(env, '/delete', { id: ID })).ok, true);
  assert.equal((await post(env, '/delete', { id: ID })).ok, true);
  assert.equal((await save(env)).code, 'GONE');
  assert.deepEqual([rows(env, 'SELECT * FROM acct'), rows(env, 'SELECT * FROM snap')], [[], []]);
});

await t('Löschen genau zwischen Prüfen und Schreiben: es wird nichts wieder angelegt', async () => {
  const good = d1(), env = { DB: good };
  await save(env, { start: 1 });
  let once = true;
  const racy = { DB: { ...good, batch: async (l) => {
    if (once) { once = false; good.db.exec('DELETE FROM snap'); good.db.exec('DELETE FROM acct'); }
    return good.batch(l);
  } } };
  assert.equal((await save(racy)).code, 'GONE');
  assert.deepEqual([rows(env, 'SELECT * FROM acct'), rows(env, 'SELECT * FROM snap')], [[], []]);
});

await t('Verfall: 180 Tage ohne Kontakt; Sichern, /touch und /load zählen als Kontakt', async () => {
  const env = { DB: d1() }, cron = (iso) => {
    let p;
    worker.scheduled({ scheduledTime: new RealDate(iso).getTime() }, env, { waitUntil: (x) => (p = x) });
    return p;
  };
  await cron('2026-01-01T03:17:00Z'); // leere Datenbank: kein Fehler
  await at('2026-01-01T12:00:00Z', () => save(env, { start: 1 }));
  await at('2026-01-01T12:00:00Z', () => save(env, { id: ID2, dev: DEV2, start: 1 }));
  env.DB.db.exec("UPDATE acct SET made = '2025-12-01'"); // schon länger dabei (sonst gilt die 30-Tage-Regel)
  await cron('2026-06-30T03:17:00Z'); // Tag 180
  assert.equal(rows(env, 'SELECT * FROM acct').length, 2);
  await at('2026-06-30T12:00:00Z', () => post(env, '/touch', { id: ID, dev: DEV }));
  await cron('2026-07-01T03:17:00Z'); // Tag 181
  assert.equal(rows(env, 'SELECT * FROM acct').length, 1);
  assert.equal(rows(env, 'SELECT * FROM snap').length, 1);
  await at('2026-12-01T12:00:00Z', () => post(env, '/load', { id: ID }));
  await cron('2027-05-01T03:17:00Z');
  assert.equal(rows(env, 'SELECT * FROM acct').length, 1);
  await cron('2027-12-01T03:17:00Z');
  assert.deepEqual([rows(env, 'SELECT * FROM acct'), rows(env, 'SELECT * FROM snap')], [[], []]);
});

await t('Grenzen: 300 Sicherungen am Tag und Eintrag', async () => {
  const env = { DB: d1() };
  await at('2026-11-28T12:00:00Z', async () => {
    await save(env, { start: 1 });
    for (let i = 1; i < 300; i++) assert.equal((await save(env)).ok, true);
    const r = await save(env);
    assert.equal(r.status, 429);
    assert.equal((await save(env, { start: 1 })).code, 'LIMIT', 'auch mit start');
  });
  await at('2026-11-29T12:00:00Z', async () => assert.equal((await save(env)).ok, true));
  await at('2026-11-30T09:00:00Z', () => post(env, '/touch', { id: ID, dev: DEV })); // ein Lebenszeichen setzt den Zähler nicht fälschlich fort
  assert.equal(rows(env, 'SELECT n FROM acct')[0].n, 0);
});

const neu = async (env, i, ip, o = {}) => {
  const r = await raw(env, '/save', { body: JSON.stringify({ id: String(i).padStart(24, 'N'), dev: DEV, data: data('x'), start: 1, ...o }), headers: ip ? { 'CF-Connecting-IP': ip } : {} });
  return { status: r.status, ...(await r.json()) };
};
await t('Spam: höchstens 150 neue pro Netz und Tag; andere Netze und bestehende Einträge merken nichts', async () => {
  const env = { DB: d1() };
  await at('2026-12-01T12:00:00Z', async () => {
    for (let i = 0; i < 150; i++) assert.equal((await neu(env, i, '203.0.113.7')).ok, true);
    const r = await neu(env, 'zuviel', '203.0.113.7');
    assert.deepEqual([r.status, r.code], [429, 'LIMIT']);
    assert.equal((await neu(env, 'anders', '198.51.100.9')).ok, true, 'anderes Netz');
    assert.equal((await neu(env, 5, '203.0.113.7', { start: undefined, base: 1 })).ok, true, 'bestehender Eintrag aus dem vollen Netz');
    await post(env, '/delete', { id: String(5).padStart(24, 'N') });
    assert.equal((await neu(env, 'nochmal', '203.0.113.7')).code, 'LIMIT', 'Löschen gibt keinen Platz im Netz frei');
  });
  await at('2026-12-02T12:00:00Z', async () => assert.equal((await neu(env, 'morgen', '203.0.113.7')).ok, true));
  // IPv6: ein Anschluss = ein /64
  const e6 = { DB: d1() };
  for (let i = 0; i < 150; i++) await neu(e6, i, '2001:db8:1:2:' + i.toString(16) + '::1');
  assert.equal((await neu(e6, 'x', '2001:db8:1:2:ffff::9')).code, 'LIMIT');
  assert.equal((await neu(e6, 'y', '2001:db8:1:3::1')).ok, true);
});

await t('Spam: 2000 neue pro Tag, 10000 insgesamt, volle Datenbank; bestehende sichern weiter', async () => {
  const env = { DB: d1() }, set = (q) => env.DB.db.exec(q);
  await at('2026-12-01T12:00:00Z', async () => {
    await save(env, { start: 1 });
    set("UPDATE meta SET n = 2000 WHERE name = 'new'");
    const r = await neu(env, 1, '203.0.113.7');
    assert.deepEqual([r.status, r.code], [507, 'FULL']);
    assert.equal((await save(env)).ok, true);
  });
  await at('2026-12-02T12:00:00Z', async () => {
    assert.equal((await neu(env, 1, '203.0.113.7')).ok, true, 'nächster Tag');
    set("UPDATE meta SET total = 10000 WHERE name = 'new'");
    assert.equal((await neu(env, 2, '203.0.113.7')).code, 'FULL');
    assert.equal((await save(env)).ok, true);
    set("UPDATE meta SET total = 5 WHERE name = 'new'");
    const good = env.DB, big = { DB: { ...good, prepare: (q) => { const s = good.prepare(q); return /FROM meta/.test(q) ? { ...s, all: async () => ({ ...(await s.all()), meta: { size_after: 351e6 } }) } : s; } } };
    assert.equal((await neu(big, 3, '203.0.113.7')).code, 'FULL');
    assert.equal((await neu(env, 3, '203.0.113.7')).ok, true);
  });
});

await t('Datenbank sparsam: kein Durchzählen beim Anlegen, /head und /load schreiben höchstens einmal am Tag', async () => {
  const env = { DB: d1() };
  await at('2026-12-01T12:00:00Z', () => save(env, { start: 1 }));
  env.DB.sql.length = 0;
  await at('2026-12-02T12:00:00Z', async () => {
    await neu(env, 1, '203.0.113.7');
    assert.ok(!env.DB.sql.some((q) => /COUNT\(/.test(q)), 'kein COUNT');
    let writes = 0;
    const spy = { DB: { ...env.DB, prepare: (q) => { const s = env.DB.prepare(q); return /^UPDATE acct SET n = 0/.test(q) ? { bind: (...a) => ({ run: async () => { const r = await s.bind(...a).run(); writes += r.meta.changes; return r; } }) } : s; } } };
    for (let i = 0; i < 20; i++) { await post(spy, '/head', { id: ID, dev: DEV }); await post(spy, '/load', { id: ID }); await post(spy, '/touch', { id: ID, dev: DEV }); }
    assert.equal(writes, 1);
  });
});

await t('Zähler stimmt: anlegen +1, löschen −1 (auch doppelt), der nächtliche Lauf zählt nach und leert die Netz-Prüfwerte', async () => {
  const env = { DB: d1() }, total = () => rows(env, "SELECT total FROM meta WHERE name = 'new'")[0].total;
  for (let i = 0; i < 3; i++) await neu(env, i, '203.0.113.7');
  await neu(env, 0, '203.0.113.7', { start: 1 }); // gibt es schon
  assert.equal(total(), 3);
  await post(env, '/delete', { id: String(1).padStart(24, 'N') });
  await post(env, '/delete', { id: String(1).padStart(24, 'N') });
  assert.equal(total(), 2);
  env.DB.db.exec("UPDATE meta SET total = 77 WHERE name = 'new'");
  assert.equal(rows(env, 'SELECT * FROM net').length, 1);
  let p;
  worker.scheduled({ scheduledTime: Date.now() }, env, { waitUntil: (x) => (p = x) });
  await p;
  assert.equal(total(), 2);
  assert.deepEqual(rows(env, 'SELECT * FROM net'), []);
});

await t('Nur am Anlegetag benutzt: verfällt nach 30 Tagen, wer wiederkommt behält 180', async () => {
  const env = { DB: d1() }, cron = (iso) => { let p; worker.scheduled({ scheduledTime: new RealDate(iso).getTime() }, env, { waitUntil: (x) => (p = x) }); return p; };
  await at('2026-12-01T12:00:00Z', async () => { await save(env, { start: 1 }); await save(env, { id: ID2, dev: DEV2, start: 1 }); });
  await at('2026-12-02T12:00:00Z', () => post(env, '/head', { id: ID, dev: DEV }));
  await cron('2026-12-31T03:17:00Z');
  assert.equal(rows(env, 'SELECT * FROM acct').length, 2);
  await cron('2027-01-01T03:17:00Z');
  assert.equal(rows(env, 'SELECT * FROM acct').length, 1);
  assert.equal(rows(env, 'SELECT * FROM snap').length, 1);
  await cron('2027-05-31T03:17:00Z');
  assert.equal(rows(env, 'SELECT * FROM acct').length, 1);
  await cron('2027-06-01T03:17:00Z');
  assert.equal(rows(env, 'SELECT * FROM acct').length, 0);
});

await t('Bremse: pro Netz und pro Eintrag, 429 vor der Datenbank; fehlt oder streikt sie, läuft die Sicherung weiter', async () => {
  const seen = [], rl = (deny) => ({ limit: async ({ key }) => { seen.push(key); return { success: !deny }; } });
  const env = { DB: d1() };
  await save(env, { start: 1 });
  env.DB.sql.length = 0;
  for (const o of [{ RL_IP: rl(true) }, { RL_ID: rl(true) }]) {
    const r = await save({ ...env, ...o });
    assert.deepEqual([r.status, r.code], [429, 'BUSY']);
  }
  assert.deepEqual(env.DB.sql, []);
  await raw({ ...env, RL_IP: rl(false), RL_ID: rl(false) }, '/head', { body: JSON.stringify({ id: ID, dev: DEV }), headers: { 'CF-Connecting-IP': '2001:db8:aa:bb:cc::1' } });
  assert.deepEqual(seen.slice(-2), ['2001:db8:aa:bb', createHash('sha256').update(ID).digest('hex')]);
  assert.equal((await save({ ...env, RL_IP: { limit: async () => { throw new Error('gestört'); } } })).ok, true);
});

await t('Gespeichert wird nur Verschlüsseltes, der Hash der Kennung, Gerät und Tage: keine IP, keine Uhrzeit', async () => {
  const env = { DB: d1() };
  await raw(env, '/save', { body: JSON.stringify({ id: ID, dev: DEV, data: data('x'), start: 1, name: 'Max' }), headers: { 'CF-Connecting-IP': '203.0.113.7', 'User-Agent': 'Test' } });
  const a = rows(env, 'SELECT * FROM acct'), s = rows(env, 'SELECT * FROM snap');
  assert.deepEqual(Object.keys(a[0]), ['id', 'dev', 'made', 'seen', 'n', 'k', 'rev']);
  assert.deepEqual(Object.keys(s[0]), ['id', 'slot', 'data']);
  assert.equal(a[0].id, createHash('sha256').update(ID).digest('hex'));
  assert.match(a[0].seen, /^\d{4}-\d\d-\d\d$/);
  assert.match(s[0].slot, /^\d{4}-\d\d-\d\d\.\d{5}$/);
  assert.ok(!JSON.stringify([a, s]).includes(ID), 'die Kennung selbst steht nicht in der Datenbank');
  const alles = JSON.stringify([a, s, rows(env, 'SELECT * FROM meta'), rows(env, 'SELECT * FROM net')]);
  assert.ok(!alles.includes('203.0.113'), 'die IP-Adresse selbst steht nirgends');
  const net = rows(env, 'SELECT * FROM net');
  assert.match(net[0].h, /^[0-9a-f]{32}$/);
  assert.notEqual(net[0].h, createHash('sha256').update('203.0.113.7').digest('hex').slice(0, 32), 'kein einfacher Hash (der ließe sich durchprobieren)');
  const src = fs.readFileSync(path.join(dir, 'worker', 'backup-worker.js'), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(src, /User-Agent|console\.|req\.cf\b/i);
  // jeden Tag ein neuer Zufallswert, die alten Prüfwerte sind weg
  const e2 = { DB: d1() };
  await at('2026-12-01T12:00:00Z', () => neu(e2, 1, '203.0.113.7'));
  const h1 = rows(e2, 'SELECT h FROM net')[0].h;
  await at('2026-12-02T12:00:00Z', () => neu(e2, 2, '203.0.113.7'));
  assert.equal(rows(e2, 'SELECT h FROM net').length, 1);
  assert.notEqual(rows(e2, 'SELECT h FROM net')[0].h, h1);
});

await t('Datenbankfehler: 500 ohne Einzelheiten; Tabellen werden nur einmal angelegt', async () => {
  const env = { DB: { prepare: () => { throw new Error('geheim: D1 down'); } } };
  const r = await save(env, { start: 1 });
  assert.deepEqual([r.status, r.code, r.message], [500, 'ERR', 'Fehler im Sicherungs-Server.']);
  const e2 = { DB: d1() };
  for (let i = 0; i < 3; i++) await save(e2, { start: 1 });
  assert.equal(e2.DB.sql.filter((q) => /CREATE TABLE/.test(q)).length, 4);
});

console.log(`\n${n} Tests bestanden.`);

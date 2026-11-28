// backup-worker.js – automatische, verschlüsselte Sicherung (Cloudflare Worker „backup-worker“)
//
// Läuft unter https://backup-worker.maximilian-stapper.workers.dev, getrennt von den anderen drei Workern.
// Die App (cloud.js) verschlüsselt den Stand im Browser und schickt nur das Ergebnis. Der Schlüssel entsteht aus dem
// Wiederherstellungscode, der das Gerät nie verlässt. Dieser Worker kann also nichts davon lesen.
//
// ROUTEN (nur von OK_ORIGINS; POST-Body = JSON als text/plain, damit kein CORS-Vorabaufruf nötig ist)
//   GET  /ping                              {ok, db}: erreichbar? Datenbank verbunden?
//   POST /save   {id, dev, data, base|start, slot?}  Stand speichern, Antwort {rev, …}
//   POST /head   {id, dev}                  {rev, mine}: neueste Version, und kam sie von diesem Gerät?
//   POST /load   {id, n?}                   {rev, list: [{slot, day, data}]}, neuester Stand zuerst, höchstens n
//   POST /delete {id}                       alles löschen
//   id    = aus dem Code abgeleitet (24 Zeichen, wie ein Passwort für diesen Eintrag), gespeichert nur als SHA-256
//   base  = Version, auf der die Änderung aufbaut. Ist der Server schon weiter, kommt STALE: Das Gerät holt sich erst
//           den neuesten Stand. So können mehrere Geräte nacheinander denselben Eintrag nutzen, ohne Überschreiben
//   dev   = Zufallswert des Geräts (nur dafür, ob die neueste Version von ihm kam)
//   data  = verschlüsselter Stand (base64url), höchstens MAX Zeichen
//   start = 1: neu anlegen. Ohne start wird nie etwas angelegt (sonst GONE)
//   slot  = 1: eigener neuer Stand statt den von heute zu überschreiben (nach dem Laden eines anderen Stands)
//   App-Versionen vom 28.11.2026 schicken weder base noch fragen sie /head: Für sie gelten noch /touch und MOVED
//
// Aufbewahrt werden die letzten SLOTS Stände: einer pro Tag, nach start oder slot ein weiterer.
//
// EINRICHTEN (Cloudflare, einmalig)
//   1. D1-Datenbank „backup-db“ anlegen, Gerichtsstand EU.
//   2. Worker „backup-worker“ mit diesem Code, Logs (Observability) aus.
//   3. Bindung: D1-Datenbank als Variable DB.
//   4. Cron-Trigger: 17 3 * * *   (löscht einmal am Tag Verfallenes)
//   Die Tabellen legt der Worker beim ersten Aufruf selbst an. Am 2026-11-28 kam die Spalte rev dazu:
//   ALTER TABLE acct ADD COLUMN rev INTEGER NOT NULL DEFAULT 0
//
// DATENSCHUTZ: Gespeichert werden nur der verschlüsselte Stand, der SHA-256-Wert der Kennung, die Gerätekennung und
// Kalendertage (angelegt, zuletzt benutzt, Tag des Stands). Keine Uhrzeit, keine IP-Adresse, kein User-Agent, kein Name.
// Nichts loggen. Was hier geändert wird, gehört auch in privacy() in dialogs.js („Automatische Sicherung“).

const OK_ORIGINS = [
  'https://maximilian-stapper.github.io', // GitHub-Pages-Adresse
  // 'http://localhost:8765',             // nur zum lokalen Testen
];
const KEEP = 180; // Tage ohne Kontakt, danach wird gelöscht
const SLOTS = 5; // so viele Stände bleiben
const MAX = 40000; // Zeichen pro Stand
// Grenzen gegen Missbrauch: 2000 × 5 × 40 KB passen in die kostenlose Datenbank (500 MB)
const PER_DAY = 300; // Sicherungen pro Tag und Eintrag
const NEW_PER_DAY = 300; // neue Einträge pro Tag
const TOTAL = 2000; // Einträge insgesamt

const TABLES = [
  'CREATE TABLE IF NOT EXISTS acct (id TEXT PRIMARY KEY, dev TEXT NOT NULL, made TEXT NOT NULL, seen TEXT NOT NULL, n INTEGER NOT NULL, k INTEGER NOT NULL, rev INTEGER NOT NULL DEFAULT 0) WITHOUT ROWID',
  'CREATE TABLE IF NOT EXISTS snap (id TEXT NOT NULL, slot TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (id, slot))',
];
// Tabellen erst anlegen, wenn sie fehlen (erster Aufruf nach dem Einrichten); sonst kostet das keine Abfrage
async function withTables(db, f) {
  try {
    return await f();
  } catch (e) {
    if (!/no such table/i.test(String(e && e.message))) throw e;
    await db.batch(TABLES.map((q) => db.prepare(q)));
    return f();
  }
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const cors = {
      'Access-Control-Allow-Origin': OK_ORIGINS.includes(origin) ? origin : OK_ORIGINS[0],
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Max-Age': '600',
      Vary: 'Origin',
    };
    const reply = (status, o) =>
      new Response(JSON.stringify(o), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (!OK_ORIGINS.includes(origin)) return new Response('forbidden', { status: 403, headers: cors });

    const path = new URL(req.url).pathname;
    if (path === '/ping') return reply(200, { ok: !!env.DB, db: !!env.DB });
    if (!env.DB) return reply(500, { ok: false, code: 'DB', message: 'Dem Sicherungs-Server fehlt die Datenbank (Bindung DB).' });
    const route = { '/save': save, '/head': head, '/touch': touch, '/load': load, '/delete': remove }[path];
    if (req.method !== 'POST' || !route) return reply(404, { ok: false, code: 'ROUTE', message: 'Unbekannte Adresse.' });
    try {
      const b = await body(req);
      const id = await sha(b.id);
      return reply(200, { ok: true, ...(await withTables(env.DB, () => route(env.DB, id, b, berlin(new Date())))) });
    } catch (e) {
      if (e && e.code && STATUS[e.code]) return reply(STATUS[e.code], { ok: false, code: e.code, message: e.message });
      return reply(500, { ok: false, code: 'ERR', message: 'Fehler im Sicherungs-Server.' });
    }
  },

  // Cron, einmal am Tag: alles löschen, was KEEP Tage keinen Kontakt hatte
  async scheduled(ev, env, ctx) {
    if (env.DB) ctx.waitUntil(withTables(env.DB, () => expire(env.DB, new Date(ev.scheduledTime || Date.now()))));
  },
};

const STATUS = { INPUT: 400, GONE: 410, STALE: 409, MOVED: 409, LIMIT: 429, FULL: 507 };
const fail = (code, message) => Object.assign(new Error(message), { code });
const GONE = () => fail('GONE', 'Diese Sicherung gibt es auf dem Server nicht mehr.');
const STALE = () => fail('STALE', 'Auf dem Server liegt ein neuerer Stand.');
const MOVED = () => fail('MOVED', 'Gesichert wird inzwischen auf einem anderen Gerät.');

// ---------- Eingabe ----------
async function body(req) {
  const t = await req.text();
  if (t.length > MAX + 500) throw fail('INPUT', 'Zu viele Daten.');
  let b = null;
  try {
    b = JSON.parse(t);
  } catch (e) {}
  if (!b || typeof b.id !== 'string' || !/^[A-Za-z0-9_-]{24}$/.test(b.id)) throw fail('INPUT', 'Ungültige Anfrage.');
  return b;
}
const needDev = (b) => {
  if (typeof b.dev !== 'string' || !/^[A-Za-z0-9_-]{16}$/.test(b.dev)) throw fail('INPUT', 'Ungültige Anfrage.');
  return b.dev;
};
async function sha(s) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  return [...h].map((x) => x.toString(16).padStart(2, '0')).join('');
}
// Kalendertag in Deutschland
const berlin = (d) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const slotName = (day, k) => day + '.' + String(k).padStart(5, '0'); // k steigt nur, also sortiert der Name zeitlich

// ---------- Routen ----------
async function save(db, id, b, day) {
  const dev = needDev(b);
  if (typeof b.data !== 'string' || b.data.length < 40 || b.data.length > MAX || !/^[A-Za-z0-9_-]+$/.test(b.data)) throw fail('INPUT', 'Ungültige Anfrage.');
  const based = Number.isInteger(b.base) && !b.start;
  const a = await db.prepare('SELECT dev, seen, n, k, rev FROM acct WHERE id = ?').bind(id).first();
  if (!a) {
    if (!b.start) throw GONE();
    const c = await db.prepare('SELECT COUNT(*) AS n, SUM(made = ?) AS t FROM acct').bind(day).first();
    if (c.n >= TOTAL || (c.t || 0) >= NEW_PER_DAY) throw fail('FULL', 'Der Sicherungs-Server nimmt gerade keine neuen Sicherungen an. Bitte später nochmal versuchen.');
  } else {
    if (based && a.rev !== b.base) throw STALE();
    if (!based && !b.start && a.dev !== dev) throw MOVED();
    if (a.seen === day && a.n >= PER_DAY) throw fail('LIMIT', 'Heute wurde schon sehr oft gesichert. Morgen geht es weiter.');
  }
  const k = a ? a.k + (b.start || b.slot ? 1 : 0) : 1,
    rev = a ? a.rev + 1 : 1,
    slot = slotName(day, k);
  const [acct] = await db.batch([
    // Ohne start nur ändern, nie anlegen, und nur auf der Version, die eben gelesen wurde: Ein gleichzeitiges Löschen
    // oder Sichern gewinnt immer
    b.start
      ? db
          .prepare(
            'INSERT INTO acct (id, dev, made, seen, n, k, rev) VALUES (?, ?, ?, ?, 1, ?, ?) ON CONFLICT(id) DO UPDATE SET dev = excluded.dev, n = CASE WHEN seen = excluded.seen THEN n + 1 ELSE 1 END, seen = excluded.seen, k = excluded.k, rev = excluded.rev',
          )
          .bind(id, dev, day, day, k, rev)
      : db.prepare('UPDATE acct SET dev = ?, n = CASE WHEN seen = ? THEN n + 1 ELSE 1 END, seen = ?, k = ?, rev = ? WHERE id = ? AND rev = ?').bind(dev, day, day, k, rev, id, rev - 1),
    db
      .prepare(
        'INSERT INTO snap (id, slot, data) SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM acct WHERE id = ? AND dev = ? AND rev = ?) ON CONFLICT(id, slot) DO UPDATE SET data = excluded.data',
      )
      .bind(id, slot, b.data, id, dev, rev),
    db.prepare('DELETE FROM snap WHERE id = ? AND slot NOT IN (SELECT slot FROM snap WHERE id = ? ORDER BY slot DESC LIMIT ?)').bind(id, id, SLOTS),
  ]);
  if (acct && acct.meta && acct.meta.changes === 0) throw (await db.prepare('SELECT 1 AS x FROM acct WHERE id = ?').bind(id).first()) ? STALE() : GONE();
  return { day, slot, rev };
}

// Kontakt vermerken (schiebt den Verfall hinaus), ohne die Sicherungen des Tages mitzuzählen
const seen = (db, id, day) => db.prepare('UPDATE acct SET n = CASE WHEN seen = ? THEN n ELSE 0 END, seen = ? WHERE id = ?').bind(day, day, id).run();

// Beim Öffnen: Gibt es etwas Neueres?
async function head(db, id, b, day) {
  const dev = needDev(b);
  const a = await db.prepare('SELECT dev, rev FROM acct WHERE id = ?').bind(id).first();
  if (!a) throw GONE();
  await seen(db, id, day);
  return { rev: a.rev, mine: a.dev === dev };
}

// nur noch für App-Versionen vom 28.11.2026
async function touch(db, id, b, day) {
  const dev = needDev(b);
  const a = await db.prepare('SELECT dev FROM acct WHERE id = ?').bind(id).first();
  if (!a) throw GONE();
  if (a.dev !== dev) throw MOVED();
  await seen(db, id, day);
  return { day };
}

async function load(db, id, b, day) {
  const n = Number.isInteger(b.n) && b.n > 0 ? Math.min(b.n, SLOTS) : SLOTS;
  // Beides in einer Transaktion, damit Version und Stand zusammenpassen
  const [a, s] = await db.batch([
    db.prepare('SELECT rev FROM acct WHERE id = ?').bind(id),
    db.prepare('SELECT slot, data FROM snap WHERE id = ? ORDER BY slot DESC LIMIT ?').bind(id, n),
  ]);
  if (!a.results.length || !s.results.length) throw GONE();
  await seen(db, id, day);
  return { rev: a.results[0].rev, list: s.results.map((r) => ({ slot: r.slot, day: r.slot.slice(0, 10), data: r.data })) };
}

async function remove(db, id) {
  await db.batch([db.prepare('DELETE FROM snap WHERE id = ?').bind(id), db.prepare('DELETE FROM acct WHERE id = ?').bind(id)]);
  return {};
}

async function expire(db, now) {
  const old = berlin(new Date(now.getTime() - KEEP * 864e5));
  await db.batch([
    db.prepare('DELETE FROM snap WHERE id IN (SELECT id FROM acct WHERE seen < ?)').bind(old),
    db.prepare('DELETE FROM acct WHERE seen < ?').bind(old),
  ]);
}

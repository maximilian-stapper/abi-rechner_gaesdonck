// Prüft untis-worker.js und die Zusammenarbeit mit untis.js, ohne Netzwerk:
//   node tests/untis-worker.test.mjs
// Der Worker läuft hier lokal in Node. Die Anfragen kommen mit dem Origin der GitHub-Pages-Seite,
// WebUntis (Untis-Mobile-Schnittstelle jsonrpc_intern.do) ist durch eine Attrappe ersetzt, deren Antworten
// den echten Feldnamen folgen (am 8.12.2026 mit einem Schülerkonto geprüft).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = path.join(dir, 'tests', '.worker-copy.mjs');
fs.copyFileSync(path.join(dir, 'worker', 'untis-worker.js'), tmp); // .js ohne package.json gilt nicht als ES-Modul
const worker = (await import(pathToFileURL(tmp).href)).default;
fs.unlinkSync(tmp);

const PAGES = 'https://maximilian-stapper.github.io';
const W = 'https://untis-worker.maximilian-stapper.workers.dev';
const G = '/gaesdonck.webuntis.com/WebUntis';
let calls = [];
let upstream = async () => new Response('{}', { status: 200 });
globalThis.fetch = async (url, init) => { calls.push({ url: String(url), init }); return upstream(url, init); };
const ask = (p, o = {}) =>
  worker.fetch(new Request(W + p, { method: o.method || 'GET', headers: { ...(o.origin === null ? {} : { Origin: o.origin || PAGES }), ...(o.headers || {}) }, body: o.body }));
let n = 0;
const t = async (name, f) => { await f(); n++; console.log('ok  ' + name); };

await t('Preflight von GitHub Pages: 204, Origin erlaubt, Cookie-, Authorization- und Content-Type-Header erlaubt', async () => {
  const r = await ask(G + '/jsonrpc.do', { method: 'OPTIONS' });
  assert.equal(r.status, 204);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), PAGES);
  assert.match(r.headers.get('Access-Control-Allow-Headers'), /X-Untis-Cookie/);
  assert.match(r.headers.get('Access-Control-Allow-Headers'), /Authorization/);
  assert.match(r.headers.get('Access-Control-Allow-Headers'), /Content-Type/);
  assert.match(r.headers.get('Access-Control-Expose-Headers'), /X-Untis-Cookie/);
});
await t('Preflight von fremder Seite: Antwort nennt NICHT deren Origin (Browser blockt)', async () => {
  const r = await ask(G + '/', { method: 'OPTIONS', origin: 'https://evil.example' });
  assert.notEqual(r.headers.get('Access-Control-Allow-Origin'), 'https://evil.example');
});
await t('/ping von GitHub Pages: 200 ok', async () => {
  const r = await ask('/ping');
  assert.equal(r.status, 200);
  assert.equal(await r.text(), 'ok');
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), PAGES);
});
await t('/ping, /login und Weiterleitung von fremdem Origin oder ohne Origin: 403, kein Aufruf nach außen', async () => {
  calls = [];
  for (const o of ['https://evil.example', null, 'http://maximilian-stapper.github.io', 'https://maximilian-stapper.github.io.evil.example']) {
    for (const p of ['/ping', '/login', G + '/jsonrpc.do']) assert.equal((await ask(p, { origin: o, method: p === '/login' ? 'POST' : 'GET', body: p === '/login' ? '{}' : undefined })).status, 403, String(o) + ' ' + p);
  }
  assert.equal(calls.length, 0);
});
await t('Nur gaesdonck.webuntis.com/WebUntis als Ziel', async () => {
  calls = [];
  for (const p of ['/evil.com/WebUntis/', '/xyz.webuntis.com/WebUntis/', '/gaesdonck.webuntis.com.evil.com/WebUntis/', '/gaesdonck.webuntis.com@evil.com/WebUntis/', '/gaesdonck.webuntis.com/admin', '/localhost/', '/'])
    assert.equal((await ask(p)).status, 400, p);
  assert.equal(calls.length, 0);
});
await t('POST: Ziel-URL, Query, Body, Cookie und Authorization werden weitergereicht, Set-Cookie kommt als X-Untis-Cookie zurück', async () => {
  calls = [];
  upstream = async () => {
    const h = new Headers({ 'Content-Type': 'application/json' });
    h.append('Set-Cookie', 'JSESSIONID=abc123; Path=/WebUntis; HttpOnly; Secure');
    h.append('Set-Cookie', 'schoolname="_bWVpbmU="; Path=/WebUntis');
    return new Response('{"result":{"personId":7}}', { status: 200, headers: h });
  };
  const r = await ask(G + '/jsonrpc.do?school=gaesdonck', { method: 'POST', body: '{"id":"abi"}', headers: { 'Content-Type': 'application/json', 'X-Untis-Cookie': 'a=1; b=2', Authorization: 'Bearer xyz' } });
  assert.equal(r.status, 200);
  assert.equal(calls[0].url, 'https://gaesdonck.webuntis.com/WebUntis/jsonrpc.do?school=gaesdonck');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.body, '{"id":"abi"}');
  assert.equal(calls[0].init.headers.get('Cookie'), 'a=1; b=2');
  assert.equal(calls[0].init.headers.get('Authorization'), 'Bearer xyz');
  assert.equal(r.headers.get('X-Untis-Cookie'), 'JSESSIONID=abc123; schoolname="_bWVpbmU="');
  assert.equal((await r.json()).result.personId, 7);
});
await t('Untis nicht erreichbar: 502 mit CORS-Header (statt CORS-Fehler im Browser)', async () => {
  upstream = async () => { throw new TypeError('network'); };
  const r = await ask(G + '/jsonrpc.do');
  assert.equal(r.status, 502);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), PAGES);
});

await t('/login gibt es nicht mehr: 400, kein Aufruf nach außen, kein Passwort geht weiter', async () => {
  calls = [];
  const r = await ask('/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'a@b.de', password: 'geheim' }) });
  assert.equal(r.status, 400);
  assert.equal(calls.length, 0);
});

// ---------- Attrappe: Untis von Gaesdonck (Untis Mobile, jsonrpc_intern.do) ----------
const day = (off) => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + off); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const USER = 'MustMax20090101', KEY = 'JBSWY3DPEHPK3PXP';
let hwBroken = false;
const posted = [];
const md = {
  subjects: [{ id: 1, name: 'M-GK1', longName: 'Mathematik' }, { id: 2, name: 'Ph-LK1', longName: 'Physik' }, { id: 3, name: 'Rk', longName: 'Religion' }],
  rooms: [{ id: 7, name: '204' }, { id: 8, name: '105' }], klassen: [{ id: 9, name: '12' }], teachers: [],
};
const P = (id, date, s, e, sub, extra = {}) => ({ id, lessonId: 100 + sub, startDateTime: date + 'T' + s + 'Z', endDateTime: date + 'T' + e + 'Z', elements: [{ type: 'CLASS', id: 9, orgId: 0 }, { type: 'SUBJECT', id: sub, orgId: 0 }, { type: 'ROOM', id: 7, orgId: 0 }], is: ['REGULAR'], text: { lesson: '', substitution: '', info: '' }, ...extra });
const js = (o) => new Response(JSON.stringify(o), { status: 200, headers: { 'Content-Type': 'application/json' } });
const world = async (url, init = {}) => {
  const u = new URL(url);
  if (u.hostname !== 'gaesdonck.webuntis.com' || u.pathname !== '/WebUntis/jsonrpc_intern.do') throw new Error('Unerwarteter Aufruf: ' + url);
  assert.equal(u.searchParams.get('school'), 'gaesdonck');
  const b = JSON.parse(init.body), m = b.method, a = b.params[0].auth;
  assert.equal(u.searchParams.get('m'), m);
  posted.push(init.body);
  // Anmeldung wie bei Untis: Benutzer + Einmalcode aus dem Schlüssel (±30 s)
  const okOtp = [-30000, 0, 30000].map((d) => a.clientTime + d);
  const good = a.user === USER && (await Promise.all(okOtp.map((x) => UM.totp(KEY, x)))).includes(a.otp);
  if (!good) return js({ id: b.id, error: { code: -8504, message: 'invalid user name and/or password' } });
  if (m === 'getUserData2017') return js({ result: { userData: { elemType: 'STUDENT', elemId: 42, displayName: 'Max Muster' }, masterData: md } });
  if (m === 'getTimetable2017') {
    const p = b.params[0];
    assert.equal(p.id, 42); assert.equal(p.type, 'STUDENT');
    assert.equal(p.startDate, day(0)); assert.equal(p.endDate, day(27));
    return js({ result: { timetable: { periods: [
      P(1, day(0), '08:00', '08:45', 1), P(2, day(0), '08:50', '09:35', 1),
      P(3, day(1), '09:55', '10:40', 2, { is: ['CANCELLED'] }),
      P(4, day(2), '07:00', '07:45', 3, { elements: [{ type: 'SUBJECT', id: 3, orgId: 0 }, { type: 'ROOM', id: 7, orgId: 8 }], text: { substitution: 'Raumänderung' } }),
      P(5, day(3), '08:00', '09:35', 1, { is: ['EXAM', 'REGULAR'] }),
    ] }, masterData: md } });
  }
  if (m === 'getHomeWork2017') {
    if (hwBroken) return js({ error: { code: -1, message: 'kaputt' } });
    return js({ result: { homeWorks: [{ id: 9, lessonId: 101, startDate: day(0), endDate: day(3), text: 'S. 45 Nr. 3 <b>a</b>', remark: '', completed: false }], lessonsById: { 101: { id: 101, subjectId: 1, klassenIds: [9], teacherIds: [] } } } });
  }
  return js({ error: { code: -32601, message: 'unknown method' } });
};

// untis.js und untis-mobile.js im Browser-Nachbau laden
const store = {}, sess = { 'abirechner.gaesdonck.v1.untis.sess': '{"jar":{"JSESSIONID":"alt"}}' };
const mkStore = (o) => ({ getItem: (k) => o[k] ?? null, setItem: (k, v) => (o[k] = String(v)), removeItem: (k) => delete o[k] });
const ctx = { URL, URLSearchParams, crypto: globalThis.crypto, localStorage: mkStore(store), sessionStorage: mkStore(sess), console, fetch: null };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(dir, 'constants.js'), 'utf8').replace(/^let st = load\(\)[\s\S]*?step = 1;$/m, 'let st = null, W = null, tab = "ov", step = 1;') + '\n' + fs.readFileSync(path.join(dir, 'untis.js'), 'utf8') + '\n' + fs.readFileSync(path.join(dir, 'untis-mobile.js'), 'utf8') + '\n;this.Untis = Untis; this.UM = UntisMobile;', ctx);
const Untis = ctx.Untis, UM = ctx.UM;
globalThis.fetch = (url, init) => world(url, init);

// ---------- Ganze Kette: untis.js → untis-mobile.js → Worker → Untis-Attrappe ----------
// Browser-Fetch → Worker (mit Origin der GitHub-Pages-Seite)
ctx.fetch = (url, init = {}) => worker.fetch(new Request(url, { ...init, headers: { ...(init.headers || {}), Origin: PAGES } }));
const auth = { user: USER, key: KEY };

await t('Alte Microsoft-Sitzung wird beim Laden aus dem sessionStorage geräumt', async () => {
  assert.deepEqual(Object.keys(sess), []);
});
await t('Feste Adressen: Server, Schule, Worker und Quelle stehen fest; Zugangsdaten werden nicht gespeichert', async () => {
  const c = Untis.configure({ url: 'https://xyz.webuntis.com/WebUntis/?school=andere', proxy: 'https://evil.example', server: 'x', email: 'a@b.de', user: USER, key: KEY, pass: 'x' });
  assert.equal(c.server, 'gaesdonck.webuntis.com'); assert.equal(c.school, 'gaesdonck'); assert.equal(c.proxy, W);
  assert.equal(c.provider, 'mobile');
  assert.equal(c.email, undefined); assert.equal(c.user, undefined); assert.equal(c.key, undefined);
});
await t('Untis.sync mit dem QR-Schlüssel: Stundenplan (4 Wochen) und Hausaufgaben über den Worker', async () => {
  posted.length = 0;
  const r = await Untis.sync({ provider: 'mobile', auth });
  assert.equal(r.lessons, 5); assert.equal(r.homework, 1); assert.deepEqual(Array.from(r.warn), []);
  assert.deepEqual(posted.map((b) => JSON.parse(b).method), ['getUserData2017', 'getTimetable2017', 'getHomeWork2017']);
  const mon = Untis.util.mon(Untis.util.today()), d = Untis.day(mon);
  assert.equal(d[0].sub, 'ma'); assert.equal(d[0].start, '08:00'); assert.equal(d[0].end, '08:45'); assert.equal(d[0].room, '204'); assert.equal(d[0].cls, '12');
  assert.equal(Untis.day(mon, { merge: 10 }).length, 1);
  assert.equal(Untis.day(Untis.util.add(mon, 1))[0].status, 'cancelled');
  const ch = Untis.day(Untis.util.add(mon, 2))[0];
  assert.equal(ch.status, 'changed'); assert.equal(ch.note, 'Raumänderung'); assert.match(ch.raw, /room:changed/);
  assert.equal(Untis.day(Untis.util.add(mon, 3))[0].status, 'exam');
  const h = Untis.homework()[0];
  assert.equal(h.sub, 'ma'); assert.equal(h.due, day(3)); assert.equal(h.id, 'u9');
  assert.equal(h.text, 'S. 45 Nr. 3 <b>a</b>'); // Rohtext, die Oberfläche maskiert ihn mit esc()
  assert.deepEqual(Array.from(Untis.unmapped()), ['Rk']);
});
await t('Der Schlüssel verlässt das Gerät nie: nur Benutzer und 6-stelliger Einmalcode gehen raus, gespeichert wird er in untis.js nicht', async () => {
  assert.ok(posted.length >= 3);
  for (const b of posted) {
    assert.ok(!b.includes(KEY), 'Schlüssel im Anfragetext');
    assert.match(JSON.parse(b).params[0].auth.otp, /^\d{6}$/);
  }
  assert.ok(!JSON.stringify(store).includes(KEY), 'Schlüssel im Speicher von untis.js');
});
await t('Falscher Schlüssel: Fehler AUTH mit Hinweis auf Schlüssel und Uhrzeit, Daten bleiben', async () => {
  await assert.rejects(Untis.sync({ provider: 'mobile', auth: { user: USER, key: 'AAAAAAAAAAAAAAAA' } }), (e) => e.code === 'AUTH' && /Schlüssel/.test(e.message) && /Uhrzeit/.test(e.message));
  assert.equal(Untis.status().lessons, 5);
});
await t('Ohne Schlüssel: Fehler CONFIG, kein Aufruf', async () => {
  posted.length = 0;
  await assert.rejects(Untis.sync({ provider: 'mobile' }), (e) => e.code === 'CONFIG');
  assert.equal(posted.length, 0);
});
await t('Hausaufgaben gestört: Stundenplan kommt trotzdem, Hinweis in warn', async () => {
  hwBroken = true;
  const r = await Untis.sync({ provider: 'mobile', auth });
  hwBroken = false;
  assert.equal(r.lessons, 5); assert.equal(r.warn.length, 1); assert.match(r.warn[0], /Hausaufgaben/);
});
await t('Fach zuordnen: Rk → re', async () => {
  Untis.configure({ subjectMap: { Rk: 're' } });
  assert.equal(Untis.unmapped().length, 0);
});
await t('Backup ohne Zugangsdaten; alte Sicherung mit Microsoft-E-Mail wird auf den QR-Weg umgestellt', async () => {
  const b = JSON.stringify(Untis.backup());
  assert.ok(!b.includes(KEY)); assert.ok(!b.includes(USER));
  const old = JSON.parse(b);
  Object.assign(old.cfg, { provider: 'ms', email: 'a@b.de', user: 'x' });
  assert.equal(Untis.restore(old), true);
  const c = Untis.configure();
  assert.equal(c.provider, 'mobile'); assert.equal(c.email, undefined); assert.equal(c.user, undefined);
  assert.equal(Untis.status().lessons, 5);
});
// ---------- Bremse ----------
{
  const seen = [], rl = (name, deny) => ({ limit: async ({ key }) => { seen.push(name + ':' + key); return { success: !deny }; } });
  const go = (p, o, env) => worker.fetch(new Request(W + p, { method: o.method || 'POST', headers: { Origin: PAGES, 'CF-Connecting-IP': '203.0.113.7', ...(o.headers || {}) }, body: o.body }), env);
  globalThis.fetch = async (url, init) => { calls.push({ url: String(url), init }); return new Response('{}', { status: 200 }); };
  await t('Bremse: auch Untis-Anmeldungen mit Passwort über die Weiterleitung, normale Abfragen nicht', async () => {
    const env = { RL_IP: rl('i'), RL_MAIL: rl('m', true), RL_LOGIN: rl('l') };
    calls = [];
    for (const [p, body] of [
      [G + '/jsonrpc.do?school=gaesdonck', JSON.stringify({ method: 'authenticate', params: { user: 'max', password: 'x' } })],
      [G + '/jsonrpc.do?school=gaesdonck', '{"method":"\\u0061uthenticate","params":{"user":"max"}}'],
      [G + '/jsonrpc.do?school=gaesdonck', JSON.stringify([{ method: 'x' }, { method: 'authenticate', params: { user: 'max' } }])],
      [G + '/j_spring_security_check', 'j_username=max&j_password=x'],
    ]) assert.equal((await go(p, { body }, env)).status, 429, body);
    assert.equal(calls.length, 0);
    assert.equal((await go(G + '/jsonrpc.do?school=gaesdonck', { body: JSON.stringify({ method: 'getTimetable' }) }, env)).status, 200);
    assert.equal((await go(G + '/api/x', { method: 'GET' }, env)).status, 200);
    // Untis Mobile (Einmalcode statt Passwort) läuft nicht durch die Passwort-Bremse
    assert.equal((await go(G + '/jsonrpc_intern.do?m=getTimetable2017&school=gaesdonck&v=i2.2', { body: JSON.stringify({ method: 'getTimetable2017', params: [{ auth: { user: 'max', otp: '123456' } }] }) }, env)).status, 200);
  });
  await t('Nur GET und POST, große Anfragen abgewiesen; ohne oder mit gestörter Bremse läuft alles', async () => {
    calls = [];
    assert.equal((await go(G + '/api/x', { method: 'DELETE' }, {})).status, 405);
    assert.equal((await go(G + '/api/x', { body: 'x'.repeat(100001) }, {})).status, 413);
    assert.equal(calls.length, 0);
    assert.equal((await go(G + '/api/x', { method: 'GET' }, { RL_IP: { limit: async () => { throw new Error('gestört'); } } })).status, 200);
  });
}

console.log('\n' + n + ' Tests bestanden');

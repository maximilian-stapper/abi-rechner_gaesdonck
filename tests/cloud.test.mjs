// Prüft die automatische Sicherung der App (cloud.js) zusammen mit dem echten Worker, ohne Netzwerk:
//   node tests/cloud.test.mjs        (braucht Node 22.5 oder neuer, wegen node:sqlite)
// Code und Prüfsumme, Verschlüsselung, was hochgeladen wird (nichts aus Untis, nie der Code), wann hochgeladen wird,
// Gerätewechsel, Ausschalten ohne Netz, Wiederherstellen. Oberfläche (Dialog) siehe Vorschau im Browser.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { webcrypto } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
const tmp = path.join(dir, 'tests', '.cloud-worker-copy.mjs');
fs.writeFileSync(tmp, file('worker/backup-worker.js'));
const worker = (await import(pathToFileURL(tmp).href)).default;
fs.unlinkSync(tmp);

let n = 0;
const t = async (name, f) => { await f(); n++; console.log('ok  ' + name); };
const PAGES = 'https://maximilian-stapper.github.io';

function d1() {
  const db = new DatabaseSync(':memory:');
  const stmt = (q, args = []) => ({
    bind: (...a) => stmt(q, a),
    async first() { return db.prepare(q).get(...args) || null; },
    async all() { return { results: db.prepare(q).all(...args) }; },
    async run() { return /^SELECT/.test(q) ? { results: db.prepare(q).all(...args), meta: { changes: 0 } } : { results: [], meta: { changes: Number(db.prepare(q).run(...args).changes) } }; },
  });
  return { db, prepare: (q) => stmt(q), async batch(l) { const out = []; for (const s of l) out.push(await s.run()); return out; } };
}
const server = () => ({ env: { DB: d1() }, calls: [], down: false, deaf: false }); // deaf: Anfrage kommt an, die Antwort nicht

const STAND = () => ({ v: 1, y: 2028, cells: { de: ['S', 'S', 'S', 'S'], ma: ['LK', 'LK', 'LK', 'LK'], ku: ['', '', '', ''] }, af: { ma: 1 }, sp: {}, pf: {}, g: { 'ma.0': { m: [{ n: 13, w: 1 }], s: [12], f: 13 }, 'de.0': { m: [], s: [], f: null } }, x: {} });

// Ein Gerät: echte state.js-Rolle (save), echtes untis.js, echtes cloud.js
function device(srv, o = {}) {
  const store = new Map(o.store || []), timers = [], on = {}, docOn = {};
  let online = true, clock = o.now || Date.now();
  class Clock extends Date { constructor(...a) { super(...(a.length ? a : [clock])); } static now() { return clock; } }
  const storage = (m) => ({ getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) });
  const ctx = {
    console, crypto: webcrypto, TextEncoder, TextDecoder, btoa, atob, URL, Date: Clock,
    localStorage: storage(store), sessionStorage: storage(new Map()),
    location: { protocol: 'https:', hostname: 'maximilian-stapper.github.io' },
    navigator: {}, confirm: () => o.confirm !== false,
    setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; },
    clearTimeout: (i) => { if (i) timers[i - 1] = null; },
    addEventListener: (e, f) => (on[e] = f),
    document: { querySelector: () => null, getElementById: () => null, addEventListener: (e, f) => (docOn[e] = f), visibilityState: 'visible' },
    render() {}, migrate: (s) => s, esc: String,
    fetch: async (url, init) => {
      srv.calls.push({ url, body: init.body, init });
      if (srv.down) throw new TypeError('offline');
      const r = await worker.fetch(new Request(url, { method: init.method, body: init.body, headers: { Origin: PAGES } }), srv.env);
      if (srv.deaf) throw new TypeError('Seite geschlossen');
      return r;
    },
  };
  vm.createContext(ctx);
  vm.runInContext("const K='abi'; let st=" + (o.pre ? JSON.stringify(STAND()) : 'null') + ", W=null, tab='ov', step=0;", ctx); // pre: beim Öffnen schon eingerichtet
  vm.runInContext(file('untis.js') + ';this.U=Untis', ctx);
  vm.runInContext(['cloud-krypto.js', 'cloud-dialog.js', 'cloud.js'].map(file).join(';\n') + ';this.C=Cloud', ctx); // Reihenfolge wie index.html
  vm.runInContext('this.getSt=()=>st; this.setSt=(s)=>{st=s}; function save(){ localStorage.setItem(K,JSON.stringify(st)); Cloud.changed(); } this.save=save', ctx);
  if (o.st !== null) ctx.setSt(o.st || STAND());
  return {
    ctx, C: ctx.C, T: ctx.C._t, U: ctx.U, store, on, docOn,
    cfg: () => JSON.parse(store.get('abi.cloud') || 'null'),
    get st() { return ctx.getSt(); }, set st(v) { ctx.setSt(v); },
    change(f) { f(ctx.getSt()); ctx.save(); },
    // wartende Zeitgeber (z. B. 10 s nach einer Änderung) auslösen und fertig werden lassen
    async tick() { const a = timers.splice(0, timers.length, ...timers.map(() => null)).filter(Boolean); for (const x of a) x.f(); await ctx.C._t.idle().catch(() => {}); return a.map((x) => x.ms); },
    pending: () => timers.filter(Boolean).map((x) => x.ms),
    later(ms) { clock += ms; },
  };
}
const count = (srv, p) => srv.calls.filter((c) => c.url.endsWith(p)).length;
const rows = (srv, q) => srv.env.DB.db.prepare(q).all();

// ---------- Code ----------
await t('Code: 28 Zeichen in Vierergruppen, jedes Mal anders, übersteht Schreibweisen; Tippfehler fallen auf', async () => {
  const { T } = device(server());
  const seen = new Set();
  for (let i = 0; i < 50; i++) {
    const c = await T.newCode();
    assert.match(c, /^([0-9A-HJKMNP-TV-Z]{4}-){6}[0-9A-HJKMNP-TV-Z]{4}$/);
    seen.add(c);
    const u = await T.parse(c);
    assert.equal(u.length, 16);
    assert.equal(await T.format(u), c);
    for (const v of [c.toLowerCase(), c.replace(/-/g, ''), ' ' + c.replace(/-/g, ' ') + '\n', c.replace(/0/g, 'O').replace(/1/g, 'l')]) assert.equal(await T.format(await T.parse(v)), c, v);
  }
  assert.equal(seen.size, 50);
  const c = await T.newCode();
  for (const v of ['', null, 'ABCD', c + '0', c.slice(0, -1), c.slice(0, -1) + 'U', c.slice(0, -1) + '!']) assert.equal(await T.parse(v), null, String(v));
  // jeder einzelne Tippfehler an jeder Stelle (Prüfsumme 12 Bit: Zufallstreffer 1 : 4096)
  let miss = 0, all = 0;
  for (let i = 0; i < c.length; i++) for (const z of '0123456789ABCDEFGHJKMNPQRSTVWXYZ') {
    if (c[i] === '-' || c[i] === z) continue;
    all++;
    if (await T.parse(c.slice(0, i) + z + c.slice(i + 1))) miss++;
  }
  assert.ok(all > 800 && miss <= 3, miss + ' von ' + all + ' Tippfehlern unbemerkt');
});

await t('Ableitung: fester Code ergibt immer dieselbe Kennung; stimmt mit unabhängiger HKDF-Rechnung überein', async () => {
  const { T } = device(server()), u = Uint8Array.from({ length: 16 }, (_, i) => i);
  const { hkdfSync } = await import('node:crypto');
  const want = Buffer.from(hkdfSync('sha256', u, 'abi-rechner-sicherung-v1', 'id', 18)).toString('base64url');
  const a = await T.derive(u), b = await T.derive(u);
  assert.equal(a.id, want);
  assert.equal(b.id, want);
  assert.match(a.id, /^[A-Za-z0-9_-]{24}$/);
  assert.equal(a.key.extractable, false, 'Schlüssel lässt sich nicht aus dem Browser lesen');
  assert.notEqual((await T.derive(u.map((x) => x ^ 1))).id, want);
});

await t('Verschlüsselung: entschlüsselbar nur mit dem Schlüssel, jede Änderung fällt auf, Länge verrät nichts', async () => {
  const { T } = device(server()), a = await T.derive(webcrypto.getRandomValues(new Uint8Array(16))), b = await T.derive(webcrypto.getRandomValues(new Uint8Array(16)));
  const o = { st: STAND(), text: 'Grüße 🎓' }, s = await T.seal(a.key, o);
  assert.match(s, /^[A-Za-z0-9_-]+$/);
  assert.equal(JSON.stringify(await T.unseal(a.key, s)), JSON.stringify(o));
  assert.notEqual(await T.seal(a.key, o), s, 'zweimal verschlüsselt ergibt Verschiedenes');
  await assert.rejects(T.unseal(b.key, s));
  for (const i of [0, 20, s.length >> 1, s.length - 2]) await assert.rejects(T.unseal(a.key, s.slice(0, i) + (s[i] === 'A' ? 'B' : 'A') + s.slice(i + 1)));
  assert.equal((await T.seal(a.key, { g: 1 })).length, s.length, 'auf 4 KB aufgefüllt');
  assert.ok(!Buffer.from(s, 'base64url').toString('latin1').includes('cells'));
});

// ---------- Was und wann ----------
await t('Ausgeschaltet geht nichts raus: keine Anfrage, kein Zeitgeber, nichts gespeichert', async () => {
  const srv = server(), d = device(srv);
  d.change((s) => (s.g['ma.0'].f = 14));
  d.U.hwAdd({ sub: 'ma', text: 'S. 12', due: '2026-12-01' });
  d.docOn.visibilitychange();
  d.on.pagehide();
  d.on.online();
  await d.tick();
  assert.deepEqual(srv.calls, []);
  assert.equal(d.cfg(), null);
  assert.equal(d.C.hint(), '');
  assert.match(d.C.row(), /Aus/);
});

await t('Hochgeladen wird nur Eigenes und nie der Code: kein Stundenplan, keine Untis-Hausaufgaben, keine Zugangsdaten', async () => {
  const srv = server(), d = device(srv);
  d.U.configure({ email: 'max@example.org', user: 'max', subjectMap: { Sp: 'sp' } });
  d.U.ingest({ lessons: [{ date: d.U.util.today(), start: '08:00', end: '08:45', subName: 'M', teacher: 'LEHRERNAME', room: 'R1', id: 'w1' }], homework: [{ id: 'h77', subName: 'M', text: 'UNTISTEXT', teacher: 'LEHRERNAME', due: d.U.util.add(d.U.util.today(), 2) }, { subName: 'D', text: 'OHNEID', due: d.U.util.add(d.U.util.today(), 2) }] }, { src: 'ms', from: d.U.util.today(), to: d.U.util.add(d.U.util.today(), 5) });
  const own = d.U.hwAdd({ sub: 'ma', text: 'EIGENE', due: d.U.util.add(d.U.util.today(), 1) });
  for (const h of d.U.homework()) d.U.setDone(h.id, true);
  const code = await d.T.newCode();
  await d.T.begin(code);
  const sent = srv.calls.map((c) => c.url + c.body).join('\n');
  for (const x of [code, code.replace(/-/g, ''), 'LEHRERNAME', 'EIGENE', 'cells', 'example.org']) assert.ok(!sent.includes(x), x);
  const [o] = await d.T.find(code), s = JSON.stringify(o);
  for (const x of ['LEHRERNAME', 'UNTISTEXT', 'OHNEID', 'example.org', '"user"', '"days"', code]) assert.ok(!s.includes(x), 'nicht in der Sicherung: ' + x);
  assert.deepEqual(JSON.parse(JSON.stringify(o.untis.map)), { Sp: 'sp' });
  assert.deepEqual([...o.untis.hw].map((h) => h.text), ['EIGENE']);
  assert.deepEqual(Object.keys(o.untis.done).sort(), ['h77', own.id].sort());
  assert.equal(JSON.stringify(o.st), JSON.stringify(d.st));
  assert.ok(!('headers' in srv.calls[0].init), 'einfache Anfrage ohne CORS-Vorabaufruf');
  assert.equal(srv.calls[0].init.keepalive, true);
});

await t('Nach einer Änderung 10 s warten, dann einmal sichern; ohne Änderung nie', async () => {
  const srv = server(), d = device(srv);
  await d.T.begin(await d.T.newCode());
  assert.equal(count(srv, '/save'), 1);
  for (let i = 0; i < 5; i++) d.change((s) => (s.g['ma.0'].f = i));
  assert.deepEqual(d.pending(), [10000], 'viele Änderungen, ein Zeitgeber');
  assert.equal(count(srv, '/save'), 1);
  await d.tick();
  assert.equal(count(srv, '/save'), 2);
  d.change(() => {}); // gespeichert, aber gleicher Stand
  await d.tick();
  assert.equal(count(srv, '/save'), 2);
  assert.equal((await d.T.find(d.cfg().code))[0].st.g['ma.0'].f, 4);
});

await t('Untis-Abgleich allein sichert nichts, eigene Hausaufgabe schon', async () => {
  const srv = server(), d = device(srv);
  await d.T.begin(await d.T.newCode());
  d.U.ingest({ homework: [{ id: 'h1', subName: 'M', text: 'x', due: d.U.util.add(d.U.util.today(), 2) }], lessons: [{ date: d.U.util.today(), start: '08:00', end: '08:45', subName: 'M' }] }, { src: 'ms' });
  await d.tick();
  assert.equal(count(srv, '/save'), 1);
  d.U.hwAdd({ sub: 'ma', text: 'x', due: d.U.util.add(d.U.util.today(), 1) });
  await d.tick();
  assert.equal(count(srv, '/save'), 2);
});

await t('Beim Verlassen der App sofort sichern, aber nur wenn etwas wartet', async () => {
  const srv = server(), d = device(srv);
  await d.T.begin(await d.T.newCode());
  d.ctx.document.visibilityState = 'hidden';
  d.docOn.visibilitychange();
  await d.T.idle();
  assert.equal(count(srv, '/save'), 1);
  d.change((s) => (s.g['ma.0'].f = 1));
  d.docOn.visibilitychange();
  d.on.pagehide();
  await d.T.idle();
  assert.equal(count(srv, '/save'), 2);
  assert.deepEqual(d.pending(), []);
});

await t('Kein Netz: merken und beim nächsten Öffnen nachholen; die Übersicht warnt erst nach drei Tagen', async () => {
  const srv = server(), d = device(srv), code = await d.T.newCode();
  await d.T.begin(code);
  srv.down = true;
  d.change((s) => (s.g['ma.0'].f = 2));
  await d.tick();
  assert.match(d.cfg().err, /nicht erreichbar/);
  assert.equal(d.C.hint(), '');
  d.later(2 * 864e5);
  await d.T.auto();
  assert.equal(d.C.hint(), '');
  d.later(2 * 864e5);
  await d.T.auto();
  assert.match(d.C.hint(), /klappt seit ein paar Tagen nicht/);
  srv.down = false;
  // App neu geöffnet
  const d2 = device(srv, { store: d.store, st: d.st, now: Date.now() + 5 * 864e5 });
  d2.on.load();
  await d2.tick();
  assert.equal(d2.cfg().err, '');
  assert.equal(d2.cfg().bad, 0);
  assert.equal(d2.C.hint(), '');
  assert.equal((await d2.T.find(code))[0].st.g['ma.0'].f, 2);
});

await t('Beim Öffnen und Zurückkehren nur nachsehen (/head), höchstens alle fünf Sekunden; zählt als Lebenszeichen', async () => {
  const srv = server(), d = device(srv);
  await d.T.begin(await d.T.newCode());
  d.on.load();
  d.on.focus();
  d.docOn.visibilitychange();
  await d.T.idle();
  assert.equal(count(srv, '/head'), 1);
  d.later(6000);
  d.on.focus();
  await d.T.idle();
  assert.equal(count(srv, '/head'), 2);
  assert.equal(count(srv, '/save'), 1);
  assert.equal(count(srv, '/load'), 0);
});

await t('Einschalten ohne Netz: Fehler, danach ist alles wie vorher', async () => {
  const srv = server(), d = device(srv);
  srv.down = true;
  await assert.rejects(d.T.begin(await d.T.newCode()), /nicht erreichbar/);
  assert.equal(d.cfg(), null);
});

// SCHILD (samt pre-Option in device)
await t('Schild „Neu“: nur wer schon eingerichtet war, einmal bis zur Reaktion, nie wenn die Sicherung an ist', async () => {
  const NOW = Date.parse('2026-11-29T12:00:00Z'), dev = (o) => device(server(), { now: NOW, ...o });
  const neu = (d) => /Neu: Cloud-Sicherung/.test(d.C.hint());
  // schon eingerichtet: erscheint, auch beim nächsten Öffnen, bis man reagiert
  for (const a of ['cb-nein', 'cb-neu', 'cb']) {
    const d = dev({ pre: true });
    assert.equal(neu(d), true);
    assert.equal(neu(dev({ pre: true, store: d.store })), true, 'nochmal geöffnet');
    await d.C.act(a, {});
    assert.equal(neu(d), false, a);
    assert.equal(neu(dev({ pre: true, store: d.store })), false, a + ', nochmal geöffnet');
  }
  // neuer Nutzer: auch nach der Einrichtung und beim nächsten Öffnen nicht
  const n1 = dev({});
  assert.equal(neu(n1), false);
  assert.equal(neu(dev({ pre: true, store: n1.store })), false);
  // schon an, gerade eingeschaltet, pausiert
  const an = dev({ pre: true });
  await an.T.begin(await an.T.newCode());
  assert.equal(neu(an), false);
  an.T.write({ halt: 'gone' });
  assert.equal(neu(an), false);
  // Warnungen gehen vor, nach dem 20.12. ist Schluss, ohne Browserspeicher nie
  assert.equal(neu(dev({ pre: true, now: Date.parse('2026-12-21T12:00:00Z') })), false);
  const voll = dev({ pre: true });
  voll.ctx.localStorage.setItem = () => { throw new Error('gesperrt'); };
  assert.equal(neu(voll), false);
  // das Schild schickt nichts ab
  const srv = server(), still = device(srv, { pre: true, now: NOW });
  still.C.hint();
  await still.C.act('cb-nein', {});
  await still.tick();
  assert.deepEqual(srv.calls, []);
});

await t('Ohne eingerichtete Fächer (st leer) wird nie gesichert', async () => {
  const srv = server(), d = device(srv, { st: null });
  d.T.write({ code: await d.T.newCode(), on: true, dev: 'd'.repeat(16) });
  await d.T.auto();
  assert.deepEqual(srv.calls, []);
});

// ---------- Geräte und Stände ----------
// zweites Gerät mit demselben Code, auf dem neuesten Stand
async function joined(srv, code) {
  const d = device(srv, { st: null }), list = await d.T.find(code);
  d.st = JSON.parse(JSON.stringify(list[0].st));
  await d.T.join(code, list[0], false);
  return d;
}
const open = async (d) => { d.later(60000); d.on.load(); await d.T.idle(); };
const leave = async (d) => { d.ctx.document.visibilityState = 'hidden'; d.docOn.visibilitychange(); await d.T.idle(); d.ctx.document.visibilityState = 'visible'; };
const f = (d) => d.st.g['ma.0'].f;
const set = (d, v) => d.change((x) => (x.g['ma.0'].f = v));

await t('Handy → iPad → Handy: jedes Öffnen holt den neuesten Stand, ohne Nachfrage und ohne eigene Plätze', async () => {
  const srv = server(), handy = device(srv), code = await handy.T.newCode();
  await handy.T.begin(code);
  const ipad = await joined(srv, code);
  for (let i = 1; i <= 6; i++) {
    set(handy, i);
    await leave(handy); // Seite zu
    await open(ipad);
    assert.equal(f(ipad), i, 'iPad hat den Stand vom Handy');
    assert.match(ipad.C.hint(), /Neuester Stand von deinem anderen Gerät/);
    set(ipad, 10 + (i % 5));
    await leave(ipad);
    await open(handy);
    assert.equal(f(handy), 10 + (i % 5), 'Handy hat den Stand vom iPad');
    assert.deepEqual([handy.cfg().halt, ipad.cfg().halt], ['', '']);
  }
  assert.equal(rows(srv, 'SELECT * FROM snap').length, 1, 'ein Tag, ein Platz');
  assert.equal(JSON.parse(handy.store.get('abi')).g['ma.0'].f, 11, 'auch im Speicher des Geräts');
});

await t('App sofort geschlossen, Antwort nie angekommen: trotzdem kein falscher Konflikt', async () => {
  const srv = server(), handy = device(srv), code = await handy.T.newCode();
  await handy.T.begin(code);
  const ipad = await joined(srv, code);
  set(handy, 7);
  srv.deaf = true; // gesichert, aber das Handy erfährt es nicht mehr
  await leave(handy);
  srv.deaf = false;
  await open(ipad);
  assert.equal(f(ipad), 7);
  set(ipad, 8);
  await leave(ipad);
  await open(handy);
  assert.deepEqual([handy.cfg().halt, f(handy)], ['', 8]);
  // dasselbe, aber ohne anderes Gerät dazwischen
  set(handy, 9);
  srv.deaf = true;
  await leave(handy);
  srv.deaf = false;
  await open(handy);
  assert.deepEqual([handy.cfg().halt, handy.cfg().sent.length, f(handy)], ['', 0, 9]);
  // und wenn man nach dem Öffnen schneller tippt, als nachgesehen wird
  set(handy, 10);
  srv.deaf = true;
  await leave(handy);
  srv.deaf = false;
  set(handy, 11);
  await handy.tick();
  assert.deepEqual([handy.cfg().halt, f(handy)], ['', 11]);
  await open(ipad);
  assert.equal(f(ipad), 11);
});

await t('Auf beiden offline geändert: fragt nach, sichert bis dahin nichts; beide Stände bleiben erhalten', async () => {
  for (const mine of [true, false]) {
    const srv = server(), handy = device(srv), code = await handy.T.newCode();
    await handy.T.begin(code);
    const ipad = await joined(srv, code);
    srv.down = true;
    set(handy, 1);
    await leave(handy);
    srv.down = false;
    set(ipad, 2);
    await leave(ipad);
    await open(handy);
    assert.deepEqual([handy.cfg().halt, f(handy)], ['both', 1]);
    assert.match(handy.C.hint(), /Bitte wähle/);
    assert.match(handy.C.row(), /Bitte wählen/);
    const saves = count(srv, '/save');
    set(handy, 1);
    assert.deepEqual(handy.pending().filter((x) => x === 10000), []);
    assert.equal(count(srv, '/save'), saves);
    await handy.T.choose(mine);
    assert.deepEqual([handy.cfg().halt, f(handy)], ['', mine ? 1 : 2]);
    const l = [...(await handy.T.find(code))].map((o) => o.st.g['ma.0'].f);
    assert.equal(l[0], mine ? 1 : 2);
    assert.ok(l.includes(1) && l.includes(2), 'der andere ist noch da: ' + l);
    await open(ipad);
    assert.deepEqual([ipad.cfg().halt, f(ipad)], ['', mine ? 1 : 2], 'das andere Gerät zieht nach');
  }
});

await t('Auf einen früheren Wert zurückgesetzt, während das andere Gerät auch ändert: fragt nach, verwirft nichts', async () => {
  for (const offline of [false, true]) {
    const srv = server(), handy = device(srv), code = await handy.T.newCode();
    await handy.T.begin(code);
    const ipad = await joined(srv, code);
    for (const v of [1, 2, 3]) { // 1 und 2 gab es schon einmal
      set(handy, v);
      await leave(handy);
    }
    await open(ipad);
    set(handy, 1);
    await leave(handy);
    srv.down = offline; // einmal sofort abgelehnt, einmal ohne Antwort
    set(ipad, 2);
    await leave(ipad);
    srv.down = false;
    await open(ipad);
    assert.deepEqual([ipad.cfg().halt, f(ipad)], ['both', 2], offline ? 'offline' : 'abgelehnt');
  }
});

await t('Beide gleichzeitig offen: wer auf altem Stand ändert, wird gefragt statt zu überschreiben', async () => {
  const srv = server(), handy = device(srv), code = await handy.T.newCode();
  await handy.T.begin(code);
  const ipad = await joined(srv, code);
  set(handy, 1);
  await handy.tick();
  set(ipad, 2);
  await ipad.tick();
  assert.equal(ipad.cfg().halt, 'both');
  assert.equal((await handy.T.find(code))[0].st.g['ma.0'].f, 1);
  // gleiche Änderung auf beiden ist kein Konflikt
  const s2 = server(), a = device(s2), c2 = await a.T.newCode();
  await a.T.begin(c2);
  const b = await joined(s2, c2);
  set(a, 5);
  await a.tick();
  set(b, 5);
  await b.tick();
  assert.equal(b.cfg().halt, '');
});

await t('Nur der Verlauf der Hochrechnung ist anders (entsteht beim Anzeigen): kein Konflikt', async () => {
  const srv = server(), handy = device(srv), code = await handy.T.newCode();
  await handy.T.begin(code);
  const ipad = await joined(srv, code);
  srv.down = true;
  ipad.change((s) => (s.h = [[1, 600]]));
  await leave(ipad);
  srv.down = false;
  set(handy, 4);
  await leave(handy);
  await open(ipad);
  assert.deepEqual([ipad.cfg().halt, f(ipad)], ['', 4]);
  // Verlauf allein wird nicht gesichert
  const saves = count(srv, '/save');
  handy.change((s) => (s.h = [[2, 700]]));
  await handy.tick();
  await open(handy);
  assert.equal(count(srv, '/save'), saves);
  // ein anderes Gerät hat nur den Verlauf hochgeladen (ältere App): die eigene Änderung ist trotzdem kein Konflikt
  await handy.T.upload({ force: true });
  set(ipad, 5);
  await leave(ipad);
  assert.equal(ipad.cfg().halt, '');
  await open(handy);
  assert.deepEqual([handy.cfg().halt, f(handy)], ['', 5]);
});

await t('Eigene Hausaufgaben und Häkchen kommen auf dem anderen Gerät an; danach ist nichts „geändert“', async () => {
  const srv = server(), handy = device(srv), code = await handy.T.newCode();
  await handy.T.begin(code);
  const ipad = await joined(srv, code), h = handy.U.hwAdd({ sub: 'ma', text: 'S. 12', due: handy.U.util.add(handy.U.util.today(), 2) });
  handy.U.setDone(h.id, true);
  await leave(handy);
  await open(ipad);
  assert.deepEqual([...ipad.U.homework()].map((x) => [x.text, x.done]).flat(), ['S. 12', true]);
  const saves = count(srv, '/save');
  await ipad.tick();
  await open(ipad);
  assert.equal(count(srv, '/save'), saves, 'kein Hin und Her');
  ipad.U.hwRemove(h.id);
  await leave(ipad);
  await open(handy);
  assert.equal(handy.U.homework().length, 0);
});

await t('Offene Einrichtung wird nicht unter den Händen ersetzt', async () => {
  const srv = server(), handy = device(srv), code = await handy.T.newCode();
  await handy.T.begin(code);
  const ipad = await joined(srv, code);
  set(handy, 3);
  await leave(handy);
  vm.runInContext('W = {}', ipad.ctx);
  await open(ipad);
  assert.equal(f(ipad), 13);
  vm.runInContext('W = null', ipad.ctx);
  await open(ipad);
  assert.equal(f(ipad), 3);
});

await t('Umstieg von der Version vom 28.11.2026: aktives Gerät macht weiter, pausiertes holt den Stand', async () => {
  const srv = server(), handy = device(srv), code = await handy.T.newCode();
  await handy.T.begin(code);
  const ipad = await joined(srv, code);
  // so sahen die Einstellungen vorher aus; das Handy war zuletzt dran, das iPad pausiert
  const old = (d, halt) => { const c = d.cfg(); d.store.set('abi.cloud', JSON.stringify({ code, on: true, halt, dev: c.dev, sig: c.sig, at: c.at, seen: c.seen, slot: false, bad: 0, err: '' })); };
  set(handy, 6);
  await handy.tick();
  old(handy, '');
  old(ipad, 'moved');
  await open(handy);
  assert.deepEqual([handy.cfg().rev, handy.cfg().halt], [2, '']);
  await open(ipad);
  assert.deepEqual([f(ipad), ipad.cfg().halt, ipad.cfg().rev], [6, '', 2]);
  set(ipad, 7);
  await leave(ipad);
  await open(handy);
  assert.equal(f(handy), 7);
});

await t('Früheren Stand auf neuem Gerät nehmen: bekommt einen eigenen Platz, der neueste bleibt', async () => {
  const srv = server(), handy = device(srv), code = await handy.T.newCode();
  await handy.T.begin(code);
  handy.C.fresh();
  set(handy, 2);
  await handy.tick();
  const neu = device(srv, { st: null }), list = await neu.T.find(code.toLowerCase());
  assert.deepEqual({ ...neu.T.size(list[0].st) }, { f: 2, g: 1 });
  neu.st = JSON.parse(JSON.stringify(list[1].st));
  await neu.T.join(code, list[0], true);
  assert.deepEqual([...(await neu.T.find(code))].map((o) => o.st.g['ma.0'].f), [13, 2, 13]);
  await open(handy);
  assert.equal(f(handy), 13);
});

await t('Mitmachen klappt nicht (offline, gelöscht): danach ist alles wie vorher', async () => {
  const srv = server(), handy = device(srv), code = await handy.T.newCode();
  await handy.T.begin(code);
  const neu = device(srv), list = await neu.T.find(code);
  srv.down = true;
  await assert.rejects(neu.T.join(code, list[0], true), /nicht erreichbar/);
  assert.equal(neu.cfg(), null);
  srv.down = false;
  await handy.T.stop();
  await assert.rejects(neu.T.join(code, list[0], true), /keine Sicherung/);
  assert.equal(neu.cfg(), null);
});

await t('Nach dem Laden einer Datei (fresh) bleibt der vorige Stand als eigener erhalten', async () => {
  const srv = server(), d = device(srv), code = await d.T.newCode();
  await d.T.begin(code);
  d.st = { ...STAND(), g: {} }; // falsche, leere Datei geladen
  d.C.fresh();
  d.ctx.save();
  await d.tick();
  const l = await d.T.find(code);
  assert.deepEqual([...l].map((o) => Object.keys(o.st.g).length), [0, 2]);
  assert.equal(d.cfg().slot, false);
});

await t('Ausschalten löscht auf dem Server und vergisst den Code; nichts wird danach noch gesichert', async () => {
  const srv = server(), d = device(srv), code = await d.T.newCode();
  await d.T.begin(code);
  d.change((s) => (s.g['ma.0'].f = 1)); // wartet noch
  assert.equal(await d.T.stop(), true);
  assert.equal(d.cfg(), null);
  assert.deepEqual(d.pending(), []);
  await d.tick();
  assert.deepEqual([rows(srv, 'SELECT * FROM acct').length, rows(srv, 'SELECT * FROM snap').length], [0, 0]);
  await assert.rejects(d.T.find(code), /keine Sicherung/);
  assert.ok(![...d.store.values()].join('').includes(code));
});

await t('Ausschalten ohne Netz: Löschung wird beim nächsten Öffnen nachgeholt', async () => {
  const srv = server(), d = device(srv), code = await d.T.newCode();
  await d.T.begin(code);
  srv.down = true;
  assert.equal(await d.T.stop(), false);
  assert.equal(d.cfg(), null);
  assert.equal(d.T.dels().length, 1);
  srv.down = false;
  const d2 = device(srv, { store: d.store });
  d2.on.load();
  await d2.tick();
  assert.equal(d2.T.dels().length, 0);
  assert.equal(rows(srv, 'SELECT * FROM snap').length, 0);
});

await t('Mit offener Löschung denselben Code neu einschalten: die alte Löschung trifft den neuen Stand nicht', async () => {
  const srv = server(), d = device(srv), code = await d.T.newCode();
  await d.T.begin(code);
  srv.down = true;
  await d.T.stop();
  srv.down = false;
  await d.T.begin(code);
  assert.equal(d.T.dels().length, 0);
  d.on.load();
  await d.tick();
  assert.equal((await d.T.find(code)).length >= 1, true);
});

await t('Auf dem Server gelöscht (anderes Gerät, verfallen): hier Pause statt stillem Neuanlegen; neu einschalten geht', async () => {
  const srv = server(), a = device(srv), code = await a.T.newCode();
  await a.T.begin(code);
  const b = device(srv, { store: a.store, st: a.st });
  srv.env.DB.db.exec('DELETE FROM snap; DELETE FROM acct');
  b.change((s) => (s.g['ma.0'].f = 9));
  await b.tick();
  assert.equal(b.cfg().halt, 'gone');
  assert.equal(rows(srv, 'SELECT * FROM acct').length, 0);
  await b.T.begin(code);
  assert.equal(b.cfg().halt, '');
  assert.equal((await b.T.find(code))[0].st.g['ma.0'].f, 9);
});

await t('„Alle Daten löschen“: mit Rückfrage Server-Kopie löschen oder behalten; bei offener Wahl bleibt sie unberührt', async () => {
  for (const yes of [true, false]) {
    const srv = server(), d = device(srv, { confirm: yes }), code = await d.T.newCode();
    await d.T.begin(code);
    d.C.wipe();
    d.U.reset();
    d.st = null;
    await new Promise((r) => setTimeout(r, 20));
    await d.T.idle();
    assert.equal(d.cfg(), null);
    assert.equal(rows(srv, 'SELECT * FROM snap').length, yes ? 0 : 1, String(yes));
  }
  const srv = server(), d = device(srv);
  await d.T.begin(await d.T.newCode());
  d.T.write({ halt: 'both' });
  d.C.wipe();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(d.cfg(), null);
  assert.equal(rows(srv, 'SELECT * FROM snap').length, 1);
});

await t('Falscher Code, fremder Code, beschädigter Stand: klare Meldung, nichts geladen', async () => {
  const srv = server(), d = device(srv), code = await d.T.newCode();
  await d.T.begin(code);
  await assert.rejects(d.T.find('ABCD'), /28 Zeichen/);
  assert.equal(count(srv, '/load'), 0, 'Vertipptes wird gar nicht erst geschickt');
  await assert.rejects(d.T.find(await d.T.newCode()), /keine Sicherung/);
  srv.env.DB.db.exec("UPDATE snap SET data = '" + 'A'.repeat(200) + "'");
  await assert.rejects(d.T.find(code), /keinen lesbaren Stand/);
});

await t('Wiederherstellen: eigene Hausaufgaben, Häkchen, Zuordnung kommen zurück, Vorhandenes aus Untis bleibt', async () => {
  const a = device(server()), b = device(server());
  a.U.configure({ subjectMap: { Sp: 'sp' } });
  const h = a.U.hwAdd({ sub: 'ma', text: 'EIGENE', due: a.U.util.add(a.U.util.today(), 1) });
  a.U.setDone(h.id, true);
  b.U.hwAdd({ sub: 'de', text: 'WEG', due: b.U.util.add(b.U.util.today(), 1) });
  b.U.ingest({ homework: [{ id: 'h5', subName: 'Sp', text: 'UNTIS', due: b.U.util.add(b.U.util.today(), 2) }], lessons: [{ date: b.U.util.today(), start: '08:00', end: '08:45', subName: 'M' }] }, { src: 'ms' });
  assert.equal(b.U.restoreOwn(JSON.parse(JSON.stringify(a.U.own()))), true);
  const hw = b.U.homework();
  assert.deepEqual([...hw].map((x) => x.text).sort(), ['EIGENE', 'UNTIS']);
  assert.equal(hw.find((x) => x.text === 'EIGENE').done, true);
  assert.equal(hw.find((x) => x.text === 'UNTIS').sub, 'sp', 'Zuordnung gleich angewandt');
  assert.equal(b.U.status().lessons, 1);
  assert.equal(b.U.restoreOwn(null), false);
  assert.equal(b.U.restoreOwn({ v: 2 }), false);
});

await t('index.html, Menü, Einrichtung und Datenschutz sind angebunden', async () => {
  const html = file('index.html'), at = (f) => html.indexOf('src="' + f);
  assert.match(html, /connect-src [^;]*https:\/\/backup-worker\.maximilian-stapper\.workers\.dev/);
  assert.ok(at('untis.js') < at('cloud-krypto.js') && at('cloud-krypto.js') < at('cloud-dialog.js') && at('cloud-dialog.js') < at('cloud.js') && at('cloud.js') < at('main.js'));
  assert.match(file('dialogs.js'), /\$\{Cloud\.row\(\)\}/);
  assert.match(file('dialogs.js'), /'Automatische Sicherung \(nur wenn eingeschaltet\)'/);
  assert.match(file('wizard.js'), /data-a=cb-in/);
  assert.match(file('state.js'), /Cloud\.changed\(\)/);
  assert.match(file('events.js'), /Cloud\.fresh\(\)/);
  assert.ok(!/Noten und LuPO-Datei verlassen nie dein Gerät/.test(file('dialogs.js')), 'altes Versprechen ist weg');
});

console.log(`\n${n} Tests bestanden.`);

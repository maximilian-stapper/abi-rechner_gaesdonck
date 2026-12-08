// Prüft den Einmalcode (TOTP) gegen die Testvektoren aus RFC 6238, den QR-Link, die Hausaufgaben-Auswertung
// und die Anfrage an den Worker (mit Attrappe statt Netzwerk):
//   node tests/untis-mobile.test.js
const fs = require('fs'),
  vm = require('vm'),
  path = require('path'),
  assert = require('assert');
const calls = [];
const ctx = { crypto: globalThis.crypto, URLSearchParams, encodeURIComponent, console, fetch: null };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'untis-mobile.js'), 'utf8') + ';this.M=UntisMobile', ctx);
const M = ctx.M,
  S = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // „12345678901234567890“ als Base32, wie im RFC
const res = (o, status = 200) => ({ ok: status < 400, status, json: async () => o });

(async () => {
  for (const [t, c] of [[59, '287082'], [1111111109, '081804'], [1111111111, '050471'], [1234567890, '005924'], [2000000000, '279037'], [20000000000, '353130']])
    assert.strictEqual(await M.totp(S, t * 1000), c, 'RFC 6238, t=' + t);
  assert.strictEqual(await M.totp('gezd gnbv-gy3t qojq gezd gnbv gy3t qojq', 59000), '287082'); // Leerzeichen, Bindestriche, Kleinbuchstaben
  await assert.rejects(M.totp('abc!', 1), (e) => e.code === 'KEY');
  console.log('ok  Einmalcode stimmt mit allen Testvektoren aus RFC 6238 überein');

  const q = M.parseQr('untis://setschool?url=gaesdonck.webuntis.com&school=gaesdonck&user=ab12&key=ABCDEF234567&schoolNumber=9');
  assert.deepStrictEqual({ ...q }, { server: 'gaesdonck.webuntis.com', school: 'gaesdonck', user: 'ab12', key: 'ABCDEF234567' });
  assert.strictEqual(M.parseQr('irgendwas'), null);
  console.log('ok  QR-Link wird zerlegt');

  // Anfrage: Adresse, Body, Anmeldeteil, kein Cookie, Schlüssel nie im Klartext
  const cfg = { proxy: 'https://w.example.workers.dev/', server: 'gaesdonck.webuntis.com', school: 'gaesdonck', user: 'ab12', key: S };
  ctx.fetch = async (url, init) => {
    calls.push({ url, init });
    const b = JSON.parse(init.body);
    if (b.method === 'getUserData2017') return res({ result: { userData: { elemId: 77, displayName: 'Max Muster' } } });
    if (b.method === 'getHomeWork2017')
      return res({ result: { homeWorks: [
        { id: 5, lessonId: 1, date: 20261120, dueDate: 20261124, text: 'S. 45 <b>Nr. 3</b>', completed: false },
        { id: 6, lessonId: 2, date: '2026-11-20', dueDate: '2026-11-25', text: 'Vokabeln', remark: 'bis Di', completed: true },
      ], lessons: [{ id: 1, subject: 'M L2' }, { id: 2, subject: 'L7 G2' }] } });
    return res({ error: { code: -32601, message: 'unknown' } });
  };
  const r = await M.homework(cfg, '2026-11-08', '2027-01-21');
  assert.strictEqual(calls.length, 2);
  assert.ok(calls[0].url.startsWith('https://w.example.workers.dev/gaesdonck.webuntis.com/WebUntis/jsonrpc_intern.do?m=getUserData2017&school=gaesdonck&v=i2.2'), calls[0].url);
  const b2 = JSON.parse(calls[1].init.body);
  assert.deepStrictEqual({ ...b2.params[0].auth, otp: 'x', clientTime: 0 }, { user: 'ab12', otp: 'x', clientTime: 0 });
  assert.match(b2.params[0].auth.otp, /^\d{6}$/);
  assert.strictEqual(b2.params[0].id, 77);
  assert.strictEqual(b2.params[0].type, 'STUDENT');
  assert.strictEqual(b2.params[0].startDate, '2026-11-08');
  assert.ok(!calls.some((c) => JSON.stringify(c).includes(S)), 'Der Schlüssel darf nie gesendet werden');
  assert.strictEqual(calls[0].init.credentials, 'omit');
  assert.strictEqual(r.homework.length, 2);
  assert.deepStrictEqual({ ...r.homework[0] }, { id: 'u5', date: '2026-11-20', due: '2026-11-24', text: 'S. 45 <b>Nr. 3</b>', remark: '', subName: 'M L2', teacher: '', done: false });
  assert.strictEqual(r.homework[1].due, '2026-11-25');
  assert.strictEqual(r.homework[1].done, true);
  assert.strictEqual(r.warn.length, 0);
  console.log('ok  Hausaufgaben: Anfrage, Anmeldeteil und Auswertung stimmen');

  // Fehlerfälle
  ctx.fetch = async () => res({ error: { code: -8504, message: 'bad credentials' } });
  await assert.rejects(M.test(cfg), (e) => e.code === 'AUTH' && /Uhrzeit/.test(e.message));
  ctx.fetch = async () => { throw new TypeError('x'); };
  await assert.rejects(M.test(cfg), (e) => e.code === 'NET');
  ctx.fetch = async () => res({}, 502);
  await assert.rejects(M.test(cfg), (e) => e.code === 'HTTP');
  await assert.rejects(M.test({ ...cfg, key: '' }), (e) => e.code === 'CONFIG');
  // Unerwartete Struktur: verständliche Warnung mit Feldnamen, keine Inhalte
  ctx.fetch = async (url, init) => res(JSON.parse(init.body).method === 'getUserData2017' ? { result: { userData: { elemId: 1 } } } : { result: { items: [{ a: 1, b: 2 }] } });
  const w = await M.homework(cfg, '2026-11-08', '2027-01-21');
  assert.strictEqual(w.homework.length, 0);
  assert.match(w.warn[0], /items\[1: a, b\]/);
  console.log('ok  Fehlerfälle liefern verständliche Meldungen');

  // Stundenplan aus getTimetable2017 (Feldnamen wie bei der Gaesdonck am 8.12.2026): Ortszeit mit „Z“, Status aus is[]
  const md = { subjects: [{ id: 1, name: 'D G1', longName: 'Deutsch' }, { id: 2, name: 'E5 L1', longName: 'Englisch' }], rooms: [{ id: 7, name: 'A12' }, { id: 8, name: 'B3' }], klassen: [{ id: 9, name: 'Q2' }], teachers: [] };
  const per = (id, extra) => Object.assign({ id, lessonId: 5, startDateTime: '2026-12-08T07:55Z', endDateTime: '2026-12-08T08:40Z', elements: [{ type: 'CLASS', id: 9, orgId: 0 }, { type: 'SUBJECT', id: 1, orgId: 0 }, { type: 'ROOM', id: 7, orgId: 0 }], is: ['REGULAR'], text: { lesson: '', substitution: '', info: '', attachments: [] } }, extra);
  const L = M.parseTimetable({ timetable: { periods: [
    per(1),
    per(2, { is: ['CANCELLED'] }),
    per(3, { is: ['EXAM', 'REGULAR'], text: { lesson: 'Klausur' } }),
    per(4, { elements: [{ type: 'SUBJECT', id: 2, orgId: 0 }, { type: 'ROOM', id: 7, orgId: 8 }], text: { substitution: 'Raum getauscht' } }),
    per(5, { is: ['IRREGULAR'] }),
    per(6, { startDateTime: 'kaputt' }),
  ] } }, md);
  assert.strictEqual(L.length, 5, 'Stunde ohne Zeit fällt weg');
  assert.deepStrictEqual({ ...L[0] }, { id: 'm1|2026-12-08|07:55', date: '2026-12-08', start: '07:55', end: '08:40', subName: 'D G1', subLong: 'Deutsch', teacher: '', room: 'A12', cls: 'Q2', status: 'ok', raw: 'REGULAR', note: '', src: 'mobile' });
  assert.deepStrictEqual(L.map((l) => l.status), ['ok', 'cancelled', 'exam', 'changed', 'changed']);
  assert.strictEqual(L[2].note, 'Klausur');
  assert.strictEqual(L[3].subName, 'E5 L1'); assert.strictEqual(L[3].room, 'A12'); assert.strictEqual(L[3].raw, 'REGULAR room:changed'); assert.strictEqual(L[3].note, 'Raum getauscht');
  assert.strictEqual(M.parseTimetable({}, md).length, 0);
  console.log('ok  Stundenplan: Zeiten, Fach, Raum, Ausfall, Klausur und Änderungen');

  // Hausaufgaben wie bei der Gaesdonck: Fach über lessonsById → subjectId → Stammdaten
  const H = M.parseHomework({ homeWorks: [{ id: 3, lessonId: 50, startDate: '2026-12-01', endDate: '2026-12-09', text: 'Gedicht', remark: '', completed: false, attachments: [] }], lessonsById: { 50: { id: 50, subjectId: 2, klassenIds: [9], teacherIds: [] } } }, md);
  assert.deepStrictEqual({ ...H[0] }, { id: 'u3', date: '2026-12-01', due: '2026-12-09', text: 'Gedicht', remark: '', subName: 'E5 L1', teacher: '', done: false });
  console.log('ok  Hausaufgaben: Fach über lessonsById und Stammdaten');

  // Quelle 'mobile' für Untis.sync: ein Abruf für alles, Stammdaten aus getUserData2017
  const seen = [];
  ctx.fetch = async (url, init) => {
    const b = JSON.parse(init.body);
    seen.push(b.method);
    if (b.method === 'getUserData2017') return res({ result: { userData: { elemType: 'STUDENT', elemId: 42, displayName: 'Max' }, masterData: md } });
    if (b.method === 'getTimetable2017') {
      assert.deepStrictEqual([b.params[0].id, b.params[0].type, b.params[0].startDate, b.params[0].endDate], [42, 'STUDENT', '2026-12-07', '2027-01-03']);
      return res({ result: { timetable: { periods: [per(1)] } } });
    }
    if (b.method === 'getHomeWork2017') return res({ result: { homeWorks: [{ id: 3, lessonId: 50, startDate: '2026-12-01', endDate: '2026-12-09', text: 'x' }], lessonsById: { 50: { subjectId: 1 } } } });
  };
  const all = await M.fetch({ cfg: { proxy: cfg.proxy, server: cfg.server, school: cfg.school }, auth: { user: 'ab12', key: S }, from: '2026-12-07', to: '2027-01-03', hwFrom: '2026-11-24', hwTo: '2027-02-06' });
  assert.deepStrictEqual(seen, ['getUserData2017', 'getTimetable2017', 'getHomeWork2017']);
  assert.strictEqual(all.lessons.length, 1); assert.strictEqual(all.homework[0].subName, 'D G1'); assert.strictEqual(all.warn.length, 0);
  // falscher Schlüssel: Abbruch mit AUTH (kein halber Abgleich)
  ctx.fetch = async () => res({ error: { code: -8504, message: 'invalid user name and/or password' } });
  await assert.rejects(M.fetch({ cfg, auth: { user: 'ab12', key: S }, from: 'a', to: 'b' }), (e) => e.code === 'AUTH');
  console.log('ok  Quelle mobile: Stundenplan und Hausaufgaben in einem Abgleich');

  // QR-Link so, wie ihn Untis zeigt (mit Schulnummer), auch mit Leerzeichen drumherum
  const q2 = M.parseQr('  untis://setschool?url=gaesdonck.webuntis.com&school=gaesdonck&user=MustMax20090101&key=JBSWY3DPEHPK3PXP&schoolNumber=5251900 ');
  assert.deepStrictEqual({ ...q2 }, { server: 'gaesdonck.webuntis.com', school: 'gaesdonck', user: 'MustMax20090101', key: 'JBSWY3DPEHPK3PXP' });
  assert.strictEqual(M.parseQr('https://gaesdonck.webuntis.com'), null);
  console.log('ok  QR-Link aus Untis mit Schulnummer');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

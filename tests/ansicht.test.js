// Prüft kleine Teile der Ansicht ohne Browser:
//   node tests/ansicht.test.js
// - Zulassungs-Check (views.js ckCard): Kopfzeile „alles erfüllt“ / „bisher alles erfüllt“ / „n Punkte nicht erfüllt“,
//   Klassen für das Einklappen auf dem Handy (open, ck-bad), alle Punkte stehen im Markup
// - Einrichtung (wizard.js rowNext): Tipp auf den Fachnamen füllt die Zeile leer → S → M → LK → ZK (nur Q2) → leer
// - Struktur und Farben (Paket 2), für Abitur 2028 und 2030: Fachfarben aus einer Quelle (constants.js fhue, auch für
//   Untis), drei Tabs mit Halbjahr-Umschalter (tab bleibt 'ov', 0–3, 'ab'), laufendes Halbjahr (hjNow), Halbjahre als
//   Liste mit Fachfarbe, Schnitte als Farbtabelle Fächer × Halbjahre, Abitur-Tab mit Farbskala statt Zahlenfeldern
//   (Anzeigen, Dialog, Speichern und Leeren), Fachfarbe im Kopf des Noten-Dialogs
const fs = require('fs'),
  vm = require('vm'),
  path = require('path'),
  assert = require('assert');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
// Kleine Attrappen statt Browser: #app und der Dialog sind schlichte Objekte, Felder im Dialog liegen in els
const app = { dataset: {}, innerHTML: '' },
  els = {};
const ctx = {
  console,
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  navigator: {},
  document: { querySelector: (q) => (q == '#app' ? app : els[q] || null), querySelectorAll: () => [] },
  UntisUI: { head: () => '<div class=seg></div>', view: () => '', key: () => '' },
  Cloud: { hint: () => '', changed() {} },
  Motion: { show() {} },
  record: () => false,
  trend: () => '',
};
vm.createContext(ctx);
vm.runInContext(['constants.js', 'state.js', 'calculation.js', 'views.js', 'dialogs.js', 'wizard.js'].map(src).join(';'), ctx);
const run = (code) => vm.runInContext(code, ctx);
let n = 0;
const t = (name, f) => {
  f();
  n++;
  console.log('ok  ' + name);
};

t('Zulassungs-Check: alles erfüllt, eingeklappt', () => {
  const h = run(`ckOpen = false; ckCard([{ l: 'A', s: 'ok' }, { l: 'B', s: 'ok' }])`);
  assert.match(h, /<b>Zulassung<\/b> <span>alles erfüllt<\/span>/);
  assert.match(h, /class="g ov-ck"/); // weder open noch ck-bad
  assert.match(h, /class="ck-i ok"/);
  assert.match(h, /aria-expanded="false"/);
  assert.match(h, /<li class="ok">A<\/li><li class="ok">B<\/li>/); // alle Punkte im Markup, das Ausblenden macht CSS
});

t('Zulassungs-Check: Prognose zählt als erfüllt („bisher“)', () => {
  const h = run(`ckCard([{ l: 'A', s: 'ok' }, { l: 'Block II (Prognose)', s: '' }])`);
  assert.match(h, /<span>bisher alles erfüllt<\/span>/);
  assert.doesNotMatch(h, /ck-bad/);
});

t('Zulassungs-Check: nicht Erfülltes nennt die Zahl, Klasse ck-bad', () => {
  let h = run(`ckCard([{ l: 'A', s: 'no' }, { l: 'B', s: 'ok' }, { l: 'C', s: '' }])`);
  assert.match(h, /<span>1 Punkt nicht erfüllt<\/span>/);
  assert.match(h, /class="g ov-ck ck-bad"/);
  assert.match(h, /class="ck-i no"/);
  h = run(`ckCard([{ l: 'A', s: 'no' }, { l: 'B', s: 'no' }])`);
  assert.match(h, /<span>2 Punkte nicht erfüllt<\/span>/);
});

t('Zulassungs-Check: aufgeklappt bleibt beim Neuzeichnen aufgeklappt', () => {
  const h = run(`ckOpen = true; ckCard([{ l: 'A', s: 'ok' }])`);
  assert.match(h, /class="g ov-ck open"/);
  assert.match(h, /aria-expanded="true"/);
  run('ckOpen = false');
});

t('Einrichtung: Fachname füllt die Zeile reihum', () => {
  const next = (c) => JSON.parse(run(`JSON.stringify(rowNext(${JSON.stringify(c)}))`));
  const E = ['', '', '', ''],
    S = ['S', 'S', 'S', 'S'],
    M = ['M', 'M', 'M', 'M'],
    LK = ['LK', 'LK', 'LK', 'LK'],
    ZK = ['', '', 'ZK', 'ZK'];
  assert.deepStrictEqual(next(E), S);
  assert.deepStrictEqual(next(S), M);
  assert.deepStrictEqual(next(M), LK);
  assert.deepStrictEqual(next(LK), ZK);
  assert.deepStrictEqual(next(ZK), E);
  assert.deepStrictEqual(next([]), S); // Fach noch nie angetippt
  // Gemischt: vom ersten belegten Halbjahr aus weiter
  assert.deepStrictEqual(next(['S', 'S', 'S', 'M']), M);
  assert.deepStrictEqual(next(['', '', 'S', 'S']), M);
  assert.deepStrictEqual(next(['', '', '', 'LK']), ZK);
  // Die Vorlage selbst wird nie verändert
  const z = next(E);
  z[0] = 'X';
  assert.deepStrictEqual(next(E), S);
});

// ---------------------------------------------------------------------------
// Paket 2: Struktur und Farben
// ---------------------------------------------------------------------------
const L = { LK: ['LK', 'LK', 'LK', 'LK'], S: ['S', 'S', 'S', 'S'], M: ['M', 'M', 'M', 'M'] };
// Laufbahn für Abitur 2028: LK Deutsch und Biologie, Projektkurs in der Q1 (freiwillig), Geschichte erst ab Q2 (ZK)
const s28 = {
  v: 1,
  y: 2028,
  cells: { de: L.LK, bi: L.LK, ma: L.S, en: L.S, sw: L.S, ge: ['', '', 'ZK', 'ZK'], re: L.M, sp: L.M, ku: ['M', 'M', '', ''] },
  af: { de: 1, bi: 2, ma: 3, en: 4 },
  sp: { pk: { name: 'Robotik' } },
  g: {
    'de.0': { f: 12 }, 'de.1': { f: 13 }, 'bi.0': { m: [{ n: 10, w: '' }], s: [8] }, 'ma.0': { f: 0 }, 'ma.1': { f: 7 },
    'en.0': { f: 9 }, 'sw.0': { f: 11 }, 're.0': { f: 14 }, 'ku.0': { f: 15 }, sp_pk: { f: 13 },
  },
  x: { 1: { s: 12, m: '' }, 2: { s: 9, m: 11 } },
  pf: {},
};
// Dieselbe Laufbahn für Abitur 2030: Projektkurs in der Q2 (Referenzfach Erdkunde), fünf Prüfungen
const s30 = JSON.parse(JSON.stringify(s28));
s30.y = 2030;
s30.sp = {};
s30.cells.ek = ['S', 'S', '', ''];
s30.af = { de: 1, bi: 2, ma: 3, en: 4, ek: 5 };
s30.pj = { ref: 'ek' };
delete s30.g.sp_pk;
s30.g['pk.2'] = { f: 10 };
s30.x[5] = { s: 13 };
const use = (s) => {
  ctx.__s = JSON.stringify(s);
  run('st = migrate(JSON.parse(__s)); tab = "ov"; hj = null;');
};
const J = (code) => JSON.parse(run(`JSON.stringify(${code})`));

t('Fachfarben: eine Quelle für Untis und Notenrechner', () => {
  // Werte wie bisher im Untis-Teil; Grund- und Leistungskurs gleich, alle Projektkurse gleich
  assert.deepStrictEqual(J(`['de', 'de-lk', 'ma', 'sw', 'if', 'es', 'e9'].map(fhue)`), [345, 345, 215, 100, 8, 325, 325]);
  assert.deepStrictEqual(J(`['pk', 'pk-pkku', 'pk-pkacbe', 'pk-pkku-lk'].map(fhue)`), [60, 60, 60, 60]);
  // Unbekanntes: fester Ton aus dem Namen (gleiche Rechnung wie früher in untis-ui.js)
  let h = 7;
  for (const c of 'stl') h = (h * 31 + c.charCodeAt(0)) % 360;
  assert.strictEqual(run(`fhue('stl')`), h);
  assert.strictEqual(run(`fhue('stl-lk')`), h);
  // Kurse im Rechner: Fach-ID, bis 2029 Projektkurs und Advanced Class in der Q1 wie alle Projektkurse
  assert.deepStrictEqual(J(`[chue({ id: 'ma', t: 'S' }), chue({ id: 'pk', t: 'PK' }), chue({ id: 'sp_ac', sp: 'ac', t: 'B' })]`), [215, 60, 60]);
  // untis-ui.js hat keine eigene Farbtabelle mehr, sondern nutzt fhue
  const u = src('untis-ui.js');
  assert.doesNotMatch(u, /de: 345/);
  assert.match(u, /hue = \(k\) => fhue\(US\.split\(k\)\.base\)/);
});

t('Halbjahr: laufendes Halbjahr aus dem Abiturjahr', () => {
  const at = (y, d) => run(`hjNow(${y}, new Date('${d}T12:00:00'))`);
  // Abitur 2028: Q1.1 ab August 2026, Q1.2 ab Februar 2027, Q2.1 ab August 2027, Q2.2 ab Februar 2028
  assert.deepStrictEqual(
    ['2026-07-31', '2026-08-01', '2026-12-15', '2027-01-31', '2027-02-01', '2027-08-01', '2028-02-01', '2028-09-01'].map((d) => at(2028, d)),
    [0, 0, 0, 0, 1, 2, 3, 3],
  );
  assert.strictEqual(at(2030, '2029-02-15'), 1);
  assert.strictEqual(at('undefined', '2027-03-01'), 0); // ohne Abiturjahr: Q1.1
});

t('Tabs: Übersicht | Halbjahre | Abitur, Halbjahr per Umschalter', () => {
  use(s28);
  const nav = () => app.innerHTML.match(/<nav class=tabs>(.*?)<\/nav>/)[1];
  run('tab = "ov"; render()');
  assert.strictEqual(app.dataset.view, 'ov');
  // drei Tabs, „Halbjahre“ zeigt aufs laufende Halbjahr (hier aus dem Abiturjahr berechnet)
  const now = run('hjNow(2028)');
  assert.strictEqual(nav(), `<button data-t="ov" class="on">Übersicht</button><button data-t="${now}" class="">Halbjahre</button><button data-t="ab" class="">Abitur</button>`);
  assert.doesNotMatch(app.innerHTML, /class=hjs/);
  // Halbjahr Q2.1: tab bleibt die Zahl 2, Ansicht 'q', Umschalter mit Q2.1 aktiv
  run('tab = 2; render()');
  assert.strictEqual(app.dataset.view, 'q');
  assert.match(nav(), /<button data-t="2" class="on">Halbjahre<\/button>/);
  const sw = app.innerHTML.match(/<div class=hjs role=group aria-label=Halbjahr>(.*?)<\/div>/)[1];
  assert.strictEqual((sw.match(/<button/g) || []).length, 4);
  assert.match(sw, /data-t=2 aria-pressed="true" class="on">Q2\.1</);
  assert.match(sw, /data-t=0 aria-pressed="false" class="">Q1\.1</);
  // zurück zur Übersicht und wieder „Halbjahre“: dasselbe Halbjahr (auch der Sprung zurück aus Untis/Klausuren
  // setzt tab nur auf den alten Wert)
  run('tab = "ab"; render()');
  assert.strictEqual(app.dataset.view, 'ab');
  assert.match(nav(), /<button data-t="2" class="">Halbjahre<\/button><button data-t="ab" class="on">Abitur<\/button>/);
  // events.js: data-t wird wie bisher zur Zahl
  assert.match(src('events.js'), /tab = d\.t == 'ov' \|\| d\.t == 'ab' \? d\.t : \+d\.t;/);
});

t('Halbjahre: schlanke Liste mit Fachfarbe, Status und Punkten', () => {
  use(s28);
  const h = run('qtab(0)');
  assert.doesNotMatch(h, /class="g row"/);
  const rows = h.match(/<button type=button class=qr [^]*?<\/button>/g);
  const n = run('courses().filter((c) => c.i == 0 || c.t == "B").length');
  assert.strictEqual(rows.length, n);
  assert.match(h, /<div class="g ql"><button type=button class=qr data-e="de\.0" style="--h:345"><span class=qn><b>Deutsch<\/b><span class="tg d">LK<\/span><\/span><small class="Pflicht">Pflicht<\/small><span class="pt f">12<small>2\+<\/small><\/span><\/button>/);
  // 0 Punkte: gestrichen (rot); vorläufig grau, Endnote blau; Projektkurs (Q1) in der Projektkurs-Farbe
  assert.match(h, /data-e="ma\.0" style="--h:215">.*?<small class="gestrichen">0 Punkte: nicht anrechenbar<\/small><span class="pt f">0/);
  assert.match(h, /data-e="bi\.0" style="--h:125">.*?<span class="pt v">9</);
  assert.match(h, /data-e="sp_pk" style="--h:60"><span class=qn><b>Projektkurs: Robotik<\/b><span class="tg d">Q1<\/span>/);
  // Abitur 2030: Projektkurs als Zeile in Q2.1, ohne Q1-Projektkurs
  use(s30);
  const h2 = run('qtab(2)');
  assert.match(h2, /data-e="pk\.2" style="--h:60"><span class=qn><b>Projektkurs<\/b><span class="tg d">PK<\/span>/);
  assert.doesNotMatch(run('qtab(0)'), /sp_pk/);
});

t('Schnitte: Farbtabelle Fächer × Halbjahre (Abitur 2028)', () => {
  use(s28);
  const h = run('snCard(solve().C)'),
    tr = h.split('<tr').slice(1),
    cols = (r) => (r.match(/<td/g) || []).length + (r.match(/colspan=2/g) || []).length;
  assert.match(tr[0], /<th><\/th><th>Q1\.1<\/th><th>Q1\.2<\/th><th>Q2\.1<\/th><th>Q2\.2<\/th><th>Ø<\/th>/);
  // eine Zeile je belegtem Fach (Reihenfolge wie in der Einrichtung), dazu Projektkurs; jede mit 4 + 1 Spalten
  const names = tr.slice(1, -1).map((r) => r.match(/<span class=dot><\/span>(.*?)<\/th>/)[1]);
  assert.deepStrictEqual(names, ['Deutsch', 'Englisch', 'Kunst', 'Geschichte', 'SoWi', 'Religion', 'Sport', 'Mathematik', 'Biologie', 'Projektkurs']);
  tr.slice(1).forEach((r) => assert.strictEqual(cols(r), 5, r));
  const row = (l) => tr.find((r) => r.includes('</span>' + l + '</th>'));
  // Deutsch: 12 und 13 farbig (Notenskala), Q2 belegt, aber ohne Note: „–“; Schnitt 12,5
  const de = row('Deutsch');
  assert.match(de, /^ style="--h:345"><th scope=row title="Deutsch">/);
  assert.match(de, new RegExp(`class="snc" data-e="de\\.0" style="--c:${run('col(12)')}" aria-label="Deutsch Q1\\.1: 12 Punkte">12<`));
  assert.match(de, /class="snc e" data-e="de\.2" aria-label="Deutsch Q2\.1: noch ohne Note">–</);
  assert.match(de, new RegExp(`<td class=sx><b class=mono style="--c:${run('col(12.5)')}">12,5</b></td></tr>`));
  // Geschichte erst ab Q2: Q1 leer; Kunst nur Q1
  assert.match(row('Geschichte'), /<\/th><td><\/td><td><\/td><td><button/);
  assert.match(row('Kunst'), /<\/button><\/td><td><\/td><td><\/td><td class=sx>/);
  // Biologie: vorläufige Note (aus mündlich und Klausur) zählt mit
  assert.match(row('Biologie'), />9<\/button>/);
  // Projektkurs (Q1, eine Note für beide Halbjahre): über Q1.1 und Q1.2
  assert.match(row('Projektkurs'), /title="Projektkurs: Robotik"><span class=dot><\/span>Projektkurs<\/th><td colspan=2><button type=button class="snc" data-e="sp_pk"/);
  // Halbjahresschnitt unten wie bisher (LK doppelt, Projektkurs in beiden Q1-Halbjahren)
  const q11 = run('wm(solve().C.filter((c) => c.i == 0 || c.t == "B"))');
  assert.strictEqual(q11, (2 * 12 + 2 * 9 + 0 + 9 + 11 + 14 + 15 + 13) / 10); // LK doppelt: Gewicht 10
  assert.match(tr[tr.length - 1], new RegExp(`<th scope=row>Ø</th><td class=sx><b class=mono style="--c:${run('col(' + q11 + ')')}">${run('f1(' + q11 + ')')}</b>`));
  assert.match(tr[tr.length - 1], /<td class=sx><\/td><td class=sx><\/td><td><\/td><\/tr>/); // Q2 noch ohne Noten
  // Übersicht nutzt die Tabelle statt der zwei Listen
  run('tab = "ov"; render()');
  assert.match(app.innerHTML, /<div class="g ov-sn"><h2>Schnitte<\/h2><table class=snt>/);
  assert.doesNotMatch(app.innerHTML, /Fachschnitte|Halbjahresschnitte/);
});

t('Schnitte: Farbtabelle ab Abitur 2030 mit Projektkurs in der Q2', () => {
  use(s30);
  const h = run('snCard(solve().C)'),
    pk = h.split('<tr').find((r) => r.includes('>Projektkurs</th>'));
  assert.match(pk, /^ style="--h:60">/);
  assert.match(pk, /<\/th><td><\/td><td><\/td><td><button type=button class="snc" data-e="pk\.2"[^>]*>10<\/button><\/td><td><button type=button class="snc e" data-e="pk\.3"/);
  assert.match(h, /<\/span>Erdkunde<\/th>/);
  assert.doesNotMatch(h, /colspan/);
});

t('Abitur-Tab: Farbskala statt Zahlenfeldern (2028: vier Prüfungen)', () => {
  use(s28);
  const h = run('ab()'),
    cards = h.split('<div class=g>').slice(1);
  assert.doesNotMatch(h, /<input/);
  assert.strictEqual(cards.length, 4);
  // Fach 1: schriftlich 12 farbig, mündlich leer („keine“); Ergebnis wie bisher
  assert.match(cards[0], /^<h2 class=fh style="--h:345"><span class=dot><\/span>Abiturfach 1: Deutsch<\/h2>/);
  assert.match(cards[0], new RegExp(`<h4>Schriftlich</h4><div class=ir><button type=button class="sc has" data-a=xe data-x="1\\.s" style="--c:${run('col(12)')}"><b>2\\+</b><small>12 Punkte</small></button></div>`));
  assert.match(cards[0], /<h4>Mündliche Zusatzprüfung \(optional\)<\/h4><div class=ir><button type=button class="sc" data-a=xe data-x="1\.m"><span>keine<\/span><\/button>/);
  assert.match(cards[0], /Ergebnis: 12 Punkte, in Block II 60/);
  // Fach 2 mit mündlicher Prüfung: (2 × 9 + 11) ÷ 3
  assert.match(cards[1], /data-x="2\.m" style="--c:[\d,]+"><b>2<\/b><small>11 Punkte/);
  assert.match(cards[1], /Ergebnis: 9,67 Punkte, in Block II 48/);
  // Fach 3 ohne Punkte: Prognose; Fach 4 nur eine (mündliche) Prüfung
  assert.match(cards[2], /data-x="3\.s"><span>Note wählen<\/span>/);
  assert.match(cards[2], /Prognose aus deinem Fachschnitt: \d+ Punkte/);
  assert.match(cards[3], /<h4>Mündlich<\/h4>/);
  assert.doesNotMatch(cards[3], /4\.m/);
});

t('Abitur-Tab ab 2030: fünf Prüfungen, Präsentation oder Besondere Lernleistung', () => {
  use(s30);
  let cards = run('ab()').split('<div class=g>').slice(1);
  assert.strictEqual(cards.length, 5);
  assert.match(cards[4], /^<h2 class=fh style="--h:150"><span class=dot><\/span>Abiturfach 5: Erdkunde \(Präsentationsprüfung\)<\/h2><h4>Präsentationsprüfung<\/h4>/);
  assert.match(cards[4], /data-x="5\.s" style="--c:[\d,]+"><b>1−<\/b><small>13 Punkte/);
  assert.doesNotMatch(cards[4], /5\.m/);
  run('st.bll = true');
  cards = run('ab()').split('<div class=g>').slice(1);
  assert.match(cards[4], /\(Besondere Lernleistung\)<\/h2><h4>Besondere Lernleistung: Arbeit und Kolloquium<\/h4>/);
  // Abiturfach ohne Fach: ohne Farbpunkt
  run('delete st.af.ek');
  assert.match(run('ab()'), /<h2 class=fh>Abiturfach 5: nicht gewählt/);
});

t('Abitur-Dialog: Farbskala, Speichern und Leeren', () => {
  use(s28);
  const dlg = (els['#dlg'] = { className: '', innerHTML: '', open: false, showModal() { this.open = true; }, close() { this.open = false; }, querySelector: () => null });
  run('xedit(2, "m")');
  assert.strictEqual(dlg.className, 'ed xd');
  assert.match(dlg.innerHTML, /^<h3 class=fh style="--h:125"><span class=dot><\/span>Abiturfach 2: Biologie<\/h3>/);
  assert.match(dlg.innerHTML, /<h4>Schriftlich<\/h4><div class=ir><button type=button class="sc has" data-a=sc data-ph="Note wählen" data-v="9" id=xs/);
  assert.match(dlg.innerHTML, /<h4>Mündliche Zusatzprüfung \(optional\)<\/h4><div class=ir><button type=button class="sc has" data-a=sc data-ph="keine" data-v="11" id=xm/);
  assert.strictEqual((dlg.innerHTML.match(/class=pc data-a=pc/g) || []).length, 16);
  assert.match(dlg.innerHTML, /data-a=pc data-p="">Feld leeren<\/button>/);
  assert.match(dlg.innerHTML, /<button class="bt pr" data-a=xsv data-n=2>Speichern<\/button>/);
  assert.ok(dlg.open);
  // 4. Fach: nur ein Feld
  run('xedit(4, "s")');
  assert.doesNotMatch(dlg.innerHTML, /id=xm/);
  assert.match(dlg.innerHTML, /<h4>Mündlich<\/h4>/);
  // Speichern: Punkte aus den Feldern (data-v), leeres Feld = gelöscht
  const field = (v) => ({ dataset: { v }, classList: { add() {}, remove() {} }, scrollIntoView() {} });
  els['#xs'] = field('14');
  els['#xm'] = field('');
  run('xedit(2, "s"); saveX(2)');
  assert.deepStrictEqual(J('st.x[2]'), { s: 14, m: '' });
  assert.strictEqual(run('exams()[1].e'), 14);
  assert.ok(!dlg.open);
  els['#xs'] = field('');
  run('saveX(2)');
  assert.deepStrictEqual(J('st.x[2]'), { s: '', m: '' });
  assert.strictEqual(run('exams()[1].e'), null);
  // 4. Fach: m bleibt unberührt
  els['#xs'] = field('8');
  delete els['#xm'];
  run('saveX(4)');
  assert.deepStrictEqual(J('st.x[4]'), { s: 8 });
  // events.js: Feld antippen und Speichern; das alte change für data-x gibt es nicht mehr
  const ev = src('events.js');
  assert.match(ev, /a == 'xe'/);
  assert.match(ev, /a == 'xsv'\) saveX\(\+d\.n\)/);
  assert.doesNotMatch(ev, /t\.dataset\.x/);
  delete els['#xs'];
  delete els['#dlg'];
});

t('Noten-Dialog: Fachfarbe im Kopf', () => {
  use(s28);
  const dlg = (els['#dlg'] = { className: '', innerHTML: '', showModal() {}, close() {}, querySelector: () => null });
  run('edit("ma.1")');
  assert.match(dlg.innerHTML, /^<h3 class=fh style="--h:215"><span class=dot><\/span>Mathematik<\/h3><div class=dbody>/);
  run('edit("sp_pk")');
  assert.match(dlg.innerHTML, /^<h3 class=fh style="--h:60"><span class=dot><\/span>Projektkurs: Robotik<\/h3>/);
  assert.match(dlg.innerHTML, /<button class="bt pr" data-a=sv data-k="sp_pk">Speichern<\/button><\/div><\/div>$/);
  delete els['#dlg'];
});

console.log(`\n${n} Prüfungen bestanden`);

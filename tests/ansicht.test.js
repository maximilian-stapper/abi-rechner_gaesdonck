// Prüft kleine Teile der Ansicht ohne Browser:
//   node tests/ansicht.test.js
// - Zulassungs-Check (views.js ckCard): Kopfzeile „alles erfüllt“ / „bisher alles erfüllt“ / „n Punkte nicht erfüllt“,
//   Klassen für das Einklappen auf dem Handy (open, ck-bad), alle Punkte stehen im Markup
// - Einrichtung (wizard.js rowNext): Tipp auf den Fachnamen füllt die Zeile leer → S → M → LK → ZK (nur Q2) → leer
// - Struktur und Farben (Paket 2), für Abitur 2028 und 2030: Fachfarben aus einer Quelle (constants.js fhue, auch für
//   Untis), drei Tabs mit Halbjahr-Umschalter (tab bleibt 'ov', 0–3, 'ab'), laufendes Halbjahr (hjNow), Halbjahre als
//   Liste mit Fachfarbe, Schnitte als Farbtabelle Fächer × Halbjahre, Abitur-Tab mit Farbskala statt Zahlenfeldern
//   (Anzeigen, Dialog, Speichern und Leeren), Fachfarbe im Kopf des Noten-Dialogs
// - Rechnen (Paket 3), für Abitur 2028 und 2030: Zielpunkte je Wunschnote (zielG), Rechnen ohne Speichern (whatIf),
//   nötiger Schnitt für die Wunschnote (need, von Hand nachgerechnet und gegen die Nachbarwerte geprüft), Texte der
//   Wunschnote-Zeile, Wunschnote festlegen, Vorschau im Noten- und Prüfungs-Dialog, weicher Wechsel der Hochrechnung
// - Analyse mit der eigenen KI (prompt.js KiText): Text für 2028 und 2030 vollständig und nachgerechnet, ohne Namen,
//   Stand unverändert; Box „Wunschnote“ aufklappbar mit Kopieren/Teilen; Datenschutztext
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
  Motion: { show() {}, paint: (el, h) => (el.innerHTML = h), tap: (b, f) => f(), run() {} },
  // Fenster (sheet.js): öffnet bzw. schließt die Attrappe #dlg sofort
  Sheet: {
    open() {
      const d = els['#dlg'];
      if (d && !d.open) d.showModal();
    },
    close() {
      const d = els['#dlg'];
      if (d && d.open !== false) d.close && d.close();
    },
  },
  record: () => false,
  trend: () => '',
  setTimeout,
};
vm.createContext(ctx);
vm.runInContext(['constants.js', 'state.js', 'calculation.js', 'views.js', 'prompt.js', 'dialogs.js', 'wizard.js'].map(src).join(';'), ctx);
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

// ---------------------------------------------------------------------------
// Paket 3: Rechnen
// ---------------------------------------------------------------------------
// Beispiellaufbahn aus tests/rechner.test.js (Abitur 2030, alle Kurse mit Endnote): Block I 416,
// Prüfungen 44 + 44 + 28 + 36 + 48 = 200, gesamt 616 → 2,2
const gB = {},
  putB = (id, a) => a.forEach((p, i) => p != null && (gB[id + '.' + i] = { f: p }));
putB('en', [10, 10, 10, 10]);
putB('bi', [12, 12, 12, 12]);
putB('de', [9, 9, 9, 9]);
putB('ma', [11, 11, 11, 11]);
putB('sw', [8, 8, 8, 8]);
putB('ge', [null, null, 7, 7]);
putB('re', [15, 15, 3, 3]);
putB('sp', [12, 12, 12, 12]);
putB('ku', [14, 14]);
putB('ph', [6, 6, 6, 6]);
putB('ek', [5, 5]);
putB('pk', [null, null, 13, 13]);
const b30 = {
  v: 1,
  y: 2030,
  cells: { en: L.LK, bi: L.LK, de: L.S, ma: L.S, sw: L.S, ge: ['', '', 'ZK', 'ZK'], re: L.M, sp: L.M, ku: ['M', 'M', '', ''], ph: ['S', 'S', 'S', 'M'], ek: ['S', 'S', '', ''] },
  af: { en: 1, bi: 2, de: 3, sw: 4, ma: 5 },
  sp: {},
  g: gB,
  pf: {},
  pj: { ref: 'ek' },
  vk: 0,
  x: { 1: { s: 11 }, 2: { s: 10, m: 13 }, 3: { s: 7 }, 4: { s: 9 }, 5: { s: 12 } },
};
// Text als Teil eines regulären Ausdrucks: alle Sonderzeichen maskieren (auch \)
const reEsc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const cp = (o) => JSON.parse(JSON.stringify(o)),
  G = () => run('tot(solve()).G');
// Unabhängige Probe: alle Kurse ohne Endnote (bzw. nur die Prüfungen) auf v setzen und echt rechnen
const reaches = (z, ex, v) =>
  run(`(() => {
    const keep = st;
    st = JSON.parse(JSON.stringify(st));
    if (!${ex}) courses().forEach((c) => { if (!pts(c).fin) st.g[c.k] = { f: ${v} }; });
    exams().forEach((e) => { if (e.e == null) st.x[e.n] = { ...st.x[e.n], s: ${v} }; });
    const r = solve(), T = r && tot(r), ok = !!r && T.pass && T.G >= zielG(${z});
    st = keep;
    return ok;
  })()`);

t('Wunschnote: nötige Gesamtpunkte genau an den Notengrenzen', () => {
  for (let t10 = 10; t10 <= 40; t10++) {
    const z = t10 / 10,
      g = run(`zielG(${z})`);
    assert.strictEqual(run(`grade(${g})`), run(`f1(${z})`), 'Note bei zielG(' + z + ')');
    if (g > 300) assert.notStrictEqual(run(`grade(${g - 1})`), run(`f1(${z})`), 'einen Punkt darunter');
  }
  assert.deepStrictEqual(J('[zielG(1), zielG(1.5), zielG(2.2), zielG(4)]'), [823, 733, 607, 300]);
});

t('Rechnen ohne Speichern (whatIf): ändert nichts am Stand', () => {
  use(b30);
  const before = run('JSON.stringify(st)');
  assert.strictEqual(G(), 616);
  // Prüfung 5 mit 15 statt 12 Punkten: 616 + 4 × 3 = 628
  assert.strictEqual(run('whatIf((s) => (s.x[5] = { s: 15 })).T.G'), 628);
  // Kursnote: ungespeicherte Noten über pts(c, g)
  assert.strictEqual(run('pts(courses().find((c) => c.k == "ma.0"), { m: [{ n: 14, w: "" }], s: [12] }).p'), 13);
  assert.strictEqual(run('JSON.stringify(st)'), before);
  assert.strictEqual(G(), 616);
  // auch bei einem Fehler im Änderungsteil bleibt der echte Stand
  assert.throws(() => run('whatIf(() => { throw new Error("x"); })'));
  assert.strictEqual(run('JSON.stringify(st)'), before);
});

t('Wunschnote ab 2030: eine offene Prüfung, von Hand nachgerechnet', () => {
  const s = cp(b30);
  delete s.x[5]; // 5. Prüfung offen: G = 416 + 44 + 44 + 28 + 36 + 4v = 568 + 4v
  use(s);
  // 2,2 braucht 607: 4v ≥ 39 → v ≥ 9,75; in Zehnteln 9,8, als ganze Punkte 10
  assert.deepStrictEqual(J('need(2.2, true)'), { n: 1, ok: true, v: 9.8 });
  assert.deepStrictEqual(J('need(2.2, false)'), { n: 1, ok: true, v: 9.8 }); // alle Kurse haben Endnoten
  assert.ok(reaches(2.2, true, 10) && !reaches(2.2, true, 9));
  // 2,0 braucht 643: 4v ≥ 75 geht mit höchstens 15 Punkten nicht
  assert.deepStrictEqual(J('need(2.0, true)'), { n: 1, ok: false, v: null });
  // Box (eine offene Prüfung: Note zu den ganzen Punkten, 10 P = 2−)
  run('st.ziel = 2.2');
  assert.strictEqual(run('zielBox()'), '<div class="g zb"><button type=button class=zb-hd data-a=zb aria-expanded="false"><span>Wunschnote <b>2,2</b></span><span class="zr">2− nötig</span><i class=ck-ch aria-hidden=true></i></button><div class=zb-x></div></div>');
  assert.strictEqual(run('zielBox(true)'), '<button type=button class="g zb" data-a=ziel><span>Wunschnote <b>2,2</b></span><span class="zr">Prüfungen 2− nötig</span></button>');
  run('st.ziel = 2.0');
  assert.match(run('zielBox()'), /<span class="zr zno">nicht erreichbar<\/span>/);
  assert.match(run('zielBox(true)'), /<span class="zr zno">Prüfungen reichen nicht<\/span>/);
  // Abitur-Tab: Box über den Prüfungen; Übersicht: Box direkt unter dem Kasten mit Verlauf
  assert.match(run('ab()'), /^<button type=button class="g zb" data-a=ziel><span>Wunschnote <b>2,0<\/b>/);
  run('tab = "ov"; render()');
  assert.match(app.innerHTML, /Kursen mit Endnote<\/small><\/div><div class="g zb"><button type=button class=zb-hd data-a=zb/);
  assert.doesNotMatch(app.innerHTML.split('class="g zb"')[0], /Wunschnote/); // nichts mehr unter der großen Zahl
  // Alles fertig: erreicht bzw. nicht erreicht, im Abitur-Tab keine Box
  use(b30);
  run('st.ziel = 2.2');
  assert.match(run('zielBox()'), /<span class="zr zok">✓ erreicht<\/span>/);
  assert.strictEqual(run('zielBox(true)'), '');
  run('st.ziel = 2.1');
  assert.match(run('zielBox()'), /<span class="zr zno">nicht erreicht<\/span>/);
});

t('Wunschnote: alles ohne Endnote zählt als offen, kleinster Schnitt in Zehnteln', () => {
  for (const y of [2028, 2030]) {
    const s = cp(b30);
    s.y = y;
    if (y < 2030) {
      delete s.pj;
      delete s.x[5];
    }
    // Q2.2 noch offen: Deutsch nur vorläufig (mündlich 9), Mathe und Sport ohne Note, Prüfungen 3 und 4 offen
    s.g['de.3'] = { m: [{ n: 9, w: '' }] };
    delete s.g['ma.3'];
    delete s.g['sp.3'];
    delete s.x[3];
    delete s.x[4];
    use(s);
    const open = run('courses().filter((c) => !pts(c).fin).length');
    assert.strictEqual(open, 3);
    for (const z of [1.8, 2.0, 2.4, 3.0]) {
      for (const ex of [false, true]) {
        const q = J(`need(${z}, ${ex})`);
        assert.strictEqual(q.n, (ex ? 0 : 3) + 2, `${y} ${z} ${ex}`);
        if (!q.ok) {
          assert.ok(!reaches(z, ex, 15), `${y} ${z} ${ex}: mit 15 erreichbar`);
          continue;
        }
        // reicht genau ab v, 0,1 darunter nicht
        assert.ok(reaches(z, ex, q.v), `${y} ${z} ${ex}: v = ${q.v} reicht nicht`);
        if (q.v > 0) assert.ok(!reaches(z, ex, Math.round(q.v * 10 - 1) / 10), `${y} ${z} ${ex}: weniger als ${q.v} reicht auch`);
      }
    }
    // Übersicht rechnet die vorläufige Deutschnote mit ein, der Abitur-Tab lässt sie stehen: andere Zahl möglich
    assert.ok(J('need(2.4, false)').ok && J('need(2.4, true)').ok);
  }
});

t('Wunschnote: „schon sicher“ und Wunschnote festlegen', () => {
  // Abitur 2028 (Laufbahn wie oben, 597 → 2,3, genau 38 belegte Kurse): nur Religion Q2.1 offen (vorläufig 3 Punkte).
  // Mit 0 Punkten gälte sie als nicht belegt, dann fehlte ein Kurs: also nicht „sicher“, sondern 1 Punkt nötig.
  const s = cp(b30);
  s.y = 2028;
  delete s.pj;
  delete s.x[5];
  s.g['re.2'] = { m: [{ n: 3, w: '' }] };
  use(s);
  assert.strictEqual(run('grade(tot(solve()).G)'), '2,3');
  assert.deepStrictEqual(J('need(2.5, false)'), { n: 1, ok: true, v: 0.1 });
  run('st.ziel = 2.5');
  assert.match(run('zielBox()'), /<span class="zr">5− nötig<\/span>/);
  // Mit einem weiteren, freiwilligen Kurs (Informatik Q2.1) schadet auch eine 0 nicht mehr: schon sicher
  s.cells.if = ['', '', 'S', ''];
  s.g['re.2'] = { f: 3 };
  use(s);
  run('st.ziel = 2.5');
  assert.deepStrictEqual(J('need(2.5, false)'), { n: 1, ok: true, v: 0 });
  assert.match(run('zielBox()'), /<span class="zr zok">✓ sicher<\/span>/);
  // ohne Wunschnote: Box zum Festlegen in der Übersicht, nichts im Abitur-Tab
  run('delete st.ziel');
  assert.strictEqual(run('zielBox()'), '<div class="g zb"><button type=button class=zb-hd data-a=zb aria-expanded="false"><span>Wunschnote</span><span class="zr lk">festlegen</span><i class=ck-ch aria-hidden=true></i></button><div class=zb-x></div></div>');
  assert.strictEqual(run('zielBox(true)'), '');
  assert.doesNotMatch(run('ab()'), /class="g zb"/);
  // Dialog: 1,0 bis 4,0 in Zehnteln, in der Notenskala gefärbt; speichern und löschen
  const dlg = (els['#dlg'] = { className: '', innerHTML: '', open: false, showModal() { this.open = true; }, close() { this.open = false; } });
  run('zedit()');
  assert.strictEqual((dlg.innerHTML.match(/data-a=zs data-z=\d+/g) || []).length, 31);
  assert.match(dlg.innerHTML, new RegExp(`data-a=zs data-z=10 style="--c:${run('col(14)')}"><b>1,0</b>`));
  assert.match(dlg.innerHTML, /data-z=40 style="--c:[\d,]+"><b>4,0<\/b>/);
  assert.doesNotMatch(dlg.innerHTML, /Kein Ziel/);
  run('saveZ("15")');
  assert.strictEqual(run('st.ziel'), 1.5);
  assert.ok(!dlg.open);
  run('zedit()');
  assert.match(dlg.innerHTML, /class="pc sel" data-a=zs data-z=15/);
  assert.match(dlg.innerHTML, /data-a=zs data-z="">Kein Ziel/);
  run('saveZ("")');
  assert.strictEqual(run('st.ziel'), undefined);
  // Laden: ungültige Wunschnoten fallen weg
  const m = (z) => run(`migrate(${JSON.stringify({ ...s, ziel: z })}).ziel`);
  assert.strictEqual(m(1.5), 1.5);
  assert.strictEqual(m(0.5), undefined);
  assert.strictEqual(m('x'), undefined);
  // events.js kennt die Aktionen
  const ev = src('events.js');
  assert.match(ev, /a == 'ziel'\) zedit\(\)/);
  assert.match(ev, /a == 'zs'\) saveZ\(d\.z\)/);
  delete els['#dlg'];
});

t('Wunschnote: Nötiges als Note statt Punkte', () => {
  const N = (v, n) => run(`zielN({ v: ${v}, n: ${n} })`);
  // Schnitt: (17 − Punkte) ÷ 3, auf Zehntel abgerundet, damit die genannte Note sicher reicht
  assert.deepStrictEqual([N(11.5, 3), N(11, 3), N(11.4, 3), N(14, 3), N(5, 3), N(0.1, 3)], ['1,8', '2,0', '1,8', '1,0', '4,0', '5,6']);
  for (let v = 0.1; v <= 14; v += 0.1) {
    const t = N(v, 3),
      p = 17 - 3 * parseFloat(t.replace(',', '.')); // Punkte, die der genannten Note entsprechen
    assert.ok(p >= v - 1e-9, `${v} P → ${t} reicht nicht`);
    assert.ok(p - 0.3 < v + 1e-9, `${v} P → ${t} ist strenger als nötig`);
  }
  // nur eines offen: ganze Punkte als Note mit Tendenz; über 14 Punkte 1+
  assert.deepStrictEqual([N(11.2, 1), N(12, 1), N(9.8, 1), N(14.5, 3), N(15, 2)], ['2+', '2+', '2−', '1+', '1+']);
});

t('Halbjahre: Halbjahresschnitt mit „benötigt“ als Note', () => {
  for (const y of [2028, 2030]) {
    const s = cp(b30);
    s.y = y;
    if (y < 2030) delete s.pj;
    delete s.x[3];
    delete s.x[4];
    delete s.g['ma.3'];
    use(s);
    const card = (i) => run(`qtab(${i})`).match(/<small>Halbjahresschnitt[^]*?<\/div><small>(.*?)<\/small><\/div>/)[1],
      note = (i) => run(`qtab(${i})`).match(/<div class="big mono" style="font-size:34px">(.*?)<\/div>/)[1],
      tn = (t) => Math.round(parseFloat(t.replace(',', '.')) * 10);
    // ohne Wunschnote: wie bisher die Punkte
    assert.match(card(0), /^\d+,\d Punkte$/);
    for (const z of [1.9, 2.2, 2.6]) {
      run(`st.ziel = ${z}`);
      const q = J(`need(${z}, false)`);
      assert.ok(q.ok && q.v > 0, `${y} ${z}: Wunschnote soll eine Zahl ergeben`);
      const nd = run(`zielN(need(${z}, false))`),
        dec = /^\d,\d$/.test(nd);
      assert.ok(dec || nd == '1+', nd);
      for (const i of [0, 1, 2, 3]) {
        // grün genau dann, wenn die große Note des Halbjahrs mindestens so gut ist wie die nötige (bei 1+: die Punkte)
        const a = run(`wm(courses().filter((c) => c.i == ${i} || (c.t == 'B' && ${i} < 2)).map((c) => ({ ...c, ...pts(c) })).filter((c) => c.p != null))`),
          ok = dec ? tn(note(i)) <= tn(nd) : a >= run(`zielV(need(${z}, false))`);
        assert.strictEqual(card(i), `<span class=${ok ? 'zok' : 'zno'}>benötigt ${nd}</span>`, `${y} ${z} Q${i}`);
        assert.doesNotMatch(card(i), /Punkte/);
      }
    }
    // 2028: es gibt eine Wunschnote, bei der manche Halbjahre die nötige Note haben (grün) und andere nicht (rot).
    // (2030 springt der Schnitt hier in Zweierschritten, weil nur drei Dinge offen sind; die Farben prüft die Schleife oben.)
    const both = y > 2028 || [...Array(21)].some((_, j) => {
      run(`st.ziel = ${(15 + j) / 10}`);
      const all = [0, 1, 2, 3].map(card).join(' ');
      return all.includes('zok') && all.includes('zno');
    });
    assert.ok(both, `${y}: keine Wunschnote mit grün und rot`);
    // nicht erreichbar: kein „benötigt“, wieder die Punkte
    run('st.ziel = 1.0');
    assert.ok(!J('need(1.0, false)').ok);
    assert.doesNotMatch(card(0), /benötigt/);
    // Halbjahr noch ganz ohne Noten: „benötigt“ ohne Farbe
    const s2 = cp(s);
    Object.keys(s2.g).filter((k) => /\.3$/.test(k)).forEach((k) => delete s2.g[k]);
    use(s2);
    run('st.ziel = 2.6');
    assert.strictEqual(note(3), '–');
    assert.strictEqual(card(3), `<span>benötigt ${run('zielN(need(2.6, false))')}</span>`);
  }
});

t('Vorschau im Noten- und Prüfungs-Dialog', () => {
  use(b30);
  const el = (els['#dlg .dh span'] = { innerHTML: '', querySelectorAll: () => [] });
  const plain = () => el.innerHTML.replace(/ data-n=\w+/g, ''); // data-n: welcher Wert (motion-zahl.js Richtung)
  run('__re = readEdit; __rx = readX'); // echte Funktionen merken, unten zurück
  // Noten-Dialog Mathe Q1.1 (Endnote 11): ungespeichert 15 → Kursnote 11 → 15, Abi 616 + 4 = 620 → 2,2 bleibt
  run('readEdit = () => ({ m: [], s: [], f: 15 }); pvOf = { k: "ma.0" }; preview()');
  const g1 = run('grade(whatIf((s) => (s.g["ma.0"] = { f: 15 })).T.G)');
  assert.strictEqual(plain(), `Kursnote 11 → <b>15</b> · Abi ` + (g1 == '2,2' ? '<b>2,2</b>' : `2,2 → <b>${g1}</b>`));
  // nichts geändert: nur die Werte
  run('readEdit = () => ({ f: 11 }); preview()');
  assert.strictEqual(plain(), 'Kursnote <b>11</b> · Abi <b>2,2</b>');
  // Prüfungs-Dialog: Prüfung 5 mit 15 statt 12 → 628 → 2,1
  run('readX = () => ({ s: 15 }); pvOf = { n: 5 }; preview()');
  assert.strictEqual(plain(), 'Abi 2,2 → <b>2,1</b>');
  // Prüfung geleert: Prognose aus dem Fachschnitt
  run('readX = () => ({ s: "" }); preview()');
  assert.match(plain(), /^Abi 2,2(?: → <b>\d,\d<\/b>)?$|^Abi <b>2,2<\/b>$/);
  // ohne offenen Dialog (kein Skalenkopf) passiert nichts
  delete els['#dlg .dh span'];
  run('preview()');
  // Der echte Stand bleibt unberührt, die Original-Funktionen kommen zurück
  assert.strictEqual(G(), 616);
  run('readEdit = __re; readX = __rx; pvOf = null');
  // pick() rechnet die Vorschau nach jeder Note neu
  assert.match(src('dialogs.js'), /paint\(a, p\);\s*syncSc\(\);\s*preview\(\);/);
  assert.match(src('events.js'), /closest\('#mr'\)\) preview\(\)/);
});

t('Noten-Dialog: Sprung zum Feld „Schriftlich“ (Klausuren-Tab „Note eintragen“)', () => {
  use(s28);
  // Attrappe: zwei Klausuren eingetragen, eine leer; ohne leeres Feld kommt ein neues dazu
  const mk = (v) => ({ dataset: { v }, classList: { add() {}, remove() {} }, scrollIntoView() {} });
  let fields = [mk('8'), mk('')],
    added = 0;
  const sr = { insertAdjacentHTML() { added++; fields.push(mk('')); }, get lastElementChild() { return { querySelector: () => fields[fields.length - 1] }; } };
  els['#sr'] = sr;
  els['#dlg'] = { className: '', innerHTML: '', showModal() {}, querySelector: () => fields[0], querySelectorAll: (q) => (q == '#sr .sc' ? fields : []) };
  run('edit("bi.0", "s")');
  assert.strictEqual(added, 0); // das leere Feld wird genommen
  fields = [mk('8')];
  run('edit("bi.0", "s")');
  assert.strictEqual(added, 1); // neues Feld
  assert.match(src('untis-ui.js'), /edit\(k, 's'\)/);
  delete els['#sr'];
  delete els['#dlg'];
});

t('Hochrechnung: weicher Wechsel mit ▲/▼', () => {
  use(b30);
  run('shownG = null; tab = "ov"; render()');
  assert.match(app.innerHTML, /<div class="big mono"><span class=roll><span>2,2<\/span><\/span><\/div>/); // erste Anzeige: nichts
  // besser: 5. Prüfung 15 → 2,1, alte Zahl als data-was, ▲ 0,1
  run('st.x[5] = { s: 15 }; render()');
  assert.match(app.innerHTML, /<span class=roll><span data-was="2,2" data-dir="up">2,1<\/span><span class="dl up">▲ 0,1<\/span><\/span>/);
  // gleich geblieben: nichts
  run('render()');
  assert.match(app.innerHTML, /<span class=roll><span>2,1<\/span><\/span>/);
  // schlechter: ▼
  run('st.x[5] = { s: 5 }; render()');
  assert.match(app.innerHTML, /<span data-was="2,1" data-dir="dn">(\d,\d)<\/span><span class="dl dn">▼ \d,\d<\/span>/);
  // nach „nicht bestanden“ und zurück: gleitet, aber ohne Zahl
  run('st.x = {}; st.g = {"de.0": {f: 1}}; render()');
  run('st.g = JSON.parse(__s).g; st.x = JSON.parse(__s).x; render()');
  assert.doesNotMatch(app.innerHTML, /NaN/);
  // motion-zahl.js: alte Zahl gleitet weg, neue herein (Richtung nach data-dir), nur in derselben Ansicht, Feder soft;
  // ▲/▼ verblasst per JavaScript (Rest in tests/bewegung-zahl.test.js)
  const mo = src('motion-zahl.js');
  assert.match(mo, /if \(s\.first \|\| s\.fresh\) return/);
  assert.match(mo, /ease\('soft'\)/);
  assert.doesNotMatch(src('motion.css'), /m-dl/);
});

// ---------------------------------------------------------------------------
// Analyse mit der eigenen KI (prompt.js)
// ---------------------------------------------------------------------------
const D = 'new Date(2026, 11, 15)';
// Laufbahn mit offenen Kursen, vorläufigen Noten und offenen Prüfungen (beide Ordnungen)
const kiState = (y) => {
  const s = cp(b30);
  s.y = y;
  s.ziel = 1.8;
  s.g['de.3'] = { m: [{ n: 9, w: '' }, { n: 12, w: 2 }], s: [10] }; // vorläufig mit Gewicht
  delete s.g['ma.3'];
  delete s.g['sp.3'];
  delete s.x[3];
  delete s.x[4];
  if (y < 2030) {
    delete s.pj;
    delete s.x[5];
    s.sp = { pk: { name: 'Robotik-Geheimprojekt' } };
    s.g.sp_pk = { f: 13 };
  } else {
    s.pj = { ref: 'ek', name: 'Robotik-Geheimprojekt' };
    s.vk = 2;
  }
  return s;
};

for (const y of [2028, 2030]) {
  t(`KI-Text ${y}: Regeln, Kurse, Einzelnoten, Prüfungen, Stand`, () => {
    use(kiState(y));
    const before = run('JSON.stringify(st)'),
      tx = run(`KiText.build(${D})`),
      nu = y >= 2030,
      w = nu ? 4 : 5;
    assert.strictEqual(run('JSON.stringify(st)'), before, 'der Stand darf sich nicht ändern');
    assert.match(tx, /^Du bist mein persönlicher Abitur-Coach\. Ich gehe in NRW in die gymnasiale Oberstufe und mache \d{4} Abitur\. Heute ist der 15\.12\.2026/);
    for (const bad of ['undefined', 'NaN', '[object', 'null', 'Robotik']) assert.ok(!tx.includes(bad), `${y}: „${bad}“ im Text`);
    // Regeln der richtigen Ordnung
    if (nu) {
      assert.match(tx, /APO-GOSt \(2027\)/);
      assert.match(tx, /genau 36/);
      assert.match(tx, /fünf Abiturprüfungen/);
      assert.match(tx, /× 4 \(höchstens 300\)/);
    } else {
      assert.match(tx, /bis zum Abitur 2029 geltenden Fassung/);
      assert.match(tx, /35 bis 40 Halbjahresergebnisse/);
      assert.match(tx, /vier Abiturprüfungen/);
      assert.match(tx, /× 5 \(höchstens 300\)/);
      assert.doesNotMatch(tx, /× 4(?!\d)/); // „× 40“ in Block I ist richtig
    }
    assert.match(tx, /Abinote = \(1020 − Gesamtpunkte\) ÷ 18, auf Zehntel abgerundet/);
    // jeder Kurs mit Punkten und Status laut Hochrechnung
    const cs = J('courses().filter((c) => c.t != "B").map((c) => ({ k: c.k, id: c.id, i: c.i, p: pts(c).p, fin: pts(c).fin }))'),
      r = J('(() => { const r = solve(); return { must: [...r.must], keys: [...r.keys] }; })()');
    for (const c of cs) {
      const line = tx.split('\n').find((l) => l.startsWith('- ' + run(`FN('${c.id}')`) + ' ') || l.startsWith('- ' + run(`FN('${c.id}')`) + ':'));
      assert.ok(line, `${y}: keine Zeile für ${c.id}`);
      const sem = ['Q1.1', 'Q1.2', 'Q2.1', 'Q2.2'][c.i],
        stt = r.must.includes(c.k) ? 'Pflicht' : r.keys.includes(c.k) ? 'zählt' : 'gestrichen',
        part = line.split(' | ').find((x) => x.includes(sem + ' '));
      assert.ok(part, `${y}: ${c.k} fehlt`);
      if (c.p == null) assert.match(part, new RegExp(`noch keine Note \\(Rechner setzt \\d+(,\\d)? P an; ${stt}\\)`), part);
      else if (c.fin) assert.ok(part.includes(`${c.p} P (Endnote; ${stt})`), part);
      else assert.ok(part.includes(`${c.p} P (vorläufig aus `) && part.includes(stt + ')'), part);
    }
    // Einzelnoten mit Gewicht, Abiturfächer, Pflichtfach-Zuordnung
    // mündlich (9 + 2 × 12) ÷ 3 = 11, Klausur 10, je zur Hälfte: 10,5 → 11
    assert.match(tx, /Q2\.2 11 P \(vorläufig aus mündlich 9, 12 mit Gewicht 2; Klausuren 10; Pflicht\)/);
    assert.match(tx, /- Englisch \(Leistungskurs, Abiturfach 1\):/);
    assert.match(tx, /- Zuordnung der Pflichtfächer im Rechner: /);
    // Prüfungen: eingetragene mit Block-II-Punkten, offene mit der Prognose des Rechners
    const ex = J('exams()'),
      exb = tx.split('Meine Abiturprüfungen:\n')[1].split('\n\n')[0].split('\n');
    assert.strictEqual(exb.length, ex.length);
    for (const e of ex) {
      const l = exb[e.n - 1];
      assert.ok(l.startsWith(e.n + '. '), l);
      if (e.e != null) assert.ok(l.includes(`in Block II ${e.eb}`), l);
      else assert.ok(l.includes(`der Rechner setzt ${run(`guess(solve(), '${e.id}', ${e.n})`)} an`), l);
    }
    if (nu) assert.match(exb[4], /^5\. Mathematik, Präsentationsprüfung: /);
    // Stand wie in der App
    const T = J('tot(solve())'),
      gt = run(`grade(${T.G})`);
    assert.ok(tx.includes(`Hochrechnung ${gt} mit ${T.G} von 900 Gesamtpunkten`), 'Hochrechnung');
    // Notenstufen: nächste bessere Note mit Abstand, Puffer nach unten
    const g10 = Math.round(parseFloat(gt.replace(',', '.')) * 10),
      nx = (g10 - 1) / 10;
    assert.ok(tx.includes(`bessere Noten ${run(`f1(${nx})`)} ab ${run(`zielG(${nx})`)} (+${run(`zielG(${nx})`) - T.G})`), 'Notenstufen');
    assert.ok(tx.includes(`bei ${T.G - run(`zielG(${g10 / 10})`) + 1} Gesamtpunkten weniger rutsche ich auf ${run(`f1(${(g10 + 1) / 10})`)}`), 'Puffer');
  });

  t(`KI-Text ${y}: Was-wäre-wenn, Hebel und Wunschnote nachgerechnet`, () => {
    use(kiState(y));
    const tx = run(`KiText.build(${D})`),
      w = y >= 2030 ? 4 : 5,
      T = J('tot(solve())');
    // Szenarien: wie Hochrechnung = Stand; mehr Punkte nie schlechter
    const sc = ['alles wie in der Hochrechnung', 'überall 1 Punkt besser', 'überall eine ganze Note besser (3 Punkte)', 'überall 15 Punkte'].map((l) => {
      const m = new RegExp(`- ${reEsc(l)}[^:]*: (\\d,\\d) \\((\\d+) Punkte\\)`).exec(tx);
      assert.ok(m, `${y}: Szenario „${l}“ fehlt`);
      return +m[2];
    });
    assert.strictEqual(sc[0], T.G);
    assert.ok(sc[0] <= sc[1] && sc[1] <= sc[2] && sc[2] <= sc[3], sc.join(' '));
    const worse = +/überall eine ganze Note schlechter: \d,\d \((\d+) Punkte\)/.exec(tx)[1];
    assert.ok(worse <= sc[0]);
    // Hebel: eine offene Prüfung eine Note besser = 3 × Gewicht (wenn sie nicht schon bei 13+ angesetzt ist)
    const ex3 = run('guess(solve(), exams()[2].id, 3)');
    if (ex3 <= 12) assert.match(tx, new RegExp(`Abiturprüfung 3 \\([^)]+\\) \\+${3 * w} Punkte \\(dann \\d,\\d\\)`));
    // jede Zahl im Hebel stimmt mit einer eigenen Rechnung (alle anderen Offenen fest auf der Hochrechnung)
    const lev = [...tx.matchAll(/(Abiturprüfung (\d)|([A-ZÄÖÜ][a-zäöüß. ]+) (Q\d\.\d)(?: \(LK\))?) \+(\d+) Punkte \(dann (\d,\d)\)/g)];
    assert.ok(lev.length >= 3, `${y}: zu wenige Hebel`);
    const check = (fix) =>
      run(`(() => { const r = solve(), o = KiText._t.open(r), w = whatIf((s) => {
        o.cs.forEach((x) => (s.g[x.k] = { f: x.base })); o.ex.forEach((x) => (s.x[x.n] = { ...s.x[x.n], s: x.base }));
        ${fix}
      }); return w.T.G; })()`);
    const G0 = check(''),
      [m] = lev.filter((x) => x[2]);
    if (m) assert.strictEqual(check(`s.x[${m[2]}] = { ...s.x[${m[2]}], s: Math.min(15, o.ex.find((x) => x.n == ${m[2]}).base + 3) };`) - G0, +m[5]);
    // Wunschnote mit den Zahlen aus need()
    const a = J('need(1.8, false)'),
      b = J('need(1.8, true)');
    assert.ok(tx.includes(`Wunschnote 1,8 (ab ${run('zielG(1.8)')} Gesamtpunkten): `));
    if (a.ok && a.v) assert.ok(tx.includes(`in allem noch Offenen im Schnitt ${run(`f1(${a.v})`).replace(/,0$/, '')} Punkte (Note ${run('zielN(need(1.8, false))')} oder besser) nötig`) || tx.includes(`in allem noch Offenen im Schnitt ${run(`f1(${a.v})`)} Punkte`), 'Wunschnote Rest');
    if (b.ok && b.v && b.n > 1) assert.ok(tx.includes(`allein in den offenen Prüfungen (Kurse wie in der Hochrechnung) im Schnitt`), 'Wunschnote Prüfungen');
    assert.match(tx, /wie wahrscheinlich ist meine Wunschnote 1,8\?/);
    // Aufgabe: nachrechnen, Schulnoten, nachfragen
    assert.match(tx, /Rechne mit den Regeln und Zahlen oben nach, statt zu schätzen/);
    assert.match(tx, /Nenne Noten als Schulnoten/);
    assert.match(tx, /frag nach, statt zu raten/);
  });
}

t('KI-Text: Halbjahr, Klausurtermine, ohne Wunschnote, ohne Noten', () => {
  const s = kiState(2028);
  delete s.ziel;
  use(s);
  // Halbjahr aus dem Abiturjahr (15.12.2026): 2028 → Q1.1, 2027 → Q2.1, 2030 → vor der Q1, 2026 → vorbei
  assert.match(run(`KiText.build(${D})`), /ich bin im Halbjahr Q1\.1\./);
  run('st.y = 2027');
  assert.match(run(`KiText.build(${D})`), /ich bin im Halbjahr Q2\.1\./);
  use(kiState(2030));
  assert.match(run(`KiText.build(${D})`), /ich bin noch vor der Qualifikationsphase \(Q1\)\./);
  use(s);
  run('st.y = 2026');
  assert.match(run(`KiText.build(${D})`), /die Oberstufe liegt hinter mir\./);
  // ohne Wunschnote: keine Wunschnote-Zeile, Aufgabe ohne Wunschnote
  use(s);
  let tx = run(`KiText.build(${D})`);
  assert.doesNotMatch(tx, /Wunschnote/);
  assert.match(tx, /welche ist mit Einsatz noch machbar\?/);
  // Klausurtermine nur, wenn der Plan zum Halbjahr passt
  ctx.UntisUI.upcoming = () => ({ idx: 0, list: [{ date: '2026-12-18', name: 'Physik', dur: 90 }, { date: '2027-01-12', name: 'Englisch', dur: 0 }] });
  tx = run(`KiText.build(${D})`);
  assert.match(tx, /Meine nächsten Klausuren laut Klausurplan: Fr 18\.12\. Physik \(90 Min\.\), Di 12\.1\. Englisch \(mündlich\)\./);
  ctx.UntisUI.upcoming = () => ({ idx: 2, list: [{ date: '2026-12-18', name: 'Physik', dur: 90 }] });
  assert.doesNotMatch(run(`KiText.build(${D})`), /Klausurplan/);
  ctx.UntisUI.upcoming = () => { throw new Error('kaputt'); };
  assert.ok(run(`KiText.build(${D})`).length > 1000); // ein Fehler dort schadet dem Text nicht
  delete ctx.UntisUI.upcoming;
  // ganz ohne Noten: kein Text
  run('st.g = {}; st.x = {}');
  assert.strictEqual(run(`KiText.build(${D})`), '');
});

t('Box „Wunschnote“: aufklappbar mit Text zum Kopieren und Teilen', () => {
  use(kiState(2030));
  run('zbOpen = false');
  let h = run('zielBox()');
  assert.match(h, /^<div class="g zb"><button type=button class=zb-hd data-a=zb aria-expanded="false">/);
  assert.match(h, /<div class=zb-x><\/div><\/div>$/); // zu: Text wird nicht gebaut
  run('zbOpen = true');
  h = run('zielBox()');
  assert.match(h, /^<div class="g zb open">.*aria-expanded="true"/);
  assert.match(h, /<button type=button class=lk data-a=ziel>Wunschnote ändern<\/button><h4>Analyse mit deiner KI<\/h4><p class=d>Kopier den Text in deine KI und du bekommst Tipps, die genau zu deinen Noten passen\.<\/p>/);
  // keine KI-Anbieter nennen (Wunsch Maximilian: keine Empfehlung), weder in der Box noch im Text oder im Datenschutz
  const AI = /ChatGPT|OpenAI|Claude|Anthropic|Gemini|Google|Copilot|Perplexity|Mistral|Grok/;
  assert.doesNotMatch(h, AI);
  const dsKI = src('dialogs.js').split("'Analyse mit deiner KI")[1].split("h('Anbieter'")[0];
  assert.doesNotMatch(dsKI, AI);
  assert.doesNotMatch(src('README.md'), /ChatGPT|Claude|Gemini|Copilot|Perplexity/);
  assert.ok(h.includes('<textarea class=zp readonly rows=7 aria-label="Text für deine KI">' + run(`esc(KiText.build())`) + '</textarea>'));
  assert.match(h, /<div class=bar><button type=button class="bt pr" data-a=zcopy>Text kopieren<\/button><\/div>/); // ohne navigator.share kein Teilen
  ctx.navigator.share = () => Promise.resolve();
  assert.match(run('zielBox()'), /data-a=zshare>Teilen<\/button><button type=button class="bt pr" data-a=zcopy>/);
  delete ctx.navigator.share;
  // Abitur-Tab bleibt ein einfacher Knopf zur Wunschnote
  assert.match(run('zielBox(true)'), /^<button type=button class="g zb" data-a=ziel>/);
  run('zbOpen = false');
  // events.js: auf-/zuklappen ohne Neuzeichnen, kopieren, teilen
  const ev = src('events.js');
  assert.match(ev, /a == 'zb'\) \{\s*\/\/[^\n]*\n\s*zbOpen = !zbOpen;/);
  assert.match(ev, /zbOpen \? zbBody\(\) : ''/);
  assert.match(ev, /a == 'zcopy'\) KiText\.copy\(t\)/);
  assert.match(ev, /a == 'zshare'\) KiText\.share\(t\)/);
  // Datenschutz: ehrlicher Hinweis, was im Text steht und dass der Anbieter ihn bekommt
  const dl = src('dialogs.js');
  assert.match(dl, /'Analyse mit deiner KI \(nur wenn du den Text kopierst\)'/);
  assert.match(dl, /nutzt keine KI und schickt deine Noten an keine/);
  assert.match(dl, /keinen Namen, keine Schule und nicht den Namen deines Projektkurses/);
  assert.match(dl, /Dann gelten die Regeln dieses Anbieters/);
  // index.html lädt prompt.js nach views.js
  const html = src('index.html');
  assert.ok(html.indexOf('src="prompt.js') > html.indexOf('src="views.js'));
});

(async () => {
  // Kopieren: Zwischenablage, sonst markieren und kopieren; Rückmeldung am Knopf
  const ta = { value: 'TEXT', focus() {}, select() {} },
    btn = { textContent: 'Text kopieren', closest: () => ({ querySelector: () => ta }) };
  let got = '';
  ctx.navigator.clipboard = { writeText: async (x) => { got = x; } };
  await run('KiText.copy')(btn);
  assert.strictEqual(got, 'TEXT');
  assert.strictEqual(btn.textContent, 'Kopiert ✓');
  ctx.navigator.clipboard = { writeText: async () => { throw new Error('nein'); } };
  ctx.document.execCommand = () => true;
  await run('KiText.copy')(btn);
  assert.strictEqual(btn.textContent, 'Kopiert ✓');
  ctx.document.execCommand = () => false;
  await run('KiText.copy')(btn);
  assert.strictEqual(btn.textContent, 'Bitte von Hand kopieren');
  delete ctx.navigator.clipboard;
  delete ctx.document.execCommand;
  n++;
  console.log('ok  KI-Text: Kopieren mit Rückmeldung');
  console.log(`\n${n} Prüfungen bestanden`);
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

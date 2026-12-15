// Prüft kleine Teile der Ansicht ohne Browser:
//   node tests/ansicht.test.js
// - Zulassungs-Check (views.js ckCard): Kopfzeile „alles erfüllt“ / „bisher alles erfüllt“ / „n Punkte nicht erfüllt“,
//   Klassen für das Einklappen auf dem Handy (open, ck-bad), alle Punkte stehen im Markup
// - Einrichtung (wizard.js rowNext): Tipp auf den Fachnamen füllt die Zeile leer → S → M → LK → ZK (nur Q2) → leer
const fs = require('fs'),
  vm = require('vm'),
  path = require('path'),
  assert = require('assert');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const ctx = { console, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, navigator: {}, document: { querySelector: () => null } };
vm.createContext(ctx);
vm.runInContext(src('constants.js') + ';' + src('state.js') + ';' + src('views.js') + ';' + src('wizard.js'), ctx);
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

console.log(`\n${n} Prüfungen bestanden`);

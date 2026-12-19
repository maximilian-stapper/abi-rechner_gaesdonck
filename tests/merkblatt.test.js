// merkblatt.test.js – Abgleich mit den vier Beispiellaufbahnen des NRW-Schulministeriums (Block I, Abitur bis 2029):
//   node tests/merkblatt.test.js
// Quelle: „Merkblatt zur Berechnung der Gesamtqualifikation gemäß APO-GOSt B“, Stand April 2013,
// https://www.schulministerium.nrw/sites/default/files/documents/G8_Berechnung_der_Gesamtqualfikation.pdf
// Kurse und Punkte sind von dort übernommen, dazu die Notentabelle für die Gesamtpunktzahl. Fächer, die es an der
// Gaesdonck nicht gibt, stehen unter einem Fach mit gleicher Rolle: Philosophie → Religion, Pädagogik → Erdkunde,
// ev. → kath. Religion, Spanisch (S1) → Französisch. Das Ergebnis hängt nicht am Namen.
const fs = require('fs'),
  vm = require('vm'),
  path = require('path'),
  assert = require('assert');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const ctx = {
  console,
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  navigator: {},
  alert() {},
  document: { querySelector: () => null },
};
vm.createContext(ctx);
vm.runInContext(src('constants.js') + ';' + src('state.js') + ';' + src('calculation.js'), ctx);

// k: Fach → [Kursart, Punkte Q1.1, Q1.2, Q2.1, Q2.2]; null = nicht belegt
const lauf = ({ k, af, pk }) => {
  const s = { v: 1, y: 2028, cells: {}, g: {}, af, sp: {}, pf: {}, x: {} };
  for (const id in k) {
    const [t, ...p] = k[id];
    s.cells[id] = p.map((x) => (x == null ? '' : t));
    p.forEach((x, i) => x != null && (s.g[id + '.' + i] = { f: x }));
  }
  if (pk) (s.sp.pk = { name: '' }), (s.g.sp_pk = { f: pk }); // Projektkurs: eine Note, zählt als zwei Kurse
  ctx.__s = JSON.stringify(s);
  return JSON.parse(
    vm.runInContext('st = migrate(JSON.parse(__s)); (() => { const r = solve(); return JSON.stringify([r.P, r.N, r.cnt, r.b1, r.d, r.ld, r.ok, r.viol]); })()', ctx),
  );
};
const _ = null;
const BEISPIELE = [
  {
    // 40 statt 35 Kurse sind besser: 324 ÷ 48 × 40 = 270
    k: { de: ['LK', 6, 7, 6, 7], en: ['LK', 5, 6, 6, 6], mu: ['M', 10, 10, 9, 9], ge: ['S', 6, 6, 6, 6], sw: ['ZK', _, _, 5, 5], ma: ['S', 5, 5, 5, 5], bi: ['S', 6, 7, 6, 6], ch: ['M', 7, 8, 7, 8], if: ['S', 10, 9, 9, 8], re: ['M', 4, 3, _, _], sp: ['M', 9, 9, 9, 9] },
    af: { de: 1, en: 2, ge: 3, bi: 4 },
    soll: [324, 48, 40, 270, 2, 0, true, []],
  },
  {
    // 35 Kurse sind am besten: 358 ÷ 43 × 40 = 333
    k: { de: ['S', 5, 5, 6, 6], en: ['LK', 7, 9, 7, 8], la: ['M', 5, 8, _, _], ku: ['LK', 11, 12, 11, 12], ek: ['S', 10, 10, 10, 10], ge: ['ZK', _, _, 5, 5], sw: ['ZK', _, _, 6, 6], ma: ['S', 5, 6, 5, 7], bi: ['S', 9, 9, 8, 9], ch: ['S', 8, 8, 9, 7], re: ['M', 10, 10, _, _], sp: ['M', 9, 9, 8, 8] },
    af: { en: 1, ku: 2, ma: 3, ek: 4 },
    soll: [358, 43, 35, 333, 0, 0, true, []],
  },
  {
    // 8 Defizite (3 im LK), deshalb mindestens 38 Kurse: 279 ÷ 46 × 40 = 243
    k: { de: ['LK', 5, 7, 6, 7], en: ['S', 7, 7, 4, 5], fr: ['S', 6, 6, 4, 4], mu: ['M', 8, 7, _, _], ge: ['M', 6, 6, 6, 6], sw: ['ZK', _, _, 5, 5], ek: ['S', 7, 7, 8, 8], ma: ['LK', 4, 5, 4, 4], bi: ['S', 7, 7, 4, 4], re: ['S', 7, 7, 6, 7], sp: ['M', 9, 9, 9, 9] },
    af: { de: 1, ma: 2, ek: 3, re: 4 },
    soll: [279, 46, 38, 243, 8, 3, true, []],
  },
  {
    // mit Projektkurs, 36 Kurse: 435 ÷ 44 × 40 = 395
    k: { de: ['S', 9, 9, 9, 9], en: ['LK', 10, 10, 11, 11], ku: ['S', 11, 11, 11, 11], sw: ['LK', 9, 9, 9, 9], ge: ['ZK', _, _, 5, 5], ma: ['S', 10, 11, 11, 10], bi: ['S', 8, 8, 8, 9], ch: ['S', 9, 9, 9, 10], re: ['M', 9, 9, 9, 9], sp: ['M', 12, 13, 12, 12] },
    af: { en: 1, sw: 2, ma: 3, ku: 4 },
    pk: 13,
    soll: [435, 44, 36, 395, 0, 0, true, []],
  },
];
BEISPIELE.forEach((b, i) => assert.deepStrictEqual(lauf(b), b.soll, 'Beispiellaufbahn ' + (i + 1)));

// Notentabelle des Merkblatts: 1,0 = 900 bis 823, dann je 18 Punkte (822 bis 805 = 1,1 …) bis 3,9 = 318 bis 301; 4,0 = 300
const note = (G) => vm.runInContext('grade(' + G + ')', ctx);
for (let G = 900; G >= 300; G--) {
  const z = G >= 823 ? 10 : G == 300 ? 40 : 11 + Math.floor((822 - G) / 18);
  assert.strictEqual(note(G), Math.floor(z / 10) + ',' + (z % 10), G + ' Punkte');
}

console.log('merkblatt: ' + BEISPIELE.length + ' Beispiellaufbahnen des Ministeriums und die ganze Notentabelle stimmen');

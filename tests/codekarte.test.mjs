// Prüft tools/codekarte.mjs und die Regel dahinter: Jede eigene Datei beginnt mit einem Kopfkommentar
// „datei.js – Zweck …“, damit die Codekarte in Obsidian sie beschreiben kann. Schreibt nichts.
//   node tests/codekarte.test.mjs
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { join, basename } from 'node:path';
import { root, files, scan, markdown, fixNote, fixRefs } from '../tools/codekarte.mjs';

const data = scan(),
  by = Object.fromEntries(data.map((d) => [d.file, d])),
  lineOf = (f, s) => readFileSync(join(root, f), 'utf8').split('\n').findIndex((l) => l.startsWith(s)) + 1;

// Alle eigenen Dateien, ohne Fremdbibliotheken, in der Ladereihenfolge von index.html
assert.ok(files().includes('views.js') && files().includes('style.css') && files().includes('worker/push-worker.js'));
assert.ok(!files().some((f) => /jsQR|mdb-reader/.test(f)), 'Fremdbibliotheken gehören nicht in die Karte');
assert.ok(files().indexOf('constants.js') < files().indexOf('views.js'));

// Kopfkommentar in jeder Datei (in den ersten drei Zeilen „name – “)
for (const f of files()) {
  const top = readFileSync(join(root, f), 'utf8').split('\n').slice(0, 3).join(' ');
  assert.ok(top.includes(basename(f) + ' – '), `${f}: Kopfkommentar „${basename(f)} – Zweck …“ fehlt in Zeile 1`);
  assert.ok(by[f].desc.length > 10, `${f}: Kopfkommentar zu kurz`);
}

// Funktionen, Konstanten in Sammel-Deklarationen, Methoden in Modulen; Zeilen stimmen
const item = (f, n) => by[f].items.find((it) => it.name == n);
assert.strictEqual(item('views.js', 'qtab').line, lineOf('views.js', 'function qtab('));
assert.ok(item('views.js', 'qtab').end > item('views.js', 'qtab').line, 'Ende der Funktion fehlt');
assert.ok(item('views.js', 'qtab').note.startsWith('Halbjahr'), 'Kommentar über der Funktion fehlt');
assert.strictEqual(item('constants.js', 'f1').line, lineOf('constants.js', '  f1 ='));
assert.ok(item('calculation.js', 'need') && item('events.js', 'on click'));
assert.ok(!item('views.js', 'tag'), 'lokale Hilfsfunktion in qtab gehört nicht in die Karte');
assert.ok(by['style-gross.css'].items.some((it) => /iPad und Mac/.test(it.name)), 'CSS-Abschnitt „iPad und Mac“ fehlt');
assert.ok(by['style-gross.css'].items.some((it) => it.media), '@media fehlt');

// Markdown: Tabelle je Datei, Verweise auf Modulnotizen, | im Kommentar maskiert
const md = markdown(data, { version: 'X', map: { 'views.js': 'Abi-Rechner Modul views' } });
assert.match(md, /^# Abi-Rechner Codekarte$/m);
assert.match(md, /^## views\.js$/m);
assert.match(md, /^\| `qtab` \| \d+–\d+ \| Halbjahr/m);
assert.match(md, /\[\[Abi-Rechner Modul views\]\]/);
for (const l of md.split('\n').filter((l) => /^\| `(?!@)/.test(l))) assert.strictEqual(l.replace(/\\\|/g, '').split('|').length, 5, 'Tabellenzeile kaputt: ' + l);

// Modulnotiz nachziehen: nur eindeutige Namen, Bereich bleibt Bereich, Unbekanntes bleibt stehen
const q = item('views.js', 'qtab'),
  note = ['zeilen: 1', '| **`qtab(i)`** | 1–2 | Halbjahr |', '| `render` | 999 | x |', '| `gibtsnicht` | 5 | y |', '| `ziel` / `zs` | 46, 57 | z |'].join('\n'),
  r = fixNote(note, by['views.js']);
assert.ok(r.text.includes(`| **\`qtab(i)\`** | ${q.line}–${q.end} |`));
assert.ok(r.text.includes(`| \`render\` | ${item('views.js', 'render').line} |`));
assert.ok(r.text.includes('| `gibtsnicht` | 5 |') && r.text.includes('| 46, 57 |'));
assert.ok(r.text.includes(`zeilen: ${by['views.js'].lines}`));
assert.strictEqual(r.n, 2);

// Modul aus mehreren Dateien: Datei steht mit in der Zelle
const multi = { multi: true, lines: 1, items: ['untis-ui.js', 'untis-ui-plan.js'].flatMap((f) => by[f].items.map((it) => ({ ...it, file: f }))) },
  pl = item('untis-ui-plan.js', 'plan'),
  rm = fixNote('| **`plan()`** | 311–380 | x |\n| `ux` | untis-ui.js:1 | y |', multi);
assert.ok(rm.text.includes(`| **\`plan()\`** | untis-ui-plan.js:${pl.line}–${pl.end} |`), rm.text);
assert.ok(rm.text.includes(`| \`ux\` | untis-ui.js:${item('untis-ui.js', 'ux').line} |`), rm.text);

// Startseite: „`solve()` calculation.js:1, `tot()` :2“ → echte Zeilen, Datei gilt weiter in derselben Zeile
const byFile = Object.fromEntries(data.map((d) => [d.file, d])),
  rf = fixRefs('| Frage | x | `need()` calculation.js:1, `zielG()` :2, `qtab(i)` views.js:3 |\n`need()` calculation.js:1', byFile);
assert.strictEqual(rf.text.split('\n')[0], `| Frage | x | \`need()\` calculation.js:${item('calculation.js', 'need').line}, \`zielG()\` :${item('calculation.js', 'zielG').line}, \`qtab(i)\` views.js:${q.line} |`);
assert.strictEqual(rf.text.split('\n')[1], '`need()` calculation.js:1', 'nur Tabellenzeilen');
assert.strictEqual(rf.n, 3);
// Name umgezogen (untis-ui.js → untis-ui-plan.js): Datei wird mit ersetzt
const rz = fixRefs('| x | `plan()` untis-ui.js:5 |', byFile);
assert.strictEqual(rz.text, `| x | \`plan()\` untis-ui-plan.js:${pl.line} |`);

console.log(`codekarte: ${data.length} Dateien, ${data.reduce((s, d) => s + d.items.length, 0)} Einträge, alle mit Kopfkommentar`);

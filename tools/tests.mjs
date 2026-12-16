// tools/tests.mjs – alle Tests mit einem Befehl, knappe Ausgabe (auch für die KI: wenig Text im Kontext).
//   node tools/tests.mjs            alle Dateien tests/*.test.js und tests/*.test.mjs
//   node tools/tests.mjs ansicht    nur Dateien, deren Name das Wort enthält (mehrere Wörter: eines davon)
// Ausgabe bei Erfolg eine Zeile „Tests: 25 Dateien ok“. Bei Fehlern je Datei der Name und das Ende der Ausgabe
// (die letzten 25 Zeilen), Rückgabewert 1. Läuft auch in GitHub Actions (.github/workflows/tests.yml).
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'),
  words = process.argv.slice(2),
  files = readdirSync(join(root, 'tests'))
    .filter((f) => /\.test\.m?js$/.test(f))
    .filter((f) => !words.length || words.some((w) => f.includes(w)))
    .sort();

if (!files.length) {
  console.log('Tests: keine Datei passt zu ' + words.join(' '));
  process.exit(1);
}
const bad = [];
for (const f of files) {
  const r = spawnSync(process.execPath, [join('tests', f)], { cwd: root, encoding: 'utf8' });
  if (r.status !== 0) bad.push([f, (r.stdout + r.stderr).trimEnd().split('\n').slice(-25).join('\n')]);
}
if (!bad.length) console.log(`Tests: ${files.length} Dateien ok`);
else {
  for (const [f, out] of bad) console.log(`\n✗ ${f}\n${out}`);
  console.log(`\nTests: ${bad.length} von ${files.length} Dateien fehlgeschlagen: ${bad.map((b) => b[0]).join(', ')}`);
  process.exit(1);
}

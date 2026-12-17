// tools/codekarte.mjs – schreibt die Obsidian-Notiz „Abi-Rechner Codekarte“: jede Datei mit ihrem Kopfkommentar, darin
// jede Funktion/Konstante (JS) bzw. jeder Abschnitt (CSS) mit Zeile und dem Kommentar darüber. Immer aktuell, weil
// tools/bump-version.mjs es bei jeder neuen Version aufruft. Zieht außerdem in den Modulnotizen (Code/*.md mit genau
// JS-Dateien in `datei:`) die Zeilennummern der Symboltabellen nach (Spalte 2, wenn der Name eindeutig gefunden wird)
// und auf der Startseite „Abi-Rechner Code-Übersicht“ die Verweise der Form „`name()` datei.js:123“.
//   node tools/codekarte.mjs            Karte schreiben und Modulnotizen nachziehen
//   node tools/codekarte.mjs --stdout   nur ausgeben, nichts schreiben
// Obsidian-Ordner: Umgebungsvariable ABI_DOKU, sonst ~/Documents/Obsidian Vault/20 Projekte/Abi-Rechner; fehlt er
// (z. B. in GitHub Actions), passiert nichts. Regeln, damit etwas in der Karte erscheint (tests/codekarte.test.mjs):
//   JS   Kopfkommentar in Zeile 1 („datei.js – Zweck …“); Funktionen und Konstanten ganz links oder (in Modulen wie
//        `const X = (() => { … })()` bzw. `const X = { … }`) zwei Leerzeichen eingerückt; Kommentar direkt darüber.
//   CSS  jeder Kommentar ganz links ist eine Abschnittsüberschrift; dazu jedes @media ganz links.
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const FREMD = new Set(['jsQR.js', 'mdb-reader.js']); // Fremdbibliotheken: nie lesen, nicht in die Karte
const KEYW = new Set(['if', 'for', 'while', 'switch', 'catch', 'return', 'function', 'else', 'try', 'do', 'with']);

// Eigene Dateien: Reihenfolge wie in index.html, dazu Service Worker, Worker und Werkzeuge
export function files(dir = root) {
  const html = readFileSync(join(dir, 'index.html'), 'utf8'),
    own = [...html.matchAll(/(?:src|href)="(?![a-z]+:)([^"?]+\.(?:js|css))/g)].map((m) => m[1]),
    more = ['sw.js', ...readdirSync(join(dir, 'worker')).filter((f) => f.endsWith('.js')).map((f) => 'worker/' + f), ...readdirSync(join(dir, 'tools')).filter((f) => f.endsWith('.mjs')).map((f) => 'tools/' + f)];
  return [...new Set([...own, ...more])].filter((f) => !FREMD.has(basename(f)) && existsSync(join(dir, f)));
}

const clean = (t) =>
  t
    .replace(/^\s*(\/\*+|\*+\/?|\/\/)\s?/, '')
    .replace(/\*\/\s*$/, '')
    .replace(/^[-=\s]+|[-=\s]+$/g, '')
    .trim();
const short = (t, n = 140) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t);

// Text wörtlich in einem regulären Ausdruck verwenden (alle Sonderzeichen entschärft)
const reEsc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Erster Kommentar der Datei (Zeile 1), ohne „datei.js – “
function head(lines, file) {
  let i = 0;
  if (!/^\s*(\/\/|\/\*)/.test(lines[0] || '')) return '';
  let t = clean(lines[0]);
  while (!t && i < 4 && /^\s*(\/\*|\*)/.test(lines[i + 1] || '')) t = clean(lines[++i]);
  return t.replace(new RegExp('^(?:tools/|worker/)?' + reEsc(basename(file)) + '\\s*[–-]\\s*'), '');
}

// Kommentar direkt über Zeile i (zusammenhängende //-Zeilen oder ein /* … */-Block): die erste Zeile
function above(lines, i) {
  let j = i - 1;
  if (j < 0) return '';
  if (/^\s*\/\//.test(lines[j])) {
    while (j > 0 && /^\s*\/\//.test(lines[j - 1])) j--;
    return clean(lines[j]);
  }
  if (/\*\/\s*$/.test(lines[j])) {
    while (j > 0 && !/^\s*\/\*/.test(lines[j])) j--;
    return clean(lines[j]) || clean(lines[j + 1] || '');
  }
  return '';
}

// Ende eines Blocks, der in Zeile i mit { oder ( endet: erste spätere Zeile gleicher Einrückung, die mit } ) ] beginnt
function end(lines, i) {
  if (!/[{([]\s*$/.test(lines[i])) return i;
  const ind = lines[i].match(/^\s*/)[0];
  for (let k = i + 1; k < lines.length; k++) if (lines[k].startsWith(ind) && /^[})\]]/.test(lines[k].slice(ind.length))) return k;
  return i;
}

function scanJs(lines) {
  const out = [];
  let inFn = false, // innerhalb einer Funktion ganz links: eingerückte Namen sind dort lokal
    chain = false, // in „const a = …,\n  b = …,“ (Sammel-Deklaration ganz links): b ist auch ein Name
    prev = '';
  lines.forEach((l, i) => {
    if (/^\}/.test(l)) inFn = false;
    if (/^\S/.test(l)) chain = /^(?:export\s+)?(?:const|let|var)\s/.test(l);
    let m,
      name = null;
    if (chain && /,\s*(\/\/.*)?$/.test(prev) && (m = l.match(/^ {2}([\w$]+)\s*=[^=>]/))) name = m[1];
    if (l.trim() && !/^\s*(\/\/|\/?\*)/.test(l)) prev = l; // Kommentarzeilen zählen nicht
    if (name) {
      const tail = l.match(/\/\/\s*(.+)$/);
      return void out.push({ name, line: i + 1, end: end(lines, i) + 1, note: above(lines, i) || (tail ? tail[1].trim() : '') });
    }
    if ((m = l.match(/^(?:export\s+)?(?:async\s+)?function\*?\s+([\w$]+)/))) {
      name = m[1];
      inFn = !/\}\s*;?\s*$/.test(l);
    } else if ((m = l.match(/^(?:export\s+)?(?:const|let|var)\s+([\w$]+)\s*=/))) name = m[1];
    else if ((m = l.match(/^(?:document|window|self|addEventListener)\.?(?:addEventListener)?\(\s*'([\w-]+)'/))) name = 'on ' + m[1];
    else if ((m = l.match(/^export default \{/))) name = 'export default';
    else if (!inFn) {
      if ((m = l.match(/^ {2}(?:async\s+)?function\*?\s+([\w$]+)/))) name = m[1];
      else if ((m = l.match(/^ {2}(?:const|let)\s+([\w$]+)\s*=\s*(?:async\s*)?(?:\(|function|[\w$]+\s*=>)/))) name = m[1];
      else if ((m = l.match(/^ {2}(?:async\s+)?([\w$]+)\s*\([^)]*\)\s*\{\s*$/)) && !KEYW.has(m[1])) name = m[1];
      else if ((m = l.match(/^ {2}([\w$]+)\s*:\s*(?:async\s*)?(?:\(|function|[\w$]+\s*=>)/))) name = m[1];
    }
    if (!name) return;
    const tail = l.match(/\/\/\s*(.+)$/);
    out.push({ name, line: i + 1, end: end(lines, i) + 1, note: above(lines, i) || (tail ? tail[1].trim() : '') });
  });
  return out;
}

function scanCss(lines) {
  const out = [];
  lines.forEach((l, i) => {
    if (/^\/\*/.test(l)) {
      let t = clean(l);
      if (!t) t = clean(lines[i + 1] || '');
      if (t) out.push({ name: t, line: i + 1, css: true });
    } else if (/^@media/.test(l)) out.push({ name: l.replace(/\s*\{\s*$/, ''), line: i + 1, css: true, media: true });
  });
  return out;
}

export function scan(dir = root) {
  return files(dir).map((f) => {
    const lines = readFileSync(join(dir, f), 'utf8').split('\n');
    if (lines.at(-1) === '') lines.pop();
    const css = f.endsWith('.css');
    return { file: f, lines: lines.length, desc: head(lines, f), items: css ? scanCss(lines) : scanJs(lines) };
  });
}

// für Obsidian-Tabellen: erst Backslashes verdoppeln, dann | entschärfen
const esc = (t) => t.replace(/\\/g, '\\\\').replace(/\|/g, '\\|');

// Welche Obsidian-Notiz zu welcher Datei gehört (Feld `datei:` in Code/*.md; motion-zahl.js → Notiz von motion.js)
export function noteMap(doku) {
  const map = {},
    dir = join(doku, 'Code');
  if (!existsSync(dir)) return map;
  for (const n of readdirSync(dir).filter((x) => x.endsWith('.md'))) {
    const m = readFileSync(join(dir, n), 'utf8').match(/^datei: (.+)$/m);
    if (m) for (const f of m[1].split(',').map((x) => x.trim())) if (f) map[f] = n.slice(0, -3);
  }
  return map;
}
const noteOf = (map, f) => map[f] || map[f.replace(/-[\w]+(\.\w+)$/, '$1')] || '';

export function markdown(data, { version = '', map = {}, today = new Date().toISOString().slice(0, 10) } = {}) {
  const L = [
    '---',
    'type: notiz',
    'created: 2026-12-16',
    `updated: ${today}`,
    'tags: [abi, code, codekarte]',
    'projekt: "[[Abi-Rechner]]"',
    `version: ${version}`,
    'aliases: [Codekarte]',
    '---',
    '# Abi-Rechner Codekarte',
    '',
    '> [!info] Automatisch erzeugt',
    '> Von `tools/codekarte.mjs`, bei jedem `node tools/bump-version.mjs` neu. **Nicht von Hand ändern**, sonst ist es beim nächsten Mal weg.',
    '> Hier steht **wo** (Datei, Zeile, Kommentar aus dem Code). **Warum** und Zusammenhänge stehen in den Modulnotizen und [[Abi-Rechner Code-Übersicht]].',
    '> Für Claude: diese Notiz nicht ganz lesen, sondern `grep -n "Name" "…/Abi-Rechner Codekarte.md"`; dann im Code mit offset/limit genau dort lesen.',
    '',
    '## Dateien',
    '',
    '| Datei | Zeilen | Was | Notiz |',
    '|---|---|---|---|',
    ...data.map((d) => `| [[#${d.file}]] | ${d.lines} | ${esc(short(d.desc, 110))} | ${noteOf(map, d.file) ? '[[' + noteOf(map, d.file) + ']]' : ''} |`),
  ];
  for (const d of data) {
    const n = noteOf(map, d.file);
    L.push('', `## ${d.file}`, '', `${d.lines} Zeilen${n ? ' · [[' + n + ']]' : ''}${d.desc ? ' · ' + esc(short(d.desc, 200)) : ''}`, '');
    if (!d.items.length) {
      L.push('_(keine Einträge)_');
      continue;
    }
    L.push(d.items[0].css ? '| Abschnitt | Zeile |' : '| Name | Zeile | Kommentar |', d.items[0].css ? '|---|---|' : '|---|---|---|');
    for (const it of d.items)
      L.push(it.css ? `| ${it.media ? '`' + esc(it.name) + '`' : esc(short(it.name))} | ${it.line} |` : `| \`${it.name}\` | ${it.end > it.line ? it.line + '–' + it.end : it.line} | ${esc(short(it.note))} |`);
  }
  return L.join('\n') + '\n';
}

// Modulnotizen: Zeilen in Tabellenzeilen „| `name` … | 12 | …“ bzw. „| 12–40 |“ nachziehen, `zeilen:` im Frontmatter.
// Zählen nur Namen der Zeile, die genau einmal vorkommen. d = { items, lines }; ein Modul aus mehreren Dateien
// (z. B. untis-ui.js + untis-ui-*.js, alle in `datei:`) kommt mit d.multi: dann steht die Datei mit in der Zelle
// („untis-ui-plan.js:246–309“), damit klar ist, wo die Zeile gilt.
export function fixNote(text, d) {
  const by = {};
  for (const it of d.items) (by[it.name] = by[it.name] || []).push(it);
  let n = 0;
  text = text.replace(/^(\| ([^|\n]*?) \| )(?:([\w.\/-]+\.m?js):)?(\d+)(?:–(\d+))?( \|)/gm, (all, pre, first, f, a, b, post) => {
    // alle Namen der Zeile, die genau einmal vorkommen: Bereich vom ersten bis zum Ende des letzten (in einer Datei)
    let hits = [...first.matchAll(/`([A-Za-z_$][\w$]*)/g)].map((m) => by[m[1]]).filter((h) => h && h.length == 1).map((h) => h[0]);
    if (d.multi) hits = hits.filter((h) => h.file == hits[0].file);
    if (!hits.length) return all;
    const from = Math.min(...hits.map((h) => h.line)),
      to = Math.max(...hits.map((h) => h.end)),
      nr = (d.multi ? hits[0].file + ':' : '') + (b && to > from ? `${from}–${to}` : String(from));
    if (nr == (f ? f + ':' : '') + (b ? `${a}–${b}` : a)) return all;
    n++;
    return pre + nr + post;
  });
  text = text.replace(/^zeilen: \d+$/m, `zeilen: ${d.lines}`);
  return { text, n };
}

// Startseite (Code-Übersicht): Verweise „`name()` datei.js:123“ bzw. „`name()` :123“ (Datei wie davor in der Zeile).
// Steht der Name nicht (mehr) in der genannten Datei, aber genau einmal in einer anderen, wird auch die Datei ersetzt.
export function fixRefs(text, byFile) {
  let n = 0;
  const all = Object.values(byFile);
  text = text
    .split('\n')
    .map((row) => {
      if (!row.startsWith('|')) return row;
      let file = null;
      return row.replace(/`([A-Za-z_$][\w$.]*)[^`]*`(\s+)((?:[\w-]+\/)?[\w-]+\.(?:js|css|mjs))?:(\d+)/g, (m0, name, sp, f, ln) => {
        if (f) file = f;
        const nm = name.split('.').pop(),
          inF = (d) => (d ? d.items.filter((it) => it.name == nm) : []);
        let hit = inF(byFile[file]),
          at = file;
        if (hit.length != 1) {
          const other = all.map((d) => [d.file, inF(d)]).filter(([, h]) => h.length == 1);
          if (other.length != 1) return m0;
          [at, hit] = other[0];
        }
        const ref = (at != file || f ? at : '') + ':' + hit[0].line;
        if (at != file) file = at;
        const old = (f || '') + ':' + ln;
        if (ref == old) return m0;
        n++;
        return m0.slice(0, m0.length - old.length) + ref;
      });
    })
    .join('\n');
  return { text, n };
}

export function run({ version = '', stdout = false } = {}) {
  const doku = process.env.ABI_DOKU || join(homedir(), 'Documents/Obsidian Vault/20 Projekte/Abi-Rechner'),
    data = scan(),
    map = noteMap(doku);
  if (!version) version = (readFileSync(join(root, 'version.json'), 'utf8').match(/"v":"([^"]+)"/) || [])[1] || '';
  const md = markdown(data, { version, map });
  if (stdout) return void process.stdout.write(md);
  if (!existsSync(doku)) return void console.log('Codekarte: Obsidian-Ordner nicht gefunden, übersprungen');
  writeFileSync(join(doku, 'Abi-Rechner Codekarte.md'), md);
  let rows = 0;
  const byFile = Object.fromEntries(data.map((d) => [d.file, d]));
  for (const n of readdirSync(join(doku, 'Code')).filter((x) => x.endsWith('.md'))) {
    const p = join(doku, 'Code', n),
      t = readFileSync(p, 'utf8'),
      m = t.match(/^datei: (.+)$/m),
      fs = m ? m[1].split(',').map((x) => x.trim()) : [];
    // eine Datei, oder ein JS-Modul aus mehreren Dateien (alle bekannt, alle .js)
    if (!fs.length || !fs.every((f) => byFile[f] && /\.m?js$/.test(f))) continue;
    const d =
      fs.length == 1
        ? byFile[fs[0]]
        : { multi: true, lines: fs.reduce((x, f) => x + byFile[f].lines, 0), items: fs.flatMap((f) => byFile[f].items.map((it) => ({ ...it, file: f }))) };
    const r = fixNote(t, d);
    if (r.text != t) writeFileSync(p, r.text);
    rows += r.n;
  }
  const start = join(doku, 'Abi-Rechner Code-Übersicht.md');
  // ohne vorheriges existsSync lesen: fehlt die Datei, bleibt t leer und es wird nichts geschrieben
  let t = '';
  try {
    t = readFileSync(start, 'utf8');
  } catch (e) {
    if (e.code != 'ENOENT') throw e;
  }
  if (t) {
    const r = fixRefs(t, byFile);
    if (r.text != t) writeFileSync(start, r.text);
    rows += r.n;
  }
  console.log(`Codekarte: ${data.length} Dateien, ${data.reduce((s, d) => s + d.items.length, 0)} Einträge; ${rows} Zeilenangaben in Notizen nachgezogen`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) == process.argv[1]) run({ stdout: process.argv.includes('--stdout') });

// namen.test.js – Die App besteht aus klassischen Skripten (index.html), die sich einen globalen Namensraum teilen
// (z. B. untis-ui.js und seine Teile untis-ui-*.js). Ein Name, der in zwei Dateien ganz links deklariert ist, ließe die
// zweite Datei beim Laden abbrechen („already been declared“). Geprüft wird auch, dass kein globaler Name eine
// Browser-Eigenschaft überdeckt (window.open, top, name …).
//   node tests/namen.test.js
const fs = require('fs'),
  path = require('path'),
  assert = require('assert');
const root = path.join(__dirname, '..'),
  src = (f) => fs.readFileSync(path.join(root, f), 'utf8'),
  files = [...src('index.html').matchAll(/<script src="([\w-]+\.js)/g)].map((m) => m[1]);

// Namen ganz links: function, class, const/let/var, auch weitere in „const a = …,\n  b = …“ (Sammel-Deklaration)
function names(text) {
  const out = [];
  let chain = false,
    prev = '';
  for (const l of text.split('\n')) {
    let m;
    if (/^\S/.test(l)) {
      chain = /^(?:const|let|var)\s/.test(l);
      if ((m = l.match(/^(?:async\s+)?(?:function\*?|class)\s+([\w$]+)/) || l.match(/^(?:const|let|var)\s+([\w$]+)/))) out.push(m[1]);
      if (chain) for (const x of l.matchAll(/,\s*([\w$]+)\s*=[^=>]/g)) if (!/[([{]/.test(l.slice(0, x.index).replace(/^[^=]*=/, ''))) out.push(x[1]);
    } else if (chain && /,\s*(\/\/.*)?$/.test(prev) && (m = l.match(/^ {2}([\w$]+)\s*=[^=>]/))) out.push(m[1]);
    if (l.trim() && !/^\s*(\/\/|\/?\*)/.test(l)) prev = l;
  }
  return out;
}

const seen = new Map();
for (const f of files) for (const n of names(src(f))) assert.ok(!seen.has(n) || seen.get(n) == f, `„${n}“ in ${seen.get(n)} und ${f}`), seen.set(n, f);

// untis-ui: Zustand und Funktionen aus dem Kern sind in den Teilen zu sehen (Stichproben)
for (const n of ['view', 'msg', 'kept', 'ux', 'head', 'plan', 'kpView', 'dlg', 'doSync', 'setup', 'UntisUI']) assert.ok(seen.has(n), n + ' fehlt');
assert.strictEqual(seen.get('UntisUI'), 'untis-ui-ereignisse.js');

// Browser-Eigenschaften, die ein globaler Name nicht überdecken darf
const WIN = ['top', 'parent', 'self', 'window', 'document', 'location', 'history', 'navigator', 'screen', 'frames', 'opener', 'closed', 'length', 'origin', 'name', 'status', 'event', 'open', 'close', 'print', 'stop', 'focus', 'blur', 'scroll', 'alert', 'confirm', 'fetch', 'crypto', 'performance', 'localStorage'];
for (const n of WIN) assert.ok(!seen.has(n), `globaler Name „${n}“ (${seen.get(n)}) überdeckt eine Browser-Eigenschaft`);

console.log(`namen: ${seen.size} globale Namen in ${files.length} Dateien, keiner doppelt`);

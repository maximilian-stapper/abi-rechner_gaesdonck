// Prüft Schutzregeln der Seite, die man beim Umbauen leicht versehentlich lockert:
//   node tests/sicherheit.test.js
// Keine Skripte in der Seite (CSP), keine Ereignis-Attribute in Vorlagen, nur eigene Server, keine Geheimnisse im Repo.
const fs = require('fs'),
  path = require('path'),
  assert = require('assert');
const dir = path.join(__dirname, '..'),
  read = (f) => fs.readFileSync(path.join(dir, f), 'utf8'),
  html = read('index.html'),
  own = fs.readdirSync(dir).filter((f) => f.endsWith('.js') && f !== 'mdb-reader.js' && f !== 'jsQR.js'), // fremde, gebündelte Bibliotheken
  csp = Object.fromEntries(/Content-Security-Policy"\s+content="([^"]+)"/.exec(html)[1].split(';').map((x) => x.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));

assert.deepStrictEqual(csp['script-src'], ["'self'"], 'CSP: Skripte nur aus eigenen Dateien');
assert.deepStrictEqual([csp['default-src'], csp['object-src'], csp['base-uri'], csp['form-action']], [["'self'"], ["'none'"], ["'none'"], ["'none'"]]);
assert.ok(csp['connect-src'].every((x) => x === "'self'" || /^https:\/\/(untis|push|count|backup)-worker\.maximilian-stapper\.workers\.dev$/.test(x)), 'CSP: nur eigene Worker');
assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<script'), 'CSP steht vor dem ersten Skript');

for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script[^>]*>/gi)) {
  assert.ok(/\ssrc="(?![a-z]+:|\/\/)[^"]+"/.test(m[1]), 'nur eigene Skriptdateien: ' + m[0].slice(0, 60));
  assert.strictEqual(m[2].trim(), '', 'kein Skript in der Seite');
}
for (const f of [...own, 'index.html']) {
  const s = read(f).replace(/^\s*(\/\/|\*).*$/gm, '');
  assert.ok(!/<[a-z][^<>]*\son[a-z]+\s*=/i.test(s), f + ': Ereignis-Attribut (onclick=…) in einer Vorlage, das blockiert die CSP');
  assert.ok(!/javascript:/i.test(s), f + ': javascript:-Adresse');
  assert.ok(!/\beval\(|new Function\(|document\.write\(/.test(s), f + ': eval/document.write');
}
for (const f of fs.readdirSync(path.join(dir, 'worker'))) {
  const s = read('worker/' + f);
  assert.ok(!/console\./.test(s.replace(/^\s*\/\/.*$/gm, '')), f + ': Worker loggen nichts');
  assert.ok(/if \(!OK_ORIGINS\.includes\(origin\)\) return new Response\('forbidden', \{ status: 403/.test(s), f + ': fremde Seiten bekommen 403');
  assert.ok(!/^\s*'http:/m.test(s), f + ': localhost nicht freigegeben');
}
for (const f of [...own.map((x) => x), ...fs.readdirSync(path.join(dir, 'worker')).map((x) => 'worker/' + x)]) assert.ok(!/(api[_-]?token|secret[_-]?key|BEGIN [A-Z ]*PRIVATE KEY)\s*['"]?\s*[:=]\s*['"][A-Za-z0-9+/_-]{20,}/i.test(read(f)), f + ': Geheimnis im Repo');
console.log('sicherheit: CSP, Vorlagen und Worker in Ordnung (' + own.length + ' Skripte)');

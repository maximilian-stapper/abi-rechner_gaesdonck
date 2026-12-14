import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function replaceExact(filePath, target, replacement, label) {
  const src = fs.readFileSync(filePath, 'utf8');
  if (!src.includes(target)) {
    throw new Error(`${path.basename(filePath)}: erwartete Stelle nicht gefunden (${label})`);
  }
  const out = src.replace(target, replacement);
  fs.writeFileSync(filePath, out, 'utf8');
  return out;
}

export function prepareWebDir(wwwDir) {
  const apiExpr = (name) => `(location.origin + (location.pathname || '/').replace(/[^/]*$/, '') + 'api/${name}')`;

  replaceExact(
    path.join(wwwDir, 'cloud.js'),
    "'https://backup-worker.maximilian-stapper.workers.dev'",
    apiExpr('backup'),
    'Backup-Worker-URL',
  );

  replaceExact(
    path.join(wwwDir, 'counter.js'),
    "'https://count-worker.maximilian-stapper.workers.dev'",
    apiExpr('count'),
    'Count-Worker-URL',
  );
  replaceExact(
    path.join(wwwDir, 'counter.js'),
    "location.protocol === 'https:' && location.hostname === HOME",
    "location.protocol !== 'file:' && Boolean(location.hostname)",
    'Counter-Aktivierung',
  );

  replaceExact(
    path.join(wwwDir, 'untis-push.js'),
    "'https://push-worker.maximilian-stapper.workers.dev'",
    apiExpr('push'),
    'Push-Worker-URL',
  );

  replaceExact(
    path.join(wwwDir, 'untis.js'),
    "'https://untis-worker.maximilian-stapper.workers.dev'",
    apiExpr('untis'),
    'Untis-Worker-URL',
  );

  const htmlPath = path.join(wwwDir, 'index.html');
  const html = fs.readFileSync(htmlPath, 'utf8');
  const patchedHtml = html.replace(
    /connect-src\s+'self'(?:\s+https:\/\/[a-z-]+-worker\.maximilian-stapper\.workers\.dev)+/,
    "connect-src 'self'",
  );
  if (patchedHtml === html) {
    throw new Error('index.html: CSP connect-src konnte nicht auf self verengt werden');
  }
  fs.writeFileSync(htmlPath, patchedHtml, 'utf8');

  for (const f of ['index.html', 'cloud.js', 'counter.js', 'untis-push.js', 'untis.js']) {
    const content = fs.readFileSync(path.join(wwwDir, f), 'utf8').replace(/^\s*(\/\/|\*).*$/gm, '');
    if (content.includes('.workers.dev')) {
      throw new Error(`${f}: enthält nach dem Umbau noch eine externe workers.dev-Adresse`);
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2];
  if (!dir) {
    console.error('Aufruf: node prepare-web.mjs <www-verzeichnis>');
    process.exit(1);
  }
  prepareWebDir(dir);
}

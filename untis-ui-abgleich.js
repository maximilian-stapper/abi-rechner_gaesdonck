// untis-ui-abgleich.js – Verbindung (CSP-Prüfung, Proxy) und Abgleich mit Untis: doSync, Fortschritt, automatischer
// Abgleich beim Öffnen und nach längerer Pause. Teil von UntisUI (untis-ui.js), lädt nach untis-ui-blatt.js.
'use strict';

// ---------- Verbindung und CSP ----------
// CSP der Seite: erlaubt sie Verbindungen zu dieser Adresse? (connect-src 'none' sperrt alles)
function cspAllows(url) {
  let u;
  try {
    u = new URL(url);
  } catch (e) {
    return false;
  }
  const m = document.querySelector('meta[http-equiv="Content-Security-Policy"]'),
    dirs = (m ? m.content : '').split(';').map((x) => x.trim()),
    d = dirs.find((x) => /^connect-src\b/i.test(x)) || dirs.find((x) => /^default-src\b/i.test(x));
  if (!d) return true;
  return d
    .split(/\s+/)
    .slice(1)
    .some((s) => {
      s = s.toLowerCase();
      if (s === "'none'") return false;
      if (s === '*') return true;
      if (s === "'self'") return u.origin === location.origin;
      const h = s.replace(/^https:\/\//, '').replace(/\/.*$/, '').replace(/:\d+$/, '');
      if (/^[a-z]+:/.test(s) && !s.startsWith('https:')) return false;
      return h.startsWith('*.') ? u.hostname.endsWith(h.slice(1)) : u.hostname === h;
    });
}
const proxyUrl = (v) => String(v || '').trim().replace(/\/+$/, '');
const cspHint = (p) => `Die Seite darf den Worker nicht aufrufen (Content-Security-Policy). In index.html muss bei connect-src stehen: ${p}`;
const nerr = (code, m) => Object.assign(new Error(m), { code });

// Erreichbarkeit und erlaubte Herkunft des Workers prüfen (Route /ping des Workers)
async function pcheck(raw) {
  const base = proxyUrl(raw),
    o = location.origin;
  if (o === 'null' || location.protocol === 'file:') return ['err', 'Die Seite läuft als lokale Datei. Der Worker lässt nur Aufrufe von der GitHub-Pages-Adresse zu (oder von localhost, wenn du es in OK_ORIGINS einträgst).'];
  if (!cspAllows(base)) return ['err', cspHint(base)];
  let r;
  try {
    r = await fetch(base + '/ping', { credentials: 'omit', cache: 'no-store' });
  } catch (e) {
    return ['err', `Keine Antwort. Mögliche Ursachen: Adresse falsch, Worker nicht deployt, oder ${o} fehlt in OK_ORIGINS des Workers (dort darf nur die Adresse ohne Pfad stehen).`];
  }
  const tx = (await r.text().catch(() => '')).trim();
  if (r.ok && tx === 'ok') return ['ok', `Der Worker ist erreichbar und lässt diese Seite (${o}) zu.`];
  if (r.status === 400 && tx === 'bad host') return ['warn', `Der Worker ist erreichbar und lässt diese Seite (${o}) zu. Er ist aber noch eine ältere Version ohne /ping. Für den Abgleich reicht das, mit der neuen worker/untis-worker.js bekommst du bessere Fehlermeldungen.`];
  if (r.status === 403) return ['err', `Der Worker lehnt diese Seite ab. Trag ${o} in OK_ORIGINS ein.`];
  return ['err', `Unerwartete Antwort vom Worker (Status ${r.status}). Ist die Adresse wirklich dein Untis-Worker?`];
}

// ---------- Abgleich ----------
// Kalender-Link (Untis → Profil → Freigaben → Kalender publizieren) → Adresse über den Worker
function icalCheck(link) {
  const c = U.configure();
  let u;
  try {
    u = new URL(String(link).trim().replace(/^webcal:/i, 'https:'));
  } catch (e) {
    return { err: 'Das ist kein Link. Kopiere ihn aus Untis (Profil → Freigaben → Kalender publizieren).' };
  }
  if (u.protocol !== 'https:' || u.hostname !== c.server) return { err: `Der Link muss von ${c.server} stammen.` };
  if (!/^\/WebUntis\//i.test(u.pathname)) return { err: 'Das sieht nicht nach einem Untis-Kalenderlink aus (Pfad /WebUntis/…).' };
  return { url: proxyUrl(c.proxy) + '/' + u.hostname + u.pathname + u.search };
}
async function syncIcal(link) {
  const x = icalCheck(link);
  if (x.err) throw nerr('ICS', x.err);
  let r;
  try {
    r = await fetch(x.url, { credentials: 'omit', cache: 'no-store' });
  } catch (e) {
    throw nerr('NET', 'Keine Verbindung zum Worker. Internet, Worker-Adresse und Freigabe (CSP, OK_ORIGINS) prüfen.');
  }
  if (!r.ok) throw nerr('HTTP', 'Untis oder der Worker antwortet mit Fehler ' + r.status + '. Ist der Kalender in Untis noch veröffentlicht?');
  const text = await r.text();
  if (!/BEGIN:VCALENDAR/.test(text)) throw nerr('ICS', 'Der Link liefert keinen Kalender. Veröffentliche den Kalender in Untis neu und kopiere den neuen Link.');
  return U.importIcs(text);
}
const mcfg = () => {
  const c = U.configure();
  return { proxy: proxyUrl(c.proxy), server: c.server, school: c.school, user: ux().mUser, key: keyGet() };
};
function paintBusy() {
  const b = uiBusy || U.status().busy;
  document.querySelectorAll('[data-u=sync],[data-u=dosync],[data-u=qrcam],[data-u=qrimg]').forEach((x) => {
    x.disabled = b;
    if (b) x.dataset.busy = '1';
    else delete x.dataset.busy;
  });
}
// Hauptweg: Untis-Mobile-Schlüssel (aus dem QR-Code) → Stundenplan und Hausaufgaben über den Worker.
// Ersatz, wenn das nicht klappt oder kein Schlüssel da ist: Kalender-Link (nur Stundenplan).
// o.silent: automatischer Abgleich, nur Probleme melden. o.toPlan: nach Erfolg zum Plan wechseln.
async function doSync(o) {
  o = o || {};
  if (uiBusy || U.status().busy) return;
  const c = U.configure(),
    x = ux(),
    good = [],
    bad = [];
  msg = null;
  if (!ready()) {
    view = 'setup';
    msg = { c: 'warn', t: 'Scanne zuerst den QR-Code aus Untis.' };
    return redraw();
  }
  if (!cspAllows(proxyUrl(c.proxy))) {
    msg = { c: 'err', t: cspHint(proxyUrl(c.proxy)) };
    return redraw();
  }
  uiBusy = true;
  paintBusy();
  const run = async (name, f) => {
    try {
      const r = await f();
      good.push(name + ': ' + r.t);
      if (r.w) bad.push(name + ': ' + r.w);
      return true;
    } catch (e) {
      bad.push(name + ': ' + ((e && e.message) || 'Fehler'));
      return false;
    }
  };
  let ok = false;
  if (mobOk()) {
    ok = await run('Untis', async () => {
      const r = await U.sync({ provider: 'mobile', auth: { user: x.mUser, key: keyGet() } });
      return { t: `${r.lessons} Stunden, ${hws().length} Hausaufgaben`, w: r.warn.join(' ') };
    });
  }
  if (!ok && x.ical) await run('Stundenplan (Kalender-Link)', async () => ({ t: (await syncIcal(x.ical)) + ' Stunden' }));
  uiBusy = false;
  paintBusy();
  if (o.silent) {
    if (bad.length) msg = { c: good.length ? 'warn' : 'err', t: [...good, ...bad].join(' · ') };
    if (view === 'plan') redraw(); // die Einrichten-Seite nicht neu zeichnen, sonst gehen Eingaben verloren
    return;
  }
  msg = bad.length ? { c: good.length ? 'warn' : 'err', t: [...good, ...bad].join(' · ') } : good.length ? { c: 'ok', t: good.join(' · ') + ' abgeglichen.' } : null;
  if (o.toPlan && !bad.length && good.length) view = 'plan';
  redraw();
}
// Beim Öffnen der Seite (und wenn sie nach längerer Zeit wieder in den Vordergrund kommt) still abgleichen,
// mit der gespeicherten Untis-Sitzung bzw. dem gemerkten Passwort
const AUTO_AGAIN = 15 * 60 * 1000;
function autoSync() {
  if (!ready() || uiBusy || U.status().busy) return;
  doSync({ silent: true });
}
addEventListener('load', autoSync);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && Date.now() - (U.status().lastSync || 0) > AUTO_AGAIN) {
    kept.clear(); // nach längerer Pause (App über Nacht im Speicher): Abgehaktes nicht mehr in „Offen“ halten
    autoSync();
  }
});
function quick() {
  if (ready()) return doSync();
  view = 'setup';
  msg = { c: 'warn', t: 'Scanne zuerst den QR-Code aus Untis.' };
  redraw();
}
const redraw = () => {
  if (active() && !dlg().open) render();
};

// Schlüssel aus dem Eingabefeld übernehmen: reiner Schlüssel oder der ganze untis://-Link
function saveKey(v) {
  v = String(v || '').trim();
  const q = UM.parseQr(v),
    k = q ? q.key : v.replace(/[\s-]/g, '').toUpperCase();
  if (!k) return null;
  UM.b32(k); // wirft, wenn der Schlüssel nicht gültig aussieht
  keySet(k);
  if (q && q.user) uxSet({ mUser: q.user });
  return { user: q && q.user };
}

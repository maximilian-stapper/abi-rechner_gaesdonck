/* =============================================================================
 * cloud.js – automatische, verschlüsselte Sicherung (freiwillig). Modul Cloud
 *
 * Weg: App → verschlüsseln (AES-GCM, im Browser) → Sicherungs-Worker (worker/backup-worker.js, Cloudflare mit D1).
 * Aus dem Wiederherstellungscode (128 Bit Zufall) entstehen per HKDF zwei unabhängige Werte: die Kennung des Eintrags
 * auf dem Server und der Schlüssel. Code und Schlüssel verlassen das Gerät nie, der Server sieht nur Unlesbares.
 *
 * Gesichert: Notenstand st, selbst eingetragene Hausaufgaben, Häkchen, Fachzuordnung (Untis.own()).
 * Nicht gesichert: Stundenplan, Hausaufgaben aus Untis (Lehrernamen, Aufgabentexte), Zugangsdaten, Erinnerungen.
 *
 * Mehrere Geräte mit demselben Code: Beim Öffnen und Zurückkehren holt sync() den neuesten Stand, gesichert wird immer auf
 * einer Version (rev) des Servers. War inzwischen ein anderes Gerät dran, wird dessen Stand geladen, wenn hier nichts
 * Ungesichertes liegt, sonst fragt die App (halt 'both'). Ob eine hier abgeschickte Sicherung ankam, deren Antwort verloren
 * ging (App gleich geschlossen), erkennt sie an line: Jede Sicherung hat eine Zufallsnummer und trägt die ihrer Vorgänger in sich.
 *
 * Für den Rest der App: changed() nach jeder Änderung (save() in state.js, Untis „change“), fresh() nach dem Laden eines
 * anderen Stands (bekommt auf dem Server einen eigenen Platz), act(a, el) für Klicks data-a=cb…, row() für das Menü,
 * hint() für die Übersicht (nur bei Problemen), wipe() bei „Alle Daten löschen“.
 * Einstellungen unter K + '.cloud', noch offene Löschungen unter K + '.cloud.del', beides nur auf diesem Gerät.
 * ========================================================================== */
const Cloud = (() => {
  'use strict';
  const WORKER = 'https://backup-worker.maximilian-stapper.workers.dev',
    KEY = (typeof K !== 'undefined' ? K : 'abirechner') + '.cloud',
    DEL = KEY + '.del',
    NEWS = KEY + '.neu', // SCHILD „Neu: Cloud-Sicherung“: '0' = wird gezeigt, '1' = erledigt
    NEWS_END = Date.parse('2026-12-20T00:00:00+01:00'), // SCHILD: danach ist es nicht mehr neu. Ganz weg: grep -rn SCHILD
    WAIT = 10000, // nach der letzten Änderung so lange warten
    AGAIN = 5000, // beim Zurückkehren höchstens so oft nachsehen
    LINE = 100, // so viele Vorgänger merkt sich ein Stand
    WARN = 3 * 864e5, // so lange darf es nicht klappen, bevor die Übersicht warnt
    AGE = 16,
    // code: Wiederherstellungscode; on: sichert hier; halt: '' | 'both' (zwei Geräte haben geändert) | 'gone'; dev: Gerätekennung;
    // rev: Version auf dem Server, auf der dieser Stand aufbaut; sig / core: Prüfwert dieses Stands mit / ohne Verlauf;
    // line: Nummern der Vorgänger; sent: abgeschickte Stände [{t: Nummer, c: core}], deren Antwort noch fehlt; at: von wann der Stand auf dem Server ist;
    // seen: letzter Kontakt; slot: nächster Stand bekommt einen eigenen Platz; bad: seit wann es nicht klappt; err: warum
    DEF = { code: '', on: false, halt: '', dev: '', rev: null, sig: '', core: '', line: [], sent: [], at: 0, seen: 0, slot: false, bad: 0, err: '' };

  const err = (code, msg) => Object.assign(new Error(msg), { code });
  const read = () => {
      try {
        const x = Object.assign({}, DEF, JSON.parse(localStorage.getItem(KEY)) || {});
        if (x.halt === 'moved') x.halt = ''; // bis 28.11.2026: nur ein Gerät durfte sichern
        return x;
      } catch (e) {
        return Object.assign({}, DEF);
      }
    },
    write = (p) => {
      const x = Object.assign(read(), p);
      try {
        localStorage.setItem(KEY, JSON.stringify(x));
      } catch (e) {}
      return x;
    },
    forget = () => {
      try {
        localStorage.removeItem(KEY);
      } catch (e) {}
    };
  const active = () => {
    const c = read();
    return c.on && !c.halt;
  };

  // ---------- Verschlüsselung (cloud-krypto.js) ----------
  const { ABC, b64d, b64u, can, check12, dec, derive, enc, format, keys, newCode, parse, rnd, seal, unseal } = CloudKrypto;

  // ---------- Worker ----------
  const TX = {
    GONE: 'Zu diesem Code gibt es keine Sicherung auf dem Server.',
    STALE: 'Auf einem anderen Gerät wurde gerade etwas geändert. Bitte nochmal versuchen.',
  };
  // keepalive: darf beim Verlassen der App fertig werden (Browser erlauben dafür höchstens 64 KB)
  async function call(path, b) {
    let r, j = null;
    const body = JSON.stringify(b);
    try {
      r = await fetch(WORKER + path, { method: 'POST', body, keepalive: body.length < 60000 });
    } catch (e) {
      throw err('NET', 'Der Sicherungs-Server ist gerade nicht erreichbar. Internet prüfen.');
    }
    try {
      j = await r.json();
    } catch (e) {}
    if (r.status === 403) throw err('ORIGIN', 'Der Sicherungs-Server lässt diese Seite nicht zu.');
    if (!r.ok || !j || j.ok === false) {
      const c = (j && j.code) || 'HTTP';
      throw err(c, TX[c] || (j && j.message) || 'Der Sicherungs-Server meldet Fehler ' + r.status + '.');
    }
    return j;
  }

  // ---------- Was gesichert wird ----------
  const hash = (s) => {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return s.length + '.' + h;
  };
  const state = () => ({ v: 1, st, untis: Untis.own() });
  // Inhalt ohne Verlauf der Hochrechnung (der entsteht beim Anzeigen von selbst): Hat der Schüler etwas geändert?
  const core = (o) => {
    const t = JSON.stringify([Object.assign({}, o.st, { h: 0 }), o.untis]);
    let a = 0xdeadbeef,
      b = 0x41c6ce57;
    for (let i = 0; i < t.length; i++) {
      const c = t.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761);
      b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  };

  // Stand sichern, wenn sich etwas geändert hat. start: neu anlegen, force: auch ohne Änderung
  async function upload(o) {
    o = o || {};
    const c = read();
    if (!st || (!o.start && (!active() || c.rev == null))) return;
    const body = state(),
      sig = hash(JSON.stringify(body)),
      mine = core(body),
      t = b64u(rnd(9)),
      line = [...c.line, t].slice(-LINE);
    // Nur der Verlauf ist anders (entsteht beim Anzeigen): kein Grund zu sichern, er geht mit der nächsten Änderung mit
    if (!o.start && !o.force && !c.slot && (c.core ? mine === c.core : sig === c.sig)) return;
    const k = await keys(c.code),
      at = Date.now(),
      data = await seal(k.key, Object.assign(body, { at, line }));
    if (data.length > 40000) throw err('BIG', 'Der Stand ist zu groß für die automatische Sicherung. Nutze bitte die Sicherungsdatei.');
    write({ sent: [...c.sent, { t, c: mine }].slice(-10) });
    let j;
    try {
      j = await call('/save', Object.assign({ id: k.id, dev: c.dev, data }, o.start ? { start: 1 } : { base: c.rev }, c.slot ? { slot: 1 } : {}));
    } catch (e) {
      // Der Server hat geantwortet und abgelehnt: sicher nicht gespeichert. Nur ohne Antwort bleibt es offen
      if (e.code !== 'NET' && read().code === c.code) write({ sent: read().sent.filter((x) => x.t !== t) });
      throw e;
    }
    if (read().code !== c.code) return; // inzwischen ausgeschaltet
    write({ on: true, halt: '', rev: j.rev, sig, core: mine, line, sent: [], at, seen: Date.now(), slot: false, bad: 0, err: '' });
  }
  // Neuesten Stand vom Server holen und entschlüsseln
  async function latest(k) {
    const j = await call('/load', { id: k.id, n: 1 });
    let o = null;
    try {
      o = await unseal(k.key, j.list[0].data);
    } catch (e) {}
    if (!good(o)) throw err('EMPTY', 'Der neueste Stand auf dem Server ist nicht lesbar.');
    return Object.assign(o, { rev: j.rev, line: Array.isArray(o.line) ? o.line : [] });
  }
  const good = (o) => !!(o && o.st && o.st.cells && o.st.g);
  // Der Stand hier entspricht jetzt Version o.rev auf dem Server
  function settle(o) {
    const b = state();
    write({ rev: o.rev, sig: hash(JSON.stringify(b)), core: core(b), line: o.line || [], sent: [], at: o.at || Date.now(), seen: Date.now(), slot: false, halt: '', bad: 0, err: '' });
  }
  // Stand übernehmen (nur Daten, ohne Ansicht)
  function put(o) {
    const s = JSON.parse(JSON.stringify(o));
    st = migrate(s.st);
    Untis.restoreOwn(s.untis);
  }
  // Abgleich: Hat inzwischen ein anderes Gerät gesichert? Sonst eigene Änderungen sichern
  async function sync() {
    let c = read();
    if (!st || !active()) return;
    const k = await keys(c.code),
      h = await call('/head', { id: k.id, dev: c.dev });
    if (read().code !== c.code) return;
    if (h.rev === c.rev || (c.rev == null && h.mine)) {
      write({ rev: h.rev, seen: Date.now(), bad: 0, err: '' });
      return upload();
    }
    const o = await latest(k);
    c = read();
    if (!c.on || c.code === '' || c.halt || W) return; // ausgeschaltet bzw. Einrichtung offen: beim nächsten Mal
    const b = state(),
      mine = core(b),
      clean = c.core ? mine === c.core : hash(JSON.stringify(b)) === c.sig;
    if (mine === core(o)) return settle(o);
    const ours = c.sent.find((x) => x.t === o.line[o.line.length - 1]);
    if (core(o) === c.core || ours) {
      // Dort hat sich inhaltlich nichts geändert bzw. es ist die eigene letzte Sicherung, deren Antwort nicht ankam:
      // darauf weiterbauen
      write({ rev: o.rev, line: o.line, core: ours ? ours.c : core(o), sig: '', sent: [] });
      return upload();
    }
    if (clean || c.sent.some((x) => x.c === mine && o.line.includes(x.t))) {
      put(o);
      settle(o);
      save();
      flash('Neuester Stand von deinem anderen Gerät geladen (' + when(o.at) + ').');
      return;
    }
    write({ halt: 'both', bad: 0, err: '' });
    refresh();
  }
  const note = (e) => {
    const c = read();
    if (!c.code) return;
    if (e.code === 'GONE') write({ halt: 'gone', bad: 0, err: '' });
    else write({ bad: c.bad || Date.now(), err: (e && e.message) || 'Fehler' });
  };
  // Alles nacheinander, damit nie zwei Sicherungen gleichzeitig laufen
  let q = Promise.resolve(),
    tm = 0,
    last = 0;
  const line = (f) => (q = q.then(f, f));
  // full: erst nachsehen, ob es etwas Neueres gibt (beim Öffnen und Zurückkehren), sonst nur sichern
  const auto = (full) =>
    line(async () => {
      try {
        if (full || read().rev == null) await sync();
        else
          await upload().catch((e) => {
            if (e.code !== 'STALE') throw e;
            return sync();
          });
      } catch (e) {
        note(e);
        if (e.code === 'BUSY' && !tm) tm = setTimeout(() => ((tm = 0), auto(full)), 60000 + Math.random() * 30000); // Server überlastet: später nochmal
      }
      paint();
    });
  function changed() {
    if (!active()) return;
    clearTimeout(tm);
    tm = setTimeout(() => ((tm = 0), auto()), WAIT);
  }
  // Beim Verlassen nicht warten
  function leave() {
    if (!tm) return;
    clearTimeout(tm);
    tm = 0;
    auto();
  }
  // Geöffnet oder zurückgekehrt: neuesten Stand holen
  function come() {
    if (!active() || Date.now() - last < AGAIN) return;
    last = Date.now();
    auto(true);
  }
  // Ein anderer Stand wurde geladen: Er soll den letzten gesicherten nicht überschreiben
  function fresh() {
    if (!active()) return;
    write({ slot: true });
    changed();
  }

  // ---------- Löschen auf dem Server (auch später, falls gerade kein Netz da ist) ----------
  const dels = () => {
      try {
        return JSON.parse(localStorage.getItem(DEL)) || [];
      } catch (e) {
        return [];
      }
    },
    setDels = (a) => {
      try {
        if (a.length) localStorage.setItem(DEL, JSON.stringify(a));
        else localStorage.removeItem(DEL);
      } catch (e) {}
    };
  async function sweep() {
    for (const id of dels()) {
      await call('/delete', { id });
      setDels(dels().filter((x) => x !== id));
    }
  }
  // Ausschalten: hier sofort vergessen, auf dem Server löschen (true = schon gelöscht)
  async function stop() {
    const c = read();
    clearTimeout(tm);
    tm = 0;
    if (!c.code) return true;
    let id;
    try {
      id = (await keys(c.code)).id;
    } catch (e) {}
    if (id) setDels([...dels().filter((x) => x !== id), id]);
    forget();
    try {
      await line(sweep);
      return true;
    } catch (e) {
      return false;
    }
  }
  // „Alle Daten löschen“ im Menü: fragt, ob auch die Sicherung (für alle Geräte) weg soll
  function wipe() {
    if (active() && confirm('Auch die automatische Sicherung auf dem Server löschen?\n\nBei „Abbrechen“ bleibt sie dort: für deine anderen Geräte und zum Zurückholen mit dem Wiederherstellungscode.')) stop();
    else {
      clearTimeout(tm);
      tm = 0;
      forget();
    }
  }

  // ---------- Wiederherstellen ----------
  const size = (s) => ({
    f: Object.values(s.cells).filter((a) => Array.isArray(a) && a.some(Boolean)).length,
    g: Object.values(s.g).filter((x) => x && ((x.m || []).length || (x.s || []).length || (x.f != null && x.f !== ''))).length,
  });
  async function find(code) {
    const k = await keys(code),
      j = await call('/load', { id: k.id }),
      out = [];
    for (const x of j.list) {
      try {
        const o = await unseal(k.key, x.data);
        if (good(o)) out.push(Object.assign(o, { rev: j.rev, line: Array.isArray(o.line) ? o.line : [] }));
      } catch (e) {} // beschädigten Stand überspringen
    }
    if (!out.length) throw err('EMPTY', 'Zu diesem Code gibt es keinen lesbaren Stand.');
    return out;
  }
  function apply(o) {
    put(o);
    W = null;
    step = 0;
    tab = 'ov';
    fresh();
    save();
    render();
  }
  // Dieses Gerät mit einem vorhandenen Code weitersichern lassen. o: Stand, auf dem es aufbaut (neuester: kein Hochladen
  // nötig); own: der Stand hier soll gelten und bekommt einen eigenen Platz
  async function join(code, o, own) {
    const old = read();
    write(Object.assign({}, DEF, { code, on: true, dev: old.dev || b64u(rnd(12)) }));
    try {
      settle(o);
      if (own) {
        write({ slot: true });
        await upload({ force: true });
      } else await sync();
    } catch (e) {
      if (old.code) write(old);
      else forget();
      throw e;
    }
    const id = (await keys(code)).id;
    setDels(dels().filter((x) => x !== id));
    show('on', true);
    refresh();
    return { c: 'ok', t: 'Die automatische Sicherung ist hier an. Beim Öffnen holt die App immer den neuesten Stand.' };
  }
  // Zwei Geräte haben geändert: Stand dieses Geräts (mine) oder des anderen nehmen. Der andere bleibt als früherer Stand
  async function choose(mine) {
    const k = await keys(read().code),
      o = await latest(k);
    write({ halt: '', rev: o.rev, line: [...o.line, ...read().line].slice(-LINE), slot: true });
    try {
      await upload({ force: true });
      if (!mine) {
        put(o);
        write({ slot: true });
        await upload({ force: true });
        save();
      }
    } catch (e) {
      write({ halt: 'both' });
      throw e;
    }
    show('on');
    refresh();
    return { c: 'ok', t: mine ? 'Der Stand dieses Geräts gilt. Der andere ist unter „Früheren Stand laden“.' : 'Der Stand vom anderen Gerät ist geladen. Der von hier ist unter „Früheren Stand laden“.' };
  }


  // Hinweis in der Übersicht hinter dem Dialog wegnehmen
  const refresh = () => st && tab === 'ov' && render();

  // ---------- Oberfläche (cloud-dialog.js) ----------
  const { act, row, where, hint, news, newsDone, begin, flash, when, paint, show } = CloudDialog({ AGAIN, AGE, DEF, DEL, KEY, LINE, NEWS, NEWS_END, TX, WAIT, WARN, WORKER, active, apply, auto, call, changed, choose, come, core, dels, err, find, forget, fresh, good, hash, join, latest, leave, line, note, put, read, refresh, setDels, settle, size, state, stop, sweep, sync, upload, wipe, write });

  if (typeof Untis !== 'undefined') Untis.on('change', changed);
  addEventListener('load', () => {
    come();
    if (dels().length) line(sweep).catch(() => {});
  });
  addEventListener('focus', come);
  addEventListener('online', () => changed());
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.target.id === 'cb-code' || e.target.id === 'cb-last')) act(e.target.id === 'cb-code' ? 'cb-find' : 'cb-go');
  });
  addEventListener('pagehide', leave);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') leave();
    else come();
  });

  return { changed, fresh, act, row, where, hint, wipe, _t: { news, newsDone /* SCHILD */, newCode, format, parse, derive, seal, unseal, upload, find, begin, join, choose, sync, core, stop, read, write, auto, size, idle: () => q, dels, leave, come, state } };
})();

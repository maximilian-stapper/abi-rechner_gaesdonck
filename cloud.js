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

  // ---------- Verschlüsselung ----------
  const enc = new TextEncoder(),
    dec = new TextDecoder(),
    rnd = (n) => crypto.getRandomValues(new Uint8Array(n)),
    b64u = (u8) => {
      let s = '';
      for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192));
      return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    },
    b64d = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)),
    can = () => typeof crypto !== 'undefined' && !!crypto.subtle;

  // Code: 16 Byte Zufall + 12 Bit Prüfsumme = 28 Zeichen (Crockford-Base32, ohne I L O U), in Vierergruppen
  const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  async function check12(u8) {
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', u8));
    return (h[0] << 4) | (h[1] >> 4);
  }
  async function format(u8) {
    let bits = [...u8].map((x) => x.toString(2).padStart(8, '0')).join('') + (await check12(u8)).toString(2).padStart(12, '0'),
      s = '';
    for (let i = 0; i < bits.length; i += 5) s += ABC[parseInt(bits.slice(i, i + 5), 2)];
    return s.match(/.{4}/g).join('-');
  }
  const newCode = () => format(rnd(16));
  // Eingabe → 16 Byte oder null (vertippt); Groß/klein, Striche und Leerzeichen egal, O = 0, I und L = 1
  async function parse(text) {
    const s = String(text || '').toUpperCase().replace(/[\s\-–—.]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
    if (s.length !== 28) return null;
    let bits = '';
    for (const c of s) {
      const i = ABC.indexOf(c);
      if (i < 0) return null;
      bits += i.toString(2).padStart(5, '0');
    }
    const u8 = Uint8Array.from({ length: 16 }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8), 2));
    return (await check12(u8)) === parseInt(bits.slice(128), 2) ? u8 : null;
  }
  // Code → Kennung (geht an den Server) und Schlüssel (bleibt hier). HKDF: aus dem einen folgt nichts über den anderen
  async function derive(u8) {
    const base = await crypto.subtle.importKey('raw', u8, 'HKDF', false, ['deriveBits', 'deriveKey']),
      p = (info) => ({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('abi-rechner-sicherung-v1'), info: enc.encode(info) });
    return {
      id: b64u(new Uint8Array(await crypto.subtle.deriveBits(p('id'), base, 144))),
      key: await crypto.subtle.deriveKey(p('key'), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
    };
  }
  // Auf 4-KB-Schritte aufgefüllt (Leerzeichen, stören JSON nicht): die Länge verrät so fast nichts über den Inhalt
  async function seal(key, o) {
    const u = enc.encode(JSON.stringify(o)),
      pad = new Uint8Array(Math.ceil(u.length / 4096) * 4096).fill(32);
    pad.set(u);
    const iv = rnd(12),
      ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, pad)),
      out = new Uint8Array(12 + ct.length);
    out.set(iv);
    out.set(ct, 12);
    return b64u(out);
  }
  async function unseal(key, s) {
    const u = b64d(s);
    return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, key, u.slice(12))));
  }
  async function keys(code) {
    const u = await parse(code);
    if (!u) throw err('CODE', 'Der Code stimmt nicht. Er hat 28 Zeichen; prüfe, ob etwas vertippt ist.');
    return derive(u);
  }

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
    tmp = {};
    view = 'on';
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
    view = 'on';
    refresh();
    return { c: 'ok', t: mine ? 'Der Stand dieses Geräts gilt. Der andere ist unter „Früheren Stand laden“.' : 'Der Stand vom anderen Gerät ist geladen. Der von hier ist unter „Früheren Stand laden“.' };
  }

  // ---------- Oberfläche (Dialog) ----------
  let view = '', // welche Seite des Dialogs offen ist
    msg = null, // { c: ''|'ok'|'warn'|'err', t }
    busy = false,
    tmp = {}; // { code, list, typed, ok }
  const dlg = () => document.querySelector('#dlg'),
    two = (n) => String(n).padStart(2, '0'),
    when = (t) => {
      const d = new Date(t),
        day = (x) => x.toDateString(),
        y = new Date(Date.now() - 864e5),
        z = `${two(d.getHours())}:${two(d.getMinutes())} Uhr`;
      return (day(d) === day(new Date()) ? 'heute' : day(d) === day(y) ? 'gestern' : `am ${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()}`) + ', ' + z;
    },
    btn = (a, t, c) => `<button type=button class="bt ${c || ''}" data-a=${a}${busy ? ' disabled' : ''}>${t}</button>`,
    dsg = '<button type=button class=lk data-a=dsg>Datenschutz</button>';
  const go = (v, m) => {
    view = v;
    msg = m || null;
    paint(true);
  };
  const say = (c, t) => {
    msg = { c, t };
    paint();
  };
  async function run(text, f) {
    if (busy) return;
    busy = true;
    say('', text);
    let m = null;
    try {
      m = await line(f);
    } catch (e) {
      m = { c: 'err', t: (e && e.message) || 'Das hat nicht geklappt.' };
    }
    busy = false;
    msg = m || null;
    paint();
  }
  const codeBox = (c) => `<div class=cb-code aria-label=Wiederherstellungscode>${c.split('-').map((x) => `<span>${x}</span>`).join('')}</div>`,
    cap = (t) => when(t).replace(/^am /, '').replace(/^./, (x) => x.toUpperCase()),
    pick = (a, t, s) => {
      const n = size(s);
      return `<button type=button class="bt cb-st" data-a=${a}${busy ? ' disabled' : ''}><b>${esc(t)}</b><small>${n.f} Fächer, ${n.g} ${n.g === 1 ? 'Kurs' : 'Kurse'} mit Noten</small></button>`;
    },
    codeBar = `<div class=bar>${btn('cb-copy', 'Kopieren')}${typeof navigator !== 'undefined' && navigator.share ? btn('cb-share', 'Teilen') : ''}</div>`;

  const PAGES = {
    // Aus: erklären, einwilligen
    off: () =>
      [`<p class=cb-top><b>Niemand kann deine Noten auf dem Server lesen, auch ich nicht.</b> Sie werden schon auf deinem Gerät verschlüsselt. Öffnen lassen sie sich nur mit deinem Wiederherstellungscode, und den schickt die App nie ab.</p>
       <p>Die App sichert nach jeder Änderung von selbst.</p>
       <h4>Gesichert wird</h4><p>Fächer, Noten, Prüfungen und Verlauf, selbst eingetragene Hausaufgaben, Häkchen und deine Fachzuordnung.</p>
       <h4>Nicht gesichert wird</h4><p>Stundenplan und Hausaufgaben aus Untis (sie kommen mit dem nächsten Abgleich wieder) und Zugangsdaten.</p>
       <h4>Gut zu wissen</h4><p>Mit demselben Code geht es auf mehreren Geräten nacheinander. Es ist freiwillig: <i>Ausschalten</i> löscht alles auf dem Server; öffnest du die App 180 Tage nicht (oder nach dem ersten Tag 30 Tage gar nicht), verfällt es von selbst. Die Sicherungsdatei funktioniert weiter. ${dsg}</p>
       <label class="ir cb-ok"><input type=checkbox id=cb-ok ${tmp.ok ? 'checked' : ''}><span>Ich bin mindestens ${AGE} Jahre alt und willige ein, dass meine Daten verschlüsselt auf dem Server (Cloudflare, EU) gespeichert werden.</span></label>
       <p>Jünger als ${AGE}? Dann nutze bitte weiter die Sicherungsdatei.</p>
       <p>Schon einen Code? <button type=button class=lk data-a=cb-in>Code eingeben</button></p>`,
       btn('cb-new', 'Weiter', 'pr')],
    // Neuer Code: erst notieren, dann einschalten
    code: () =>
      [`<p><b>Das ist dein Wiederherstellungscode.</b> Nur mit ihm bekommst du deine Daten zurück, zum Beispiel auf einem neuen Handy. Niemand kann ihn zurücksetzen, auch ich nicht.</p>${codeBox(tmp.code)}${codeBar}
       <p>Speichere ihn außerhalb dieser App, zum Beispiel in deiner Passwörter-App oder auf Papier. Wer ihn hat, kann deine Noten lesen.</p>
       <h4>Zur Kontrolle: die letzten vier Zeichen</h4><input id=cb-last maxlength=4 autocomplete=off autocapitalize=characters spellcheck=false value="${esc(tmp.typed || '')}" aria-label="Die letzten vier Zeichen des Codes">`,
       btn('cb-go', 'Einschalten', 'pr')],
    // An
    on: () => {
      const c = read();
      return [`<p>${c.at ? 'Neuester gesicherter Stand: ' + when(c.at) + '.' : 'Noch nicht gesichert.'}</p>${c.err && !msg ? `<div class="un-msg warn"><span>Letzter Versuch: ${esc(c.err)} Die App probiert es weiter.</span></div>` : ''}
       ${btn('cb-now', 'Jetzt abgleichen')}${btn('cb-list', 'Früheren Stand laden')}${btn('cb-show', 'Wiederherstellungscode anzeigen')}${btn('cb-forget', 'Nur auf diesem Gerät ausschalten')}<button type=button class=bt data-a=cb-off style="color:var(--no)"${busy ? ' disabled' : ''}>Überall ausschalten und löschen</button>
       <p>Mehrere Geräte: Gib dort unter <i>Automatisch sichern</i> denselben Code ein. Beim Öffnen holt die App immer den neuesten Stand. ${dsg}</p>`, ''];
    },
    show: () => [`${codeBox(read().code)}${codeBar}<p>Nur mit diesem Code bekommst du deine Daten auf einem anderen Gerät zurück. Wer ihn hat, kann sie lesen.</p>`, btn('cb', 'Zurück')],
    // Auf zwei Geräten geändert bzw. auf dem Server ist nichts mehr
    both: () =>
      [`<div class="un-msg warn"><span>Hier und auf einem anderen Gerät wurde etwas geändert, bevor sich die beiden abgleichen konnten.</span></div>
       <p>Welcher Stand soll gelten? Der andere bleibt unter <i>Früheren Stand laden</i> erhalten.</p>${tmp.other ? pick('cb-theirs', 'Vom anderen Gerät: ' + cap(tmp.other.at), tmp.other.st) + pick('cb-ours', 'Von diesem Gerät', st) : btn('cb', 'Nochmal laden')}`, ''],
    gone: () =>
      [`<div class="un-msg warn"><span>Auf dem Server ist keine Sicherung mehr: Sie wurde auf einem anderen Gerät ausgeschaltet oder war 180 Tage ohne Kontakt.</span></div>
       <p>Deine Daten auf diesem Gerät sind noch da.</p>${btn('cb-here', 'Mit demselben Code neu einschalten')}${btn('cb-forget', 'Ausgeschaltet lassen')}`, ''],
    // Code eingeben → Stände → geladen
    in: () =>
      [`<p>Gib den Wiederherstellungscode ein, den du beim Einschalten notiert hast.</p><input id=cb-code autocomplete=off autocapitalize=characters spellcheck=false placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" value="${esc(tmp.typed || '')}" aria-label=Wiederherstellungscode>`,
       btn('cb-find', 'Stände suchen', 'pr')],
    list: () =>
      [`<p>Welchen Stand möchtest du laden?${st ? ' Er ersetzt den Stand auf diesem Gerät.' : ''}</p>${(tmp.list || [])
        .map((o, i) => pick('cb-use data-i=' + i, o.at ? cap(o.at) : 'Stand ' + (i + 1), o.st))
        .join('')}${st && tmp.code && !active() ? `<h4>Oder</h4>${btn('cb-mine', 'Stand dieses Geräts behalten und hiermit weitersichern')}` : ''}`,
       active() ? btn('cb', 'Zurück') : ''],
    done: () =>
      [`<div class="un-msg ok"><span>Der Stand ist geladen.</span></div><p>Soll dieses Gerät ab jetzt auch automatisch sichern? Deine anderen Geräte mit diesem Code bleiben dabei, alle nutzen denselben Stand.</p>${btn('cb-keep', 'Ja, hier auch sichern', 'pr')}${btn('cb-only', 'Nein, nur laden')}`, ''],
  };
  const TITLE = { off: 'Automatisch sichern', code: 'Dein Code', in: 'Mit Code wiederherstellen', list: 'Stände', done: 'Geladen', show: 'Dein Code' };
  // Dialog neu zeichnen. Nur wenn er gerade diese Seite zeigt (open = öffnen bzw. Seite wechseln)
  function paint(open) {
    const d = dlg();
    if (!d || (!open && (!Sheet.shown() || !d.classList.contains('cb')))) return; // nicht, wenn es gerade zugeht
    for (const [id, k] of [['cb-last', 'typed'], ['cb-code', 'typed']]) {
      const el = document.getElementById(id);
      if (el && !open) tmp[k] = el.value;
    }
    const ok = document.getElementById('cb-ok');
    if (ok && !open) tmp.ok = ok.checked;
    const c = read();
    if (view === 'on' && c.halt) view = c.halt; // Pause kam, während der Dialog offen ist
    const [b, bar] = PAGES[view]();
    d.className = 'un ds cb';
    d.innerHTML = `<h3>${TITLE[view] || 'Automatische Sicherung'}${active() && view === 'on' ? '<span class=un-pon>An</span>' : ''}</h3><div class=dbody>${msg ? `<div class="un-msg ${msg.c}" role=status><span>${esc(msg.t)}</span></div>` : ''}${b}</div><div class=bar>${view === 'done' ? '<span></span>' : btn('cx', 'Schließen')}<span class=cb-r>${bar}</span></div>`;
    Sheet.open();
    if (open) d.querySelector('.dbody').scrollTop = 0;
  }
  function open() {
    const c = read();
    tmp = { ok: tmp.ok };
    go(c.halt || (c.on ? 'on' : 'off'), can() ? null : { c: 'err', t: 'Das geht nur über die Webseite (https) in einem aktuellen Browser.' });
    if (c.halt === 'both') run('Lade den Stand vom anderen Gerät …', async () => void (tmp.other = await latest(await keys(c.code))));
  }
  const val = (id) => {
    const el = document.getElementById(id);
    return el ? el.value : '';
  };
  async function act(a, el) {
    if (a === 'cb-nein') return newsDone(); // SCHILD
    if (a === 'cb' || a === 'cb-neu') {
      newsDone(); // SCHILD (danach wieder: if (a === 'cb') return open();)
      return open();
    }
    if (a === 'cb-in') {
      tmp = { ok: tmp.ok };
      return go('in');
    }
    if (!can() || busy) return;
    if (a === 'cb-new') {
      const ok = document.getElementById('cb-ok');
      tmp.ok = !!(ok && ok.checked);
      if (!st) return say('err', 'Richte zuerst deine Fächer ein.');
      if (!tmp.ok) return say('err', 'Ohne dein Häkchen geht es nicht. Bist du jünger als ' + AGE + ', nutze bitte die Sicherungsdatei.');
      tmp.code = await newCode();
      tmp.typed = '';
      return go('code');
    }
    if (a === 'cb-go') {
      const s = val('cb-last').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1');
      if (s !== tmp.code.slice(-4)) return say('err', 'Das passt nicht zu den letzten vier Zeichen des Codes.');
      return run('Schalte ein …', () => begin(tmp.code));
    }
    if (a === 'cb-copy') {
      try {
        await navigator.clipboard.writeText(view === 'show' ? read().code : tmp.code);
        say('ok', 'Code kopiert. Füge ihn jetzt an einem sicheren Ort ein.');
      } catch (e) {
        say('warn', 'Kopieren ging nicht. Schreib den Code bitte ab.');
      }
      return;
    }
    if (a === 'cb-share') {
      try {
        await navigator.share({ title: 'Abi-Rechner: Wiederherstellungscode', text: 'Abi-Rechner Wiederherstellungscode: ' + (view === 'show' ? read().code : tmp.code) });
      } catch (e) {}
      return;
    }
    if (a === 'cb-now')
      return run('Gleiche ab …', async () => {
        try {
          await sync();
        } catch (e) {
          note(e);
          throw e;
        }
        return active() ? { c: 'ok', t: 'Alles auf dem neuesten Stand.' } : null;
      });
    if (a === 'cb-show') return go('show');
    if (a === 'cb-list')
      return run('Lade Stände …', async () => {
        tmp.code = read().code;
        tmp.list = await find(tmp.code);
        view = 'list';
      });
    if (a === 'cb-find') {
      tmp.typed = val('cb-code');
      return run('Suche …', async () => {
        const u = await parse(tmp.typed);
        tmp.list = await find(tmp.typed);
        tmp.code = await format(u);
        view = 'list';
      });
    }
    if (a === 'cb-use') {
      const o = tmp.list && tmp.list[+el.dataset.i];
      if (!o || (st && !confirm('Den Stand auf diesem Gerät durch den ausgewählten ersetzen?'))) return;
      if (active()) await line(sync).catch(note); // der jetzige Stand soll vorher noch gesichert sein
      if (read().halt) return open();
      tmp.newest = +el.dataset.i === 0;
      apply(o);
      if (active() && read().code === tmp.code) return go('on', { c: 'ok', t: 'Der Stand ist geladen.' });
      tmp.base = tmp.list[0];
      return go('done');
    }
    if (a === 'cb-keep') return run('Schalte ein …', () => join(tmp.code, tmp.base, !tmp.newest));
    if (a === 'cb-mine') return run('Schalte ein …', () => join(tmp.code, tmp.list[0], true));
    if (a === 'cb-theirs' || a === 'cb-ours') return run('Übernehme …', () => choose(a === 'cb-ours'));
    if (a === 'cb-here') return run('Schalte ein …', () => begin(read().code));
    if (a === 'cb-only') return Sheet.close();
    if (a === 'cb-forget') {
      forget();
      tmp = {};
      refresh();
      return go('off', { c: 'ok', t: 'Auf diesem Gerät ist die automatische Sicherung aus.' });
    }
    if (a === 'cb-off') {
      if (!confirm('Automatische Sicherung für alle Geräte ausschalten und alle Stände auf dem Server löschen? Die Daten auf deinen Geräten bleiben.')) return;
      busy = true;
      say('', 'Schalte aus …');
      const done = await stop();
      busy = false;
      tmp = {};
      return go(
        'off',
        done
          ? { c: 'ok', t: 'Ausgeschaltet. Auf dem Server ist alles gelöscht.' }
          : { c: 'warn', t: 'Ausgeschaltet. Der Server war nicht erreichbar; die App löscht dort, sobald du sie wieder mit Internet öffnest, spätestens verfällt alles nach 180 Tagen.' },
      );
    }
  }
  // Mit diesem Code neu anlegen. Klappt es nicht, bleibt alles, wie es war
  async function begin(code) {
    const old = read();
    write(Object.assign({}, DEF, { code, dev: old.dev || b64u(rnd(12)) }));
    try {
      await upload({ start: true });
    } catch (e) {
      if (old.code) write(old);
      else forget();
      throw e;
    }
    // Wurde mit diesem Code früher einmal ausgeschaltet, darf die offene Löschung jetzt nicht mehr nachkommen
    const id = (await keys(code)).id;
    setDels(dels().filter((x) => x !== id));
    tmp = {};
    view = 'on';
    refresh();
    return { c: 'ok', t: 'Die automatische Sicherung ist an, dein Stand ist gesichert.' };
  }

  // Zeile im Menü
  function row() {
    const c = read(),
      s = c.halt ? [c.halt === 'both' ? 'Bitte wählen' : 'Pausiert', 'var(--w)'] : !c.on ? ['Aus', 'var(--d)'] : c.bad && Date.now() - c.bad > WARN ? ['Klappt gerade nicht', 'var(--w)'] : ['An', 'var(--ok)'];
    return `<button class="bt cb-m" data-a=cb><span>Automatisch sichern</span><span style="color:${s[1]}">${s[0]}</span></button>`;
  }
  // Satz im Menü: wo liegen die Noten?
  const where = () =>
    active()
      ? 'Deine Noten liegen in diesem Browser und verschlüsselt in deiner automatischen Sicherung.'
      : 'Deine Noten liegen nur in diesem Browser auf diesem Gerät. Speichere regelmäßig eine Sicherungsdatei, denn Safari kann Daten nach längerer Nichtnutzung löschen.';
  // Übersicht: nur wenn etwas nicht stimmt
  function hint() {
    const c = read(),
      t =
        c.halt === 'both' ? 'Hier und auf einem anderen Gerät wurde etwas geändert. Bitte wähle, welcher Stand gilt.'
        : c.halt === 'gone' ? 'Auf dem Server ist keine automatische Sicherung mehr.'
        : c.on && c.bad && Date.now() - c.bad > WARN ? 'Die automatische Sicherung klappt seit ein paar Tagen nicht.'
        : '';
    return t
      ? `<div class="un-msg warn"><span>${t} <button type=button class=lk data-a=cb>Ansehen</button></span></div>`
      : info
        ? `<div class="un-msg ok" id=cb-info role=status><span>${esc(info)}</span></div>`
        : news() // SCHILD
          ? '<div class=un-msg id=cb-neu><span><b>Neu: Cloud-Sicherung.</b> Deine Noten, automatisch gesichert und verschlüsselt. Auch ich kann sie nicht lesen.<span class=cb-nb><button type=button class=lk data-a=cb-neu>Ansehen</button><button type=button class=lk data-a=cb-nein>Nein danke</button></span></span></div>'
          : '';
  }
  // SCHILD Anfang. Für alle, die die App schon vor der Cloud-Sicherung hatten: einmal pro Gerät, bis man darauf reagiert.
  // Nicht bei neuen Nutzern, nicht wenn sie schon an ist oder war, nicht ohne Browserspeicher (käme sonst jedes Mal)
  function news() {
    if (!st || !can() || read().code || Date.now() > NEWS_END) return false;
    try {
      if (!localStorage.getItem(NEWS)) localStorage.setItem(NEWS, '0');
      return localStorage.getItem(NEWS) === '0';
    } catch (e) {
      return false;
    }
  }
  function newsDone() {
    try {
      localStorage.setItem(NEWS, '1');
    } catch (e) {}
    const el = document.getElementById('cb-neu');
    if (el) {
      Motion.run('meldung', el); // klappt zusammen (motion-meldung.js)
      el.remove();
    }
  }
  if (typeof st !== 'undefined' && !st) newsDone(); // noch nicht eingerichtet: für neue Nutzer ist nichts neu
  // SCHILD Ende
  // Kurze Meldung in der Übersicht, verschwindet von selbst; zeichnet die Ansicht neu
  let info = '';
  function flash(t) {
    info = t;
    render();
    setTimeout(() => {
      if (info !== t) return;
      info = '';
      const el = document.getElementById('cb-info');
      if (el) {
        Motion.run('meldung', el);
        el.remove();
      }
    }, 7000);
  }

  // Hinweis in der Übersicht hinter dem Dialog wegnehmen
  const refresh = () => st && tab === 'ov' && render();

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

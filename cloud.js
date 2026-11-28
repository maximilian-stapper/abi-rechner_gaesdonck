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
 * Für den Rest der App: changed() nach jeder Änderung (save() in state.js, Untis „change“), fresh() nach dem Laden eines
 * anderen Stands (bekommt auf dem Server einen eigenen Platz), act(a, el) für Klicks data-a=cb…, row() für das Menü,
 * hint() für die Übersicht (nur bei Problemen), wipe() bei „Alle Daten löschen“.
 * Es sichert immer nur ein Gerät (kein Abgleich): Übernimmt ein anderes, meldet der Worker MOVED und hier ist Pause.
 * Einstellungen unter K + '.cloud', noch offene Löschungen unter K + '.cloud.del', beides nur auf diesem Gerät.
 * ========================================================================== */
const Cloud = (() => {
  'use strict';
  const WORKER = 'https://backup-worker.maximilian-stapper.workers.dev',
    KEY = (typeof K !== 'undefined' ? K : 'abirechner') + '.cloud',
    DEL = KEY + '.del',
    WAIT = 30000, // nach der letzten Änderung so lange warten
    ALIVE = 14 * 864e5, // ohne Änderung spätestens dann ein Lebenszeichen (der Server löscht nach 180 Tagen)
    WARN = 3 * 864e5, // so lange darf es nicht klappen, bevor die Übersicht warnt
    AGE = 16,
    // code: Wiederherstellungscode; on: sichert hier; halt: '' | 'moved' | 'gone'; dev: Gerätekennung; sig: zuletzt gesicherter
    // Stand (Prüfwert); at: zuletzt gesichert; seen: letzter Kontakt; slot: nächster Stand bekommt einen eigenen Platz;
    // bad: seit wann es nicht klappt; err: warum
    DEF = { code: '', on: false, halt: '', dev: '', sig: '', at: 0, seen: 0, slot: false, bad: 0, err: '' };

  const err = (code, msg) => Object.assign(new Error(msg), { code });
  const read = () => {
      try {
        return Object.assign({}, DEF, JSON.parse(localStorage.getItem(KEY)) || {});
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
    MOVED: 'Gesichert wird inzwischen auf einem anderen Gerät.',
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

  // Stand sichern, wenn sich etwas geändert hat. start: neu anlegen oder hier übernehmen
  async function upload(o) {
    o = o || {};
    const c = read();
    if (!st || (!o.start && (!c.on || c.halt))) return;
    const body = state(),
      sig = hash(JSON.stringify(body));
    if (!o.start && !o.force && sig === c.sig && !c.slot) {
      if (Date.now() - c.seen < ALIVE) return;
      const k = await keys(c.code);
      await call('/touch', { id: k.id, dev: c.dev });
      if (read().code === c.code) write({ seen: Date.now(), bad: 0, err: '' });
      return;
    }
    const k = await keys(c.code),
      data = await seal(k.key, Object.assign(body, { at: Date.now() }));
    if (data.length > 40000) throw err('BIG', 'Der Stand ist zu groß für die automatische Sicherung. Nutze bitte die Sicherungsdatei.');
    await call('/save', Object.assign({ id: k.id, dev: c.dev, data }, o.start ? { start: 1 } : c.slot ? { slot: 1 } : {}));
    if (read().code !== c.code) return; // inzwischen ausgeschaltet
    write({ on: true, halt: '', sig, at: Date.now(), seen: Date.now(), slot: false, bad: 0, err: '' });
  }
  const note = (e) => {
    const c = read();
    if (!c.code) return;
    if (e.code === 'MOVED') write({ halt: 'moved', bad: 0, err: '' });
    else if (e.code === 'GONE') write({ halt: 'gone', bad: 0, err: '' });
    else write({ bad: c.bad || Date.now(), err: (e && e.message) || 'Fehler' });
  };
  // Alles nacheinander, damit nie zwei Sicherungen gleichzeitig laufen
  let q = Promise.resolve(),
    tm = 0;
  const line = (f) => (q = q.then(f, f));
  const auto = () =>
    line(async () => {
      try {
        await upload();
      } catch (e) {
        note(e);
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
  // „Alle Daten löschen“ im Menü: fragt, ob auch die Sicherung weg soll. Ist hier Pause, gehört sie dem anderen Gerät
  function wipe() {
    if (active() && confirm('Auch die automatische Sicherung auf dem Server löschen?\n\nBei „Abbrechen“ bleibt sie dort und du kannst sie mit deinem Wiederherstellungscode zurückholen.')) stop();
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
        if (o && o.st && o.st.cells && o.st.g) out.push(o);
      } catch (e) {} // beschädigten Stand überspringen
    }
    if (!out.length) throw err('EMPTY', 'Zu diesem Code gibt es keinen lesbaren Stand.');
    return out;
  }
  function apply(o) {
    const s = JSON.parse(JSON.stringify(o));
    st = migrate(s.st);
    Untis.restoreOwn(s.untis);
    W = null;
    step = 0;
    tab = 'ov';
    fresh();
    save();
    render();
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
    codeBar = `<div class=bar>${btn('cb-copy', 'Kopieren')}${typeof navigator !== 'undefined' && navigator.share ? btn('cb-share', 'Teilen') : ''}</div>`;

  const PAGES = {
    // Aus: erklären, einwilligen
    off: () =>
      [`<p>Die App sichert deine Noten nach jeder Änderung von selbst auf einem Server. Sie werden <b>auf deinem Gerät verschlüsselt</b>; lesen kann sie nur, wer deinen Wiederherstellungscode hat.</p>
       <h4>Gesichert wird</h4><p>Fächer, Noten, Prüfungen und Verlauf, selbst eingetragene Hausaufgaben, Häkchen und deine Fachzuordnung.</p>
       <h4>Nicht gesichert wird</h4><p>Stundenplan und Hausaufgaben aus Untis (sie kommen mit dem nächsten Abgleich wieder) und Zugangsdaten.</p>
       <h4>Gut zu wissen</h4><p>Es ist freiwillig. <i>Ausschalten</i> löscht alles auf dem Server; öffnest du die App 180 Tage nicht, verfällt es von selbst. Die Sicherungsdatei funktioniert weiter. ${dsg}</p>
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
      return [`<p>${c.at ? 'Zuletzt gesichert ' + when(c.at) + '.' : 'Noch nicht gesichert.'}</p>${c.err && !msg ? `<div class="un-msg warn"><span>Letzter Versuch: ${esc(c.err)} Die App probiert es weiter.</span></div>` : ''}
       ${btn('cb-now', 'Jetzt sichern')}${btn('cb-list', 'Früheren Stand laden')}${btn('cb-show', 'Wiederherstellungscode anzeigen')}<button type=button class=bt data-a=cb-off style="color:var(--no)"${busy ? ' disabled' : ''}>Ausschalten und löschen</button><p>${dsg}</p>`, ''];
    },
    show: () => [`${codeBox(read().code)}${codeBar}<p>Nur mit diesem Code bekommst du deine Daten auf einem anderen Gerät zurück. Wer ihn hat, kann sie lesen.</p>`, btn('cb', 'Zurück')],
    // Ein anderes Gerät hat übernommen bzw. auf dem Server ist nichts mehr
    moved: () =>
      [`<div class="un-msg warn"><span>Pausiert: Gesichert wird inzwischen auf einem anderen Gerät. Es sichert immer nur eins, damit sich zwei Stände nicht überschreiben.</span></div>
       <p>Möchtest du wieder hier sichern, sieh dir zuerst die Stände an.</p>${btn('cb-list', 'Stände ansehen')}${btn('cb-show', 'Wiederherstellungscode anzeigen')}${btn('cb-forget', 'Nur auf diesem Gerät ausschalten')}`, ''],
    gone: () =>
      [`<div class="un-msg warn"><span>Auf dem Server ist keine Sicherung mehr: Sie wurde auf einem anderen Gerät ausgeschaltet oder war 180 Tage ohne Kontakt.</span></div>
       <p>Deine Daten auf diesem Gerät sind noch da.</p>${btn('cb-here', 'Mit demselben Code neu einschalten')}${btn('cb-forget', 'Ausgeschaltet lassen')}`, ''],
    // Code eingeben → Stände → geladen
    in: () =>
      [`<p>Gib den Wiederherstellungscode ein, den du beim Einschalten notiert hast.</p><input id=cb-code autocomplete=off autocapitalize=characters spellcheck=false placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" value="${esc(tmp.typed || '')}" aria-label=Wiederherstellungscode>`,
       btn('cb-find', 'Stände suchen', 'pr')],
    list: () =>
      [`<p>Welchen Stand möchtest du laden?${st ? ' Er ersetzt den Stand auf diesem Gerät.' : ''}</p>${(tmp.list || [])
        .map((o, i) => {
          const n = size(o.st);
          return `<button type=button class="bt cb-st" data-a=cb-use data-i=${i}${busy ? ' disabled' : ''}><b>${o.at ? esc(when(o.at).replace(/^am /, '').replace(/^./, (x) => x.toUpperCase())) : 'Stand ' + (i + 1)}</b><small>${n.f} Fächer, ${n.g} ${n.g === 1 ? 'Kurs' : 'Kurse'} mit Noten</small></button>`;
        })
        .join('')}${st && tmp.code && !active() ? `<h4>Oder</h4>${btn('cb-mine', 'Stand dieses Geräts behalten und hier weitersichern')}` : ''}`,
       active() || read().halt ? btn('cb', 'Zurück') : ''],
    done: () =>
      [`<div class="un-msg ok"><span>Der Stand ist geladen.</span></div><p>Soll dieses Gerät ab jetzt automatisch sichern? Sichert schon ein anderes mit diesem Code, wird es dort pausiert.</p>${btn('cb-keep', 'Ja, hier weitersichern', 'pr')}${btn('cb-only', 'Nein, nur laden')}`, ''],
  };
  const TITLE = { off: 'Automatisch sichern', code: 'Dein Code', in: 'Mit Code wiederherstellen', list: 'Stände', done: 'Geladen', show: 'Dein Code' };
  // Dialog neu zeichnen. Nur wenn er gerade diese Seite zeigt (open = öffnen bzw. Seite wechseln)
  function paint(open) {
    const d = dlg();
    if (!d || (!open && (!d.open || !d.classList.contains('cb')))) return;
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
    if (!d.open) d.showModal();
    if (open) d.querySelector('.dbody').scrollTop = 0;
  }
  function open() {
    const c = read();
    tmp = { ok: tmp.ok };
    go(c.halt || (c.on ? 'on' : 'off'), can() ? null : { c: 'err', t: 'Das geht nur über die Webseite (https) in einem aktuellen Browser.' });
  }
  const val = (id) => {
    const el = document.getElementById(id);
    return el ? el.value : '';
  };
  async function act(a, el) {
    if (a === 'cb') return open();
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
      return run('Sichere …', async () => {
        try {
          await upload({ force: true });
        } catch (e) {
          note(e);
          throw e;
        }
        return { c: 'ok', t: 'Gesichert.' };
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
      if (active()) await line(() => upload()).catch(note); // der jetzige Stand soll vorher noch gesichert sein
      apply(o);
      if (active() && read().code === tmp.code) return go('on', { c: 'ok', t: 'Der Stand ist geladen.' });
      return go('done');
    }
    if (a === 'cb-keep' || a === 'cb-mine') return run('Übernehme …', () => begin(tmp.code));
    if (a === 'cb-here') return run('Schalte ein …', () => begin(read().code));
    if (a === 'cb-only') return dlg().close();
    if (a === 'cb-forget') {
      forget();
      tmp = {};
      refresh();
      return go('off', { c: 'ok', t: 'Auf diesem Gerät ist die automatische Sicherung aus.' });
    }
    if (a === 'cb-off') {
      if (!confirm('Automatische Sicherung ausschalten und alle Stände auf dem Server löschen? Die Daten auf diesem Gerät bleiben.')) return;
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
  // Mit diesem Code hier sichern (neu anlegen oder übernehmen). Klappt es nicht, bleibt alles, wie es war
  async function begin(code) {
    const old = read();
    write({ code, on: false, halt: '', dev: old.dev || b64u(rnd(12)), sig: '', at: 0, seen: 0, slot: false, bad: 0, err: '' });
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
      s = c.halt ? ['Pausiert', 'var(--w)'] : !c.on ? ['Aus', 'var(--d)'] : c.bad && Date.now() - c.bad > WARN ? ['Klappt gerade nicht', 'var(--w)'] : ['An', 'var(--ok)'];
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
        c.halt === 'moved' ? 'Die automatische Sicherung ist hier pausiert, ein anderes Gerät sichert.'
        : c.halt === 'gone' ? 'Auf dem Server ist keine automatische Sicherung mehr.'
        : c.on && c.bad && Date.now() - c.bad > WARN ? 'Die automatische Sicherung klappt seit ein paar Tagen nicht.'
        : '';
    return t ? `<div class="un-msg warn"><span>${t} <button type=button class=lk data-a=cb>Ansehen</button></span></div>` : '';
  }

  // Hinweis in der Übersicht hinter dem Dialog wegnehmen
  const refresh = () => st && tab === 'ov' && render();

  if (typeof Untis !== 'undefined') Untis.on('change', changed);
  addEventListener('load', () =>
    setTimeout(() => {
      if (dels().length) line(sweep).catch(() => {});
      if (active()) auto(); // Änderungen vom letzten Mal, sonst nur Lebenszeichen
    }, 5000),
  );
  addEventListener('online', () => changed());
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.target.id === 'cb-code' || e.target.id === 'cb-last')) act(e.target.id === 'cb-code' ? 'cb-find' : 'cb-go');
  });
  addEventListener('pagehide', leave);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') leave();
  });

  return { changed, fresh, act, row, where, hint, wipe, _t: { newCode, format, parse, derive, seal, unseal, upload, find, begin, stop, read, write, auto, size, idle: () => q, dels, leave, state } };
})();

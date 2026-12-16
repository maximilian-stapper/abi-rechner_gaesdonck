/* =============================================================================
 * cloud-dialog.js – Oberfläche der automatischen Sicherung: Seiten im Fenster (#dlg), Knöpfe data-a=cb…, Zeile im Menü
 * (row), Hinweis in der Übersicht (hint, flash), SCHILD „Neu: Cloud-Sicherung“ (news). Teil von Cloud (cloud.js):
 * CloudDialog(C) wird dort einmal beim Laden aufgerufen; C enthält die Namen des Kerns (read, write, sync, upload …),
 * zurück kommt { act, row, where, hint, news, newsDone, begin, flash, when, paint, show }. show(v, leer) setzt die Seite (für Wiederherstellen im Kern).
 * ========================================================================== */
const CloudDialog = (C) => {
  'use strict';
  const { AGAIN, AGE, DEF, DEL, KEY, LINE, NEWS, NEWS_END, TX, WAIT, WARN, WORKER, active, apply, auto, call, changed, choose, come, core, dels, err, find, forget, fresh, good, hash, join, latest, leave, line, note, put, read, refresh, setDels, settle, size, state, stop, sweep, sync, upload, wipe, write } = C;
  const { ABC, b64d, b64u, can, check12, dec, derive, enc, format, keys, newCode, parse, rnd, seal, unseal } = CloudKrypto;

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
  // Für den Kern (Wiederherstellen): Seite des Dialogs setzen, auf Wunsch die Eingaben leeren
  const show = (v, clear) => {
    if (clear) tmp = {};
    view = v;
  };
  return { act, row, where, hint, news, newsDone, begin, flash, when, paint, show };
};

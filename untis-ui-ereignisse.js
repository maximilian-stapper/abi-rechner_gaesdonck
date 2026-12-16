// untis-ui-ereignisse.js – alle Eingaben im Untis- und Klausuren-Tab (data-u="…"), Auffrischen bei neuen Daten,
// Schließen eines Blatts; am Ende das Objekt UntisUI für die übrigen Dateien. Lädt als letzter Teil.
'use strict';

// ---------- Ereignisse ----------
const go = (v) => {
  view = v;
  msg = null;
  render();
  scrollTo(0, 0);
};
const say = (c, t) => {
  msg = { c, t };
  const b = $('#us-msg');
  if (b) {
    const neu = !b.textContent;
    b.className = 'un-msg ' + c;
    b.textContent = t;
    if (neu) Motion.run('meldung', b, true); // gleitet herein (motion-meldung.js)
  }
};
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-u]');
  if (!t || t.disabled) return;
  const a = t.dataset.u,
    d = t.dataset;
  if (a == 'abi') {
    // Bereich wechseln: Markierung sofort, Inhalt ein Bild später (motion.js)
    tab = lastTab;
    Motion.tap(t, render);
  } else if (a == 'un' || a == 'kpt') {
    if (!mine(tab)) lastTab = tab;
    tab = a == 'un' ? 'un' : 'kp';
    kept.clear();
    view = 'plan';
    msg = null;
    Motion.tap(t, () => {
      render();
      scrollTo(0, 0);
    });
  } else if (a == 'prev' || a == 'next') {
    wk = U.util.add(wk, a == 'prev' ? -7 : 7);
    render();
  } else if (a == 'today') {
    wk = homeWeek();
    render();
  } else if (a.slice(0, 2) == 'nt') UP.act(a); // Erinnerungen (untis-push.js)
  else if (a == 'setup') go('setup');
  else if (a == 'plan') go('plan');
  else if (a == 'mx') {
    Motion.run('meldung', t.closest('.un-msg')); // klappt zusammen (motion-meldung.js)
    msg = null;
    render();
  } else if (a == 'sync') quick();
  else if (a == 'dosync') doSync();
  else if (a == 'qrcam') qrCamera();
  else if (a == 'qrimg') $('#uqf').click();
  else if (a == 'ptest') {
    say('', 'Prüfe …');
    pcheck(U.configure().proxy).then(([c, tx]) => say(c, tx));
  } else if (a == 'mtest') {
    const kv = $('#us-mk'),
      mu = $('#us-mu');
    try {
      if (kv && kv.value.trim()) {
        const r = saveKey(kv.value);
        kv.value = '';
        if (r && r.user && mu) mu.value = r.user;
      }
    } catch (x) {
      return say('err', x.message);
    }
    if (mu) uxSet({ mUser: mu.value.trim() });
    const c = mcfg();
    if (!c.key) return say('warn', 'Trag zuerst den Schlüssel ein.');
    if (!c.user) return say('warn', 'Trag zuerst den Benutzer ein.');
    if (!cspAllows(c.proxy)) return say('err', cspHint(c.proxy));
    say('', 'Prüfe Anmeldung …');
    UM.test(c).then(
      (r) => say('ok', 'Anmeldung klappt' + (r.name ? ' (' + r.name + ')' : '') + '. Jetzt kannst du abgleichen.'),
      (er) => say('err', (er && er.message) || 'Die Anmeldung ist fehlgeschlagen.'),
    );
  } else if (a == 'mkeyrm') {
    keySet('');
    uxSet({ mUser: '' });
    msg = null;
    render();
  } else if (a == 'ics') $('#uf').click();
  else if (a == 'kpnote') {
    // Note zur Klausur eintragen: zum Halbjahr im Abi-Rechner wechseln, Noten-Dialog beim Feld „Schriftlich“
    const k = d.k;
    Sheet.close();
    if (!st || !courses().some((c) => c.k === k)) return;
    tab = +k.split('.')[1];
    render();
    scrollTo(0, 0);
    edit(k, 's');
  } else if (a == 'kpx') {
    const x = kpList[+d.i];
    if (x) kpSheet(x);
  } else if (a == 'kpwk') kpWeek(d.w);
  else if (a == 'kpics') kpIcs();
  else if (a == 'kpst') {
    uxSet({ stufe: d.v });
    render();
  } else if (a == 'kppast') {
    kpPast = !kpPast;
    render();
  } else if (a == 'ls') sheet(d.k, { date: d.d, id: d.id, start: d.s });
  else if (a == 'sub') sheet(d.k);
  else if (a == 'chk') {
    const h = hws().find((x) => x.id === d.id);
    if (h) {
      if (!kept.has(h.id)) kept.set(h.id, !!h.done);
      U.setDone(d.id, !h.done);
    }
  } else if (a == 'hwall') {
    hwAll = d.v == '1';
    kept.clear();
    render();
  } else if (a == 'hwnew') addForm(d.k || '');
  else if (a == 'hwcancel') {
    if (d.k) sheet(d.k);
    else Sheet.close();
  } else if (a == 'hwsave') {
    const k = $('#ua').value,
      text = $('#ut').value.trim(),
      nl = $('#udm').dataset.m === 'next' ? nextLesson(k) : null,
      due = nl ? nl.date : $('#ud').value,
      nm = US.name(k);
    if (!text) {
      $('#ut').focus();
      return;
    }
    U.hwAdd(nm !== k ? { sub: k, subName: nm, text, due } : { sub: '', subName: k, text, due });
    sheet(k);
  } else if (a == 'hwdue') dueUi(d.v);
  else if (a == 'hwdel') {
    if (confirm('Diese Hausaufgabe löschen?')) U.hwRemove(d.id);
  } else if (a == 'x') Sheet.close();
  else if (a == 'rmdata' && confirm('Stundenplan, Hausaufgaben, Kalender-Link und Schlüssel auf diesem Gerät löschen? Erinnerungen werden ausgeschaltet.')) {
    U.reset();
    wipe();
    defaults();
    msg = null;
    render();
  }
});

document.addEventListener('change', (e) => {
  const t = e.target,
    f = t.dataset && t.dataset.uf;
  if (t.id == 'uqf' && t.files && t.files[0]) {
    const file = t.files[0];
    t.value = '';
    say('', 'Lese den QR-Code …');
    UQ.fromFile(file).then(useQr, (x) => say('err', x.message || 'Das Bild konnte nicht gelesen werden.'));
    return;
  }
  if (t.id == 'ua') dueUi(); // anderes Fach: nächste Stunde neu suchen
  if (t.id == 'uf' && t.files && t.files[0]) {
    const r = new FileReader();
    t.value = '';
    r.onload = () => {
      try {
        const n = U.importIcs(r.result);
        msg = { c: 'ok', t: n + ' Stunden aus der Datei übernommen.' };
      } catch (x) {
        msg = { c: 'err', t: x.message || 'Die Datei konnte nicht gelesen werden.' };
      }
      redraw();
    };
    r.onerror = () => {
      msg = { c: 'err', t: 'Die Datei konnte nicht gelesen werden.' };
      redraw();
    };
    r.readAsText(t.files[0]);
    return;
  }
  if (!f) return;
  if (f.slice(0, 2) == 'nt') return UP.set(f, t.value); // Erinnerungen: Tage vorher, Uhrzeit
  if (f == 'ical') {
    const v = t.value.trim();
    uxSet({ ical: v });
    const i = v ? icalCheck(v) : null,
      el = $('#us-ical-info');
    el.textContent = i ? (i.err ? i.err : 'Link erkannt.') : 'Der Link ist wie ein Passwort für deinen Stundenplan: nicht weitergeben.';
    el.classList.toggle('bad', !!(i && i.err));
  } else if (f == 'muser') uxSet({ mUser: t.value.trim() });
  else if (f == 'mkey') {
    const el = $('#us-mk-info');
    try {
      const r = saveKey(t.value);
      if (!r) return;
      if (r.user) $('#us-mu').value = r.user;
      t.value = '';
      t.placeholder = 'gespeichert, zum Ersetzen neu eingeben';
      el.textContent = 'Schlüssel gespeichert' + (r.user ? ' (Benutzer übernommen)' : '') + '. Er bleibt nur auf diesem Gerät.';
      el.classList.remove('bad');
    } catch (x) {
      el.textContent = x.message;
      el.classList.add('bad');
    }
  } else if (f == 'map') {
    const m = Object.assign({}, U.configure().subjectMap);
    if (t.value) m[t.dataset.n] = t.value;
    else delete m[t.dataset.n];
    U.configure({ subjectMap: m });
  }
});

// Daten haben sich geändert: Plan oder geöffnetes Blatt neu zeichnen (die Einrichten-Seite nicht, sonst gehen Eingaben verloren)
U.on('change', () => {
  if (!active()) return;
  if (dlg().open) {
    // offenes Blatt auffrischen, aber keins, das gerade zugeht (sheet.js), sonst ginge es wieder auf
    if (cur && Sheet.shown()) cur.due ? dueSheet() : sheet(cur.k, cur.ls);
  } else if (view == 'plan') render();
});
U.on('status', paintBusy);
// Nach dem Schließen eines Blatts den Plan auffrischen und den Zustand zurücksetzen
dlg().addEventListener('close', () => {
  if (cam) cam.stop(); // Kamera aus, wenn der Scan-Dialog zugeht
  cam = null;
  cur = null;
  if (active() && view == 'plan') render();
});

// key: welche Ansicht gerade gezeigt wird (für motion.js: neue Ansicht = Kästen zoomen auf)
// Für den Analyse-Text (prompt.js): anstehende eigene Klausuren laut Klausurplan (ohne LK-Klausuren mit „?“) und das
// Halbjahr des Plans (idx wie SEM, -1 in der EF)
const upcoming = () => {
  const kp = kpData();
  if (!kp) return null;
  const td = U.util.today();
  return {
    idx: kp.p.stufe === 'EF' ? -1 : kp.p.idx,
    list: kpList.filter((e) => e.date >= td && !e.unsure).map((e) => ({ date: e.date, name: US.name(kpKey(e)), dur: e.dur })),
  };
};

// Für die übrigen Dateien (views.js, events.js, prompt.js …); alles andere bleibt intern
const UntisUI = { head, view: view_, key: () => (tab === 'kp' ? 'kp' : 'un:' + view), wipe, defaults, due: dueSheet, upcoming, FROM, TO };

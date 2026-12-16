// untis-ui-blatt.js – Blätter im Fenster (#dlg über sheet.js): Fach mit Stunden und Hausaufgaben, fällige Aufgaben,
// Hausaufgabe eintragen. Teil von UntisUI (untis-ui.js), lädt nach untis-ui-klausuren.js.
'use strict';

// ---------- Blätter (Dialog) ----------
const dlg = () => $('#dlg');
function findLesson(date, id, start) {
  const a = U.day(date, { merge: 10 });
  return a.find((x) => x.id === id) || a.find((x) => start && x.start <= start && x.end > start) || null;
}
function lessonInfo(l) {
  const row = (a, b) => (b ? `<div class=un-li><span>${a}</span><b>${esc(b)}</b></div>` : ''),
    sx = { cancelled: 'Entfällt', changed: 'Geändert (Vertretung oder Raumänderung)', exam: 'Klausur oder Prüfung' }[l.status];
  return `<div class=un-info>${row('Zeit', fmt(l.date) + ' · ' + l.start + '–' + l.end + (l.n > 1 ? ' (' + l.n + ' Stunden)' : ''))}${row('Raum', l.room)}${row('Lehrkraft', l.teacher)}${row('Kurs', l.subName && l.subName !== label(l) ? l.subName : '')}${row('Status', sx || '')}${row('Untis-Kennung', l.raw || (l.src === 'ms' ? '(vor dem Update abgeglichen)' : ''))}${l.note ? `<div class=un-note>${esc(l.note)}</div>` : ''}</div>`;
}
function sheet(k, ls) {
  cur = { k, ls };
  const d = dlg(),
    reg = subjects(),
    all = hws().filter((h) => key(h) === k),
    op = all.filter((h) => !wasDone(h)),
    dn = all.filter(wasDone),
    l = ls ? findLesson(ls.date, ls.id, ls.start) : null,
    old = d.querySelector('.dbody'),
    y = old ? old.scrollTop : 0,
    list = (a) => a.map((h) => hwItem(h, false)).join('');
  // Aus einer Stunde geöffnet: zuerst, was genau auf diese Stunde fällig ist, darunter die übrigen offenen
  let open_;
  if (l) {
    const mine = op.filter((h) => hwAt(hwLesson(h), l)),
      rest = op.filter((h) => !mine.includes(h));
    open_ = `<h4>Auf diese Stunde</h4>${mine.length ? list(mine) : '<p class=d>Keine Hausaufgaben auf diese Stunde.</p>'}${rest.length ? '<h4>Weitere offene</h4>' + list(rest) : ''}`;
  } else open_ = `<h4>Hausaufgaben</h4>${op.length ? list(op) : '<p class=d>Keine offenen Hausaufgaben.</p>'}`;
  d.className = 'un';
  d.innerHTML = `<h3 style="--h:${hue(k)}"><span class=dot></span>${esc(reg.get(k) || US.name(k))}</h3><div class=dbody>${l ? lessonInfo(l) : ''}${open_}${dn.length ? '<h4>Erledigt</h4>' + dn.map((h) => hwItem(h, false)).join('') : ''}</div><div class=bar><button type=button class=bt data-u=hwnew data-k="${esc(k)}">+ Hausaufgabe</button><button type=button class="bt pr" data-u=x>Schließen</button></div>`;
  Sheet.open();
  const nb = d.querySelector('.dbody');
  if (nb) nb.scrollTop = y;
}
// Nach dem Tipp auf eine Erinnerung: was ab morgen bis „Tage vorher“ (Einstellung der Erinnerungen) fällig ist.
// Abgehakte bleiben sichtbar (durchgestrichen), damit die Liste beim Abhaken nicht springt.
function dueSheet() {
  cur = { due: true };
  const d = dlg(),
    reg = subjects(),
    td = U.util.today(),
    a = U.util.add(td, 1),
    b = U.util.add(td, Math.max(1, UP.days())),
    all = hws().filter((h) => h.due && h.due >= a && h.due <= b),
    open = all.filter((h) => !h.done),
    onlyTomorrow = all.every((h) => h.due === a),
    day = (s) => (s === a ? 'Morgen' : s === U.util.add(td, 2) ? 'Übermorgen' : fmt(s)),
    dates = [...new Set(all.map((h) => h.due))];
  let body;
  if (!all.length) body = `<p class=d>${b === a ? 'Für morgen' : 'Für die nächsten Tage'} ist nichts mehr offen.</p>`;
  else if (onlyTomorrow) body = all.map((h) => hwItem(h, true, reg)).join('');
  else body = dates.map((s) => `<h4>${day(s)}</h4>` + all.filter((h) => h.due === s).map((h) => hwItem(h, true, reg)).join('')).join('');
  d.className = 'un';
  d.innerHTML = `<h3>${onlyTomorrow ? 'Morgen fällig' : 'Bald fällig'}</h3><div class=dbody>${body}${all.length && !open.length ? '<p class=d>Alles erledigt.</p>' : ''}</div><div class=bar><button type=button class="bt pr" data-u=x>Schließen</button></div>`;
  Sheet.open();
}
// Nächste Stunde in diesem Fach nach heute laut Untis-Plan (für „fällig zur nächsten Stunde“), sonst null
function nextLesson(k) {
  const td = U.util.today();
  for (let i = 1; i <= 56; i++) {
    const l = U.day(U.util.add(td, i)).find((x) => key(x) === k && x.status !== 'cancelled');
    if (l) return l;
  }
  return null;
}
// Fälligkeit im Formular: „Nächste Stunde“ (wenn Untis eine kennt) oder ein Datum
function dueUi(mode) {
  const box = $('#udm');
  if (!box) return;
  if (mode) box.dataset.pick = mode; // eigene Wahl merken, auch über einen Fachwechsel ohne Stunde hinweg
  const l = nextLesson($('#ua').value),
    m = l ? box.dataset.pick || 'next' : 'date';
  box.dataset.m = m;
  box.querySelectorAll('button').forEach((b) => {
    const on = b.dataset.v === m;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on);
    if (b.dataset.v === 'next') b.disabled = !l;
  });
  $('#udn').textContent = l ? fmt(l.date) + ', ' + l.start + ' Uhr' : 'Keine Stunde in diesem Fach im Stundenplan gefunden.';
  $('#udn').hidden = m !== 'next' && !!l;
  $('#ud').hidden = m !== 'date';
  Motion.glide(box); // Umrandung zum gewählten Knopf wandern lassen
}

function addForm(k) {
  cur = null;
  const d = dlg(),
    reg = subjects(),
    rest = Object.entries(US.NAMES).filter(([id]) => id !== 'e9' && id !== 'stl' && !reg.has(id)),
    opt = (id, n) => `<option value="${esc(id)}"${id === k ? ' selected' : ''}>${esc(n)}</option>`;
  d.className = 'un';
  d.innerHTML = `<h3>Hausaufgabe eintragen</h3><div class=dbody><h4>Fach</h4><select id=ua>${reg.size ? `<optgroup label="Aus deinem Plan">${[...reg.entries()].map(([id, n]) => opt(id, n)).join('')}</optgroup>` : ''}<optgroup label="${reg.size ? 'Weitere Fächer' : 'Fächer'}">${rest.map(([id, n]) => opt(id, n)).join('')}</optgroup></select><h4>Aufgabe</h4><textarea id=ut rows=3 maxlength=500 placeholder="z. B. S. 45 Nr. 3"></textarea><h4>Fällig</h4><div class=un-tg role=group aria-label="Fälligkeit" id=udm><button type=button data-u=hwdue data-v=next>Nächste Stunde</button><button type=button data-u=hwdue data-v=date>Datum wählen</button></div><small class="d un-udn" id=udn></small><input type=date id=ud value="${U.util.add(U.util.today(), 1)}"></div><div class=bar><button type=button class=bt data-u=hwcancel data-k="${esc(k)}">Abbrechen</button><button type=button class="bt pr" data-u=hwsave>Speichern</button></div>`;
  // Mit Text im Feld geht das Formular nicht durch Wegwischen, Escape oder Tipp daneben zu (sheet.js), nur über
  // „Abbrechen“. Fokus gleich im Tipp, sonst öffnet iOS die Tastatur nicht; das Blatt rückt dann über sie (sheet.js).
  Sheet.open({ keep: () => !!($('#ut') && $('#ut').value.trim()) });
  dueUi();
  $('#ut').focus({ preventScroll: true });
}

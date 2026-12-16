// untis-ui-klausuren.js – Klausuren-Tab: eigene Klausuren aus klausurplan.js/klausuren.js, Wochenliste, Sprung in
// den Stundenplan (kpWeek), Kalender-Datei (.ics). Teil von UntisUI (untis-ui.js), lädt nach untis-ui-plan.js.
'use strict';

// ---------- Klausurplan (klausurplan.js + klausuren.js) ----------
// Nur die Klausuren der eigenen schriftlichen Fächer, dazu Ferien und schulfreie Tage, Woche für Woche
const KP = typeof KLAUSURPLAN !== 'undefined' ? KLAUSURPLAN : null,
  KL = typeof Klausuren !== 'undefined' ? Klausuren : null,
  MOL = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'],
  WDL = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'],
  STUFEN = ['EF', 'Q1', 'Q2'],
  dm = (s) => P(s).getDate() + '.' + (P(s).getMonth() + 1) + '.';
let kpPast = false,
  kpList = []; // Klausuren der letzten Anzeige (data-i zeigt hierauf)

// Stufe: selbst gewählt, sonst aus der Untis-Klasse ('Q1'), sonst Q1
function kpStufe() {
  const x = ux().stufe;
  if (STUFEN.includes(x)) return x;
  const td = U.util.today(),
    n = {};
  U.range(U.util.add(td, -14), U.util.add(td, 28)).forEach((l) => {
    const m = /\b(EF|Q1|Q2)\b/i.exec(l.cls || '');
    if (m) n[m[1].toUpperCase()] = (n[m[1].toUpperCase()] || 0) + 1;
  });
  return Object.keys(n).sort((a, b) => n[b] - n[a])[0] || 'Q1';
}
function kpProfile() {
  const stufe = kpStufe(),
    idx = (stufe === 'Q2' ? 2 : 0) + (KP.hj === 2 ? 1 : 0), // Halbjahr wie SEM: Q1.1, Q1.2, Q2.1, Q2.2
    cells = (st && st.cells) || {},
    lks = stufe === 'EF' ? [] : Object.keys(cells).filter((k) => (cells[k] || [])[idx] === 'LK'),
    lkNr = {},
    subs = new Set(),
    td = U.util.today();
  // Aus Untis: welche Fächer im Plan stehen (für die EF) und die LK-Kursnummer ('M L2' → 2) für die Bänder
  U.range(U.util.add(td, -28), U.util.add(td, 28)).forEach((l) => {
    const { base, lk } = US.split(key(l));
    subs.add(base === 'es' && /^S9/i.test(l.subName || '') ? 'e9' : base);
    const m = lk && /L[Kk]?[\s._-]*(\d{1,2})(?!\d)/.exec(l.subName || '');
    if (m) lkNr[base] = +m[1];
  });
  return { stufe, idx, cells, lks, lkNr, subs };
}
const kpKey = (e) => (e.lk ? e.k + '-lk' : e.k),
  // „Note eintragen“: Kurs im Abi-Rechner zu einer Klausur ('de.1' usw.), sonst ''. Nur Q-Phase, nur schriftliche
  // Kurse (S, LK) im Halbjahr des Plans, erst ab dem Tag der Klausur. p = kpProfile(), td = heute.
  kpNote = (e, p, td) => {
    if (!st || !p || p.stufe === 'EF' || e.date > td) return '';
    const t = ((st.cells || {})[e.k] || [])[p.idx];
    return t === 'S' || t === 'LK' ? e.k + '.' + p.idx : '';
  },
  kpDur = (e) => (e.dur ? e.dur + ' Min.' : 'mündlich'),
  kpIn = (d, td) => {
    const n = Math.round((P(d) - P(td)) / 864e5);
    return n === 0 ? 'heute' : n === 1 ? 'morgen' : 'in ' + n + ' Tagen';
  };

// Klausurplan für die aktuelle Person auswerten (einmal pro Anzeige, für Wochenplan und Karte)
function kpData() {
  if (!KP || !KL) return null;
  const p = kpProfile(),
    weeks = KL.build(KP, p);
  kpList = weeks.flatMap((w) => w.days.flatMap((d) => d.exams));
  return { p, weeks };
}

function kpCard(td, kp) {
  if (!kp) return '';
  const { p, weeks } = kp,
    sem = p.stufe === 'EF' ? 'EF' : SEM[p.idx],
    toggle = `<div class=un-tg role=group aria-label="Stufe">${STUFEN.map((s) => `<button type=button data-u=kpst data-v=${s} aria-pressed="${s === p.stufe}" class="${s === p.stufe ? 'on' : ''}">${s}</button>`).join('')}</div>`;
  const upcoming = kpList.filter((e) => e.date >= td),
    nx = upcoming[0],
    noWritten = p.stufe !== 'EF' && !Object.values(p.cells).some((c) => c && (c[p.idx] === 'S' || c[p.idx] === 'LK'));

  // Wochen: vergangene einklappen, ganze Ferienwochen zu einer Zeile zusammenfassen, Monatsnamen dazwischen
  const past = weeks.filter((w) => U.util.add(w.mon, 4) < td),
    shown = kpPast ? weeks : weeks.filter((w) => U.util.add(w.mon, 4) >= td),
    rows = [];
  let lastMo = -1;
  for (let i = 0; i < shown.length; i++) {
    const w = shown[i],
      off = w.days.every((d) => d.off) && w.days.every((d) => d.off === w.days[0].off) ? w.days[0].off : '',
      mo = P(U.util.add(w.mon, 3)).getMonth();
    if (mo !== lastMo) {
      rows.push(`<div class=kp-mo>${MOL[mo]}${mo === 0 || lastMo === -1 ? ' ' + P(U.util.add(w.mon, 3)).getFullYear() : ''}</div>`);
      lastMo = mo;
    }
    if (off) {
      let j = i;
      while (j + 1 < shown.length && shown[j + 1].days.every((d) => d.off === off)) j++;
      const last = shown[j],
        kws = kw(w.mon) + (j > i ? '–' + kw(last.mon) : '');
      rows.push(`<div class="kp-wk kp-fw"><div class=kp-kw><b>${kws}</b></div><div class=kp-off><b>${esc(off)}</b><small>${dm(w.mon)}–${dm(U.util.add(last.mon, 4))}</small></div></div>`);
      i = j;
      continue;
    }
    const isCur = w.mon === U.util.mon(td),
      cells = w.days
        .map((d, di) => {
          const prevOff = di > 0 && w.days[di - 1].off === d.off;
          const ex = d.exams
            .map((e) => {
              const k = kpKey(e),
                n = kpList.indexOf(e);
              return `<button type=button class="kp-x${e.unsure ? ' q' : ''}${e.date < td ? ' pa' : ''}" data-u=kpx data-i=${n} style="--h:${hue(k)}" aria-label="${esc(US.name(k) + ', ' + fmt(e.date) + ', ' + kpDur(e) + (e.unsure ? ', nur wenn dein Kurs im Band ' + e.band + ' liegt' : ''))}"><b>${esc(US.short(e.k) || e.k)}</b><small>${e.lk ? 'LK' + (e.unsure ? '?' : '') + ' ' : ''}${e.dur ? e.dur + '′' : 'mdl.'}</small></button>`;
            })
            .join('');
          const ev = d.events.map((x) => `<small class=kp-ev title="${esc(x.long)}">${esc(x.ev)}</small>`).join('');
          return `<div class="kp-d${d.off ? ' off' : ''}${d.date === td ? ' today' : ''}"><i>${P(d.date).getDate()}</i>${d.off && !prevOff ? `<small class=kp-ol title="${esc(d.off)}">${esc(/ferien/i.test(d.off) ? 'Ferien' : d.off)}</small>` : ''}${ex}${ev}</div>`;
        })
        .join('');
    rows.push(`<div class="kp-wk${isCur ? ' cur' : ''}"><button type=button class="kp-kw${w.mon === wk ? ' on' : ''}" data-u=kpwk data-w=${w.mon} aria-label="KW ${kw(w.mon)} im Stundenplan zeigen"><b>${kw(w.mon)}</b></button>${cells}</div>`);
  }

  // Wie im Untis-Tab: „Als Nächstes“ als eigener Block über der Karte, in der Karte direkt der Kalender.
  // Darunter nur Hinweise, die gerade etwas erklären (keine Klausuren, „?“); Plan-Stand steht im Detail-Dialog.
  // Nach einer Klausur ein kleiner Hinweis „Note eintragen“ für die jüngste der letzten sechs Wochen, deren Note noch
  // fehlt: im Kurs sind weniger schriftliche Noten eingetragen, als laut Plan schon geschrieben wurden, und es gibt
  // noch keine Endnote (LK mit „?“ zählen nicht). Verschwindet, sobald die Note eingetragen ist.
  const back = U.util.add(td, -42),
    done = kpList.filter((e) => !e.unsure && e.date < td && kpNote(e, p, td)),
    nIn = (k) => {
      const g = st.g[k] || {};
      return g.f != null && g.f !== '' ? Infinity : (g.s || []).filter((v) => v !== '' && v != null).length;
    },
    todo = done.filter((e) => e.date >= back && done.filter((x) => x.k === e.k).length > nIn(kpNote(e, p, td))),
    ne = todo[todo.length - 1],
    note = ne
      ? `<button type=button class=un-nx data-u=kpnote data-k="${esc(kpNote(ne, p, td))}" style="--h:${hue(kpKey(ne))}"><span class=dot></span><b>Note eintragen</b><span class=nm>${esc(US.name(kpKey(ne)))}</span><small>${ne.dur ? 'Klausur' : 'Prüfung'} vom ${fmt(ne.date)}</small></button>`
      : '';
  const top = `<div class=un-hh><h2>Klausuren</h2>${toggle}</div>`,
    next = nx
      ? `<button type=button class=un-nx data-u=kpx data-i=${kpList.indexOf(nx)} style="--h:${hue(kpKey(nx))}"><span class=dot></span><b>Als Nächstes</b><span class=nm>${esc(US.name(kpKey(nx)))}</span><small>${fmt(nx.date)} · ${kpIn(nx.date, td)}</small></button>`
      : '',
    count = nx
      ? ''
      : `<small class="d kp-nt">${noWritten ? `Im Abi-Rechner sind für ${sem} keine schriftlichen Fächer eingetragen. Trag deine Kurse dort ein (S oder LK), dann erscheinen hier deine Klausuren.` : kpList.length ? 'In diesem Halbjahr stehen keine Klausuren mehr an.' : 'Für deine Fächer stehen in diesem Plan keine Klausuren.'}</small>`,
    pastBtn = past.length ? `<button type=button class="lk kp-past" data-u=kppast aria-expanded="${kpPast}">${kpPast ? 'Vergangene Wochen ausblenden' : past.length + ' vergangene Woche' + (past.length === 1 ? '' : 'n') + ' zeigen'}</button>` : '',
    unsure = kpList.some((e) => e.unsure && e.date >= td)
      ? `<small class="d kp-nt"><b>?</b> = LK-Klausur nur, falls dein Kurs in diesem Band liegt.</small>`
      : '',
    grid = `<div class=kp><div class="kp-wk kp-hd"><span>KW</span>${WD.slice(0, 5).map((d) => `<span>${d}</span>`).join('')}</div>${rows.join('')}</div>`;
  // Ganz unten: eigene Klausuren in den eigenen Kalender (Apple, Google, Outlook) übernehmen
  const exp = upcoming.filter((e) => !e.unsure),
    skip = upcoming.length - exp.length,
    cal = `<div class=kp-cal><button type=button class="bt pr" data-u=kpics${exp.length ? '' : ' disabled'}>In meinen Kalender eintragen</button>${exp.length && skip ? `<small class=d>${skip} LK-Klausur${skip === 1 ? '' : 'en'} mit ? ${skip === 1 ? 'ist' : 'sind'} nicht dabei.</small>` : ''}</div>`;
  return `${next}${note}<div class=g id=kp>${top}${pastBtn}${grid}${count}${unsure}${cal}</div>`;
}

function kpSheet(e) {
  const k = kpKey(e),
    d = dlg(),
    row = (a, b) => `<div class=un-li><span>${a}</span><b>${esc(b)}</b></div>`,
    dd = P(e.date),
    nk = kpNote(e, kpProfile(), U.util.today());
  cur = null;
  d.className = 'un';
  d.innerHTML = `<h3 style="--h:${hue(k)}"><span class=dot></span>${esc(US.name(k))}</h3><div class=dbody><div class=un-info>${row('Datum', WDL[wdOf(e.date)] + ', ' + dd.getDate() + '. ' + MOL[dd.getMonth()] + ' ' + dd.getFullYear())}${row('Art', e.dur ? 'Klausur, ' + e.dur + ' Minuten' : 'Mündliche Prüfung')}${e.lk ? row('LK-Band', e.band + (e.unsure ? ' (nur, wenn dein Kurs dazugehört)' : '')) : ''}${KL.notes(e).map((n) => row('Hinweis', n)).join('')}${row('Woche', 'KW ' + kw(e.date) + (e.date >= U.util.today() ? ', ' + kpIn(e.date, U.util.today()) : ''))}</div>${nk ? `<button type=button class=bt data-u=kpnote data-k="${esc(nk)}">Note eintragen</button>` : ''}<p class=d>Aus dem ${esc(KP.titel)} (Stand ${esc(KP.stand)}). Der Vertretungsplan in WebUntis hat Vorrang.</p></div><div class=bar><button type=button class=bt data-u=kpwk data-w=${U.util.mon(e.date)}>Woche im Stundenplan</button><button type=button class="bt pr" data-u=x>Schließen</button></div>`;
  Sheet.open();
}
// Kalenderdatei (.ics) mit den anstehenden eigenen Klausuren herunterladen (ohne unsichere LK-Klausuren)
function kpIcs() {
  const td = U.util.today(),
    list = kpList.filter((e) => e.date >= td && !e.unsure);
  if (!list.length) return;
  const url = URL.createObjectURL(new Blob([KL.ics(list, (e) => US.name(kpKey(e)), new Date())], { type: 'text/calendar;charset=utf-8' })),
    a = document.createElement('a');
  a.href = url;
  a.download = 'Klausuren-' + kpStufe() + '-' + KP.von.slice(0, 4) + '-HJ' + KP.hj + '.ics';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
// Woche oben im Stundenplan öffnen
// Eigener Tab „Klausuren“
function kpView() {
  const kp = kpData();
  return kp
    ? kpCard(U.util.today(), kp)
    : `<div class=g><h2>Klausuren</h2><p class=d>Für dieses Halbjahr ist noch kein Klausurplan hinterlegt.</p></div>`;
}
// Woche im Untis-Stundenplan öffnen (wechselt in den Untis-Tab)
function kpWeek(w) {
  wk = w;
  tab = 'un';
  view = 'plan';
  msg = null;
  Sheet.close();
  render();
  const el = $('#un-plan');
  if (el) el.scrollIntoView({ block: 'start' });
  else scrollTo(0, 0);
  Motion.run('leuchten', el); // Zielwoche leuchtet kurz auf (motion-leuchten.js)
}

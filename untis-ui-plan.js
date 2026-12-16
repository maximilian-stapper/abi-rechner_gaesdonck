// untis-ui-plan.js – Untis-Tab: Hausaufgaben (fällig, Liste, Einträge) und Wochenplan (Raster, Stunden, Spuren,
// „Als Nächstes“), plan() baut die ganze Seite. Teil von UntisUI (untis-ui.js), lädt danach; gemeinsame Namen global.
'use strict';

// ---------- Hausaufgaben ----------
function due(h) {
  const t = U.util.today();
  if (!h.due) return { t: 'ohne Datum', c: '' };
  if (h.due === t) return { t: 'heute fällig', c: 'now' };
  if (h.due === U.util.add(t, 1)) return { t: 'morgen fällig', c: 'soon' };
  return { t: 'fällig ' + fmt(h.due), c: '' };
}
// lnk = true: Zeile in der Übersicht (Tippen öffnet das Fach), sonst im Fach-Blatt
function hwItem(h, lnk, reg) {
  const k = key(h),
    d = due(h),
    body = `${lnk ? `<div class=sn>${esc(reg.get(k) || US.name(k, h.subName))}</div>` : ''}<div class=t>${esc(h.text || '(ohne Text)')}</div>${h.remark ? `<div class=r>${esc(h.remark)}</div>` : ''}<small class="due ${d.c}">${esc(d.t)}${h.teacher ? ' · ' + esc(h.teacher) : ''}${h.src === 'manual' ? ' · selbst eingetragen' : ''}</small>`;
  return `<div class="un-hw${h.done ? ' dn' : ''}" style="--h:${hue(k)}"><button type=button class=uchk data-u=chk data-id="${esc(h.id)}" aria-pressed="${!!h.done}" aria-label="${h.done ? 'Als offen markieren' : 'Als erledigt markieren'}"><i></i><i><i></i></i></button>${lnk ? `<button type=button class=un-hb data-u=sub data-k="${esc(k)}">${body}</button>` : `<div class=un-hb>${body}</div>`}${!lnk && h.src === 'manual' ? `<button type=button class=ux data-u=hwdel data-id="${esc(h.id)}" aria-label="Hausaufgabe löschen">✕</button>` : ''}</div>`;
}

// Stunde, zu der eine Hausaufgabe fällig ist → { k, date, start } oder null.
// Mit Fälligkeit: die erste Stunde des Fachs an diesem Tag (eine ausfallende nur, wenn es an dem Tag keine andere gibt),
// sonst die nächste Stunde danach. Ohne Fälligkeit: die nächste Stunde ab jetzt.
function hwLesson(h) {
  const k = key(h),
    td = U.util.today(),
    now = new Date(),
    nowT = two(now.getHours()) + ':' + two(now.getMinutes()),
    d0 = h.due && h.due > td ? h.due : td;
  for (let i = 0; i <= 56; i++) {
    const d = U.util.add(d0, i),
      a = U.day(d).filter((x) => key(x) === k && (h.due || d > td || x.end > nowT)),
      l = a.find((x) => x.status !== 'cancelled') || (i === 0 && h.due ? a[0] : null);
    if (l) return { k, date: d, start: l.start };
  }
  return null;
}
// Liegt die fällige Stunde t im (evtl. zur Doppelstunde zusammengefassten) Block l?
const hwAt = (t, l) => !!t && t.k === key(l) && t.date === l.date && t.start >= l.start && t.start < l.end;

// ---------- Stundenplan ----------
// Überlappende Termine nebeneinander legen (Spuren)
function lay(a) {
  const out = [],
    lanes = [];
  let cl = [],
    end = 0;
  const flush = () => {
    const n = Math.max(...cl.map((x) => x.lane)) + 1;
    cl.forEach((x) => (x.n = n));
    out.push(...cl);
    cl = [];
  };
  for (const x of a) {
    if (cl.length && x.s >= end) {
      flush();
      lanes.length = 0;
    }
    let i = lanes.findIndex((e) => e <= x.s);
    if (i < 0) i = lanes.length;
    lanes[i] = x.e;
    x.lane = i;
    cl.push(x);
    end = Math.max(end, x.e);
  }
  if (cl.length) flush();
  return out;
}
const STX = { cancelled: 'entfällt', changed: 'geändert', exam: 'Klausur' },
  PLAN_HUE = 212; // alle normalen Stunden im Wochenplan in einem ruhigen Blau (passend zu --b)

// Klausurtage laut Klausurplan: an jedem Tag mit Stunden, auch wenn Untis die Klausur schon selbst zeigt
function kpDay(d) {
  if (!d.lessons.length) return [];
  return kpList.filter((e) => e.date === d.date);
}

// due: Liste der fälligen Stunden offener Hausaufgaben (hwLesson); die Zahl steht nur an genau dieser Stunde
function grid(w, due) {
  const td = U.util.today(),
    H = Math.round((T - F) * PX),
    y = (m) => Math.round((m - F) * PX),
    cols = w.days.length;
  let hidden = 0;
  const hl = [];
  for (let h = Math.ceil(F / 60); h * 60 <= T; h++) hl.push(h);
  // Linien zwischen den Stunden: kurze Pause (≤ 5 min) → eine Linie in der Mitte, längere Pause → Linie an Ende und Anfang
  const sl = [];
  for (let i = 1; i < SLOTS.length; i++) {
    const a = mins(SLOTS[i - 1][1]),
      b = mins(SLOTS[i][0]);
    if (b - a <= 5) sl.push((a + b) / 2);
    else sl.push(a, b);
  }
  const axis = hl.map((h) => `<i style="top:${y(h * 60)}px">${h}:00</i>`).join(''),
    lines = sl
      .filter((m) => m > F && m < T)
      .map((m) => `<i class=hl style="top:${y(m)}px"></i>`)
      .join(''),
    marks = new Map(w.days.map((d) => [d.date, kpDay(d)])),
    heads = w.days
      .map((d) => {
        const ex = marks.get(d.date),
          tags = ex.length
            ? `<span class=un-kts>${ex.map((e) => `<button type=button class=un-kt data-u=kpx data-i=${kpList.indexOf(e)} aria-label="${esc('Laut Klausurplan: ' + US.name(kpKey(e)) + (e.dur ? ', ' + e.dur + ' Minuten' : ', mündlich') + (e.unsure ? ', falls dein Kurs im Band ' + e.band + ' liegt' : ''))}">${esc(US.short(e.k) || e.k)}${e.unsure ? '?' : ''}</button>`).join('')}</span>`
            : '';
        return `<div class="un-dh${d.date === td ? ' today' : ''}"><b>${WD[d.wd]}</b><small>${P(d.date).getDate()}.</small>${tags}</div>`;
      })
      .join(''),
    now = new Date(),
    nowM = now.getHours() * 60 + now.getMinutes(),
    colsHtml = w.days
      .map((d) => {
        const items = []; // Stunden unter einer Klausur hat untis.js (day) schon entfernt
        for (const l of d.lessons) {
          const s = Math.max(mins(l.start), F),
            e = Math.min(mins(l.end), T);
          if (e <= s) {
            hidden++;
            continue;
          }
          items.push({ l, s, e });
        }
        const blocks = lay(items)
          .map(({ l, s, e, lane, n }) => {
            const k = key(l),
              h = Math.max(Math.round((e - s) * PX) - 2, 14),
              cnt = due.filter((t) => hwAt(t, l)).length,
              sx = STX[l.status] || '',
              cls = (l.status === 'cancelled' ? ' x' : l.status === 'changed' ? ' c' : l.status === 'exam' ? ' e' : '') + (isLk(k) ? ' is-lk' : '');
            return `<button type=button class="un-ls${cls}" data-u=ls data-k="${esc(k)}" data-d="${d.date}" data-id="${esc(l.id)}" data-s="${l.start}" style="--h:${PLAN_HUE};top:${y(s) + 1}px;height:${h}px;left:calc(${(lane / n) * 100}% + 1px);width:calc(${100 / n}% - 2px)" aria-label="${esc(label(l) + ', ' + l.start + ' bis ' + l.end + (sx ? ', ' + sx : '') + (cnt ? ', ' + cnt + (cnt === 1 ? ' Hausaufgabe' : ' Hausaufgaben') + ' auf diese Stunde' : ''))}"><b>${esc(short(l))}</b>${l.status === 'exam' && h >= 30 ? '<small>Klausur</small>' : ''}${h >= (l.status === 'exam' ? 44 : 30) && l.room && !(l.status === 'exam' && /klausur/i.test(l.room)) ? `<small>${esc(l.room)}</small>` : ''}${cnt ? `<span class=un-bg>${cnt}</span>` : ''}</button>`;
          })
          .join('');
        const line = d.date === td && nowM >= F && nowM <= T ? `<i class=un-now style="top:${y(nowM)}px"></i>` : '';
        return `<div class="un-col${d.date === td ? ' today' : ''}${marks.get(d.date).length ? ' kp-on' : ''}" style="height:${H}px">${lines}${blocks}${line}</div>`;
      })
      .join('');
  return {
    html: `<div class=un-g style="--cols:${cols}"><div></div>${heads}</div><div class=un-g style="--cols:${cols}"><div class=un-ax style="height:${H}px">${axis}</div>${colsHtml}</div>`,
    hidden,
  };
}

function plan() {
  const td = U.util.today(),
    s = U.status(),
    w = U.week(wk, { merge: 10 }),
    hw = hws(),
    open = new Map(),
    reg = subjects(),
    has = s.lessons > 0 || s.homework > 0,
    weekLessons = w.days.reduce((n, d) => n + d.lessons.length, 0),
    kp = kpData();
  hw.filter((h) => !h.done).forEach((h) => open.set(key(h), (open.get(key(h)) || 0) + 1));

  const banner = msg
    ? `<div class="un-msg ${msg.c}" role=status><span>${esc(msg.t)}</span><button type=button class=ux data-u=mx aria-label="Meldung schließen">✕</button></div>`
    : '';

  // Noch nichts eingerichtet
  const first = !has
    ? `<div class=g><h2>Stundenplan und Hausaufgaben</h2><p class=d>Hier erscheinen deine Fächer bunt im Wochenplan, und mit einem Tipp auf ein Fach siehst du die Hausaufgaben. Zum Einrichten scannst du einmal den QR-Code aus Untis, ein Passwort ist nicht nötig.</p><div class=bar style="justify-content:flex-start"><button type=button class="bt pr" data-u=setup>Untis einrichten</button></div></div>`
    : !ready()
      ? `<div class=g><div class="un-msg warn" role=status><span><b>Auf diesem Gerät noch nicht eingerichtet</b><br>Untis wird auf jedem Gerät einmal mit dem QR-Code eingerichtet. Der Schlüssel bleibt auf dem Gerät, auf dem du ihn gescannt hast, und wird nicht übertragen (die frühere Anmeldung über Microsoft geht nicht mehr). ${s.lastSync ? 'Der Plan unten ist deshalb nicht aktuell: Stand ' + esc(stamp(s.lastSync)) + '.' : 'Der Plan unten ist deshalb nicht aktuell.'} Am Computer geht es am einfachsten mit einem Bildschirmfoto des QR-Codes und <i>Bild wählen</i>.</span></div><div class=bar style="justify-content:flex-start"><button type=button class="bt pr" data-u=setup>QR-Code einrichten</button></div></div>`
      : '';

  // Als Nächstes
  const nx = has ? U.next() : null,
    // Läuft die Stunde schon: Ende der ganzen Doppelstunde („bis 09:25“), nicht nur der ersten 45 Minuten
    nxEnd = nx && nx.running ? (U.day(nx.date, { merge: 10 }).find((x) => key(x) === key(nx) && x.start <= nx.start && x.end > nx.start) || nx).end : '',
    nxt = nx
      ? `<button type=button class=un-nx data-u=ls data-k="${esc(key(nx))}" data-d="${nx.date}" data-id="${esc(nx.id)}" data-s="${nx.start}" style="--h:${PLAN_HUE}"><span class=dot></span><b>${nx.running ? 'Jetzt' : 'Als Nächstes'}</b><span class=nm>${esc(label(nx))}</span><small>${nx.running ? 'bis ' + nxEnd : (nx.date === td ? '' : fmt(nx.date) + ' ') + nx.start}${nx.room ? ' · ' + esc(nx.room) : ''}</small></button>`
      : '';

  // Wochenplan
  let g = '',
    note = '';
  if (has) {
    const r = grid(
      w,
      hw.filter((h) => !h.done).map(hwLesson).filter(Boolean),
    );
    g = weekLessons ? `<div data-swap=un-week data-key=${w.from}>${r.html}</div>` : `<p data-swap=un-week data-key=${w.from} class=d style="padding:14px 4px">In dieser Woche sind keine Stunden gespeichert${s.range && s.range[0] ? ` (letzter Abgleich: ${fmt(s.range[0])} bis ${fmt(s.range[1])})` : ''}.</p>`;
    if (r.hidden) note += `<small class="d un-nt">${r.hidden} Termin${r.hidden == 1 ? '' : 'e'} außerhalb von ${FROM} bis ${TO} ${r.hidden == 1 ? 'wird' : 'werden'} nicht angezeigt.</small>`;
  }
  const um = U.unmapped();
  if (um.length) note += `<small class="d un-nt">${um.length} Fach${um.length == 1 ? '' : 'e'} nicht erkannt: ${um.slice(0, 4).map(esc).join(', ')}${um.length > 4 ? ' …' : ''} <button type=button class=lk data-u=setup>Zuordnen</button></small>`;

  const wlabel = (() => {
    const a = P(w.from),
      b = P(U.util.add(w.from, 4));
    return a.getMonth() === b.getMonth() ? `${a.getDate()}.–${b.getDate()}. ${MO[b.getMonth()]}` : `${a.getDate()}. ${MO[a.getMonth()]} – ${b.getDate()}. ${MO[b.getMonth()]}`;
  })();
  const busy = uiBusy || s.busy;

  const planCard = has
    ? `<div class=g id=un-plan><div class=un-nav><button type=button class=ib data-u=prev aria-label="Vorige Woche">‹</button><div class=wk><b>KW ${kw(w.from)}</b><small>${wlabel}</small></div><button type=button class=ib data-u=next aria-label="Nächste Woche">›</button><button type=button class=bt data-u=today${w.from === homeWeek() ? ' disabled' : ''}>Heute</button><button type=button class="ib un-rf" data-u=sync ${busy ? 'data-busy=1 disabled ' : ''}aria-label="Stundenplan aktualisieren" title="Aktualisieren"><svg viewBox="0 0 24 24" width=18 height=18 fill=none stroke=currentColor stroke-width=2.2 stroke-linecap=round stroke-linejoin=round aria-hidden=true><path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/></svg></button></div>${g}<div class=un-foot>${note}${s.lastSync ? `<small class=d>Stand: ${stamp(s.lastSync)}</small>` : ''}<span class=sp></span><button type=button class=lk data-u=setup>Einrichten</button></div></div>`
    : '';

  // Hausaufgaben (Überfälliges fehlt absichtlich)
  // Fach-Chips nur für Fächer, die in der Liste darunter vorkommen (bei „Offen“: mit offenen Hausaufgaben); ein
  // Fach ohne Hausaufgaben öffnet man über seine Stunde im Plan, eintragen geht über „+ Hausaufgabe“
  const list = hwAll ? hw : hw.filter((h) => !wasDone(h)),
    inList = new Set(list.map(key)),
    chips = [...reg.entries()]
      .filter(([k]) => inList.has(k))
      .sort((a, b) => a[1].localeCompare(b[1], 'de'))
      .map(([k, n]) => `<button type=button class=un-chip data-u=sub data-k="${esc(k)}" style="--h:${hue(k)}">${esc(n)}${open.get(k) ? `<em>${open.get(k)}</em>` : ''}</button>`)
      .join('');
  const hwCard = `<div class=g><div class=un-hh><h2>Hausaufgaben</h2><div class=un-tg role=group aria-label="Anzeige"><button type=button data-u=hwall data-v=0 aria-pressed="${!hwAll}" class="${!hwAll ? 'on' : ''}">Offen</button><button type=button data-u=hwall data-v=1 aria-pressed="${hwAll}" class="${hwAll ? 'on' : ''}">Alle</button></div></div>${chips ? `<div class=un-chips>${chips}</div>` : ''}${list.length ? list.map((h) => hwItem(h, true, reg)).join('') : `<p class=d style="margin:10px 0">${hwAll ? 'Noch keine Hausaufgaben.' : 'Keine offenen Hausaufgaben.'}</p>`}<div class=bar style="justify-content:flex-start"><button type=button class=bt data-u=hwnew data-k="">+ Hausaufgabe</button></div></div>`;

  return banner + first + nxt + planCard + hwCard + (has ? UP.card() : '');
}

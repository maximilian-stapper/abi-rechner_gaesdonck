// views.js – HTML des Rechners: render() zeichnet die aktuelle Ansicht nach st und tab neu (ohne Stand: Einrichtung).
// Ansichten: ov() Übersicht, qtab(i) Halbjahr i, ab() Abitur-Tab; Kästen darin: zielBox() Wunschnote, ckCard()
// Zulassungs-Check, snCard() Schnitte, acCard()/yrCard() Hinweise. Untis und Klausuren zeichnet untis-ui.js.
// Klicks darauf behandelt events.js (data-a, data-e, data-t …), Fenster kommen aus dialogs.js.

// Zeichnet die aktuelle Ansicht (tab) in #app neu; ohne Stand die Einrichtung (wizard.js wiz)
function render() {
  if (!st) return wiz();
  // Ansicht für das Layout auf großen Bildschirmen (style.css, Abschnitt „iPad und Mac“); auf dem Handy ohne Wirkung
  $('#app').dataset.view = tab == 'un' || tab == 'kp' || tab == 'ov' || tab == 'ab' ? tab : 'q';
  // Kopfzeile, Tabs und Halbjahr-Umschalter baut Motion.paint nicht neu, sondern stellt nur ihre Markierung um (die
  // Pille gleitet dann weiter, motion.js); neu gebaut wird nur der Inhalt darunter
  const top = `<div class=top>${UntisUI.head(tab)}<button class=bt data-a=menu aria-label=Menü>⋯</button></div>`;
  if (tab == 'un' || tab == 'kp') {
    // Untis-Planer und Klausuren (untis-ui.js)
    Motion.paint($('#app'), top + UntisUI.view());
    Motion.show(UntisUI.key());
    return;
  }
  // Drei Tabs. tab bleibt 'ov', 'ab' oder die Zahl des Halbjahrs (0–3, SEM); „Halbjahre“ öffnet das zuletzt gewählte,
  // zu Beginn das laufende (hjNow). Das Halbjahr selbst wählt der Umschalter in qtab().
  const q = typeof tab == 'number';
  if (q) hj = tab;
  else if (hj == null) hj = hjNow(st.y);
  const tabs = [
    ['ov', 'Übersicht', tab == 'ov'],
    [hj, 'Halbjahre', q],
    ['ab', 'Abitur', tab == 'ab'],
  ];
  Motion.paint(
    $('#app'),
    top +
      `<nav class=tabs>${tabs.map(([k, l, on]) => `<button data-t="${k}" class="${on ? 'on' : ''}">${l}</button>`).join('')}</nav>` +
      (tab == 'ov' ? Cloud.hint() + acCard() + ov() : tab == 'ab' ? ab() : qtab(+tab)),
  );
  Motion.show('a:' + tab);
}
// Halbjahr für den Tab „Halbjahre“: zuletzt gewählt, sonst das laufende. Die Q1 beginnt im August zwei Jahre vor dem
// Abitur, gewechselt wird im Februar. Ohne Abiturjahr, vor der Q1 und nach dem Abitur: erstes bzw. letztes Halbjahr.
let hj = null;
function hjNow(y, d = new Date()) {
  if (!y) return 0;
  const m = (d.getFullYear() - (y - 2)) * 12 + d.getMonth() - 7; // Monate seit dem 1. August vor der Q1.1
  return Math.min(3, Math.max(0, Math.floor(m / 6)));
}
// Einmaliger Hinweis nach der Umstellung der Advanced Class ab 2030 (state.js fit, st.acAlt): Sie ersetzt den
// Projektkurs nicht mehr. Ihre alten Noten werden genannt, damit nichts unbemerkt verschwindet; „Verstanden“ (acok)
// löscht sie.
function acCard() {
  const a = st.acAlt;
  if (!a || !isNeu(st)) return '';
  const old = ['pk.2', 'pk.3']
    .map((k) => {
      const g = a.g[k];
      if (!g) return '';
      const f = g.f !== undefined && g.f !== null && g.f !== '' ? g.f + ' Punkte (Endnote)' : 'vorläufige Noten';
      return SEM[+k.split('.')[1]] + ': ' + f;
    })
    .filter(Boolean);
  return `<div class=g><h2>Advanced Class: neue Regel</h2><p class=d>Ab dem Abitur ${NEU_AB} ersetzt die Advanced Class den Projektkurs nicht mehr. Sie zählt jetzt wie ein Vertiefungskurs: Ihre Halbjahre zählen zu den ${RULE27.belegt} belegten Kursen, sie bringt aber keine Punkte fürs Abitur. Den Projektkurs in Q2.1 und Q2.2 belegst du zusätzlich.</p><p class=d>${old.length ? 'Die Noten, die du bei der Advanced Class' + (a.name ? ' (' + esc(a.name) + ')' : '') + ' eingetragen hattest, zählen deshalb nicht mehr: ' + esc(old.join(', ')) + '. ' : ''}Trag bitte die Noten deines Projektkurses ein und prüfe unter „Fächer und Abiturfächer ändern“ sein Referenzfach.</p><div class=bar><button class=bt data-a=wz>Einrichtung öffnen</button><button class="bt pr" data-a=acok>Verstanden</button></div></div>`;
}
// Hinweis für Stände ohne Abiturjahrgang (eingerichtet vor dieser Abfrage): Sie rechnen nach der bisherigen APO-GOSt.
const yrCard = () =>
  st.y
    ? ''
    : `<div class=g><h2>In welchem Jahr machst du Abitur?</h2><p class=d>Ab dem Abitur ${NEU_AB} gilt in NRW eine neue Prüfungsordnung mit fünf Abiturfächern, Projektkurs in der Q2 und anderer Rechenweise. Bis du deinen Jahrgang angibst, rechnet der Rechner nach den bisherigen Regeln (Abitur bis ${NEU_AB - 1}).</p><div class=bar><button class="bt pr" data-a=yr>Abiturjahr angeben</button></div></div>`;
// Ab dem Abitur 2030 ist die Rechnung neu (APO-GOSt (2027) gilt erst ab 01.08.2027): deutlich als Beta kennzeichnen.
const BETA = '<span class=beta>Beta</span>',
  betaCard = () =>
    `<div class="g betabox"><h2>${BETA} Rechnung ab dem Abitur ${NEU_AB}</h2><p class=d>Noch ohne Erfahrung aus echten Jahrgängen. Ergebnisse bitte mit der Oberstufenkoordination abgleichen.</p></div>`;
// Zulassungs-Check. Auf dem Handy eingeklappt: Ist alles erfüllt, steht nur die Kopfzeile da; sonst darunter nur das,
// was nicht erfüllt ist. Ein Tipp auf die Kopfzeile zeigt alle Punkte (events.js „ck“, ohne neu zu zeichnen).
// Auf iPad und Mac stehen immer alle Punkte da (style.css). Punkte mit s = '' sind noch Prognose und zählen als erfüllt.
let ckOpen = false;
function ckCard(items) {
  const bad = items.filter((x) => x.s == 'no').length,
    tx = bad ? (bad == 1 ? '1 Punkt nicht erfüllt' : bad + ' Punkte nicht erfüllt') : items.some((x) => !x.s) ? 'bisher alles erfüllt' : 'alles erfüllt';
  return `<div class="g ov-ck${ckOpen ? ' open' : ''}${bad ? ' ck-bad' : ''}"><button type=button class=ck-hd data-a=ck aria-expanded="${ckOpen}"><span class="ck-i ${bad ? 'no' : 'ok'}" aria-hidden=true>${bad ? '✗' : '✓'}</span><span class=ck-t><b>Zulassung</b> <span>${tx}</span></span><i class=ck-ch aria-hidden=true></i></button><ul>${items.map((x) => `<li class="${x.s}">${x.l}</li>`).join('')}</ul></div>`;
}
// Welche Prüfungsordnung gerade gilt (für Übersicht und Rechenweise)
const apoTx = () =>
  isNeu(st)
    ? 'APO-GOSt (2027), gilt ab dem Abitur ' + NEU_AB
    : 'APO-GOSt in der bis zum Abitur ' + (NEU_AB - 1) + ' geltenden Fassung' + (st.y >= NEU_AB ? ' (Q1 vor 2028/29 begonnen)' : '');
// Zuletzt in der Übersicht gezeigte Note und Anteil der Kurse mit Endnote (nur im Speicher): Ändert sich etwas, rollt
// die Note bzw. wächst der Balken (ov, motion-zahl.js)
let shownG = null,
  shownP = null;
// Wunschnote (st.ziel) als kleine Box, antippbar zum Ändern (data-a=ziel, dialogs.js zedit): links „Wunschnote 1,5“,
// rechts knapp, was nötig ist. Übersicht (unter dem Verlauf): nötiger Schnitt für alles ohne Endnote; Abitur-Tab (ex):
// nur für die offenen Prüfungen, Kurse wie in der Hochrechnung (calculation.js need). Grün = sicher/erreicht, rot =
// nicht (mehr) erreichbar. Angezeigt wird das Nötige als Note, nicht in Punkten (Wunsch Maximilian: das Punktesystem
// kennt kaum jemand): ein Schnitt als Dezimalnote, auf Zehntel abgerundet, damit diese Note sicher reicht (11,5 P → 1,8);
// ist nur eines offen, die Note mit Tendenz für die ganze Punktzahl, die reicht (12 P → 2+). Über 14 Punkte: 1+.
const zielV = (q) => (q.n == 1 ? Math.ceil(q.v) : q.v),
  zielN = (q) => {
    const v = zielV(q);
    return q.n == 1 || v > 14 ? NT[Math.ceil(v)] : f1(Math.floor(((17 - v) / 3) * 10 + 1e-9) / 10);
  };
// Übersicht: Die Box klappt auf (data-a=zb, events.js, ohne neu zu zeichnen; zbOpen merkt es sich bis zum Neuladen).
// Darin: Wunschnote ändern und ein fertiger Text für eine persönliche Analyse mit der eigenen KI (prompt.js) zum
// Ansehen, Kopieren oder Teilen. Abitur-Tab (ex): nur die Zeile, ein Tipp öffnet die Wunschnote.
let zbOpen = false;
function zielBox(ex) {
  const z = st.ziel;
  let tx = 'festlegen',
    c = 'lk';
  if (z) {
    const q = need(z, ex);
    c = '';
    if (!q.n) {
      if (ex) return '';
      [tx, c] = q.ok ? ['✓ erreicht', 'zok'] : ['nicht erreicht', 'zno'];
    } else if (!q.ok) [tx, c] = [ex ? 'Prüfungen reichen nicht' : 'nicht erreichbar', 'zno'];
    else if (!q.v) [tx, c] = ['✓ sicher', 'zok'];
    else tx = `${ex ? 'Prüfungen ' : ''}${q.n == 1 || q.v > 14 ? '' : 'Ø '}${zielN(q)} nötig`;
  } else if (ex) return '';
  const head = `<span>Wunschnote${z ? ` <b>${f1(z)}</b>` : ''}</span><span class="zr${c ? ' ' + c : ''}">${tx}</span>`;
  if (ex) return `<button type=button class="g zb" data-a=ziel>${head}</button>`;
  return `<div class="g zb${zbOpen ? ' open' : ''}"><button type=button class=zb-hd data-a=zb aria-expanded="${zbOpen}">${head}<i class=ck-ch aria-hidden=true></i></button><div class=zb-x>${zbOpen ? zbBody() : ''}</div></div>`;
}
// Inhalt der aufgeklappten Box: erst beim Aufklappen gebaut (der Text rechnet einige Was-wäre-wenn-Fälle durch)
function zbBody() {
  return (
    `<button type=button class=lk data-a=ziel>${st.ziel ? 'Wunschnote ändern' : 'Wunschnote festlegen'}</button>` +
    `<h4>Analyse mit deiner KI</h4><p class=d>Kopier den Text in deine KI und du bekommst Tipps, die genau zu deinen Noten passen.</p>` +
    `<textarea class=zp readonly rows=7 aria-label="Text für deine KI">${esc(KiText.build())}</textarea>` +
    `<div class=bar>${navigator.share ? '<button type=button class=bt data-a=zshare>Teilen</button>' : ''}<button type=button class="bt pr" data-a=zcopy>Text kopieren</button></div>`
  );
}
// Übersicht: Hochrechnung mit Verlauf, Wunschnote, Hinweise, Zulassungs-Check, Schnitte, Rechenweise
function ov() {
  const r = solve();
  if (!r)
    return (
      yrCard() +
      '<div class=g><h2>Noch keine Noten</h2><p class=d>Unter „Halbjahre“ tippst du auf einen Kurs, um Noten einzutragen.</p></div>'
    );
  const T = tot(r),
    cs = courses(),
    nf = cs.filter((c) => pts(c).fin).length,
    C = r.C,
    ck = (l, s) => ({ l, s }), // Punkt des Zulassungs-Checks: s = 'ok' | 'no' | '' (noch Prognose), siehe ckCard()
    pf = T.done ? '' : ' (Prognose)';
  if (record(T.G)) save();
  // Pflicht, frei wählbar, gewählt
  const free = r.items.filter((c) => c.p > 0 && c.t != 'B' && !r.must.has(c.k)),
    chosen = free.filter((c) => r.keys.has(c.k)).length,
    out = r.items.filter((c) => c.p > 0 && !r.keys.has(c.k)),
    zero = r.items.filter((c) => c.p <= 0),
    a = r.asg,
    asg = [
      ['Fremdsprache', a.fs],
      ['Naturwissenschaft', a.nw],
      ['Gesellschaftswissenschaft', a.gw],
      ['Schwerpunktfach', a.sf],
    ]
      .filter(([, id]) => id)
      .map(([l, id]) => l + ' ' + NM[id]),
    nmEst = (c) => esc(cname(c)) + (c.est ? ' (Prognose)' : ''),
    nu = r.nu,
    cntTx = nu ? 'genau ' + RULE27.n : RULE.min + ' bis ' + RULE.max,
    tail = `${out.length ? '<br>Nicht eingebracht: ' + out.map(nmEst).join(', ') + '.' : ''}${zero.length ? '<br>Mit 0 Punkten (gilt als nicht belegt, nicht anrechenbar): ' + zero.map((c) => esc(cname(c))).join(', ') + '.' : ''}`,
    asgTx = asg.length ? '<br>Zugeordnet: ' + asg.map(esc).join(', ') + '. Das lässt sich im Menü unter „Fächer und Abiturfächer ändern“ festlegen.' : '',
    // Rechenweise: bis Abitur 2029 unverändert, ab 2030 nach APO-GOSt (2027)
    how = nu
      ? `Grundlage: ${apoTx()}.<br>Block I = Punkte ÷ 44 × 40 (8 Leistungskurse doppelt, 28 weitere Kurse einfach): ${r.P} ÷ ${r.N} × 40 = ${r.b1} (${r.cnt} eingebrachte Kurse).<br>Pflicht sind ${r.must.size} Kurse (fünf Abiturfächer, ${FN('pk')}, Deutsch, Mathematik, Fremdsprache, Naturwissenschaft, Gesellschaftswissenschaft samt Zusatzkursen, Religion, Kunst/Musik, Schwerpunktfach). Dazu kommen ${free.length} frei wählbare Kurse; es zählen genau ${RULE27.n}. Von den wählbaren zählen genau die, mit denen der Schnitt am besten wird (${chosen} Stück).${asgTx}${r.ref5 ? '<br>Dein 5. Abiturfach ist das Referenzfach deines Projektkurses: Davon zählen die beiden Q1-Kurse, dazu die zwei Halbjahre des Projektkurses.' : ''}${st.bll && r.a5 ? '<br>Mit Besonderer Lernleistung muss dein 5. Abiturfach nicht mit vier Kursen eingebracht werden.' : ''}<br>Belegt sein müssen genau ${RULE27.belegt} Kurse; Vertiefungskurse und Halbjahre einer Advanced Class zählen mit (ohne Note, nicht in Block I), Kurse mit 0 Punkten nicht.<br>Block II = Summe der fünf Prüfungsergebnisse × 4 = ${T.b2}${T.done ? '' : '; fehlende Prüfungen sind mit deinem Schnitt im jeweiligen Prüfungsfach angesetzt'}. Mit mündlicher Zusatzprüfung im 1. bis 3. Fach zählt schriftlich doppelt: (2 × schriftlich + mündlich) ÷ 3 × 4, erst dann gerundet.<br>Abinote = max(1,0 ; (1020 − ${T.G}) ÷ 18 abgerundet, in Zehnteln).${tail}`
      : `Block I = Punkte ÷ Kurse × 40, Leistungskurse doppelt: ${r.P} ÷ ${r.N} × 40 = ${r.b1} (${r.cnt} eingebrachte Kurse).<br>Pflicht sind ${r.must.size} Kurse (Abiturfächer, Deutsch, Mathematik, Fremdsprache, Naturwissenschaft, Gesellschaftswissenschaft samt Zusatzkursen, Religion, Kunst/Musik, Schwerpunktfach). Dazu kommen ${free.length} frei wählbare Kurse; es müssen insgesamt ${RULE.min} bis ${RULE.max} zählen. Von den wählbaren zählen genau die, mit denen der Schnitt am besten wird (${chosen} Stück).${asgTx}${Object.keys(st.sp).length ? '<br>Projektkurs bzw. Advanced Class ist freiwillig und zählt nur, wenn er den Schnitt verbessert (dann als zwei Kurse).' : ''}<br>Block II = Summe der vier Prüfungsergebnisse × 5 = ${T.b2}${T.done ? '' : '; fehlende Prüfungen sind mit deinem Schnitt im jeweiligen Prüfungsfach angesetzt'}. Mit mündlicher Zusatzprüfung zählt schriftlich doppelt: (2 × schriftlich + mündlich) ÷ 3 × 5, erst dann gerundet.<br>Abinote = max(1,0 ; (1020 − ${T.G}) ÷ 18 abgerundet, in Zehnteln).${tail}${st.y ? '<br>Grundlage: ' + apoTx() + '.' : ''}`,
    // Belegung: bis 2029 mindestens 38 anrechenbare Kurse, ab 2030 genau 40 belegte (mit Vertiefungskursen und
    // Halbjahren der Advanced Class)
    ohne = [st.vk && st.vk + ' Vertiefungskurse', st.ac && ACHJ + ' Halbjahre Advanced Class'].filter(Boolean),
    bel = nu
      ? ck(
          `Belegte Kurse: ${r.nbel} (genau ${RULE27.belegt}${ohne.length ? ', davon ' + ohne.join(' und ') : ''})${r.nbel > RULE27.belegt ? '<br><small>Mehr als vorgesehen: Prüfe die Tabelle unter „Fächer und Abiturfächer ändern“.</small>' : ''}`,
          r.nbel == RULE27.belegt ? 'ok' : r.belegtOk ? '' : 'no',
        )
      : ck(`Anrechenbare Kurse belegt: ${r.ntot} (mindestens ${RULE.belegt})`, r.belegtOk ? 'ok' : 'no'),
    exTx = nu
      ? `Drei Prüfungsfächer mit mind. 5 Punkten (je ${RULE27.min} in Block II), darunter ein Leistungskurs`
      : 'Zwei Prüfungsfächer mit mind. 5 Punkten, davon ein Leistungskurs';
  // Weicher Wechsel der Note (motion-zahl.js): data-was = zuletzt gezeigte Note, data-dir = besser (up) oder
  // schlechter (dn), daneben kurz ▲ bzw. ▼; Balken mit data-was = voriger Anteil in %
  const gt = grade(T.G),
    was = shownG,
    nb = (t) => parseFloat(String(t).replace(',', '.')),
    dd = was && was != gt ? Math.round((nb(was) - nb(gt)) * 10) / 10 : 0,
    pc = Math.round((nf / cs.length) * 100),
    wp = shownP;
  shownG = gt;
  shownP = pc;
  return `${yrCard()}<div class="g hero"><div class=d>${T.fin ? 'Endergebnis' : 'Hochrechnung'}</div><div class="big mono"><span class=roll><span${was && was != gt ? ` data-was="${was}" data-dir="${dd < 0 ? 'dn' : 'up'}"` : ''}>${gt}</span>${dd ? `<span class="dl ${dd > 0 ? 'up' : 'dn'}">${dd > 0 ? '▲' : '▼'} ${f1(Math.abs(dd))}</span>` : ''}</span></div>${trend()}<div class=d>${T.G} von 900 Punkten · Block I ${r.b1} · Block II ${T.b2}${pf}</div>
 <div class=prog><i${wp != null && wp != pc ? ` data-was="${wp}"` : ''} style="width:${pc}%"></i></div><small>${nf} von ${cs.length} Kursen mit Endnote</small></div>${zielBox()}${nu ? betaCard() : ''}
 ${ckCard([
   ck(r.viol.length ? `Pflichtbelegung nicht erfüllt:<br><small>${r.viol.map(esc).join('<br>')}</small>` : 'Pflichtbelegung erfüllt', r.viol.length ? 'no' : 'ok'),
   bel,
   ck(`Eingebrachte Kurse: ${r.cnt} (${cntTx})`, r.cntOk ? 'ok' : 'no'),
   ck(`Defizite: ${r.d} (max. ${r.defMax}), davon Leistungskurs ${r.ld} (max. ${nu ? RULE27.defLK : RULE.defLK})`, r.defOk ? 'ok' : 'no'),
   ck(`Block I mindestens 200: ${r.b1}`, r.b1 >= 200 ? 'ok' : 'no'),
   ck(`Block II mindestens 100: ${T.b2}${pf}`, !T.done ? '' : T.b2 >= 100 ? 'ok' : 'no'),
   ck(`${exTx}${pf}`, !T.done ? '' : T.nx ? 'ok' : 'no'),
   ck(`Gesamt mindestens 300: ${T.G}${pf}`, !T.fin ? '' : T.pass ? 'ok' : 'no'),
 ])}
 ${snCard(C)}
 <div class=g><details><summary>Rechenweise</summary><p class=d style="margin-top:8px">${how}</p></details></div>
 <small class=d>Alle Angaben ohne Gewähr.</small>`;
}
// Schnitte als kleine Farbtabelle: eine Zeile je Fach, Spalten Q1.1 bis Q2.2, rechts der Fachschnitt, unten der
// Halbjahresschnitt (Leistungskurse doppelt, Projektkurs bzw. Advanced Class bis 2029 in beiden Q1-Halbjahren).
// Zellen in der Farbe der Notenskala (dialogs.js col); ein Tipp öffnet den Noten-Dialog. Belegt, aber noch ohne Note:
// „–“; nicht belegt: leer. Lange Fachnamen gekürzt, damit die Tabelle auf 375 px ohne seitliches Scrollen passt.
const SNN = { sw: 'SoWi', re: 'Religion', es: 'Spanisch', e9: 'Spanisch' };
function snCard(C) {
  const P = new Map(C.map((c) => [c.k, c.p])),
    rows = new Map(), // Fach (bis 2029 auch Projektkurs/Advanced Class in der Q1) → seine Kurse
    mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null),
    cell = (c, span) => {
      if (!c) return '<td></td>';
      const p = P.get(c.k),
        h = p != null;
      return `<td${span ? ' colspan=' + span : ''}><button type=button class="snc${h ? '' : ' e'}" data-e="${c.k}"${h ? ` style="--c:${col(p)}"` : ''} aria-label="${esc(cname(c))}: ${h ? p + ' Punkte' : 'noch ohne Note'}">${h ? p : '–'}</button></td>`;
    },
    avg = (v) => `<td class=sx>${v == null ? '' : `<b class=mono style="--c:${col(v)}">${f1(v)}</b>`}</td>`;
  courses().forEach((c) => {
    const id = c.t == 'B' ? c.k : c.id;
    rows.set(id, [...(rows.get(id) || []), c]);
  });
  const body = [...rows.values()]
    .map((cs) => {
      const c0 = cs[0],
        b = c0.t == 'B',
        l = b ? SP[c0.sp] : SNN[c0.id] || FN(c0.id),
        at = (i) => cs.find((c) => c.i == i);
      return `<tr style="--h:${chue(c0)}"><th scope=row title="${esc(b ? nm(c0) : FN(c0.id))}"><span class=dot></span>${esc(l)}</th>${b ? cell(c0, 2) + '<td></td><td></td>' : [0, 1, 2, 3].map((i) => cell(at(i))).join('')}${avg(mean(cs.map((c) => P.get(c.k)).filter((p) => p != null)))}</tr>`;
    })
    .join('');
  return `<div class="g ov-sn"><h2>Schnitte</h2><table class=snt><thead><tr><th></th>${SEM.map((s) => `<th>${s}</th>`).join('')}<th>Ø</th></tr></thead><tbody>${body}</tbody><tfoot><tr><th scope=row>Ø</th>${[0, 1, 2, 3].map((i) => avg(wm(C.filter((c) => c.i == i || (c.t == 'B' && i < 2))))).join('')}<td></td></tr></tfoot></table></div>`;
}
// Halbjahr i (0–3): Umschalter Q1.1–Q2.2, Halbjahresschnitt, Kurse als Liste mit Status (tag)
function qtab(i) {
  const r = solve(),
    cs = courses().filter((c) => c.i == i || (c.t == 'B' && i < 2)),
    a = wm(cs.map((c) => ({ ...c, ...pts(c) })).filter((c) => c.p != null));
  const tag = (c, p) => {
    if (!r) return ['', ''];
    if (p.p === 0) return ['gestrichen', '0 Punkte: nicht anrechenbar'];
    if (c.t == 'B')
      return r.keys.has(c.k)
        ? ['zählt', 'freiwillig: zählt']
        : p.p != null
          ? ['gestrichen', 'freiwillig: nicht eingebracht']
          : ['wählbar', 'freiwillig'];
    if (r.must.has(c.k)) return ['Pflicht', 'Pflicht'];
    if (p.p == null)
      return r.keys.has(c.k)
        ? ['wählbar', 'wählbar: zählt voraussichtlich']
        : ['wählbar', 'wählbar: voraussichtlich gestrichen'];
    return r.keys.has(c.k) ? ['zählt', 'zählt'] : ['gestrichen', 'gestrichen'];
  };
  // Unter dem Halbjahresschnitt nur die Punkte. Was für die Wunschnote nötig ist, steht in der Box der Übersicht
  // und im KI-Text, bewusst nicht je Halbjahr (Wunsch Maximilian, 2026-12-16).
  // Umschalter Q1.1 bis Q2.2 (data-t wie früher die Tabs; Umrandung aus motion.js, .hjs zoomt nicht mit)
  const sw = `<div class=hjs role=group aria-label=Halbjahr>${SEM.map((s, k) => `<button type=button data-t=${k} aria-pressed="${k == i}" class="${k == i ? 'on' : ''}">${s}</button>`).join('')}</div>`;
  return (
    sw +
    `<div class=g><small>Halbjahresschnitt ${SEM[i]}</small><div class="big mono" style="font-size:34px">${gn(a)}</div><small>${a == null ? '' : f1(a) + ' Punkte'}</small></div>` +
    // Kurse als schlanke Liste in einem Kasten, links die Fachfarbe (wie im Untis-Teil)
    (cs.length
      ? `<div class="g ql">${cs
          .map((c) => {
            const p = pts(c),
              [cl, tx] = tag(c, p);
            return `<button type=button class=qr data-e="${c.k}" style="--h:${chue(c)}"><span class=qn><b>${esc(nm(c))}</b><span class="tg d">${c.t == 'B' ? 'Q1' : c.t}</span></span><small class="${cl}">${tx}</small><span class="pt ${p.fin ? 'f' : 'v'}">${p.p == null ? '–' : p.p}<small>${p.p == null ? '' : NT[p.p]}</small></span></button>`;
          })
          .join('')}</div>`
      : '<div class=g>Keine Kurse in diesem Halbjahr.</div>') +
    `<small class=d>Grau = vorläufig berechnet, blau = Endnote.</small>`
  );
}
// Abitur-Tab: Wunschnote (nötige Prüfungsnote), je Prüfungsfach ein Kasten mit Feldern und Ergebnis
function ab() {
  const ex = exams(),
    r = solve(),
    nu = isNeu(st),
    pn = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(2).replace('.', ','));
  // Wunschnote: nötige Prüfungspunkte als eine Zeile über den Prüfungen (nur mit Noten und offenen Prüfungen)
  return (
    (r ? zielBox(true) : '') +
    ex
      .map((e) => {
        const x = st.x[e.n] || {},
          res =
            e.e != null
              ? pn(e.e) + ' Punkte, in Block II ' + e.eb
              : r
                ? '– (Prognose aus deinem Fachschnitt: ' + guess(r, e.id, e.n) + ' Punkte)'
                : '–',
          // 5. Fach (ab 2030): Präsentationsprüfung (§ 35) oder Besondere Lernleistung mit Kolloquium (§ 36)
          art5 = st.bll ? 'Besondere Lernleistung' : 'Präsentationsprüfung';
        return (
          `<div class=g>${xhead('h2', e)}: ${e.id ? esc(NM[e.id]) : 'nicht gewählt'}${e.n == 5 ? ' (' + art5 + ')' : ''}</h2>` +
          // Punkte über die Farbskala: ein Tipp aufs Feld öffnet sie (dialogs.js xedit), wie im Noten-Dialog
          `<h4>${xlab(e.n, 's')}</h4><div class=ir>${xsc(e.n, 's', x.s)}</div>` +
          (e.n < 4 ? `<h4>${xlab(e.n, 'm')}</h4><div class=ir>${xsc(e.n, 'm', x.m)}</div>` : '') +
          `<small>Ergebnis: ${res}</small></div>`
        );
      })
      .join('') +
    (nu
      ? `<small class=d>${BETA} Ab dem Abitur ${NEU_AB} zählt jede der fünf Prüfungen vierfach (höchstens 300 Punkte). Bestanden ist Block II mit mindestens 100 Punkten und mindestens 20 Punkten in drei Prüfungsfächern, darunter einem Leistungskurs.</small>`
      : '')
  );
}

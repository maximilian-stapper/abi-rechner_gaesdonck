/* =============================================================================
 * prompt.js – Text für eine persönliche Analyse mit der eigenen KI (Übersicht, Box „Wunschnote“ aufgeklappt)
 *
 * Der Abi-Rechner schickt nichts an eine KI und braucht keinen Schlüssel. Er baut nur einen Text, den man kopiert oder
 * teilt und in eine KI seiner Wahl einfügt (bewusst ohne Anbieter zu nennen: keine Empfehlung). Darin steht alles, was eine KI für eine gute, nachgerechnete
 * Analyse braucht: die Regeln der eigenen Prüfungsordnung, alle Kurse mit Punkten, Einzelnoten und Status (Pflicht,
 * zählt, gestrichen), die Prüfungen, der Stand der Hochrechnung samt Zulassung, Abstände zu den Notenstufen,
 * Was-wäre-wenn-Rechnungen und Hebel (vom Rechner selbst gerechnet, calculation.js whatIf), die Wunschnote und die
 * anstehenden Klausuren. Dazu eine klare Aufgabe: ehrliche Einschätzung, größte Hebel, Plan, nachrechnen statt raten.
 *
 * Bewusst nicht enthalten: Name, Schule, der frei eingegebene Name des Projektkurses und aus Untis nur die
 * Klausurtermine des Klausurplans. Datenschutzhinweis: dialogs.js privacy() „Analyse mit deiner KI“.
 * ========================================================================== */
const KiText = (() => {
  'use strict';
  const P = (p) => (Number.isInteger(p) ? String(p) : f1(p)), // Punkte mit Komma (P = Punkte im Text)
    GT = (G) => (G < 300 ? 'nicht bestanden' : grade(G)), // Abinote zu Gesamtpunkten
    ART = { S: 'schriftlich', M: 'mündlich', LK: 'Leistungskurs', ZK: 'Zusatzkurs', PK: 'Projektkurs' },
    WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'],
    day = (s) => {
      const [y, m, d] = s.split('-').map(Number),
        t = new Date(y, m - 1, d);
      return WD[t.getDay()] + ' ' + d + '.' + m + '.';
    };

  // Regeln der Prüfungsordnung, so wie der Rechner sie anwendet (für beide Ordnungen getrennt, kurz und genau)
  function rules(nu) {
    const common = [
      'Punkte und Noten: 15 = 1+, 14 = 1, 13 = 1−, 12 = 2+, 11 = 2, 10 = 2−, 9 = 3+, 8 = 3, 7 = 3−, 6 = 4+, 5 = 4, 4 = 4−, 3 = 5+, 2 = 5, 1 = 5−, 0 = 6. Unter 5 Punkten ist ein Kurs ein Defizit; ein Kurs mit 0 Punkten gilt als nicht belegt.',
      'Kursnote je Halbjahr (so schätzt der Rechner, bis die Lehrkraft die Endnote festlegt): in schriftlichen Kursen und Leistungskursen zählen Klausuren und sonstige Mitarbeit (mündlich) je zur Hälfte, in mündlichen Kursen nur die mündlichen Noten.',
    ];
    const r = nu
      ? [
          `Es gilt die APO-GOSt (2027) für das Abitur ab ${NEU_AB} (neu, noch ohne Erfahrung aus echten Jahrgängen).`,
          ...common,
          `Belegt werden genau ${RULE27.belegt} Kurse (Vertiefungskurse und Halbjahre einer Advanced Class zählen mit, haben aber keine Note). Eingebracht werden genau ${RULE27.n}: die ${RULE27.lk} Leistungskurse (zählen doppelt) und ${RULE27.n - RULE27.lk} weitere. Block I = Punktsumme ÷ 44 × 40 (gerundet, höchstens 600), mindestens 200.`,
          'Pflicht einzubringen: die Kurse der fünf Abiturfächer (ist das 5. Fach das Referenzfach des Projektkurses, nur dessen zwei Q1-Kurse), beide Halbjahre des Projektkurses, Deutsch und Mathematik je 4, eine Fremdsprache und eine Naturwissenschaft durchgehend, eine Gesellschaftswissenschaft samt Zusatzkursen in Geschichte und Sozialwissenschaften, Religion 2, Kunst oder Musik 2, das Schwerpunktfach. Die übrigen Plätze füllen die besten wählbaren Kurse.',
          `Unter den ${RULE27.n} eingebrachten Kursen höchstens ${RULE27.def} Defizite, davon höchstens ${RULE27.defLK} in Leistungskursen.`,
          `Block II: fünf Abiturprüfungen (1. bis 3. Fach schriftlich, 4. mündlich, 5. Präsentationsprüfung oder Besondere Lernleistung), jedes Ergebnis × ${RULE27.w} (höchstens 300), mindestens 100; in mindestens ${RULE27.need} Prüfungsfächern je mindestens ${RULE27.min} Punkte (also 5 Punkte), darunter ein Leistungskurs. Mit mündlicher Zusatzprüfung im 1. bis 3. Fach: (2 × schriftlich + mündlich) ÷ 3 × ${RULE27.w}.`,
        ]
      : [
          `Es gilt die APO-GOSt NRW in der bis zum Abitur ${NEU_AB - 1} geltenden Fassung.`,
          ...common,
          `Eingebracht werden ${RULE.min} bis ${RULE.max} Halbjahresergebnisse, Leistungskurse zählen doppelt. Block I = Punktsumme ÷ Zahl der eingebrachten Kurse (LK doppelt gezählt) × 40 (gerundet, höchstens 600), mindestens 200. Mindestens ${RULE.belegt} anrechenbare Kurse müssen belegt sein.`,
          'Pflicht einzubringen: alle Kurse der vier Abiturfächer, Deutsch und Mathematik je 4, eine Fremdsprache und eine Naturwissenschaft durchgehend, eine Gesellschaftswissenschaft samt Zusatzkursen in Geschichte und Sozialwissenschaften, Religion 2, Kunst oder Musik 2, das Schwerpunktfach (Q2). Die übrigen Plätze füllen die besten wählbaren Kurse; ein Projektkurs bzw. eine Advanced Class in der Q1 ist freiwillig und zählt als zwei Kurse, wenn er den Schnitt verbessert.',
          `Defizite: bei ${RULE.min} bis ${RULE.split} eingebrachten Kursen höchstens ${RULE.defLo}, bei ${RULE.split + 1} bis ${RULE.max} höchstens ${RULE.defHi}, davon höchstens ${RULE.defLK} in Leistungskursen.`,
          'Block II: vier Abiturprüfungen (1. bis 3. Fach schriftlich, 4. mündlich), jedes Ergebnis × 5 (höchstens 300), mindestens 100; in mindestens 2 Prüfungsfächern je mindestens 25 Punkte (also 5 Punkte), darunter ein Leistungskurs. Mit mündlicher Zusatzprüfung im 1. bis 3. Fach: (2 × schriftlich + mündlich) ÷ 3 × 5.',
        ];
    return [
      ...r,
      'Gesamtpunkte = Block I + Block II, mindestens 300. Abinote = (1020 − Gesamtpunkte) ÷ 18, auf Zehntel abgerundet, beste Note 1,0 (ab 823 Punkten).',
    ];
  }

  // Ein Kurs in einem Halbjahr: Punkte, Endnote oder vorläufig mit Einzelnoten, Status laut Hochrechnung
  // kind: Kursart mit nennen (wenn sie sich im Fach von Halbjahr zu Halbjahr ändert)
  function cell(r, c, kind) {
    const g = st.g[c.k] || {},
      p = pts(c),
      it = r.items.find((x) => x.k == c.k),
      ok = (v) => num(v) != null,
      stt = r.must.has(c.k) ? 'Pflicht' : r.keys.has(c.k) ? 'zählt' : 'gestrichen',
      k = kind ? (ART[c.t] || c.t) + ': ' : '';
    if (p.p == null) return `${k}noch keine Note (Rechner setzt ${it ? P(it.p) : '–'} P an; ${it ? stt : 'zählt nur, wenn er verbessert'})`;
    if (p.p === 0) return `${k}0 P (gilt als nicht belegt)`;
    if (p.fin) return `${k}${p.p} P (Endnote; ${stt})`;
    const m = (g.m || []).filter((x) => ok(x.n)).map((x) => x.n + (x.w !== '' && x.w != null && +x.w != 1 ? ` mit Gewicht ${x.w}` : '')),
      s = (g.s || []).filter(ok),
      det = [m.length && 'mündlich ' + m.join(', '), s.length && (c.t == 'PK' ? 'Produkt ' : 'Klausuren ') + s.join(', ')].filter(Boolean).join('; ');
    return `${k}${p.p} P (vorläufig aus ${det}; ${stt})`;
  }

  // Was alles noch offen ist (wie bei der Wunschnote: Kurse ohne Endnote, Prüfungen ohne Punkte) mit dem Wert, den die
  // Hochrechnung dafür ansetzt
  function open(r) {
    const cs = courses()
        .filter((c) => !pts(c).fin)
        .map((c) => {
          const p = pts(c).p,
            it = r.items.find((x) => x.k == c.k);
          return { k: c.k, c, base: p != null ? p : it ? it.p : null };
        })
        .filter((o) => o.base != null),
      ex = exams()
        .filter((e) => e.e == null)
        .map((e) => ({ n: e.n, e, base: guess(r, e.id, e.n) }));
    return { cs, ex };
  }
  // Gesamtpunkte, wenn jedes Offene f(Grundwert) bekommt (zwischen 0 und 15)
  function scen(o, f) {
    const cut = (v) => Math.min(15, Math.max(0, v)),
      w = whatIf((s) => {
        o.cs.forEach((x) => (s.g[x.k] = { f: cut(f(x.base)) }));
        o.ex.forEach((x) => (s.x[x.n] = { ...s.x[x.n], s: cut(f(x.base)) }));
      });
    return w && w.T.pass ? w.T.G : w ? -w.T.G : null; // negativ = so nicht bestanden
  }
  const gtx = (G) => (G == null ? '–' : G < 0 ? 'nicht bestanden' : `${GT(G)} (${G} Punkte)`);

  function build(d = new Date()) {
    const r = solve();
    if (!r) return '';
    const T = tot(r),
      nu = isNeu(st),
      w = nu ? RULE27.w : 5,
      // Halbjahr heute: Monate seit dem 1. August vor der Q1.1 (wie views.js hjNow, aber ohne Begrenzung)
      mq = st.y ? (d.getFullYear() - (st.y - 2)) * 12 + d.getMonth() - 7 : null,
      hj = mq != null && mq >= 0 && mq < 24 ? Math.floor(mq / 6) : -1,
      wann = mq == null ? '' : mq < 0 ? ', ich bin noch vor der Qualifikationsphase (Q1)' : mq >= 24 ? ', die Oberstufe liegt hinter mir' : `, ich bin im Halbjahr ${SEM[hj]}`,
      gt = GT(T.G),
      L = [];
    const today = `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`;

    // 1. Rolle und Ziel
    L.push(
      `Du bist mein persönlicher Abitur-Coach. Ich gehe in NRW in die gymnasiale Oberstufe${st.y ? ` und mache ${st.y} Abitur` : ''}. Heute ist der ${today}${wann}. Ich möchte eine ehrliche, genau auf mich zugeschnittene Analyse meiner Noten und konkrete Tipps, wie ich meine Abiturnote verbessere.${st.ziel ? ` Meine Wunschnote ist ${f1(st.ziel)}.` : ''}`,
      '',
      'So wird mein Abitur berechnet (bitte genau mit diesen Regeln rechnen):',
      ...rules(nu).map((x) => '- ' + x),
      '',
    );

    // 2. Kurse
    L.push('Meine Kurse (P = Punkte je Halbjahr; „Endnote“ = steht fest, „vorläufig“ = aus meinen Einzelnoten geschätzt; Status laut Hochrechnung: Pflicht, zählt oder gestrichen):');
    for (const [id] of subs()) {
      const cs = courses().filter((c) => c.id == id && c.t != 'B');
      if (!cs.length) continue;
      const one = cs.every((c) => c.t == cs[0].t),
        info = [one && cs[0].t != 'PK' && (ART[cs[0].t] || cs[0].t), st.af[id] && 'Abiturfach ' + st.af[id], nu && id == 'pk' && st.pj && st.pj.ref && 'Referenzfach ' + FN(st.pj.ref)].filter(Boolean);
      L.push(`- ${FN(id)}${info.length ? ' (' + info.join(', ') + ')' : ''}: ` + cs.map((c) => `${SEM[c.i]} ${cell(r, c, !one)}`).join(' | '));
    }
    courses()
      .filter((c) => c.t == 'B')
      .forEach((c) => L.push(`- ${SP[c.sp]} (Q1, eine Note für Q1.1 und Q1.2, freiwillig): ${cell(r, c)}`));
    const asg = [
      ['Fremdsprache', r.asg && r.asg.fs],
      ['Naturwissenschaft', r.asg && r.asg.nw],
      ['Gesellschaftswissenschaft', r.asg && r.asg.gw],
      ['Schwerpunktfach', r.asg && r.asg.sf],
    ].filter(([, id]) => id);
    if (asg.length) L.push(`- Zuordnung der Pflichtfächer im Rechner: ${asg.map(([l, id]) => l + ' ' + NM[id]).join(', ')}.`);
    if (nu && (st.vk || st.ac)) L.push(`- Außerdem belegt (ohne Note, nur für die Zahl der belegten Kurse): ${[st.vk && st.vk + ' Vertiefungskurse', st.ac && 'Advanced Class (EF bis Q2.2)'].filter(Boolean).join(', ')}.`);
    L.push('');

    // 3. Prüfungen
    L.push('Meine Abiturprüfungen:');
    exams().forEach((e) => {
      const x = st.x[e.n] || {},
        art = e.n < 4 ? 'schriftlich' : e.n == 4 ? 'mündlich' : st.bll ? 'Besondere Lernleistung mit Kolloquium' : 'Präsentationsprüfung',
        res =
          e.e != null
            ? `${P(Math.round(e.e * 100) / 100)} Punkte${num(x.m) != null ? ` (schriftlich ${x.s}, mündliche Zusatzprüfung ${x.m})` : ''}, in Block II ${e.eb}`
            : `noch keine Punkte; der Rechner setzt ${guess(r, e.id, e.n)} an (Schnitt im Fach)`;
      L.push(`${e.n}. ${e.id ? NM[e.id] : 'noch nicht gewählt'}${e.lk ? ' (Leistungskurs)' : ''}, ${art}: ${res}`);
    });
    L.push('');

    // 4. Stand
    const ckl = [
      r.viol.length ? 'Pflichtbelegung NICHT erfüllt: ' + r.viol.join('; ') : 'Pflichtbelegung erfüllt',
      nu ? `belegte Kurse ${r.nbel} (genau ${RULE27.belegt} nötig)` : `anrechenbare Kurse belegt ${r.ntot} (mindestens ${RULE.belegt})`,
      `eingebracht ${r.cnt} Kurse (${nu ? 'genau ' + RULE27.n : RULE.min + ' bis ' + RULE.max})${r.cntOk ? '' : ' – NICHT erfüllt'}`,
      `Defizite ${r.d} von höchstens ${r.defMax}, davon Leistungskurse ${r.ld} von höchstens ${nu ? RULE27.defLK : RULE.defLK}${r.defOk ? '' : ' – NICHT erfüllt'}`,
      `Block I ${r.b1} (mindestens 200)`,
      `Block II ${T.b2}${T.done ? '' : ' als Prognose'} (mindestens 100)`,
    ];
    L.push(
      `Mein Stand laut Abi-Rechner: ${T.fin ? 'Endergebnis' : 'Hochrechnung'} ${gt} mit ${T.G} von 900 Gesamtpunkten (Block I ${r.b1} von 600 aus ${r.cnt} eingebrachten Kursen, Block II ${T.b2} von 300${T.done ? '' : ', fehlende Prüfungen mit dem Fachschnitt angesetzt'}). ${courses().filter((c) => pts(c).fin).length} von ${courses().length} Kursen haben schon eine Endnote.`,
      'Zulassung: ' + ckl.join('; ') + '.',
    );
    // Abstände zu den Notenstufen: wie viele Gesamtpunkte bis zur nächsten besseren Note, wie viel Puffer nach unten
    if (T.G >= 300) {
      const g = Math.round(+gt.replace(',', '.') * 10),
        up = [1, 2, 3].map((k) => g - k).filter((t) => t >= 10).map((t) => `${f1(t / 10)} ab ${zielG(t / 10)} (+${zielG(t / 10) - T.G})`),
        down = T.G - zielG(g / 10) + 1;
      L.push(`Notenstufen: ${up.length ? 'bessere Noten ' + up.join(', ') + '; ' : ''}bei ${down} Gesamtpunkten weniger ${g >= 40 ? 'wäre das Abitur nicht bestanden' : 'rutsche ich auf ' + f1((g + 1) / 10)}.`);
    }
    L.push('');

    // 5. Was-wäre-wenn und Hebel (vom Rechner gerechnet)
    const o = open(r);
    if (o.cs.length || o.ex.length) {
      L.push(`Was-wäre-wenn, vom Abi-Rechner gerechnet (für alles noch Offene: ${o.cs.length} Kurse ohne Endnote und ${o.ex.length} Prüfungen ohne Punkte; Ausgangspunkt ist jeweils der Wert der Hochrechnung):`);
      [
        ['alles wie in der Hochrechnung', (v) => v],
        ['überall 1 Punkt besser (z. B. 2 → 2+)', (v) => v + 1],
        ['überall eine ganze Note besser (3 Punkte)', (v) => v + 3],
        ['überall eine ganze Note schlechter', (v) => v - 3],
        ['überall 15 Punkte (Bestfall)', () => 15],
      ].forEach(([l, f]) => L.push(`- ${l}: ${gtx(scen(o, f))}`));
      // Hebel: jedes Offene einzeln eine ganze Note (3 Punkte) besser. Alle anderen Offenen bleiben dabei fest auf dem
      // Wert der Hochrechnung (sonst höbe eine bessere Note über den Fachschnitt auch die angesetzten Werte mit).
      const fix = (s) => {
          o.cs.forEach((x) => (s.g[x.k] = { f: x.base }));
          o.ex.forEach((x) => (s.x[x.n] = { ...s.x[x.n], s: x.base }));
        },
        base = whatIf(fix),
        G0 = base ? base.T.G : T.G,
        one = (x, isEx) =>
          whatIf((s) => {
            fix(s);
            const v = Math.min(15, x.base + 3);
            if (isEx) s.x[x.n] = { ...s.x[x.n], s: v };
            else s.g[x.k] = { f: v };
          }),
        lev = [
          ...o.ex.map((x) => ({ x, l: `Abiturprüfung ${x.n} (${x.e.id ? NM[x.e.id] : '?'})`, w: one(x, true) })),
          ...o.cs.map((x) => ({ x, l: `${x.c.t == 'B' ? SP[x.c.sp] : FN(x.c.id)} ${x.c.t == 'B' ? 'Q1' : SEM[x.c.i]}${x.c.t == 'LK' ? ' (LK)' : ''}`, w: one(x, false) })),
        ]
          .filter((v) => v.w && v.x.base < 15) // schon mit 15 angesetzt: da geht nichts mehr
          .map((v) => ({ ...v, d: v.w.T.G - G0, g: v.w.T.pass ? GT(v.w.T.G) : 'nicht bestanden' }));
      const top = [...lev].sort((a, b) => b.d - a.d).filter((v) => v.d > 0),
        none = lev.filter((v) => v.d <= 0);
      if (top.length)
        L.push(
          `Hebel (je eine ganze Note mehr an genau einer Stelle, alles andere wie in der Hochrechnung mit ${G0} Punkten): ` +
            top
              .slice(0, 10)
              .map((v) => `${v.l} +${v.d} Punkte (dann ${v.g})`)
              .join('; ') +
            (top.length > 10 ? `; ${top.length - 10} weitere Stellen mit weniger Wirkung` : '') +
            '.',
        );
      if (none.length) L.push(`Bringt nach der Hochrechnung derzeit nichts (der Kurs würde auch mit einer Note mehr nicht eingebracht): ${none.map((v) => v.l).join(', ')}.`);
      L.push(`Faustregel: In Block II zählt jeder Prüfungspunkt × ${w}; in Block I bringt ein Punkt in einem eingebrachten Grundkurs rund ${f1(40 / r.N)}, im Leistungskurs rund ${f1(80 / r.N)} Gesamtpunkte.`);
      L.push('');
    }

    // 6. Wunschnote
    if (st.ziel) {
      const z = st.ziel,
        a = need(z, false),
        b = need(z, true),
        tx = (q, wo) =>
          !q.n
            ? q.ok
              ? 'erreicht'
              : 'nicht erreicht'
            : !q.ok
              ? `${wo} nicht mehr erreichbar, selbst mit 15 Punkten überall`
              : !q.v
                ? `${wo} schon sicher, selbst mit 0 Punkten`
                : q.n == 1
                  ? `${wo} ${Math.ceil(q.v)} Punkte (${NT[Math.ceil(q.v)]}) nötig`
                  : `${wo} im Schnitt ${P(q.v)} Punkte (Note ${typeof zielN == 'function' ? zielN(q) : f1((17 - q.v) / 3)} oder besser) nötig`;
      L.push(`Wunschnote ${f1(z)} (ab ${zielG(z)} Gesamtpunkten): ${tx(a, 'in allem noch Offenen')}; ${tx(b, 'allein in den offenen Prüfungen (Kurse wie in der Hochrechnung)')}.`, '');
    }

    // 7. Anstehende Klausuren (aus dem Klausurplan der Schule, nur wenn er zum Halbjahr passt)
    try {
      const k = typeof UntisUI != 'undefined' && UntisUI.upcoming ? UntisUI.upcoming() : null;
      if (k && hj >= 0 && k.idx === hj && k.list.length)
        L.push('Meine nächsten Klausuren laut Klausurplan: ' + k.list.slice(0, 10).map((e) => `${day(e.date)} ${e.name}${e.dur ? ` (${e.dur} Min.)` : ' (mündlich)'}`).join(', ') + '.', '');
    } catch (e) {}

    // 8. Aufgabe
    L.push(
      'Deine Aufgabe:',
      `1. Lagebild in drei bis vier Sätzen: Wo stehe ich, welche Abiturnote ist realistisch, welche ist mit Einsatz noch machbar${st.ziel ? `, und wie wahrscheinlich ist meine Wunschnote ${f1(st.ziel)}` : ''}?`,
      '2. Die drei bis fünf größten Hebel, sortiert nach Wirkung pro Aufwand. Rechne bei jedem vor, wie viele Gesamtpunkte er bringt und welche Abinote dann herauskommt (z. B. „eine Note mehr in Prüfung 1 = +15 Punkte, dann 1,7“). Denk dabei an: Prüfungen zählen stark, Leistungskurse doppelt, gestrichene Kurse bringen nur etwas, wenn sie dadurch eingebracht werden, Kurse knapp über oder unter 5 Punkten (Defizite), knappe Abstände zur nächsten Notenstufe und welche Kurse ich mir zum Streichen „leisten“ kann.',
      '3. Fach für Fach, kurz: wo lohnt sich mehr Einsatz (mündlich oder in Klausuren, je nach meinen Einzelnoten), wo reicht Halten?',
      '4. Risiken für die Zulassung (Defizite, Pflichtkurse, Mindestpunkte in Block II), falls es welche gibt.',
      '5. Ein konkreter Plan bis zum Abitur mit Prioritäten und Zielnoten je Fach und Prüfung, passend zu meinem Halbjahr und den nächsten Klausuren.',
      '',
      'Bitte beachte: Rechne mit den Regeln und Zahlen oben nach, statt zu schätzen, und zeig bei Zahlen kurz den Rechenweg. Nenne Noten als Schulnoten (z. B. „2+“ oder „1,8“) und Punkte höchstens in Klammern. Wenn dir etwas fehlt, zum Beispiel wie viele Klausuren in einem Fach noch kommen oder wie die Lehrkraft gewichtet, frag nach, statt zu raten. Sei ehrlich, auch wenn ein Ziel unrealistisch ist, und trotzdem motivierend. Antworte auf Deutsch, klar gegliedert und ohne lange Einleitung. Danach stelle ich dir vielleicht Rückfragen.',
    );
    return L.join('\n');
  }

  // Kopieren und Teilen (Box „Wunschnote“ in der Übersicht, events.js zcopy/zshare)
  async function copy(btn) {
    const ta = btn.closest('.zb').querySelector('.zp'),
      tx = ta.value;
    let ok = false;
    try {
      await navigator.clipboard.writeText(tx);
      ok = true;
    } catch (e) {
      try {
        ta.focus();
        ta.select();
        ok = document.execCommand('copy');
      } catch (x) {}
    }
    btn.textContent = ok ? 'Kopiert ✓' : 'Bitte von Hand kopieren';
    setTimeout(() => (btn.textContent = 'Text kopieren'), 2000);
  }
  function share(btn) {
    const tx = btn.closest('.zb').querySelector('.zp').value;
    if (navigator.share) navigator.share({ text: tx }).catch(() => {});
  }

  return { build, copy, share, _t: { rules, open, scen } };
})();

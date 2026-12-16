// dialogs.js – Inhalte der Fenster (#dlg, auf und zu über sheet.js): Noteneingabe edit() mit Farbskala und
// Vorschau preview(), Prüfung xedit(), Wunschnote zedit(), Menü menu(), Datenschutz privacy(); Speichern saveEdit/saveX/saveZ.
// Farbskala für die Noteneingabe (Rot → Gelb → Grün, Farben wie --no, --w, --ok in style.css).
// Statt Punkte zu tippen, wählt man die Note an; gespeichert werden weiterhin Punkte (0–15).
const SC = [
    [255, 107, 97],
    [232, 176, 74],
    [76, 210, 122],
  ],
  col = (p) => {
    const t = p / 7.5,
      i = t < 1 ? 0 : 1,
      f = t - i;
    return SC[i].map((x, k) => Math.round(x + (SC[i + 1][k] - x) * f)).join(',');
  },
  scin = (v, ph) =>
    v === '' || v == null ? `<span>${ph}</span>` : `<b>${NT[v]}</b><small>${v} Punkte</small>`,
  sv = (v, ph = 'Note wählen', id = '') => {
    const h = v !== '' && v != null;
    return `<button type=button class="sc${h ? ' has' : ''}" data-a=sc data-ph="${ph}" data-v="${h ? v : ''}"${id ? ' id=' + id : ''}${h ? ` style="--c:${col(v)}"` : ''}>${scin(v, ph)}</button>`;
  },
  scale = () =>
    Array.from({ length: 16 }, (_, i) => 15 - i)
      .map(
        (p) =>
          `<button type=button class=pc data-a=pc data-p=${p} style="--c:${col(p)}" aria-label="${NT[p]}, ${p} Punkte"><b>${NT[p]}</b><small>${p}</small></button>`,
      )
      .join('');
function paint(el, v) {
  const h = v !== '' && v != null;
  el.dataset.v = h ? +v : '';
  el.classList.toggle('has', h);
  if (h) el.style.setProperty('--c', col(+v));
  else el.style.removeProperty('--c');
  el.innerHTML = scin(h ? +v : '', el.dataset.ph);
}
function syncSc() {
  const a = document.querySelector('#dlg .sc.on'),
    v = a ? a.dataset.v : '';
  document
    .querySelectorAll('#dlg .pc')
    .forEach((c) => c.classList.toggle('sel', v !== '' && c.dataset.p === v));
}
function actv(el) {
  document.querySelectorAll('#dlg .sc.on').forEach((x) => x.classList.remove('on'));
  if (el) {
    el.classList.add('on');
    el.scrollIntoView({ block: 'nearest' });
  }
  syncSc();
}
function pick(p) {
  const a = document.querySelector('#dlg .sc.on');
  if (a) {
    const was = a.dataset.v;
    paint(a, p);
    syncSc();
    preview();
    Motion.run('skala', a, was); // Knopf poppt, Wert gleitet herein (motion-skala.js)
  }
}
// Vorschau im Noten- und Prüfungs-Dialog: „Kursnote 10 → 11 · Abi 1,7 → 1,6“ aus der echten Rechnung mit den noch
// nicht gespeicherten Eingaben (calculation.js whatIf). Steht über der Skala (.dh) und wird nach jeder Note und jedem
// Gewicht neu berechnet. pvOf: welcher Dialog offen ist ({ k } Kurs bzw. { n } Prüfung).
let pvOf = null;
function preview() {
  const el = document.querySelector('#dlg .dh span');
  if (!el || !pvOf) return;
  const now = solve(),
    w = whatIf((s) => (pvOf.k ? (s.g[pvOf.k] = readEdit()) : (s.x[pvOf.n] = { ...s.x[pvOf.n], ...readX(pvOf.n) }))),
    ar = (a, b, n) => (a === b ? `<b data-n=${n}>${a}</b>` : `${a} → <b data-n=${n}>${b}</b>`),
    abi = 'Abi ' + ar(now ? grade(tot(now).G) : '–', w ? grade(w.T.G) : '–', 'abi');
  let kn = '';
  if (pvOf.k) {
    const c = courses().find((x) => x.k == pvOf.k),
      f = (p) => (p == null ? '–' : String(p));
    if (c) kn = 'Kursnote ' + ar(f(pts(c).p), f(pts(c, readEdit()).p), 'kn') + ' · ';
  }
  // Geänderte Werte rollen (motion-zahl.js), Richtung nach Bedeutung: Kursnote höher bzw. Abi-Note kleiner = besser
  const old = {};
  el.querySelectorAll('b[data-n]').forEach((b) => (old[b.dataset.n] = b.textContent));
  el.innerHTML = kn + abi;
  const num = (t) => parseFloat(String(t).replace(',', '.'));
  el.querySelectorAll('b[data-n]').forEach((b) => {
    const o = old[b.dataset.n];
    if (o == null || o === b.textContent) return;
    const d = num(b.textContent) - num(o);
    b.dataset.was = o;
    b.dataset.dir = (b.dataset.n == 'abi' ? d < 0 : d > 0) ? 'up' : 'dn';
  });
  Motion.run('zahl', el);
}
// Unterer Teil von Noten- und Prüfungs-Dialog: Farbskala, „Feld leeren“, Abbrechen und der Speichern-Knopf `ok`
const dock = (ok) =>
  `<div class=dock><div class=dh><span>Tippe auf eine Note</span><button type=button class=lk data-a=pc data-p="">Feld leeren</button></div><div class=scale>${scale()}</div><div class=bar><button class=bt data-a=cx>Abbrechen</button>${ok}</div></div>`;
// Kopf mit Fachfarbe (Punkt wie im Untis-Teil, constants.js fhue)
const fhead = (tag, h, tx) => `<${tag} class=fh style="--h:${h}"><span class=dot></span>${tx}</${tag}>`;
const mrow = (r) =>
    `<div class=ir>${sv(r.n)}<input type=number inputmode=decimal step=any min=0 placeholder=Gewicht value="${r.w === '' || r.w == null ? '' : r.w}"></div>`,
  srow = (v) => `<div class=ir>${sv(v)}</div>`;
// f = 's': gleich das Feld „Schriftlich“ wählen, das erste leere oder ein neues (Klausuren-Tab „Note eintragen“)
function edit(k, f) {
  const c = courses().find((x) => x.k == k),
    g = st.g[k] || {},
    b = c.t == 'B',
    pk = c.t == 'PK', // Projektkurs ab 2030: je Halbjahr ein Produkt als schriftliche Arbeit (§ 14 Abs. 3)
    sc = c.t == 'S' || c.t == 'LK' || pk,
    nu = isNeu(st),
    // Hinweis unter „Schriftlich“: bis 2029 ersetzt die Facharbeit eine Klausur in Q1.2; ab 2030 gibt es keine
    // Facharbeit mehr, dafür gleichwertige komplexe Leistungsnachweise (nur Grundkurse, Q1.1 bis Q2.1) und in modernen
    // Fremdsprachen mündliche Kommunikationsprüfungen; beide zählen zum Bereich „Schriftliche Arbeiten“ (§ 14 Abs. 1).
    mfs = ['en', 'fr', 'es', 'e9'].includes(c.id), // moderne Fremdsprache
    alt = [c.t != 'LK' && 'gleichwertiger komplexer Leistungsnachweis', mfs && 'mündliche Kommunikationsprüfung'].filter(Boolean),
    hint = pk
      ? '<small>Pro Halbjahr ein Produkt; es zählt wie eine Klausur und zur Hälfte in die Kursnote.</small>'
      : nu
        ? c.i < 3 && alt.length
          ? `<small>${alt.join(' oder ').replace(/^./, (x) => x.toUpperCase())} in diesem Halbjahr? Das zählt wie eine Klausur: trag die Note hier ein.</small>`
          : ''
        : c.i == 1
          ? '<small>Facharbeit in diesem Fach? Sie ersetzt eine Klausur: trag ihre Note einfach als Klausur ein.</small>'
          : '',
    d = $('#dlg');
  d.className = 'ed';
  d.innerHTML =
    fhead('h3', chue(c), esc(nm(c)) + (pk ? ' ' + SEM[c.i] : '')) + `<div class=dbody>` +
    (b
      ? '<small>Eine Note zählt für Q1.1 und Q1.2 (doppelt). Freiwillig: Sie wird nur eingebracht, wenn sie deinen Schnitt verbessert.</small>'
      : `<h4>Mündlich (Gewicht optional)</h4><div id=mr>${(g.m && g.m.length ? g.m : [{ n: '', w: '' }]).map(mrow).join('')}</div><button class=bt data-a=am>+ Note</button>` +
        (sc
          ? `<h4>${pk ? 'Produkt (schriftliche Arbeit)' : 'Schriftlich'}</h4>${hint}<div id=sr>${(g.s && g.s.length ? g.s : ['']).map(srow).join('')}</div><button class=bt data-a=as>${pk ? '+ Produkt' : '+ Klausur'}</button>`
          : '')) +
    `<h4>Endnote (von der Lehrkraft festgelegt)</h4><div class=ir>${sv(g.f ?? '', 'leer = vorläufig', 'fin')}</div></div>` +
    dock(`<button class="bt pr" data-a=sv data-k="${k}">Speichern</button>`);
  // Geänderte Noten gehen nicht durch Wegwischen, Escape oder Tipp daneben verloren (sheet.js), nur über „Abbrechen“
  const was = snap(readEdit);
  Sheet.open({ keep: () => snap(readEdit) !== was });
  let a = d.querySelector('.sc');
  if (f == 's' && sc) {
    a = [...d.querySelectorAll('#sr .sc')].find((x) => x.dataset.v === '');
    if (!a) {
      $('#sr').insertAdjacentHTML('beforeend', srow(''));
      a = $('#sr').lastElementChild.querySelector('.sc');
    }
  }
  pvOf = { k };
  actv(a);
  preview();
}
const cl = (v) => (v === '' ? '' : Math.min(15, Math.max(0, Math.round(+v))));
// Eingaben im offenen Dialog als Text, zum Vergleich mit dem Stand beim Öffnen (geändert? sheet.js keep)
const snap = (read) => {
  try {
    return JSON.stringify(read());
  } catch (e) {
    return '';
  }
};
// Noten aus dem offenen Noten-Dialog lesen (ohne zu speichern): { m, s, f } wie in st.g
function readEdit() {
  const g = {},
    rows = (s) =>
      [...document.querySelectorAll(s + ' .ir')].map((d) =>
        [...d.querySelectorAll('.sc,input')].map((i) => (i.matches('.sc') ? i.dataset.v : i.value)),
      );
  g.m = rows('#mr')
    .filter((r) => r[0] !== '')
    .map((r) => ({ n: cl(r[0]), w: r[1] ? +r[1] : '' }));
  g.s = rows('#sr')
    .filter((r) => r[0] !== '')
    .map((r) => cl(r[0]));
  g.f = cl($('#fin').dataset.v) === '' ? null : cl($('#fin').dataset.v);
  return g;
}
function saveEdit(k) {
  st.g[k] = readEdit();
  save();
  Sheet.close();
  render();
}
// Abitur-Tab (views.js ab): Prüfungspunkte über dieselbe Farbskala statt Zahlenfeldern. Feld f = 's' (schriftlich,
// im 4. und 5. Fach die eine Prüfung) oder 'm' (mündliche Zusatzprüfung im 1. bis 3. Fach). Ein Tipp aufs Feld im Tab
// (data-a=xe, data-x="n.f") öffnet den Dialog mit diesem Feld; „Feld leeren“ löscht die Punkte (st.x[n][f] = '').
const xlab = (n, f) =>
    f == 'm'
      ? 'Mündliche Zusatzprüfung (optional)'
      : n < 4
        ? 'Schriftlich'
        : n < 5
          ? 'Mündlich'
          : st.bll
            ? 'Besondere Lernleistung: Arbeit und Kolloquium'
            : 'Präsentationsprüfung',
  xph = (f) => (f == 'm' ? 'keine' : 'Note wählen'),
  xsc = (n, f, v) => {
    const h = v !== '' && v != null;
    return `<button type=button class="sc${h ? ' has' : ''}" data-a=xe data-x="${n}.${f}"${h ? ` style="--c:${col(v)}"` : ''}>${scin(h ? v : '', xph(f))}</button>`;
  },
  // „Abiturfach n“ mit Fachfarbe, ohne schließendes Tag (der Aufrufer hängt den Fachnamen an)
  xhead = (tag, e) => `<${tag} class=fh${e.id ? ` style="--h:${fhue(e.id)}"><span class=dot></span>` : '>'}Abiturfach ${e.n}`;
function xedit(n, f) {
  const e = exams().find((x) => x.n == n),
    x = st.x[n] || {},
    d = $('#dlg'),
    fl = (g) => `<h4>${xlab(n, g)}</h4><div class=ir>${sv(x[g] ?? '', xph(g), 'x' + g)}</div>`;
  d.className = 'ed xd';
  d.innerHTML =
    `${xhead('h3', e)}${e.id ? ': ' + esc(NM[e.id]) : ''}</h3><div class=dbody>${fl('s')}${n < 4 ? fl('m') : ''}</div>` +
    dock(`<button class="bt pr" data-a=xsv data-n=${n}>Speichern</button>`);
  const was = snap(() => readX(n)); // geänderte Punkte nicht durch Wegwischen verlieren (wie im Noten-Dialog)
  Sheet.open({ keep: () => snap(() => readX(n)) !== was });
  pvOf = { n };
  actv($('#x' + f) || $('#xs'));
  preview();
}
// Prüfungspunkte aus dem offenen Prüfungs-Dialog lesen: { s } bzw. im 1. bis 3. Fach { s, m }; leer = ''
function readX(n) {
  const v = (id) => {
      const el = $('#' + id);
      return el ? cl(el.dataset.v) : '';
    },
    x = { s: v('xs') };
  if (n < 4) x.m = v('xm');
  return x;
}
function saveX(n) {
  st.x[n] = { ...st.x[n], ...readX(n) };
  save();
  Sheet.close();
  render();
}
// Wunschnote festlegen (Übersicht und Abitur-Tab, data-a=ziel): 1,0 bis 4,0 in Zehnteln, in der Farbe der Notenskala
// (Note z entspricht etwa 17 − 3z Punkten). Ein Tipp speichert (data-a=zs), „Kein Ziel“ löscht.
function zedit() {
  const d = $('#dlg'),
    z = Math.round((st.ziel || 0) * 10);
  d.className = 'ed xd';
  d.innerHTML =
    `<h3>Wunschnote</h3><div class="scale zs">${Array.from({ length: 31 }, (_, i) => 10 + i)
      .map((t) => `<button type=button class="pc${t == z ? ' sel' : ''}" data-a=zs data-z=${t} style="--c:${col(Math.max(0, 17 - (3 * t) / 10))}"><b>${f1(t / 10)}</b></button>`)
      .join('')}</div>` +
    `<div class=bar>${st.ziel ? '<button class=bt data-a=zs data-z="">Kein Ziel</button>' : ''}<button class=bt data-a=cx>Abbrechen</button></div>`;
  Sheet.open();
}
function saveZ(t) {
  if (t) st.ziel = +t / 10;
  else delete st.ziel;
  save();
  Sheet.close();
  render();
}
// Menü: wie alle Fenster mit Kopf, scrollbarem Inhalt (.dbody) und Knopfleiste, damit es sich auf dem Handy wegziehen
// lässt und auf kleinen Schirmen (quer) trotzdem scrollt (sheet.js, style.css „Fenster“)
function menu() {
  $('#dlg').className = 'un mn';
  $('#dlg').innerHTML =
    `<h3>Menü</h3><div class=dbody><button class=bt data-a=wz>Fächer und Abiturfächer ändern</button><button class=bt data-a=ex>Sicherungsdatei speichern</button><button class=bt data-a=im>Sicherungsdatei laden</button>${Cloud.row()}<button class=bt data-a=rs style="color:var(--no)">Alle Daten löschen</button><small>${Cloud.where()} Hilfreich: Seite zum Home-Bildschirm hinzufügen. <button type=button class=lk data-a=dsg>Datenschutz</button></small></div><div class=bar>${Counter.line()}<button class=bt data-a=cx>Schließen</button></div>`;
  Sheet.open();
}
// Datenschutzhinweise (Menü, Untis-Einrichtung, Erinnerungen: data-a=dsg). Bei Änderungen an Workern,
// gespeicherten Daten oder Anbietern hier mitziehen.
function privacy() {
  const d = $('#dlg'),
    h = (t, ...p) => `<h4>${t}</h4>` + p.map((x) => `<p>${x}</p>`).join('');
  d.className = 'un ds';
  d.innerHTML =
    `<h3>Datenschutz</h3><div class=dbody>` +
    `<p><b>Kurz:</b> Deine Noten bleiben auf deinem Gerät, außer du schaltest die automatische Sicherung ein oder kopierst selbst den Text für deine KI. Dann werden sie auf deinem Gerät verschlüsselt, und auf dem Server kann sie niemand lesen, auch ich nicht. Die LuPO-Datei verlässt nie dein Gerät. Für Untis, Erinnerungen und automatische Sicherung laufen Daten über kleine Server dieser App (Cloudflare Worker), und das nur, wenn du sie benutzt. Außerdem zählt ein weiterer Worker anonym, wie oft die Seite geöffnet wird.</p>` +
    h('Wer steckt dahinter?', 'Ein privates, nicht kommerzielles Schülerprojekt, kein Angebot der Schule und nicht von Untis. Ansprechpartner: <a href="https://github.com/maximilian-stapper/abi-rechner_gaesdonck" target=_blank rel=noopener>maximilian-stapper auf GitHub</a>.') +
    h(
      'Auf deinem Gerät',
      'Fächer, Noten, Stundenplan, Hausaufgaben und Einstellungen liegen im Speicher dieses Browsers. Die LuPO-Datei wird nur hier gelesen, nicht hochgeladen. Untis-Mobile-Schlüssel und Kalender-Link bleiben auf diesem Gerät und stehen nie in der Sicherungsdatei oder der automatischen Sicherung.',
      'Der Schlüssel liegt unverschlüsselt im Browserspeicher. Auf geteilten Geräten unter <i>Untis → Einrichten</i> abmelden; in Untis kannst du jederzeit einen neuen Schlüssel erzeugen, dann gilt der alte nicht mehr.',
    ) +
    h(
      'Untis-Anmeldung',
      'Du scannst einmal den QR-Code aus Untis (Untis Mobile). Er wird nur auf deinem Gerät gelesen, ohne Server und ohne KI. Darin stehen dein Untis-Benutzer und ein Schlüssel. Der Schlüssel verlässt das Gerät nie: Für jede Anfrage bildet die App daraus einen Einmalcode, der nach 30 Sekunden verfällt. Stundenplan und Hausaufgaben kommen über den Untis-Worker von gaesdonck.webuntis.com; der Worker reicht nur weiter und speichert nichts. Ein Passwort braucht die App nicht.',
      'Ersatzweise gehen der Kalender-Link (nur Stundenplan) oder eine ICS-Datei (ganz ohne Server), unter <i>Untis → Einrichten → Andere Wege</i>.',
      'Die App nutzt Untis-Schnittstellen, die Untis nicht offiziell anbietet.',
    ) +
    h(
      'Erinnerungen (nur wenn eingeschaltet)',
      'Beim Erinnerungs-Worker liegen nur die Push-Adresse deines Geräts, deine Einstellungen und, in welchem Fach wann offene Hausaufgaben fällig sind. Die Aufgaben selbst, Namen und Zugangsdaten bekommt er nicht. Die Mitteilung läuft über den Push-Dienst deines Geräts (Apple, Google oder Mozilla).',
      'Grundlage ist deine Einwilligung durch das Einschalten. <i>Ausschalten</i> widerruft sie und löscht alles sofort, sonst verfällt der Eintrag nach 60 Tagen ohne Kontakt. Wenn du unter 16 bist, frag vorher deine Eltern.',
    ) +
    h(
      'Automatische Sicherung (nur wenn eingeschaltet)',
      '<b>Niemand kann deine Noten auf dem Server lesen, auch ich nicht.</b> Die App verschlüsselt alles auf deinem Gerät (AES-256), bevor es hochgeladen wird. Der Schlüssel entsteht aus deinem Wiederherstellungscode. Beide werden nie verschickt; der Code liegt wie deine Noten im Speicher dieses Browsers. Wer den Code hat, kann die Sicherung öffnen, also behalte ihn für dich. Geht er verloren, lässt sie sich nicht wiederherstellen.',
      'Gesichert werden Fächer, Noten, Prüfungen und Verlauf, dazu selbst eingetragene Hausaufgaben, Häkchen und deine Fachzuordnung. Stundenplan, Hausaufgaben aus Untis und Zugangsdaten gehören nicht dazu.',
      'In der Datenbank (Cloudflare, Gerichtsstand EU) stehen nur die verschlüsselten Stände, der Prüfwert einer aus dem Code abgeleiteten Kennung, die zufällige Kennung des Geräts, das zuletzt gesichert hat, Zähler und die Kalendertage, an denen angelegt, gesichert und zuletzt zugegriffen wurde. Keine Namen, keine IP-Adressen, keine Uhrzeiten.',
      'Nur beim Einschalten zählt der Server gegen Spam mit, wie viele Sicherungen aus deinem Netz heute angelegt wurden. Dafür speichert er höchstens einen Tag lang einen Prüfwert deiner Internet-Adresse mit einem täglich neuen Zufallswert, nicht die Adresse selbst und ohne Verbindung zu deiner Sicherung (berechtigtes Interesse an der Sicherheit, Art. 6 Abs. 1 lit. f DSGVO).',
      'Benutzt du denselben Code auf mehreren Geräten, fragt die App beim Öffnen den Server nach dem neuesten Stand und holt ihn.',
      'Es bleiben die letzten fünf Stände, normalerweise einer pro Tag. Nach 180 Tagen ohne Kontakt wird alles gelöscht; wird die Sicherung nur am Tag des Einschaltens benutzt, schon nach 30 Tagen. Gelöschtes kann Cloudflare technisch noch höchstens 30 Tage zurückholen, auch das bleibt verschlüsselt.',
      'Grundlage ist deine Einwilligung durch das Einschalten (Art. 6 Abs. 1 lit. a DSGVO), möglich ab 16 Jahren. <i>Menü → Automatisch sichern → Überall ausschalten und löschen</i> widerruft sie und löscht alles auf dem Server. Dort kannst du auch jeden gesicherten Stand ansehen und laden. Wer jünger ist, nutzt bitte die Sicherungsdatei.',
    ) +
    h(
      'Aufrufzähler',
      'Beim Öffnen der Seite und wenn du nach mindestens fünf Minuten zu ihr zurückkehrst, meldet die App einem eigenen Worker <i>einen Aufruf</i>. Er zählt nur, wie oft die Seite insgesamt geöffnet wurde, und zeigt die Zahl klein im Menü. Gespeichert wird allein diese eine Zahl: keine IP-Adresse, kein Gerät, kein Datum, kein Cookie und keine Kennung in deinem Browser. Neu laden zählt mit. Wer die Seite öffnet, lässt sich daraus nicht ablesen.',
      'Grundlage ist das berechtigte Interesse, die Reichweite dieses Schülerprojekts einschätzen zu können (Art. 6 Abs. 1 lit. f DSGVO). Weil nichts über dich gespeichert wird, gibt es auch nichts zu löschen.',
    ) +
    h(
      'Analyse mit deiner KI (nur wenn du den Text kopierst)',
      'Der Abi-Rechner nutzt keine KI und schickt deine Noten an keine. In der Übersicht kannst du unter <i>Wunschnote</i> einen fertigen Text kopieren oder teilen, um ihn selbst in eine KI deiner Wahl einzufügen. Er enthält deine Fächer, Noten und Einzelnoten, Prüfungen, Abiturjahr und Wunschnote sowie deine nächsten Klausurtermine, aber keinen Namen, keine Schule und nicht den Namen deines Projektkurses.',
      'Wohin du ihn gibst, entscheidest du. Dann gelten die Regeln dieses Anbieters, zum Beispiel ob er Eingaben speichert oder zum Training nutzt; das lässt sich dort meist abschalten.',
    ) +
    h('Anbieter', 'Die Seite liegt bei GitHub (GitHub Pages), die Worker bei Cloudflare. Beide sind US-Unternehmen und nach dem EU-US Data Privacy Framework zertifiziert. Sie sehen bei jedem Aufruf technisch deine IP-Adresse und können Zugriffe kurz protokollieren (Zeit, Adresse, keine Inhalte). Gegen Missbrauch bremst Cloudflare zu viele Anfragen aus einem Netz oder zu viele Anmeldeversuche mit einer E-Mail-Adresse; dafür wird nichts dauerhaft gespeichert.') +
    h('Deine Rechte', 'Du kannst Auskunft, Berichtigung und Löschung verlangen und Einwilligungen widerrufen. Fast alles geht direkt in der App: <i>Menü → Alle Daten löschen</i>, <i>Menü → Automatisch sichern → Überall ausschalten und löschen</i> und <i>Erinnerungen → Ausschalten</i>. Beschweren kannst du dich bei der Landesbeauftragten für Datenschutz NRW.') +
    `</div><div class=bar><span></span><button type=button class="bt pr" data-a=cx>Schließen</button></div>`;
  Sheet.open();
  d.querySelector('.dbody').scrollTop = 0;
}

/* =============================================================================
 * untis-ui.js – Oberfläche für den Untis-Planer (Stundenplan + Hausaufgaben): Kern mit Einstellungen und Zustand
 *
 * Nutzt untis.js (Untis), untis-subjects.js (Fach-Erkennung), untis-mobile.js (Anmeldung ohne Passwort)
 * sowie $, esc, K, st, tab aus den anderen Dateien. views.js ruft head() und view() auf.
 * Alle Aktionen laufen über data-u="…" (getrennt von data-a/-e/-t/-c in events.js).
 *
 * WICHTIG: Fachnamen, Lehrer, Räume und Hausaufgabentexte sind Fremdtext.
 *          Sie gehen im HTML IMMER durch esc(), nie roh in innerHTML.
 *
 * Teile (in dieser Reihenfolge nach dieser Datei, index.html): untis-ui-plan.js, -klausuren.js, -blatt.js,
 * -abgleich.js, -einrichten.js, -ereignisse.js (baut am Ende das Objekt UntisUI). Alle Namen hier und in den
 * Teilen sind gemeinsame globale Namen (klassische Skripte); tests/namen.test.js prüft, dass keiner doppelt ist.
 * ========================================================================== */
'use strict';
const U = Untis,
  US = UntisSubjects,
  UM = UntisMobile,
  UQ = UntisQr, // QR-Code lesen (Kamera/Bild), nur auf dem Gerät
  UP = UntisPush; // Hausaufgaben-Erinnerungen (Karte unter den Hausaufgaben)

// Zeitrahmen des Plans: nur dieser Bereich wird gezeigt (Termine außerhalb werden gekürzt oder ausgeblendet)
const FROM = '07:55',
  TO = '18:30',
  PX = 0.9; // Pixel pro Minute
// Stundenraster der Gaesdonck (fest): sechs Stunden mit Pausen, Mittagspause, dann Nachmittag bis 18:30.
// Daraus entstehen die feinen Hintergrundlinien im Wochenplan (grid).
const SLOTS = [
  ['07:55', '08:40'], ['08:45', '09:30'],
  ['09:50', '10:35'], ['10:40', '11:25'],
  ['11:40', '12:25'], ['12:25', '13:10'],
  ['13:50', '14:35'], ['14:35', '15:20'],
  ['15:25', '16:10'], ['16:10', '16:55'],
  ['17:00', '17:45'], ['17:45', '18:30'],
];

// Server (gaesdonck.webuntis.com), Schule und Worker stehen fest in untis.js (FIX) und müssen nie eingetragen werden.

// ---------- Hilfen ----------
const WD = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'],
  MO = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.'],
  mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3),
  F = mins(FROM),
  T = mins(TO),
  two = (n) => String(n).padStart(2, '0'),
  P = (s) => {
    const [y, m, d] = s.split('-');
    return new Date(+y, m - 1, +d);
  },
  wdOf = (s) => (P(s).getDay() + 6) % 7,
  fmt = (s) => {
    const d = P(s);
    return WD[wdOf(s)] + ' ' + d.getDate() + '.' + (d.getMonth() + 1) + '.';
  },
  kw = (s) => {
    const d = P(s);
    d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
    const w1 = new Date(d.getFullYear(), 0, 4);
    return 1 + Math.round(((d - w1) / 864e5 - 3 + ((w1.getDay() + 6) % 7)) / 7);
  },
  stamp = (ms) => {
    const d = new Date(ms);
    return WD[(d.getDay() + 6) % 7] + ' ' + d.getDate() + '.' + (d.getMonth() + 1) + '., ' + two(d.getHours()) + ':' + two(d.getMinutes());
  },
  own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// ---------- Fächer: Schlüssel, Name, Kürzel, Farbe ----------
// Der Schlüssel kommt aus der Fach-Erkennung (untis-subjects.js): 'de', 'de-lk', 'es', 'gr', 'pk-pkku' …
// Was nicht erkannt wird, bleibt unter seinem Untis-Namen stehen und lässt sich in „Einrichten“ zuordnen.
const key = (x) => x.sub || x.subName || '?',
  label = (x) => (x.sub ? US.name(x.sub, x.subLong) : x.subLong || x.subName || 'Sonstige'),
  short = (l) => US.short(key(l)) || String(l.subName || '?').split(/[\s\-_./\d]/)[0].slice(0, 5) || '?',
  // Gleiches Fach, gleicher Farbton: Grund- und Leistungskurs unterscheiden sich nur durch die Randstärke.
  // Die Farbtöne stehen in constants.js (HUE, fhue), der Notenrechner nutzt dieselben.
  hue = (k) => fhue(US.split(k).base),
  isLk = (k) => US.split(k).lk;

// ---------- Hausaufgaben: Überfälliges wird nie gezeigt (Lehrkräfte haken Erledigtes nicht ab) ----------
const vis = (h) => !h.due || h.due >= U.util.today(),
  hws = () => U.homework().filter(vis).sort((a, b) => (a.due || '9').localeCompare(b.due || '9')); // ohne Fälligkeit ans Ende

// Alle Fächer, die im Plan oder bei den Hausaufgaben vorkommen: Map Schlüssel → Name
function subjects() {
  const m = new Map(),
    add = (x) => {
      const k = key(x);
      if (!m.has(k)) m.set(k, label(x));
    },
    td = U.util.today();
  U.range(U.util.add(td, -14), U.util.add(td, 63)).forEach(add);
  hws().forEach(add);
  return m;
}

// ---------- Eigene Einstellungen (getrennt von den Untis-Daten, nie in der Sicherungsdatei) ----------
const SK = (typeof K !== 'undefined' ? K : 'abirechner') + '.untis.ui', // { ical, mUser, stufe }
  SS = SK + '.key'; // Untis-Mobile-Schlüssel: nur auf diesem Gerät
const ux = () => {
    try {
      return Object.assign({ ical: '', mUser: '' }, JSON.parse(localStorage.getItem(SK)) || {});
    } catch (e) {
      return { ical: '', mUser: '' };
    }
  },
  uxSet = (p) => {
    const x = Object.assign(ux(), p);
    try {
      localStorage.setItem(SK, JSON.stringify(x));
    } catch (e) {}
    return x;
  },
  keyGet = () => {
    try {
      return localStorage.getItem(SS) || '';
    } catch (e) {
      return '';
    }
  },
  keySet = (k) => {
    try {
      if (k) localStorage.setItem(SS, k);
      else localStorage.removeItem(SS);
    } catch (e) {}
  };
function wipe() {
  try {
    localStorage.removeItem(SK);
    localStorage.removeItem(SS);
  } catch (e) {}
  UP.reset(); // Erinnerungen aus, Kopie beim Erinnerungs-Worker löschen
}
// Aufräumen nach dem Wegfall der Microsoft-Anmeldung (Dezember 2026): gemerktes Microsoft-Passwort und der
// Zwei-Faktor-Hinweis verschwinden von jedem Gerät, auf dem die neue Version einmal läuft
try {
  localStorage.removeItem(SK + '.pw');
} catch (e) {}
if (ux().mfa !== undefined) uxSet({ mfa: undefined });
// Eingerichtet? Untis-Mobile-Schlüssel (Hauptweg) bzw. Kalender-Link (Ersatz, nur Stundenplan)
const mobOk = () => !!(ux().mUser && keyGet()),
  ready = () => mobOk() || !!ux().ical;
function defaults() {} // feste Adressen setzt untis.js selbst (bleibt für events.js erhalten)
U.setResolver(US.resolve);
defaults();

// ---------- Zustand der Oberfläche ----------
const homeWeek = () => {
  const t = U.util.today(),
    m = U.util.mon(t);
  return wdOf(t) >= 5 ? U.util.add(m, 7) : m; // Wochenende: gleich die kommende Woche zeigen
};
let view = 'plan', // 'plan' | 'setup'
  wk = homeWeek(),
  hwAll = false,
  msg = null, // { c: 'ok'|'warn'|'err', t }
  lastTab = 'ov',
  uiBusy = false,
  cur = null; // geöffnetes Fach-Blatt { k, ls }
// Gerade (ab)gehakte Hausaufgaben bleiben an ihrem Platz (motion-haken.js zeichnet Haken und Linie), bis man Untis
// neu öffnet oder die Anzeige „Offen | Alle“ wechselt; sonst spränge die Liste beim Abhaken. kept: id → erledigt
// vor dem ersten Tipp; einsortiert wird nach diesem Stand.
const kept = new Map(),
  wasDone = (h) => (kept.has(h.id) ? kept.get(h.id) : !!h.done);

const mine = (t) => t === 'un' || t === 'kp', // Tabs, die dieses Modul zeichnet: Untis und Klausuren
  active = () => mine(tab) && !!st && !W; // nicht, während die Einrichtung offen ist (sonst würde sie überzeichnet)

// ---------- Kopfzeile: Umschalter Abi-Rechner | Untis | Klausuren ----------
const head = (t) => {
  const b = (u, on, l) => `<button type=button data-u=${u} aria-pressed="${on}" class="${on ? 'on' : ''}">${l}</button>`;
  return `<div class=seg role=group aria-label="Bereich">${b('abi', !mine(t), 'Abi-Rechner')}${b('un', t === 'un', 'Untis')}${b('kpt', t === 'kp', 'Klausuren')}</div>`;
};

const view_ = () => (tab === 'kp' ? kpView() : view === 'setup' ? setup() : plan());

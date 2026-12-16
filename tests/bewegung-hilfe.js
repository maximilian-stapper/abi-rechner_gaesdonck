// Gemeinsame Hilfe für die Bewegungs-Tests (tests/bewegung-*.test.js): lädt die echte App (motion*.js in der
// Reihenfolge aus index.html, sheet.js, views.js, chart.js, Rechenkern) in eine kleine Attrappe (attrappe-dom.js).
//   go(async (t) => { await t('Name', () => …) })  Prüfungen nacheinander, am Ende Anzahl; Fehler → Ausgang 1
//   boot(opt)    App laden (opt: reduce, linear, broken … siehe attrappe-dom.js make)
//   ready(opt)   boot + erstes Zeigen und replay(); danach zählen nur neue Animationen (A.anims)
//   kf(a), props(a)  Keyframes einer Animation bzw. die darin bewegten Eigenschaften
//   fresh(A, i)  Animationen ab Index i; vars(linear) Federn aus motion.css; src(f) Datei lesen; ST Teststand
const fs = require('fs'),
  vm = require('vm'),
  path = require('path'),
  assert = require('assert'),
  { make } = require('./attrappe-dom');
const root = path.join(__dirname, '..'),
  src = (f) => fs.readFileSync(path.join(root, f), 'utf8'),
  // Bewegung: Kern und Teile in der Ladereihenfolge der App
  MOTION = [...src('index.html').matchAll(/<script src="(motion[\w-]*\.js)/g)].map((m) => m[1]);

// Ein Stand mit Noten und Verlauf (Abitur 2028)
const L = { LK: ['LK', 'LK', 'LK', 'LK'], S: ['S', 'S', 'S', 'S'], M: ['M', 'M', 'M', 'M'] };
const ST = {
  v: 1,
  y: 2028,
  cells: { de: L.LK, bi: L.LK, ma: L.S, en: L.S, sw: L.S, ge: ['', '', 'ZK', 'ZK'], re: L.M, sp: L.M, ku: ['M', 'M', '', ''] },
  af: { de: 1, bi: 2, ma: 3, en: 4 },
  sp: {},
  g: { 'de.0': { f: 12 }, 'bi.0': { s: [9] }, 'ma.0': { f: 8 }, 'en.0': { f: 11 }, 'sw.0': { f: 10 }, 're.0': { f: 14 } },
  x: {},
  pf: {},
  h: [
    [1, 650],
    [2, 660],
    [3, 655],
  ],
};

// Federn aus motion.css als CSS-Variablen (wie im Browser: mit linear() die Werte aus @supports, sonst der Ersatz)
const css = src('motion.css');
function vars(linear) {
  const v = {},
    base = css.split('@supports (transition-timing-function: linear(0, 1))')[0],
    sup = css.split('@supports (transition-timing-function: linear(0, 1))')[1].split('/* Tabs:')[0];
  for (const [, k, x] of (linear ? base + sup : base).matchAll(/(--spring-[\w-]+):\s*([^;]+);/g)) v[k] = x.trim().replace('var(--m-ease)', 'cubic-bezier(0.22, 1, 0.36, 1)');
  return v;
}

// App laden: echte motion.js, sheet.js, views.js, chart.js, Rechenkern; Untis und Sicherung als Attrappe
function boot(opt = {}) {
  const D = make(opt);
  D.env.vars = vars(D.env.linear);
  // Knöpfe in Umschaltern: nebeneinander, verschieden breit; Kästen in #app: untereinander, je 150 px hoch
  D.env.box = (el) => {
    const g = el.parentElement;
    if (el.tagName == 'BUTTON' && g && /\b(tabs|seg|hjs|un-tg)\b/.test(g.className)) {
      const i = g.children.filter((b) => b.tagName == 'BUTTON').indexOf(el);
      return { l: 3 + i * 100, t: 3, w: 90 + i * 10, h: 34 };
    }
    if (el.tagName == 'DIALOG') return { l: 0, t: 400, w: 375, h: 400 };
    // Verlauf: auf dem Handy ist nur die schmale Fassung zu sehen
    if (el.classList.contains('trend__plot')) return el.classList.contains('trend__wide') ? null : { l: 0, t: 0, w: 347, h: 162 };
    return null;
  };
  D.env.rect = (el) => {
    if (el.tagName == 'DIALOG') return { top: 400 - (parseFloat(el.style.getPropertyValue('--kb')) || 0), height: 400, left: 0, width: 375 };
    const p = el.parentElement;
    if (p && p.getAttribute('id') == 'app') return { top: p.children.indexOf(el) * 150, height: 140, left: 0, width: 375 };
    return null;
  };
  const ctx = {
    ...D.window,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    navigator: {},
    UntisUI: {
      head: (t) =>
        `<div class=seg role=group aria-label="Bereich"><button type=button data-u=abi aria-pressed="${t != 'un' && t != 'kp'}" class="${t != 'un' && t != 'kp' ? 'on' : ''}">Abi-Rechner</button><button type=button data-u=un aria-pressed="${t == 'un'}" class="${t == 'un' ? 'on' : ''}">Untis</button><button type=button data-u=kpt aria-pressed="${t == 'kp'}" class="${t == 'kp' ? 'on' : ''}">Klausuren</button></div>`,
      view: () => '<div class=g id=un-plan>Plan</div><div class=g>Hausaufgaben</div>',
      key: () => 'un:plan',
    },
    Cloud: { hint: () => '', changed() {} },
    // sichtbarer Teil des Bildschirms (iPhone: schrumpft, wenn die Tastatur aufgeht)
    visualViewport: {
      height: 800,
      offsetTop: 0,
      on: {},
      addEventListener(t, f) {
        this.on[t] = f;
      },
    },
  };
  vm.createContext(ctx);
  vm.runInContext(['constants.js', 'state.js', ...MOTION, 'sheet.js', 'calculation.js', 'chart.js', 'views.js', 'prompt.js', 'dialogs.js'].map(src).join(';\n'), ctx);
  const run = (code) => vm.runInContext(code, ctx);
  ctx.__s = JSON.stringify(ST);
  run('st = migrate(JSON.parse(__s)); tab = "ov"; hj = null;');
  return { ...D, ctx, run, app: D.app };
}
const kf = (a) => JSON.parse(JSON.stringify(a.effect.getKeyframes())); // als Werte dieses Tests (nicht aus vm)
const props = (a) => [...new Set(kf(a).flatMap((k) => Object.keys(k).filter((p) => !['offset', 'easing', 'composite', 'computedOffset'].includes(p))))];
// Nach dem ersten Zeigen (liegt unter dem Lade-Logo) und replay(): was danach passiert, zählt
function ready(o) {
  const A = boot(o);
  A.run('render(); Motion.replay()');
  A.anims.length = 0;
  return A;
}
const fresh = (A, from) => A.anims.slice(from);

// Test-Läufer: jede Prüfung nacheinander, am Ende die Anzahl
function go(f) {
  let n = 0;
  const t = async (name, g) => {
    await g();
    n++;
    console.log('ok  ' + name);
  };
  return f(t)
    .then(() => console.log(`\n${n} Prüfungen bestanden`))
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}

module.exports = { go, src, root, path, ST, vars, boot, ready, kf, props, fresh, MOTION };

// Prüft die Bewegung (Paket 4) ohne Browser, mit einer kleinen Attrappe (tests/attrappe-dom.js):
//   node tests/bewegung.test.js
// - Federn: motion.css enthält genau die Werte aus tools/springs.mjs, Motion.spring rechnet dieselbe Feder
// - Neuzeichnen: Kopfzeile, Tabs und Halbjahr-Umschalter bleiben dieselben Elemente, nur der Inhalt wird neu gebaut
// - Ansichtswechsel: Inhalt gleitet in Wechselrichtung, Bereichswechsel steigt auf, nur sichtbare Kästen, höchstens vier
//   gestaffelt; bloßes Neuzeichnen bewegt nichts
// - Pille: Tipp markiert sofort, drei Teile gleiten nur per transform und passen in jedem Bild aneinander; gezeichnet
//   wird erst nach dem nächsten Bild
// - Verlauf: zeichnet sich beim ersten Zeigen und bei Änderung (nur das neue Stück), sonst nicht
// - Fenster (sheet.js): öffnet, schließt wirklich (auch Escape, Hintergrund, Wegziehen), wieder öffnen beim Schließen
// - „Bewegung reduzieren“: nur Überblenden; fehlertolerant: kaputte Animationen stören nichts
// - Durchsicht: Bewegt werden überall nur transform und opacity
const fs = require('fs'),
  vm = require('vm'),
  path = require('path'),
  assert = require('assert'),
  { make } = require('./attrappe-dom');
const root = path.join(__dirname, '..'),
  src = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let n = 0;
const t = async (name, f) => {
  await f();
  n++;
  console.log('ok  ' + name);
};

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
  vm.runInContext(['constants.js', 'state.js', 'motion.js', 'sheet.js', 'calculation.js', 'chart.js', 'views.js', 'prompt.js', 'dialogs.js'].map(src).join(';\n'), ctx);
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

(async () => {
  await t('Federn: motion.css hat genau die Werte aus tools/springs.mjs', async () => {
    const { spring, SPRINGS } = await import(path.join(root, 'tools', 'springs.mjs'));
    const v = vars(true);
    for (const [name, r, z] of SPRINGS) {
      const s = spring(r, z);
      assert.strictEqual(v['--spring-' + name], s.css, name);
      assert.strictEqual(v['--spring-' + name + '-t'], s.T + 's', name);
      assert.ok(s.t95 <= 0.34, name + ': spürbar fertig nach höchstens 0,34 s');
    }
    // Ersatz ohne linear(): eine Kurve, höchstens 0,35 s
    for (const [name] of SPRINGS) assert.ok(parseFloat(vars(false)['--spring-' + name + '-t']) <= 0.35);
    // Motion.spring rechnet dieselbe Feder (Werte der Kurve höchstens 0,01 daneben), mit Tempo vorwärts schneller da
    const A = boot();
    const m = A.run('Motion.spring(0.3, 1)'),
      a = m.easing.match(/[\d.]+/g).map(Number),
      b = spring(0.3, 1).css.match(/[\d.]+/g).map(Number);
    assert.strictEqual(a.length, 41);
    assert.ok(Math.abs(m.duration - 480) <= 10, m.duration);
    a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < 0.015, i + ': ' + x + ' / ' + b[i]));
    assert.ok(A.run('Motion.spring(0.3, 1, 8).cut') < m.cut);
    // ohne linear(): Ersatzkurve
    assert.match(boot({ linear: false }).run('Motion.spring(0.3, 1).easing'), /^cubic-bezier/);
    assert.deepStrictEqual(JSON.parse(A.run('JSON.stringify(Motion.ease("snappy"))')), { easing: vars(true)['--spring-snappy'], duration: 480 });
  });

  await t('Neuzeichnen: Kopfzeile, Tabs und Halbjahr-Umschalter bleiben stehen, nur der Inhalt ist neu', () => {
    const A = ready(),
      q = (s) => A.app.querySelector(s);
    const top = q('.top'),
      tabs = q('.tabs'),
      hero = q('.hero');
    assert.ok(top && tabs && hero);
    A.run('tab = 2; render()');
    assert.strictEqual(q('.top'), top);
    assert.strictEqual(q('.tabs'), tabs);
    assert.notStrictEqual(q('.g'), hero);
    // Markierung umgestellt, data-t des Halbjahre-Tabs mitgezogen, Pille (.glide) und .has-glide bleiben
    assert.deepStrictEqual(tabs.children.filter((b) => b.tagName == 'BUTTON').map((b) => b.className), ['', 'on', '']);
    assert.strictEqual(tabs.querySelector('[data-t="2"]').textContent, 'Halbjahre');
    assert.ok(tabs.classList.contains('has-glide'));
    assert.strictEqual(tabs.children.filter((c) => c.classList.contains('glide')).length, 1);
    const hjs = q('.hjs');
    A.run('tab = 3; render()');
    assert.strictEqual(q('.hjs'), hjs);
    assert.match(hjs.querySelector('.on').textContent, /Q2\.2/);
    assert.strictEqual(hjs.querySelector('.on').getAttribute('aria-pressed'), 'true');
    assert.ok(tabs.querySelector('[data-t="3"]'), 'Halbjahre-Tab zeigt aufs neue Halbjahr');
    // Reihenfolge: Kopfzeile, Tabs, Umschalter, Inhalt
    assert.deepStrictEqual(A.app.children.slice(0, 3).map((c) => c.className.split(' ')[0]), ['top', 'tabs', 'hjs']);
    // Bereich Untis: Tabs gehen, die Kopfzeile bleibt; zurück: neue Tabs
    A.run('tab = "un"; render()');
    assert.strictEqual(q('.top'), top);
    assert.strictEqual(q('.tabs'), null);
    assert.ok(q('#un-plan'));
    A.run('tab = "ov"; render()');
    assert.notStrictEqual(q('.tabs'), tabs);
    assert.strictEqual(q('.top'), top);
    // Der Inhalt ist vollständig da (wie mit innerHTML)
    assert.match(A.app.innerHTML, /<div class="g hero">/);
    assert.strictEqual(A.app.querySelectorAll('.top').length, 1);
  });

  await t('Ansichtswechsel: Richtung je Reihenfolge, Bereichswechsel steigt auf, nur sichtbare Kästen gestaffelt', () => {
    const A = ready();
    const enter = (from) =>
      fresh(A, from).filter((a) => a.effect.target.parentElement === A.app && kf(a)[0].opacity === 0);
    let k = A.anims.length;
    A.run('tab = 2; render()'); // Übersicht → Halbjahre: von rechts
    let e = enter(k);
    assert.ok(e.length >= 2);
    assert.ok(e.every((a) => kf(a)[0].transform == 'translate(20px, 0px)' && kf(a)[1].transform == 'none'));
    assert.ok(e.some((a) => a.effect.target.classList.contains('hjs')), 'der Umschalter kommt beim Wechsel zu Halbjahre mit');
    assert.ok(!e.some((a) => /top|tabs/.test(a.effect.target.className)), 'Kopfzeile und Tabs bleiben stehen');
    k = A.anims.length;
    A.run('tab = 0; render()'); // Q2.1 → Q1.1: von links, der Umschalter selbst nicht
    e = enter(k);
    assert.ok(e.length && e.every((a) => kf(a)[0].transform == 'translate(-20px, 0px)'));
    assert.ok(!e.some((a) => a.effect.target.classList.contains('hjs')));
    k = A.anims.length;
    A.run('tab = "ab"; render()');
    assert.ok(enter(k).every((a) => kf(a)[0].transform == 'translate(20px, 0px)'));
    // Abitur → Übersicht: von links; die Übersicht ist lang: nur sichtbare Kästen, die ersten vier gestaffelt
    k = A.anims.length;
    A.run('tab = "ov"; render()');
    e = enter(k);
    assert.ok(e.every((a) => kf(a)[0].transform == 'translate(-20px, 0px)'));
    assert.deepStrictEqual(e.map((a) => a.o.delay), [0, 30, 60, 90]);
    assert.ok(e.every((a) => a.effect.target.getBoundingClientRect().top < 800), 'nur sichtbare');
    const all = A.app.children.filter((c) => !/top|tabs/.test(c.className)).length;
    assert.ok(all > e.length, 'Kästen unter dem Rand bewegen sich nicht');
    k = A.anims.length;
    A.run('tab = "un"; render()'); // anderer Bereich: leicht aufsteigen
    e = enter(k);
    assert.ok(e.length && e.every((a) => kf(a)[0].transform == 'translate(0px, 8px)'));
    // Federn aus motion.css, Kästen sind vor ihrem Einsatz unsichtbar (fill backwards)
    assert.ok(e.every((a) => a.o.easing == vars(true)['--spring-snappy'] && a.o.duration == 480 && a.o.fill == 'backwards'));
  });

  await t('Bloßes Neuzeichnen (gleiche Ansicht, neue Daten) bewegt nichts', () => {
    const A = ready();
    for (const tb of ['"ov"', '2', '"ab"']) {
      A.run(`tab = ${tb}; render()`);
      const k = A.anims.length;
      A.run('st.g["ma.1"] = { f: 11 }; render(); render()');
      const moved = fresh(A, k).filter((a) => a.effect.target.parentElement === A.app || a.effect.target.closest('.glide'));
      assert.deepStrictEqual(moved, [], tb);
      A.run('delete st.g["ma.1"]');
    }
  });

  await t('Pille: Tipp markiert sofort, drei Teile gleiten nur per transform und schließen in jedem Bild an', () => {
    const A = ready(),
      tabs = A.app.querySelector('.tabs'),
      btn = tabs.querySelector('[data-t="ab"]');
    let drawn = 0;
    A.ctx.__f = () => drawn++;
    const k = A.anims.length;
    A.ctx.__b = btn;
    A.run('Motion.tap(__b, __f)');
    // sofort markiert, gezeichnet wird erst nach dem nächsten Bild (und einmal, auch bei zwei Tipps)
    assert.ok(btn.classList.contains('on'));
    assert.ok(!tabs.querySelector('[data-t="ov"]').classList.contains('on'));
    assert.strictEqual(drawn, 0);
    A.run('Motion.tap(__b, __f)');
    A.tick(0);
    assert.strictEqual(drawn, 0, 'nicht vor dem Bild');
    A.frame();
    A.tick(0);
    assert.strictEqual(drawn, 1);
    const g = fresh(A, k);
    assert.strictEqual(g.length, 3, 'Ganzes, Mitte, rechte Kappe');
    assert.ok(g.every((a) => props(a).join() == 'transform'));
    // Teile passen aneinander: rechter Rand der Mitte = linke Kante der rechten Kappe (+ 1 px Überlappung, deckend)
    const m = (s) => s.match(/matrix\(([^)]+)\)/)[1].split(',').map(Number);
    for (const i of [0, 1]) {
      const [, mid, right] = g.map((a) => m(kf(a)[i].transform));
      assert.ok(Math.abs(mid[4] + mid[0] * 100 - (right[4] + 1)) < 1e-9, 'Fuge im Bild ' + i);
    }
    // Start beim alten Knopf (Übersicht, Index 0), Ziel beim neuen (Abitur, Index 2)
    assert.deepStrictEqual(m(kf(g[0])[0].transform).slice(4), [3, 3]);
    assert.deepStrictEqual(m(kf(g[0])[1].transform).slice(4), [203, 3]);
    // Bild durchscheinend (ohne color-mix): Mitte stößt genau an
    const B2 = ready({ mix: false }),
      b2 = B2.app.querySelector('.tabs [data-t="ab"]');
    B2.ctx.__b = b2;
    const k2 = B2.anims.length;
    B2.run('Motion.tap(__b, () => {})');
    const [, mid2, right2] = fresh(B2, k2).map((a) => m(kf(a)[1].transform));
    assert.ok(Math.abs(mid2[4] + mid2[0] * 100 - right2[4]) < 1e-9);
  });

  await t('Verlauf: zeichnet sich beim ersten Zeigen und bei Änderung, sonst nicht', () => {
    const A = boot();
    A.run('render()');
    const reveal = (from) => fresh(A, from).filter((a) => /trend__(plot|in|pt)/.test(a.effect.target.className));
    assert.deepStrictEqual(reveal(0), [], 'unter dem Lade-Logo nicht');
    let k = A.anims.length;
    A.run('Motion.replay()');
    let r = reveal(k);
    assert.ok(r.length >= 3, 'Fenster, Inhalt, Endpunkt');
    const plot = r.find((a) => a.effect.target.classList.contains('trend__plot'));
    assert.deepStrictEqual(kf(plot).map((x) => x.transform), ['translateX(-100%)', 'none']);
    // wieder zur Übersicht ohne neue Daten: nichts
    A.run('tab = 2; render(); tab = "ov"; render()');
    k = A.anims.length;
    A.run('tab = 2; render()');
    A.run('tab = "ov"; render()');
    assert.deepStrictEqual(reveal(k), []);
    // neuer Wert: nur das neue Stück (ab dem vorigen Punkt)
    k = A.anims.length;
    A.run('st.g["de.1"] = { f: 15 }; render()');
    r = reveal(k);
    const p2 = r.find((a) => a.effect.target.classList.contains('trend__plot')),
      p0 = +p2.effect.target.getAttribute('data-p0');
    assert.ok(p0 > 0.5 && p0 < 1);
    assert.strictEqual(kf(p2)[0].transform, `translateX(${(p0 - 1) * 100}%)`);
    // ohne Bewegung: nur einblenden
    const R = boot({ reduce: true });
    R.run('render(); Motion.replay()');
    const rr = R.anims.filter((a) => /trend__/.test(a.effect.target.className));
    assert.ok(rr.length && rr.every((a) => props(a).join() == 'opacity'));
  });

  await t('Fenster: öffnet, schließt erst nach der Bewegung, Escape und Hintergrund schließen auch', () => {
    const A = ready(),
      d = A.dlg;
    d.innerHTML = '<h3>Menü</h3><button class=bt data-a=cx>Schließen</button>';
    A.run('Sheet.open()');
    assert.ok(d.open);
    let a = A.anims.filter((x) => x.effect.target === d);
    assert.deepStrictEqual(kf(a[0]).map((x) => x.transform), ['translateY(100%)', 'none'], 'Handy: von unten');
    assert.strictEqual(a[0].o.easing, vars(true)['--spring-sheet']);
    assert.strictEqual(A.run('Sheet.shown()'), true);
    A.run('Sheet.close()');
    assert.ok(d.open, 'erst die Bewegung');
    assert.ok(d.classList.contains('closing'));
    assert.strictEqual(A.run('Sheet.shown()'), false);
    a = A.anims.filter((x) => x.effect.target === d).pop();
    assert.strictEqual(kf(a)[1].transform, 'translateY(100%)');
    A.tick(1000);
    assert.strictEqual(d.open, false, 'dann wirklich zu');
    assert.ok(!d.classList.contains('closing'), 'aufgeräumt');
    // Escape (cancel): wird abgefangen und läuft über denselben Weg
    A.run('Sheet.open()');
    const esc = { type: 'cancel' };
    d.dispatchEvent(esc);
    assert.ok(esc.defaultPrevented);
    assert.ok(d.classList.contains('closing'));
    A.tick(1000);
    assert.strictEqual(d.open, false);
    // Tipp auf den Hintergrund (über dem Fenster) schließt, ein Tipp ins Fenster nicht
    A.run('Sheet.open()');
    d.dispatchEvent({ type: 'click', target: d, clientX: 100, clientY: 500 });
    A.tick(1000);
    assert.ok(d.open, 'im Fenster');
    d.dispatchEvent({ type: 'click', target: d, clientX: 100, clientY: 100 });
    A.tick(1000);
    assert.strictEqual(d.open, false, 'Hintergrund');
    // Während des Schließens wieder geöffnet (z. B. Klausur → „Note eintragen“): bleibt offen, kommt von der Stelle zurück
    A.run('Sheet.open(); Sheet.close()');
    d.innerHTML = '<h3>Mathematik</h3>';
    A.run('Sheet.open()');
    A.tick(1000);
    assert.ok(d.open);
    assert.ok(!d.classList.contains('closing'));
    // im offenen Fenster wechselt nur der Inhalt: kein zweites showModal, Inhalt blendet ein
    const k = A.anims.length;
    d.innerHTML = '<h3>Datenschutz</h3><div class=dbody>…</div>';
    A.run('Sheet.open()');
    assert.ok(fresh(A, k).length && fresh(A, k).every((x) => x.effect.target.parentElement === d && props(x).join() == 'opacity'));
    // gleicher Inhalt neu gezeichnet (Untis-Blatt nach einer Änderung): nichts bewegt sich
    const k2 = A.anims.length;
    A.run('Sheet.open()');
    assert.strictEqual(A.anims.length, k2);
    A.run('Sheet.close()');
    A.tick(1000);
    assert.strictEqual(d.open, false);
  });

  await t('Fenster auf iPad und Mac: zentriert mit Zoom und Blende', () => {
    const A = ready({ big: true }),
      d = A.dlg;
    d.innerHTML = '<h3>Menü</h3>';
    A.run('Sheet.open()');
    const a = A.anims.filter((x) => x.effect.target === d);
    assert.deepStrictEqual(kf(a[0])[0], { opacity: 0, transform: 'scale(0.94)' });
    A.run('Sheet.close()');
    assert.deepStrictEqual(kf(A.anims[A.anims.length - 1])[1], { opacity: 0, transform: 'scale(0.96)' });
    A.tick(300);
    assert.strictEqual(d.open, false);
  });

  await t('Wegziehen: folgt dem Finger, schließt ab einem Viertel oder schnell, federt sonst zurück; Scrollen hat Vorrang', () => {
    const A = ready(),
      d = A.dlg;
    d.innerHTML = '<h3>Fach</h3><div class=dbody><p>Text</p></div><div class=bar><button class=bt>Schließen</button></div>';
    const h3 = d.querySelector('h3'),
      body = d.querySelector('.dbody');
    let ts = 0;
    const touch = (type, el, y) => {
      const e = { type, target: el, timeStamp: (ts += 16), touches: type == 'touchend' ? [] : [{ clientX: 100, clientY: y }] };
      d.dispatchEvent(e);
      return e;
    };
    const drag = (el, ys) => {
      touch('touchstart', el, 450);
      return ys.map((y) => touch('touchmove', el, y));
    };
    A.run('Sheet.open()');
    // ein Tipp mit winziger Bewegung bleibt ein Tipp: nichts verhindern, sonst löst iOS den Klick nicht aus
    for (const el of [h3, body]) {
      const tap = drag(el, [451, 452, 451]);
      assert.ok(tap.every((e) => !e.defaultPrevented));
      touch('touchend', el);
      assert.strictEqual(d.style.transform, '');
    }
    // langsam 60 px am Kopf: folgt dem Finger (ab der Schwelle), federt zurück
    let ev = drag(h3, [452, 460, 480, 510]);
    assert.ok(ev.slice(1).every((e) => e.defaultPrevented), 'kein Scrollen der Seite');
    assert.strictEqual(d.style.transform, 'translateY(50px)');
    ts += 200; // stillhalten
    touch('touchmove', h3, 510);
    touch('touchend', h3);
    assert.strictEqual(d.style.transform, '');
    assert.ok(d.open && !d.classList.contains('closing'));
    assert.match(A.anims[A.anims.length - 1].o.easing || '', /linear\(/, 'Feder zurück');
    // weiter als ein Viertel: zu
    drag(h3, [452, 460, 520, 590]);
    ts += 200;
    touch('touchmove', h3, 590);
    touch('touchend', h3);
    assert.ok(d.classList.contains('closing'));
    A.tick(1000);
    assert.strictEqual(d.open, false);
    // kurz, aber schnell nach unten gewischt: zu
    A.run('Sheet.open()');
    drag(h3, [452, 470, 490, 510]);
    touch('touchend', h3);
    assert.ok(d.classList.contains('closing'));
    A.tick(1000);
    // nach oben: Gummiband, weniger als der Finger
    A.run('Sheet.open()');
    drag(h3, [448, 440, 400, 350]);
    const up = parseFloat(d.style.transform.match(/-?[\d.]+/)[0]);
    assert.ok(up < 0 && up > -100, d.style.transform);
    touch('touchend', h3);
    assert.ok(d.open);
    // im scrollbaren Inhalt: weiter unten gescrollt → der Inhalt scrollt, das Fenster bleibt
    body._box = { l: 0, t: 0, w: 300, h: 100 };
    body._scroll = 400;
    body._overflowY = 'auto';
    body.scrollTop = 120;
    ev = drag(body, [455, 470, 500]);
    assert.ok(ev.every((e) => !e.defaultPrevented));
    assert.strictEqual(d.style.transform, '');
    touch('touchend', body);
    // ganz oben und nach unten: zieht das Fenster; nach oben: scrollt
    body.scrollTop = 0;
    drag(body, [455, 470, 500]);
    assert.ok(/translateY\(\d/.test(d.style.transform));
    ts += 200; // langsam loslassen: federt zurück
    touch('touchmove', body, 500);
    touch('touchend', body);
    assert.ok(d.open && !d.classList.contains('closing'));
    ev = drag(body, [445, 430]);
    assert.ok(ev.every((e) => !e.defaultPrevented));
    touch('touchend', body);
    // nach dem Ziehen kein Klick auf einen Knopf; danach wieder
    drag(h3, [452, 470, 480]);
    touch('touchend', h3);
    let hit = 0;
    const btn = d.querySelector('.bar .bt'),
      click = { type: 'click', target: btn };
    d._listeners.push({ t: 'click', f: () => hit++, cap: false });
    d.dispatchEvent(click);
    assert.strictEqual(hit, 0);
    A.tick(500);
    d.dispatchEvent({ type: 'click', target: btn });
    assert.strictEqual(hit, 1);
    // auf iPad und Mac nicht ziehbar
    A.env.big = true;
    drag(h3, [452, 470, 520]);
    assert.ok(!/translateY\(\d/.test(d.style.transform));
    touch('touchend', h3);
  });

  await t('Fenster mit geänderten Eingaben: Wegwischen, Escape und Tipp daneben schließen nicht, „Abbrechen“ schon', () => {
    const A = ready(),
      d = A.dlg;
    d.innerHTML = '<h3>Mathematik</h3><div class=dbody><p>Noten</p></div><div class=bar><button class=bt>Abbrechen</button><button class="bt pr">Speichern</button></div>';
    A.ctx.__changed = false;
    A.run('Sheet.open({ keep: () => __changed })');
    const h3 = d.querySelector('h3'),
      save = d.querySelector('.bt.pr'),
      pops = () => A.anims.filter((a) => a.effect.target === save).length;
    let ts = 0;
    const touch = (type, y) => d.dispatchEvent({ type, target: h3, timeStamp: (ts += 16), touches: type == 'touchend' ? [] : [{ clientX: 100, clientY: y }] });
    // noch nichts geändert: Escape schließt wie gewohnt
    d.dispatchEvent({ type: 'cancel' });
    assert.ok(d.classList.contains('closing'));
    A.tick(1000);
    assert.strictEqual(d.open, false);
    // geändert: Escape, Tipp daneben und weites Wegwischen lassen es offen, „Speichern“ hüpft (nur transform)
    A.run('Sheet.open({ keep: () => __changed })');
    A.ctx.__changed = true;
    d.dispatchEvent({ type: 'cancel' });
    d.dispatchEvent({ type: 'click', target: d, clientX: 100, clientY: 100 });
    A.tick(1000);
    assert.ok(d.open && !d.classList.contains('closing'));
    assert.strictEqual(pops(), 2);
    assert.ok(A.anims.filter((a) => a.effect.target === save).every((a) => props(a).join() == 'transform'));
    touch('touchstart', 450);
    for (const y of [460, 520, 620, 760]) touch('touchmove', y);
    const pulled = parseFloat(d.style.transform.match(/-?[\d.]+/)[0]);
    assert.ok(pulled > 0 && pulled < 200, 'zäh wie ein Gummiband: ' + d.style.transform);
    assert.strictEqual(d.style.getPropertyValue('--sk'), '', 'die Abdunklung bleibt');
    touch('touchend');
    A.tick(1000);
    assert.ok(d.open && !d.classList.contains('closing'), 'federt zurück');
    assert.strictEqual(d.style.transform, '');
    assert.strictEqual(pops(), 3);
    // Tipp auf die Abdunklung (Berührung + Klick, wie im Browser): hüpft genau einmal
    d.dispatchEvent({ type: 'touchstart', target: d, timeStamp: (ts += 16), touches: [{ clientX: 100, clientY: 100 }] });
    d.dispatchEvent({ type: 'touchend', target: d, timeStamp: (ts += 16), touches: [] });
    d.dispatchEvent({ type: 'click', target: d, clientX: 100, clientY: 100 });
    assert.ok(d.open);
    assert.strictEqual(pops(), 4);
    // „Abbrechen“ (Sheet.close) verwirft bewusst
    A.run('Sheet.close()');
    A.tick(1000);
    assert.strictEqual(d.open, false);
    // beim nächsten Fenster ohne Eingaben gilt der Schutz nicht mehr
    d.innerHTML = '<h3>Menü</h3>';
    A.run('Sheet.open()');
    d.dispatchEvent({ type: 'cancel' });
    A.tick(1000);
    assert.strictEqual(d.open, false);
  });

  await t('Noten- und Prüfungs-Dialog: ungespeicherte Noten sind geschützt, gespeicherte schließen normal', () => {
    const A = ready(),
      d = A.dlg;
    // unverändert: Escape schließt
    A.run('edit("ma.1")');
    assert.ok(d.open);
    d.dispatchEvent({ type: 'cancel' });
    A.tick(1000);
    assert.strictEqual(d.open, false);
    // Note gewählt, nicht gespeichert: Escape und Tipp daneben schließen nicht
    A.run('edit("ma.1"); pick(12)');
    d.dispatchEvent({ type: 'cancel' });
    d.dispatchEvent({ type: 'click', target: d, clientX: 100, clientY: 50 });
    A.tick(1000);
    assert.ok(d.open, 'Noten bleiben');
    // Speichern schließt und übernimmt
    A.run('saveEdit("ma.1")');
    A.tick(1000);
    assert.strictEqual(d.open, false);
    assert.ok(A.run('JSON.stringify(st.g["ma.1"])').includes('12'));
    // Prüfungs-Dialog genauso; „Abbrechen“ (cx) verwirft
    A.run('xedit(1, "s"); pick(9)');
    d.dispatchEvent({ type: 'cancel' });
    A.tick(1000);
    assert.ok(d.open);
    A.run('Sheet.close()');
    A.tick(1000);
    assert.strictEqual(d.open, false);
    assert.strictEqual(A.run('(st.x[1] || {}).s'), undefined);
  });

  await t('Abdunklung: hellt beim Ziehen mit auf; Wischen darauf schiebt die Seite nicht, Tippen schließt', () => {
    const A = ready(),
      d = A.dlg;
    d.innerHTML = '<h3>Fach</h3><div class=dbody><p>Text</p></div>';
    A.run('Sheet.open()');
    const h3 = d.querySelector('h3');
    let ts = 0;
    const touch = (type, el, y) => {
      const e = { type, target: el, timeStamp: (ts += 16), touches: type == 'touchend' ? [] : [{ clientX: 100, clientY: y }] };
      d.dispatchEvent(e);
      return e;
    };
    touch('touchstart', h3, 450);
    touch('touchmove', h3, 460);
    touch('touchmove', h3, 550);
    assert.ok(d.classList.contains('drag'), 'während des Ziehens ohne Übergang');
    assert.strictEqual(d.style.getPropertyValue('--sk'), '0.225'); // 90 px von 400
    ts += 200;
    touch('touchmove', h3, 550);
    touch('touchend', h3);
    assert.strictEqual(d.style.getPropertyValue('--sk'), '', 'zurück: wieder dunkel');
    assert.ok(!d.classList.contains('drag'));
    // Wischen, das auf der Abdunklung beginnt (über dem Fenster, oben bei 400): verhindert, damit die Seite nicht scrollt
    touch('touchstart', d, 200);
    const w = [touch('touchmove', d, 230), touch('touchmove', d, 300)];
    assert.ok(w.every((e) => e.defaultPrevented));
    touch('touchend', d);
    assert.ok(d.open && !d.classList.contains('closing'), 'Wischen ist kein Tippen');
    // Tippen auf die Abdunklung (auch mit etwas Zittern) schließt, der Klick danach zählt nicht doppelt
    touch('touchstart', d, 200);
    touch('touchmove', d, 202);
    touch('touchend', d);
    assert.ok(d.classList.contains('closing'));
    d.dispatchEvent({ type: 'click', target: d, clientX: 100, clientY: 200 });
    A.tick(1000);
    assert.strictEqual(d.open, false);
  });

  await t('Tastatur: das Blatt rückt über sie und gleitet zurück, wenn sie zugeht', () => {
    const A = ready(),
      d = A.dlg,
      vv = A.ctx.visualViewport;
    d.innerHTML = '<h3>Hausaufgabe eintragen</h3><div class=dbody><textarea></textarea></div>';
    A.run('Sheet.open()');
    A.tick(1000);
    let k = A.anims.length;
    vv.height = 460; // Tastatur 340 px hoch
    vv.on.resize();
    assert.strictEqual(d.style.getPropertyValue('--kb'), '340px');
    assert.strictEqual(d.style.getPropertyValue('--vh'), '460px');
    let a = fresh(A, k).filter((x) => x.effect.target === d);
    assert.strictEqual(a.length, 1);
    assert.deepStrictEqual(kf(a[0]).map((x) => x.transform), ['translateY(340px)', 'none'], 'gleitet von der alten Stelle hinauf');
    // mit zwei Fingern vergrößert: kein Anheben (der sichtbare Teil schrumpft auch beim Zoomen)
    vv.scale = 2;
    vv.height = 400;
    vv.on.resize();
    assert.strictEqual(d.style.getPropertyValue('--kb'), '');
    vv.scale = 1;
    vv.height = 460;
    vv.on.resize();
    assert.strictEqual(d.style.getPropertyValue('--kb'), '340px');
    // Seite von iOS verschoben (offsetTop): zählt mit
    vv.height = 460;
    vv.offsetTop = 40;
    vv.on.scroll();
    assert.strictEqual(d.style.getPropertyValue('--kb'), '300px');
    // Tastatur zu: zurück nach unten
    k = A.anims.length;
    vv.height = 800;
    vv.offsetTop = 0;
    vv.on.resize();
    assert.strictEqual(d.style.getPropertyValue('--kb'), '');
    assert.deepStrictEqual(kf(fresh(A, k).find((x) => x.effect.target === d)).map((x) => x.transform), ['translateY(-300px)', 'none']);
    // iPad/Mac: nichts verschieben; geschlossen: aufgeräumt
    vv.height = 460;
    A.env.big = true;
    vv.on.resize();
    assert.strictEqual(d.style.getPropertyValue('--kb'), '');
    A.env.big = false;
    vv.on.resize();
    A.run('Sheet.close()');
    A.tick(1000);
    assert.strictEqual(d.style.getPropertyValue('--kb'), '');
    assert.strictEqual(d.style.getPropertyValue('--vh'), '');
  });

  await t('„Bewegung reduzieren“: nur Überblenden, nichts gleitet, alles geht trotzdem', () => {
    const A = ready({ reduce: true }),
      d = A.dlg;
    A.run('tab = 2; render()');
    A.ctx.__b = A.app.querySelector('.tabs [data-t="ab"]');
    A.run('tab = "ab"; Motion.tap(__b, render)'); // wie events.js
    A.frame();
    A.tick(0);
    assert.ok(A.app.querySelector('.tabs .on').getAttribute('data-t') == 'ab');
    d.innerHTML = '<h3>Menü</h3>';
    A.run('Sheet.open(); Sheet.close()');
    A.tick(1000);
    assert.strictEqual(d.open, false);
    assert.ok(A.anims.length > 0);
    assert.ok(A.anims.every((a) => props(a).join() == 'opacity'), A.anims.map((a) => props(a).join()).join(' | '));
  });

  await t('Fehlertolerant: wenn Bewegung scheitert, zeichnet die App trotzdem und Fenster gehen auf und zu', () => {
    const A = ready(),
      d = A.dlg;
    A.env.broken = true;
    A.run('tab = 2; render()');
    assert.ok(A.app.querySelector('.ql'), 'Halbjahr gezeichnet');
    A.ctx.__b = A.app.querySelector('.tabs [data-t="ab"]');
    A.run('tab = "ab"; Motion.tap(__b, render)'); // wie events.js
    A.frame();
    A.tick(0);
    assert.ok(A.app.querySelector('.zb, .fh'), 'Abitur gezeichnet');
    d.innerHTML = '<h3>Menü</h3>';
    A.run('Sheet.open()');
    assert.ok(d.open);
    A.run('Sheet.close()');
    A.tick(50);
    assert.strictEqual(d.open, false);
    A.run('Motion.replay(); Motion.glide(null)');
    // ohne Vorlage (template) im Browser: Neuzeichnen per innerHTML
    A.env.broken = false;
    A.ctx.document.createElement = () => {
      throw new Error('kein DOM');
    };
    A.run('tab = "ov"; render()');
    assert.match(A.app.innerHTML, /class="g hero"/);
  });

  await t('Durchsicht: in motion.js, sheet.js und motion.css bewegen sich nur transform und opacity', () => {
    for (const f of ['motion.js', 'sheet.js']) {
      const s = src(f);
      for (const m of s.matchAll(/\.animate\(\s*(\[[^\]]*\]|[a-z]+)/g)) assert.ok(!/(width|height|left|top|color|margin|stroke|clip|shadow)\s*:/.test(m[1]), f + ': ' + m[1]);
    }
    const c = src('motion.css') + src('chart.css') + src('style.css') + src('untis.css');
    // jede @keyframes-Regel bis zu ihrer schließenden Klammer
    for (const m of c.matchAll(/@keyframes\s+([\w-]+)\s*\{/g)) {
      let i = m.index + m[0].length,
        depth = 1;
      const from = i;
      while (depth && i < c.length) depth += c[i] == '{' ? 1 : c[i] == '}' ? -1 : 0, i++;
      const body = c.slice(from, i - 1).replace(/\/\*[\s\S]*?\*\//g, ''),
        ps = [...body.matchAll(/([a-z-]+)\s*:/g)].map((x) => x[1]);
      assert.ok(ps.length && ps.every((p) => p == 'transform' || p == 'opacity'), m[1] + ': ' + ps.join());
    }
    assert.doesNotMatch(src('chart.css'), /stroke-dashoffset/);
    assert.doesNotMatch(src('motion.js'), /color: off|width: a\.w/);
    // Fenster schließen nur noch über sheet.js
    for (const f of ['dialogs.js', 'untis-ui.js', 'events.js', 'cloud.js']) assert.doesNotMatch(src(f), /showModal\(|\$\('#dlg'\)\.close\(|dlg\(\)\.close\(|\bd\.close\(/, f);
    const html = src('index.html');
    assert.ok(html.indexOf('src="motion.js') < html.indexOf('src="sheet.js') && html.indexOf('src="sheet.js') < html.indexOf('src="untis.js'));
  });

  console.log(`\n${n} Prüfungen bestanden`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

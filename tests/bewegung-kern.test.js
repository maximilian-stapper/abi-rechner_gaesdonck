// Bewegung, Kern (motion.js): node tests/bewegung-kern.test.js
// - Federn: motion.css enthält genau die Werte aus tools/springs.mjs, Motion.spring rechnet dieselbe Feder
// - Neuzeichnen: Kopfzeile, Tabs und Halbjahr-Umschalter bleiben dieselben Elemente, nur der Inhalt wird neu gebaut
// - Ansichtswechsel: Inhalt gleitet in Wechselrichtung, Bereichswechsel steigt auf, nur sichtbare Kästen, höchstens vier
//   gestaffelt; bloßes Neuzeichnen bewegt nichts
// - „Bewegung reduzieren“: nur Überblenden; fehlertolerant: kaputte Animationen stören nichts
// - Durchsicht: Bewegt werden überall nur transform und opacity; Teile laden in der richtigen Reihenfolge
const assert = require('assert'),
  { go, src, root, path, vars, boot, ready, kf, props, fresh, MOTION } = require('./bewegung-hilfe');

go(async (t) => {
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


  await t('Teile: melden sich an und laufen in Ladereihenfolge; ein kaputtes Teil stört die anderen nicht', () => {
    const A = ready();
    A.run('__log = []; Motion.use("kaputt", () => { throw new Error("x") }); Motion.use("wirft", () => ({ show() { throw new Error("y") }, tap() { throw new Error("z") } })); Motion.use("merkt", () => ({ show: (app, s) => __log.push(s.key + (s.fresh ? "+" : "")) }))');
    A.run('tab = 2; render(); render()');
    assert.deepStrictEqual([...A.ctx.__log], ['a:2+', 'a:2']);
    assert.ok(A.app.querySelector('.tabs .glide'), 'Pille trotzdem da');
    A.ctx.__b = A.app.querySelector('.tabs [data-t="ab"]');
    A.run('tab = "ab"; Motion.tap(__b, render)');
    A.frame();
    A.tick(0);
    assert.deepStrictEqual([...A.ctx.__log], ['a:2+', 'a:2', 'a:ab+']);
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

  await t('Durchsicht: in motion*.js, sheet.js und motion.css bewegen sich nur transform und opacity', () => {
    assert.deepStrictEqual(MOTION.slice(0, 2), ['motion.js', 'motion-pille.js'], 'Kern zuerst, dann die Pille');
    assert.ok(MOTION.length >= 5, MOTION.join());
    for (const f of [...MOTION, 'sheet.js']) {
      const s = src(f);
      for (const m of s.matchAll(/\.animate\(\s*(\[[^\]]*\]|[a-z]+)/g)) assert.ok(!/(width|height|left|top|color|margin|stroke|clip|shadow)\s*:/.test(m[1]), f + ': ' + m[1]);
    }
    const c = [...src('index.html').matchAll(/href="([\w-]+\.css)/g)].map((m) => src(m[1])).join('\n'); // alle eigenen CSS-Dateien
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
    for (const f of MOTION) assert.doesNotMatch(src(f), /color: off|width: a\.w/, f);
    // Fenster schließen nur noch über sheet.js
    for (const f of ['dialogs.js', ...[...src('index.html').matchAll(/src="(untis-ui[\w-]*\.js)/g)].map((m) => m[1]), 'events.js', 'cloud.js']) assert.doesNotMatch(src(f), /showModal\(|\$\('#dlg'\)\.close\(|dlg\(\)\.close\(|\bd\.close\(/, f);
    const html = src('index.html');
    const at = (f) => html.indexOf('src="' + f);
    assert.ok(at('motion.js') < at('sheet.js') && at('sheet.js') < at('untis.js'));
    // alle Teile direkt nach dem Kern, vor sheet.js; jede Datei gibt es wirklich
    for (const f of MOTION) assert.ok(at(f) >= at('motion.js') && at(f) < at('sheet.js') && src(f).length > 0, f);
  });
});

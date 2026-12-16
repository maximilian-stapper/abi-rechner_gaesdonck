// Bewegung, Zahlen und Notenskala (motion-zahl.js, motion-skala.js): node tests/bewegung-zahl.test.js
// - Hochrechnung rollt nach Bedeutung (besser steigt, schlechter fällt), ▲/▼ gleitet aus der Zahl und verblasst,
//   Balken wächst per scaleX; erst wenn das Fenster zu ist
// - Notenskala: gewählter Knopf poppt, Wert gleitet herein, Vorschau rollt; reduziert nur Überblenden
const assert = require('assert'),
  { go, ready, kf, props } = require('./bewegung-hilfe');

const tf = (a) => kf(a).map((k) => k.transform);
const of = (A, el) => A.anims.filter((a) => a.effect.target === el);

go(async (t) => {
  await t('Hochrechnung: besser steigt von unten, ▲ gleitet aus der Zahl und verblasst, Balken wächst', () => {
    const A = ready();
    A.run('st.g["de.1"] = { f: 15 }; render()'); // mehr Punkte, eine Endnote mehr
    const num = () => A.app.querySelector('.roll').children.find((c) => c.tagName == 'SPAN' && !/roll-old|dl/.test(c.className)),
      n = num(),
      old = A.app.querySelector('.roll-old');
    assert.ok(old, 'alte Zahl als Kopie');
    assert.deepStrictEqual(tf(of(A, n)[0]), ['translateY(35%)', 'none']);
    assert.deepStrictEqual(tf(of(A, old)[0]), ['none', 'translateY(-35%)']);
    assert.strictEqual(of(A, n)[0].o.easing, A.run('Motion.ease("soft").easing'));
    const dl = A.app.querySelector('.dl'),
      [inn, out] = of(A, dl);
    assert.deepStrictEqual(tf(inn), ['translateX(-14px)', 'none']);
    assert.deepStrictEqual(kf(out).map((k) => k.opacity), [1, 0]);
    assert.ok(out.o.delay >= 1000 && out.o.fill == 'forwards');
    const bar = A.app.querySelector('.prog i');
    assert.ok(!bar.hasAttribute('data-was'), 'Merker weg');
    // schlechter: fällt von oben
    A.anims.length = 0;
    A.run('st.g["de.1"] = { f: 2 }; render()');
    assert.deepStrictEqual(tf(of(A, num())[0]), ['translateY(-35%)', 'none']);
    assert.ok(A.anims.every((a) => props(a).every((p) => p == 'transform' || p == 'opacity')));
  });

  await t('Balken: vom alten Anteil zum neuen, nur scaleX', () => {
    const A = ready(),
      p = A.ctx.document.createElement('div'),
      i = A.ctx.document.createElement('i');
    p.className = 'prog';
    i.setAttribute('data-was', '25');
    i.style.width = '50%';
    p.appendChild(i);
    A.app.appendChild(p);
    A.run('Motion.run("zahl", document.querySelector("#app"))');
    assert.deepStrictEqual(tf(of(A, i)[0]), ['scaleX(0.5)', 'none']);
    assert.strictEqual(i.style.transformOrigin, 'left');
  });

  await t('Hochrechnung hinter dem Fenster: rollt erst, wenn es zu ist', () => {
    const A = ready();
    A.run('edit("de.1"); pick(15); saveEdit("de.1")'); // speichert, zeichnet, Fenster geht zu
    assert.ok(!A.app.querySelector('.roll-old'), 'noch nicht');
    assert.strictEqual(A.app.querySelector('.dl').style.opacity, '0', '▲ wartet');
    A.tick(1000); // Fenster zu (close)
    assert.strictEqual(A.dlg.open, false);
    assert.ok(A.app.querySelector('.roll-old'), 'jetzt');
    assert.strictEqual(A.app.querySelector('.dl').style.opacity, '');
  });

  await t('Notenskala: Knopf poppt, Wert gleitet nach Bedeutung herein, Vorschau rollt', () => {
    const A = ready();
    A.run('edit("ma.1"); pick(8)');
    A.anims.length = 0;
    A.run('pick(12)');
    const sel = A.dlg.querySelector('.pc.sel'),
      f = A.dlg.querySelector('.sc.on');
    assert.deepStrictEqual(tf(of(A, sel)[0]), ['scale(0.86)', 'none']);
    assert.strictEqual(of(A, sel)[0].o.easing, A.run('Motion.ease("pop").easing'));
    assert.deepStrictEqual(tf(of(A, f.children[0])[0]), ['translateY(40%)', 'none'], 'besser: von unten');
    // Vorschau: geänderte Werte rollen (alte Zahl als Kopie daneben; die Lage prüft der Browser)
    const b = A.dlg.querySelector('.dh b[data-n=kn]'),
      cp = A.dlg.querySelector('.dh .roll-old');
    assert.ok(cp && cp.tagName == 'B', 'Kopie wie das Original');
    assert.deepStrictEqual(tf(of(A, b)[0]), ['translateY(35%)', 'none']);
    A.anims.length = 0;
    A.run('pick(3)');
    assert.deepStrictEqual(tf(of(A, A.dlg.querySelector('.sc.on').children[0])[0]), ['translateY(-40%)', 'none'], 'schlechter: von oben');
    assert.strictEqual(of(A, A.dlg.querySelector('.dh b[data-n=kn]'))[0].kf[0].transform, 'translateY(-35%)');
  });

  await t('Reduziert: Zahlen und Skala nur überblenden', () => {
    const A = ready({ reduce: true });
    A.run('st.g["de.1"] = { f: 15 }; render(); edit("ma.1"); pick(8); pick(12)');
    assert.ok(A.anims.length && A.anims.every((a) => props(a).join() == 'opacity'), A.anims.map((a) => props(a).join()).join(' | '));
  });
});

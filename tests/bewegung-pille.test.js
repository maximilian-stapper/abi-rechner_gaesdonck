// Bewegung, Pille der Umschalter (motion-pille.js): node tests/bewegung-pille.test.js
// - Tipp markiert sofort, drei Teile gleiten nur per transform und passen in jedem Bild aneinander; gezeichnet wird
//   erst nach dem nächsten Bild
const assert = require('assert'),
  { go, src, root, path, vars, boot, ready, kf, props, fresh } = require('./bewegung-hilfe');

go(async (t) => {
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
});

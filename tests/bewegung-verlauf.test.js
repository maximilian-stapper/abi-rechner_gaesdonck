// Bewegung, Verlauf (motion-verlauf.js): node tests/bewegung-verlauf.test.js
// - zeichnet sich beim ersten Zeigen und bei Änderung (nur das neue Stück), sonst nicht
const assert = require('assert'),
  { go, src, root, path, vars, boot, ready, kf, props, fresh } = require('./bewegung-hilfe');

go(async (t) => {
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
});

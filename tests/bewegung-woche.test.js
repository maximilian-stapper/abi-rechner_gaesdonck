// Bewegung beim Wochenwechsel im Stundenplan (motion-woche.js): node tests/bewegung-woche.test.js
// - eine Woche vor/zurück: Raster gleitet 20 px aus der Wechselrichtung herein und blendet ein (Feder snappy)
// - größerer Sprung („Heute“ von weit weg): nur Blende; reduziert: immer nur kurze Blende
// - gleiche Woche neu gezeichnet oder neue Ansicht: das Raster selbst bewegt sich nicht
const assert = require('assert'),
  { go, ready, kf, props } = require('./bewegung-hilfe');

// Untis-Tab mit Wochenraster zur Woche k zeigen
function plan(A, k) {
  A.ctx.UntisUI.view = () => `<div class=g id=un-plan><div class=un-nav>KW</div><div data-swap=un-week data-key=${k}>Raster</div></div>`;
  A.run('tab = "un"; render()');
}
const grid = (A) => A.app.querySelector('[data-swap]'),
  on = (A) => A.anims.filter((a) => a.effect.target === grid(A));

go(async (t) => {
  await t('Nächste Woche: Raster kommt von rechts, vorige von links (snappy)', () => {
    const A = ready();
    plan(A, '2026-12-14');
    A.anims.length = 0;
    plan(A, '2026-12-21');
    let a = on(A);
    assert.strictEqual(a.length, 1);
    assert.deepStrictEqual(kf(a[0]).map((k) => k.transform), ['translateX(20px)', 'none']);
    assert.deepStrictEqual(kf(a[0]).map((k) => k.opacity), [0, 1]);
    assert.strictEqual(a[0].o.easing, A.run('Motion.ease("snappy").easing'));
    A.anims.length = 0;
    plan(A, '2026-12-14');
    a = on(A);
    assert.deepStrictEqual(kf(a[0]).map((k) => k.transform), ['translateX(-20px)', 'none']);
  });

  await t('„Heute“ von weit weg: nur Blende, kein Gleiten', () => {
    const A = ready();
    plan(A, '2026-12-14');
    A.anims.length = 0;
    plan(A, '2027-01-25');
    const a = on(A);
    assert.strictEqual(a.length, 1);
    assert.deepStrictEqual(props(a[0]), ['opacity']);
  });

  await t('Gleiche Woche neu gezeichnet: keine Bewegung; neue Ansicht: Raster bleibt still', () => {
    const A = ready();
    plan(A, '2026-12-14');
    assert.strictEqual(on(A).length, 0, 'beim Bereichswechsel gleitet nur der ganze Inhalt');
    A.anims.length = 0;
    plan(A, '2026-12-14');
    assert.strictEqual(A.anims.length, 0);
  });

  await t('Reduziert: auch eine Woche weiter nur kurze Blende', () => {
    const A = ready({ reduce: true });
    plan(A, '2026-12-14');
    A.anims.length = 0;
    plan(A, '2026-12-21');
    const a = on(A);
    assert.deepStrictEqual(props(a[0]), ['opacity']);
    assert.ok(a[0].o.duration <= 200);
  });

  await t('Fehlertolerant: animate() wirft → App zeichnet trotzdem', () => {
    const A = ready();
    plan(A, '2026-12-14');
    A.env.broken = true;
    plan(A, '2026-12-21');
    assert.strictEqual(grid(A).dataset.key, '2026-12-21');
  });
});

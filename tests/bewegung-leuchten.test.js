// Zielwoche leuchtet nach dem KW-Sprung aus dem Klausuren-Tab kurz auf (motion-leuchten.js):
//   node tests/bewegung-leuchten.test.js
// - Fläche .m-glow über dem Raster blendet nur per opacity auf und ab und verschwindet danach
// - zweiter Sprung fängt neu an; ohne Ziel passiert nichts; auch bei „Bewegung reduzieren“ (reine Blende)
// - untis-ui.js ruft es im Sprung kpWeek auf
const assert = require('assert'),
  { go, src, ready, props } = require('./bewegung-hilfe');

function plan(A) {
  A.ctx.UntisUI.view = () => `<div class=g id=un-plan><div data-swap=un-week data-key=2026-12-14>Raster</div></div>`;
  A.run('tab = "un"; render()');
  A.anims.length = 0;
  return A.app.querySelector('[data-swap]');
}
const glows = (el) => el.children.filter((c) => c.classList.contains('m-glow'));

go(async (t) => {
  await t('Sprung: Fläche über dem Raster blendet auf und ab, danach weg', () => {
    const A = ready(),
      g = plan(A);
    A.run('Motion.run("leuchten", document.getElementById("un-plan"))');
    assert.strictEqual(glows(g).length, 1);
    const a = A.anims.find((x) => x.effect.target === glows(g)[0]);
    assert.deepStrictEqual(props(a), ['opacity']);
    assert.ok(a.o.delay > 0, 'erst nach dem Hereinkommen der Ansicht');
    a.finish();
    assert.strictEqual(glows(g).length, 0);
  });

  await t('Zweiter Sprung kurz danach: nur eine Fläche; ohne Ziel nichts', () => {
    const A = ready(),
      g = plan(A);
    A.run('Motion.run("leuchten", document.getElementById("un-plan")); Motion.run("leuchten", document.getElementById("un-plan"))');
    assert.strictEqual(glows(g).length, 1);
    A.anims.length = 0;
    A.run('Motion.run("leuchten", null)');
    assert.strictEqual(A.anims.length, 0);
  });

  await t('Reduziert: leuchtet trotzdem (nur Blende)', () => {
    const A = ready({ reduce: true }),
      g = plan(A);
    A.run('Motion.run("leuchten", document.getElementById("un-plan"))');
    assert.strictEqual(glows(g).length, 1);
  });

  await t('Fehlertolerant und angeschlossen: animate() wirft → kein Fehler; kpWeek ruft es auf', () => {
    const A = ready(),
      g = plan(A);
    A.env.broken = true;
    A.run('Motion.run("leuchten", document.getElementById("un-plan"))');
    assert.ok(g);
    assert.match([...src('index.html').matchAll(/src="(untis-ui[\w-]*\.js)/g)].map((m) => src(m[1])).join('\n') /* alle Teile von untis-ui */, /function kpWeek[\s\S]{0,400}Motion\.run\('leuchten', el\)/);
    assert.match(src('motion.css'), /\.m-glow\s*\{[^}]*pointer-events: none/);
  });
});

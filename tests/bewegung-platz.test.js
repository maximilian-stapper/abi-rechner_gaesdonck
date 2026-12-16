// Bewegung, Nachrutschen und Meldungen (motion-platz.js, motion-meldung.js, Knöpfe in motion.css):
//   node tests/bewegung-platz.test.js
// - Aufklappen/Entfernen: der Inhalt darunter gleitet von der alten Stelle an die neue (nur translateY), auch nach
//   Neuzeichnen; reduziert springt er
// - Meldungen: neue gleiten 8 px von oben herein, gleiche beim Neuzeichnen nicht; Schließen lässt nachrutschen
// - Knöpfe: Drücken schnell, Loslassen mit Feder snappy
const assert = require('assert'),
  { go, src, ready, kf, props } = require('./bewegung-hilfe');

const tf = (a) => kf(a).map((k) => k.transform);
const of = (A, el) => A.anims.filter((a) => a.effect.target === el);
const msg = '<div class="un-msg ok" id=cb-info role=status><span>Gesichert</span></div>';

go(async (t) => {
  await t('Aufklappen: Kästen darunter gleiten von der alten Stelle an die neue', () => {
    const A = ready(),
      [c, n1, n2] = A.app.children.filter((x) => /\bg\b/.test(x.className)).slice(0, 3);
    c._rect = { top: 100, height: 60, left: 0, width: 375 };
    n1._rect = { top: 170, height: 100, left: 0, width: 375 };
    n2._rect = { top: 280, height: 100, left: 0, width: 375 };
    A.run('Motion.run("platz", __c = null)'); // ohne Element: nichts
    A.ctx.__c = c;
    A.run('Motion.run("platz", __c)');
    assert.strictEqual(A.anims.length, 0, 'erst im nächsten Bild');
    c._rect = { top: 100, height: 260, left: 0, width: 375 }; // aufgeklappt: 200 px höher
    n1._rect = { top: 370, height: 100, left: 0, width: 375 };
    n2._rect = { top: 480, height: 100, left: 0, width: 375 };
    A.frame();
    assert.deepStrictEqual(tf(of(A, n1)[0]), ['translateY(-200px)', 'none']);
    assert.deepStrictEqual(tf(of(A, n2)[0]), ['translateY(-200px)', 'none']);
    assert.strictEqual(of(A, n1)[0].o.easing, A.run('Motion.ease("snappy").easing'));
    assert.ok(A.anims.every((a) => props(a).join() == 'transform'));
  });

  await t('Meldung: neue gleitet herein und schiebt den Inhalt weich, gleiche beim Neuzeichnen nicht', () => {
    const A = ready();
    A.ctx.Cloud.hint = () => msg;
    A.run('render()');
    const m = A.app.querySelector('.un-msg'),
      next = m.nextElementSibling;
    assert.deepStrictEqual(tf(of(A, m)[0]), ['translateY(-8px)', 'none']);
    assert.deepStrictEqual(tf(of(A, next)[0]), ['translateY(-150px)', 'none'], 'Inhalt darunter kommt von oben');
    A.anims.length = 0;
    A.run('render()');
    assert.strictEqual(A.anims.length, 0, 'bloßes Neuzeichnen bewegt nichts');
  });

  await t('Meldung schließen: Inhalt darunter rückt nach, auch wenn neu gezeichnet wird', () => {
    const A = ready();
    A.ctx.Cloud.hint = () => msg;
    A.run('render()');
    A.anims.length = 0;
    A.run('Motion.run("meldung", document.querySelector("#cb-info"))');
    A.ctx.Cloud.hint = () => '';
    A.run('render()'); // wie untis-ui.js: msg = null; render()
    A.frame();
    const first = A.app.children.filter((x) => !/\b(top|tabs)\b/.test(x.className))[0];
    assert.deepStrictEqual(tf(of(A, first)[0]), ['translateY(150px)', 'none']);
  });

  await t('Reduziert: Meldung blendet nur, nichts rutscht', () => {
    const A = ready({ reduce: true });
    A.ctx.Cloud.hint = () => msg;
    A.run('render()');
    assert.ok(A.anims.length && A.anims.every((a) => props(a).join() == 'opacity'), A.anims.map((a) => props(a).join()).join(' | '));
  });

  await t('Aufrufer und Knöpfe: Zulassung, Wunschnote, ✕ und Sicherung lassen nachrutschen; Loslassen federt', () => {
    const ev = src('events.js'),
      ui = [...src('index.html').matchAll(/src="(untis-ui[\w-]*\.js)/g)].map((m) => src(m[1])).join('\n') /* alle Teile von untis-ui */,
      cl = ['cloud-krypto.js', 'cloud-dialog.js', 'cloud.js'].map(src).join('\n'), // alle Teile von Cloud
      css = src('motion.css');
    assert.match(ev, /Motion\.run\('platz', c\);[^\n]*\n\s*c\.classList\.toggle\('open', ckOpen\)/, 'vor dem Umschalten');
    assert.match(ev, /Motion\.run\('platz', b\);\s*b\.classList\.toggle\('open', zbOpen\)/);
    assert.match(ui, /Motion\.run\('meldung', t\.closest\('\.un-msg'\)\);[^\n]*\n\s*msg = null;/);
    assert.equal((cl.match(/Motion\.run\('meldung', el\);[^\n]*\n\s*el\.remove\(\);/g) || []).length, 2);
    assert.match(css, /transform var\(--spring-snappy-t\) var\(--spring-snappy\),\s*background-color/);
    assert.match(css, /:active \{\s*transition-duration: 0\.08s/);
  });
});

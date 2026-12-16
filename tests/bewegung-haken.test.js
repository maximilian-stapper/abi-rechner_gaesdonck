// Bewegung, Abhaken einer Hausaufgabe (motion-haken.js): node tests/bewegung-haken.test.js
// - abgehakt: Füllung wächst mit pop, Haken zeichnet sich (Fenster + Gegenlauf, gedreht), Linie wächst, Zeile blasser
// - zurück: umgekehrt; reduziert: nur Überblenden; im Fenster wird die Zeile im Fenster bewegt; fehlertolerant
// - untis-ui.js: abgehakte Zeilen bleiben an ihrem Platz (kept), bis Untis neu geöffnet wird
const assert = require('assert'),
  { go, src, ready, kf, props } = require('./bewegung-hilfe');

const row = (on) =>
  `<div class="un-hw${on ? ' dn' : ''}" style="--h:200"><button type=button class=uchk data-u=chk data-id="a1" aria-pressed="${on}"><i></i><i><i></i></i></button><div class=un-hb><div class=t>Aufgabe S. 12</div></div></div>`;

// Zeile in #app (und auf Wunsch im Fenster); ein Tipp zeichnet sie neu wie untis-ui.js (im Aufsteigen)
function setup(o, inDlg) {
  const A = ready(o);
  A.app.innerHTML = `<div class=g id=hw>${row(false)}</div>`;
  if (inDlg) A.dlg.innerHTML = `<div class=dbody id=dhw>${row(false)}</div>`;
  A.document.addEventListener('click', (e) => {
    const b = e.target.closest('.uchk');
    if (!b) return;
    const on = b.getAttribute('aria-pressed') != 'true';
    A.app.querySelector('#hw').innerHTML = row(on);
    if (inDlg) A.dlg.querySelector('#dhw').innerHTML = row(on);
  });
  A.anims.length = 0;
  return A;
}
const tap = (A, root = A.app) => {
  A.click(root.querySelector('.uchk'));
  A.frame();
};
// Animationen eines Elements; Teile des Kreises: Füllung, Fenster des Hakens, Haken
const on = (A, el) => A.anims.filter((a) => a.effect.target === el),
  parts = (A) => {
    const b = A.app.querySelector('.uchk');
    return { fill: b.children[0], win: b.children[1], mark: b.children[1].firstElementChild, row: b.parentElement };
  };

go(async (t) => {
  await t('Abhaken: Füllung poppt, Haken zeichnet sich von links, Linie wächst, Zeile wird blasser', () => {
    const A = setup();
    tap(A);
    assert.ok(A.anims.length >= 5, A.anims.length);
    assert.ok(A.anims.every((a) => props(a).every((p) => p == 'transform' || p == 'opacity')), A.anims.map((a) => props(a).join()).join(' | '));
    const P = parts(A),
      [fill] = on(A, P.fill);
    assert.deepStrictEqual(kf(fill).map((k) => k.transform), ['scale(0)', 'none']);
    assert.strictEqual(fill.o.easing, A.run('Motion.ease("pop").easing'), 'Feder pop');
    // Haken: Fenster von links, Haken gegenläufig gleich weit (in px), behält seine Drehung; erst nach der Füllung
    const [win] = on(A, P.win),
      [mark] = on(A, P.mark);
    assert.deepStrictEqual(kf(win).map((k) => k.transform), ['translateX(-100%)', 'none']);
    assert.match(kf(mark)[0].transform, /^translateX\(\d+px\) rotate\(45deg\)$/);
    assert.strictEqual(kf(mark)[1].transform, 'rotate(45deg)');
    assert.ok(win.o.delay > 0 && win.o.fill == 'backwards');
    // Linie: Kopie im Fenster über .t, echte Linie solange aus; am Ende weg und echte Linie wieder an
    const t = A.app.querySelector('.t'),
      l = t.querySelector('.hk-l');
    assert.ok(l, 'Kopie mit Linie');
    assert.strictEqual(t.style.textDecorationLine, 'none');
    const [lw] = on(A, l);
    assert.deepStrictEqual(kf(lw).map((k) => k.transform), ['translateX(-100%)', 'none']);
    lw.finish();
    A.anims.filter((a) => a.effect.target === l.firstChild).forEach((a) => a.finish());
    assert.ok(!t.querySelector('.hk-l'), 'Kopie entfernt');
    assert.strictEqual(t.style.textDecorationLine, '');
    // Zeile wird blasser (CSS .dn: 0,55), ohne fill: endet im CSS-Wert
    const [r] = on(A, P.row);
    assert.deepStrictEqual(kf(r).map((k) => k.opacity), [1, 0.55]);
    assert.ok(!r.o.fill || r.o.fill == 'none');
  });

  await t('Zurück: Füllung schrumpft, Haken und Linie ziehen sich zurück, Zeile wird kräftig', () => {
    const A = setup();
    tap(A);
    A.anims.length = 0;
    tap(A);
    const P = parts(A),
      [fill] = on(A, P.fill),
      [win] = on(A, P.win),
      [lw] = on(A, A.app.querySelector('.hk-l')),
      [r] = on(A, P.row);
    assert.deepStrictEqual(kf(fill).map((k) => k.transform), ['none', 'scale(0)']);
    // die Ebenen sind offen per CSS durchsichtig: der Rückweg muss sie selbst zeigen, danach übernimmt CSS
    assert.deepStrictEqual(kf(fill).map((k) => k.opacity), [1, 1]);
    assert.deepStrictEqual(kf(win).map((k) => k.opacity), [1, 1]);
    assert.strictEqual(fill.o.fill, 'none');
    assert.strictEqual(win.o.fill, 'none');
    assert.strictEqual(lw.o.fill, 'forwards', 'Linie bleibt weg, bis die Kopie entfernt ist');
    assert.deepStrictEqual(kf(win).map((k) => k.transform), ['none', 'translateX(-100%)']);
    assert.deepStrictEqual(kf(lw).map((k) => k.transform), ['none', 'translateX(-100%)']);
    assert.deepStrictEqual(kf(r).map((k) => k.opacity), [0.55, 1]);
  });

  await t('Reduziert: nur Überblenden; im Fenster bewegt sich die Zeile im Fenster', () => {
    const A = setup({ reduce: true });
    tap(A);
    assert.ok(A.anims.length >= 2 && A.anims.every((a) => props(a).join() == 'opacity'), A.anims.map((a) => props(a).join()).join(' | '));
    const B = setup({}, true);
    tap(B, B.dlg);
    assert.ok(B.anims.length && B.anims.every((a) => a.effect.target.closest('dialog') === B.dlg), 'nur im Fenster');
  });

  await t('Fehlertolerant: scheitert die Bewegung, geht das Abhaken trotzdem', () => {
    const A = setup();
    A.env.broken = true;
    tap(A);
    assert.strictEqual(A.app.querySelector('.uchk').getAttribute('aria-pressed'), 'true');
  });

  await t('untis-ui.js: Abgehaktes bleibt an seinem Platz, bis Untis neu geöffnet wird', () => {
    const u = [...src('index.html').matchAll(/src="(untis-ui[\w-]*\.js)/g)].map((m) => src(m[1])).join('\n') /* alle Teile von untis-ui */;
    assert.match(u, /<button type=button class=uchk [^`]*><i><\/i><i><i><\/i><\/i><\/button>/);
    assert.match(u, /hw\.filter\(\(h\) => !wasDone\(h\)\)/, 'Übersicht: nach dem Stand vor dem Tipp');
    assert.match(u, /op = all\.filter\(\(h\) => !wasDone\(h\)\),\s*dn = all\.filter\(wasDone\)/, 'Fach-Blatt ebenso');
    assert.match(u, /if \(!kept\.has\(h\.id\)\) kept\.set\(h\.id, !!h\.done\);\s*U\.setDone/);
    assert.match(u, /tab = a == 'un' \? 'un' : 'kp';\s*kept\.clear\(\);/, 'neu öffnen räumt auf');
    assert.match(u, /hwAll = d\.v == '1';\s*kept\.clear\(\);/);
    assert.match(u, /> AUTO_AGAIN\) \{\s*kept\.clear\(\);/, 'nach längerer Pause aufräumen');
  });
});

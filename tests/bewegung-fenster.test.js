// Bewegung, Fenster (sheet.js): node tests/bewegung-fenster.test.js
// - öffnet, schließt wirklich (auch Escape, Hintergrund), wieder öffnen beim Schließen; iPad/Mac zentriert
// - geänderte Eingaben sind geschützt (Wegwischen, Escape, Tipp daneben), „Abbrechen“ schließt
const assert = require('assert'),
  { go, src, root, path, vars, boot, ready, kf, props, fresh } = require('./bewegung-hilfe');

go(async (t) => {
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
});

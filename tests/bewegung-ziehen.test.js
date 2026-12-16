// Bewegung, Fenster ziehen (sheet.js): node tests/bewegung-ziehen.test.js
// - Wegziehen folgt dem Finger, schließt ab einem Viertel oder schnell, federt sonst zurück; Scrollen hat Vorrang
// - Abdunklung hellt beim Ziehen mit auf; Tastatur: das Blatt rückt über sie und gleitet zurück
const assert = require('assert'),
  { go, src, root, path, vars, boot, ready, kf, props, fresh } = require('./bewegung-hilfe');

go(async (t) => {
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
});

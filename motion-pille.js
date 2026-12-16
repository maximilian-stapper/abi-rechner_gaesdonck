// motion-pille.js – Umrandung (Pille) der Umschalter; Teil von Motion (motion.js), lädt als erstes Teil direkt danach.
// Die Pille hinter dem aktiven Knopf (<i class=glide>) besteht aus drei Teilen: linke Kappe, Mitte, rechte Kappe. Beim
// Wechsel verschiebt sich das Ganze, die rechte Kappe rückt nach und die Mitte streckt sich (scaleX auf B px
// Grundbreite). So bleibt sie rund, auch zwischen verschieden breiten Knöpfen, und es bewegt sich nur transform
// (Breite und Höhe zu animieren ruckelte auf dem iPhone). Alle drei Teile laufen mit derselben Feder (snappy) und passen
// in jedem Bild genau aneinander. Deckende Teile (motion.css, mit color-mix): die Mitte reicht 1 px unter beide Kappen.
// Haken für Motion:
//   show(app, s)  nach dem Zeichnen: erst alle Umschalter in #app umstellen (.has-glide), dann Pillen setzen; gleiten,
//                 außer beim ersten Zeigen. Muss vor jedem Messen laufen: Das erste Messen berechnet die Stile aller,
//                 und ein Umschalter, der danach erst .has-glide bekommt, würde die Fläche seines aktiven Knopfs per
//                 CSS-Übergang ausblenden.
//   tap(btn)      Tipp (Motion.tap): Knopf sofort markieren (.on, aria-pressed), Pille losgleiten lassen
//   glide(el)     Motion.glide: Umschalter im Fenster nachziehen (untis-ui.js)
// Dazu: nach Drehen/Größenänderung alle Pillen neu setzen.
// Umschalter: .tabs, .seg, .un-tg, .hjs mit den Knöpfen direkt darin, der aktive hat .on. data-glide oder aria-label
// benennt einen Umschalter (welcher Knopf zuletzt aktiv war). Setzt .has-glide, --gh, --gr (Höhe, Radius) und die
// transform der drei Teile.
Motion.use('pille', ({ still, ease, safe, kids }) => {
  const SWITCH = '.tabs, .seg, .un-tg, .hjs',
    B = 100,
    O = typeof CSS != 'undefined' && !!CSS.supports && CSS.supports('color', 'color-mix(in srgb, #fff 10%, #000)') ? 1 : 0,
    last = new Map(), // Umschalter → { g, i }: welcher Knopf zuletzt aktiv war
    box = (b) => ({ l: b.offsetLeft, t: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight }),
    mx = (sx, tx, ty) => `matrix(${sx}, 0, 0, 1, ${tx}, ${ty})`;
  // Matrizen für das Ganze, die Mitte (scaleX) und die rechte Kappe
  const geo = (b) => {
    const r = Math.ceil(b.h / 2);
    return [mx(1, b.l, b.t), mx(Math.max(0, b.w - 2 * r + 2 * O) / B, r - O, 0), mx(1, Math.max(r, b.w - r), 0)];
  };
  function pill(g) {
    let ind = [...g.children].find((c) => c.classList.contains('glide'));
    if (!ind) {
      ind = document.createElement('i');
      ind.className = 'glide';
      ind.setAttribute('aria-hidden', 'true');
      ind.innerHTML = '<i></i><i></i><i></i>';
      g.prepend(ind);
    }
    return ind;
  }
  // bewegt werden das Ganze, die Mitte und die rechte Kappe (die linke Kappe sitzt fest am Anfang des Ganzen)
  const parts = (ind) => [ind, ind.children[1], ind.children[2]],
    stop = (ind) => parts(ind).forEach((p) => p.getAnimations().forEach((a) => a.cancel())),
    // wo die Teile gerade stehen, auch mitten in einer Bewegung
    now = (ind) => parts(ind).map((p) => getComputedStyle(p).transform);
  function put(ind, b) {
    ind.style.setProperty('--gh', b.h + 'px');
    ind.style.setProperty('--gr', Math.ceil(b.h / 2) + 'px');
    geo(b).forEach((m, k) => (parts(ind)[k].style.transform = m));
  }
  // Pille hinter den Knopf mit .on legen; go: von der bisherigen Stelle dorthin gleiten
  function place(g, go) {
    const btns = kids(g).filter((b) => b.tagName == 'BUTTON'),
      i = btns.findIndex((b) => b.classList.contains('on')),
      key = g.dataset.glide || g.getAttribute('aria-label') || g.classList[0];
    let ind = [...g.children].find((c) => c.classList.contains('glide'));
    if (i < 0) {
      // nichts gewählt: zurück zur gewöhnlichen Darstellung
      if (ind) ind.remove();
      g.classList.remove('has-glide');
      last.delete(key);
      return;
    }
    const had = !!ind;
    ind = pill(g);
    g.classList.add('has-glide'); // vor dem ersten Messen, sonst blendet die Fläche des aktiven Knopfs erst noch aus
    if (!btns[i].offsetWidth) return; // gerade nicht sichtbar, nichts zu messen
    const to = box(btns[i]),
      was = last.get(key);
    last.set(key, { g, i });
    let from = null;
    // gleiten nur, wenn derselbe Umschalter schon da war. Steht er noch (Kopfzeile, Tabs, Halbjahre), von der Stelle,
    // an der die Pille gerade ist (auch mitten in einer Bewegung); wurde er neu gebaut (#app, Inhalt), vom alten Knopf
    if (go && !still() && was && was.i != i && btns[was.i]) {
      const a = box(btns[was.i]);
      if (a.t != to.t) from = 'fade'; // umgebrochene Tabs auf sehr schmalen Handys: nicht quer durchs Bild, einblenden
      else if (had && was.g == g) from = now(ind);
      else if (was.g == g || $('#app').contains(g)) from = geo(a);
    }
    if (from || !go) stop(ind);
    put(ind, to);
    if (from == 'fade') ind.animate([{ opacity: 0 }, { opacity: 1 }], ease('snappy'));
    else if (from) {
      const o = ease('snappy');
      geo(to).forEach((m, k) => parts(ind)[k].animate([{ transform: from[k] }, { transform: m }], o));
    }
  }
  // Tipp auf einen Knopf eines Umschalters: sofort markieren und die Pille losgleiten lassen
  function mark(b) {
    const g = b.parentElement;
    if (!g || !g.matches(SWITCH)) return;
    kids(g).forEach((x) => {
      if (x.tagName != 'BUTTON') return;
      x.classList.toggle('on', x === b);
      if (x.hasAttribute('aria-pressed')) x.setAttribute('aria-pressed', x === b);
    });
    place(g, true);
  }

  // Bei geändertem Layout (Drehen, Fenstergröße) steht die Umrandung sonst an der falschen Stelle
  let raf;
  if (typeof addEventListener == 'function')
    addEventListener('resize', () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(safe(() => document.querySelectorAll(SWITCH).forEach((g) => place(g, false))));
    });

  return {
    show(app, s) {
      const groups = [...app.querySelectorAll(SWITCH)];
      groups.forEach((g) => g.classList.toggle('has-glide', kids(g).some((b) => b.tagName == 'BUTTON' && b.classList.contains('on'))));
      groups.forEach((g) => safe(place)(g, !s.first));
    },
    tap: mark,
    glide: (g) => place(g, true),
  };
});

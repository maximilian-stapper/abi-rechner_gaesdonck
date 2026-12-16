// motion-zahl.js – Zahlen wechseln weich (C2/C3 im Bewegungskonzept); Teil von Motion (motion.js). Kein Hochzählen.
// Ein Element mit data-was=alter Text rollt zum neuen Text: Der alte Wert (Kopie .roll-old, im Raster .roll an derselben
// Stelle, sonst absolut darüber) gleitet hinaus, der neue herein. Richtung nach Bedeutung: data-dir=dn (schlechter)
// fällt von oben, sonst (besser) steigt er von unten. Feder soft. Dazu in der Hochrechnung (views.js ov):
//   ▲/▼ (.dl neben der Zahl)   gleitet aus der Zahl heraus und verblasst nach 1,4 s (reduziert: bleibt stehen)
//   Balken (.prog > i[data-was]) wächst bzw. schrumpft vom alten Anteil (data-was in %) zum neuen, nur scaleX
// Haken für Motion:
//   show(app, s)  nach dem Zeichnen von #app: bei neuer Ansicht oder erster Anzeige nur die Merker entfernen. Ist ein
//                 Fenster offen (Note gespeichert, es geht gerade zu), erst rollen, wenn es zu ist (Ereignis close),
//                 sonst passierte es unsichtbar hinter der Abdunklung.
//   run(root)     sofort rollen (dialogs.js: Vorschau „Kursnote 10 → 11 · Abi 1,7 → 1,6“ im Fenster)
// Reduziert: nur Überblenden des neuen Werts.
Motion.use('zahl', ({ still, ease }) => {
  let wait = null; // wartet auf das Schließen des Fensters
  function roll(el, was, down) {
    const o = document.createElement(el.tagName),
      t = ease('soft'),
      y = down ? -35 : 35;
    if (getComputedStyle(el).display == 'inline') el.style.display = 'inline-block'; // sonst kein transform
    o.className = 'roll-old';
    o.setAttribute('aria-hidden', 'true');
    o.textContent = was;
    if (!el.parentElement.classList.contains('roll')) o.style.cssText = `position:absolute;left:${el.offsetLeft}px;top:${el.offsetTop}px;white-space:nowrap`;
    el.before(o);
    const a = o.animate([{ transform: 'none', opacity: 1 }, { transform: `translateY(${-y}%)`, opacity: 0 }], { ...t, fill: 'forwards' });
    a.onfinish = a.oncancel = () => o.remove();
    el.animate([{ transform: `translateY(${y}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], t);
  }
  // ▲/▼ neben der Zahl: aus der Zahl heraus, dann verblassen
  function hint(el) {
    const dl = el.parentElement.querySelector('.dl');
    if (!dl) return;
    dl.style.opacity = '';
    if (still()) return;
    dl.animate([{ opacity: 0, transform: 'translateX(-14px)' }, { opacity: 1, transform: 'none' }], ease('snappy'));
    dl.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, delay: 1400, easing: 'ease', fill: 'forwards' });
  }
  // Balken: vom alten Anteil zum neuen, nur scaleX (Breite steht schon auf dem neuen Wert)
  function bar(el, was) {
    const to = parseFloat(el.style.width),
      from = parseFloat(was);
    if (!(to > 0) || !(from >= 0) || from == to || still()) return;
    el.style.transformOrigin = 'left';
    el.animate([{ transform: `scaleX(${from / to})` }, { transform: 'none' }], ease('soft'));
  }
  function run(root) {
    root.querySelectorAll('[data-was]').forEach((el) => {
      const was = el.dataset.was;
      el.removeAttribute('data-was');
      if (el.parentElement.classList.contains('prog')) return bar(el, was);
      if (was === el.textContent) return;
      if (still()) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
      else roll(el, was, el.dataset.dir == 'dn');
      hint(el);
    });
  }
  return {
    show(app, s) {
      if (s.first || s.fresh) return app.querySelectorAll('[data-was]').forEach((el) => el.removeAttribute('data-was'));
      const d = document.getElementById('dlg');
      if (!d || !d.open) return run(app);
      app.querySelectorAll('.dl').forEach((x) => (x.style.opacity = '0')); // erst mit dem Rollen zeigen
      if (wait) return;
      wait = () => {
        wait = null;
        run(app);
      };
      d.addEventListener('close', () => wait && wait(), { once: true });
    },
    run,
  };
});

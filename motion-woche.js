// motion-woche.js – Inhalt, der innerhalb einer Ansicht wechselt (Woche im Stundenplan); Teil von Motion (motion.js).
// Ein Element mit data-swap=name und data-key=wert (untis-ui.js: data-swap=un-week, data-key=Wochenbeginn) blendet beim
// Wechsel des Werts kurz neu ein (opacity + leichtes scale). Nicht beim ersten Zeigen und nicht bei neuer Ansicht
// (dann gleitet ohnehin der ganze Inhalt herein); reduziert: gar nicht.
// Haken für Motion: show(app, s).
Motion.use('woche', ({ EASE, still }) => {
  const slots = new Map(); // data-swap → zuletzt gezeigter data-key
  function swap(app, quiet) {
    app.querySelectorAll('[data-swap]').forEach((el) => {
      const n = el.dataset.swap,
        k = el.dataset.key;
      if (!quiet && !still() && slots.has(n) && slots.get(n) != k)
        el.animate([{ opacity: 0, transform: 'scale(0.985)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: EASE });
      slots.set(n, k);
    });
  }
  return { show: (app, s) => swap(app, s.first || s.fresh) };
});

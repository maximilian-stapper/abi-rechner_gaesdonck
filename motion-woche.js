// motion-woche.js – Inhalt, der innerhalb einer Ansicht wechselt (Woche im Stundenplan); Teil von Motion (motion.js).
// Ein Element mit data-swap=name und data-key=wert (untis-ui.js: data-swap=un-week, data-key=Wochenbeginn als
// JJJJ-MM-TT) kommt beim Wechsel des Werts neu herein:
// - eine Woche vor oder zurück (‹ ›, auch „Heute“ aus der Nachbarwoche): gleitet 20 px aus der Wechselrichtung herein
//   und blendet ein (Feder snappy); spätere Woche = von rechts, frühere = von links
// - größerer Sprung („Heute“ von weiter weg) oder Wert ohne Datum: nur Blende
// - reduziert: immer nur kurze Blende
// Nicht beim ersten Zeigen und nicht bei neuer Ansicht (dann gleitet ohnehin der ganze Inhalt herein).
// Achtung: motion.css setzt position: relative auf jedes [data-swap] (Ankerpunkt für den Glanz, motion-leuchten.js).
// Haken für Motion: show(app, s).
Motion.use('woche', ({ EASE, ease, still }) => {
  const slots = new Map(), // data-swap → zuletzt gezeigter data-key
    days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5); // NaN ohne Datum
  // Weg in px: ±20 bei einer Woche Abstand, sonst 0 (nur Blende)
  const way = (was, k) => {
    const d = days(was, k);
    return Math.abs(d) <= 7 ? Math.sign(d) * 20 : 0;
  };
  function swap(app, quiet) {
    app.querySelectorAll('[data-swap]').forEach((el) => {
      const n = el.dataset.swap,
        k = el.dataset.key,
        was = slots.get(n);
      slots.set(n, k);
      if (quiet || was === undefined || was == k) return;
      const x = still() ? 0 : way(was, k);
      if (x) el.animate([{ opacity: 0, transform: `translateX(${x}px)` }, { opacity: 1, transform: 'none' }], ease('snappy'));
      else el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: still() ? 180 : 220, easing: still() ? 'ease-out' : EASE });
    });
  }
  return { show: (app, s) => swap(app, s.first || s.fresh) };
});

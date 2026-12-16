// motion-zahl.js – Hochrechnung in der Übersicht rollt zum neuen Wert; Teil von Motion (motion.js). Kein Hochzählen.
// Ein Element mit data-was=alter Text (views.js, in .roll) lässt den alten Wert nach oben weggleiten (Kopie .roll-old in
// derselben Rasterzelle, style.css .roll) und den neuen von unten hereingleiten, nur innerhalb derselben Ansicht.
// Bei neuer Ansicht oder erster Anzeige und bei „Bewegung reduzieren“ wird nur der Merker data-was entfernt.
// Haken für Motion: show(app, s).
Motion.use('zahl', ({ EASE, still }) => {
  function roll(app, quiet) {
    app.querySelectorAll('[data-was]').forEach((el) => {
      const was = el.dataset.was;
      el.removeAttribute('data-was');
      if (quiet || still() || was === el.textContent) return;
      const o = document.createElement('span'),
        t = { duration: 260, easing: EASE };
      o.className = 'roll-old';
      o.setAttribute('aria-hidden', 'true');
      o.textContent = was;
      el.before(o);
      o.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(-35%)', opacity: 0 }], t).onfinish = () => o.remove();
      el.animate([{ transform: 'translateY(35%)', opacity: 0 }, { transform: 'none', opacity: 1 }], t);
    });
  }
  return { show: (app, s) => roll(app, s.first || s.fresh) };
});

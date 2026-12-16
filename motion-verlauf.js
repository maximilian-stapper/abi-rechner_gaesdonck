// motion-verlauf.js – Verlauf (.trend, chart.js) zeichnet sich; Teil von Motion (motion.js). Nur transform.
// Die Linie „zeichnet“ sich von links nach rechts: Ein Fenster (.trend__plot, overflow: hidden) gleitet von links auf,
// der Inhalt darin (.trend__in) gleitet gleich weit gegenläufig und steht dadurch still (Feder soft); danach poppt der
// Endpunkt (.trend__pt, Feder pop). Nur transform, also flüssig, auch während die Karte selbst hereingleitet.
// Nur beim ersten Zeigen nach dem Start (replay) und wenn er sich geändert hat (data-key). Kam nur ein Punkt dazu
// (data-prev = voriger key), wächst nur das neue Stück ab data-p0 (Anteil der Breite). Reduziert: kurz einblenden.
// Haken für Motion: show(app, s) (die erste Ansicht liegt noch unter dem Lade-Logo, dann nichts), replay(app).
Motion.use('verlauf', ({ still, ease }) => {
  let seen = null; // zuletzt gezeigter Verlauf (data-key)
  function draw(t, part) {
    for (const p of t.querySelectorAll('.trend__plot')) {
      if (!p.offsetWidth) continue; // die gerade ausgeblendete Fassung (schmal bzw. breit)
      if (still()) {
        p.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' });
        continue;
      }
      const i = p.firstElementChild,
        o = ease('soft'),
        p0 = part ? Math.min(0.98, Math.max(0, +p.dataset.p0 || 0)) : 0,
        pt = i.querySelector('.trend__pt');
      p.animate([{ transform: `translateX(${(p0 - 1) * 100}%)` }, { transform: 'none' }], o);
      i.animate([{ transform: `translateX(${(1 - p0) * 100}%)` }, { transform: 'none' }], o);
      if (pt) pt.animate([{ transform: 'scale(0)' }, { transform: 'none' }], { ...ease('pop'), delay: Math.round(o.duration * (part ? 0.2 : 0.45)), fill: 'backwards' });
    }
  }
  return {
    show(app, s) {
      const t = app.querySelector('.trend[data-key]');
      if (!t || s.first) return; // die erste Ansicht liegt noch unter dem Lade-Logo: replay zeichnet ihn
      const k = t.dataset.key,
        was = seen;
      seen = k;
      if (k !== was) draw(t, was != null && was === t.dataset.prev);
    },
    replay(app) {
      const t = app.querySelector('.trend[data-key]');
      if (!t) return;
      seen = t.dataset.key;
      draw(t, false);
    },
  };
});

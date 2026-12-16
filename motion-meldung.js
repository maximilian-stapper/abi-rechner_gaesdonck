// motion-meldung.js – Meldungen (.un-msg) gleiten herein und klappen beim Schließen zusammen (C4 im Bewegungskonzept);
// Teil von Motion (motion.js). Nur transform/opacity; der Inhalt darunter rutscht per motion-platz.js nach.
//   herein     neue Meldung (Klasse + Text noch nicht gezeigt) gleitet 8 px von oben herein und blendet ein; nicht beim
//              ersten Zeigen und nicht bei neuer Ansicht (dann gleitet ohnehin alles herein)
//   schließen  run(el) VOR dem Entfernen: ein Abbild verblasst an der alten Stelle (leicht kleiner), der Inhalt darunter
//              rückt weich nach. Aufrufer: untis-ui.js (✕ an der Meldung), cloud.js (Hinweise der Sicherung)
//   run(el, true)  Meldung wurde ohne Neuzeichnen gefüllt (untis-ui.js say, #us-msg): herein wie oben
// Reduziert: nur Überblenden, nichts rutscht. Haken für Motion: show(app, s), run(el, neu).
Motion.use('meldung', ({ still, ease, safe }) => {
  let seen = new Set(); // Meldungen beim letzten Zeichnen von #app (Klasse + Text)
  const sig = (m) => m.className + '|' + m.textContent;
  function come(m) {
    const q = still();
    m.animate(q ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], q ? { duration: 180, easing: 'ease-out' } : ease('snappy'));
    Motion.run('platz', m, true);
  }
  // Abbild an der alten Stelle verblassen lassen (scheitert es, rückt der Inhalt trotzdem nach)
  const ghost = safe((m) => {
    const r = m.getBoundingClientRect();
    if (r.height && !still()) {
      const g = m.cloneNode(true);
      g.removeAttribute('id');
      g.setAttribute('aria-hidden', 'true');
      g.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;margin:0;pointer-events:none;z-index:3`;
      (m.closest('dialog') || document.body).appendChild(g); // im Fenster: dort, sonst läge es darunter
      const a = g.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(0.96)' }], { duration: 180, easing: 'ease-out', fill: 'forwards' });
      a.onfinish = a.oncancel = () => g.remove();
    }
  });
  function go(m) {
    ghost(m);
    Motion.run('platz', m);
  }
  return {
    show(app, s) {
      const ms = [...app.querySelectorAll('.un-msg')];
      if (!s.first && !s.fresh) ms.forEach((m) => seen.has(sig(m)) || come(m));
      seen = new Set(ms.map(sig));
    },
    run: (m, neu) => m && (neu ? come(m) : go(m)),
  };
});

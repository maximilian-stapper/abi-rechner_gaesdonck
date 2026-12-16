// motion-skala.js – Notenskala im Noten- und Prüfungs-Dialog (C2 im Bewegungskonzept); Teil von Motion (motion.js).
// Nach dem Antippen einer Note (dialogs.js pick → Motion.run('skala', feld, alterWert)):
//   gewählter Knopf (#dlg .pc.sel)  poppt (Feder pop)
//   Wert im Feld (.sc.on, <b>Note</b><small>Punkte</small>)  gleitet weich herein, nach Bedeutung: besser (mehr
//                                   Punkte) steigt von unten, schlechter fällt von oben; Feld geleert: nur Blende
// Die Vorschau „Kursnote 10 → 11 · Abi 1,7 → 1,6“ rollt über motion-zahl.js (dialogs.js preview, data-was/data-dir).
// Reduziert: nur Überblenden. Haken für Motion: run(field, was).
Motion.use('skala', ({ still, ease }) => ({
  run(field, was) {
    const now = field.dataset.v,
      quiet = still(),
      btn = document.querySelector('#dlg .pc.sel');
    if (btn && !quiet) btn.animate([{ transform: 'scale(0.86)' }, { transform: 'none' }], ease('pop'));
    if (now === was) return;
    const y = was === '' || now === '' ? 0 : +now > +was ? 40 : -40,
      kf = quiet || !y ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: `translateY(${y}%)` }, { opacity: 1, transform: 'none' }],
      o = quiet ? { duration: 160, easing: 'ease-out' } : ease('snappy');
    for (const c of field.children) c.animate(kf, o);
  },
}));

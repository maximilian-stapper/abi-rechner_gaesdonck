// motion-platz.js – Folgeinhalt rutscht weich nach (FLIP, C4/C5 im Bewegungskonzept); Teil von Motion (motion.js).
// Wird etwas entfernt, eingefügt, auf- oder zugeklappt, springen die Kästen darunter sonst an ihren neuen Platz. Hier
// starten sie an der alten Stelle und gleiten per translateY (Feder snappy) an die neue; keine height-Animation.
// Haken für Motion:
//   run(el)        VOR der Änderung an el aufrufen (entfernen, umschalten, neu zeichnen). Merkt sich, wo der Inhalt
//                  nach el stand; im nächsten Bild (Änderung ist dann gezeichnet) gleitet er von dort an seinen Platz.
//                  Wurde el samt Folgeinhalt neu gebaut (render), gilt das Element, das jetzt an der Stelle steht.
//   run(el, true)  NACH dem Einfügen von el: der Inhalt darunter kommt von dort, wo el jetzt steht.
// Folgeinhalt: die folgenden Geschwister von el und von dessen Eltern bis #app, .dbody bzw. dialog; nur sichtbare.
// Reduziert: kein Nachrutschen (springt). Aufrufer: motion-meldung.js, events.js (Zulassung, Wunschnote); Klicks
// auf <summary> (Rechenweise) fängt das Teil selbst ab.
Motion.use('platz', ({ still, ease, safe }) => {
  const ROOT = '#app, .dbody, dialog, body',
    top = (e) => e.getBoundingClientRect().top,
    live = (n) => {
      for (let e = n; e; e = e.parentNode) if (e === document.documentElement) return true;
      return false;
    };
  function below(el) {
    const out = [];
    for (let e = el; e && e.parentElement && !e.matches(ROOT); e = e.parentElement)
      for (let s = e.nextElementSibling; s; s = s.nextElementSibling) out.push(s);
    return out;
  }
  function slide(list, d) {
    if (!d || Math.abs(d) < 1 || still()) return;
    const vh = innerHeight,
      o = ease('snappy');
    for (const s of list) {
      const r = s.getBoundingClientRect(),
        from = r.top + d; // dort beginnt die Bewegung: sichtbar am Anfang oder am Ende?
      if (!r.height || Math.min(from, r.top) > vh || Math.max(from, r.top) + r.height < 0) continue;
      s.animate([{ transform: `translateY(${Math.round(d)}px)` }, { transform: 'none' }], o);
    }
  }
  // Aufklappen per <details> (Rechenweise): vor dem Umschalten merken
  if (typeof document != 'undefined' && document.addEventListener)
    document.addEventListener(
      'click',
      (e) => {
        const s = e.target && e.target.closest && e.target.closest('summary');
        if (s && s.parentElement) safe(run)(s.parentElement);
      },
      true
    );
  return { run };
  function run(el, neu) {
    const list = below(el);
    if (!list.length) return;
    if (neu) return slide(list, top(el) - top(list[0]));
    const root = el.closest(ROOT),
      y = top(el),
      t0 = top(list[0]);
    requestAnimationFrame(safe(() => {
      let now = list.filter(live);
      if (!now.length && root) now = [...root.children].filter((c) => top(c) >= y - 1);
      if (now.length) slide(now, t0 - top(now[0]));
    }));
  }
});

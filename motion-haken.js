// motion-haken.js – Abhaken einer Hausaufgabe (C1 im Bewegungskonzept); Teil von Motion (motion.js). Nur transform/opacity.
// Beim Tipp auf den Kreis (.uchk, untis-ui.js hwItem) zeichnet untis-ui.js die Zeile neu (U.setDone → change). Dieses
// Teil merkt sich den Tipp in der Einfangphase (also vor dem Neuzeichnen): welche Hausaufgabe (data-id), im Fenster
// (#dlg) oder in der Übersicht (#app). Im nächsten Bild bewegt es die neu gezeichnete Zeile mit derselben data-id:
//   abgehakt   Füllung (.uchk > i:first-child) wächst mit Feder pop; der Haken (.uchk > i:last-child, Fenster mit
//              overflow hidden, darin der Haken) zeichnet sich von links: Fenster gleitet auf, Haken gegenläufig, steht
//              dadurch still; die Durchstreichung der Aufgabe (.t) wächst ebenso von links (Kopie .hk-l nur mit Linie,
//              Text durchsichtig, liegt genau über .t); die Zeile (.un-hw.dn) wird blasser
//   zurück     umgekehrt: Füllung schrumpft, Haken und Linie ziehen sich nach links zurück, Zeile wird wieder kräftig
//   reduziert  nur Überblenden
// Die Zeile bleibt dabei stehen (untis-ui.js kept: Abgehaktes bleibt bis zum nächsten Öffnen von Untis an seinem Platz).
// Haken für Motion: keine (eigener Klick-Hörer). Klassen/Attribute: .uchk[data-id][aria-pressed], .un-hw, .t, .hk-l.
Motion.use('haken', ({ still, ease, safe }) => {
  let job = null; // { id, dlg }: zuletzt angetippter Kreis
  const L = (x) => [{ transform: `translateX(${x})` }, { transform: 'none' }], // von x nach 0
    run = (el, kf, o, out) => el.animate(out ? [...kf].reverse() : kf, out ? { fill: 'forwards', ...o } : o),
    op1 = (kf) => kf.map((k) => ({ ...k, opacity: 1 })); // Ebenen des Kreises sind offen per CSS durchsichtig
  // Fenster w gleitet von links auf (out: zieht sich nach links zurück), Inhalt c gleitet gleich weit gegenläufig.
  // rot: Drehung, die c ohnehin hat (der Haken ist ein gedrehtes L).
  function wipe(w, c, o, out, rot = '') {
    const px = w.offsetWidth;
    run(w, op1(L('-100%')), o, out);
    return run(c, [{ transform: `translateX(${px}px) ${rot}`.trim() }, { transform: rot || 'none' }], o, out);
  }
  // Durchstreichung von t wachsen lassen (bzw. zurückziehen): Kopie mit Linie, Text durchsichtig, im Fenster über t
  function strike(t, o, out) {
    const w = document.createElement('span'),
      c = document.createElement('span'),
      col = getComputedStyle(t).color || '';
    w.className = 'hk-l';
    w.setAttribute('aria-hidden', 'true');
    w.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none';
    c.style.cssText = `position:absolute;left:0;top:0;width:100%;color:transparent;text-decoration:line-through;text-decoration-color:${col}`;
    c.textContent = t.textContent;
    w.appendChild(c);
    t.style.position = 'relative';
    t.style.textDecorationLine = 'none'; // die echte Linie erst am Ende (gleiche Stelle, kein Sprung)
    t.appendChild(w);
    const done = () => {
      w.remove();
      t.style.position = '';
      t.style.textDecorationLine = '';
    };
    const a = wipe(w, c, o, out);
    a.onfinish = done;
    a.oncancel = done;
  }
  function play() {
    const j = job;
    job = null;
    const root = j && document.querySelector(j.dlg ? '#dlg' : '#app'),
      b = root && [...root.querySelectorAll('.uchk')].find((x) => x.dataset.id === j.id);
    if (!b) return;
    const on = b.getAttribute('aria-pressed') == 'true',
      row = b.closest('.un-hw'),
      t = row && row.querySelector('.t'),
      [fill, win] = b.children;
    if (still()) {
      const o = { duration: 180, easing: 'ease-out' },
        f = [{ opacity: 0 }, { opacity: 1 }];
      for (const el of [fill, win]) if (el) run(el, f, o, !on);
      if (row) row.animate(on ? [{ opacity: 1 }, { opacity: 0.55 }] : [{ opacity: 0.55 }, { opacity: 1 }], o);
      return;
    }
    const snap = ease('snappy');
    // Rückweg: opacity 1 in den Keyframes (die Zeile ist schon „offen“, CSS blendet die Ebenen aus), ohne fill:
    // das letzte Bild ist ohnehin leer (scale(0) bzw. Haken aus dem Fenster), danach übernimmt CSS
    if (fill) run(fill, op1([{ transform: 'scale(0)' }, { transform: 'none' }]), on ? ease('pop') : { ...snap, fill: 'none' }, !on);
    if (win && win.firstElementChild) wipe(win, win.firstElementChild, { ...snap, delay: on ? 70 : 0, fill: on ? 'backwards' : 'none' }, !on, 'rotate(45deg)');
    if (t) strike(t, { ...ease('soft'), delay: on ? 120 : 0, fill: on ? 'backwards' : 'forwards' }, !on);
    if (row) row.animate(on ? [{ opacity: 1 }, { opacity: 0.55 }] : [{ opacity: 0.55 }, { opacity: 1 }], ease('soft'));
  }
  if (typeof document != 'undefined' && document.addEventListener)
    document.addEventListener(
      'click',
      (e) => {
        const b = e.target && e.target.closest && e.target.closest('.uchk');
        if (!b) return;
        job = { id: b.dataset.id, dlg: !!b.closest('dialog') };
        requestAnimationFrame(safe(play));
      },
      true
    );
  return {};
});

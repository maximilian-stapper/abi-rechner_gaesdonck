// motion-leuchten.js – Ziel eines Sprungs leuchtet kurz auf; Teil von Motion (motion.js).
// Sprung aus dem Klausuren-Tab in die Woche im Stundenplan (untis-ui.js kpWeek): Über dem Wochenraster
// ([data-swap] in el, sonst el selbst) liegt kurz eine Fläche in Akzentfarbe (<i class=m-glow>, motion.css), die nur
// per opacity auf- und abblendet und danach verschwindet. Das ist eine Blende, also auch bei „Bewegung reduzieren“.
// Haken für Motion: run(el), z. B. Motion.run('leuchten', $('#un-plan')).
Motion.use('leuchten', () => {
  function glow(el) {
    const t = el && (el.querySelector('[data-swap]') || el);
    if (!t) return;
    [...t.children].forEach((c) => c.classList.contains('m-glow') && c.remove()); // zweiter Sprung: neu anfangen
    const g = document.createElement('i');
    g.className = 'm-glow';
    g.setAttribute('aria-hidden', 'true');
    t.appendChild(g);
    const done = () => g.remove();
    setTimeout(done, 1300); // falls die Animation nie endet (Tab im Hintergrund) oder animate() fehlt
    // erst, wenn der neue Inhalt hereingekommen ist (Ansichtswechsel ca. 0,15 s), dann 0,9 s auf und ab
    const a = g.animate([{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }], { duration: 900, delay: 150, easing: 'ease-in-out', fill: 'both' });
    a.onfinish = a.oncancel = done;
  }
  return { run: glow };
});

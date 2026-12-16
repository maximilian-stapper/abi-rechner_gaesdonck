// Bewegung (Gegenstück: motion.css; Fenster: sheet.js; Federn: tools/springs.mjs). Reine Zierde: Fehler hier dürfen
// die App nie stören. Grundsätze (Obsidian „Abi-Rechner Bewegungskonzept“): Bewegt werden nur transform und opacity,
// das rechnet auf dem iPhone die Grafik und ruckelt nicht, auch wenn gerade gezeichnet wird. Federn statt fester
// Kurven. Nur echte Wechsel bewegen sich, bloßes Neuzeichnen nicht. Bei „Bewegung reduzieren“ nur kurzes Überblenden.
//   Motion.paint(el, html)  #app neu füllen. Kopfzeile (.top), Tabs (.tabs) und Halbjahr-Umschalter (.hjs) bleiben
//                           dabei stehen, nur ihre Markierung wird umgestellt; neu gebaut wird nur der Inhalt.
//   Motion.show(key)        nach jedem Zeichnen von #app (render(), wiz()). key benennt die Ansicht ('a:ov', 'a:2',
//                           'un:plan', 'kp', 'w:1' …). Neuer key: der Inhalt gleitet in Wechselrichtung herein. Gleicher
//                           key (nur Daten geändert): keine Bewegung. Zieht die Umrandung der Umschalter nach.
//   Motion.tap(btn, f)      Tipp auf einen Tab: Markierung und Umrandung sofort, f (das Zeichnen) nach dem nächsten Bild
//   Motion.glide(el)        Umrandung eines Umschalters außerhalb von #app (im Fenster) nach dem Umschalten nachziehen
//   Motion.replay()         erste Ansicht erscheinen lassen, wenn das Lade-Logo weicht (loader.js)
//   Motion.ease(name)       Feder aus motion.css für el.animate(): { easing, duration } (snappy, sheet, pop, soft)
//   Motion.spring(r, z, v)  Feder zur Laufzeit, auch mit Startgeschwindigkeit v (sheet.js beim Loslassen)
//   Motion.still()          „Bewegung reduzieren“ eingestellt?
// Ein Element mit data-swap=name und data-key=wert blendet beim Wechsel des Werts kurz neu ein (Wochenplan).
// Ein Element mit data-was=alter Text (Hochrechnung in der Übersicht) lässt den alten Wert nach oben weggleiten und den
// neuen von unten hereingleiten, aber nur innerhalb derselben Ansicht.
// Der Verlauf (.trend[data-key], chart.js) zeichnet sich nur beim ersten Zeigen und wenn er sich geändert hat.
const Motion = (() => {
  const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)', // Ersatz ohne linear(): zügig los, weich aus (wie beim Lade-Logo)
    SWITCH = '.tabs, .seg, .un-tg, .hjs', // Umschalter: die Knöpfe sitzen direkt darin, der aktive hat .on
    FIXED = ['top', 'tabs', 'hjs'], // bleiben beim Neuzeichnen stehen
    still = () => typeof matchMedia == 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
    LIN = typeof CSS != 'undefined' && !!CSS.supports && CSS.supports('transition-timing-function', 'linear(0, 1)'),
    box = (b) => ({ l: b.offsetLeft, t: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight }),
    kids = (el) => [...el.children].filter((c) => !c.classList.contains('glide')),
    fixed = (el) => FIXED.some((c) => el.classList.contains(c)),
    safe =
      (f) =>
      (...a) => {
        try {
          return f(...a);
        } catch (e) {}
      };
  let view, // zuletzt gezeigte Ansicht (key)
    born = null, // beim letzten paint() neu gebaute Elemente: nur sie gleiten herein
    seen = null; // zuletzt gezeigter Verlauf (data-key)
  const last = new Map(), // Umschalter → { g, i }: welcher Knopf zuletzt aktiv war
    slots = new Map(), // data-swap → zuletzt gezeigter data-key
    memo = {};

  // ---------- Federn ----------
  // Aus motion.css (--spring-NAME, --spring-NAME-t), dort von tools/springs.mjs berechnet; ohne linear() die Ersatzkurve.
  function ease(name) {
    if (memo[name]) return memo[name];
    let o = { easing: EASE, duration: 300 };
    try {
      const cs = getComputedStyle(document.documentElement),
        e = cs.getPropertyValue('--spring-' + name).trim(),
        t = parseFloat(cs.getPropertyValue('--spring-' + name + '-t'));
      if (e && t > 0) o = { easing: e, duration: Math.round(t * 1000) };
    } catch (x) {}
    return (memo[name] = o);
  }
  // Dieselbe Feder wie tools/springs.mjs (response r in s, Dämpfung z), dazu eine Startgeschwindigkeit v in Strecken
  // pro Sekunde (positiv = Richtung Ziel). cut: ab wann sie zu 98,5 % angekommen ist (Fenster schließen schon dann).
  function spring(r, z, v = 0) {
    if (!LIN) return { easing: EASE, duration: 300, cut: 240 };
    const k = ((2 * Math.PI) / r) ** 2,
      c = (4 * Math.PI * z) / r,
      dt = 1 / 1200,
      p = [0];
    let x = 0,
      u = Math.max(-40, Math.min(40, v)),
      end = 1,
      cut = 0;
    for (let i = 1; i <= 2400; i++) {
      u += (-k * (x - 1) - c * u) * dt;
      x += u * dt;
      p.push(x);
      if (Math.abs(1 - x) > 0.001 || Math.abs(u) > 0.01) end = i;
      if (!cut && x >= 0.985) cut = i;
    }
    const n = 40,
      pts = Array.from({ length: n + 1 }, (_, i) => (i == n ? 1 : +p[Math.round((end * i) / n)].toFixed(4)));
    return { easing: `linear(${pts.join(', ')})`, duration: Math.round(end * dt * 1000), cut: Math.round((cut || end) * dt * 1000) };
  }

  // ---------- Umrandung der Umschalter ----------
  // Die Pille hinter dem aktiven Knopf (<i class=glide>) besteht aus drei Teilen: linke Kappe, Mitte, rechte Kappe.
  // Beim Wechsel verschiebt sich das Ganze, die rechte Kappe rückt nach und die Mitte streckt sich (scaleX auf B px
  // Grundbreite). So bleibt sie rund, auch zwischen verschieden breiten Knöpfen, und es bewegt sich nur transform
  // (Breite und Höhe zu animieren ruckelte auf dem iPhone). Alle drei Teile laufen mit derselben Kurve, darum passen
  // sie in jedem Bild genau aneinander.
  // Deckende Teile (motion.css, mit color-mix): Dann reicht die Mitte 1 px unter beide Kappen, ohne Fuge.
  const B = 100,
    O = typeof CSS != 'undefined' && !!CSS.supports && CSS.supports('color', 'color-mix(in srgb, #fff 10%, #000)') ? 1 : 0,
    mx = (sx, tx, ty) => `matrix(${sx}, 0, 0, 1, ${tx}, ${ty})`;
  const geo = (b) => {
    const r = Math.ceil(b.h / 2);
    return [mx(1, b.l, b.t), mx(Math.max(0, b.w - 2 * r + 2 * O) / B, r - O, 0), mx(1, Math.max(r, b.w - r), 0)];
  };
  function pill(g) {
    let ind = [...g.children].find((c) => c.classList.contains('glide'));
    if (!ind) {
      ind = document.createElement('i');
      ind.className = 'glide';
      ind.setAttribute('aria-hidden', 'true');
      ind.innerHTML = '<i></i><i></i><i></i>';
      g.prepend(ind);
    }
    return ind;
  }
  // bewegt werden das Ganze, die Mitte und die rechte Kappe (die linke Kappe sitzt fest am Anfang des Ganzen)
  const parts = (ind) => [ind, ind.children[1], ind.children[2]],
    stop = (ind) => parts(ind).forEach((p) => p.getAnimations().forEach((a) => a.cancel())),
    // wo die Teile gerade stehen, auch mitten in einer Bewegung
    now = (ind) => parts(ind).map((p) => getComputedStyle(p).transform);
  function put(ind, b) {
    ind.style.setProperty('--gh', b.h + 'px');
    ind.style.setProperty('--gr', Math.ceil(b.h / 2) + 'px');
    geo(b).forEach((m, k) => (parts(ind)[k].style.transform = m));
  }
  // Pille hinter den Knopf mit .on legen; go: von der bisherigen Stelle dorthin gleiten
  function place(g, go) {
    const btns = kids(g).filter((b) => b.tagName == 'BUTTON'),
      i = btns.findIndex((b) => b.classList.contains('on')),
      key = g.dataset.glide || g.getAttribute('aria-label') || g.classList[0];
    let ind = [...g.children].find((c) => c.classList.contains('glide'));
    if (i < 0) {
      // nichts gewählt: zurück zur gewöhnlichen Darstellung
      if (ind) ind.remove();
      g.classList.remove('has-glide');
      last.delete(key);
      return;
    }
    const had = !!ind;
    ind = pill(g);
    g.classList.add('has-glide'); // vor dem ersten Messen, sonst blendet die Fläche des aktiven Knopfs erst noch aus
    if (!btns[i].offsetWidth) return; // gerade nicht sichtbar, nichts zu messen
    const to = box(btns[i]),
      was = last.get(key);
    last.set(key, { g, i });
    let from = null;
    // gleiten nur, wenn derselbe Umschalter schon da war. Steht er noch (Kopfzeile, Tabs, Halbjahre), von der Stelle,
    // an der die Pille gerade ist (auch mitten in einer Bewegung); wurde er neu gebaut (#app, Inhalt), vom alten Knopf
    if (go && !still() && was && was.i != i && btns[was.i]) {
      const a = box(btns[was.i]);
      if (a.t != to.t) from = 'fade'; // umgebrochene Tabs auf sehr schmalen Handys: nicht quer durchs Bild, einblenden
      else if (had && was.g == g) from = now(ind);
      else if (was.g == g || $('#app').contains(g)) from = geo(a);
    }
    if (from || !go) stop(ind);
    put(ind, to);
    if (from == 'fade') ind.animate([{ opacity: 0 }, { opacity: 1 }], ease('snappy'));
    else if (from) {
      const o = ease('snappy');
      geo(to).forEach((m, k) => parts(ind)[k].animate([{ transform: from[k] }, { transform: m }], o));
    }
  }
  // Tipp auf einen Knopf eines Umschalters: sofort markieren und die Pille losgleiten lassen
  function mark(b) {
    const g = b.parentElement;
    if (!g || !g.matches(SWITCH)) return;
    kids(g).forEach((x) => {
      if (x.tagName != 'BUTTON') return;
      x.classList.toggle('on', x === b);
      if (x.hasAttribute('aria-pressed')) x.setAttribute('aria-pressed', x === b);
    });
    place(g, true);
  }
  // f nach dem nächsten Bild ausführen (das Bild mit der neuen Markierung kommt zuerst auf den Schirm). Mehrere Tipps
  // kurz hintereinander zeichnen nur einmal, mit dem letzten Stand.
  let todo = null,
    armed = false;
  function later(f) {
    todo = f;
    if (armed) return;
    armed = true;
    const go = () => {
      armed = false;
      const g = todo;
      todo = null;
      if (g) g();
    };
    if (typeof requestAnimationFrame == 'function') requestAnimationFrame(() => setTimeout(go, 0));
    else setTimeout(go, 0);
  }
  function tap(b, f) {
    try {
      mark(b);
    } catch (e) {}
    try {
      later(f);
    } catch (e) {
      f();
    }
  }

  // ---------- Neuzeichnen ohne Neuaufbau der Kopfzeile ----------
  // Gleicher Aufbau: gleiche Tags, gleich viele Kinder (die Pille zählt nicht mit)
  const same = (a, b) => a.tagName == b.tagName && kids(a).length == kids(b).length && kids(a).every((c, i) => same(c, kids(b)[i]));
  // Attribute und Texte von b nach a übernehmen; .has-glide (setzt place) bleibt
  function sync(a, b) {
    for (const { name, value } of [...b.attributes]) {
      const v = name == 'class' && a.classList.contains('has-glide') ? value + ' has-glide' : value;
      if (a.getAttribute(name) !== v) a.setAttribute(name, v);
    }
    for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
    const ka = kids(a),
      kb = kids(b);
    if (!kb.length) {
      if (a.textContent !== b.textContent) a.textContent = b.textContent;
    } else ka.forEach((c, i) => sync(c, kb[i]));
  }
  function paint(app, html) {
    try {
      const t = document.createElement('template');
      t.innerHTML = html;
      const f = t.content,
        keep = new Map(); // neues Element → altes, das stehen bleibt
      for (const c of FIXED) {
        const n = [...f.children].find((x) => x.classList.contains(c)),
          o = [...app.children].find((x) => x.classList.contains(c));
        if (n && o && same(o, n)) {
          sync(o, n);
          keep.set(n, o);
        }
      }
      const olds = new Set(keep.values());
      [...app.childNodes].forEach((x) => olds.has(x) || x.remove());
      born = [];
      let prev = null;
      for (const n of [...f.childNodes]) {
        const x = keep.get(n) || n,
          want = prev ? prev.nextSibling : app.firstChild;
        if (x !== want) app.insertBefore(x, want);
        if (x === n && x.nodeType == 1) born.push(x);
        prev = x;
      }
    } catch (e) {
      app.innerHTML = html;
      born = null;
    }
  }

  // ---------- Ansichtswechsel ----------
  // Reihenfolge der Ansichten je Bereich: daraus die Richtung (rechts = weiter in der Reihenfolge)
  const ORD = { a: ['ov', '0', '1', '2', '3', 'ab'], un: ['plan', 'setup'], w: ['0', '1', '2'] };
  function dir(a, b) {
    const [pa, va] = String(a).split(':'),
      [pb, vb] = String(b).split(':'),
      o = pa == pb && ORD[pa],
      i = o ? o.indexOf(va) : -1,
      j = o ? o.indexOf(vb) : -1;
    // im selben Bereich gleitet der Inhalt in Wechselrichtung, beim Bereichswechsel steigt er leicht auf
    return i >= 0 && j >= 0 && i != j ? { x: j > i ? 20 : -20, y: 0 } : { x: 0, y: 8 };
  }
  // Neue Kästen erscheinen lassen: nur die sichtbaren, die ersten vier leicht gestaffelt
  function enter(list, d) {
    const vh = innerHeight,
      quiet = still(),
      o = quiet ? { easing: 'ease-out', duration: 180 } : ease('snappy');
    let n = 0;
    for (const c of list) {
      if (c.nodeType != 1) continue;
      const r = c.getBoundingClientRect();
      if (!r.height || r.bottom <= 0 || r.top >= vh) continue;
      c.animate(quiet ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: `translate(${d.x}px, ${d.y}px)` }, { opacity: 1, transform: 'none' }], {
        ...o,
        delay: quiet ? 0 : Math.min(n++, 3) * 30,
        fill: 'backwards',
      });
    }
  }

  // Inhalt, der innerhalb einer Ansicht wechselt (Woche im Stundenplan): kurz neu einblenden
  function swap(app, quiet) {
    app.querySelectorAll('[data-swap]').forEach((el) => {
      const n = el.dataset.swap,
        k = el.dataset.key;
      if (!quiet && !still() && slots.has(n) && slots.get(n) != k)
        el.animate([{ opacity: 0, transform: 'scale(0.985)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: EASE });
      slots.set(n, k);
    });
  }

  // Hochrechnung: alter Wert (als Kopie in derselben Rasterzelle, style.css .roll) gleitet weg, neuer herein. Kein
  // Hochzählen. quiet: neue Ansicht oder erste Anzeige, dann nur den Merker entfernen.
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

  // ---------- Verlauf ----------
  // Die Linie „zeichnet“ sich von links nach rechts: Ein Fenster (.trend__plot, overflow: hidden) gleitet von links
  // auf, der Inhalt darin (.trend__in) gleitet gleich weit gegenläufig und steht dadurch still. Danach poppt der
  // Endpunkt. Nur transform, also auch flüssig, während die Karte selbst hereingleitet. part: nur das neue Stück ab
  // dem vorigen Punkt (data-p0, Anteil der Breite).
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
  function chart(app, first) {
    const t = app.querySelector('.trend[data-key]');
    if (!t || first) return; // die erste Ansicht liegt noch unter dem Lade-Logo: replay() zeichnet ihn
    const k = t.dataset.key,
      was = seen;
    seen = k;
    if (k !== was) draw(t, was != null && was === t.dataset.prev);
  }

  function show(key) {
    const app = $('#app'),
      first = view === undefined, // erste Ansicht liegt noch unter dem Lade-Logo: replay() übernimmt
      from = view,
      fresh = key !== view,
      list = born || [...app.children].filter((c) => !fixed(c));
    view = key;
    born = null;
    // erst alle Umschalter umstellen, dann messen: Das erste Messen berechnet die Stile aller, und ein Umschalter,
    // der danach erst .has-glide bekommt, würde die Fläche seines aktiven Knopfs per CSS-Übergang ausblenden
    const groups = [...app.querySelectorAll(SWITCH)];
    groups.forEach((g) => g.classList.toggle('has-glide', kids(g).some((b) => b.tagName == 'BUTTON' && b.classList.contains('on'))));
    groups.forEach((g) => safe(place)(g, !first));
    safe(swap)(app, first || fresh);
    safe(roll)(app, first || fresh);
    safe(chart)(app, first);
    if (fresh && !first) enter(list, dir(from, key));
  }

  function replay() {
    const app = $('#app');
    enter([...app.children].filter((c) => !fixed(c)), { x: 0, y: 8 });
    const t = app.querySelector('.trend[data-key]');
    if (t) {
      seen = t.dataset.key;
      draw(t, false);
    }
  }

  // Bei geändertem Layout (Drehen, Fenstergröße) steht die Umrandung sonst an der falschen Stelle
  let raf;
  if (typeof addEventListener == 'function')
    addEventListener('resize', () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(safe(() => document.querySelectorAll(SWITCH).forEach((g) => place(g, false))));
    });

  return {
    paint,
    show: safe(show),
    tap,
    glide: safe((g) => g && place(g, true)),
    replay: safe(replay),
    ease,
    spring,
    still,
  };
})();

// motion.js – Kern der Bewegung (Paket 4; Gegenstück motion.css, Federn aus tools/springs.mjs, Fenster: sheet.js).
// Reine Zierde: Fehler hier dürfen die App nie stören. Grundsätze (Obsidian „Abi-Rechner Bewegungskonzept“): bewegt
// werden nur transform und opacity (das rechnet auf dem iPhone die Grafik und ruckelt nicht, auch wenn gerade
// gezeichnet wird), Federn statt fester Kurven, nur echte Wechsel bewegen sich, bloßes Neuzeichnen nicht; bei
// „Bewegung reduzieren“ nur kurzes Überblenden.
// API:
//   Motion.paint(el, html)  #app neu füllen. Kopfzeile (.top), Tabs (.tabs) und Halbjahre (.hjs) bleiben dabei stehen,
//                           nur ihre Attribute und Texte werden abgeglichen; neu gebaut wird nur der Inhalt.
//   Motion.show(key)        nach jedem Zeichnen von #app. key benennt die Ansicht ('a:ov', 'a:2', 'un:plan', 'kp',
//                           'w:1' …). Neuer key: der Inhalt gleitet in Wechselrichtung herein; gleicher key (nur Daten
//                           geändert): keine Bewegung. Davor laufen die show-Haken der Teile (Pille, Woche, Zahl, Verlauf).
//   Motion.tap(btn, f)      Tipp auf einen Tab: die Teile reagieren sofort (Pille), f (das Zeichnen) nach dem nächsten Bild
//   Motion.glide(el)        Umschalter außerhalb von #app (im Fenster) nach dem Umschalten nachziehen (motion-pille.js)
//   Motion.replay()         erste Ansicht erscheinen lassen, wenn das Lade-Logo weicht (loader.js)
//   Motion.ease(name)       Feder aus motion.css für el.animate(): { easing, duration } (snappy, sheet, pop, soft)
//   Motion.spring(r, z, v)  Feder zur Laufzeit, auch mit Startgeschwindigkeit v (sheet.js beim Loslassen)
//   Motion.still()          „Bewegung reduzieren“ eingestellt?
//   Motion.use(name, make)  Teil anmelden (motion-*.js, laden direkt nach diesem Kern): make(kit) gibt Haken zurück,
//                           aufgerufen in Ladereihenfolge, jeder für sich fehlertolerant:
//                           show(app, { key, from, first, fresh }), replay(app), tap(btn), glide(el), run(…).
//   Motion.run(name, …a)    Haken run eines Teils direkt aufrufen, z. B. Motion.run('zahl', el) (dialogs.js)
//                           kit = { EASE, still, ease, safe, kids }. Die Pille muss zuerst laden (stellt vor jedem
//                           Messen alle Umschalter um, siehe motion-pille.js).
// Aufrufer: views.js render() und wizard.js wiz() (paint, show), events.js/untis-ui.js (tap, glide), sheet.js (ease,
// spring, still), loader.js (replay).
// Klassen: .top, .tabs, .hjs bleiben stehen; .has-glide (setzt die Pille) bleibt beim Abgleich; .glide zählt nicht mit.
const Motion = (() => {
  const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)', // Ersatz ohne linear(): zügig los, weich aus (wie beim Lade-Logo)
    FIXED = ['top', 'tabs', 'hjs'], // bleiben beim Neuzeichnen stehen
    still = () => typeof matchMedia == 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
    LIN = typeof CSS != 'undefined' && !!CSS.supports && CSS.supports('transition-timing-function', 'linear(0, 1)'),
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
    born = null; // beim letzten paint() neu gebaute Elemente: nur sie gleiten herein
  const memo = {},
    mods = []; // angemeldete Teile in Ladereihenfolge: { name, show, replay, tap, glide }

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

  // ---------- Teile ----------
  const kit = { EASE, still, ease, safe, kids };
  function use(name, make) {
    try {
      mods.push({ name, ...make(kit) });
    } catch (e) {}
  }
  const each = (hook, ...a) => mods.forEach((m) => m[hook] && safe(m[hook])(...a)),
    run = (name, ...a) => mods.forEach((m) => m.name == name && m.run && safe(m.run)(...a));

  // ---------- Tipp ----------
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
    each('tap', b);
    try {
      later(f);
    } catch (e) {
      f();
    }
  }

  // ---------- Neuzeichnen ohne Neuaufbau der Kopfzeile ----------
  // Gleicher Aufbau: gleiche Tags, gleich viele Kinder (die Pille zählt nicht mit)
  const same = (a, b) => a.tagName == b.tagName && kids(a).length == kids(b).length && kids(a).every((c, i) => same(c, kids(b)[i]));
  // Attribute und Texte von b nach a übernehmen; .has-glide (setzt die Pille) bleibt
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

  function show(key) {
    const app = $('#app'),
      first = view === undefined, // erste Ansicht liegt noch unter dem Lade-Logo: replay() übernimmt
      from = view,
      fresh = key !== view,
      list = born || [...app.children].filter((c) => !fixed(c));
    view = key;
    born = null;
    each('show', app, { key, from, first, fresh });
    if (fresh && !first) enter(list, dir(from, key));
  }

  function replay() {
    const app = $('#app');
    enter([...app.children].filter((c) => !fixed(c)), { x: 0, y: 8 });
    each('replay', app);
  }

  return {
    paint,
    show: safe(show),
    tap,
    glide: safe((g) => g && each('glide', g)),
    replay: safe(replay),
    ease,
    spring,
    still,
    use,
    run,
  };
})();

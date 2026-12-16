// sheet.js – Fenster (#dlg): der eine Weg, auf dem alle Dialoge der App auf- und zugehen (dialogs.js, untis-ui.js, events.js,
// cloud.js). Handy (unter 720 × 600 px, style.css): ein Blatt von unten mit Griff. Es kommt mit einer Feder herein,
// folgt beim Ziehen nach unten dem Finger und schließt, wenn es weit oder schnell genug gezogen wurde, sonst federt es
// zurück; nach oben gibt es nur wie ein Gummiband nach. Ziehen beginnt außerhalb scrollbarer Bereiche oder, wenn der
// Inhalt ganz oben steht, nach unten: Scrollen hat Vorrang. Die Bildschirmtastatur hebt das Blatt an. iPad und Mac:
// zentriert, Zoom und Blende.
// Geschlossen wird immer erst nach der Bewegung (Safari kann Dialoge sonst nicht weich schließen), auch bei Escape und
// beim Tipp auf den Hintergrund. Fenster mit Eingaben (open({ keep })) gehen auf diesen Wegen nicht zu, solange etwas
// geändert ist: dann nur über „Speichern“ oder bewusst „Abbrechen“ (wie iOS-Blätter mit ungespeicherten Änderungen).
// „Bewegung reduzieren“: nur Überblenden. Fehler in der Bewegung dürfen nie verhindern, dass ein Fenster auf- oder zugeht.
//   Sheet.open(o)  nach dem Füllen von #dlg: öffnet es bzw. zeigt im offenen Fenster den neuen Inhalt.
//                  o.keep: () => true, solange Eingaben geändert sind (Noten, Prüfung, Hausaufgabe)
//   Sheet.close()  mit Bewegung schließen (Knöpfe „Schließen“, „Abbrechen“, „Speichern“); 'close' feuert erst danach
//   Sheet.shown()  offen und nicht gerade beim Schließen
const Sheet = (() => {
  const dlg = () => document.getElementById('dlg'),
    big = () => matchMedia('(min-width: 720px) and (min-height: 600px)').matches,
    still = () => Motion.still(),
    // Verschiebung nach unten aus einer transform-Angabe (matrix(…) bzw. none)
    ty = (m) => {
      const v = /matrix(3d)?\(([^)]+)\)/.exec(m || '');
      return v ? +v[2].split(',')[v[1] ? 13 : 5] || 0 : 0;
    },
    // Gummiband wie bei iOS: je weiter, desto zäher, nie mehr als h
    rub = (x, h) => (1 - 1 / ((x * 0.55) / h + 1)) * h,
    sig = (d) => d.className + '|' + ((d.querySelector('h3') || {}).textContent || '');
  let closing = false,
    run = [], // laufende Bewegungen des Fensters
    timer = 0,
    shown = '', // welcher Inhalt gerade zu sehen ist (Klasse + Überschrift)
    keep = null, // Fenster mit Eingaben: () => true, solange etwas geändert ist
    drag = null,
    eat = false; // nach dem Ziehen bzw. Tipp auf den Hintergrund den Klick verschlucken

  const stop = () => {
    clearTimeout(timer);
    run.forEach((a) => {
      try {
        a.cancel();
      } catch (e) {}
    });
    run = [];
  };
  const play = (el, kf, o) => {
    const a = el.animate(kf, o);
    run.push(a);
    return a;
  };
  // wo das Fenster gerade steht, auch mitten in einer Bewegung
  const at = (d) => {
    const s = getComputedStyle(d);
    return { transform: s.transform || 'none', opacity: +s.opacity };
  };
  // Abdunklung beim Ziehen mitblenden (motion.css: dialog::backdrop mit --sk, erbt vom Fenster): 0 = voll, 1 = weg
  const dim = (d, k) => (k == null ? d.style.removeProperty('--sk') : d.style.setProperty('--sk', Math.max(0, Math.min(1, k)).toFixed(3)));
  // sind im Fenster Eingaben geändert, die noch nicht gespeichert sind?
  const held = () => {
    try {
      return !!(keep && keep());
    } catch (e) {
      return false;
    }
  };
  // Hinweis, dass hier „Speichern“ (oder bewusst „Abbrechen“) gefragt ist: der Speichern-Knopf hüpft kurz
  function nudge(d) {
    const b = d.querySelector('.bt.pr');
    if (!b) return;
    try {
      b.animate(still() ? [{ opacity: 1 }, { opacity: 0.45 }, { opacity: 1 }] : [{ transform: 'none' }, { transform: 'scale(1.1)', offset: 0.3 }, { transform: 'none' }], {
        duration: still() ? 300 : 420,
        easing: 'ease-out',
      });
    } catch (e) {}
  }

  // ---------- Öffnen ----------
  function come(d, from) {
    if (still()) return play(d, [{ opacity: from ? from.opacity : 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' });
    if (big()) return play(d, [from || { opacity: 0, transform: 'scale(0.94)' }, { opacity: 1, transform: 'none' }], Motion.ease('snappy'));
    play(d, [{ transform: from ? from.transform : 'translateY(100%)' }, { transform: 'none' }], Motion.ease('sheet'));
  }
  // Im offenen Fenster wechselt nur der Inhalt (Menü → Datenschutz): kurz einblenden
  function swap(d) {
    for (const c of d.children) c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
  }
  function open(o) {
    const d = dlg();
    if (!d) return;
    keep = (o && o.keep) || null;
    const back = closing, // wird gerade geschlossen: von der Stelle, wo es ist, zurück
      s = sig(d),
      neu = s !== shown;
    shown = s;
    let from = null;
    if (back) {
      try {
        from = at(d);
      } catch (e) {}
      closing = false;
      d.classList.remove('closing');
      stop();
    } else if (d.open) {
      if (neu)
        try {
          swap(d);
        } catch (e) {}
      return;
    }
    if (!d.open) {
      d.showModal();
      from = null;
      // Auf Touch-Geräten den Fokus aufs Fenster selbst legen: Sonst zeigt iOS um den ersten Knopf einen blauen Rahmen,
      // als wäre er gewählt. Mit Tastatur (Mac) bleibt er wie gewohnt auf dem ersten Knopf.
      try {
        if (matchMedia('(hover: none)').matches && d.querySelector(':focus')) {
          d.tabIndex = -1;
          d.focus({ preventScroll: true });
        }
      } catch (e) {}
    }
    try {
      come(d, from);
      if (back && neu) swap(d);
    } catch (e) {}
  }

  // ---------- Schließen ----------
  // v: Tempo beim Loslassen in px/s (nach unten positiv); ohne v (Tipp, Escape) aus dem Stand
  function leave(d, v) {
    const from = at(d);
    stop();
    if (still()) {
      play(d, [{ opacity: from.opacity }, { opacity: 0 }], { duration: 160, easing: 'ease-in', fill: 'forwards' });
      return 160;
    }
    if (big()) {
      play(d, [from, { opacity: 0, transform: 'scale(0.96)' }], { duration: 180, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' });
      return 180;
    }
    const y = ty(from.transform),
      s = Motion.spring(0.3, 1, (v || 0) / Math.max(1, d.offsetHeight - y));
    play(d, [{ transform: from.transform }, { transform: 'translateY(100%)' }], { duration: s.duration, easing: s.easing, fill: 'forwards' });
    return s.cut; // fast ganz unten: dann schon zu, der Rest wäre nur noch ein Streifen am Rand
  }
  function close(v) {
    const d = dlg();
    if (!d || !d.open || closing) return;
    closing = true;
    d.classList.remove('drag');
    d.classList.add('closing');
    let ms = 0;
    try {
      ms = leave(d, v);
    } catch (e) {
      ms = 0;
    }
    timer = setTimeout(done, ms);
  }
  function done() {
    const d = dlg();
    if (!closing) return;
    closing = false;
    if (d.open) d.close(); // erst zu (unsichtbar), dann räumt der close-Listener die Bewegung weg
  }
  // Wegwischen, Escape, Tipp auf den Hintergrund: Sind Eingaben geändert, bleibt das Fenster offen und weist auf
  // „Speichern“ hin; „Abbrechen“ verwirft weiter bewusst (Sheet.close)
  function ask(v) {
    const d = dlg();
    if (!d || !d.open || closing) return;
    if (held()) return nudge(d);
    close(v);
  }

  // ---------- Ziehen (nur Handy) ----------
  function start(e) {
    const d = dlg();
    eat = false;
    drag = null;
    if (!d.open || closing || e.touches.length != 1 || big()) return;
    const t = e.touches[0],
      el = e.target;
    // auf der Abdunklung: nur Tippen (schließt). Wischen dort darf die Seite dahinter nicht schieben.
    if (t.clientY < d.getBoundingClientRect().top) return (drag = { bg: true, x: t.clientX, y: t.clientY, far: 0 });
    if (!el.closest || el.closest('input, textarea, select')) return; // Text bearbeiten, Auswahl öffnen
    // scrollbarer Bereich unter dem Finger (z. B. .dbody), bis hinauf zum Fenster selbst
    let sc = null;
    for (let x = el; x && !sc; x = x === d ? null : x.parentElement)
      if (x.scrollHeight > x.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(x).overflowY)) sc = x;
    drag = { x: t.clientX, y: t.clientY, sc, top: !sc || sc.scrollTop <= 0, on: false, pts: [], h: d.offsetHeight, cur: 0 };
  }
  function move(e) {
    const g = drag,
      d = dlg();
    if (!g || !e.touches.length) return;
    const t = e.touches[0],
      dx = t.clientX - g.x,
      dy = t.clientY - g.y;
    if (g.bg) {
      e.preventDefault(); // Tippen schließt trotzdem: end() erkennt es selbst, ohne den Klick
      g.far = Math.max(g.far, Math.abs(dx), Math.abs(dy));
      return;
    }
    if (!g.on) {
      // im scrollbaren Inhalt nur nach unten und nur, wenn er ganz oben steht; sonst scrollt er
      if (g.sc && (!g.top || dy < -2)) return (drag = null);
      // Inhalt oben, Finger nach unten: iOS soll weder scrollen noch den Inhalt federn lassen. Erst ab 3 px: Auch ein
      // Tipp meldet oft eine winzige Bewegung, und wird die verhindert, fällt bei iOS der Klick aus.
      if (g.sc && dy >= 3) e.preventDefault();
      if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return; // noch ein Tipp
      if (Math.abs(dx) > Math.abs(dy)) return (drag = null);
      // los: von der Stelle, wo das Fenster gerade ist (auch mitten im Hereinkommen)
      const y0 = ty(at(d).transform);
      stop();
      g.on = true;
      g.base = y0;
      g.y = t.clientY;
      g.keep = held(); // geänderte Eingaben: nur Gummiband, kein Schließen
      eat = true;
      d.classList.add('drag');
    }
    e.preventDefault();
    const raw = g.base + t.clientY - g.y,
      y = raw >= 0 ? (g.keep ? rub(raw, g.h) : raw) : -rub(-raw, g.h);
    d.style.transform = `translateY(${y}px)`;
    g.cur = y;
    g.pts.push([e.timeStamp || Date.now(), y]);
    if (g.pts.length > 8) g.pts.shift();
    if (!g.keep) dim(d, Math.max(0, y) / g.h);
  }
  // Tempo der letzten ~80 ms in px/s
  function speed(p) {
    const b = p[p.length - 1],
      a = p.find((q) => b[0] - q[0] <= 80) || b;
    return b[0] - a[0] > 8 ? ((b[1] - a[1]) / (b[0] - a[0])) * 1000 : 0;
  }
  function end() {
    const g = drag,
      d = dlg();
    drag = null;
    if (!g) return;
    if (g.bg) {
      // Tipp auf die Abdunklung: wie der Klick, aber ohne ihn (der fällt aus, wenn sich der Finger etwas bewegt hat)
      if (g.far >= 10) return;
      eat = true;
      setTimeout(() => (eat = false), 400);
      return ask();
    }
    if (!g.on) return;
    setTimeout(() => (eat = false), 400); // nur den Klick direkt nach dem Loslassen verschlucken
    d.classList.remove('drag');
    const y = g.cur,
      v = g.pts.length ? speed(g.pts) : 0;
    // weit genug (ein Viertel) und nicht zurückgeschoben, oder schnell nach unten gewischt: zu
    if (!g.keep && y > 0 && (v > 650 || (y > g.h * 0.25 && v > -250))) return close(v);
    if (g.keep && y > 20) nudge(d);
    d.style.transform = '';
    dim(d, null);
    if (Math.abs(y) < 0.5) return;
    const s = still() ? { easing: 'ease-out', duration: 200 } : Motion.spring(0.42, 0.86, -v / y);
    try {
      play(d, [{ transform: `translateY(${y}px)` }, { transform: 'none' }], { duration: s.duration, easing: s.easing });
    } catch (x) {}
  }

  // ---------- Bildschirmtastatur (iPhone) ----------
  // Sie legt sich über das unten verankerte Blatt. Solange ein Fenster offen ist, sitzt es deshalb auf der Tastatur:
  // --kb hebt es um ihre Höhe, --vh begrenzt es auf den sichtbaren Teil (style.css). Es gleitet dabei weich an die neue
  // Stelle, und das Feld mit dem Cursor rückt in Sicht.
  function kb() {
    const d = dlg(),
      v = typeof visualViewport != 'undefined' ? visualViewport : null;
    if (!d || !v) return;
    // Mit zwei Fingern vergrößert (scale > 1) schrumpft der sichtbare Teil auch: das ist keine Tastatur
    const k = d.open && !big() && !(v.scale > 1.01) ? Math.max(0, Math.round(innerHeight - v.height - v.offsetTop)) : 0,
      was = parseFloat(d.style.getPropertyValue('--kb')) || 0;
    if (Math.abs(k - was) < 2) return;
    const a = d.open ? d.getBoundingClientRect().top : 0; // wo es gerade zu sehen ist, auch mitten in einer Bewegung
    if (k > 1) {
      d.style.setProperty('--kb', k + 'px');
      d.style.setProperty('--vh', Math.round(v.height) + 'px');
    } else {
      d.style.removeProperty('--kb');
      d.style.removeProperty('--vh');
    }
    if (!d.open || closing || (drag && drag.on)) return;
    stop();
    const b = d.getBoundingClientRect().top;
    if (!still() && Math.abs(a - b) > 1) play(d, [{ transform: `translateY(${a - b}px)` }, { transform: 'none' }], Motion.ease('snappy'));
    const f = d.querySelector(':focus');
    if (f && f.scrollIntoView) f.scrollIntoView({ block: 'nearest' });
  }

  const d0 = typeof document != 'undefined' && document.getElementById && dlg();
  if (d0) {
    // Escape (bzw. die Zurück-Geste mancher Geräte): wie „Schließen“, mit Bewegung; bei geänderten Eingaben nicht
    d0.addEventListener('cancel', (e) => {
      e.preventDefault();
      ask();
    });
    // Nach dem Ziehen keinen Knopf auslösen; Tipp auf den abgedunkelten Hintergrund schließt
    d0.addEventListener(
      'click',
      (e) => {
        if (!eat) return;
        eat = false;
        e.stopImmediatePropagation(); // auch den Hintergrund-Klick unten auf demselben Element (sonst zweimal ask)
        e.preventDefault();
      },
      true,
    );
    d0.addEventListener('click', (e) => {
      if (e.target !== d0 || closing) return;
      const r = d0.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) ask();
    });
    d0.addEventListener('touchstart', (e) => safe(start, e), { passive: true });
    d0.addEventListener('touchmove', (e) => safe(move, e), { passive: false });
    d0.addEventListener('touchend', () => safe(end));
    d0.addEventListener('touchcancel', () => safe(end));
    // Zu ist zu (auch wenn jemand close() direkt aufruft): Bewegungen und Reste aufräumen. Ist es schon wieder offen
    // (gleich danach neu geöffnet), gehört alles schon zum neuen Fenster.
    d0.addEventListener('close', () => {
      if (d0.open) return;
      closing = false;
      stop();
      drag = null;
      shown = '';
      keep = null;
      d0.classList.remove('closing', 'drag');
      d0.style.transform = '';
      for (const p of ['--sk', '--kb', '--vh']) d0.style.removeProperty(p);
    });
    if (typeof visualViewport != 'undefined' && visualViewport) {
      visualViewport.addEventListener('resize', () => safe(kb));
      visualViewport.addEventListener('scroll', () => safe(kb));
    }
  }
  function safe(f, ...a) {
    try {
      f(...a);
    } catch (e) {
      drag = null;
    }
  }

  return {
    open,
    close: () => close(),
    shown: () => {
      const d = dlg();
      return !!d && d.open && !closing;
    },
  };
})();

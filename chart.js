// chart.js – Verlauf der Hochrechnung: record(G) merkt sich jede neue Gesamtpunktzahl in st.h (höchstens HIST_MAX),
// trend() baut das HTML der Grafik (Handy-Fassung und breite Fassung für iPad/Mac). Aussehen: chart.css, Bewegung:
// motion-verlauf.js. Aufgerufen aus views.js ov().
const HIST_MAX = 40;

function record(G) {
  const h = (st.h = Array.isArray(st.h) ? st.h : []);
  if (h.length && h[h.length - 1][1] === G) return false;
  h.push([Date.now(), G]);
  if (h.length > HIST_MAX) h.splice(0, h.length - HIST_MAX);
  return true;
}

const noteExact = (G) => Math.max(1, (1020 - G) / 180);

function trend() {
  const h = (Array.isArray(st.h) ? st.h : [])
    .filter((p) => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1]))
    .slice(-HIST_MAX);
  if (h.length < 2) {
    return '<div class="trend flat"><p class="trend__hint">Hier erscheint dein Verlauf, sobald sich die Hochrechnung ändert.</p></div>';
  }
  const n = h.length,
    v = h.map((p) => noteExact(p[1])),
    lo = Math.min(...v),
    hi = Math.max(...v),
    span = Math.max(hi - lo, 0.3),
    mid = (hi + lo) / 2,
    // Eine Grafik der Breite W × H; PL/PR Abstand links/rechts, PY oben/unten. edge: Fläche bis an beide Ränder ziehen.
    // Im Fenster .trend__plot (overflow: hidden) liegt .trend__in mit Linie, Fläche und dem Endpunkt .trend__pt als
    // eigenem Element (in Prozent der Grafik): So kann motion.js den Verlauf allein mit transform aufbauen lassen
    // (Fenster gleitet auf, Endpunkt poppt). data-p0: wo der vorige Punkt lag (Anteil der Breite), ab dort wächst die
    // Linie, wenn nur ein neuer Punkt dazukam.
    plot = (W, H, PL, PR, PY, id, wide, edge) => {
      const x = (i) => PL + (i * (W - PL - PR)) / (n - 1),
        y = (val) => H / 2 + ((val - mid) / span) * (H - 2 * PY),
        pts = v.map((val, i) => [x(i), y(val)]);
      let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
      for (let i = 1; i < n; i++) {
        const [x0, y0] = pts[i - 1],
          [x1, y1] = pts[i],
          m = (x1 - x0) / 2;
        d += ` C${(x0 + m).toFixed(1)} ${y0.toFixed(1)} ${(x1 - m).toFixed(1)} ${y1.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
      }
      const last = pts[n - 1],
        area = edge
          ? `M0 ${pts[0][1].toFixed(1)} ${d.replace(/^M/, 'L')} L${W} ${last[1].toFixed(1)} L${W} ${H} L0 ${H} Z`
          : `${d} L${last[0].toFixed(1)} ${H} L${pts[0][0].toFixed(1)} ${H} Z`,
        pc = (a, b) => ((a / b) * 100).toFixed(2) + '%';
      return `<div class="trend__plot${wide ? ' trend__wide' : ''}" data-p0="${(pts[n - 2][0] / W).toFixed(4)}"><div class=trend__in><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Verlauf der Hochrechnung: ${label}">
      <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".28"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
      <path class="trend__area" d="${area}" fill="url(#${id})"/>
      <path class="trend__line" d="${d}"/>
    </svg><i class=trend__pt style="left:${pc(last[0], W)};top:${pc(last[1], H)}"></i></div></div>`;
    };
  const dG = h[n - 1][1] - h[0][1],
    cls = dG > 0 ? 'up' : dG < 0 ? 'down' : 'flat',
    dn = Math.round(Math.abs(v[n - 1] - v[0]) * 10) / 10,
    label =
      dG == 0
        ? 'unverändert'
        : (dG > 0 ? '▲ ' : '▼ ') +
          (dn
            ? f1(dn) + (dG > 0 ? ' besser' : ' schlechter')
            : Math.abs(dG) + (dG > 0 ? ' Punkte mehr' : ' Punkte weniger')),
    since = new Date(h[0][0]).toLocaleDateString('de-DE', {
      day: '2-digit',
      month: '2-digit',
    });
  // data-key: welcher Verlauf (motion.js zeichnet ihn nur beim ersten Zeigen und wenn er sich geändert hat);
  // data-prev: derselbe ohne den letzten Punkt (dann wächst nur das neue Stück)
  const id = (m) => `${h[0][0]}.${h[m - 1][0]}.${m}`;
  return `<div class="trend ${cls}" data-key="${id(n)}" data-prev="${id(n - 1)}">
    <div class="trend__head"><span>Verlauf</span><b>${label}</b></div>
    ${plot(300, 140, 2, 12, 14, 'trendfill', false, true)}
    ${plot(900, 190, 2, 14, 16, 'trendfill2', true, true)}
    <div class="trend__foot"><span>seit ${since}</span><span>jetzt</span></div>
  </div>`;
}

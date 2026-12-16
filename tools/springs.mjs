// tools/springs.mjs – Federkurven wie SwiftUI .spring(response:dampingFraction:) als CSS linear() + Dauer bis zur Ruhe.
//   node tools/springs.mjs        gibt den fertigen Block für motion.css aus (@supports … :root { --spring-… })
// Masse 1, Steifigkeit k = (2π/response)², Dämpfung c = 4π·ζ/response, Start 0, Ziel 1, Startgeschwindigkeit 0.
// Gerechnet am 16.12.2026 für Paket 4 (Obsidian „Abi-Rechner Bewegungskonzept“); tests/bewegung-kern.test.js prüft, dass
// motion.css genau diese Werte enthält. motion.js rechnet dieselbe Feder zur Laufzeit mit Startgeschwindigkeit
// (Fenster loslassen), siehe Motion.spring().
import { pathToFileURL } from 'node:url';

export const spring = (response, zeta, eps = 0.001) => {
  const k = ((2 * Math.PI) / response) ** 2,
    c = (4 * Math.PI * zeta) / response,
    dt = 1 / 2400;
  let x = 0,
    v = 0,
    t = 0,
    settle = 0;
  const pts = [];
  while (t < 3) {
    const a = -k * (x - 1) - c * v; // Ziel 1
    v += a * dt;
    x += v * dt;
    t += dt;
    pts.push([t, x]);
    if (Math.abs(1 - x) > eps || Math.abs(v) > eps * 10) settle = t;
  }
  const T = Math.ceil(settle * 100) / 100,
    n = 40,
    out = [];
  for (let i = 0; i <= n; i++) {
    const tt = (T * i) / n,
      p = pts.find(([q]) => q >= tt) || pts[pts.length - 1];
    out.push(i === n ? 1 : +p[1].toFixed(4));
  }
  const max = Math.max(...pts.filter(([q]) => q <= T).map(([, y]) => y)),
    t95 = pts.find(([, y]) => y >= 0.95)[0];
  return { T, t95: +t95.toFixed(3), overshoot: +((max - 1) * 100).toFixed(1), css: `linear(${out.join(', ')})` };
};

// Die vier Federn der App. pop mit Dämpfung 0,62 statt 0,55: knapp 8 % Überschwingen statt 12,5 %, leiser.
export const SPRINGS = [
  ['snappy', 0.3, 1, 'Umschalter, Seiten-/Wochenwechsel, Druck loslassen'],
  ['sheet', 0.42, 0.86, 'Fenster von unten, Zurückfedern'],
  ['pop', 0.3, 0.62, 'Haken, gewählte Note, Endpunkt im Verlauf'],
  ['soft', 0.45, 1, 'Zahl, Fortschrittsbalken, Verlauf'],
];

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const lines = SPRINGS.map(([name, r, z, what]) => {
    const s = spring(r, z);
    console.error(`${name} (${what}): response ${r} s, Dämpfung ${z} → Ruhe nach ${s.T} s, 95 % nach ${s.t95} s, Überschwingen ${s.overshoot} %`);
    return `    --spring-${name}: ${s.css};\n    --spring-${name}-t: ${s.T}s;`;
  });
  console.log(`@supports (transition-timing-function: linear(0, 1)) {\n  :root {\n${lines.join('\n')}\n  }\n}`);
}

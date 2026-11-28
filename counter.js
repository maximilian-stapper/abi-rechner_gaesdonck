/* =============================================================================
 * counter.js – anonymer Aufrufzähler. Modul Counter
 *
 * Weg: App → Zähler-Worker (worker/count-worker.js, eigener Cloudflare-Worker mit D1-Datenbank).
 * start() (aus main.js) meldet einen Aufruf (POST /hit) und merkt sich die Antwort nur im Arbeitsspeicher.
 * menu() zeigt sie ganz klein mit line(); kommt sie erst später an, trägt fill() sie nach.
 *
 * Gezählt wird
 *   - jedes Laden der Seite, auch Neu laden und Zurück/Vor: Räumt das Handy die App im Hintergrund weg, lädt es
 *     sie beim nächsten Öffnen so wieder, das ist von einem neuen Aufruf nicht zu unterscheiden;
 *   - jede Rückkehr in die App, die mindestens AWAY im Hintergrund war (Home-Bildschirm-App und offene Tabs
 *     laden beim Antippen oft tagelang nicht neu).
 * Nicht gezählt wird das automatische Neuladen nach einem Update (kommt von genau dieser Seite).
 * Kommt ein Aufruf nicht an (kein Netz), bleibt er offen und wird nachgeholt, solange die App läuft.
 *
 * Kein Cookie, nichts im Browserspeicher, keine ID: gezählt werden Aufrufe, keine Personen.
 * Außerhalb von GitHub Pages (lokale Vorschau) passiert nichts.
 * ========================================================================== */
const Counter = (() => {
  'use strict';
  const WORKER = 'https://count-worker.maximilian-stapper.workers.dev',
    HOME = 'maximilian-stapper.github.io',
    AWAY = 5 * 60e3, // so lange im Hintergrund: die Rückkehr ist ein neuer Aufruf
    RETRY = [3e3, 15e3]; // direkt nach dem Aufwachen hat das Handy oft noch kein Netz
  let data = null, // { total }
    busy = false,
    owed = false, // ein Aufruf ist noch nicht gemeldet
    tries = 0,
    left = 0; // seit wann im Hintergrund (Date.now()), 0 = sichtbar

  const live = () => location.protocol === 'https:' && location.hostname === HOME;

  // Automatisches Neuladen nach einem Update (index.html)? Nur frisch: Beim späteren Wiederherstellen dieser
  // Seite (reload, back_forward) bleibt der Referrer stehen, das ist dann aber ein echter Aufruf.
  function updated() {
    try {
      const nav = performance.getEntriesByType('navigation')[0];
      if (nav && nav.type !== 'navigate') return false;
      const r = document.referrer ? new URL(document.referrer) : null;
      return !!r && r.origin === location.origin && r.pathname === location.pathname;
    } catch (e) {
      return false;
    }
  }

  // Offenen Aufruf melden, sonst nur lesen. Ohne Body und ohne eigene Header: einfache Anfrage, kein
  // CORS-Vorabaufruf. keepalive: kommt auch an, wenn die Seite gleich danach für ein Update neu lädt.
  function ask() {
    if (busy) return Promise.resolve(data);
    const hit = owed;
    let ok = false;
    busy = true;
    owed = false;
    return fetch(WORKER + (hit ? '/hit' : '/count'), hit ? { method: 'POST', keepalive: true } : {})
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!j || !j.ok || !Number.isFinite(j.total)) return;
        ok = true;
        data = { total: j.total };
      })
      .catch(() => {})
      .then(() => {
        busy = false;
        fill();
        if (ok) return owed ? ask() : data; // inzwischen kam ein Aufruf dazu
        if (hit) owed = true;
        if (owed && tries < RETRY.length) setTimeout(() => owed && ask(), RETRY[tries++]);
        return data;
      });
  }
  function hit() {
    owed = true;
    tries = 0;
    return ask();
  }

  const num = (n) => Number(n).toLocaleString('de-DE');
  const text = () => (data ? `${num(data.total)} ${data.total === 1 ? 'Aufruf' : 'Aufrufe'}` : '');

  function away() {
    if (!left) left = Date.now();
  }
  function back() {
    const t = left;
    left = 0;
    if (t && Date.now() - t >= AWAY) return hit();
    if (owed) return ask();
  }

  function start() {
    if (!live()) return;
    document.addEventListener('visibilitychange', () => (document.visibilityState === 'hidden' ? away() : back()));
    addEventListener('pagehide', away);
    addEventListener('pageshow', (e) => e.persisted && back()); // Seite aus dem Vor/Zurück-Speicher
    addEventListener('online', () => owed && ask());
    return updated() ? ask() : hit();
  }
  // Zeile fürs Menü (leer, solange keine Zahl da ist; fehlt sie noch, wird sie nachgeladen)
  function line() {
    if (!live()) return '';
    if (!data || owed) ask();
    return `<small class=cnt data-cnt>${text()}</small>`;
  }
  function fill() {
    document.querySelectorAll('[data-cnt]').forEach((el) => (el.textContent = text()));
  }

  return { start, line, fill, _t: { updated, text, live } };
})();

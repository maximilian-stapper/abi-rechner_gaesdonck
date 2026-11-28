// loader.js – Ladebildschirm ausblenden (eigene Datei, weil die CSP keine Skripte in der Seite erlaubt)
(() => {
  const loader = document.getElementById("loader");
  const MIN_MS =
    parseFloat(getComputedStyle(loader).getPropertyValue("--time")) *
    1000;
  const FADE_MS = 250;
  const start = performance.now();
  const hide = () => {
    // Die Kästen zoomen auf, während das Logo ausblendet (motion.js)
    if (typeof Motion !== "undefined") Motion.replay();
    loader.classList.add("is-hidden");
    setTimeout(() => loader.remove(), FADE_MS + 50);
  };
  const onReady = () =>
    setTimeout(hide, Math.max(0, MIN_MS - (performance.now() - start)));
  if (document.readyState === "complete") onReady();
  else window.addEventListener("load", onReady);
})();

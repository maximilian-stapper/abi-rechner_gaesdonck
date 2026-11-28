// boot.js – Update-Prüfung, läuft als Erstes im <head> (eigene Datei, weil die CSP keine Skripte in der Seite erlaubt)
// Neue Version auf GitHub Pages? Dann einmal frisch laden. Die Home-Bildschirm-App hält alte Dateien
// sonst lange fest. Version setzen: node tools/bump-version.mjs (schreibt sie hier und in version.json).
(() => {
  const mine = document.querySelector('meta[name="app-version"]').content;
  const check = () => {
    if (!mine || location.protocol === "file:" || document.querySelector("dialog[open]")) return;
    fetch("version.json?t=" + Date.now(), { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        const v = j && j.v;
        if (!v || v === mine) return;
        try {
          if (sessionStorage.getItem("abirechner.update") === v) return; // pro Sitzung nur ein Versuch
          sessionStorage.setItem("abirechner.update", v);
        } catch (e) {}
        location.replace(location.pathname + "?v=" + encodeURIComponent(v));
      })
      .catch(() => {});
  };
  addEventListener("load", check);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") check();
  });
})();

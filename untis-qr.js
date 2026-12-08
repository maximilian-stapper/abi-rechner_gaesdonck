/* =============================================================================
 * untis-qr.js – QR-Code aus Untis auf dem Gerät lesen (Kamera oder Bild). Reine Logik, kein HTML.
 *
 * Der QR-Code (Untis → Profil → Freigaben → Zugriff über Untis Mobile) enthält
 *   untis://setschool?url=gaesdonck.webuntis.com&school=gaesdonck&user=…&key=…&schoolNumber=…
 * Gelesen wird er nur hier im Browser: kein Server, keine KI, kein Upload. Was der Text bedeutet, prüft
 * UntisMobile.parseQr (untis-mobile.js), übernommen wird er in untis-ui.js (useQr).
 *
 * Lesen: mit BarcodeDetector, wo der Browser ihn hat (Android/Chrome), sonst mit jsQR.js (Apache-2.0,
 * siehe THIRD-PARTY-LICENSES.txt). jsQR wird erst beim ersten Scan nachgeladen, damit die Seite schnell bleibt.
 *
 *   UntisQr.fromFile(file)          → Promise<Text>     (Foto oder Bildschirmfoto)
 *   UntisQr.camera(video, accept)   → { done: Promise<Text|''>, stop() }   ('' = abgebrochen)
 * Fehler tragen e.code: QR_LIB QR_FILE QR_NONE CAM
 * ========================================================================== */
const UntisQr = (() => {
  'use strict';
  const err = (code, msg) => Object.assign(new Error(msg), { code });
  const MAX = 1200; // größere Bilder werden verkleinert, der QR-Code bleibt gut lesbar

  // ---------- jsQR erst bei Bedarf laden ----------
  let lib = null;
  function loadLib() {
    if (typeof jsQR === 'function') return Promise.resolve(jsQR);
    if (lib) return lib;
    lib = new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = 'jsQR.js';
      s.onload = () => (typeof jsQR === 'function' ? ok(jsQR) : no(err('QR_LIB', 'Das Lesemodul für QR-Codes ist beschädigt. Lade die Seite neu.')));
      s.onerror = () => {
        lib = null;
        no(err('QR_LIB', 'Das Lesemodul für QR-Codes konnte nicht geladen werden. Prüfe die Internetverbindung und lade die Seite neu.'));
      };
      document.head.appendChild(s);
    });
    return lib;
  }

  // ---------- Eingebauter Leser des Browsers, falls vorhanden ----------
  let det;
  function detector() {
    if (det !== undefined) return det;
    try {
      det = typeof BarcodeDetector === 'function' ? new BarcodeDetector({ formats: ['qr_code'] }) : null;
    } catch (e) {
      det = null;
    }
    return det;
  }

  // Bild, Video oder Canvas lesen → Text oder ''
  async function read(src, w, h, canvas) {
    const d = detector();
    if (d) {
      try {
        const r = await d.detect(src);
        if (r && r[0] && r[0].rawValue) return String(r[0].rawValue);
      } catch (e) {} // dann eben mit jsQR
    }
    if (!w || !h) return '';
    const q = await loadLib(),
      c = canvas || document.createElement('canvas'),
      k = Math.min(1, MAX / Math.max(w, h));
    c.width = Math.max(1, Math.round(w * k));
    c.height = Math.max(1, Math.round(h * k));
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(src, 0, 0, c.width, c.height);
    const img = x.getImageData(0, 0, c.width, c.height),
      r = q(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' });
    return r && r.data ? String(r.data) : '';
  }

  // ---------- Foto oder Bildschirmfoto ----------
  async function fromFile(file) {
    if (!file || (file.type && !/^image\//.test(file.type))) throw err('QR_FILE', 'Bitte ein Bild wählen (Foto oder Bildschirmfoto des QR-Codes).');
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((ok, no) => {
        const i = new Image();
        i.onload = () => ok(i);
        i.onerror = () => no(err('QR_FILE', 'Das Bild konnte nicht geöffnet werden. Nimm ein Bildschirmfoto (PNG oder JPG).'));
        i.src = url;
      });
      const t = await read(img, img.naturalWidth, img.naturalHeight);
      if (!t) throw err('QR_NONE', 'Auf dem Bild wurde kein QR-Code gefunden. Schneide es auf den QR-Code zu oder nimm die Kamera.');
      return t;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // ---------- Kamera: liest laufend, bis accept(text) passt; stop() bricht ab ----------
  function camera(video, accept) {
    let stream = null,
      stopped = false,
      timer = 0;
    const canvas = document.createElement('canvas'),
      stop = () => {
        stopped = true;
        clearTimeout(timer);
        if (stream) stream.getTracks().forEach((t) => t.stop());
        stream = null;
        if (video) video.srcObject = null;
      };
    const done = (async () => {
      if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia))
        throw err('CAM', 'Hier lässt sich die Kamera nicht öffnen. Mach ein Bildschirmfoto vom QR-Code und tippe auf „Bild wählen“.');
      if (!detector()) await loadLib(); // vorher laden, damit der erste Blick schon zählt
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      } catch (e) {
        throw err('CAM', e && e.name === 'NotAllowedError'
          ? 'Die Kamera ist nicht erlaubt. Erlaube sie in den Einstellungen oder nimm „Bild wählen“.'
          : 'Die Kamera ließ sich nicht öffnen. Nimm „Bild wählen“.');
      }
      if (stopped) {
        stop();
        return '';
      }
      video.setAttribute('playsinline', '');
      video.muted = true;
      video.srcObject = stream;
      await video.play().catch(() => {});
      return new Promise((ok, no) => {
        const tick = async () => {
          if (stopped) return ok('');
          try {
            if (video.readyState >= 2 && video.videoWidth) {
              const t = await read(video, video.videoWidth, video.videoHeight, canvas);
              if (t && (!accept || accept(t))) {
                stop();
                return ok(t);
              }
            }
          } catch (e) {
            stop();
            return no(e);
          }
          timer = setTimeout(tick, 200);
        };
        tick();
      });
    })();
    done.catch(stop);
    return { done, stop };
  }

  return { fromFile, camera, read };
})();

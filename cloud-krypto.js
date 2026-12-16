/* =============================================================================
 * cloud-krypto.js – Verschlüsselung der automatischen Sicherung, nur im Browser (Web Crypto). Modul CloudKrypto
 *
 * Wiederherstellungscode (128 Bit Zufall, 28 Zeichen mit Prüfzeichen): newCode, format, parse, can.
 * Aus dem Code per HKDF zwei unabhängige Werte (derive/keys): Kennung des Eintrags auf dem Server und AES-GCM-Schlüssel;
 * seal/unseal ver- und entschlüsseln. Kein Netz, kein Zustand. Genutzt nur von cloud.js (Erklärung dort im Kopf).
 * ========================================================================== */
const CloudKrypto = (() => {
  'use strict';
  const err = (code, msg) => Object.assign(new Error(msg), { code }); // wie in cloud.js
  const enc = new TextEncoder(),
    dec = new TextDecoder(),
    rnd = (n) => crypto.getRandomValues(new Uint8Array(n)),
    b64u = (u8) => {
      let s = '';
      for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192));
      return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    },
    b64d = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)),
    can = () => typeof crypto !== 'undefined' && !!crypto.subtle;

  // Code: 16 Byte Zufall + 12 Bit Prüfsumme = 28 Zeichen (Crockford-Base32, ohne I L O U), in Vierergruppen
  const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  async function check12(u8) {
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', u8));
    return (h[0] << 4) | (h[1] >> 4);
  }
  async function format(u8) {
    let bits = [...u8].map((x) => x.toString(2).padStart(8, '0')).join('') + (await check12(u8)).toString(2).padStart(12, '0'),
      s = '';
    for (let i = 0; i < bits.length; i += 5) s += ABC[parseInt(bits.slice(i, i + 5), 2)];
    return s.match(/.{4}/g).join('-');
  }
  const newCode = () => format(rnd(16));
  // Eingabe → 16 Byte oder null (vertippt); Groß/klein, Striche und Leerzeichen egal, O = 0, I und L = 1
  async function parse(text) {
    const s = String(text || '').toUpperCase().replace(/[\s\-–—.]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
    if (s.length !== 28) return null;
    let bits = '';
    for (const c of s) {
      const i = ABC.indexOf(c);
      if (i < 0) return null;
      bits += i.toString(2).padStart(5, '0');
    }
    const u8 = Uint8Array.from({ length: 16 }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8), 2));
    return (await check12(u8)) === parseInt(bits.slice(128), 2) ? u8 : null;
  }
  // Code → Kennung (geht an den Server) und Schlüssel (bleibt hier). HKDF: aus dem einen folgt nichts über den anderen
  async function derive(u8) {
    const base = await crypto.subtle.importKey('raw', u8, 'HKDF', false, ['deriveBits', 'deriveKey']),
      p = (info) => ({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('abi-rechner-sicherung-v1'), info: enc.encode(info) });
    return {
      id: b64u(new Uint8Array(await crypto.subtle.deriveBits(p('id'), base, 144))),
      key: await crypto.subtle.deriveKey(p('key'), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
    };
  }
  // Auf 4-KB-Schritte aufgefüllt (Leerzeichen, stören JSON nicht): die Länge verrät so fast nichts über den Inhalt
  async function seal(key, o) {
    const u = enc.encode(JSON.stringify(o)),
      pad = new Uint8Array(Math.ceil(u.length / 4096) * 4096).fill(32);
    pad.set(u);
    const iv = rnd(12),
      ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, pad)),
      out = new Uint8Array(12 + ct.length);
    out.set(iv);
    out.set(ct, 12);
    return b64u(out);
  }
  async function unseal(key, s) {
    const u = b64d(s);
    return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, key, u.slice(12))));
  }
  async function keys(code) {
    const u = await parse(code);
    if (!u) throw err('CODE', 'Der Code stimmt nicht. Er hat 28 Zeichen; prüfe, ob etwas vertippt ist.');
    return derive(u);
  }
  return { ABC, b64d, b64u, can, check12, dec, derive, enc, format, keys, newCode, parse, rnd, seal, unseal };
})();

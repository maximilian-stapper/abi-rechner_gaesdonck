// untis-worker.js – kleiner Proxy für den Untis-Planer (Cloudflare Worker)
//
// Läuft unter https://untis-worker.maximilian-stapper.workers.dev und spricht NUR mit gaesdonck.webuntis.com.
//
// Warum nötig? WebUntis erlaubt keine Browser-Aufrufe von fremden Seiten (CORS), und der Browser darf den
// Cookie-Header nicht selbst setzen. Der Worker leitet weiter und reicht die Untis-Cookies als Header
// X-Untis-Cookie hin und zurück.
//
// ROUTEN
//   GET  /ping                                  Erreichbarkeits- und Origin-Test
//   *    /gaesdonck.webuntis.com/WebUntis/...   Weiterleitung an Untis (mit Cookie- und Authorization-Header).
//                                               Die App ruft so jsonrpc_intern.do (Untis Mobile, Anmeldung mit
//                                               Einmalcode) und den Kalender-Link ab.
//
// Die frühere Route POST /login (Microsoft-Anmeldung mit E-Mail und Passwort) ist seit Dezember 2026 entfernt:
// Microsoft verlangt die Authenticator-App. Die App schickt seitdem kein Passwort mehr durch diesen Worker.
//
// Einrichten: Cloudflare → Workers → Worker „untis-worker“ → Code bearbeiten → diesen Code einfügen → Deploy.
// Die Adresse der Seite (nur Origin, ohne Pfad) muss unten in OK_ORIGINS stehen.
//
// BREMSE: Bindungen Rate Limiting RL_IP (1200 pro 60 s und Netz), RL_LOGIN (30 Anmeldungen pro 60 s und Netz), RL_MAIL (5
// pro 60 s und Benutzer) für Anmeldungen mit Untis-Passwort über die Weiterleitung. So taugt der Worker nicht zum
// Durchprobieren von Passwörtern. Schlüssel für RL_MAIL ist ein SHA-256-Wert des Benutzers; gespeichert wird hier nichts.
//
// DATENSCHUTZ: Der Worker speichert und loggt nichts. Logge keine Request-Bodies.

const OK_ORIGINS = [
  'https://maximilian-stapper.github.io', // GitHub-Pages-Adresse
  // 'http://localhost:8000',             // nur zum lokalen Testen
];
const UNTIS = 'gaesdonck.webuntis.com';
const SCHOOL = 'gaesdonck';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export default {
  async fetch(req, env = {}) {
    const origin = req.headers.get('Origin') || '';
    const cors = {
      'Access-Control-Allow-Origin': OK_ORIGINS.includes(origin) ? origin : OK_ORIGINS[0],
      'Access-Control-Allow-Headers': 'Content-Type, X-Untis-Cookie, Authorization',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Expose-Headers': 'X-Untis-Cookie',
      'Access-Control-Max-Age': '600',
      Vary: 'Origin',
    };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (!OK_ORIGINS.includes(origin)) return new Response('forbidden', { status: 403, headers: cors });

    const u = new URL(req.url);
    if (u.pathname === '/ping') return new Response('ok', { headers: { ...cors, 'Content-Type': 'text/plain' } });
    if (!(await free(env.RL_IP, network(req)))) return new Response('busy', { status: 429, headers: cors });

    // Aufbau: https://worker/gaesdonck.webuntis.com/WebUntis/...
    const [, host, ...rest] = u.pathname.split('/');
    if (String(host).toLowerCase() !== UNTIS || rest[0] !== 'WebUntis' || rest.includes('..')) return new Response('bad host', { status: 400, headers: cors });

    const h = new Headers({ 'Content-Type': req.headers.get('Content-Type') || 'application/json', 'User-Agent': UA });
    const ck = req.headers.get('X-Untis-Cookie');
    if (ck) h.set('Cookie', ck);
    const au = req.headers.get('Authorization');
    if (au) h.set('Authorization', au);

    if (req.method !== 'GET' && req.method !== 'POST') return new Response('bad method', { status: 405, headers: cors });
    const body = req.method === 'POST' ? await req.text() : undefined;
    if (body && body.length > 100000) return new Response('too large', { status: 413, headers: cors });
    // Anmeldungen mit Untis-Passwort (JSON-RPC, Formular) laufen durch die Bremse RL_MAIL/RL_LOGIN
    const who = loginUser(rest, body);
    if (who != null && (!(await free(env.RL_MAIL, await sha('u:' + who))) || !(await free(env.RL_LOGIN, network(req)))))
      return new Response('busy', { status: 429, headers: cors });

    let r;
    try {
      r = await fetch('https://' + UNTIS + '/' + rest.join('/') + u.search, {
        method: req.method,
        headers: h,
        body,
        redirect: 'manual',
      });
    } catch (e) {
      // Ohne diese Antwort sähe der Browser nur einen CORS-Fehler statt einer verständlichen Meldung
      return new Response('upstream error', { status: 502, headers: cors });
    }

    const out = new Headers(cors);
    out.set('Content-Type', r.headers.get('Content-Type') || 'application/json');
    const jar = setCookies(r.headers).map((c) => c.split(';')[0]).join('; ');
    if (jar) out.set('X-Untis-Cookie', jar);
    return new Response(r.body, { status: r.status, headers: out });
  },
};

const setCookies = (h) => (h.getSetCookie ? h.getSetCookie() : []);

// Bremse (Cloudflare Rate Limiting): true = darf. Fehlt die Bindung oder ist sie gestört, wird nicht gebremst.
// Netz des Aufrufers = IPv4-Adresse bzw. IPv6-Präfix /64; großzügig, weil im Schul-WLAN alle dieselbe Adresse haben.
const network = (req) => {
  const ip = req.headers.get('CF-Connecting-IP') || '';
  return ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip;
};
async function free(rl, key) {
  if (!rl) return true;
  try {
    return (await rl.limit({ key })).success;
  } catch (e) {
    return true;
  }
}

const sha = async (s) => {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  return [...h].map((x) => x.toString(16).padStart(2, '0')).join('');
};
// Benutzername, wenn die weitergeleitete Anfrage eine Anmeldung mit Passwort ist, sonst null
function loginUser(rest, body) {
  if (!body) return null;
  if (/j_spring_security_check/i.test(rest.join('/'))) return String(new URLSearchParams(body).get('j_username') || '').toLowerCase();
  if (!/jsonrpc/i.test(rest.join('/'))) return null;
  try {
    const j = JSON.parse(body);
    for (const x of Array.isArray(j) ? j : [j]) if (x && String(x.method).toLowerCase() === 'authenticate') return String((x.params && x.params.user) || '').toLowerCase();
  } catch (e) {}
  return null;
}

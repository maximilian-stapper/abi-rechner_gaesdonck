/* =============================================================================
 * untis-mobile.js – Anmeldung über den „Untis Mobile“-Schlüssel (reine Logik, kein HTML)
 *
 * WARUM: Die Gaesdonck meldet sich bei Untis über Microsoft an, und Microsoft verlangt seit Dezember 2026 die
 * Authenticator-App. Die Untis-Mobile-App meldet sich stattdessen mit einem geteilten Schlüssel an (WebUntis → Profil →
 * Freigaben → „Zugriff über Untis Mobile“ → QR-Code: Felder Benutzer und Schlüssel). Aus dem Schlüssel wird für jede
 * Anfrage ein Einmalcode (TOTP, RFC 6238) gebildet. So braucht es kein Passwort, und der Schlüssel verlässt das Gerät
 * nie, nur der Einmalcode. Den QR-Code liest untis-qr.js auf dem Gerät.
 *
 * Schnittstelle: POST <proxy>/<server>/WebUntis/jsonrpc_intern.do  (die „2017“-Methoden der Untis-Mobile-App).
 * ACHTUNG: Das ist eine inoffizielle, nicht dokumentierte Schnittstelle. Feldnamen sind aus anderen Projekten
 * übernommen und nicht gegen jede Schule geprüft. Darum liest der Code tolerant und liefert bei Abweichungen
 * eine Beschreibung der Antwortstruktur (nur Feldnamen, keine Inhalte) mit.
 * Liefert Stundenplan (getTimetable2017) und Hausaufgaben (getHomeWork2017) und meldet sich bei untis.js als Quelle
 * 'mobile' an: Untis.sync({ provider: 'mobile', auth: { user, key } }).
 * Geprüft am 8.12.2026 mit einem echten Schülerkonto der Gaesdonck (Feldnamen siehe parseTimetable/parseHomework).
 * ========================================================================== */
const UntisMobile = (() => {
  'use strict';
  const err = (code, msg) => Object.assign(new Error(msg), { code });

  // ---------- Einmalcode (TOTP, SHA-1, 6 Stellen, 30 Sekunden) ----------
  function b32(s) {
    const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567', clean = String(s || '').toUpperCase().replace(/[\s=-]/g, '');
    if (!clean || /[^A-Z2-7]/.test(clean)) throw err('KEY', 'Der Schlüssel ist ungültig. Er besteht nur aus Buchstaben A–Z und Ziffern 2–7.');
    let bits = '';
    for (const c of clean) bits += A.indexOf(c).toString(2).padStart(5, '0');
    const out = new Uint8Array(Math.floor(bits.length / 8));
    for (let i = 0; i < out.length; i++) out[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2);
    return out;
  }
  async function totp(secret, ms) {
    if (!(typeof crypto !== 'undefined' && crypto.subtle)) throw err('CRYPTO', 'Dieser Browser kann den Einmalcode nicht berechnen (Seite nur über https öffnen).');
    const key = await crypto.subtle.importKey('raw', b32(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
    const ctr = Math.floor((ms == null ? Date.now() : ms) / 30000), buf = new Uint8Array(8);
    for (let i = 7, c = ctr; i >= 0; i--, c = Math.floor(c / 256)) buf[i] = c % 256;
    const h = new Uint8Array(await crypto.subtle.sign('HMAC', key, buf)), o = h[19] & 15;
    const bin = ((h[o] & 0x7f) * 16777216) + (h[o + 1] << 16) + (h[o + 2] << 8) + h[o + 3];
    return String(bin % 1e6).padStart(6, '0');
  }

  // 'untis://setschool?url=gaesdonck.webuntis.com&school=gaesdonck&user=abc&key=ABCDEF&schoolNumber=123' → Teile
  function parseQr(text) {
    const m = /^\s*untis:\/\/setschool\?(.+?)\s*$/i.exec(String(text || ''));
    if (!m) return null;
    const p = new URLSearchParams(m[1]);
    return { server: p.get('url') || '', school: p.get('school') || '', user: p.get('user') || '', key: p.get('key') || '' };
  }

  // ---------- Anfrage ----------
  async function rpc(c, method, params) {
    if (!c.proxy || !c.server || !c.school) throw err('CONFIG', 'Server, Schule und Worker-Adresse fehlen.');
    if (!c.user || !c.key) throw err('CONFIG', 'Benutzer und Schlüssel aus Untis Mobile fehlen.');
    const now = Date.now(), otp = await totp(c.key, now);
    const url = c.proxy.replace(/\/+$/, '') + '/' + c.server + '/WebUntis/jsonrpc_intern.do?m=' + method + '&school=' + encodeURIComponent(c.school) + '&v=i2.2';
    const body = { id: 'abirechner', method, params: [Object.assign({}, params, { auth: { user: c.user, otp, clientTime: now } })], jsonrpc: '2.0' };
    let r;
    try {
      r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'omit' });
    } catch (e) {
      throw err('NET', 'Keine Verbindung zum Worker. Internet, Worker-Adresse und Freigabe (CSP, OK_ORIGINS) prüfen.');
    }
    if (!r.ok) throw err('HTTP', 'Untis oder der Worker antwortet mit Fehler ' + r.status + '.');
    let j;
    try {
      j = await r.json();
    } catch (e) {
      throw err('API', 'Die Antwort von Untis ist kein JSON.');
    }
    if (j && j.error) {
      const code = j.error.code;
      throw err(code === -8504 || /auth|otp|user/i.test(String(j.error.message)) ? 'AUTH' : 'API',
        'Untis lehnt die Anmeldung ab (' + (j.error.message || 'Fehler') + (code != null ? ', ' + code : '') + '). Benutzer und Schlüssel prüfen, außerdem die Uhrzeit des Geräts (sie muss stimmen).');
    }
    return j && j.result;
  }

  // Nur Feldnamen, nie Inhalte: hilft, falls die Schule andere Namen verwendet
  function shape(r) {
    if (!r || typeof r !== 'object') return 'leer';
    return Object.keys(r).slice(0, 12).map((k) => {
      const v = r[k];
      if (Array.isArray(v)) return k + '[' + v.length + (v[0] && typeof v[0] === 'object' ? ': ' + Object.keys(v[0]).slice(0, 10).join(', ') : '') + ']';
      return k;
    }).join('; ');
  }

  // ---------- Stammdaten: Fächer, Räume, Klassen, Lehrkräfte nach Kennung ----------
  const by = (a) => new Map((Array.isArray(a) ? a : []).map((x) => [x.id, x]));
  function master(...mds) {
    const m = { SUBJECT: new Map(), ROOM: new Map(), CLASS: new Map(), TEACHER: new Map() };
    for (const md of mds)
      if (md && typeof md === 'object')
        for (const [k, t] of [['subjects', 'SUBJECT'], ['rooms', 'ROOM'], ['klassen', 'CLASS'], ['teachers', 'TEACHER']])
          for (const [id, x] of by(md[k])) m[t].set(id, x);
    return m;
  }

  // ---------- Stundenplan ----------
  // Untis schreibt die Ortszeit mit einem „Z“ dahinter ("2026-12-08T07:55Z" = 07:55 Uhr in der Schule)
  const dtt = (v) => {
    const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(String(v || ''));
    return m ? [m[1], m[2]] : ['', ''];
  };
  const CANCEL = ['CANCELLED', 'FREE'], CHANGE = ['IRREGULAR', 'SUBSTITUTION', 'ADDITIONAL', 'ROOMSUBSTITUTION', 'SHIFT'];
  // Aus der Antwort von getTimetable2017 die Normalform von untis.js bauen (ohne sub, das ergänzt untis.js)
  function parseTimetable(r, md) {
    const m = master(md, r && r.masterData),
      list = (r && r.timetable && r.timetable.periods) || [];
    return list.map((p) => {
      const els = Array.isArray(p.elements) ? p.elements : [],
        get = (t) => els.filter((e) => e.type === t).map((e) => m[t].get(e.id)).filter(Boolean),
        nm = (x) => String(x.name || x.longName || ''),
        is = (Array.isArray(p.is) ? p.is : []).map(String),
        moved = els.filter((e) => e.orgId && e.orgId !== e.id),
        su = get('SUBJECT')[0],
        [date, start] = dtt(p.startDateTime),
        end = dtt(p.endDateTime)[1],
        tx = p.text || {};
      const status = is.some((x) => CANCEL.includes(x)) ? 'cancelled'
        : is.includes('EXAM') ? 'exam'
        : is.some((x) => CHANGE.includes(x)) || moved.length ? 'changed' : 'ok';
      return {
        id: 'm' + p.id + '|' + date + '|' + start,
        date, start, end,
        subName: su ? nm(su) : '', subLong: su ? String(su.longName || su.name || '') : '',
        teacher: get('TEACHER').map(nm).join(', '), room: get('ROOM').map(nm).join(', '), cls: get('CLASS').map(nm).join(', '),
        status,
        // Rohe Kennzeichen (z. B. "EXAM REGULAR room:changed"), damit sich Sonderfälle später nachvollziehen lassen
        raw: [...is, ...moved.map((e) => String(e.type).toLowerCase() + ':changed')].join(' '),
        note: [tx.substitution, tx.lesson, tx.info].filter(Boolean).map(String).join(' · '),
        src: 'mobile',
      };
    }).filter((l) => l.date && l.start);
  }

  // ---------- Hausaufgaben ----------
  const pick = (o, ...ks) => {
    for (const k of ks) if (o && o[k] != null && o[k] !== '') return o[k];
    return '';
  };
  const dt = (v) => {
    const s = v == null ? '' : String(v);
    if (/^\d{8}$/.test(s)) return s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6, 8);
    const m = /^(\d{4}-\d{2}-\d{2})/.exec(s);
    return m ? m[1] : '';
  };

  // Aus der Antwort von getHomeWork2017 die Normalform der Library bauen: { id, subName, text, due, … }
  // Untis liefert die Stunde als lessonsById { id: { subjectId, teacherIds } }, die Fachnamen stehen in den Stammdaten (md)
  function parseHomework(r, md) {
    const list = (r && (r.homeWorks || r.homeworks || r.homeWork)) || [];
    const m = master(md, r && r.masterData),
      lb = (r && r.lessonsById) || {},
      les = by(r && r.lessons), te = by(r && r.teachers);
    const rec = new Map(((r && r.records) || []).map((x) => [x.homeworkId, x]));
    return list.map((h) => {
      const lx = lb[h.lessonId] || null,
        ls = lx ? m.SUBJECT.get(lx.subjectId) : null,
        le = lx ? { subject: ls ? ls.name || ls.longName || '' : '' } : les.get(h.lessonId) || {},
        t = te.get(h.teacherId) || te.get((rec.get(h.id) || {}).teacherId) || (lx && m.TEACHER.get((lx.teacherIds || [])[0])) || {};
      return {
        id: 'u' + pick(h, 'id', 'homeworkId'),
        date: dt(pick(h, 'date', 'startDate', 'assignedDate')),
        due: dt(pick(h, 'dueDate', 'due', 'endDate')),
        text: String(pick(h, 'text', 'description', 'title', 'homework')),
        remark: String(pick(h, 'remark', 'note')),
        subName: String(pick(h, 'subject', 'subjectName', 'subjectShortName') || pick(le, 'subject', 'subjectName', 'name', 'longName', 'displayName')),
        teacher: String(pick(h, 'teacher', 'teacherName') || pick(t, 'name', 'displayName', 'longName')),
        done: !!(h.completed != null ? h.completed : h.done),
      };
    });
  }

  // Wer bin ich? Kennung, Art (STUDENT) und Stammdaten aus getUserData2017
  async function me(c) {
    const ud = await rpc(c, 'getUserData2017', {}), u = (ud && (ud.userData || ud)) || {};
    const id = pick(u, 'elemId', 'id', 'studentId', 'personId');
    if (id === '') throw err('API', 'Untis liefert keine Schüler-Kennung. Struktur: ' + shape(ud));
    return { id, type: String(pick(u, 'elemType') || 'STUDENT'), name: String(pick(u, 'displayName', 'name', 'longName') || ''), md: (ud && ud.masterData) || null };
  }
  // Holt die Hausaufgaben. Rückgabe: { homework, warn:[…] }
  async function homework(c, from, to, who) {
    const u = who || (await me(c));
    const r = await rpc(c, 'getHomeWork2017', { id: u.id, type: u.type, startDate: from, endDate: to });
    const hw = parseHomework(r, u.md), warn = [];
    if (!r || !(r.homeWorks || r.homeworks || r.homeWork)) warn.push('Die Antwort enthält keine Hausaufgaben-Liste. Struktur: ' + shape(r));
    else if (hw.length && hw.every((h) => !h.subName)) warn.push('Zu den Hausaufgaben fehlt das Fach in der Antwort. Struktur: ' + shape(r));
    return { homework: hw, warn };
  }
  // Holt den Stundenplan von from bis to (YYYY-MM-DD)
  async function timetable(c, from, to, who) {
    const u = who || (await me(c));
    const r = await rpc(c, 'getTimetable2017', { id: u.id, type: u.type, startDate: from, endDate: to, masterDataTimestamp: 0, timetableTimestamp: 0, timetableTimestamps: [] });
    if (!r || !r.timetable || !Array.isArray(r.timetable.periods)) throw err('API', 'Unerwartete Antwort beim Stundenplan. Struktur: ' + shape(r));
    return parseTimetable(r, u.md);
  }
  // Nur die Anmeldung prüfen (ohne Stundenplan)
  async function test(c) {
    const u = await me(c);
    return { name: u.name };
  }

  // Quelle 'mobile' für Untis.sync: a = { cfg (Server, Schule, Worker), auth: { user, key }, from, to, hwFrom, hwTo }
  async function fetchAll(a) {
    const c = Object.assign({}, a.cfg, a.auth), u = await me(c), out = { lessons: await timetable(c, a.from, a.to, u), warn: [] };
    try {
      const h = await homework(c, a.hwFrom, a.hwTo, u);
      out.homework = h.homework;
      out.warn.push(...h.warn);
    } catch (e) {
      if (e.code === 'NET' || e.code === 'AUTH') throw e;
      out.warn.push('Hausaufgaben: ' + e.message); // Stundenplan bleibt trotzdem erhalten
    }
    return out;
  }
  if (typeof Untis !== 'undefined') Untis.use('mobile', { fetch: fetchAll });

  return { totp, b32, parseQr, homework, timetable, test, parseHomework, parseTimetable, shape, fetch: fetchAll };
})();

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { AsyncLocalStorage } from 'node:async_hooks';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_WORKER_DIR = fs.existsSync(path.join(HERE, 'worker'))
  ? path.join(HERE, 'worker')
  : path.resolve(HERE, '..', '..', 'worker');
const MAX_BODY = 256 * 1024;
const als = new AsyncLocalStorage();

export function createD1(dbPath) {
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;');

  const sizeAfter = () => {
    try {
      const pc = Number(db.prepare('PRAGMA page_count').get()?.page_count || 0);
      const ps = Number(db.prepare('PRAGMA page_size').get()?.page_size || 4096);
      return pc * ps;
    } catch {
      return 0;
    }
  };

  const norm = (a) => a.map((v) => (v === undefined ? null : v));
  const plain = (r) => (r ? { ...r } : null);
  const isRead = (q) => /^\s*(SELECT|WITH|PRAGMA)\b/i.test(q);

  const stmt = (q, args = []) => ({
    bind: (...a) => stmt(q, norm(a)),
    async first() {
      return plain(db.prepare(q).get(...args));
    },
    async all() {
      const rows = db.prepare(q).all(...args).map(plain);
      return { results: rows, success: true, meta: { changes: 0, size_after: sizeAfter() } };
    },
    async run() {
      if (isRead(q)) {
        const rows = db.prepare(q).all(...args).map(plain);
        return { results: rows, success: true, meta: { changes: 0, size_after: sizeAfter() } };
      }
      const r = db.prepare(q).run(...args);
      return {
        results: [],
        success: true,
        meta: { changes: Number(r.changes || 0), last_row_id: Number(r.lastInsertRowid || 0), size_after: sizeAfter() },
      };
    },
  });

  let txDepth = 0;
  return {
    _db: db,
    async exec(sql) {
      db.exec(sql);
      return { count: 1 };
    },
    prepare: (q) => stmt(q),
    async batch(list) {
      const outer = txDepth === 0;
      txDepth++;
      if (outer) db.exec('BEGIN IMMEDIATE');
      try {
        const out = [];
        for (const s of list) out.push(await s.run());
        if (outer) db.exec('COMMIT');
        return out;
      } catch (e) {
        if (outer) {
          try {
            db.exec('ROLLBACK');
          } catch {}
        }
        throw e;
      } finally {
        txDepth--;
      }
    },
    close() {
      db.close();
    },
  };
}

export function createKV(dbPath) {
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS kv (
      k TEXT PRIMARY KEY,
      v TEXT NOT NULL,
      meta TEXT,
      exp INTEGER
    );
    CREATE INDEX IF NOT EXISTS kv_exp ON kv (exp) WHERE exp IS NOT NULL;
  `);

  const nowSec = () => Math.floor(Date.now() / 1000);
  const purge = db.prepare('DELETE FROM kv WHERE exp IS NOT NULL AND exp <= ?');
  const sel = db.prepare('SELECT v, exp FROM kv WHERE k = ?');
  const del = db.prepare('DELETE FROM kv WHERE k = ?');
  const ins = db.prepare(
    'INSERT INTO kv (k, v, meta, exp) VALUES (?, ?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, meta = excluded.meta, exp = excluded.exp',
  );
  const lst = db.prepare(
    'SELECT k, meta FROM kv WHERE k >= ? AND (? IS NULL OR k < ?) AND (? IS NULL OR k > ?) AND (exp IS NULL OR exp > ?) ORDER BY k ASC LIMIT 501',
  );

  const prefixUpper = (p) => {
    if (!p) return null;
    const code = p.charCodeAt(p.length - 1);
    return p.slice(0, -1) + String.fromCharCode(code + 1);
  };

  return {
    _db: db,
    async get(key, type) {
      const r = sel.get(String(key));
      if (!r) return null;
      if (r.exp != null && r.exp <= nowSec()) {
        del.run(String(key));
        return null;
      }
      return type === 'json' ? JSON.parse(r.v) : r.v;
    },
    async put(key, value, opts = {}) {
      const ttl = Number(opts.expirationTtl || 0);
      const exp = ttl > 0 ? nowSec() + Math.ceil(ttl) : null;
      const meta = opts.metadata !== undefined ? JSON.stringify(opts.metadata) : null;
      ins.run(String(key), String(value), meta, exp);
    },
    async delete(key) {
      del.run(String(key));
    },
    async list({ prefix = '', cursor } = {}) {
      const t = nowSec();
      purge.run(t);
      const rows = lst.all(prefix, prefixUpper(prefix), prefixUpper(prefix), cursor || null, cursor || null, t);
      const more = rows.length > 500;
      const page = more ? rows.slice(0, 500) : rows;
      return {
        keys: page.map((r) => (r.meta != null ? { name: r.k, metadata: JSON.parse(r.meta) } : { name: r.k })),
        list_complete: !more,
        cursor: more ? page[page.length - 1].k : undefined,
      };
    },
    close() {
      db.close();
    },
  };
}

export function createRateLimiter(maxPerWindow, windowMs = 60_000) {
  const buckets = new Map();
  let lastSweep = Date.now();

  return {
    async limit({ key }) {
      const k = String(key || '');
      const now = Date.now();
      if (now - lastSweep > windowMs) {
        for (const [bk, entry] of buckets) if (entry.reset <= now) buckets.delete(bk);
        lastSweep = now;
      }
      let b = buckets.get(k);
      if (!b || b.reset <= now) {
        b = { n: 0, reset: now + windowMs };
        buckets.set(k, b);
      }
      if (b.n >= maxPerWindow) return { success: false };
      b.n++;
      return { success: true };
    },
  };
}

globalThis.__ABI_OK_ORIGINS = {
  get 0() {
    return als.getStore()?.allowed[0] || 'http://localhost:8080';
  },
  includes(origin) {
    return Boolean(origin && als.getStore()?.allowed.includes(origin));
  },
};

let currentVapidSubject = 'https://maximilian-stapper.github.io';
globalThis.__ABI_VAPID_SUBJECT = () => currentVapidSubject;

async function loadWorker(filePath) {
  let code = fs.readFileSync(filePath, 'utf8');
  code = code.replace(/const OK_ORIGINS\s*=\s*\[[\s\S]*?\];/, 'const OK_ORIGINS = globalThis.__ABI_OK_ORIGINS;');
  code = code.replace(
    /const SUBJECT\s*=\s*'https:\/\/maximilian-stapper\.github\.io';/,
    'const SUBJECT = globalThis.__ABI_VAPID_SUBJECT();',
  );

  code = code.replace(/\bsub:\s*SUBJECT\b/, 'sub: globalThis.__ABI_VAPID_SUBJECT()');
  const b64 = Buffer.from(code, 'utf8').toString('base64');
  return (await import(`data:text/javascript;base64,${b64}`)).default;
}

function parseConfiguredOrigins(raw) {
  return String(raw || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter((s) => /^https?:\/\/[a-zA-Z0-9._:-]+$/.test(s));
}

function inferHostOrigins(req) {
  const protoRaw = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim().toLowerCase();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (!/^[a-zA-Z0-9._:-]+$/.test(host)) return [];
  return protoRaw === 'https' ? [`https://${host}`] : [`http://${host}`, `https://${host}`];
}

function clientIp(req) {
  const cf = req.headers['cf-connecting-ip'];
  if (typeof cf === 'string' && cf.trim()) return cf.trim();
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    const parts = xff.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length) return parts[0];
  }
  const xr = req.headers['x-real-ip'];
  if (typeof xr === 'string' && xr.trim()) return xr.trim();
  return String(req.socket?.remoteAddress || '').replace(/^::ffff:/, '');
}

function refererOrigin(req) {
  const ref = req.headers.referer;
  if (typeof ref !== 'string' || !ref) return '';
  try {
    return new URL(ref).origin;
  } catch {
    return '';
  }
}

function berlinParts(d) {
  const p = {};
  for (const x of new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d)) {
    p[x.type] = x.value;
  }
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) % 24, minute: Number(p.minute) };
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let len = 0;
    req.on('data', (c) => {
      len += c.length;
      if (len > MAX_BODY) {
        reject(Object.assign(new Error('Payload Too Large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(chunks.length ? Buffer.concat(chunks) : undefined));
    req.on('error', reject);
  });
}

export async function startWorkerServer(opts = {}) {
  const dataDir = opts.dataDir || process.env.DATA_DIR || '/data';
  const host = opts.host || process.env.WORKER_HOST || '127.0.0.1';
  const port = opts.port !== undefined ? Number(opts.port) : Number(process.env.WORKER_PORT || 3000);
  const configuredOrigins = parseConfiguredOrigins(opts.publicOrigin ?? process.env.PUBLIC_ORIGIN);
  const explicitSubject = String(opts.vapidSubject ?? process.env.VAPID_SUBJECT ?? '').trim();

  if (/^(https:\/\/|mailto:)/i.test(explicitSubject)) {
    currentVapidSubject = explicitSubject;
  } else {
    const httpsOrigin = configuredOrigins.find((o) => o.startsWith('https://'));
    currentVapidSubject = httpsOrigin || 'https://maximilian-stapper.github.io';
  }

  if (dataDir !== ':memory:') fs.mkdirSync(dataDir, { recursive: true });
  const dbFile = (name) => (dataDir === ':memory:' ? ':memory:' : path.join(dataDir, name));

  const backupDb = createD1(dbFile('backup.sqlite'));
  const countDb = createD1(dbFile('count.sqlite'));
  const pushKv = createKV(dbFile('push.sqlite'));

  const workerDir = opts.workerDir || process.env.WORKER_DIR || DEFAULT_WORKER_DIR;
  const [backupWorker, countWorker, pushWorker, untisWorker] = await Promise.all([
    loadWorker(path.join(workerDir, 'backup-worker.js')),
    loadWorker(path.join(workerDir, 'count-worker.js')),
    loadWorker(path.join(workerDir, 'push-worker.js')),
    loadWorker(path.join(workerDir, 'untis-worker.js')),
  ]);

  const envs = {
    backup: { DB: backupDb, RL_IP: createRateLimiter(600), RL_ID: createRateLimiter(60) },
    count: { DB: countDb },
    push: { PUSH: pushKv, RL_IP: createRateLimiter(300), RL_ID: createRateLimiter(20), RL_NEW: createRateLimiter(60) },
    untis: { RL_IP: createRateLimiter(1200), RL_LOGIN: createRateLimiter(30), RL_MAIL: createRateLimiter(5) },
  };
  const workers = { backup: backupWorker, count: countWorker, push: pushWorker, untis: untisWorker };

  const runCron = async (name, now = new Date()) => {
    const jobs = [];
    const w = workers[name];
    if (w?.scheduled) {
      await w.scheduled({ scheduledTime: now.getTime() }, envs[name], { waitUntil: (p) => jobs.push(p) });
      await Promise.allSettled(jobs);
    }
  };

  let lastPushHour = '';
  let lastExpireDay = '';
  const cronTimer =
    opts.enableCron === false
      ? null
      : setInterval(() => {
          const now = new Date();
          const t = berlinParts(now);
          const hk = `${t.day}:${t.hour}`;
          if (lastPushHour && lastPushHour !== hk) runCron('push', now).catch(() => {});
          lastPushHour = hk;
          if (t.hour >= 3 && (t.hour > 3 || t.minute >= 17) && lastExpireDay !== t.day) {
            lastExpireDay = t.day;
            runCron('backup', now).catch(() => {});
          }
        }, 30_000);
  if (cronTimer?.unref) cronTimer.unref();
  {
    const t = berlinParts(new Date());
    lastPushHour = `${t.day}:${t.hour}`;
  }

  const server = http.createServer(async (req, res) => {
    try {
      const rawUrl = req.url || '/';
      const qIdx = rawUrl.indexOf('?');
      const pathname = qIdx >= 0 ? rawUrl.slice(0, qIdx) : rawUrl;
      const search = qIdx >= 0 ? rawUrl.slice(qIdx) : '';

      if ((pathname === '/healthz' || pathname === '/api/healthz') && (req.method === 'GET' || req.method === 'HEAD')) {
        backupDb._db.prepare('SELECT 1').get();
        countDb._db.prepare('SELECT 1').get();
        pushKv._db.prepare('SELECT 1').get();
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(req.method === 'HEAD' ? undefined : 'ok\n');
        return;
      }

      const m = /^\/api\/(backup|count|push|untis)(\/.*)?$/.exec(pathname);
      if (!m) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('not found');
        return;
      }

      const name = m[1];
      const subPath = m[2] || '/';
      const method = (req.method || 'GET').toUpperCase();

      const hostOrigins = inferHostOrigins(req);
      const allowed = configuredOrigins.length ? configuredOrigins : hostOrigins;
      const secSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
      const rawOrigin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
      if (!explicitSubject) {
        const httpsMatch = rawOrigin.startsWith('https://') && allowed.includes(rawOrigin) ? rawOrigin : allowed.find((o) => o.startsWith('https://'));
        if (httpsMatch && (configuredOrigins.length || rawOrigin.startsWith('https://') || req.headers['x-forwarded-proto'] === 'https')) {
          currentVapidSubject = httpsMatch;
        }
      }
      let effectiveOrigin = '';

      if (method === 'OPTIONS') {
        effectiveOrigin = rawOrigin;
      } else if (secSite === 'cross-site') {
        effectiveOrigin = '';
      } else if (rawOrigin) {
        effectiveOrigin = rawOrigin;
      } else if (method === 'GET' || method === 'HEAD') {
        const refOrig = refererOrigin(req);
        if (secSite === 'same-origin' || secSite === 'none' || (refOrig && allowed.includes(refOrig))) {
          effectiveOrigin = allowed[0] || '';
        }
      } else if (secSite === 'same-origin') {
        effectiveOrigin = allowed[0] || '';
      }

      let bodyBuf;
      if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
        bodyBuf = await readBody(req);
      }

      const skipHeaders = new Set(['origin', 'cf-connecting-ip', 'host', 'connection', 'content-length', 'transfer-encoding']);
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (v === undefined || skipHeaders.has(k.toLowerCase())) continue;
        if (Array.isArray(v)) {
          for (const item of v) headers.append(k, item);
        } else {
          headers.set(k, v);
        }
      }
      if (effectiveOrigin) headers.set('Origin', effectiveOrigin);
      const ip = clientIp(req);
      if (ip) headers.set('CF-Connecting-IP', ip);

      const base = allowed[0] || 'http://localhost';
      const webReq = new Request(`${base}${subPath}${search}`, {
        method,
        headers,
        body: bodyBuf && bodyBuf.length ? bodyBuf : undefined,
      });

      const webRes = await als.run({ allowed }, () => workers[name].fetch(webReq, envs[name]));

      const outHeaders = {};
      webRes.headers.forEach((v, k) => {
        outHeaders[k] = v;
      });
      res.writeHead(webRes.status, outHeaders);
      if (method === 'HEAD' || !webRes.body) {
        res.end();
        return;
      }
      const ab = await webRes.arrayBuffer();
      res.end(Buffer.from(ab));
    } catch (e) {
      const status = e?.status === 413 ? 413 : 500;
      if (!res.headersSent) res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(status === 413 ? 'too large' : 'internal error');
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;

  const close = async () => {
    if (cronTimer) clearInterval(cronTimer);
    await new Promise((resolve) => server.close(() => resolve()));
    backupDb.close();
    countDb.close();
    pushKv.close();
  };

  return { server, port: actualPort, envs, runCron, close };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const withCaddy = process.argv.includes('--with-caddy');
  const dataDir = process.env.DATA_DIR || '/data';
  if (withCaddy) {
    fs.mkdirSync(path.join(dataDir, 'caddy', 'data'), { recursive: true });
    fs.mkdirSync(path.join(dataDir, 'caddy', 'config'), { recursive: true });
  }

  const app = await startWorkerServer({ dataDir });
  let caddy = null;
  let shuttingDown = false;

  const shutdown = async (code = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    if (caddy && caddy.exitCode === null) {
      caddy.kill('SIGTERM');
      await new Promise((resolve) => {
        const t = setTimeout(resolve, 5000);
        caddy.once('exit', () => {
          clearTimeout(t);
          resolve();
        });
      });
    }
    await app.close().catch(() => {});
    process.exit(code);
  };

  if (withCaddy) {
    caddy = spawn('caddy', ['run', '--config', '/etc/caddy/Caddyfile', '--adapter', 'caddyfile'], {
      stdio: 'inherit',
      env: {
        ...process.env,
        XDG_DATA_HOME: path.join(dataDir, 'caddy', 'data'),
        XDG_CONFIG_HOME: path.join(dataDir, 'caddy', 'config'),
      },
    });
    caddy.on('error', () => shutdown(1));
    caddy.on('exit', (code) => shutdown(code ?? 1));
  }

  process.on('SIGTERM', () => shutdown(0));
  process.on('SIGINT', () => shutdown(0));
}

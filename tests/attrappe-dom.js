// Kleine Browser-Attrappe für tests/bewegung-*.test.js: gerade genug DOM, damit motion*.js, sheet.js, views.js und
// chart.js in node:vm laufen. Kein echtes Layout: Größen und Lagen setzt der Test (el._box, el._rect). Jede
// Bewegung (el.animate) landet in anims, damit der Test prüfen kann, was sich wie bewegt.
// Kein Test (Dateiname ohne .test.), wird nur von Tests geladen.
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

function make(opt = {}) {
  const anims = [],
    timers = [],
    frames = [];
  let now = 0;
  const env = {
    reduce: !!opt.reduce, // „Bewegung reduzieren“
    big: !!opt.big, // iPad/Mac (min-width: 720px) and (min-height: 600px)
    linear: opt.linear !== false, // linear() verfügbar
    mix: opt.mix !== false, // color-mix verfügbar
    broken: false, // animate() wirft
    vars: {}, // CSS-Variablen an :root
  };

  class Anim {
    constructor(target, kf, o) {
      o = typeof o == 'number' ? { duration: o } : o || {};
      this.effect = {
        target,
        pseudoElement: o.pseudoElement,
        getKeyframes: () => kf.map((k) => ({ ...k })),
        getTiming: () => ({ duration: o.duration, delay: o.delay || 0, easing: o.easing, fill: o.fill }),
      };
      this.kf = kf;
      this.o = o;
      this.playState = 'running';
      this.currentTime = 0;
      this.playbackRate = 1;
      this.onfinish = null;
      this.finished = new Promise((r) => (this._done = r));
    }
    cancel() {
      this.playState = 'idle';
    }
    pause() {
      this.playState = 'paused';
    }
    play() {
      this.playState = 'running';
    }
    finish() {
      this.playState = 'finished';
      if (this.onfinish) this.onfinish();
      this._done(this);
    }
  }

  class Node_ {
    constructor() {
      this.parentNode = null;
    }
    get parentElement() {
      return this.parentNode && this.parentNode.nodeType == 1 ? this.parentNode : null;
    }
    get nextElementSibling() {
      const p = this.parentNode;
      if (!p) return null;
      const k = p.childNodes.filter((c) => c.nodeType == 1);
      return k[k.indexOf(this) + 1] || null;
    }
    get nextSibling() {
      const p = this.parentNode;
      if (!p) return null;
      return p.childNodes[p.childNodes.indexOf(this) + 1] || null;
    }
    remove() {
      if (this.parentNode) this.parentNode._cut(this);
    }
    before(n) {
      this.parentNode.insertBefore(n, this);
    }
  }
  class Text_ extends Node_ {
    constructor(t) {
      super();
      this.nodeType = 3;
      this.data = t;
    }
    get textContent() {
      return this.data;
    }
  }

  // ---------- Selektoren (nur, was die App-Dateien brauchen) ----------
  // Liste mit Kommas; je Teil Tag, .klassen, [attr] und [attr=wert], Nachfahren mit Leerzeichen, Kinder mit >
  const one = (el, s) => {
    const m = /^([a-z0-9*]*)(?:#([\w-]+))?((?:\.[\w-]+)*)((?:\[[^\]]+\])*)$/i.exec(s);
    if (!m) throw new Error('Selektor nicht unterstützt: ' + s);
    if (m[1] && m[1] != '*' && el.tagName.toLowerCase() != m[1].toLowerCase()) return false;
    if (m[2] && el.getAttribute('id') !== m[2]) return false;
    for (const c of m[3].split('.').filter(Boolean)) if (!el.classList.contains(c)) return false;
    for (const a of m[4].match(/\[[^\]]+\]/g) || []) {
      const [, k, v] = /^\[([^=\]]+)(?:=["']?([^"'\]]*)["']?)?\]$/.exec(a);
      if (!el.hasAttribute(k) || (v !== undefined && el.getAttribute(k) !== v)) return false;
    }
    return true;
  };
  const chain = (el, parts) => {
    // parts: ['a', '>', 'b', ' ', 'c'] von links nach rechts; el passt auf das letzte
    if (!one(el, parts[parts.length - 1])) return false;
    if (parts.length == 1) return true;
    const rest = parts.slice(0, -2),
      comb = parts[parts.length - 2];
    if (comb == '>') return !!el.parentElement && chain(el.parentElement, rest);
    for (let p = el.parentElement; p; p = p.parentElement) if (chain(p, rest)) return true;
    return false;
  };
  const split = (sel) =>
    sel.split(',').map((s) =>
      s
        .trim()
        .replace(/\s*>\s*/g, ' > ')
        .split(/\s+/)
        .flatMap((x, i, a) => (i < a.length - 1 && x != '>' && a[i + 1] != '>' ? [x, ' '] : [x])),
    );
  const matches = (el, sel) => split(sel).some((p) => chain(el, p));

  class El extends Node_ {
    constructor(tag) {
      super();
      this.nodeType = 1;
      this.tagName = tag.toUpperCase();
      this.attrs = new Map();
      this.childNodes = [];
      this._listeners = [];
      this._box = { l: 0, t: 0, w: 0, h: 0 };
      this._rect = null;
      this.scrollTop = 0;
      const self = this;
      this.style = {
        _p: {},
        setProperty(k, v) {
          this._p[k] = v;
        },
        removeProperty(k) {
          delete this._p[k];
        },
        getPropertyValue(k) {
          return this._p[k] || '';
        },
        set cssText(v) {
          this._p = {};
          this.transform = '';
        },
      };
      this.style.transform = '';
      this.classList = {
        _get: () => (self.getAttribute('class') || '').split(/\s+/).filter(Boolean),
        contains: (c) => self.classList._get().includes(c),
        add: (...c) => self.setAttribute('class', [...new Set([...self.classList._get(), ...c])].join(' ')),
        remove: (...c) => self.attrs.has('class') && self.setAttribute('class', self.classList._get().filter((x) => !c.includes(x)).join(' ')),
        toggle: (c, on) => {
          on = on === undefined ? !self.classList.contains(c) : !!on;
          on ? self.classList.add(c) : self.classList.remove(c);
          return on;
        },
      };
      this.dataset = new Proxy(
        {},
        {
          get: (_, k) => (typeof k == 'string' ? self.getAttribute('data-' + k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())) ?? undefined : undefined),
          set: (_, k, v) => (self.setAttribute('data-' + k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()), String(v)), true),
        },
      );
      if (this.tagName == 'TEMPLATE') this.content = new El('#fragment');
    }
    get children() {
      return this.childNodes.filter((n) => n.nodeType == 1);
    }
    get firstChild() {
      return this.childNodes[0] || null;
    }
    get firstElementChild() {
      return this.children[0] || null;
    }
    get className() {
      return this.getAttribute('class') || '';
    }
    set className(v) {
      this.setAttribute('class', v);
    }
    get id() {
      return this.getAttribute('id') || '';
    }
    get attributes() {
      return [...this.attrs].map(([name, value]) => ({ name, value }));
    }
    getAttribute(k) {
      return this.attrs.has(k) ? this.attrs.get(k) : null;
    }
    setAttribute(k, v) {
      this.attrs.set(k, String(v));
    }
    removeAttribute(k) {
      this.attrs.delete(k);
    }
    hasAttribute(k) {
      return this.attrs.has(k);
    }
    _cut(n) {
      const i = this.childNodes.indexOf(n);
      if (i >= 0) this.childNodes.splice(i, 1);
      n.parentNode = null;
    }
    insertBefore(n, ref) {
      if (n.tagName == '#FRAGMENT') {
        [...n.childNodes].forEach((c) => this.insertBefore(c, ref));
        return n;
      }
      if (n.parentNode) n.parentNode._cut(n);
      const i = ref ? this.childNodes.indexOf(ref) : -1;
      this.childNodes.splice(i < 0 ? this.childNodes.length : i, 0, n);
      n.parentNode = this;
      return n;
    }
    appendChild(n) {
      return this.insertBefore(n, null);
    }
    prepend(n) {
      return this.insertBefore(n, this.firstChild);
    }
    get textContent() {
      return this.childNodes.map((n) => n.textContent).join('');
    }
    set textContent(v) {
      this.childNodes.forEach((n) => (n.parentNode = null));
      this.childNodes = [];
      if (v !== '') this.appendChild(new Text_(String(v)));
    }
    set innerHTML(h) {
      this.childNodes.forEach((n) => (n.parentNode = null));
      this.childNodes = [];
      parse(String(h), this.tagName == 'TEMPLATE' ? (this.content = new El('#fragment')) : this);
    }
    get innerHTML() {
      return this.childNodes.map(ser).join('');
    }
    get outerHTML() {
      return ser(this);
    }
    matches(s) {
      return matches(this, s);
    }
    closest(s) {
      for (let e = this; e; e = e.parentElement) if (e.matches(s)) return e;
      return null;
    }
    querySelectorAll(s) {
      const out = [],
        walk = (e) =>
          e.children.forEach((c) => {
            if (c.matches(s)) out.push(c);
            walk(c);
          });
      walk(this);
      return out;
    }
    querySelector(s) {
      return this.querySelectorAll(s)[0] || null;
    }
    animate(kf, o) {
      if (env.broken) throw new Error('animate kaputt');
      const a = new Anim(this, kf, o);
      anims.push(a);
      return a;
    }
    getAnimations() {
      return anims.filter((a) => a.effect.target === this && a.playState != 'idle' && a.playState != 'finished');
    }
    // Lage und Größe: vom Test gesetzt (_box, _rect) oder aus env.box/env.rect (Regeln des Tests)
    get _b() {
      return this._box.w || this._box.h ? this._box : (env.box && env.box(this)) || this._box;
    }
    get offsetWidth() {
      return this._b.w;
    }
    get offsetHeight() {
      return this._b.h;
    }
    get offsetLeft() {
      return this._b.l;
    }
    get offsetTop() {
      return this._b.t;
    }
    get scrollHeight() {
      return this._scroll || this._b.h;
    }
    get clientHeight() {
      return this._b.h;
    }
    getBoundingClientRect() {
      const r = this._rect || (env.rect && env.rect(this)) || { top: 0, height: 40, left: 0, width: 300 };
      return { ...r, bottom: r.top + r.height, right: r.left + r.width };
    }
    addEventListener(t, f, o) {
      this._listeners.push({ t, f, cap: o === true || !!(o && o.capture) });
    }
    dispatchEvent(e) {
      if (!e.target) e.target = this;
      e.defaultPrevented = false;
      e.preventDefault = () => (e.defaultPrevented = true);
      // nur das Ziel selbst: stopPropagation hält andere Listener auf demselben Element nicht auf (wie im Browser),
      // stopImmediatePropagation schon
      let halt = false;
      e.stopPropagation = () => {};
      e.stopImmediatePropagation = () => (halt = true);
      for (const l of [...this._listeners.filter((x) => x.t == e.type && x.cap), ...this._listeners.filter((x) => x.t == e.type && !x.cap)]) {
        if (halt) break;
        l.f(e);
      }
      return !e.defaultPrevented;
    }
    scrollIntoView() {}
    focus() {}
    // <dialog>
    showModal() {
      if (this.open) throw new Error('InvalidStateError: schon offen');
      this.open = true;
    }
    close() {
      if (!this.open) return;
      this.open = false;
      later(() => this.dispatchEvent({ type: 'close' })); // wie im Browser: 'close' kommt als eigene Aufgabe
    }
  }

  function ser(n) {
    if (n.nodeType == 3) return n.data;
    const t = n.tagName.toLowerCase(),
      a = n.attributes.map(({ name, value }) => ` ${name}="${value}"`).join('');
    return VOID.has(t) ? `<${t}${a}>` : `<${t}${a}>${n.childNodes.map(ser).join('')}</${t}>`;
  }
  function parse(h, root) {
    const st = [root],
      re = /<!--[\s\S]*?-->|<\/([a-zA-Z][\w-]*)\s*>|<([a-zA-Z][\w-]*)((?:\s+[^\s"'>\/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>|([^<]+)|(<)/g;
    let m;
    while ((m = re.exec(h))) {
      const top = st[st.length - 1];
      if (m[1]) {
        const i = st.map((e) => e.tagName).lastIndexOf(m[1].toUpperCase());
        if (i > 0) st.length = i;
      } else if (m[2]) {
        const el = new El(m[2]);
        for (const a of m[3].matchAll(/([^\s"'>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) el.setAttribute(a[1], a[2] ?? a[3] ?? a[4] ?? '');
        top.appendChild(el);
        if (!m[4] && !VOID.has(m[2].toLowerCase())) st.push(el);
      } else if (m[5] || m[6]) top.appendChild(new Text_(m[5] || m[6]));
    }
  }

  // ---------- Zeit: Zeitgeber und Bilder laufen nur, wenn der Test es sagt ----------
  function later(f, ms = 0) {
    const id = timers.length + 1;
    timers.push({ id, at: now + (ms || 0), f });
    return id;
  }
  function tick(ms = 0) {
    const end = now + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const t = timers.find((x) => x.at <= end && !x.gone);
      if (!t) break;
      t.gone = true;
      now = Math.max(now, t.at);
      t.f();
    }
    now = end;
  }
  function frame() {
    const f = frames.splice(0);
    f.forEach((x) => x());
  }

  const docL = [], // Hörer am Dokument
    html = new El('html'),
    body = new El('body'),
    app = new El('main'),
    dlg = new El('dialog');
  app.setAttribute('id', 'app');
  dlg.setAttribute('id', 'dlg');
  html.appendChild(body);
  body.appendChild(app);
  body.appendChild(dlg);
  const document = {
    documentElement: html,
    body,
    createElement: (t) => new El(t),
    getElementById: (id) => body.querySelector(`[id=${id}]`),
    querySelector: (s) => (s[0] == '#' && !/[\s.\[]/.test(s.slice(1)) ? body.querySelector(`[id=${s.slice(1)}]`) : body.querySelector(s)),
    querySelectorAll: (s) => body.querySelectorAll(s),
    addEventListener: (t, f, o) => docL.push({ t, f, cap: o === true || !!(o && o.capture) }),
  };
  // Klick wie im Browser: Einfangphase am Dokument, dann das Ziel selbst, dann aufsteigend wieder am Dokument
  function click(el) {
    const e = { type: 'click', target: el };
    for (const l of docL.filter((x) => x.t == 'click' && x.cap)) l.f(e);
    el.dispatchEvent(e);
    for (const l of docL.filter((x) => x.t == 'click' && !x.cap)) l.f(e);
  }
  const window_ = {
    document,
    console,
    innerHeight: 800,
    setTimeout: (f, ms) => later(f, ms),
    clearTimeout: (id) => {
      const t = timers.find((x) => x.id == id);
      if (t) t.gone = true;
    },
    requestAnimationFrame: (f) => frames.push(f),
    cancelAnimationFrame() {},
    addEventListener() {},
    matchMedia: (q) => ({ matches: /reduce/.test(q) ? env.reduce : /min-width: 720px/.test(q) ? env.big : false }),
    getComputedStyle: (el) => ({
      getPropertyValue: (k) => (el === html ? env.vars[k] || '' : ''),
      transform: el.style.transform || 'none',
      opacity: '1',
      overflowY: el._overflowY || 'visible',
    }),
    CSS: { supports: (p, v) => (/linear\(/.test(v || p) ? env.linear : /color-mix/.test(v || p) ? env.mix : true) },
    Touch: class {},
  };
  return { window: window_, document, app, dlg, El, Text: Text_, anims, env, tick, frame, click, now: () => now };
}

module.exports = { make };

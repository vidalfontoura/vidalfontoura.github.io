"use strict";
// Small helpers that behave like the Python built-ins the original code relies on.
// Every other file starts with `const { py, R } = MR;`.
var MR = (typeof globalThis !== "undefined" ? globalThis : window).MR || {};
(typeof globalThis !== "undefined" ? globalThis : window).MR = MR;

(function () {
  const py = {};

  // Python's % and //: the result takes the sign of the divisor (JS % doesn't).
  py.mod = (a, b) => ((a % b) + b) % b;
  py.floordiv = (a, b) => Math.floor(a / b);
  // Python's round(): halves go to the even neighbour; with n, to n decimals.
  py.round = (x, n) => {
    if (n) { const f = Math.pow(10, n); return py.round(x * f) / f; }
    const r = Math.round(x);
    return (Math.abs(x % 1) === 0.5 && r % 2 !== 0) ? r - 1 : r;
  };
  py.int = (x) => Math.trunc(x);
  py.clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  py.range = (a, b, step) => {
    if (b === undefined) { b = a; a = 0; }
    step = step || 1;
    const out = [];
    if (step > 0) for (let i = a; i < b; i += step) out.push(i);
    else for (let i = a; i > b; i += step) out.push(i);
    return out;
  };
  py.zip = (...arrays) => {
    const n = Math.min(...arrays.map((a) => a.length));
    const out = [];
    for (let i = 0; i < n; i++) out.push(arrays.map((a) => a[i]));
    return out;
  };
  py.sum = (xs) => { let s = 0; for (const x of xs) s += x; return s; };
  // max(seq, key=f) / min(seq, key=f): the first best one, as in Python.
  py.max_by = (xs, f) => {
    let best, bk = -Infinity, first = true;
    for (const x of xs) { const k = f(x); if (first || k > bk) { best = x; bk = k; first = false; } }
    return best;
  };
  py.min_by = (xs, f) => {
    let best, bk = Infinity, first = true;
    for (const x of xs) { const k = f(x); if (first || k < bk) { best = x; bk = k; first = false; } }
    return best;
  };
  py.degrees = (r) => r * 180 / Math.PI;
  py.radians = (d) => d * Math.PI / 180;
  py.hypot = (x, y) => Math.sqrt(x * x + y * y);   // (faster than Math.hypot)
  py.reversed = (s) => (typeof s === "string" ? [...s].reverse().join("") : s.slice().reverse());
  py.truthy = (x) => !(x == null || x === false || x === 0 || x === "" ||
                       (Array.isArray(x) && x.length === 0) ||
                       (x instanceof Map && x.size === 0) || (x instanceof Set && x.size === 0) ||
                       (x.constructor === Object && Object.keys(x).length === 0));
  // Compare two arrays the way Python compares tuples.
  py.cmp = (a, b) => {
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      if (a[i] < b[i]) return -1;
      if (a[i] > b[i]) return 1;
    }
    return a.length - b.length;
  };
  // f"{x:.2f}", f"{n:2d}", str.ljust / rjust
  py.fixed = (x, n) => x.toFixed(n);
  py.rjust = (s, n, c = " ") => String(s).padStart(n, c);
  py.ljust = (s, n, c = " ") => String(s).padEnd(n, c);
  py.translate = (s, from, to) => [...s].map((c) => { const i = from.indexOf(c); return i < 0 ? c : to[i]; }).join("");

  // Screen cells as numbers (dict keys): y and x may be a little off the screen.
  const OFF = 1024, SPAN = 8192;
  py.cell = (y, x) => (y + OFF) * SPAN + (x + OFF);
  py.cy = (k) => Math.floor(k / SPAN) - OFF;
  py.cx = (k) => (k % SPAN) - OFF;

  // --- random: random.random(), uniform, randint, choice ... and random.Random(seed)
  class Random {
    constructor(seed) { this.seed(seed); }
    seed(s) {
      if (s === undefined || s === null) { this._fast = true; return; }
      this._fast = false;
      let h = 1779033703 ^ String(s).length;
      for (const ch of String(s)) { h = Math.imul(h ^ ch.charCodeAt(0), 3432918353); h = (h << 13) | (h >>> 19); }
      this._s = h >>> 0;
    }
    random() {
      if (this._fast) return Math.random();
      // mulberry32
      let t = (this._s = (this._s + 0x6D2B79F5) >>> 0);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    uniform(a, b) { return a + (b - a) * this.random(); }
    randint(a, b) { return a + Math.floor(this.random() * (b - a + 1)); }
    randrange(a, b, step) {
      if (b === undefined) { b = a; a = 0; }
      step = step || 1;
      const n = Math.ceil((b - a) / step);
      return a + step * Math.floor(this.random() * n);
    }
    choice(seq) {
      if (typeof seq === "string") seq = [...seq];
      return seq[Math.floor(this.random() * seq.length)];
    }
    choices(seq, weights, k = 1) {
      const out = [];
      const total = weights ? py.sum(weights) : seq.length;
      for (let n = 0; n < k; n++) {
        if (!weights) { out.push(this.choice(seq)); continue; }
        let r = this.random() * total, i = 0;
        for (; i < seq.length - 1; i++) { r -= weights[i]; if (r < 0) break; }
        out.push(seq[i]);
      }
      return out;
    }
    shuffle(a) {
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    }
    sample(seq, k) { return this.shuffle(Array.from(seq)).slice(0, k); }
    gauss(mu = 0, sigma = 1) {
      let u = 0, v = 0;
      while (u === 0) u = this.random();
      while (v === 0) v = this.random();
      return mu + sigma * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    }
  }
  const R = new Random();   // the module-level `random`
  R.Random = Random;

  MR.py = py;
  MR.R = R;
})();

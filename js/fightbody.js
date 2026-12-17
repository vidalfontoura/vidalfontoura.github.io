"use strict";
// The fighters of the fight in 3D: solid bodies built every frame on the joints of the fight's own
// engine (fight.js, unchanged), dressed in its costumes (costumes.js). The engine is flat: it knows
// how far forward and how high each joint is. The depth, the turn of the shoulders and the turning
// round are added here, and change nothing about what hits what.
(function () {
  const { add, sub, scale, norm, crossv } = MR.chase3d;
  const { GROUND, S } = MR.fight;

  const K = 2.2;                       // metres in a unit of the engine (a fighter is about 1.8 m tall)
  const COLOURS = MR.colours.COSTUME_COLOURS;
  const TEAM = [[0.1, 0.85, 1.0], [1.0, 0.14, 0.5]];      // the left fighter cyan, the right one magenta
  const ZERO = [0, 0, 0];
  const colour = (name) => (COLOURS[name] || [800, 800, 800]).map((c) => 0.82 * Math.pow(c / 1000, 1.8));
  const mix = (a, b, t) => a + (b - a) * t;
  const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  // A value along a profile [[s, value], ...], smoothly.
  function along(profile, s) {
    if (s <= profile[0][0]) return profile[0][1];
    for (let i = 1; i < profile.length; i++) {
      const [s1, v1] = profile[i];
      if (s <= s1) { const [s0, v0] = profile[i - 1], t = (s - s0) / (s1 - s0); return mix(v0, v1, t * t * (3 - 2 * t)); }
    }
    return profile[profile.length - 1][1];
  }

  const LAYOUT = [["a_pos", 3], ["a_nrm", 3], ["a_col", 3], ["a_emit", 3], ["a_rim", 3], ["a_mat", 1], ["a_fade", 1], ["a_tex", 3]];      // tex: round the limb (an angle), along it (metres), and what it is
  const PARTS = MR.fightparts;
  const PLAIN = 0, CLOTH = 1, PLEATS = 2, SKIN = PARTS.SKIN, TIGER = 7;       // (and HAIR 4, straw 6: the shader in fight3d.js)

  // Who they are, for each art's outfits: f a woman, old, a beard (fightparts.js); and what is on their feet.
  const WHO = {
    "Kung Fu": [{ beard: "stubble" }, {}, { old: true, beard: "master" }], "Karate": [{}, { f: true }, { beard: "goatee" }], "Taekwondo": [{}, { f: true }, { f: true }],
    "Muay Thai": [{}, { beard: "stubble" }, { old: true, beard: "moustache" }], "Capoeira": [{ beard: "goatee" }, { old: true, beard: "full" }, { beard: "stubble" }],
    "Boxing": [{ beard: "stubble" }, {}, { old: true, beard: "full" }], "Drunken Fist": [{ beard: "goatee" }, { beard: "stubble" }, { old: true, beard: "master" }],
    "Samurai": [{ beard: "stubble" }, { beard: "moustache" }, { f: true }], "Shaolin Staff": [{}, { old: true, beard: "master" }, { beard: "stubble" }],
    "Ninjutsu": [{}, {}, { f: true }], "Aikido": [{}, { old: true, beard: "master" }, { f: true }], "Monkey Kung Fu": [{ beard: "mane" }, { beard: "mane" }, { f: true }],
  };
  const FEET = { "Kung Fu": "slipper", "Drunken Fist": "slipper", "Monkey Kung Fu": "slipper", "Shaolin Staff": "slipper", "Boxing": "boot", "Samurai": "tabi", "Ninjutsu": "split" };

  // Room for one surface's corners (place and normal), and the points of a circle of n, kept.
  const ROWS = new Float64Array(6 * 2048), circles = new Map();
  function circle_of(n) {
    let c = circles.get(n);
    if (!c) { c = new Float64Array(n * 2 + 2); for (let k = 0; k <= n; k++) { c[k * 2] = Math.cos(k / n * Math.PI * 2); c[k * 2 + 1] = Math.sin(k / n * Math.PI * 2); } circles.set(n, c); }
    return c;
  }

  // Smooth round surfaces written into a Batch of LAYOUT.
  class Mesh {
    constructor(batch) { this.b = batch; this.rim = ZERO; this.fade = 0; }
    put(p, n, c, e, g, ta = 0, ts = 0, tk = PLAIN) {
      const i = this.b.room(1), d = this.b.data, r = this.rim;
      d[i] = p[0]; d[i + 1] = p[1]; d[i + 2] = p[2];
      d[i + 3] = n[0]; d[i + 4] = n[1]; d[i + 5] = n[2];
      d[i + 6] = c[0]; d[i + 7] = c[1]; d[i + 8] = c[2];
      d[i + 9] = e[0]; d[i + 10] = e[1]; d[i + 11] = e[2];
      d[i + 12] = r[0]; d[i + 13] = r[1]; d[i + 14] = r[2];
      d[i + 15] = g; d[i + 16] = this.fade;
      d[i + 17] = ta; d[i + 18] = ts; d[i + 19] = tk;
    }
    // Rings along a path: [{ p, a, b, c, e, g, side }]; a is the radius along side, b across it.
    loft(rings, side, { M = 10, open = false } = {}) {
      const n = rings.length, V = ROWS, round = circle_of(M);
      let sx = side[0], sy = side[1], sz = side[2], far = 0, w = 0;
      for (let i = 0; i < n; i++) {
        const R = rings[i], A = rings[i ? i - 1 : 0], B = rings[i < n - 1 ? i + 1 : i], p = R.p;
        if (i) far += Math.sqrt((p[0] - A.p[0]) ** 2 + (p[1] - A.p[1]) ** 2 + (p[2] - A.p[2]) ** 2);
        let tx = B.p[0] - A.p[0], ty = B.p[1] - A.p[1], tz = B.p[2] - A.p[2];
        const len = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1e-6;
        tx /= len; ty /= len; tz /= len;
        if (R.side) { sx = R.side[0]; sy = R.side[1]; sz = R.side[2]; }
        let d = sx * tx + sy * ty + sz * tz;                       // (square to the way it runs)
        sx -= tx * d; sy -= ty * d; sz -= tz * d;
        d = Math.sqrt(sx * sx + sy * sy + sz * sz);
        if (d < 1e-3) { if (Math.abs(ty) < 0.9) { sx = -tz; sy = 0; sz = tx; } else { sx = 0; sy = tz; sz = -ty; } d = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1; }
        sx /= d; sy /= d; sz /= d;
        const ox = ty * sz - tz * sy, oy = tz * sx - tx * sz, oz = tx * sy - ty * sx, a = R.a, b = R.b;
        const slope = Math.max(-1.5, Math.min(1.5, ((B.a + B.b) - (A.a + A.b)) / 2 / len)), ia = 1 / Math.max(a, 1e-4), ib = 1 / Math.max(b, 1e-4);
        R.far = far; R.tx = tx; R.ty = ty; R.tz = tz;
        for (let k = 0; k < M; k++) {
          const cs = round[k * 2], sn = round[k * 2 + 1], x = cs * a, y = sn * b;
          let nx = cs * ia, ny = sn * ib;
          const nl = 1 / Math.sqrt(nx * nx + ny * ny); nx *= nl; ny *= nl;
          V[w] = p[0] + sx * x + ox * y; V[w + 1] = p[1] + sy * x + oy * y; V[w + 2] = p[2] + sz * x + oz * y;
          V[w + 3] = sx * nx + ox * ny - tx * slope; V[w + 4] = sy * nx + oy * ny - ty * slope; V[w + 5] = sz * nx + oz * ny - tz * slope;
          w += 6;
        }
      }
      const turn = Math.PI * 2 / M;
      const at = (i, k) => { const R = rings[i]; this.copy((i * M + (k === M ? 0 : k)) * 6, R.c, R.e || ZERO, R.g || 0, k * turn, R.far, R.k || PLAIN); };
      for (let i = 0; i + 1 < n; i++) for (let k = 0; k < M; k++) { at(i, k); at(i + 1, k); at(i + 1, k + 1); at(i, k); at(i + 1, k + 1); at(i, k + 1); }
      if (open) return;
      for (const i of [0, n - 1]) {                                  // a rounded end
        const R = rings[i], sg = i ? 1 : -1, nn = [R.tx * sg, R.ty * sg, R.tz * sg], tip = add(R.p, scale(nn, Math.min(R.a, R.b) * 0.55));
        for (let k = 0; k < M; k++) { this.put(tip, nn, R.c, R.e || ZERO, R.g || 0, (k + 0.5) * turn, R.far, R.k || PLAIN); at(i, k); at(i, k + 1); }
      }
    }
    // A corner worked out before, at v in ROWS.
    copy(v, c, e, g, ta, ts, tk) {
      const i = this.b.room(1), d = this.b.data, r = this.rim, V = ROWS;
      d[i] = V[v]; d[i + 1] = V[v + 1]; d[i + 2] = V[v + 2]; d[i + 3] = V[v + 3]; d[i + 4] = V[v + 4]; d[i + 5] = V[v + 5];
      d[i + 6] = c[0]; d[i + 7] = c[1]; d[i + 8] = c[2]; d[i + 9] = e[0]; d[i + 10] = e[1]; d[i + 11] = e[2];
      d[i + 12] = r[0]; d[i + 13] = r[1]; d[i + 14] = r[2]; d[i + 15] = g; d[i + 16] = this.fade;
      d[i + 17] = ta; d[i + 18] = ts; d[i + 19] = tk;
    }
    // An egg: c its middle; x, y, z its axes (unit); then the three radii; shape(dx, dy, dz) -> a changed point.
    egg(c, [x, y, z], [rx, ry, rz], col, { e = ZERO, g = 0, N = 12, V = 8, shape = null, k: kind = PLAIN } = {}) {
      const round = circle_of(N), half = circle_of(V * 2), R = ROWS;
      let w = 0;
      for (let j = 0; j <= V; j++) {
        const up = -half[j * 2], out = half[j * 2 + 1];                       // (from the bottom to the top)
        for (let i = 0; i < N; i++) {
          const p = out * round[i * 2], q = out * round[i * 2 + 1];
          let a = p, b = up, f = q;
          if (shape) { const d = shape(p, up, q); a = d[0]; b = d[1]; f = d[2]; }
          a *= rx; b *= ry; f *= rz;
          const na = p / rx, nb = up / ry, nf = q / rz;
          for (let k = 0; k < 3; k++) { R[w + k] = c[k] + x[k] * a + y[k] * b + z[k] * f; R[w + 3 + k] = x[k] * na + y[k] * nb + z[k] * nf; }
          w += 6;
        }
      }
      const put = (j, i) => this.copy((j * N + (i === N ? 0 : i)) * 6, col, e, g, (i / N) * Math.PI * 2, (j / V) * ry * 2, kind);
      for (let j = 0; j < V; j++) for (let i = 0; i < N; i++) {
        put(j, i); put(j, i + 1); put(j + 1, i + 1); put(j, i); put(j + 1, i + 1); put(j + 1, i);
      }
    }
    // A trunk as one skin: at(t, push) -> its middle and its two directions; how far the muscles stand out is in MAP.
    torso(rings, at, r, { bare, woman, off, skin, top, low, open }) {
      const map = map_of(bare, woman), N = AROUND, n = rings.length, V = ROWS, none = ZERO;
      let w = 0;
      for (let i = 0; i < n; i++) {
        const [t, a, b, push = 0] = rings[i], { o, s, f } = at(t, push), thin = woman ? 1 - 0.1 * Math.exp(-(((t - 0.34) / 0.2) ** 2)) : 1;
        for (let q = 0; q < N; q++) {
          const m = i * N + q, out = map.out[m] + (t < 0.97 ? off : off * Math.max(0, (1.06 - t) / 0.09)), x = COS[q] * (a * thin + out) * r, y = SIN[q] * (b * thin + out) * r;
          V[w] = o[0] + s[0] * x + f[0] * y; V[w + 1] = o[1] + s[1] * x + f[1] * y; V[w + 2] = o[2] + s[2] * x + f[2] * y;
          w += 6;
        }
      }
      for (let i = 0; i < n; i++) for (let q = 0; q < N; q++) {                 // square to the surface as it came out
        const a = (i * N + (q + N - 1) % N) * 6, b = (i * N + (q + 1) % N) * 6, c = (Math.max(0, i - 1) * N + q) * 6, d = (Math.min(n - 1, i + 1) * N + q) * 6, p = (i * N + q) * 6;
        const x0 = V[b] - V[a], x1 = V[b + 1] - V[a + 1], x2 = V[b + 2] - V[a + 2], y0 = V[d] - V[c], y1 = V[d + 1] - V[c + 1], y2 = V[d + 2] - V[c + 2];
        V[p + 3] = x1 * y2 - x2 * y1; V[p + 4] = x2 * y0 - x0 * y2; V[p + 5] = x0 * y1 - x1 * y0;
      }
      const p0 = 6 * 4 * N, o0 = at(rings[4][0], 0).o;                          // (and outward)
      if (V[p0 + 3] * (V[p0] - o0[0]) + V[p0 + 4] * (V[p0 + 1] - o0[1]) + V[p0 + 5] * (V[p0 + 2] - o0[2]) < 0) for (let p = 0; p < n * N * 6; p += 6) { V[p + 3] = -V[p + 3]; V[p + 4] = -V[p + 4]; V[p + 5] = -V[p + 5]; }
      const C = [];                                                             // what is there: skin, the top, the trousers; darker in the hollows
      for (let i = 0; i < n; i++) for (let q = 0; q < N; q++) {
        const t = rings[i][0], show = top && (t > 0.985 || (open && SIN[q] > 0.3 && Math.abs(COS[q]) < (t - 0.55) * 1.15)), c = t < 0.02 ? low : top && !show ? top : skin, m = map.dark[i * N + q], l = c === skin ? m * (0.5 + 0.5 * m) : m;
        C.push([[c[0] * m, c[1] * l, c[2] * l], c === skin ? SKIN : CLOTH]);
      }
      const put = (i, q) => { const m = i * N + q % N, [c, k] = C[m]; this.copy(m * 6, c, none, k === SKIN ? 0.12 : 0.03, ANGLE[q % N], rings[i][0] * 0.6, k); };
      for (let i = 0; i + 1 < n; i++) for (let q = 0; q < N; q++) { put(i, q); put(i + 1, q); put(i + 1, q + 1); put(i, q); put(i + 1, q + 1); put(i, q + 1); }
    }
    // A limb from a over its joint b to c: s runs 0 .. 1 .. 2; the joint is rounded off.
    limb(a, b, c, side, from, to, radius, look, { n = 11, M = 10 } = {}) {
      const at = (s) => {
        if (s > 0.84 && s < 1.16) {
          const p = mix3(a, b, 0.84), q = mix3(b, c, 0.16), t = (s - 0.84) / 0.32;
          return mix3(mix3(p, b, t), mix3(b, q, t), t);
        }
        return s <= 1 ? mix3(a, b, s) : mix3(b, c, s - 1);
      };
      const rings = [];
      for (let i = 0; i <= n; i++) {
        const s = mix(from, to, i / n), r = along(radius, s);
        rings.push({ p: at(s), a: r, b: r, ...look(s) });
      }
      this.loft(rings, side, { M });
    }
    // A strand through points: hair, a scarf, a belt's end.
    strand(points, side, r0, r1, c, { e = ZERO, flat = 1, M = 6, g = 0, k: kind = PLAIN } = {}) {
      const rings = [], n = points.length - 1;
      for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
        const t = k / 3, p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(n, i + 2)];
        const p = [0, 1, 2].map((j) => 0.5 * (2 * p1[j] + (p2[j] - p0[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t * t + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t * t * t));
        const r = mix(r0, r1, (i + t) / n);
        rings.push({ p, a: r * flat, b: r, c, e, g, k: kind });
      }
      rings.push({ p: points[n], a: r1 * flat, b: r1, c, e, g, k: kind });
      this.loft(rings, side, { M });
    }
  }

  const ARM = [[0, 0.066], [0.14, 0.077], [0.34, 0.063], [0.56, 0.0605], [0.9, 0.042], [1.04, 0.0435], [1.24, 0.0515], [1.5, 0.043], [1.82, 0.0295], [2, 0.0275]];
  const SLIM = [[0, 0.06], [0.14, 0.066], [0.4, 0.053], [0.6, 0.05], [0.92, 0.038], [1.05, 0.0385], [1.28, 0.043], [1.6, 0.035], [2, 0.026]];
  const LEG = [[0, 0.104], [0.22, 0.112], [0.55, 0.094], [0.86, 0.063], [1.02, 0.06], [1.3, 0.0715], [1.5, 0.062], [1.8, 0.04], [2, 0.034]];

  // The trunk from the hips (0) to the neck (1): [how far up, half its width, half its depth, how far forward].
  const TORSO = [[-0.16, 0.06, 0.06], [-0.12, 0.112, 0.095], [-0.05, 0.142, 0.112], [0, 0.146, 0.114], [0.07, 0.142, 0.11], [0.14, 0.137, 0.104], [0.2, 0.133, 0.1], [0.26, 0.129, 0.097, 0.002], [0.32, 0.128, 0.096, 0.003], [0.38, 0.13, 0.097, 0.004],
    [0.44, 0.136, 0.099, 0.005], [0.5, 0.144, 0.102, 0.006], [0.56, 0.153, 0.105, 0.007], [0.61, 0.16, 0.107, 0.008], [0.65, 0.165, 0.108, 0.008], [0.69, 0.169, 0.109, 0.008], [0.73, 0.171, 0.109, 0.007], [0.78, 0.171, 0.107, 0.005], [0.83, 0.165, 0.102, 0.002],
    [0.88, 0.15, 0.093], [0.93, 0.124, 0.081], [0.98, 0.094, 0.069], [1.04, 0.067, 0.06]];
  const AROUND = 40, ANGLE = [], COS = [], SIN = [];
  for (let q = 0; q < AROUND; q++) { const s = q / AROUND * Math.PI * 2, a = s + 0.42 * Math.sin(2 * s) * (Math.sin(s) > 0 ? 1 : 0.4); ANGLE.push(a); COS.push(Math.cos(a)); SIN.push(Math.sin(a)); }     // (closer together in front)
  const maps = {};
  function map_of(bare, woman) {
    const key = (bare ? 1 : 0) + (woman ? 2 : 0);
    if (maps[key]) return maps[key];
    const out = [], dark = [], st = PARTS.step, hill = (a, w) => Math.exp(-((a / w) ** 2));
    for (const [t] of TORSO) for (let q = 0; q < AROUND; q++) {
      const x = Math.abs(COS[q]), f = SIN[q];
      let o = 0, d = 0;                                                     // o: how far it stands out; d: how deep in a hollow
      if (f > 0) {
        const w = st(0.05, 0.4, f);
        if (woman) o += 0.034 * hill(x - 0.4, 0.3) * hill(t - 0.685, 0.095) * w;
        else {
          const pec = st(0.03, 0.2, x) * (1 - st(0.8, 0.97, x)) * st(0.6 - 0.03 * x, 0.67 - 0.03 * x, t) * (1 - st(0.8, 0.93, t));
          o += 0.02 * pec * w; d += 0.5 * hill(t - 0.605 + 0.03 * x, 0.022) * (1 - st(0.75, 0.95, x)) * st(0.08, 0.2, x) + 0.4 * hill(x, 0.06) * st(0.6, 0.66, t) * (1 - st(0.85, 0.95, t));
        }
        const row = Math.abs(Math.sin(Math.PI * (t - 0.13) / 0.145)), belly = st(0.12, 0.16, t) * (1 - st(0.55, 0.6, t)), abs = belly * (1 - st(0.42, 0.56, x));
        o += (0.0075 * row * st(0.0, 0.16, x) * abs - 0.002 * belly * hill(x, 0.07)) * w * (woman ? 0.4 : 1);
        d += (0.34 * (1 - st(0, 0.5, row)) * abs + 0.36 * hill(x, 0.055) * belly + 0.3 * hill(x - 0.52, 0.07) * belly) * (woman ? 0.4 : 1);
        d += 0.18 * hill(t - 0.875 - 0.03 * x, 0.015) * st(0.1, 0.3, x);                                   // under the collar bones
        o += 0.004 * hill(t - 0.895 - 0.03 * x, 0.02) * st(0.1, 0.25, x);
        const rib = st(0.6, 0.75, x) * (1 - st(0.97, 1, x)) * st(0.36, 0.42, t) * (1 - st(0.6, 0.66, t)); d += 0.25 * rib * (0.5 - 0.5 * Math.cos(t * 95 + x * 8)); // the muscles of the ribs
      } else {
        o += -0.008 * hill(x, 0.1) * st(0.05, 0.2, t) * (1 - st(0.85, 0.95, t)) + 0.009 * hill(x - 0.5, 0.22) * hill(t - 0.77, 0.08) + 0.005 * hill(x - 0.22, 0.12) * st(0.05, 0.2, t) * (1 - st(0.5, 0.7, t));
        d += 0.45 * hill(x, 0.07) * st(0.05, 0.2, t) * (1 - st(0.85, 0.95, t)) + 0.22 * hill(x - 0.3, 0.05) * hill(t - 0.75, 0.07) + 0.2 * hill(t - 0.66 + 0.1 * x, 0.02) * st(0.2, 0.4, x);
      }
      o += 0.011 * hill(x - 0.95, 0.25) * hill(t - 0.62, 0.11) * (woman ? 0.3 : 1);                                // the broad back
      out.push(bare ? o : o * (woman ? 0.95 : 0.45)); dark.push(bare ? 1 - Math.min(0.55, d) : 1 - Math.min(0.12, d * 0.15));
    }
    return maps[key] = { out, dark };
  }

  // One fighter as it is seen: its joints in the world, and what the drawing remembers between frames.
  class Pose {
    constructor(f, team) {
      this.f = f; this.team = team;
      this.side = f.cur.face;                         // which side the leading arm and leg are on
      this.face = f.cur.face;
      // The way it faces, as an angle. It only ever turns one way round, so a spinning kick (which
      // faces back and then ahead again in the engine) is a whole spin.
      this.want = this.face > 0 ? 0 : Math.PI;
      this.angle = this.want;
      this.trail = [];
    }

    // Work out the joints in the world for this moment.
    solve(dt, t) {
      const f = this.f, [pts, hip, pose, face, turn] = f.now();
      if (face !== this.face) { this.face = face; this.want += Math.PI; }
      this.angle += (this.want - this.angle) * (1 - Math.exp(-dt * 20));
      const c = Math.cos(this.angle), s = Math.sin(this.angle);
      const F = this.F = [c, 0, s], L = this.L = [-s, 0, c];
      const H = this.H = [hip[0] * K, (GROUND - hip[1]) * K, 0];
      this.pose = pose; this.turned = turn;
      const k = this.k = f.size / S;                   // (some arts are taller)
      const side = this.side;
      const still = !f.plan.length || f.doing === "ready" || f.doing == null;
      this.sway = t;
      const breath = still ? Math.sin(t * 2.4 + this.team * 2) * 0.007 : 0;
      // A joint: how far forward and up it is, from the hips ...
      const flat = (n) => {
        let [x, y] = pts[n];
        if (n in f.tails) { x = f.tails[n][0] - hip[0]; y = f.tails[n][1] - hip[1]; }
        return [x * face * K, -y * K];
      };
      // ... and in the world, put lat metres to the side.
      const P = this.P = (n, lat = 0) => {
        const [x, y] = flat(n);
        return [H[0] + F[0] * x + L[0] * lat, H[1] + y, H[2] + F[2] * x + L[2] * lat];
      };
      // How straight an arm or a leg is: 0 folded .. 1 stretched out.
      const reach = (a, b, most) => { const [x0, y0] = flat(a), [x1, y1] = flat(b); return clamp01((Math.hypot(x1 - x0, y1 - y0) / (most * k * 1.1) - 0.55) / 0.42); };
      const fa = reach("shoulder", "fa2", 0.54), ba = reach("shoulder", "ba2", 0.54);
      const fl = reach("hip", "fl2", 0.84), bl = reach("hip", "bl2", 0.84);
      const wide = (f.look && f.look.build) || 1;
      const J = this.J = {};
      J.hip = H;
      J.neck = add(P("shoulder"), [0, breath, 0]);
      J.head = add(P("head"), [0, breath, 0]);
      this.across = norm(add(scale(L, side * 0.17), scale(F, (fa - ba) * 0.1)));      // the line of the shoulders, turned by a punch
      const up2 = flat("shoulder"), ul = Math.hypot(up2[0], up2[1]) || 1;
      this.up = norm(add(scale(F, up2[0] / ul), [0, up2[1] / ul, 0]));              // along the spine
      this.front = norm(add(scale(F, up2[1] / ul), [0, -up2[0] / ul, 0]));             // out of the chest
      const chest = add(J.neck, scale(this.up, -0.055 * k)), weapon = f.weapon;
      for (const [arm, sg, ext] of [["fa", 1, fa], ["ba", -1, ba]]) {
        J[arm + "0"] = add(chest, scale(this.across, sg * 0.178 * wide * k));
        J[arm + "1"] = add(P(arm + "1", side * sg * mix(0.25, 0.15, ext) * k), [0, breath, 0]);
        let lat = sg * mix(0.12, 0.03, ext);
        if (weapon === "staff") lat = 0.1;
        else if (weapon === "katana" && sg < 0) { const a = flat("fa2"), b = flat("ba2"); if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.3) lat = 0.06; }
        J[arm + "2"] = P(arm + "2", side * lat * k);
      }
      for (const [leg, sg, ext] of [["fl", 1, fl], ["bl", -1, bl]]) {
        const high = clamp01((flat(leg + "2")[1] + 0.5) / 0.5);                       // a kick comes to the middle
        J[leg + "0"] = add(H, scale(L, side * sg * 0.092 * wide * k));
        J[leg + "1"] = P(leg + "1", side * sg * mix(0.15, 0.08, high) * k);
        J[leg + "2"] = P(leg + "2", side * sg * mix(0.14, 0.02, high * ext) * k);
      }
      this.hand = side * (weapon === "staff" ? 0.1 : mix(0.12, 0.03, fa)) * k;
      return this;
    }

    // What strikes, for the trails: [point], or a blade's [root, tip].
    striking(kind) {
      const J = this.J;
      if (kind === "weapon") return "w1" in this.f.now()[0] ? [mix3(this.P("w0", this.hand), this.P("w1", this.hand), 0.35), this.P("w1", this.hand)] : null;
      const at = { hand: "fa2", back: "ba2", foot: "fl2", knee: "fl1", elbow: "fa1", back_foot: "bl2" }[kind];
      return at ? [J[at]] : null;
    }

    // A part that keeps its shape (fightparts.js): key names it, make(mesh) sculpts it; o its middle, then its axes and size.
    part(key, make, o, x, y, z, s) {
      this.rigid.push({ key, make, m: new Float32Array([x[0] * s, x[1] * s, x[2] * s, 0, y[0] * s, y[1] * s, y[2] * s, 0, z[0] * s, z[1] * s, z[2] * s, 0, o[0], o[1], o[2], 1]) });
    }

    // Write the body into mesh. gone: 0 .. 1 faded away; heat: how much it glows (power, a combo).
    build(mesh, gone, heat) {
      const { f, J, F, L, k, side, up, front, across, P } = this;
      const pts = f.now()[0];
      const look = f.look, wear = look.wear || [], cs = look.colours || {}, art = f.style ? f.style.name : "";
      const who = (WHO[art] || [])[f.outfit] || {}, woman = !!who.f;
      const r = (look.build || 1) * k * (woman ? 0.93 : 1);
      const has = (w) => wear.includes(w);
      const tc = TEAM[this.team], glow = scale(tc, 1.0 + heat), team = scale(tc, 0.55), faint = scale(tc, 0.35 + 0.5 * heat);
      mesh.rim = scale(tc, 0.9 + 1.6 * heat); mesh.fade = gone;
      this.rigid = []; this.glow = glow; this.eyes = f.rushing || f.focus >= 1 ? scale(tc, 3) : ZERO; this.gone = gone; this.rim = mesh.rim;
      const skin = colour(cs.skin || "skin_tan"), hairc = colour(cs.hair || "hair_black");
      const dyed = (name) => { const c = colour(name); return c[0] + c[1] + c[2] > 1.6 ? scale(c, 0.66) : c; };          // (white cloth keeps its folds)
      const topc = cs.top ? dyed(cs.top) : null, bottom = cs.bottom ? dyed(cs.bottom) : null;
      const extra = colour(cs.extra || "white"), hatc = colour(cs.hat || cs.hair || "black");
      const BARE = { c: skin, g: 0.12, k: SKIN };
      const sr = (profile, more = 0) => profile.map(([s, v]) => [s, (v + more) * r]);
      const key = `${art}|${f.outfit}|${this.team}|`, cloth = scale(topc || extra, 0.8);

      // --- legs and feet
      const feet = FEET[art] || "bare", inner = scale(L, -side);
      for (const leg of ["fl", "bl"]) {
        const a = J[leg + "0"], kn = J[leg + "1"], sole = J[leg + "2"], sg = leg === "fl" ? 1 : -1;
        const shin = norm(sub(sole, kn)), ank = add(sole, scale(shin, -0.07 * k));
        mesh.limb(a, kn, ank, L, bottom ? 1.2 : 0, 2, sr(LEG), () => BARE, { n: bottom ? 6 : 18, M: 14 });
        if (!bottom) mesh.egg(add(kn, scale(F, 0.02 * k)), [L, shin, F], [0.04 * r, 0.05 * r, 0.04 * r], skin, { g: 0.12, N: 10, V: 8, k: SKIN });     // the knee
        if (bottom) {
          const loose = has("hakama") ? [[0, 0.118], [0.5, 0.134], [1, 0.138], [1.6, 0.175], [1.92, 0.2]]
            : has("flare") ? [[0, 0.112], [0.4, 0.114], [1, 0.084], [1.5, 0.11], [1.9, 0.15]]
            : [[0, 0.114], [0.3, 0.119], [0.7, 0.103], [1, 0.09], [1.3, 0.101], [1.62, 0.098], [1.78, 0.072], [1.86, 0.058]];
          const end = loose[loose.length - 1][0], pleat = has("hakama") ? PLEATS : CLOTH;
          mesh.limb(a, kn, ank, L, 0, end, sr(loose), (s) => ({ c: bottom, g: 0.02, k: pleat, e: s > end - 0.05 ? faint : ZERO }), { n: 16, M: 18 });
        }
        if (has("trunks")) mesh.limb(a, kn, ank, L, 0, 0.64, sr([[0, 0.125], [0.3, 0.14], [0.64, 0.158]]), (s) => ({ c: s > 0.54 ? extra : scale(team, 0.8), e: s > 0.54 ? faint : scale(tc, 0.05), g: 0.3, k: CLOTH }), { n: 8, M: 18 });
        if (has("shin")) mesh.limb(a, kn, ank, L, 1.12, 1.88, sr(LEG, 0.014), () => ({ c: extra, g: 0.2, e: scale(tc, 0.06) }), { n: 6, M: 14 });
        if (has("wraps") && !bottom) mesh.limb(a, kn, ank, L, 1.72, 2, sr(LEG, 0.006), () => ({ c: colour("white"), g: 0, k: CLOTH }), { n: 4, M: 12 });
        // the foot: flat on the floor, or square to the shin in the air
        const sf = shin[0] * F[0] + shin[2] * F[2], su = shin[1];
        let toe = norm(add(scale(F, -su), [0, sf, 0]));
        if (su < 0) toe = norm(mix3(toe, F, clamp01(1 - (sole[1] - 0.04) / 0.14)));
        const top = norm(sub(scale(shin, -1), scale(toe, -(shin[0] * toe[0] + shin[1] * toe[1] + shin[2] * toe[2]))));
        mesh.loft([{ p: add(ank, scale(shin, -0.01 * k)), a: 0.036 * r, b: 0.037 * r, ...BARE }, { p: add(sole, scale(top, 0.04 * k)), a: 0.033 * r, b: 0.038 * r, ...BARE }], L, { M: 12 });
        this.part(key + "foot", (m) => PARTS.foot(m, feet, { skin, team }), add(sole, scale(top, 0.036 * k)), scale(inner, -sg), top, toe, r * 1.02);
      }

      // --- the body, from the hips to the neck: one skin, its muscles in it
      const spine = sub(J.neck, J.hip), off = topc ? 0.012 : 0;
      const open = topc && !has("robe") && (has("gi") || has("hakama") || has("sash"));         // (a collar that shows the chest)
      const low = bottom || scale(team, 0.8);
      mesh.torso(TORSO, (t, push) => {
        const s = norm(mix3(scale(L, side), across, clamp01(t))), d = s[0] * front[0] + s[1] * front[1] + s[2] * front[2];
        return { o: add(add(J.hip, scale(spine, t)), scale(front, push * k)), s, f: norm(sub(front, scale(s, d))) };
      }, r, { bare: !topc, woman, off, skin, top: topc, low, open });
      const nape = add(J.neck, scale(up, -0.025 * k)), throat = add(J.head, scale(up, -0.03 * k));
      mesh.loft([{ p: nape, a: 0.084 * r, b: 0.068 * r, ...BARE }, { p: mix3(nape, throat, 0.4), a: (woman ? 0.055 : 0.065) * r, b: (woman ? 0.056 : 0.062) * r, ...BARE }, { p: throat, a: (woman ? 0.048 : 0.06) * r, b: 0.056 * r, ...BARE }], L, { M: 16 });
      for (const [arm, s] of [["fa0", 1], ["ba0", -1]]) {                    // from the neck down to the shoulders
        const n = add(mix3(nape, throat, 0.3), scale(front, -0.014 * k)), c = add(J[arm], scale(up, 0.02 * r)), look = topc ? { c: topc, g: 0.03, k: CLOTH } : BARE;
        mesh.loft([{ p: add(n, scale(across, s * 0.02 * r)), a: 0.028 * r, b: 0.032 * r }, { p: mix3(n, c, 0.5), a: (0.036 + off * 0.6) * r, b: 0.044 * r }, { p: c, a: (0.05 + off * 0.5) * r, b: 0.054 * r }].map((R, i) => ({ ...R, ...(i ? look : BARE) })), front, { M: 12 });
      }
      const on = (t, lat, d) => add(add(add(J.hip, scale(spine, t)), scale(across, lat * r)), scale(front, d * r));
      const axes = [across, up, front];
      const edge = { e: scale(glow, 0.75) };
      if (has("vest") && topc) for (const s of [1, -1]) mesh.strand([on(0.98, s * 0.075, 0.03), on(0.84, s * 0.062, 0.106), on(0.7, s * 0.05, 0.132), on(0.1, s * 0.05, 0.124)], across, 0.009, 0.009, team, edge);
      if (open) {                                                           // the collar, crossing over, its edge alight
        const left = [on(1.0, 0.07, -0.03), on(0.93, 0.08, 0.05), on(0.8, 0.062, 0.118), on(0.55, 0.005, 0.132), on(0.1, -0.06, 0.122)], right = [on(1.0, -0.07, -0.03), on(0.93, -0.08, 0.05), on(0.8, -0.062, 0.114), on(0.6, -0.014, 0.126)];
        for (const line of [right, left]) {
          mesh.strand(line, across, 0.021 * r, 0.021 * r, cloth, { flat: 0.95, M: 8, k: CLOTH });
          mesh.strand(line.map((p) => add(p, add(scale(front, 0.016 * r), scale(across, (line === left ? -1 : 1) * 0.014 * r)))), across, 0.0055 * r, 0.0055 * r, team, edge);
        }
      }
      const thighs = mix3(mix3(J.fl0, J.fl1, 0.5), mix3(J.bl0, J.bl1, 0.5), 0.5), kneegap = sub(J.fl1, J.bl1);
      const spread = Math.min(0.16, Math.hypot(kneegap[0], kneegap[1], kneegap[2]) * 0.2);
      if (has("gi")) mesh.loft([{ p: J.hip, a: 0.158 * r, b: 0.125 * r }, { p: mix3(J.hip, thighs, 0.5), a: 0.172 * r, b: (0.13 + spread * 0.5) * r }, { p: thighs, a: 0.18 * r, b: (0.135 + spread) * r }]
        .map((R, i) => ({ ...R, c: topc || skin, e: i === 2 ? faint : ZERO, g: 0.02, k: CLOTH })), L, { M: 22, open: true });
      if (has("tiger")) {                                                   // a tiger's skin round the hips
        mesh.loft([0, 0.35, 0.7, 1].map((t, i) => ({ p: mix3(J.hip, thighs, t * 1.25), a: (0.158 + t * 0.03) * r, b: (0.125 + t * (0.02 + spread)) * r, c: [0.9, 0.36, 0.05], e: i === 3 ? faint : ZERO, g: 0.03, k: TIGER })), L, { M: 26, open: true });
      }
      if (has("robe")) {
        const knees = mix3(J.fl1, J.bl1, 0.5);
        mesh.loft([0, 0.25, 0.5, 0.78, 1.05].map((t, i) => ({ p: mix3(J.hip, knees, t), a: (0.155 + t * 0.06) * r, b: (0.12 + t * (0.07 + spread * 1.4)) * r, c: topc || extra, e: i === 4 ? faint : ZERO, g: 0.02, k: CLOTH })), L, { M: 24, open: true });
        for (const q of [0, 0.032, 0.064]) mesh.strand([on(1.0, 0.1 - q, -0.03), on(0.9, 0.1 - q, 0.07), on(0.75, 0.075 - q, 0.128), on(0.45, -0.03 - q, 0.126), on(0.1, -0.1 - q * 0.5, 0.09)], across, 0.02 * r, 0.02 * r, scale(topc || extra, 1 - q * 4), { flat: 0.9, M: 8, k: CLOTH, e: q ? ZERO : scale(tc, 0.12) });
      }
      // the belt, sash, cord or waistband: the fighter's own colour, and it shines
      const bw = has("trunks") || has("sash") || has("hakama") ? 0.1 : 0.06;
      const ring = (t, more) => ({ p: add(J.hip, scale(spine, 0.06 + t)), side: norm(mix3(scale(L, side), across, 0.06)), a: (0.152 + off + more) * r, b: (0.119 + off + more) * r });
      mesh.loft([-bw / 2, -bw * 0.3, -0.001, 0.001, bw * 0.3, bw / 2].map((t, i) => ({ ...ring(t, i === 1 || i === 4 ? 0.009 : i === 0 || i === 5 ? 0 : 0.0055), c: team, e: scale(glow, i === 2 || i === 3 ? 0.55 : 0.9), g: 0.1 })), L, { M: 26, open: true });
      if ("knot_t" in pts) {
        const knot = on(0.04, 0.02, 0.14), end = (lat, t) => mix3(knot, P("knot_t", side * lat), t), cloth = { e: glow, flat: 0.3 };
        mesh.egg(knot, axes, [0.028, 0.019, 0.018], team, { e: glow, N: 10, V: 7 });
        mesh.strand([knot, add(end(0.05, 0.6), scale(F, 0.03)), end(0.06, 1)], L, 0.016, 0.02, team, cloth);
        mesh.strand([knot, add(end(-0.02, 0.5), scale(F, 0.03)), end(-0.05, 0.85)], L, 0.016, 0.02, team, cloth);
      }
      if (!wear.length || has("sash")) for (const [a, b, w] of [[0.04, 0.06, 1], [-0.03, -0.05, 0.85]]) { const o = on(0.05, a * 0.6, -0.12), e = mix3(o, P("tail", side * b), 0.6 + 0.4 * w); mesh.strand([o, mix3(o, e, 0.55), e], L, 0.026, 0.038, team, { e: scale(glow, 0.7), flat: 0.22 }); }
      if (has("monkeytail")) {                                              // long, and never quite still
        const t = this.sway || 0, o = on(0.02, 0, -0.1), b = (x, y, z) => add(add(add(o, scale(F, -x * k)), [0, y * k, 0]), scale(L, z * k)), w = Math.sin(t * 2.1) * 0.05;
        const dip = Math.max(-0.2, 0.12 - o[1]);
        mesh.strand([o, b(0.14, Math.max(dip, -0.12), w * 0.4), b(0.34, Math.max(dip, -0.1 + w), w), b(0.48, 0.1 + w, w * 1.6), b(0.44, 0.31 + w, w * 2), b(0.3, 0.36 + w, w * 2), b(0.27, 0.25 + w, w * 1.8)], L, 0.025 * r, 0.013 * r, scale(hairc, 1.1), { M: 10, k: PARTS.HAIR });
      }
      if (has("beads")) for (let i = 0; i < 17; i++) {
        const w = (i / 16 - 0.5) * 2, z = 1 - w * w;
        mesh.egg(on(0.97 - 0.33 * z, w * 0.09, 0.05 + 0.085 * Math.sqrt(z)), axes, [0.0145, 0.0145, 0.0145], extra, { g: 0.6, N: 8, V: 6 });
      }
      if (has("scarf")) {
        for (const [y, w] of [[0.95, 0.1], [1.03, 0.092]]) mesh.loft([0, 0.25, 0.5, 0.75, 1].map((q) => { const b = Math.sin(q * Math.PI); return { p: add(J.hip, scale(spine, y + q * 0.09)), side: across, a: (w - 0.018 + 0.02 * b) * r, b: (w - 0.018 + 0.02 * b) * r, c: extra, e: scale(tc, 0.08), k: CLOTH }; }), L, { M: 18, open: true });
        mesh.strand([on(1.0, 0, -0.07), P("scarf1", side * 0.04), P("scarf2", side * 0.09)], L, 0.034, 0.055, extra, { e: scale(tc, 0.12), flat: 0.2, M: 8, k: CLOTH });
        mesh.strand([on(1.0, 0.03, -0.07), add(P("scarf1", side * 0.09), [0, -0.05, 0]), add(P("scarf2", side * 0.16), [0, -0.09, 0])], L, 0.03, 0.045, scale(extra, 0.85), { e: scale(tc, 0.1), flat: 0.2, M: 8, k: CLOTH });
      }
      if (has("gourd")) {
        const g0 = add(P("gourd", side * 0.14), scale(F, -0.03)), upright = [L, [0, 1, 0], F], g = [0.5, 0.19, 0.05];
        mesh.egg(g0, upright, [0.062, 0.066, 0.062], g, { g: 0.6, N: 16, V: 12 });
        mesh.egg(add(g0, [0, 0.085, 0]), upright, [0.036, 0.04, 0.036], g, { g: 0.6, N: 12, V: 9 });
        mesh.loft([0.05, 0.062].map((y) => ({ p: add(g0, [0, y, 0]), a: 0.035, b: 0.035, c: team, e: glow })), L, { M: 12, open: true });
        mesh.egg(add(g0, [0, 0.13, 0]), upright, [0.012, 0.016, 0.012], [0.2, 0.06, 0.03], { N: 8, V: 6 });
      }

      // --- arms and hands
      const covered = !!(topc && cs.sleeves), gloves = !!(f.style && f.style.gloves);
      const palm = this.pose.palm, kind = gloves ? "glove" : f.weapon || palm <= 0.5 ? "fist" : palm > 2.5 ? "beak" : palm > 1.5 ? "claw" : "open";
      for (const arm of ["fa", "ba"]) {
        const a = J[arm + "0"], el = J[arm + "1"], h = J[arm + "2"], sg = side * (arm === "fa" ? 1 : -1);
        mesh.limb(a, el, h, L, covered ? 1 : 0, 1.96, sr(woman ? SLIM : ARM), () => BARE, { n: covered ? 8 : 18, M: 14 });
        if (covered) {
          const cut = has("sleeves") ? [[0, 0.084], [0.5, 0.078], [1, 0.082], [1.5, 0.112], [1.8, 0.135]] : has("gi") || has("hakama") ? [[0, 0.084], [0.5, 0.08], [1, 0.082], [1.55, 0.094]] : [[0, 0.08], [0.5, 0.068], [1, 0.057], [1.4, 0.056], [1.85, 0.04]];
          const end = cut[cut.length - 1][0];
          mesh.limb(a, el, h, L, 0, end, sr(cut), (s) => ({ c: topc, g: 0.02, k: CLOTH, e: s > end - 0.06 ? faint : ZERO }), { n: 16, M: 16 });
          if (end < 1.7 || has("sleeves")) mesh.limb(a, el, h, L, end - 0.16, end - 0.01, sr([[0, cut[cut.length - 1][1] * 0.9]]), () => ({ c: scale(topc, 0.25) }), { n: 2, M: 16 });       // (dark inside)
        } else if (topc && !has("vest") && !has("robe")) mesh.limb(a, el, h, L, 0, 0.5, sr([[0, 0.086], [0.5, 0.08]]), () => ({ c: topc, g: 0.02, k: CLOTH }), { n: 6, M: 16 });
        if (has("wraps") || has("fur")) mesh.limb(a, el, h, L, has("fur") ? 1.5 : 1.35, 1.96, sr(ARM, has("fur") ? 0.016 : 0.0055), () => ({ c: has("fur") ? scale(hairc, 1.2) : extra, g: 0, k: has("fur") ? PARTS.HAIR : CLOTH }), { n: 6, M: 14 });
        if (has("armbands")) mesh.limb(a, el, h, L, 0.46, 0.58, sr([[0, 0.076]]), () => ({ c: team, e: glow }), { n: 2, M: 16 });
        const out = norm(sub(h, el)), over = norm(crossv(out, L)), x = scale(norm(crossv(over, out)), sg);
        this.part(key + kind, (m) => PARTS.hand(m, kind, { skin, team, extra, wrap: has("wraps") }), h, x, out, over, r * (woman ? 0.96 : 1.04));
      }

      // --- weapons
      if (f.weapon && "w1" in pts) {
        const w0 = P("w0", this.hand), w1 = P("w1", this.hand), way = norm(sub(w1, w0));
        if (f.weapon === "staff") {
          const shod = (t) => t < 0.105 || t > 0.895;
          mesh.loft([0, 0.02, 0.1, 0.11, 0.89, 0.9, 0.98, 1].map((t) => ({ p: mix3(w0, w1, t), a: 0.016, b: 0.016, c: shod(t) ? team : scale(colour("brown"), 0.7), e: shod(t) ? scale(glow, 1.5) : ZERO, g: 0.6 })), L, { M: 12 });
        } else {
          const wh = P("wh", this.hand), bow = scale(crossv(L, way), 0.02 * side);
          mesh.loft(Array.from({ length: 15 }, (_, i) => ({ p: mix3(wh, w0, i / 14), a: 0.014 + (i % 2) * 0.0022, b: 0.018 + (i % 2) * 0.0022, c: i % 2 ? [0.03, 0.03, 0.05] : [0.3, 0.28, 0.26], e: scale(tc, 0.06), g: 0.2 })), L, { M: 10 });
          mesh.loft([0, 0.006, 0.012].map((d, i) => ({ p: add(w0, scale(way, 0.02 + d)), a: 0.04 + (i === 1 ? 0.003 : 0), b: 0.044 + (i === 1 ? 0.003 : 0), c: [0.85, 0.5, 0.1], g: 0.85 })), L, { M: 18 });
          mesh.loft([0.03, 0.3, 0.6, 0.85, 0.96, 1].map((t) => ({ p: add(mix3(w0, w1, t), scale(bow, 4 * t * (1 - t))), a: t < 1 ? 0.0045 : 0.0014, b: 0.019 * (t < 0.95 ? 1 : t < 1 ? 0.6 : 0.15), c: [0.75, 0.8, 0.9], e: add([0.12, 0.14, 0.18], scale(tc, 0.5 + heat)), g: 0.9 })), L, { M: 6 });
        }
      }
      this.build_head(mesh, { key, who, skin, hairc, hatc, extra, team, glow, has, look, pts, r: k * (woman ? 0.97 : 1) });
    }

    // The head, where it looks; and what hangs from it and swings.
    build_head(mesh, { key, who, skin, hairc, hatc, extra, team, glow, has, look, pts, r }) {
      const { J, F, L, P, side, front, f } = this;
      // It looks ahead, at the other one, more than the body's lean would have it.
      const upright = Math.abs(this.turned || 0) < 25 && f.doing !== "down";
      const hy = norm(mix3(sub(J.head, J.neck), [0, 0.17, 0], upright ? 0.55 : 0)), hf = hy[0] * F[0] + hy[2] * F[2];
      const hz = Math.abs(hy[1]) + Math.abs(hf) < 0.1 ? front : norm(sub(scale(F, hy[1]), [0, hf, 0]));
      const hx = norm(crossv(hy, hz)), s = r * 1.1, C = add(J.head, scale(hy, -0.02 * r));
      const at = (x, y, z) => add(C, add(add(scale(hx, x * s), scale(hy, y * s)), scale(hz, z * s)));
      const tip = (n, lat = 0) => P(n, side * lat), hair = look.hair;
      this.part(key + "head", (m) => PARTS.head(m, { skin, hair: hairc, hatc, extra, team, style: hair, hat: look.hat, wear: look.wear, monk: f.style.name === "Shaolin Staff", ...who }), C, hx, hy, hz, s);
      const H = { g: 0.3, k: PARTS.HAIR };
      if ("braid" in pts) {
        const o = at(0, 0.06, -0.1), e = tip("braid"), m = add(mix3(o, e, 0.4), scale(hz, -0.03));
        for (let i = 0; i < 12; i++) { const t = i / 11, p = mix3(mix3(o, m, t), mix3(m, e, t), t); mesh.egg(add(p, scale(hx, (i % 2 ? 1 : -1) * 0.006)), [hx, hy, hz], [0.026 - i * 0.0012, 0.024, 0.024 - i * 0.001], i === 11 ? team : hairc, { ...H, e: i === 11 ? glow : ZERO, N: 9, V: 7 }); }
      }
      if ("pony" in pts) {
        const o = at(0, 0.075, -0.1), e = tip("pony");
        mesh.egg(o, [hx, hy, hz], [0.024, 0.024, 0.02], team, { e: glow, N: 10, V: 7 });
        for (const [x, w, l] of [[0, 1, 1], [0.022, 0.7, 0.9], [-0.022, 0.7, 0.94]]) { const q = add(mix3(o, e, l), scale(hx, x * 0.6)); mesh.strand([o, add(add(mix3(o, q, 0.35), scale(hz, -0.055)), scale(hx, x)), add(mix3(o, q, 0.75), scale(hz, -0.03)), q], L, 0.03 * w, 0.005, hairc, { ...H, M: 9 }); }
      }
      if ("lock2" in pts) for (const s of [-0.07, -0.038, 0, 0.038, 0.07]) mesh.strand([at(s * 0.9, 0.05, -0.075 + Math.abs(s) * 0.7), tip("lock1", s * 1.25), tip("lock2", s * 1.5)], L, 0.04, 0.006, scale(hairc, 1 - Math.abs(s)), { ...H, M: 9, flat: 0.7 });
      if ("hood2" in pts) for (const q of [0.02, -0.02]) mesh.strand([at(0, 0.05, -0.1), tip("hood1", q), tip("hood2", q * 2.2)], L, 0.022, 0.032, team, { e: scale(glow, 0.6), flat: 0.2 });
      if (has("headband")) for (const s of [0.02, -0.03]) { const o = at(0, 0.048, -0.108); mesh.strand([o, mix3(at(s, 0.044, -0.13), tip("band_t", s), 0.5), tip("band_t", s * 2)], L, 0.012, 0.018, team, { e: scale(glow, 0.8), flat: 0.22 }); }
    }
  }

  MR.fightbody = { K, TEAM, LAYOUT, Mesh, Pose, WHO, FEET, colour, mix, mix3, clamp01 };
})();

"use strict";
// The detailed bike and cars of the 3D chase. Each model is built once, in its own space, and kept
// on the graphics card; a frame only says where it stands (and its paint), so detail costs little.
// Loaded after cars3d.js: it replaces the Renderer's car_model and bike_model.
(function () {
  const X = MR.chase3d;
  if (!X) return;
  const { at, add, sub, scale, norm, crossv, rgb, ZERO, NOBOX, UNIT, Builder } = X;
  const R = X.Renderer.prototype;

  // --- materials: colour, emission, and what it is made of (read by the lit shader) ---------------
  const mat = (kind) => (c, rough = 0.3, e = ZERO) => ({ c, e, m: kind + Math.max(0.04, Math.min(0.96, rough)) });
  const coat = mat(2), metal = mat(3), glass = mat(4), plain = mat(5);
  const PAINT = coat([-1, 1, 0], 0.1), PAINT2 = coat([-1, 0.55, 0], 0.14);      // (the paint of whoever wears it)
  const lamp = (e) => ({ c: ZERO, e, m: 0 });
  const CHROME = metal([0.8, 0.82, 0.86], 0.1), ALU = metal([0.55, 0.57, 0.6], 0.32), STEEL = metal([0.3, 0.31, 0.34], 0.38);
  const GOLD = metal([0.9, 0.6, 0.18], 0.22), BLACK = plain([0.02, 0.02, 0.023], 0.45), RUBBER = plain([0.022, 0.022, 0.024], 0.75);
  const PIANO = coat([0.008, 0.008, 0.01], 0.08), VOID = plain([0.003, 0.003, 0.004], 0.95), GLASS = glass([0.01, 0.014, 0.02], 0.05);
  const WHITE = coat([0.85, 0.86, 0.88], 0.12), PLATE = { ...plain([0.75, 0.75, 0.7], 0.5), e: [0.1, 0.1, 0.09] };
  const HEAD = lamp([3.4, 3.5, 3.6]), DAY = lamp([1.5, 1.7, 2.1]), TAIL = lamp([3.2, 0.1, 0.07]), REDGLASS = { ...glass([0.16, 0.005, 0.008], 0.08), e: [0.16, 0.004, 0.006] };
  const AMBER = { ...glass([0.4, 0.16, 0.02], 0.1), e: [0.12, 0.05, 0.0] };

  // --- geometry -----------------------------------------------------------------------------------
  const HERE = { o: [0, 0, 0], r: [1, 0, 0], u: [0, 1, 0], f: [0, 0, 1] };
  const mix = (a, b, t) => a + (b - a) * t;
  const ease = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  // The value at s along [[s, v], ...], smoothly from one to the next.
  function along(keys, s) {
    if (s <= keys[0][0]) return keys[0][1];
    for (let i = 0; i + 1 < keys.length; i++) if (s <= keys[i + 1][0]) {
      const [s0, v0] = keys[i], [s1, v1] = keys[i + 1], d = s1 - s0, t = (s - s0) / d;
      const slope = (k) => (k <= 0 || k >= keys.length - 1) ? null : ((keys[k][1] - keys[k - 1][1]) * (keys[k + 1][1] - keys[k][1]) <= 0 ? 0 : (keys[k + 1][1] - keys[k - 1][1]) / (keys[k + 1][0] - keys[k - 1][0]));
      const chord = (v1 - v0) / d, m0 = (slope(i) ?? chord) * d, m1 = (slope(i + 1) ?? chord) * d;
      return v0 + t * (m0 + t * (3 * (v1 - v0) - 2 * m0 - m1 + t * (m0 + m1 - 2 * (v1 - v0))));
    }
    return keys[keys.length - 1][1];
  }
  // A surface through a grid of points P[i][j]; mat_of(i, j) is each face's material (null: a hole).
  // Its normals are smooth where it bends gently and sharp where it folds.
  function sheet(B, P, mat_of, { round = false } = {}) {
    const I = P.length - 1, J = P[0].length - 1, N = [];
    for (let i = 0; i < I; i++) {
      N.push([]);
      for (let j = 0; j < J; j++) {
        const n = crossv(sub(P[i + 1][j + 1], P[i][j]), sub(P[i][j + 1], P[i + 1][j])), l = Math.hypot(...n);
        N[i].push(l > 1e-9 ? scale(n, 1 / l) : null);
      }
    }
    const of = (i, j) => { if (round) j = (j + J) % J; return N[i] && N[i][j]; };
    for (let i = 0; i < I; i++) for (let j = 0; j < J; j++) {
      const own = N[i][j], m = own && (typeof mat_of === "function" ? mat_of(i, j) : mat_of);
      if (!m) continue;
      const corner = (a, b) => {
        let n = [0, 0, 0];
        for (const [x, y] of [[a - 1, b - 1], [a - 1, b], [a, b - 1], [a, b]]) {
          const o = of(x, y);
          if (o && o[0] * own[0] + o[1] * own[1] + o[2] * own[2] > 0.62) n = add(n, o);
        }
        B.vert(P[a][b], norm(n), m.c, m.e, NOBOX, m.m);
      };
      corner(i, j); corner(i + 1, j); corner(i + 1, j + 1); corner(i, j); corner(i + 1, j + 1); corner(i, j + 1);
    }
  }
  // A hull along z through keys {z, y (its middle), h, w, n (how square), t (narrower toward its top)}.
  function hull(B, keys, m, { N = 16, M = 20, caps = true, x = 0 } = {}) {
    const k = (f, d) => keys.map((r) => [r.z, r[f] ?? d]);
    const K = { y: k("y"), h: k("h"), w: k("w"), n: k("n", 2.4), t: k("t", 0) };
    const z0 = keys[0].z, z1 = keys[keys.length - 1].z, P = [];
    for (let i = 0; i <= N; i++) {
      const z = mix(z0, z1, (1 - Math.cos(Math.PI * i / N)) / 2), [y, h, w, n, t] = ["y", "h", "w", "n", "t"].map((f) => along(K[f], z));
      P.push([]);
      for (let j = 0; j <= M; j++) {
        const a = j / M * Math.PI * 2 - Math.PI / 2, c = Math.cos(a), s = Math.sin(a), p = 2 / n;
        const ys = Math.sign(s) * Math.abs(s) ** p, xs = Math.sign(c) * Math.abs(c) ** p * (1 - t * Math.max(0, ys));
        P[i].push([x + xs * w / 2, y + ys * h / 2, z]);
      }
    }
    if (caps) { P.unshift(P[0].map(() => [x, K.y[0][1], z0])); P.push(P[1].map(() => [x, K.y[K.y.length - 1][1], z1])); }
    const mid = (i, j) => { const a = P[i][j], b = P[Math.min(P.length - 1, i + 1)][(j + 1) % (M + 1)]; return scale(add(a, b), 0.5); };
    sheet(B, P, typeof m === "function" ? (i, j) => m(mid(i, j), (j + 0.5) / M) : m, { round: true });
  }
  // A limb along points [x, y, z, rx, rz]: rx across, rz the other way; bends smoothly.
  function limb(B, pts, m, { N = 5, M = 12 } = {}) {
    const L = pts.length - 1, keys = [0, 1, 2, 3, 4].map((f) => pts.map((p, i) => [i, p[f] ?? p[3]]));
    const C = [];
    for (let i = 0; i <= L * N; i++) C.push(keys.map((k) => along(k, i / N)));
    const P = C.map((c, i) => {
      const d = norm(sub(C[Math.min(L * N, i + 1)].slice(0, 3), C[Math.max(0, i - 1)].slice(0, 3)));
      let r = Math.abs(d[0]) > 0.93 ? [0, 0, 1] : [1, 0, 0];
      const f = norm(crossv(d, r)); r = crossv(f, d);
      return Array.from({ length: M + 1 }, (_, j) => { const a = j / M * Math.PI * 2; return add(c.slice(0, 3), add(scale(r, Math.cos(a) * c[3]), scale(f, Math.sin(a) * c[4]))); });
    });
    P.unshift(P[0].map(() => pts[0].slice(0, 3))); P.push(P[0].map(() => pts[L].slice(0, 3)));
    sheet(B, P, typeof m === "function" ? (i, j) => m((i - 0.5) / (L * N), (j + 0.5) / M) : m, { round: true });
  }
  // Turned on a lathe about the x axis: profile [[x, r], ...], from angle a0 to a1 (0 straight up, front next).
  function lathe(B, c, prof, m, { N = 28, a0 = 0, a1 = Math.PI * 2 } = {}) {
    const P = [];
    for (let i = 0; i <= N; i++) { const a = mix(a0, a1, i / N); P.push(prof.map(([x, r]) => [c[0] + x, c[1] + Math.cos(a) * r, c[2] + Math.sin(a) * r])); }
    sheet(B, P, typeof m === "function" ? (i, j) => m(j, i) : m);
  }
  const box = (B, x, y, z, sx, sy, sz, m) => { B.gloss = m.m; B.box(HERE, x, y, z, sx, sy, sz, m.c, m.e); B.gloss = 0; };
  const rod = (B, a, b, r, m, n = 8, r1 = r) => B.tube(HERE, a, b, r, r1, m.c, { emit: m.e, gloss: m.m, n, ends: false });
  const egg = (B, x, y, z, r, m, sy = 1, N = 12) => B.ball(HERE, x, y, z, r, m.c, m.e, sy, { gloss: m.m, N, Mr: Math.ceil(N * 0.6) });

  // --- wheels: of radius 1, on an axle along x, their faces looking to +x --------------------------
  function car_wheel(B, fine, { rim = ALU, dark = STEEL, spokes = 5, glow = null, wide = 0.3 } = {}) {
    const N = fine ? 36 : 16, w = wide;
    lathe(B, [0, 0, 0], [[-w, 0.66], [-w, 0.93], [-w * 0.75, 1], [w * 0.72, 1], [w * 0.95, 0.95], [w * 1.04, 0.84], [w * 0.98, 0.72]], RUBBER, { N });
    lathe(B, [0, 0, 0], [[w * 0.98, 0.725], [w * 1.0, 0.69], [w * 0.8, 0.66], [-w * 0.2, 0.62]], rim, { N });
    lathe(B, [0, 0, 0], [[-w * 0.2, 0.66], [-w * 0.2, 0.05]], VOID, { N: 12 });
    lathe(B, [w * 0.1, 0, 0], [[0, 0.52], [0.02, 0.5], [0.02, 0.2]], STEEL, { N });                  // the brake disc
    if (glow) lathe(B, [0, 0, 0], [[w * 1.05, 0.745], [w * 1.05, 0.715]], lamp(glow), { N });
    for (let k = 0; k < spokes; k++) for (const o of fine ? [-0.13, 0.13] : [0]) {                   // twin spokes, dished
      const a = k / spokes * Math.PI * 2, wd = fine ? 0.055 : 0.14;
      const S = (r, off, x) => { const c = Math.cos(a), s = Math.sin(a), q = off + o * (0.55 + r); return [x, c * r - s * q, s * r + c * q]; };
      const P = [0.1, 0.3, 0.52, 0.69].map((r, i) => { const x = w * [0.72, 0.78, 0.84, 0.94][i]; return [S(r, -wd, x - 0.07), S(r, -wd * 0.75, x), S(r, wd * 0.75, x), S(r, wd, x - 0.07)]; });
      sheet(B, P, (i, j) => (j === 1 ? rim : dark));
    }
    lathe(B, [0, 0, 0], [[w * 0.6, 0.17], [w * 0.82, 0.15], [w * 0.88, 0.09], [w * 0.88, 0]], rim, { N: 14 });
  }
  function bike_wheel(B, wide) {
    const w = wide, prof = [];
    for (let k = 0; k <= 10; k++) { const a = mix(-1.45, 1.45, k / 10); prof.push([Math.sin(a) * w, 0.79 + Math.cos(a) * 0.21]); }
    lathe(B, [0, 0, 0], prof, RUBBER, { N: 44 });
    const rim = coat([0.02, 0.02, 0.024], 0.2);
    for (const s of [-1, 1]) {
      lathe(B, [0, 0, 0], [[s * w * 0.98, 0.82], [s * w * 0.8, 0.79], [s * w * 0.72, 0.72], [s * w * 0.3, 0.69], [0, 0.69]], rim, { N: 44 });
      lathe(B, [0, 0, 0], [[s * w * 0.995, 0.815], [s * w * 0.9, 0.795]], lamp([0.12, 1.5, 0.6]), { N: 44 });   // a thin line round the rim
      lathe(B, [0, 0, 0], [[s * w * 0.95, 0.55], [s * w * 0.95, 0.36], [s * w * 0.8, 0.34]], ALU, { N: 30 });    // the brake discs
      lathe(B, [0, 0, 0], [[s * w * 0.9, 0.36], [s * w * 0.9, 0.16]], (j, i) => (i % 3 ? null : GOLD), { N: 30 });
    }
    for (let k = 0; k < 5; k++) for (const o of [-0.2, 0.2]) {
      const a = k / 5 * Math.PI * 2, b = a + o, p = [0, Math.cos(a) * 0.12, Math.sin(a) * 0.12], q = [0, Math.cos(b) * 0.71, Math.sin(b) * 0.71];
      rod(B, p, q, 0.05, rim, 6, 0.035);
    }
    lathe(B, [0, 0, 0], [[-w * 1.2, 0], [-w * 1.2, 0.09], [-w, 0.15], [w, 0.15], [w * 1.2, 0.09], [w * 1.2, 0]], ALU, { N: 16 });
  }

  // --- cars ----------------------------------------------------------------------------------------
  // top: the bonnet, shoulder and boot line; plan: how wide; roof: the cabin's outline; glass: where
  // the roof panel starts and ends; pillar: the posts between the side windows. All in shares of the
  // length from the tail (0) to the nose (1), heights in world units.
  const CARS = {
    sedan: { r: 0.112, axle: [0.195, 0.815], floor: 0.07, seams: [0.27, 0.465, 0.665], pillar: [0.465],
             top: [[0, 0.265], [0.025, 0.315], [0.1, 0.332], [0.3, 0.325], [0.67, 0.302], [0.85, 0.272], [0.95, 0.235], [1, 0.19]],
             roof: [[0.1, 0], [0.2, 0.072], [0.31, 0.135], [0.42, 0.152], [0.52, 0.145], [0.62, 0.075], [0.71, 0]], panel: [0.29, 0.535] },
    hatch: { r: 0.112, axle: [0.185, 0.82], floor: 0.075, seams: [0.25, 0.46, 0.67], pillar: [0.26, 0.46],
             top: [[0, 0.27], [0.02, 0.315], [0.1, 0.33], [0.4, 0.322], [0.7, 0.305], [0.88, 0.272], [0.96, 0.235], [1, 0.19]],
             roof: [[0.015, 0], [0.05, 0.085], [0.1, 0.148], [0.3, 0.17], [0.52, 0.158], [0.64, 0.08], [0.735, 0]], panel: [0.085, 0.54] },
    coupe: { r: 0.107, axle: [0.195, 0.81], floor: 0.06, seams: [0.36, 0.64], pillar: [0.36],
             top: [[0, 0.25], [0.02, 0.295], [0.1, 0.305], [0.35, 0.292], [0.66, 0.27], [0.86, 0.238], [0.96, 0.195], [1, 0.155]],
             roof: [[0.07, 0], [0.2, 0.068], [0.34, 0.122], [0.43, 0.132], [0.52, 0.122], [0.61, 0.065], [0.7, 0]], panel: [0.33, 0.53] },
    suv: { r: 0.13, axle: [0.185, 0.81], floor: 0.1, seams: [0.25, 0.455, 0.665], pillar: [0.25, 0.455], boxy: true,
           top: [[0, 0.33], [0.015, 0.365], [0.1, 0.378], [0.4, 0.375], [0.7, 0.362], [0.88, 0.34], [0.965, 0.305], [1, 0.25]],
           roof: [[0.012, 0], [0.04, 0.11], [0.09, 0.165], [0.3, 0.18], [0.56, 0.172], [0.66, 0.09], [0.75, 0]], panel: [0.07, 0.575] },
    wedge: { r: 0.1, axle: [0.2, 0.805], floor: 0.045, seams: [0.42, 0.66], pillar: [0.36], low: true,
             top: [[0, 0.225], [0.02, 0.26], [0.12, 0.27], [0.35, 0.256], [0.65, 0.238], [0.8, 0.226], [0.9, 0.188], [0.96, 0.146], [1, 0.1]],
             roof: [[0.1, 0], [0.25, 0.062], [0.38, 0.105], [0.46, 0.108], [0.54, 0.096], [0.66, 0.046], [0.765, 0]], panel: [0.37, 0.545] },
  };
  const PLAN = [[0, 0.78], [0.02, 0.89], [0.07, 0.965], [0.2, 1], [0.5, 0.975], [0.8, 1], [0.91, 0.965], [0.97, 0.88], [1, 0.76]];
  // the side of the body seen end on: how far out it is, at each share of its height
  const SIDE = [[0, 0.935], [0.12, 0.965], [0.36, 0.982], [0.6, 1], [0.66, 0.984], [0.84, 0.97], [0.94, 0.93], [1, 0.86]];

  function car_body(B, style, kind, W, L, fine) {
    const S = CARS[style], hw = W / 2, y0 = S.floor, ra = S.r * 1.13;
    const zs = (s) => (s - 0.5) * L;
    const top = (s) => along(S.top, s);
    const gap = S.low ? 0.05 : 0.07;
    // how far back the rounded nose and tail stand at (x, y)
    const bow = (s, x, y) => {
      const a = (x / hw) ** 2, f = ease(0.78, 1, s), b = ease(0.2, 0, s), m = S.low ? 0.1 : 0.17;
      return -f * (a * 0.085 + Math.max(0, y - m) ** 2 * 3.2 + Math.max(0, 0.12 - y) * 0.25) + b * (a * 0.05 + Math.max(0, 0.16 - y) * 0.35);
    };
    const side = (s, y) => {
      let flare = 0;
      for (const a of S.axle) flare += 0.012 * Math.exp(-(((s - a) * L / ra) ** 2) * 1.2) * ease(0.36, 0.14, y);
      return hw * along(PLAN, s) * along(SIDE, (y - y0) / (top(s) - y0)) + flare - (fine ? 0 : 0.0);
    };
    const pt = (s, x, y, out = 0) => [x, y, zs(s) + bow(s, x, y) + out];
    const under = (s) => {
      let y = y0 + ease(0.1, 0, s) * gap * 0.7 + ease(0.95, 1, s) * 0.01;
      for (const a of S.axle) { const d = (s - a) * L; if (Math.abs(d) < ra) y = Math.max(y, S.r + Math.sqrt(ra * ra - d * d)); }
      return y;
    };
    // stations along it: evenly, closer round the wheel arches and at either end
    const st = [];
    for (let i = 0, n = fine ? 26 : 10; i <= n; i++) st.push(i / n);
    for (const a of S.axle) for (let i = 0, n = fine ? 14 : 6; i <= n; i++) st.push(a + Math.cos(Math.PI * i / n) * ra / L * 0.9995);
    for (const a of S.axle) st.push(a - ra / L * 1.002, a + ra / L * 1.002);
    if (fine) st.push(0.008, 0.02, 0.055, 0.945, 0.975, 0.99);
    st.push(...S.panel); st.sort((a, b) => a - b);
    const sta = st.filter((s, i) => s >= 0 && s <= 1 && (!i || s - st[i - 1] > 1e-5));
    const two = kind === "police";
    const doors = [S.seams[0], S.seams[S.seams.length - 1]];
    // the body shell: up one side, over, down the other
    const up = fine ? [0, 0.08, 0.2, 0.36, 0.5, 0.6, 0.66, 0.76, 0.86, 0.94, 1] : [0, 0.3, 0.6, 0.66, 0.9, 1], over = fine ? [0.8, 0.55, 0.28] : [0.5];
    const sec = (s) => {
      const u = under(s), t = top(s), xt = side(s, t), half = [];
      for (const v of up) { const y = Math.max(u, mix(y0, t, v)) + (v === 0 ? 0 : 0); half.push([side(s, v === 0 ? u : Math.max(u + v * 0.002, y)), v === 0 ? u : Math.max(u + v * 0.002, y)]); }
      const crown = 0.016 * ease(0, 0.1, s) * ease(1, 0.9, s);
      for (const k of over) half.push([xt * k, t + crown * (1 - k * k) + (S.low ? 0 : (k < 0.6 ? 0.004 : 0))]);
      return [...half.map(([x, y]) => pt(s, -x, y)), pt(s, 0, t + crown), ...half.reverse().map(([x, y]) => pt(s, x, y))];
    };
    const P = sta.map(sec), J = P[0].length - 1;
    const trim = S.boxy ? 0.16 : 0.11;
    sheet(B, P, (i, j) => {
      const s = (sta[i] + sta[i + 1]) / 2, k = Math.min(j, J - 1 - j), y = (P[i][j][1] + P[i + 1][j + 1][1]) / 2;
      if (k < up.length - 1 && y < y0 + trim * (top(s) - y0) * 1.2 + 0.005) return BLACK;
      if (two && k < up.length - 1 && s > doors[0] && s < doors[1]) return WHITE;
      return PAINT;
    });
    // its flat ends: strips from side to side
    for (const s of [0, 1]) {
      const row = P[s ? P.length - 1 : 0], H = (J / 2) | 0, Q = [];
      for (let j = 0; j <= H; j++) { const a = row[j]; Q.push([-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1].map((k) => pt(s, a[0] * k * -1, a[1]))); }
      sheet(B, Q, (i) => (i < 2 ? BLACK : PAINT));
    }
    // wheel arches: dark inside, with a caliper on each disc
    for (const a of S.axle) for (const sd of [-1, 1]) {
      const Q = [];
      for (let i = 0; i <= 14; i++) { const an = Math.PI * i / 14, z = Math.cos(an) * ra, y = Math.max(y0, S.r + Math.sin(an) * ra), x = side(a + z / L, y); Q.push([[sd * x, y, zs(a) + z], [sd * (x - 0.012), y, zs(a) + z * 0.985], [sd * (hw - 0.16), y, zs(a) + z]]); }
      sheet(B, Q, (i, j) => (j ? VOID : BLACK));
      sheet(B, Q.map((q) => [q[2], [q[2][0], y0 - 0.02, q[2][2]]]), VOID);
      if (fine) box(B, sd * (hw - 0.04), S.r + S.r * 0.05, zs(a) - S.r * 0.36, 0.02, S.r * 0.4, S.r * 0.16, kind === "car" ? STEEL : coat([0.6, 0.03, 0.03], 0.2));
    }
    box(B, 0, y0 + 0.012, 0, W * 0.6, 0.02, L * 0.9, VOID);
    // the cabin: windows, posts, a painted roof
    const c0 = S.roof[0][0], c1 = S.roof[S.roof.length - 1][0], peak = Math.max(...S.roof.map((r) => r[1]));
    const cs = sta.filter((s) => s > c0 && s < c1); cs.unshift(c0); cs.push(c1);
    for (const p of S.pillar) cs.push(p - 0.011, p + 0.011);
    if (fine) for (let i = 1; i < 14; i++) cs.push(mix(c0, c1, i / 14));
    cs.sort((a, b) => a - b);
    const cst = cs.filter((s, i) => !i || s - cs[i - 1] > 1e-4);
    const lean = S.boxy ? 0.11 : 0.2, rows = [0, 0.1, 0.5, 0.86, 1], ins = [0.93, 0.8, 0.5, 0.25, 0];
    const C = cst.map((s) => {
      const h = along(S.roof, s), t = top(s) - 0.004, x0 = side(s, top(s)) * 1.02, half = [];
      for (const v of rows) half.push([x0 - hw * lean * (h * v / peak) ** 1.15 - 0.004, t + h * v * 0.94]);
      const xe = half[half.length - 1][0];
      for (const k of ins) half.push([xe * k, t + h * (0.94 + 0.06 * (1 - k ** 4)) + 0.012 * (1 - k * k)]);
      return [...half.map(([x, y]) => [-x, y, zs(s)]), ...half.slice(0, -1).reverse().map(([x, y]) => [x, y, zs(s)])];
    });
    const CJ = C[0].length - 1, roof = kind === "police" ? WHITE : kind === "rogue" ? PIANO : PAINT;
    const bright = kind === "federal" || style === "wedge" || style === "coupe" ? PIANO : CHROME;
    sheet(B, C, (i, j) => {
      const s = (cst[i] + cst[i + 1]) / 2, k = Math.min(j, CJ - 1 - j);
      if (k === 0) return bright;                                                // the strip along the foot of the windows
      if (k < 3) return S.pillar.some((p) => Math.abs(s - p) < 0.0115) ? PIANO : (s < S.roof[1][0] + (S.boxy ? 0 : 0.02)) ? (kind === "police" ? WHITE : PAINT) : GLASS;
      if (k < 5) return roof;                                                    // the roof's rails, down the posts
      return s > S.panel[0] && s < S.panel[1] ? roof : GLASS;
    });
    // small things on the surface: pieces of a side, pieces of either end, just proud of it
    const on_side = (sd, s0, s1, ya, yb, m, out = 0.0015, n = 3) => {
      const Q = [];
      for (let i = 0; i <= n; i++) { const s = mix(s0, s1, i / n); Q.push([0, 0.5, 1].map((v) => { const y = mix(ya(s), yb(s), v), p = pt(s, sd * (side(s, y) + out), y); return p; })); }
      sheet(B, Q, m);
    };
    const on_end = (end, x0, x1, ya, yb, m, out = 0.003, n = 5) => {
      const Q = [], s = end > 0 ? 1 : 0;
      for (let i = 0; i <= n; i++) { const x = mix(x0, x1, i / n), v = i / n; Q.push([0, 0.5, 1].map((k) => { const y = mix(typeof ya === "function" ? ya(v) : ya, typeof yb === "function" ? yb(v) : yb, k); return pt(s, x * hw, y, end * out); })); }
      sheet(B, Q, m);
    };
    const tf = top(1), tr = top(0), nose = along(PLAN, 1) * 0.93, stern = along(PLAN, 0) * 0.93;
    // the front: lamps either side, a grille between, an intake and splitter below
    const ly = tf - (S.low ? 0.012 : 0.02), lh = S.low ? 0.022 : S.boxy ? 0.044 : 0.034;
    const gy = S.low ? 0.06 : y0 + 0.035;
    for (const sd of [-1, 1]) {
      on_end(1, sd * nose * 0.5, sd * nose * 0.99, () => ly - lh, (v) => ly + 0.002 - 0.006 * (1 - v), PIANO, 0.002);
      for (const k of fine ? [0.6, 0.76] : [0.68]) on_end(1, sd * nose * (k), sd * nose * (k + (fine ? 0.1 : 0.2)), ly - lh * 0.72, ly - lh * 0.2, HEAD, 0.005, 2);
      on_end(1, sd * nose * 0.51, sd * nose * 0.99, ly - lh - 0.001, ly - lh + 0.005, DAY, 0.005);
      on_side(sd, 0.935, 0.995, (s) => top(s) - lh - 0.028, (s) => top(s) - 0.026, PIANO, 0.0015);
      on_side(sd, 0.94, 0.955, (s) => top(s) - lh - 0.022, (s) => top(s) - 0.034, AMBER, 0.003, 1);
      if (fine) on_end(1, sd * nose * 0.62, sd * nose * 0.95, gy - 0.005, gy + 0.028, VOID, 0.002);
    }
    const g1 = ly - 0.004, g0 = S.boxy ? ly - 0.075 : S.low ? ly - 0.012 : ly - 0.048;
    if (!S.low) {
      on_end(1, -nose * 0.46, nose * 0.46, (v) => g0 + 0.012 * Math.abs(v * 2 - 1), g1, VOID, 0.002, 8);
      for (let i = 0; i <= (fine ? 4 : 1); i++) { const y = mix(g0 + 0.004, g1 - 0.004, i / (fine ? 4 : 1)); on_end(1, -nose * 0.44, nose * 0.44, y - 0.0016, y + 0.0016, i && i < 4 ? STEEL : bright, 0.004, 6); }
      box(B, 0, (g0 + g1) / 2, L / 2 + 0.003, 0.03, 0.016, 0.006, CHROME);
    }
    on_end(1, -nose * 0.55, nose * 0.55, gy - 0.006, gy + 0.032, VOID, 0.002, 6);
    on_end(1, -nose * 0.2, nose * 0.2, gy + 0.004, gy + 0.03, kind === "rogue" ? VOID : PLATE, 0.005, 1);
    // the back: lamps that wrap round the corners with a line of light in each, the boot lid, the plate
    const ry = tr - (S.boxy ? 0.06 : 0.022), rh = S.low ? 0.022 : S.boxy ? 0.085 : 0.045;
    for (const sd of [-1, 1]) {
      on_end(-1, sd * stern * 0.42, sd * stern * 0.995, (v) => ry - rh * (0.75 + 0.25 * v), ry + 0.004, REDGLASS, 0.002);
      on_end(-1, sd * stern * 0.46, sd * stern * 0.97, ry - rh * 0.34, ry - rh * 0.14, TAIL, 0.005);
      on_end(-1, sd * stern * 0.72, sd * stern * 0.96, ry - rh * 0.72, ry - rh * 0.52, TAIL, 0.005);
      on_side(sd, 0.003, 0.055, (s) => ry - rh + 0.004, (s) => ry + 0.004, REDGLASS, 0.0015);
      if (!S.low) {
        const ex = sd * hw * 0.55, ey = under(0) + 0.004, ez = -L / 2 + bow(0, ex, ey) - 0.008;
        rod(B, [ex, ey, ez + 0.07], [ex, ey, ez], 0.013, CHROME, 12); rod(B, [ex, ey, ez - 0.0004], [ex, ey, ez - 0.0008], 0.0105, VOID, 12, 0);
      }
    }
    if (kind !== "car" || style === "coupe") on_end(-1, -stern * 0.44, stern * 0.44, ry - rh * 0.3, ry - rh * 0.16, TAIL, 0.004, 6);
    const py = S.boxy ? ry - 0.1 : ry - rh - 0.028;
    on_end(-1, -stern * 0.27, stern * 0.27, py - 0.019, py + 0.019, VOID, 0.002, 2);
    on_end(-1, -stern * 0.23, stern * 0.23, py - 0.014, py + 0.014, PLATE, 0.004, 2);
    on_end(-1, -stern * 0.7, stern * 0.7, y0 + gap * 0.75, y0 + gap * 0.75 + 0.025, BLACK, 0.002, 4);
    if (fine) {
      on_end(-1, -stern * 0.9, stern * 0.9, py - 0.032, py - 0.029, VOID, 0.0015, 6);         // the boot lid's and bumper's lines
      for (const sd of [-1, 1]) {
        for (const s of S.seams) on_side(sd, s - 0.0016, s + 0.0016, () => y0 + 0.04, (q) => top(q) - 0.004, VOID, 0.0012, 1);
        on_side(sd, S.seams[0], S.seams[S.seams.length - 1], () => y0 + 0.036, () => y0 + 0.04, VOID, 0.0012, 8);
        for (const s of S.seams.slice(0, -1)) on_side(sd, s + 0.018, s + 0.062, (q) => top(q) - 0.05, (q) => top(q) - 0.041, kind === "car" ? CHROME : PAINT2, 0.006, 2);   // handles
        on_side(sd, S.axle[0] + 0.1, S.axle[1] - 0.1, () => y0 - 0.002, () => y0 + 0.012, kind === "rogue" ? PIANO : BLACK, 0.007, 6);   // the sill
        if (kind === "police") on_side(sd, doors[0] + 0.02, doors[1] - 0.02, (q) => top(q) - 0.075, (q) => top(q) - 0.068, coat([0.02, 0.06, 0.35], 0.2), 0.002, 6);
        // the mirrors, at the windscreen's foot
        const ms = c1 - 0.075, mx = side(ms, top(ms)) + 0.028, my = top(ms) + 0.026;
        rod(B, [sd * (mx - 0.05), my - 0.018, zs(ms)], [sd * (mx - 0.01), my - 0.006, zs(ms)], 0.006, BLACK, 6);
        hull(B, [{ z: zs(ms) - 0.016, y: my, h: 0.03, w: 0.046, n: 3 }, { z: zs(ms) + 0.004, y: my, h: 0.032, w: 0.048, n: 2.6 }, { z: zs(ms) + 0.024, y: my, h: 0.012, w: 0.024 }], PAINT, { N: 6, M: 12, x: sd * mx });
        box(B, sd * mx, my, zs(ms) - 0.017, 0.04, 0.024, 0.002, glass([0.1, 0.12, 0.15], 0.04));
      }
      const wz = zs(c1) - 0.012;                                                              // the wipers
      for (const x of [-0.12, 0.06]) rod(B, [x * W / 0.56, top(c1) + 0.016, wz], [(x + 0.1) * W / 0.56, top(c1) + 0.03, wz - 0.03], 0.0025, BLACK, 4);
      if (S.boxy) for (const sd of [-1, 1]) { const x = hw * 0.7, y = (s) => top(s) + along(S.roof, s) * 0.97 + 0.008; for (let i = 0; i < 4; i++) { const a = mix(0.12, 0.54, i / 4), b = mix(0.12, 0.54, (i + 1) / 4); rod(B, [sd * x, y(a), zs(a)], [sd * x, y(b), zs(b)], 0.006, kind === "federal" ? PIANO : ALU, 8); } }
    }
    if (style === "wedge") {                                                                  // the supercar: side intakes, a wing, a diffuser
      for (const sd of [-1, 1]) {
        on_side(sd, 0.315, 0.4, () => 0.1, () => 0.2, VOID, 0.003, 3);
        box(B, sd * hw * 0.6, 0.295, zs(0.05), 0.01, 0.07, 0.05, PIANO);
        for (let k = 1; k < 4; k++) box(B, sd * hw * 0.16 * k, 0.07, -L / 2 + 0.02, 0.006, 0.04, 0.07, BLACK);
      }
      hull(B, [{ z: zs(0.01), y: 0.338, h: 0.008, w: W * 0.9, n: 8 }, { z: zs(0.05), y: 0.334, h: 0.014, w: W * 0.92, n: 8 }, { z: zs(0.095), y: 0.326, h: 0.006, w: W * 0.9, n: 8 }], PIANO, { N: 8, M: 20 });
      for (let i = 0; i < 5; i++) box(B, 0, top(0.12) + 0.03 - i * 0.004, zs(0.2 - i * 0.022), W * 0.4, 0.004, 0.018, BLACK);     // louvres over the engine
      rod(B, [-0.03, 0.12, -L / 2 + 0.03], [-0.03, 0.12, -L / 2 - 0.012], 0.018, CHROME, 14); rod(B, [0.03, 0.12, -L / 2 + 0.03], [0.03, 0.12, -L / 2 - 0.012], 0.018, CHROME, 14);
    }
    if (kind === "police") {                                                                  // the light bar's bed and the push bar
      const y = top(0.42) + along(S.roof, 0.42) + 0.012;
      box(B, 0, y, zs(0.42), W * 0.6, 0.012, 0.07, BLACK);
      for (const sd of [-1, 1]) box(B, sd * hw * 0.3, 0.16, L / 2 + 0.014, 0.012, 0.13, 0.014, BLACK);
      for (const yy of [0.12, 0.2]) box(B, 0, yy, L / 2 + 0.014, W * 0.42, 0.012, 0.012, BLACK);
      rod(B, [hw * 0.3, top(0.1), zs(0.1)], [hw * 0.3, top(0.1) + 0.2, zs(0.06)], 0.002, BLACK, 4);
    }
    return { lamp: ly - lh / 2, tail: ry - rh / 2 };
  }

  // --- the bike: a red Italian sport bike, its rider in black and its passenger in gold ---------------
  const AX = { front: 0.365, rear: -0.355, rf: 0.163, rr: 0.168 };
  const LEATHER = plain([0.045, 0.045, 0.052], 0.36), ARMOUR = coat([0.05, 0.05, 0.058], 0.22), GOLDARM = coat([0.9, 0.5, 0.04], 0.2);
  // (the passenger's leathers: orange and yellow, black down the sides)
  const G_ORANGE = plain([0.88, 0.2, 0.015], 0.36), G_YELLOW = plain([0.95, 0.58, 0.05], 0.36), G_BLACK = plain([0.03, 0.03, 0.035], 0.36);
  const GOLDSUIT = (f, a) => { const side = Math.abs(Math.cos(a * Math.PI * 2)), w = f + 0.07 * Math.sin(a * Math.PI * 8); return side > 0.88 ? G_BLACK : w > 0.46 && w < 0.56 ? G_YELLOW : w > 0.56 && w < 0.6 ? G_BLACK : G_ORANGE; };
  const RED = coat([0.62, 0.012, 0.018], 0.08), CARBON = coat([0.02, 0.02, 0.024], 0.25);

  function helmet(B, x, y, z, r, shell, stripe) {
    // by angles: round it, and up it, with lines just where the visor and its seal begin and end
    const up = [-68, -52, -38, -27, -21, -17, -6, 6, 18, 28, 32, 42, 54, 66, 78, 90], N = 48, P = [];
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2 - Math.PI, front = Math.max(0, Math.cos(a));
      P.push(up.map((deg) => {
        const e = deg * Math.PI / 180, c = Math.cos(e), chin = front * front * ease(-5, -35, deg) * 0.3, visor = Math.abs(a) < 1.31 && deg > -19 && deg < 30 ? 1.02 : 1;
        return [x + Math.sin(a) * c * r * 0.9 * visor * (1 - chin * 0.4), y + Math.sin(e) * r * (deg < 0 ? 1.05 : 1.0), z + Math.cos(a) * c * r * (Math.cos(a) > 0 ? 1.12 : 1.16) * visor + chin * r];
      }));
    }
    sheet(B, P, (i, j) => {
      const a = Math.abs((i + 0.5) / N * Math.PI * 2 - Math.PI), lo = up[j], hi = up[j + 1];
      if (a < 1.31 && lo >= -17 && hi <= 28) return glass([0.008, 0.012, 0.02], 0.04);                                  // the visor,
      if (a < 1.44 && lo >= -21 && hi <= 32) return BLACK;                                                                 // its seal,
      if (hi <= -52) return BLACK;                                                                                         // the neck roll
      return (a < 0.2 || a > Math.PI - 0.2) && lo >= 32 ? stripe : shell;
    });
    limb(B, [[x, y - r * 0.75, z - r * 0.15, r * 0.55], [x, y - r * 1.5, z - r * 0.55, r * 0.6]], BLACK, { N: 2 });
  }

  const YELLOW = coat([0.95, 0.55, 0.03], 0.1);
  function bike_body(B, alone = false) {
    // the fairing: nose, flanks and belly in one, its belly black
    hull(B, [{ z: -0.13, y: 0.27, h: 0.1, w: 0.12, n: 3 }, { z: -0.05, y: 0.275, h: 0.2, w: 0.185, n: 3 }, { z: 0.05, y: 0.315, h: 0.31, w: 0.21, n: 3 }, { z: 0.14, y: 0.36, h: 0.34, w: 0.215, n: 2.8 },
             { z: 0.195, y: 0.425, h: 0.27, w: 0.212, n: 2.6 }, { z: 0.25, y: 0.475, h: 0.2, w: 0.21, n: 2.5 }, { z: 0.36, y: 0.498, h: 0.165, w: 0.19, n: 2.4 }, { z: 0.45, y: 0.492, h: 0.12, w: 0.14, n: 2.3 }, { z: 0.51, y: 0.476, h: 0.06, w: 0.075, n: 2.2 }, { z: 0.525, y: 0.47, h: 0.02, w: 0.03 }],
      ([x, y, z]) => {
        if (y < 0.2 + Math.max(0, z) * 0.15) return CARBON;
        const slash = z * 0.8 + y - 0.5;                       // (stripes swept back along its flanks)
        return slash > 0.0 && slash < 0.032 ? WHITE : slash > 0.044 && slash < 0.058 ? YELLOW : slash < -0.12 && slash > -0.14 ? WHITE : RED;
      }, { N: 72, M: 60 });
    // the tank, the seat, the upswept tail
    hull(B, [{ z: -0.11, y: 0.515, h: 0.05, w: 0.1, n: 2.5 }, { z: -0.05, y: 0.545, h: 0.11, w: 0.165, n: 2.5 }, { z: 0.04, y: 0.563, h: 0.145, w: 0.2, n: 2.5 }, { z: 0.12, y: 0.565, h: 0.135, w: 0.195, n: 2.5 }, { z: 0.18, y: 0.555, h: 0.09, w: 0.15, n: 2.5 }, { z: 0.21, y: 0.55, h: 0.03, w: 0.07 }],
      ([x, y, z]) => (Math.abs(x) < 0.018 && y > 0.58 ? WHITE : RED), { N: 22, M: 28 });
    egg(B, 0, 0.635, 0.085, 0.02, ALU, 0.35);
    hull(B, [{ z: -0.2, y: 0.505, h: 0.04, w: 0.12 }, { z: -0.14, y: 0.507, h: 0.045, w: 0.15, n: 3 }, { z: -0.06, y: 0.512, h: 0.04, w: 0.11, n: 3 }], plain([0.02, 0.02, 0.022], 0.6), { N: 8, M: 16 });
    hull(B, [{ z: -0.5, y: 0.6, h: 0.012, w: 0.035, n: 2.6 }, { z: -0.46, y: 0.592, h: 0.034, w: 0.08, n: 2.8 }, { z: -0.36, y: 0.565, h: 0.065, w: 0.125, n: 3 }, { z: -0.25, y: 0.532, h: 0.075, w: 0.145, n: 3 }, { z: -0.14, y: 0.5, h: 0.06, w: 0.12, n: 3 }],
      ([x, y, z]) => (Math.abs(x) < 0.05 && y > 0.55 + (-0.25 - z) * 0.27 && z > -0.42 && z < -0.22 ? BLACK : y < 0.5 + (-0.2 - z) * 0.3 ? CARBON : RED), { N: 22, M: 24 });
    // the screen
    hull(B, [{ z: 0.2, y: 0.6, h: 0.03, w: 0.13 }, { z: 0.27, y: 0.607, h: 0.1, w: 0.15 }, { z: 0.34, y: 0.588, h: 0.085, w: 0.135 }, { z: 0.415, y: 0.56, h: 0.02, w: 0.07 }], glass([0.015, 0.022, 0.03], 0.04), { N: 14, M: 20 });
    // twin lamps under smoked glass, an air intake each side
    for (const sd of [-1, 1]) {
      hull(B, [{ z: 0.41, y: 0.508, h: 0.05, w: 0.055, n: 2.6 }, { z: 0.47, y: 0.498, h: 0.048, w: 0.056, n: 2.6 }, { z: 0.508, y: 0.488, h: 0.036, w: 0.044, n: 2.6 }, { z: 0.514, y: 0.487, h: 0.026, w: 0.034, n: 2.6 }], PIANO, { N: 10, M: 18, x: sd * 0.034 });
      egg(B, sd * 0.034, 0.489, 0.507, 0.0135, HEAD, 0.75, 12);
      rod(B, [sd * 0.012, 0.47, 0.513], [sd * 0.054, 0.478, 0.496], 0.003, DAY, 6);
      // mirrors, with the indicators in them
      rod(B, [sd * 0.075, 0.555, 0.33], [sd * 0.165, 0.61, 0.315], 0.006, CARBON, 8);
      hull(B, [{ z: 0.288, y: 0.618, h: 0.038, w: 0.074, n: 3 }, { z: 0.31, y: 0.618, h: 0.036, w: 0.07, n: 2.6 }, { z: 0.345, y: 0.612, h: 0.01, w: 0.02 }], RED, { N: 8, M: 14, x: sd * 0.19 });
      box(B, sd * 0.19, 0.618, 0.2865, 0.062, 0.028, 0.002, glass([0.1, 0.12, 0.16], 0.04));
      // clip-on bars, grips, levers
      rod(B, [sd * 0.06, 0.575, 0.215], [sd * 0.185, 0.555, 0.185], 0.009, BLACK, 8);
      rod(B, [sd * 0.115, 0.566, 0.2], [sd * 0.18, 0.556, 0.186], 0.0135, RUBBER, 10);
      rod(B, [sd * 0.185, 0.555, 0.185], [sd * 0.197, 0.553, 0.182], 0.013, ALU, 10);
      rod(B, [sd * 0.095, 0.572, 0.225], [sd * 0.175, 0.56, 0.228], 0.0035, ALU, 5);
      // upside-down forks: gold tubes, bright stanchions, the axle's foot, the caliper
      const fx = sd * 0.058;
      rod(B, [fx, 0.585, 0.205], [fx, 0.34, 0.297], 0.0175, GOLD, 14);
      rod(B, [fx, 0.345, 0.295], [fx, 0.2, 0.35], 0.0125, CHROME, 12);
      rod(B, [fx, 0.215, 0.344], [fx, 0.15, 0.369], 0.016, ALU, 10);
      box(B, sd * 0.05, 0.205, 0.302, 0.022, 0.055, 0.03, GOLD);
      // the frame: an aluminium spar from the steering head to the swingarm, then the swingarm
      rod(B, [sd * 0.06, 0.5, 0.19], [sd * 0.092, 0.4, -0.03], 0.021, ALU, 8, 0.024);
      rod(B, [sd * 0.092, 0.4, -0.03], [sd * 0.08, 0.27, -0.105], 0.024, ALU, 8, 0.02);
      rod(B, [sd * 0.072, 0.275, -0.1], [sd * 0.062, AX.rr, AX.rear], 0.024, ALU, 8, 0.014);
      egg(B, sd * 0.066, AX.rr, AX.rear, 0.021, STEEL, 1, 10);
      rod(B, [sd * 0.055, 0.49, -0.12], [sd * 0.04, 0.55, -0.38], 0.009, STEEL, 6);
      // engine covers, footpegs and heel plates
      lathe(B, [sd * 0.085, 0.27, 0.0], [[0, 0.06], [sd * 0.014, 0.057], [sd * 0.02, 0.045], [sd * 0.02, 0]], sd > 0 ? STEEL : ALU, { N: 22 });
      lathe(B, [sd * 0.08, 0.255, 0.085], [[0, 0.042], [sd * 0.012, 0.038], [sd * 0.016, 0]], STEEL, { N: 18 });
      rod(B, [sd * 0.08, 0.3, -0.14], [sd * 0.135, 0.3, -0.14], 0.008, ALU, 8);
      rod(B, [sd * 0.07, 0.4, -0.27], [sd * 0.13, 0.385, -0.275], 0.007, ALU, 8);
      rod(B, [sd * 0.06, 0.47, -0.2], [sd * 0.085, 0.385, -0.27], 0.007, ALU, 6);
      // the twin silencers, up under the tail
      rod(B, [sd * 0.045, 0.44, -0.2], [sd * 0.045, 0.522, -0.34], 0.018, STEEL, 12, 0.028);
      rod(B, [sd * 0.045, 0.522, -0.34], [sd * 0.045, 0.555, -0.5], 0.029, ALU, 18, 0.03);
      rod(B, [sd * 0.045, 0.555, -0.5], [sd * 0.045, 0.558, -0.512], 0.03, CHROME, 18, 0.026);
      rod(B, [sd * 0.045, 0.5583, -0.5125], [sd * 0.045, 0.5584, -0.513], 0.025, VOID, 18, 0);
      rod(B, [sd * 0.06, 0.585, -0.455], [sd * 0.1, 0.582, -0.465], 0.005, BLACK, 6);
      egg(B, sd * 0.105, 0.582, -0.466, 0.011, AMBER, 0.7, 8);
    }
    // the engine between, its fins and headers; the spring; the chain's run; mudguards
    hull(B, [{ z: -0.12, y: 0.29, h: 0.14, w: 0.13, n: 5 }, { z: 0.0, y: 0.3, h: 0.22, w: 0.16, n: 5 }, { z: 0.1, y: 0.3, h: 0.2, w: 0.15, n: 5 }], STEEL, { N: 6, M: 20 });
    for (let i = 0; i < 5; i++) box(B, 0, 0.335 + i * 0.016, -0.035, 0.172, 0.005, 0.1, ALU);
    limb(B, [[0.04, 0.2, 0.1, 0.016], [0.05, 0.175, 0.0, 0.017], [0.05, 0.2, -0.12, 0.017], [0.045, 0.44, -0.2, 0.018]], metal([0.6, 0.45, 0.36], 0.25), { N: 8 });
    rod(B, [0, 0.26, -0.14], [0, 0.46, -0.13], 0.016, STEEL, 8);
    for (let i = 0; i < 7; i++) rod(B, [-0.026, 0.29 + i * 0.022, -0.138], [0.026, 0.298 + i * 0.022, -0.112], 0.006, coat([0.7, 0.6, 0.05], 0.2), 5);
    for (const y of [0.315, 0.26]) rod(B, [-0.078, y - (y > 0.3 ? 0.02 : 0), -0.11], [-0.078, AX.rr + (y > 0.3 ? 0.045 : -0.035), AX.rear], 0.006, GOLD, 5);
    lathe(B, [-0.078, AX.rr, AX.rear], [[-0.004, 0.03], [-0.004, 0.052], [0.004, 0.052], [0.004, 0.03]], GOLD, { N: 24 });
    const guard = (z, r, w, a0, a1, m) => lathe(B, [0, r, z], [[-w, r * 1.02], [-w * 0.8, r * 1.1], [0, r * 1.14], [w * 0.8, r * 1.1], [w, r * 1.02]], m, { N: 16, a0, a1 });
    guard(AX.front, AX.rf, 0.044, -1.25, 0.55, RED);
    guard(AX.rear, AX.rr, 0.05, -0.35, 1.0, CARBON);
    // the dash, the tail light, the plate
    box(B, 0, 0.6, 0.225, 0.07, 0.035, 0.008, { ...PIANO, e: [0.02, 0.12, 0.12] });
    rod(B, [-0.034, 0.6, -0.492], [0.034, 0.6, -0.492], 0.0085, TAIL, 8);
    rod(B, [0, 0.555, -0.43], [0, 0.45, -0.5], 0.006, BLACK, 6);
    box(B, 0, 0.452, -0.502, 0.085, 0.056, 0.003, PLATE);

    if (alone) return;
    // the rider, tucked in behind the screen
    const suit = (a, b) => (t) => (t < 0.2 || t > 0.9 ? b : a);
    limb(B, [[0, 0.535, -0.135, 0.085, 0.075], [0, 0.6, -0.095, 0.082, 0.07], [0, 0.69, -0.01, 0.1, 0.073], [0, 0.755, 0.075, 0.112, 0.07], [0, 0.79, 0.125, 0.06, 0.045]], LEATHER, { N: 7, M: 24 });
    hull(B, [{ z: -0.06, y: 0.735, h: 0.02, w: 0.05 }, { z: 0.0, y: 0.782, h: 0.05, w: 0.085 }, { z: 0.075, y: 0.822, h: 0.05, w: 0.09 }, { z: 0.115, y: 0.83, h: 0.02, w: 0.05 }], ARMOUR, { N: 10, M: 16 });   // the hump
    for (const sd of [-1, 1]) {
      egg(B, sd * 0.107, 0.768, 0.08, 0.042, ARMOUR, 0.9);                                                           // shoulder, arm, glove
      limb(B, [[sd * 0.105, 0.765, 0.08, 0.04], [sd * 0.148, 0.695, 0.1, 0.034], [sd * 0.172, 0.635, 0.112, 0.031], [sd * 0.165, 0.595, 0.15, 0.027], [sd * 0.155, 0.572, 0.182, 0.021]], LEATHER, { N: 5 });
      egg(B, sd * 0.174, 0.634, 0.1, 0.031, ARMOUR, 1);
      egg(B, sd * 0.15, 0.567, 0.194, 0.0265, BLACK, 0.85); rod(B, [sd * 0.125, 0.562, 0.206], [sd * 0.172, 0.556, 0.2], 0.011, BLACK, 8);
      limb(B, [[sd * 0.055, 0.53, -0.13, 0.062, 0.06], [sd * 0.1, 0.52, -0.02, 0.054], [sd * 0.128, 0.5, 0.075, 0.042], [sd * 0.122, 0.44, 0.055, 0.041], [sd * 0.112, 0.365, -0.04, 0.04], [sd * 0.108, 0.315, -0.11, 0.027]], suit(LEATHER, LEATHER), { N: 5 });
      egg(B, sd * 0.133, 0.493, 0.086, 0.036, ARMOUR, 1.05);                                                         // knee, boot
      limb(B, [[sd * 0.108, 0.35, -0.075, 0.037], [sd * 0.108, 0.305, -0.125, 0.03], [sd * 0.112, 0.295, -0.09, 0.025, 0.022], [sd * 0.114, 0.29, -0.035, 0.022, 0.016]], BLACK, { N: 4 });
    }
    helmet(B, 0, 0.872, 0.172, 0.068, WHITE, coat([0.02, 0.02, 0.025], 0.1));

    passenger(B);
  }
  function passenger(B) {
    // the passenger, holding on, the case on its back
    limb(B, [[0, 0.595, -0.3, 0.082, 0.072], [0, 0.66, -0.285, 0.075, 0.062], [0, 0.745, -0.225, 0.09, 0.066], [0, 0.815, -0.16, 0.1, 0.06], [0, 0.85, -0.13, 0.055, 0.042]], GOLDSUIT, { N: 12, M: 40 });
    rod(B, [-0.078, 0.655, -0.287], [0.078, 0.655, -0.287], 0.012, BLACK, 6);
    for (const sd of [-1, 1]) {
      egg(B, sd * 0.097, 0.822, -0.155, 0.038, GOLDARM, 0.9);
      limb(B, [[sd * 0.095, 0.82, -0.155, 0.036], [sd * 0.14, 0.75, -0.12, 0.031], [sd * 0.145, 0.69, -0.07, 0.028], [sd * 0.105, 0.655, -0.01, 0.025], [sd * 0.05, 0.64, 0.045, 0.02]], GOLDSUIT, { N: 5 });
      egg(B, sd * 0.045, 0.638, 0.05, 0.024, BLACK, 0.85);
      rod(B, [sd * 0.055, 0.862, -0.2], [sd * 0.06, 0.7, -0.325], 0.008, BLACK, 6);
    }
    helmet(B, 0, 0.935, -0.095, 0.066, coat([0.8, 0.52, 0.08], 0.1), coat([0.04, 0.03, 0.02], 0.1));
    hull(B, [{ z: -0.4, y: 0.735, h: 0.14, w: 0.125, n: 5 }, { z: -0.385, y: 0.738, h: 0.165, w: 0.145, n: 5 }, { z: -0.315, y: 0.748, h: 0.165, w: 0.145, n: 5 }, { z: -0.3, y: 0.75, h: 0.14, w: 0.125, n: 5 }], plain([0.03, 0.028, 0.026], 0.4), { N: 8, M: 28 });
    for (const y of [0.695, 0.778]) box(B, 0, y, -0.4, 0.118, 0.005, 0.005, lamp([1.3, 0.9, 0.16]));
    box(B, 0, 0.737, -0.402, 0.03, 0.02, 0.006, GOLD);
  }
  // The passenger's legs, each by itself: one may be kicking.
  function leg(B, sd, kick) {
    if (kick) limb(B, [[sd * 0.055, 0.59, -0.29, 0.056], [sd * 0.26, 0.6, -0.24, 0.048], [sd * 0.42, 0.53, -0.21, 0.036], [sd * 0.58, 0.47, -0.19, 0.03]], GOLDSUIT, { N: 5 });
    else limb(B, [[sd * 0.055, 0.59, -0.29, 0.058], [sd * 0.105, 0.595, -0.19, 0.05], [sd * 0.135, 0.575, -0.11, 0.038], [sd * 0.13, 0.515, -0.14, 0.037], [sd * 0.118, 0.44, -0.225, 0.033], [sd * 0.112, 0.405, -0.265, 0.024]], GOLDSUIT, { N: 5 });
    if (kick) limb(B, [[sd * 0.56, 0.475, -0.19, 0.034], [sd * 0.63, 0.46, -0.185, 0.034], [sd * 0.65, 0.5, -0.16, 0.026], [sd * 0.655, 0.53, -0.14, 0.018]], BLACK, { N: 4 });
    else {
      egg(B, sd * 0.14, 0.575, -0.1, 0.033, GOLDARM, 1.05);
      limb(B, [[sd * 0.114, 0.435, -0.235, 0.033], [sd * 0.112, 0.392, -0.285, 0.027], [sd * 0.115, 0.385, -0.24, 0.023, 0.02], [sd * 0.117, 0.385, -0.185, 0.019, 0.014]], BLACK, { N: 4 });
    }
  }

  X.kit = { coat, metal, glass, plain, lamp, sheet, hull, limb, box, rod, egg, car_wheel, bike_body, bike_wheel, helmet, passenger, passenger_leg: leg, AX };

  // --- keeping and drawing them ------------------------------------------------------------------------
  // The model of that name, made the first time it is asked for.
  R.model = function (name, make) {
    this.kept = this.kept || new Map();
    let m = this.kept.get(name);
    if (!m) {
      const heap = new MR.gl.Batch(this.gl, this.lit, this.solid.layout);
      const info = make(new Builder(heap));
      heap.upload();
      this.kept.set(name, m = { heap, info });
    }
    return m;
  };
  // Stand it somewhere this frame: F its frame, k its size, side -1 to mirror it, turn its roll about its axle.
  R.stand = function (m, F, { k = 1, side = 1, turn = 0, paint = ZERO, on = 1, floor = null } = {}) {
    let { r, u, f } = F;
    if (turn) { const c = Math.cos(turn), s = Math.sin(turn); [u, f] = [add(scale(u, c), scale(f, s)), add(scale(f, c), scale(u, -s))]; }
    r = scale(r, k * side); u = scale(u, k); f = scale(f, k);
    this.standing.push({ m, paint, on, floor: floor ?? F.o[1], at: new Float32Array([...r, 0, ...u, 0, ...f, 0, ...F.o, 1]) });
  };
  R.draw_models = function () {
    const gl = this.gl, u = this.lit.u;
    for (const s of this.standing) {
      gl.uniformMatrix4fv(u.u_m, false, s.at);
      gl.uniform3fv(u.u_paint, s.paint); gl.uniform1f(u.u_on, s.on); gl.uniform1f(u.u_floor, s.floor);
      s.m.heap.redraw();
    }
  };

  const COLOURS = [[0.5, 0.52, 0.55], [0.75, 0.75, 0.74], [0.11, 0.12, 0.14], [0.5, 0.014, 0.02], [0.02, 0.085, 0.34], [0.02, 0.17, 0.11], [0.5, 0.25, 0.04], [0.24, 0.25, 0.28], [0.2, 0.03, 0.25]];
  const RINGS = { police: null, federal: [0.7, 0.12, 1.6], rogue: [1.5, 1.6, 1.9] };
  // What a car is like, for as long as it is there (not by where it is: it would change as it moves).
  R.look_of = function (v) {
    this.looks = this.looks || new WeakMap();
    let l = this.looks.get(v);
    if (!l) {
      const n = Math.trunc(Math.abs(v.x * 137 + v.speed * 71 + v.y * 3));
      this.looks.set(v, l = { style: ["sedan", "hatch", "coupe", "sedan", "suv"][n % 5], paint: COLOURS[Math.trunc(n / 5) % COLOURS.length] });
    }
    return l;
  };
  R.car_parts = function (v, W, L, kind, fine) {
    const style = kind === "car" ? this.look_of(v).style : { police: "sedan", federal: "suv", rogue: "wedge" }[kind] || "sedan";
    const q = fine ? "fine" : "far", key = `${kind} ${style} ${q} ${W.toFixed(3)} ${L.toFixed(3)}`;
    const dark = kind === "federal" || kind === "rogue" || style === "coupe";
    const wheel = this.model(`wheel ${dark} ${RINGS[kind] ? kind : ""} ${q}`, (B) => car_wheel(B, fine, { rim: dark ? metal([0.12, 0.12, 0.14], 0.25) : ALU, dark: dark ? BLACK : STEEL, spokes: style === "suv" ? 6 : 5, glow: RINGS[kind] }));
    return { S: CARS[style], body: this.model(key, (B) => car_body(B, style, kind, W, L, fine)), wheel };
  };

  R.car_model = function (g, v, F, W, L, _, kind, flash, burnt = false) {
    const near = add(F.o, scale(this.eye, -1)), far2 = near[0] ** 2 + near[1] ** 2 + near[2] ** 2;
    const { S, body, wheel } = this.car_parts(v, W, L, kind, far2 < 11 * 11);
    const paint = burnt ? [0.02, 0.017, 0.015] : kind === "car" ? this.look_of(v).paint : { police: [0.015, 0.045, 0.22], federal: [0.012, 0.012, 0.016], rogue: [0.8, 0.81, 0.83] }[kind] || COLOURS[0];
    const on = burnt ? 0 : 1, floor = F.o[1];
    this.stand(body, F, { paint, on });
    if (far2 < 90 * 90) for (const a of S.axle) for (const sd of [-1, 1])
      this.stand(wheel, { ...F, o: at(F, sd * (W / 2 - S.r * 0.3), S.r, (a - 0.5) * L) }, { k: S.r, side: sd, turn: -(v.y * UNIT) / S.r * 0.3, on, floor });
    if (burnt) return;
    // what shines: its lamps' glow, the light they throw on the road, the indicators
    const { lamp: ly, tail: ry } = body.info, B = this.B;
    for (const s of [-1, 1]) {
      this.dot(at(F, s * W * 0.31, ly, L / 2 + 0.03), [1.5, 1.45, 1.3], 0.22, 0.45);
      this.dot(at(F, s * W * 0.31, ry, -L / 2 - 0.04), [2, 0.1, 0.05], 0.24, 0.5);
      this.glow_quad(at(F, s * W * 0.33, 0.012, -L / 2 - 0.5), F, 0.16, 1.0, [1, 0.05, 0.03], 0.3);
    }
    this.glow_quad(at(F, 0, 0.01, L / 2 + 1.7), F, W * 1.1, 3.0, [0.9, 0.9, 0.7], 0.1);
    if (v.blink > 0 && Math.floor(v.blink * 4) % 2) {
      const s = (v.next_lane + 0.5 > v.x ? 1 : -1) * (v.oncoming ? -1 : 1);
      for (const [y, z] of [[ry, -L / 2 + 0.02], [ly, L / 2 - 0.05]]) B.box(F, s * W * 0.44, y, z, 0.05, 0.02, 0.05, ZERO, [3.2, 1.6, 0.1]);
      this.dot(at(F, s * W * 0.48, ry, -L / 2), [2.5, 1.2, 0.1], 0.35, 0.7);
    }
    if (kind === "police") {                                        // the light bar, turning red and blue
      const [a, b] = flash ? [[4, 0.2, 0.15], [0.2, 0.4, 4]] : [[0.2, 0.4, 4], [4, 0.2, 0.15]], z = (0.42 - 0.5) * L, y = 0.515;
      for (const [s, c] of [[-1, a], [1, b]]) { B.box(F, s * W * 0.16, y, z, W * 0.26, 0.03, 0.06, ZERO, c); this.dot(at(F, s * W * 0.16, y + 0.02, z), c, 0.7, 0.45); }
    }
    const under = { federal: [0.5, 0.1, 0.9], rogue: [0.8, 0.9, 1.2], police: [0.1, 0.3, 1.0] }[kind];
    if (under) this.glow_quad(at(F, 0, 0.02, 0), F, W * 1.5, L * 1.2, under, 0.22);
    if (kind === "rogue") for (let k = 1; k < 10; k++) for (const sd of [-1, 1])
      this.dot(at(F, sd * W * 0.36, 0.18, -L / 2 - k * 0.22), [1.4, 1.5, 1.8], 0.14, 0.4 * (1 - k / 10));
  };

  R.lorry_wheel = function (F, x, y, z, r, turn) {
    const m = this.model("lorry wheel", (B) => car_wheel(B, true, { rim: CHROME, dark: STEEL, spokes: 8, wide: 0.36 }));
    this.stand(m, { ...F, o: at(F, x, y, z) }, { k: r, side: Math.sign(x) || 1, turn: -turn * 0.3, floor: F.o[1] });
  };

  R.bike_model = function (g, F, L, h) {
    const floor = F.o[1], turn = -(g.y * UNIT) / AX.rf * 0.3;
    this.stand(this.model("bike", bike_body), F, { floor });
    this.stand(this.model("bike front", (B) => bike_wheel(B, 0.2)), { ...F, o: at(F, 0, AX.rf, AX.front) }, { k: AX.rf, turn, floor });
    this.stand(this.model("bike rear", (B) => bike_wheel(B, 0.3)), { ...F, o: at(F, 0, AX.rr, AX.rear) }, { k: AX.rr, turn, floor });
    const kick = g.kick ? (g.kick[0] === "left" ? -1 : 1) : 0;
    for (const sd of [-1, 1]) this.stand(this.model(`leg ${sd} ${kick === sd}`, (B) => leg(B, sd, kick === sd)), F, { floor });
    if (kick) this.dot(at(F, kick * 0.64, 0.48, -0.18), [1.5, 1.2, 0.3], 0.5, 0.5);
    for (const sd of [-1, 1]) this.dot(at(F, sd * 0.045, 0.56, -0.53), [0.4, 0.8, 2.4], 0.08, 0.35 + 0.25 * Math.sin(g.t * 30 + sd));
    for (const sd of [-1, 1]) this.dot(at(F, sd * 0.034, 0.489, 0.53), [1.6, 1.6, 1.4], 0.2, 0.5);
    this.dot(at(F, 0, 0.6, -0.52), [2.2, 0.1, 0.05], 0.2, 0.55);
    this.glow_quad(at(F, 0, 0.01 - h, L / 2 + 2.8), F, 1.2, 5.0, [0.8, 0.85, 0.7], 0.09);   // the lamp's beam
  };

  // Everything likely to be met, made while the page loads and not in the middle of the ride.
  R.make_models = function () {
    const C = MR.chase, size = (k) => { const v = new C.Vehicle(k, 1.5, 0, 9); return [v.w * X.LANE_W, v.h * UNIT]; };
    for (const fine of [true, false]) for (const kind of ["car", "police", "federal", "rogue"]) {
      const [W, L] = size(kind);
      if (kind !== "car") this.car_parts({}, W, L, kind, fine);
      else for (const style of ["sedan", "hatch", "coupe", "suv"]) { const v = {}; (this.looks = this.looks || new WeakMap()).set(v, { style, paint: ZERO }); this.car_parts(v, W, L, kind, fine); }
    }
    this.standing = [];
    const F = { ...HERE };
    this.lorry_wheel(F, 1, 0, 0, 1, 0);
    this.stand(this.model("bike", bike_body), F); this.model("bike front", (B) => bike_wheel(B, 0.2)); this.model("bike rear", (B) => bike_wheel(B, 0.3));
    for (const sd of [-1, 1]) for (const k of [true, false]) this.model(`leg ${sd} ${k}`, (B) => leg(B, sd, k));
    this.standing = [];
  };
})();

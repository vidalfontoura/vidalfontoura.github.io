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
  const PLAIN = 0, CLOTH = 1, PIPED = 2, MUSCLE = 3;         // (piped: cloth with a line of light down its sides)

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
        for (let k = 0; k < M; k++) { this.put(tip, nn, R.c, R.e || ZERO, R.g || 0); at(i, k); at(i, k + 1); }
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
    egg(c, [x, y, z], [rx, ry, rz], col, { e = ZERO, g = 0, N = 12, V = 8, shape = null } = {}) {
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
      const put = (j, i) => this.copy((j * N + (i === N ? 0 : i)) * 6, col, e, g, 0, 0, PLAIN);
      for (let j = 0; j < V; j++) for (let i = 0; i < N; i++) {
        put(j, i); put(j, i + 1); put(j + 1, i + 1); put(j, i); put(j + 1, i + 1); put(j + 1, i);
      }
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
    strand(points, side, r0, r1, c, { e = ZERO, flat = 1, M = 6, g = 0 } = {}) {
      const rings = [], n = points.length - 1;
      for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
        const t = k / 3, p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(n, i + 2)];
        const p = [0, 1, 2].map((j) => 0.5 * (2 * p1[j] + (p2[j] - p0[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t * t + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t * t * t));
        const r = mix(r0, r1, (i + t) / n);
        rings.push({ p, a: r * flat, b: r, c, e, g });
      }
      rings.push({ p: points[n], a: r1 * flat, b: r1, c, e, g });
      this.loft(rings, side, { M });
    }
  }

  const ARM = [[0, 0.06], [0.16, 0.069], [0.45, 0.055], [0.62, 0.055], [0.92, 0.04], [1.05, 0.041], [1.3, 0.047], [1.65, 0.036], [2, 0.028]];
  const LEG = [[0, 0.1], [0.25, 0.104], [0.6, 0.084], [0.92, 0.06], [1.05, 0.058], [1.35, 0.068], [1.7, 0.044], [2, 0.034]];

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
        J[arm + "0"] = add(chest, scale(this.across, sg * 0.175 * wide * k));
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

    // Write the body into mesh. gone: 0 .. 1 faded away; heat: how much it glows (power, a combo).
    build(mesh, gone, heat) {
      const { f, J, F, L, k, side, up, front, across, P } = this;
      const pts = f.now()[0];
      const look = f.look, wear = look.wear || [], cs = look.colours || {}, r = (look.build || 1) * k;
      const has = (w) => wear.includes(w);
      const tc = TEAM[this.team], glow = scale(tc, 1.0 + heat), team = scale(tc, 0.55), faint = scale(tc, 0.35 + 0.5 * heat);
      mesh.rim = scale(tc, 0.9 + 1.6 * heat); mesh.fade = gone;
      const skin = colour(cs.skin || "skin_tan"), hairc = colour(cs.hair || "hair_black");
      const topc = cs.top ? colour(cs.top) : null, bottom = cs.bottom ? colour(cs.bottom) : null;
      const extra = colour(cs.extra || "white"), hatc = colour(cs.hat || cs.hair || "black");
      const SK = { c: skin, g: 0.12 }, BARE = { ...SK, k: MUSCLE };
      const sr = (profile, more = 0) => profile.map(([s, v]) => [s, (v + more) * r]);

      // --- legs and feet
      for (const leg of ["fl", "bl"]) {
        const a = J[leg + "0"], kn = J[leg + "1"], sole = J[leg + "2"];
        const shin = norm(sub(sole, kn)), ank = add(sole, scale(shin, -0.075 * k));
        mesh.limb(a, kn, ank, L, bottom ? 1.2 : 0, 2, sr(LEG), () => BARE, { n: bottom ? 5 : 12 });
        if (bottom) {
          const loose = has("hakama") ? [[0, 0.118], [0.5, 0.13], [1, 0.13], [1.6, 0.16], [1.9, 0.175]]
            : has("flare") ? [[0, 0.112], [0.4, 0.112], [1, 0.084], [1.5, 0.105], [1.9, 0.14]]
            : [[0, 0.112], [0.3, 0.114], [0.7, 0.097], [1, 0.084], [1.35, 0.09], [1.7, 0.085], [1.86, 0.074]];
          const end = loose[loose.length - 1][0];
          mesh.limb(a, kn, ank, L, 0, end, sr(loose), (s) => ({ c: bottom, g: 0.02, k: has("hakama") ? CLOTH : PIPED, e: s > end - 0.06 ? faint : ZERO }), { n: 14 });
        }
        if (has("trunks")) mesh.limb(a, kn, ank, L, 0, 0.62, sr([[0, 0.125], [0.62, 0.142]]), (s) => ({ c: s > 0.52 ? extra : team, e: s > 0.52 ? faint : scale(tc, 0.06), g: 0.25, k: CLOTH }), { n: 5 });
        if (has("shin")) mesh.limb(a, kn, ank, L, 1.12, 1.88, sr(LEG, 0.014), () => ({ c: extra, g: 0.2, e: scale(tc, 0.06) }), { n: 5 });
        if (has("wraps") && !bottom) mesh.limb(a, kn, ank, L, 1.72, 2, sr(LEG, 0.006), () => ({ c: colour("white"), g: 0 }), { n: 3 });
        // the foot: flat on the floor, or square to the shin in the air
        const sf = shin[0] * F[0] + shin[2] * F[2], su = shin[1];
        let toe = norm(add(scale(F, -su), [0, sf, 0]));
        if (su < 0) toe = norm(mix3(toe, F, clamp01(1 - (sole[1] - 0.04) / 0.14)));
        const top = norm(sub(scale(shin, -1), scale(toe, -(shin[0] * toe[0] + shin[1] * toe[1] + shin[2] * toe[2]))));
        const o = add(sole, scale(top, 0.036 * k)), fr = (z, a1, b1) => ({ p: add(o, scale(toe, z * k)), a: a1 * r, b: b1 * r, ...SK });
        mesh.loft([fr(-0.055, 0.026, 0.026), fr(-0.02, 0.037, 0.036), fr(0.05, 0.042, 0.034), fr(0.12, 0.047, 0.025), fr(0.17, 0.036, 0.016)], L, { M: 8 });
      }

      // --- the body, from the hips to the neck
      const spine = sub(J.neck, J.hip), off = topc ? 0.012 : 0;
      const trunk = (t, a, d, push = 0) => ({ p: add(add(J.hip, scale(spine, t)), scale(front, push * k)), a: a * r, b: d * r, side: norm(mix3(scale(L, side), across, clamp01(t))) });
      mesh.loft([
        trunk(-0.1, 0.1, 0.085), trunk(0, 0.142 + off, 0.108 + off), trunk(0.16, 0.134 + off, 0.1 + off), trunk(0.32, 0.126 + off, 0.092 + off, 0.004),
        trunk(0.5, 0.145 + off, 0.103 + off, 0.01), trunk(0.68, 0.171 + off, 0.117 + off, 0.014), trunk(0.82, 0.18 + off, 0.112 + off, 0.008), trunk(0.93, 0.15, 0.088), trunk(1.0, 0.09, 0.066), trunk(1.05, 0.06, 0.058),
      ].map((R, i) => ({ ...R, c: i < 1 && bottom ? bottom : topc || skin, g: topc ? 0.03 : 0.14, k: topc ? CLOTH : MUSCLE })), L, { M: 16 });
      const nape = add(J.neck, scale(up, -0.02 * k));
      mesh.loft([{ p: nape, a: 0.062 * r, b: 0.06 * r, ...SK }, { p: mix3(nape, J.head, 0.5), a: 0.053 * r, b: 0.054 * r, ...SK }, { p: J.head, a: 0.05 * r, b: 0.052 * r, ...SK }], L, { M: 10 });
      const on = (t, lat, d) => add(add(add(J.hip, scale(spine, t)), scale(across, lat * r)), scale(front, d * r));
      const axes = [across, up, front];
      if (!topc) for (const s of [1, -1]) {                // a bare chest: its muscles
        mesh.egg(on(0.75, s * 0.076, 0.08), axes, [0.088 * r, 0.068 * r, 0.044 * r], skin, { g: 0.14, N: 10, V: 6 });
        for (let i = 0; i < 3; i++) mesh.egg(on(0.24 + i * 0.12, s * 0.034, 0.077 + i * 0.004), axes, [0.036 * r, 0.034 * r, 0.02 * r], skin, { g: 0.14, N: 8, V: 5 });
      }
      const edge = { e: scale(glow, 0.75) };
      if (has("vest") && topc) for (const s of [1, -1]) mesh.strand([on(0.96, s * 0.07, 0.05), on(0.7, s * 0.05, 0.128), on(0.1, s * 0.05, 0.118)], across, 0.012, 0.012, team, edge);
      if (has("gi") || (topc && has("sash")) || has("hakama")) {          // lapels crossing over, edged with light
        mesh.strand([on(0.98, 0.085, 0.02), on(0.86, 0.075, 0.1), on(0.55, 0.005, 0.124), on(0.1, -0.06, 0.112)], across, 0.013 * r, 0.013 * r, team, edge);
        mesh.strand([on(0.98, -0.085, 0.02), on(0.86, -0.075, 0.1), on(0.6, -0.018, 0.121)], across, 0.013 * r, 0.013 * r, team, edge);
      }
      const thighs = mix3(mix3(J.fl0, J.fl1, 0.5), mix3(J.bl0, J.bl1, 0.5), 0.5), kneegap = sub(J.fl1, J.bl1);
      const spread = Math.min(0.16, Math.hypot(kneegap[0], kneegap[1], kneegap[2]) * 0.2);
      if (has("gi")) mesh.loft([{ p: J.hip, a: 0.158 * r, b: 0.125 * r }, { p: mix3(J.hip, thighs, 0.5), a: 0.172 * r, b: (0.13 + spread * 0.5) * r }, { p: thighs, a: 0.18 * r, b: (0.135 + spread) * r }]
        .map((R, i) => ({ ...R, c: topc || skin, e: i === 2 ? faint : ZERO, g: 0.02, k: CLOTH })), L, { M: 16, open: true });
      if (has("robe")) {
        const knees = mix3(J.fl1, J.bl1, 0.5);
        mesh.loft([0, 0.35, 0.7, 1.05].map((t, i) => ({ p: mix3(J.hip, knees, t), a: (0.155 + t * 0.06) * r, b: (0.12 + t * (0.07 + spread * 1.4)) * r, c: topc || extra, e: i === 3 ? faint : ZERO, g: 0.02, k: CLOTH })), L, { M: 16, open: true });
        mesh.strand([on(0.97, 0.1, 0.0), on(0.8, 0.08, 0.122), on(0.45, -0.04, 0.125), on(0.05, -0.12, 0.06)], across, 0.02 * r, 0.02 * r, topc || extra, { e: scale(tc, 0.3) });
      }
      // the belt, sash, cord or waistband: the fighter's own colour, and it shines
      const bw = has("trunks") || has("sash") || has("hakama") ? 0.1 : 0.06;
      mesh.loft([-bw / 2, 0, bw / 2].map((t, i) => ({ ...trunk(0.06 + t, 0, 0), a: (0.15 + off + (i === 1 ? 0.008 : 0)) * r, b: (0.117 + off + (i === 1 ? 0.008 : 0)) * r, c: team, e: glow, g: 0.1 })), L, { M: 16, open: true });
      if ("knot_t" in pts) {
        const knot = on(0.04, 0.02, 0.135), end = (lat, t) => mix3(knot, P("knot_t", side * lat), t), cloth = { e: glow, flat: 0.35 };
        mesh.egg(knot, axes, [0.024, 0.022, 0.02], team, { e: glow, N: 6, V: 4 });
        mesh.strand([knot, add(end(0.05, 0.6), scale(F, 0.03)), end(0.06, 1)], L, 0.016, 0.02, team, cloth);
        mesh.strand([knot, add(end(-0.02, 0.5), scale(F, 0.03)), end(-0.05, 0.85)], L, 0.016, 0.02, team, cloth);
      }
      if (!wear.length || has("sash")) { const o = on(0.05, 0, -0.12); mesh.strand([o, mix3(o, P("tail", side * 0.04), 0.6), P("tail", side * 0.06)], L, 0.03, 0.042, team, { e: scale(glow, 0.7), flat: 0.25 }); }
      if (has("beads")) for (let i = 0; i < 13; i++) {
        const w = (i / 12 - 0.5) * 2;
        mesh.egg(on(0.95 - 0.3 * (1 - w * w), w * 0.085, 0.07 + 0.055 * (1 - w * w)), axes, [0.015, 0.015, 0.015], extra, { g: 0.5, N: 6, V: 4 });
      }
      if (has("scarf")) {
        mesh.loft([0.93, 1.02, 1.1].map((t, i) => ({ ...trunk(t, i === 1 ? 0.1 : 0.084, i === 1 ? 0.098 : 0.082), c: extra, e: scale(tc, 0.12) })), L, { M: 12, open: true });
        mesh.strand([on(1.0, 0, -0.07), P("scarf1", side * 0.04), P("scarf2", side * 0.09)], L, 0.034, 0.055, extra, { e: scale(tc, 0.16), flat: 0.2 });
      }
      if (has("gourd")) {
        const g0 = add(P("gourd", side * 0.14), scale(F, -0.03)), upright = [L, [0, 1, 0], F];
        mesh.egg(g0, upright, [0.062, 0.066, 0.062], colour("straw"), { g: 0.4 });
        mesh.egg(add(g0, [0, 0.085, 0]), upright, [0.036, 0.04, 0.036], colour("straw"), { g: 0.4, N: 8, V: 6 });
      }

      // --- arms and hands
      const covered = !!(topc && cs.sleeves), gloves = !!(f.style && f.style.gloves);
      for (const arm of ["fa", "ba"]) {
        const a = J[arm + "0"], el = J[arm + "1"], h = J[arm + "2"];
        mesh.limb(a, el, h, L, 0, 1.96, sr(ARM), () => BARE, { n: 12 });
        if (covered) {
          const cut = has("sleeves") ? [[0, 0.08], [0.5, 0.072], [1, 0.076], [1.5, 0.105], [1.8, 0.125]] : has("gi") ? [[0, 0.08], [0.5, 0.073], [1, 0.073], [1.55, 0.08]] : [[0, 0.076], [0.5, 0.064], [1, 0.054], [1.4, 0.054], [1.85, 0.04]];
          const end = cut[cut.length - 1][0];
          mesh.limb(a, el, h, L, 0, end, sr(cut), (s) => ({ c: topc, g: 0.02, k: has("sleeves") ? CLOTH : PIPED, e: s > end - 0.07 ? faint : ZERO }), { n: 12 });
        } else if (topc && !has("vest") && !has("robe")) mesh.limb(a, el, h, L, 0, 0.5, sr([[0, 0.08], [0.5, 0.074]]), () => ({ c: topc, g: 0.02, k: CLOTH }), { n: 4 });
        if (has("wraps")) mesh.limb(a, el, h, L, 1.45, 1.97, sr(ARM, 0.007), () => ({ c: extra, g: 0, e: scale(tc, 0.05) }), { n: 5 });
        if (has("armbands")) mesh.limb(a, el, h, L, 0.42, 0.58, sr(ARM, 0.012), () => ({ c: team, e: glow }), { n: 2 });
        const out = norm(sub(h, el)), over = norm(crossv(out, L)), ax = [L, out, over];
        if (gloves) {
          const g = { e: scale(tc, 0.28), g: 0.5 };
          mesh.egg(add(h, scale(out, 0.03)), ax, [0.073 * r, 0.088 * r, 0.073 * r], team, g);
          mesh.egg(add(h, add(scale(out, 0.01), scale(over, -0.05 * r))), ax, [0.03 * r, 0.05 * r, 0.03 * r], team, { ...g, N: 8, V: 5 });
          mesh.loft([-0.065, -0.03].map((d) => ({ p: add(h, scale(out, d)), a: 0.053 * r, b: 0.053 * r, c: extra, e: faint })), L, { M: 10 });
        } else if (this.pose.palm > 1.5 && !f.weapon) {                    // the tiger's claw, or the crane's beak
          const beak = this.pose.palm > 2.5;
          mesh.egg(add(h, scale(out, 0.015)), ax, [0.021 * r, 0.044 * r, 0.036 * r], skin, { g: 0.1, N: 8, V: 6 });
          for (let i = 0; i < 5; i++) {
            const a = (i - 2) / 2, wide = beak ? 0.012 : 0.03, b0 = add(add(h, scale(out, 0.045)), scale(over, a * wide));
            const b1 = add(b0, add(scale(out, beak ? 0.035 : 0.034), scale(over, a * (beak ? -0.004 : 0.012))));
            const tip = add(b1, beak ? add(scale(out, 0.012), scale(up, -0.04)) : add(scale(out, 0.012), scale(L, -side * 0.026)));
            mesh.strand([b0, b1, tip], L, 0.0105, 0.006, skin, { M: 5 });
          }
        } else if (this.pose.palm > 0.5 && !f.weapon) {                    // an open hand
          mesh.egg(add(h, scale(out, 0.02)), ax, [0.019 * r, 0.046 * r, 0.037 * r], skin, { g: 0.1, N: 8, V: 6 });
          for (let i = 0; i < 4; i++) {
            const b0 = add(add(h, scale(out, 0.05)), scale(over, (i - 1.5) * 0.018));
            mesh.strand([b0, add(b0, scale(out, 0.033)), add(add(b0, scale(out, 0.062 - Math.abs(i - 1.3) * 0.006)), scale(over, (i - 1.5) * 0.004))], L, 0.0095, 0.007, skin, { M: 5 });
          }
          mesh.strand([add(h, scale(over, 0.028)), add(add(h, scale(over, 0.052)), scale(out, 0.03))], L, 0.012, 0.008, skin, { M: 5 });
        } else {                                                       // a fist
          mesh.egg(add(h, scale(out, 0.028)), ax, [0.037 * r, 0.046 * r, 0.044 * r], has("wraps") ? extra : skin, { g: 0.1, N: 10, V: 7, shape: (x, y, z) => [x, y > 0.5 ? 0.5 + (y - 0.5) * 0.55 : y, z] });
        }
      }

      // --- weapons
      if (f.weapon && "w1" in pts) {
        const w0 = P("w0", this.hand), w1 = P("w1", this.hand), way = norm(sub(w1, w0));
        if (f.weapon === "staff") {
          const shod = (t) => t < 0.105 || t > 0.895;
          mesh.loft([0, 0.02, 0.1, 0.11, 0.89, 0.9, 0.98, 1].map((t) => ({ p: mix3(w0, w1, t), a: 0.016, b: 0.016, c: shod(t) ? team : colour("brown"), e: shod(t) ? scale(glow, 1.5) : ZERO, g: 0.5 })), L, { M: 8 });
        } else {
          const wh = P("wh", this.hand), bow = scale(crossv(L, way), 0.02 * side);
          mesh.loft([wh, w0].map((p) => ({ p, a: 0.015, b: 0.019, c: [0.03, 0.03, 0.05], e: scale(tc, 0.1), g: 0.2 })), L, { M: 8 });
          mesh.loft([0, 0.012].map((d) => ({ p: add(w0, scale(way, 0.02 + d)), a: 0.04, b: 0.044, c: colour("gold"), g: 0.7 })), L, { M: 10 });
          mesh.loft([0.03, 0.3, 0.6, 0.85, 0.96, 1].map((t) => ({ p: add(mix3(w0, w1, t), scale(bow, 4 * t * (1 - t))), a: t < 1 ? 0.0045 : 0.0014, b: 0.019 * (t < 0.95 ? 1 : t < 1 ? 0.6 : 0.15), c: [0.75, 0.8, 0.9], e: add([0.12, 0.14, 0.18], scale(tc, 0.5 + heat)), g: 0.85 })), L, { M: 6 });
        }
      }
      this.build_head(mesh, { skin, hairc, hatc, team, glow, tc, has, look, pts, r: k });
    }

    build_head(mesh, { skin, hairc, hatc, team, glow, tc, has, look, pts, r }) {
      const { J, F, L, P, side, front, f } = this;
      // It looks ahead, at the other one, more than the body's lean would have it.
      const upright = Math.abs(this.turned || 0) < 25 && f.doing !== "down";
      const hy = norm(mix3(sub(J.head, J.neck), [0, 0.17, 0], upright ? 0.55 : 0)), hf = hy[0] * F[0] + hy[2] * F[2];
      const hz = Math.abs(hy[1]) + Math.abs(hf) < 0.1 ? front : norm(sub(scale(F, hy[1]), [0, hf, 0]));
      const hx = norm(crossv(hy, hz)), ax = [hx, hy, hz], C = add(J.head, scale(hy, 0.012 * r));
      const at = (x, y, z) => add(C, add(add(scale(hx, x * r), scale(hy, y * r)), scale(hz, z * r)));
      const hair = look.hair, hat = look.hat, hood = hair === "hood";
      mesh.egg(C, ax, [0.079 * r, 0.112 * r, 0.096 * r], hood || hat === "mask" ? hairc : skin, { g: 0.1, N: 16, V: 12,
        shape: (x, y, z) => { const jaw = Math.max(0, -y); return [x * (1 - 0.32 * jaw * jaw), y, z * (1 - 0.14 * jaw) + (z > 0 ? 0.1 * jaw : -0.02)]; } });
      if (hood) {                                               // only the eyes show
        mesh.egg(at(0, 0.014, 0.034), ax, [0.066 * r, 0.026 * r, 0.067 * r], skin, { g: 0.1, N: 12, V: 6 });
        mesh.egg(at(0, 0.01, -0.012), ax, [0.089 * r, 0.12 * r, 0.1 * r], hairc, { N: 14, V: 10, shape: (x, y, z) => [x, y, z > 0.45 ? 0.45 + (z - 0.45) * 0.3 : z] });
      } else {
        mesh.egg(at(0, -0.012, 0.096), ax, [0.013 * r, 0.023 * r, 0.018 * r], skin, { g: 0.1, N: 8, V: 6 });       // the nose,
        for (const s of [1, -1]) mesh.egg(at(s * 0.078, -0.004, -0.002), ax, [0.012 * r, 0.026 * r, 0.018 * r], skin, { N: 6, V: 5 });   // the ears,
        mesh.egg(at(0, -0.054, 0.085), ax, [0.025 * r, 0.0065 * r, 0.012 * r], scale(skin, 0.45), { N: 8, V: 4 });       // the mouth
      }
      for (const s of [1, -1]) {
        mesh.egg(at(s * 0.032, 0.016, 0.084), ax, [0.0155 * r, 0.0085 * r, 0.011 * r], [0.9, 0.9, 0.9], { N: 8, V: 5 });
        mesh.egg(at(s * 0.03, 0.016, 0.0935), ax, [0.0068 * r, 0.0075 * r, 0.004 * r], [0.02, 0.02, 0.03], { e: f.rushing || f.focus >= 1 ? scale(tc, 3) : ZERO, N: 6, V: 4 });
        if (!hood) mesh.strand([at(s * 0.013, 0.031, 0.094), at(s * 0.034, 0.039, 0.087), at(s * 0.053, 0.033, 0.07)], hy, 0.0068 * r, 0.004 * r, scale(hairc, 0.5), { M: 5 });
      }
      const dark = { g: 0.22, N: 14, V: 9 };
      const tip = (n, lat = 0) => P(n, side * lat);
      if (!hat) {
        if (["short", "long", "bun", "wild", "braid", "ponytail", "topknot"].includes(hair)) {       // hair over the skull, back from the brow
          const g = hair === "wild" ? 1.07 : 1;
          mesh.egg(at(0, 0.024, -0.016), ax, [0.086 * r * g, 0.104 * r * g, 0.1 * r * g], hairc, { ...dark,
            shape: (x, y, z) => [x * (y < -0.35 ? 0.82 : 1), y, z * (z > 0.25 && y < 0.5 ? 1 - Math.min(0.6, (z - 0.25) * 1.2) : 1)] });
        }
        if (hair === "topknot") {
          mesh.strand([at(0, 0.1, -0.05), at(0, 0.145, -0.055)], hx, 0.016, 0.014, team, { e: glow });
          mesh.egg(at(0, 0.165, -0.06), ax, [0.034 * r, 0.036 * r, 0.04 * r], hairc, { ...dark, N: 8, V: 6 });
        }
        if (hair === "bun") mesh.egg(at(0, 0.1, -0.085), ax, [0.048 * r, 0.045 * r, 0.048 * r], hairc, { ...dark, N: 10, V: 7 });
        if (hair === "mohawk") for (let i = 0; i < 10; i++) {
          const a = -0.55 + i * 0.27, c = Math.cos(a), s = -Math.sin(a);
          mesh.strand([at(0, 0.02 + 0.08 * c, -0.01 + 0.08 * s), at(0, 0.02 + 0.165 * c, -0.02 + 0.155 * s)], hx, 0.026 * r, 0.007, scale(tc, 0.5), { e: scale(tc, 0.55), M: 5 });
        }
        if (hair === "wild") for (let i = 0; i < 20; i++) {
          const a = i * 2.4, y = 0.95 - i / 20 * 1.2, w = Math.sqrt(Math.max(0, 1 - y * y)), d = [Math.cos(a) * w, y, Math.sin(a) * w];
          if (d[2] > 0.35 && d[1] < 0.5) continue;
          mesh.strand([at(d[0] * 0.07, 0.02 + d[1] * 0.085, -0.015 + d[2] * 0.08), at(d[0] * 0.14, 0.02 + d[1] * 0.16, -0.04 + d[2] * 0.15)], hy, 0.032 * r, 0.004, hairc, { M: 5, g: 0.2 });
        }
      }
      if ("braid" in pts) {
        const o = at(0, 0.02, -0.085), e = tip("braid");
        for (let i = 0; i < 8; i++) mesh.egg(mix3(o, e, i / 7), ax, [0.027 - i * 0.0015, 0.027, 0.027 - i * 0.0015], i === 7 ? team : hairc, { ...dark, e: i === 7 ? glow : ZERO, N: 7, V: 5 });
      }
      if ("pony" in pts) {
        const o = at(0, 0.05, -0.11);
        mesh.egg(o, ax, [0.024, 0.024, 0.02], team, { e: glow, N: 7, V: 5 });
        mesh.strand([o, add(mix3(o, tip("pony"), 0.45), scale(hz, -0.05)), tip("pony")], L, 0.032, 0.01, hairc, { g: 0.25, M: 7 });
      }
      if ("lock2" in pts) for (const s of [-0.055, 0, 0.055]) mesh.strand([at(s, 0.03, -0.07), tip("lock1", s * 1.2), tip("lock2", s * 1.5)], L, 0.042, 0.012, hairc, { g: 0.25, M: 7, flat: 0.6 });
      if ("hood2" in pts) mesh.strand([at(0, 0.03, -0.09), tip("hood1", 0.02), tip("hood2", 0.04)], L, 0.032, 0.04, team, { e: scale(glow, 0.6), flat: 0.22 });
      if (hat === "kasa") {                                           // a wide straw hat, its rim alight
        const ring = (a, y, e = ZERO) => ({ p: at(0, 0.07 + y, -0.005), a, b: a, c: hatc, e, g: 0.05 });
        mesh.loft([ring(0.004, 0.125), ring(0.08, 0.085), ring(0.16, 0.04), ring(0.25, -0.008), ring(0.258, -0.016, glow)], hx, { M: 22, open: true });
      } else if (hat === "kabuto") {
        mesh.egg(at(0, 0.032, -0.01), ax, [0.098 * r, 0.108 * r, 0.11 * r], hatc, { g: 0.65, N: 14, V: 9, e: scale(tc, 0.05), shape: (x, y, z) => [x, Math.max(y, -0.05), z] });
        mesh.loft([[0.1, 0.02], [0.125, -0.03], [0.15, -0.075], [0.152, -0.08]].map(([a, y], i) => ({ p: at(0, y, -0.035), a: a * r, b: a * r, c: hatc, e: i > 2 ? glow : ZERO, g: 0.6 })), hx, { M: 16, open: true });
        for (const s of [1, -1]) mesh.strand([at(0, 0.08, 0.1), at(s * 0.06, 0.12, 0.125), at(s * 0.105, 0.22, 0.105)], hz, 0.016, 0.005, colour("gold"), { e: [0.5, 0.36, 0.06], g: 0.8, flat: 0.4 });
      }
      if (has("headband")) {
        mesh.loft([0.026, 0.044, 0.062].map((y, i) => ({ p: at(0, y, -0.004), a: (i === 1 ? 0.09 : 0.087) * r, b: (i === 1 ? 0.107 : 0.104) * r, c: team, e: glow })), hx, { M: 16, open: true });
        for (const s of [0.02, -0.03]) { const o = at(0, 0.044, -0.105); mesh.strand([o, mix3(at(s, 0.04, -0.12), tip("band_t", s), 0.5), tip("band_t", s * 2)], L, 0.014, 0.018, team, { e: glow, flat: 0.25 }); }
      }
    }
  }

  MR.fightbody = { K, TEAM, LAYOUT, Mesh, Pose, colour, mix, mix3, clamp01 };
})();

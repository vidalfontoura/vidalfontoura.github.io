"use strict";
// What of a fighter keeps its shape: the head with its face, hair, beard and hat, the hands and the feet.
// Each is sculpted once, in metres round its own middle, and kept on the graphics card; fightbody.js only
// says where it is in every picture. (In these a colour's light is [w, e, 0]: w times the fighter's own
// glow, e times the light in its eyes.)
(function () {
  const { abs, cos, sin, exp, max, min, sqrt, PI } = Math;
  const clamp = (x, a = 0, b = 1) => max(a, min(b, x)), mix = (a, b, t) => a + (b - a) * t;
  const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
  const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const times = (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
  const step = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const hill = (x, y, x0, y0, sx, sy) => { const a = (x - x0) / sx, b = (y - y0) / sy; return exp(-a * a - b * b); };
  const along = (line, x) => { for (let i = 1; i < line.length; i++) if (x <= line[i][0]) { const [a, p] = line[i - 1], [b, q] = line[i], t = clamp((x - a) / (b - a)); return mix(p, q, t * t * (3 - 2 * t)); } return line[line.length - 1][1]; };
  const AXES = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], X = AXES[0], Z = AXES[2];
  const SKIN = 5, HAIR = 4, CLOTH = 1, PLAIN = 0;

  // A closed surface: at(u, v) is its point, u 0..1 round it and v 0..1 from bottom to top; look(u, v, p) how it is there.
  function sculpt(mesh, N, V, at, look) {
    const P = [], C = [], o = [0, 0, 0];
    for (let j = 0; j <= V; j++) for (let i = 0; i < N; i++) { const p = at(i / N, j / V); P.push(p); C.push(look(i / N, j / V, p)); for (let k = 0; k < 3; k++) o[k] += p[k] / (N * (V + 1)); }
    const id = (j, i) => j * N + (i + N) % N, normal = (j, i) => {
      const a = P[id(j, i - 1)], b = P[id(j, i + 1)], c = P[id(max(0, j - 1), i)], d = P[id(min(V, j + 1), i)], p = P[id(j, i)];
      const x = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], y = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
      let n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
      const out = [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
      let l = sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]);
      if (l < 1e-12) { n = out; l = sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) || 1; }
      return scale(n, (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0 ? -1 : 1) / l);
    };
    const n = []; for (let j = 0; j <= V; j++) for (let i = 0; i < N; i++) n.push(normal(j, i));
    const put = (j, i) => { const q = id(j, i), l = C[q]; mesh.put(P[q], n[q], l.c, l.e || [0, 0, 0], l.g || 0, l.ta ?? (i / N) * PI * 2, l.ts ?? P[q][1], l.k || PLAIN); };
    for (let j = 0; j < V; j++) for (let i = 0; i < N; i++) { put(j, i); put(j, i + 1); put(j + 1, i + 1); put(j, i); put(j + 1, i + 1); put(j + 1, i); }
  }
  // A lock of hair from a by b to c, w wide in its middle.
  const SHAPE = [0.55, 1, 0.92, 0.6, 0.06];
  function lock(mesh, a, b, c, w, col, { flat = 0.5, side = X, e } = {}) {
    mesh.loft(SHAPE.map((r, i) => { const t = i / 4, p = mix3(mix3(a, b, t), mix3(b, c, t), t); return { p, a: w * r, b: w * r * flat, c: scale(col, 0.82 + 0.3 * t), e, g: 0.3, k: HAIR }; }), side, { M: 6 });
  }

  // --- the head ------------------------------------------------------------------------------
  // The skull in a direction (unit): the face comes on top of it.
  function skull(x, y, z, f) {
    const low = max(0, -y), jaw = Math.pow(low, 1.5);
    return [x * 0.077 * (1 - (f ? 0.5 : 0.4) * jaw) * (f ? 0.96 : 1), y * 0.112, z * 0.095 * (z < 0 ? 1 - 0.42 * low : 1 - 0.1 * jaw)];
  }
  // More corners in front, and from the brow to the chin.
  const round = (u) => { const s = u * 2 - 1; return PI * (0.42 * s + 0.58 * s * s * s); };
  const rise = (v) => PI * (v - 0.5) - 0.34 * sin(2 * PI * (v - 0.43)) * sin(PI * v);
  const way = (u, v) => { const a = round(u), b = rise(v); return [sin(a) * cos(b), sin(b), cos(a) * cos(b)]; };
  const EYE = [0.0315, 0.013, 0.0655], BALL = 0.0158;

  function face(mesh, { skin, hair, f = false, old = false, stubble = 0, shaved = 0, hood = null }) {
    const twice = (x, y, x0, y0, sx, sy) => hill(abs(x), y, x0, y0, sx, sy);
    const lips = scale(mix3(skin, f ? [0.75, 0.08, 0.1] : [0.5, 0.12, 0.09], f ? 0.62 : 0.4), f ? 0.8 : 0.72);
    const at = (u, v) => {
      const d = way(u, v), p = skull(d[0], d[1], d[2], f), w = step(0.1, 0.45, d[2]), [x, y] = p;
      let out = 0;
      out += twice(x, y, 0.026, 0.033, 0.022, 0.0085) * (f ? 0.0015 : 0.0052) - hill(x, y, 0, 0.036, 0.008, 0.008) * 0.0015;          // the brow
      out -= twice(x, y, EYE[0], EYE[1] + 0.001, 0.0165, 0.0115) * 0.0115;                               // the eyes' hollows
      out += hill(x, y, 0, 0.008, 0.0075, 0.022) * 0.0085 + hill(x, y, 0, -0.014, 0.0088, 0.0135) * (f ? 0.0095 : 0.0125);              // the nose
      out += hill(x, y, 0, -0.0225, 0.0088, 0.0075) * (f ? 0.0055 : 0.0075) + twice(x, y, 0.0115, -0.0255, 0.0062, 0.0058) * (f ? 0.0045 : 0.0068);
      out += hill(x, y, 0, -0.051, 0.025, 0.018) * 0.0045 + hill(x, y, 0, -0.0455, f ? 0.014 : 0.017, 0.0042) * (f ? 0.0045 : 0.003) + hill(x, y, 0, -0.0565, f ? 0.0125 : 0.014, 0.005) * (f ? 0.0058 : 0.0042);
      out -= hill(x, y, 0, -0.051, 0.02, 0.0022) * 0.0035 + hill(x, y, 0, -0.067, 0.014, 0.006) * 0.0032;
      out += hill(x, y, 0, -0.0865, f ? 0.013 : 0.019, 0.013) * (f ? 0.005 : 0.0085);                    // the chin
      out += twice(x, y, 0.045, -0.006, 0.016, 0.013) * (f ? 0.005 : 0.0062) - twice(x, y, 0.043, -0.042, 0.014, 0.017) * (old ? 0.006 : f ? 0.001 : 0.003);
      if (old) out -= twice(x, y, 0.029 + max(0, -0.02 - y) * 0.35, -0.034, 0.0035, 0.018) * 0.003;
      p[2] += out * w;
      if (!f) p[0] *= 1 + 0.07 * hill(0, y, 0, -0.062, 1, 0.022) * step(-0.5, 0.2, d[2]);                  // the corner of the jaw
      return p;
    };
    const look = (u, v, p) => {
      const [x, y, z] = p;
      let c = skin;
      if (z > 0.03) {
        c = mix3(c, times(c, [1.1, 0.8, 0.74]), twice(x, y, 0.043, -0.016, 0.018, 0.014) * (f ? 0.5 : 0.15) + hill(x, y, 0, -0.022, 0.012, 0.009) * 0.3);
        c = mix3(c, scale(c, 0.6), twice(x, y, EYE[0], EYE[1] + 0.004, 0.019, 0.013) * (f ? 0.8 : 0.55));
        const m = step(f ? 0.0175 : 0.021, f ? 0.012 : 0.014, abs(x)) * (1 - step(0.0062, 0.0092, abs(y + 0.0508 - 0.0015 * cos(x * 260))));
        c = mix3(c, lips, m);
        c = mix3(c, scale(lips, 0.3), step(0.02, 0.014, abs(x)) * (1 - step(0.0008, 0.0026, abs(y + 0.0508))));
        c = mix3(c, scale(skin, 0.35), twice(x, y, 0.0068, -0.0305, 0.0034, 0.0024) * 0.9);                   // the nostrils
      }
      if (stubble) c = mix3(c, mix3(skin, hair, 0.6), stubble * step(-0.026, -0.046, y - 0.5 * max(0, 0.05 - z) * step(0.02, 0, z) + 0.12 * max(0, abs(x) - 0.05)) * step(-0.02, 0.02, z));
      if (shaved) c = mix3(c, mix3(skin, hair, 0.5), shaved * step(0.0, 0.16, v - brow_line(abs(round(u)) / PI)));
      if (hood && (abs(x) > 0.058 || y > 0.046 || y < -0.016 || z < 0.03)) c = hood;
      return { c, g: 0.12, k: SKIN };
    };
    sculpt(mesh, 48, 46, at, look);

    for (const s of [1, -1]) {
      // the eye: a ball, its iris and pupil; the lids close over it
      const o = [s * EYE[0], EYE[1], EYE[2]], turn = -s * 0.06;
      sculpt(mesh, 22, 22, (u, v) => {                              // (poles front and back)
        const a = u * 2 * PI, b = PI * Math.pow(v, 1.5), q = [sin(b) * cos(a), sin(b) * sin(a), cos(b)];
        return add(o, scale([q[0] + turn * q[2], q[1], q[2]], BALL));
      }, (u, v) => {
        const b = PI * Math.pow(v, 1.5), spark = hill(cos(u * 2 * PI) * b, sin(u * 2 * PI) * b, 0.16, 0.2, 0.1, 0.1);
        const iris = f ? [0.09, 0.2, 0.13] : [0.13, 0.065, 0.03];
        let c = b < 0.2 ? [0.004, 0.004, 0.006] : b < 0.44 ? scale(iris, 0.55 + 2.2 * (b - 0.2) / 0.24) : b < 0.5 ? [0.02, 0.015, 0.015] : mix3([0.62, 0.6, 0.58], [0.4, 0.22, 0.2], step(0.7, 1.2, b));
        return { c: mix3(c, [1, 1, 1], spark), e: [0, b < 0.5 ? 1 : 0, 0], g: 0.7 };
      });
      const lid = (upper) => {
        const N = 12, M = 5, R = BALL * 1.075, rows = [];
        for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) {
          const t = i / N * 2 - 1, a = t * 1.28 + turn, open = cos(t * 1.4), tilt = s * t * (f ? 0.09 : 0.05);
          const edge = upper ? (f ? 0.40 : 0.27) * open - 0.02 + tilt : -0.3 * open + 0.0 + tilt, b = mix(edge, upper ? 1.35 : -1.3, j / M);
          rows.push([[o[0] + sin(a) * cos(b) * R, o[1] + sin(b) * R, o[2] + cos(a) * cos(b) * R], [sin(a) * cos(b), sin(b), cos(a) * cos(b)], j]);
        }
        const put = (j, i) => { const [p, n, q] = rows[j * (N + 1) + i]; mesh.put(p, n, upper ? scale(skin, q === 0 ? 0.04 : q === 1 ? (f ? 0.42 : 0.6) : 0.8) : scale(skin, q === 0 ? 0.4 : 0.85), [0, 0, 0], 0.1, 0, 0, PLAIN); };
        for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { put(j, i); put(j, i + 1); put(j + 1, i + 1); put(j, i); put(j + 1, i + 1); put(j + 1, i); }
        if (upper) {                                               // the lashes
          const line = []; for (let i = 0; i <= 4; i++) { const p = rows[Math.round(i * N / 4)][0]; line.push(add(p, [0, 0.0004, 0.0012])); }
          if (f) line[s > 0 ? 4 : 0] = add(line[s > 0 ? 4 : 0], [s * 0.005, 0.0045, -0.001]);
          mesh.strand(line, [0, 1, 0], f ? 0.0021 : 0.0013, f ? 0.0021 : 0.0013, [0.008, 0.006, 0.008], { M: 4 });
        }
      };
      lid(true); lid(false);
      // the brow
      const w = f ? 0.0026 : old ? 0.0054 : 0.0044, b = hood || hair;
      mesh.loft([[0.011, 0.0285, 0.0945, 0.8], [0.022, 0.0335, 0.0935, 1], [0.036, 0.0372, 0.0845, 0.85], [0.05, 0.034, 0.0685, 0.3]].map(([x, y, z, r]) => ({ p: [s * x, y + (f ? 0.005 : 0), z + (f ? -0.0035 : 0)], a: w * r, b: w * r * 0.62, c: scale(b, 0.55), g: 0.1 })), [0, 1, 0], { M: 8 });
      // the ear
      if (!hood) {
        mesh.egg([s * 0.0785, -0.002, -0.006], AXES, [0.0075, 0.0275, 0.0165], skin, { g: 0.12, N: 10, V: 10, shape: (x, y, z) => [x + 0.25 * z * z * -1, y, z * (1 + 0.35 * y)] });
        mesh.egg([s * 0.0845, 0.0, -0.003], AXES, [0.0035, 0.0165, 0.0085], scale(skin, 0.5), { N: 8, V: 6 });
      }
    }
  }

  // --- hair -----------------------------------------------------------------------------------
  // How high the hair starts, as v of way(), for a way round the head 0 (ahead) .. 1 (behind).
  const LINE = [[0, 0.745], [0.2, 0.75], [0.31, 0.66], [0.42, 0.5], [0.47, 0.47], [0.56, 0.5], [0.66, 0.36], [1, 0.3]];
  const brow_line = (a) => along(LINE, a);
  function cap(mesh, hair, f, { thick = 0.012, top = 0.006, streak = 1 } = {}) {
    sculpt(mesh, 44, 30, (u, v) => {
      const a = (u * 2 - 1) * PI, b = PI * (v - 0.5), d = [sin(a) * cos(b), sin(b), cos(a) * cos(b)], p = skull(...d, f);
      const on = step(-0.015, 0.05, v - brow_line(abs(a) / PI)), t = on * (thick + top * max(0, d[1])) - (1 - on) * 0.014;
      return [p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t];
    }, (u, v) => ({ c: scale(hair, 0.85), g: 0.3, k: HAIR, ta: u * PI * 2 * streak, ts: v * 0.15 }));
  }
  // A place on the scalp: a round the head (radians, 0 ahead), b up it.
  const scalp = (a, b, f, out = 0.006) => { const d = [sin(a) * cos(b), sin(b), cos(a) * cos(b)], p = skull(...d, f); return [add(p, scale(d, out)), d]; };
  // (a small repeatable chance, so that every fighter's hair always falls the same way)
  const chance = (i, k = 1) => { const x = sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };

  const HAIR_STYLES = {
    short(mesh, c, f) {
      cap(mesh, c, f);
      for (let i = 0; i < 46; i++) {
        const b = 0.5 + 0.95 * chance(i, 2), a = (i / 46) * 2 * PI, front = cos(a);
        if (front > 0.5 && b < 0.82) continue;
        const [p, d] = scalp(a, b, f), far = 0.034 + 0.016 * chance(i, 3), sweep = front > 0.2 ? [0.018, 0.017, 0.012] : [0.004, -0.006, -0.014];
        lock(mesh, p, add(p, add(scale(d, 0.013), scale(sweep, 0.7))), add(p, add(scale(d, 0.013), scale(sweep, far / 0.022))), 0.0125, c, { side: [d[2], 0, -d[0]] });
      }
    },
    fringe(mesh, c, f, n = 11) {                                    // parted, falling to both sides of the face
      for (let i = 0; i < n; i++) {
        const s = i % 2 ? 1 : -1, q = Math.floor(i / 2) / (n / 2), [p] = scalp(s * (0.06 + q * 0.75), 1.02 - q * 0.12, f, 0.012);
        lock(mesh, p, add(p, [s * (0.02 + 0.014 * q), -0.004, 0.02]), [s * (0.05 + 0.034 * q), 0.052 - 0.07 * q, 0.082 - 0.052 * q], 0.0115, c, { side: [0.6, 0.6 * s, 0] });
      }
    },
    sides(mesh, c, f, long = 0.075) { for (const s of [1, -1]) for (let i = 0; i < 2; i++) lock(mesh, [s * 0.073, 0.045, 0.044 - i * 0.016], [s * 0.09, -0.005, 0.05 - i * 0.018], [s * (0.074 + i * 0.006), -long - 0.015 * i, 0.05 - i * 0.012], 0.0085, c, { side: Z }); },
    slick(mesh, c, f) {                                             // combed back to a knot
      cap(mesh, c, f, { thick: 0.009, top: 0.004, streak: 1 });
      for (let i = 0; i < 18; i++) { const a = (i / 17 * 2 - 1) * 1.55, b = along([[0, 0.8], [0.8, 0.68], [1.2, 0.35], [1.6, 0.1]], abs(a)), [p] = scalp(a, b, f, 0.007), [q] = scalp(a * 1.1, mix(b, 1.35, 0.5), f, 0.014); lock(mesh, p, q, [sin(a) * 0.02, 0.1, -0.055], 0.0095, c, { side: [1, 0, 0] }); }
    },
    wild(mesh, c, f) {
      cap(mesh, c, f, { thick: 0.016, top: 0.012 });
      for (let i = 0; i < 96; i++) {
        const y = 0.98 - (i / 96) * 1.25, a = i * 2.39996, w = sqrt(max(0, 1 - y * y)), d = [sin(a) * w, y, cos(a) * w];
        if (d[2] > 0.3 && d[1] < 0.62) continue;
        const p = add(skull(...d, f), scale(d, 0.008)), l = 0.04 + 0.034 * chance(i), curl = [0.022 * (chance(i, 5) - 0.5), 0.012, d[2] > 0.3 ? 0.012 : -0.026];
        lock(mesh, p, add(p, scale(d, l * 0.6)), add(p, add(scale(d, l), curl)), 0.0145, c, { side: [d[2], 0, -d[0] + 0.01], flat: 0.7 });
      }
    },
    crest(mesh, c) {                                                // a mohawk, in the fighter's own colour
      for (let i = 0; i < 17; i++) {
        const a = -0.62 + i * 0.16, d = [0, cos(a), -sin(a)], l = 0.07 + 0.022 * sin(i / 16 * PI) + 0.008 * chance(i), p = [0, d[1] * 0.108, d[2] * 0.09];
        for (const s of [-1, 1]) lock(mesh, add(p, [s * 0.009, 0, 0]), add(p, [s * 0.015, d[1] * l * 0.6, d[2] * l * 0.6]), add(p, [s * 0.004, d[1] * l, d[2] * l - 0.018]), 0.0145, c, { side: Z, flat: 0.75, e: [0.22, 0, 0] });
      }
    },
  };
  const BEARDS = {
    goatee(mesh, c) { for (let i = 0; i < 9; i++) { const q = i / 8 * 2 - 1; lock(mesh, [q * 0.018, -0.083, 0.083 - abs(q) * 0.008], [q * 0.02, -0.1, 0.1], [q * 0.008, -0.132, 0.094], 0.0075, c); } BEARDS.moustache(mesh, c, 0.4); },
    moustache(mesh, c, drop = 1) { for (const s of [1, -1]) for (let i = 0; i < 3; i++) lock(mesh, [s * 0.003, -0.037 - i * 0.002, 0.104], [s * 0.022, -0.038 - i * 0.002, 0.103], [s * (0.029 + 0.004 * i), -0.05 - 0.03 * drop, 0.088 - i * 0.003], 0.0045, c, { side: [0, 1, 0] }); },
    master(mesh, c) {                                               // long and white
      BEARDS.moustache(mesh, c, 1.9);
      for (let i = 0; i < 34; i++) { const b = i % 2, q = (i >> 1) / 16 * 2 - 1, n = chance(i) - 0.5; lock(mesh, [q * 0.05, -0.07 + abs(q) * 0.034, 0.084 - q * q * 0.04 - b * 0.012], [q * 0.046 + n * 0.008, -0.125, 0.094 - q * q * 0.02 - b * 0.012], [q * 0.02 + n * 0.016, -0.215 + 0.06 * abs(q) + 0.03 * n, 0.074 - b * 0.012], 0.0088, c, { flat: 0.75 }); }
    },
    full(mesh, c) {
      BEARDS.moustache(mesh, c, 0.3);
      for (let i = 0; i < 30; i++) { const q = (i % 15) / 14 * 2 - 1, r = i < 15 ? 0 : 1, x = q * 0.064, z = 0.088 - q * q * 0.066, y = -0.062 + 0.045 * q * q - r * 0.02; lock(mesh, [x * (1 - r * 0.15), y, z], [x * 1.12, y - 0.022, z + 0.012], [x * 0.95, y - 0.047, z + 0.004], 0.0125, c); }
    },
    mane(mesh, c) {                                                 // the fur round a monkey's face
      for (let i = 0; i < 44; i++) {
        const a = (i / 43 * 2 - 1) * 2.75, up = -cos(a), x = sin(a) * 0.074, y = up * 0.098 - 0.003, r = [sin(a), up];
        if (up > 0.62) continue;
        for (const k of [0, 1]) lock(mesh, [x, y, 0.05 - k * 0.03 + (up < -0.6 ? 0.018 : 0)], [x + r[0] * 0.02, y + r[1] * 0.016, 0.06 - k * 0.032], [x + r[0] * (0.036 + 0.012 * chance(i, k)), y + r[1] * 0.032 - 0.012, 0.042 - k * 0.034], 0.0125, scale(c, 1 - 0.25 * k), { side: [r[1], -r[0], 0] });
      }
    },
  };

  // --- whole heads: look { skin, hair, hatc, extra, team (colours), style, beard, f, old, hat, wear } ---------
  function head(mesh, l) {
    const { hair, f } = l, style = l.style, hooded = style === "hood";
    const under = l.hat && l.hat !== "mask";
    face(mesh, { ...l, stubble: l.beard === "stubble" ? 0.5 : 0, shaved: style === "bald" ? 0.22 : style === "mohawk" ? 0.75 : 0, hood: hooded ? hair : null });
    if (hooded) {                                                   // only the eyes show
      sculpt(mesh, 48, 40, (u, v) => {
        const d = way(u, v), p = skull(...d, f), [x, y] = p, slit = step(0.0, 0.3, d[2]) * step(0.066, 0.056, abs(x)) * step(-0.018, -0.008, y) * step(0.05, 0.04, y);
        const nose = d[2] > 0 ? hill(x, y, 0, -0.018, 0.014, 0.022) * 0.017 : 0, t = mix(0.0125, -0.012, slit);
        return [p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t + nose * (1 - slit)];
      }, () => ({ c: hair, g: 0.04, k: CLOTH }));
      if (l.hat === "mask") {                                       // a steel plate over the brow
        mesh.loft([0.05, 0.053, 0.079, 0.082].map((y, i) => ({ p: [0, y, 0.012], a: i % 3 ? 0.062 : 0.058, b: (i % 3 ? 0.092 : 0.089) - (y - 0.05) * 0.6, c: [0.4, 0.43, 0.5], g: 0.85, e: i % 3 ? undefined : [0.5, 0, 0] })), X, { M: 24, open: true });
      }
      return;
    }
    if (style === "bald") { for (const s of [1, -1]) for (let i = 0; i < 3; i++) if (!l.hat && l.monk) mesh.egg([s * 0.012, 0.104 - i * 0.007 + 0.004, 0.034 + i * 0.015], AXES, [0.0038, 0.0032, 0.0038], scale(l.skin, 0.45), { N: 6, V: 4 }); }
    else if (under) cap(mesh, hair, f, { thick: 0.005, top: -0.004 });
    else if (style === "short") HAIR_STYLES.short(mesh, hair, f);
    else if (style === "wild") HAIR_STYLES.wild(mesh, hair, f);
    else if (style === "mohawk") HAIR_STYLES.crest(mesh, mix3(l.team, [1, 1, 1], 0.08));
    else if (style === "long") { cap(mesh, hair, f, { thick: 0.013, top: 0.01 }); HAIR_STYLES.fringe(mesh, hair, f, 12); HAIR_STYLES.sides(mesh, hair, f, 0.1); }
    else HAIR_STYLES.slick(mesh, hair, f);
    if (f && ["ponytail", "bun", "braid"].includes(style) && !under) { HAIR_STYLES.fringe(mesh, hair, f, 7); HAIR_STYLES.sides(mesh, hair, f); }
    if (!under && style === "topknot") {
      mesh.loft([[0.1, 0.02], [0.106, 0.022], [0.128, 0.015], [0.134, 0.013]].map(([y, r], i) => ({ p: [0, y, -0.05 - i * 0.002], a: r, b: r, c: l.team, e: [1, 0, 0] })), X, { M: 10 });
      for (let i = 0; i < 9; i++) { const a = i / 9 * 2 * PI; lock(mesh, [0, 0.13, -0.054], [sin(a) * 0.04, 0.165, -0.056 + cos(a) * 0.04], [sin(a) * 0.006, 0.192, -0.07 + cos(a) * 0.006], 0.0165, hair, { flat: 0.8 }); }
    }
    if (!under && style === "bun") {
      for (let i = 0; i < 12; i++) { const a = i / 12 * 2 * PI; lock(mesh, [cos(a) * 0.012, 0.1 + sin(a) * 0.006, -0.06], [cos(a) * 0.058, 0.118 + sin(a) * 0.05, -0.085], [cos(a + 1.1) * 0.016, 0.135 + sin(a + 1.1) * 0.016, -0.125], 0.0185, hair, { flat: 0.8 }); }
      mesh.strand([[-0.085, 0.09, -0.1], [0, 0.125, -0.092], [0.085, 0.16, -0.084]], Z, 0.0035, 0.0035, l.team, { e: [1.2, 0, 0], M: 6 });       // a pin through it
    }
    if (l.beard && BEARDS[l.beard]) BEARDS[l.beard](mesh, l.beard === "mane" ? scale(hair, 1.25) : hair);

    const { hatc, extra, team } = l;
    if (l.hat === "kasa") {                                         // a wide straw hat, woven, its rim alight
      const ring = (a, y, e) => ({ p: [0, 0.068 + y, -0.005], a, b: a, c: scale(hatc, 0.8), e: e && [e, 0, 0], g: 0.06, k: 6 });
      mesh.loft([ring(0.004, 0.13), ring(0.05, 0.107), ring(0.1, 0.077), ring(0.16, 0.042), ring(0.22, 0.01), ring(0.258, -0.012), ring(0.264, -0.017, 1)], X, { M: 40, open: true });
      mesh.loft([ring(0.262, -0.018), ring(0.1, 0.055), ring(0.02, 0.1)].map((r) => ({ ...r, c: scale(hatc, 0.25) })), X, { M: 24, open: true });
      for (const s of [1, -1]) mesh.strand([[s * 0.095, 0.05, 0.02], [s * 0.074, -0.04, 0.04], [0, -0.108, 0.068]], Z, 0.003, 0.003, team, { e: [0.7, 0, 0], M: 5 });
    } else if (l.hat === "kabuto") {
      const steel = scale(hatc, 0.42), gold = [0.85, 0.5, 0.08];
      sculpt(mesh, 48, 20, (u, v) => { const a = u * 2 * PI, b = PI * (mix(0.06, 0.5, v)), rib = 1 + 0.018 * abs(sin(a * 8)); return [sin(a) * cos(b) * 0.101 * rib, sin(b) * 0.128 + 0.026, cos(a) * cos(b) * 0.116 * rib - 0.008]; }, (u, v) => ({ c: v > 0.93 || v < 0.07 ? gold : steel, g: 0.8 }));
      mesh.loft([[0.1, 0.05], [0.104, 0.046], [0.1, 0.04]].map(([a, y], i) => ({ p: [0, y, 0.012], a, b: 0.112 + i * 0.011, c: gold, g: 0.8 })), X, { M: 28, open: true });
      for (let i = 0; i < 4; i++) {                                 // the plates over the neck, open in front of the face
        const y = 0.03 - i * 0.031, r = 0.112 + i * 0.013, N = 22, at = (q, d, o) => { const a = mix(0.95, 2 * PI - 0.95, q); return [sin(a) * (r + o), y + d, cos(a) * (r + o) - 0.022]; };
        for (let k = 0; k < N; k++) { const a = k / N, b = (k + 1) / N, n = (q) => { const w = mix(0.95, 2 * PI - 0.95, q); return [sin(w) * 0.96, 0.28, cos(w) * 0.96]; }; for (const [q, d] of [[a, 0], [b, 0], [b, 1], [a, 0], [b, 1], [a, 1]]) mesh.put(at(q, -0.034 * d, 0.012 * d), n(q), d ? gold : steel, d ? [0.35, 0, 0] : [0, 0, 0], 0.6); }
      }
      for (const s of [1, -1]) mesh.strand([[0, 0.07, 0.112], [s * 0.05, 0.1, 0.135], [s * 0.098, 0.165, 0.128], [s * 0.108, 0.24, 0.1]], Z, 0.017, 0.003, gold, { g: 0.85, flat: 0.3, M: 8 });
      mesh.egg([0, 0.073, 0.118], AXES, [0.02, 0.02, 0.008], gold, { e: [0.6, 0, 0], g: 0.85 });
    }
    if (l.wear.includes("headband")) mesh.loft([[0.0335, 0], [0.036, 0.0025], [0.0575, 0.0025], [0.06, 0]].map(([y, o]) => ({ p: [0, y + 0.004, -0.004], a: 0.0865 + o + (style === "short" ? 0.005 : 0), b: 0.1075 + o - (y - 0.03) * 0.12, c: team, e: [0.75, 0, 0] })), X, { M: 36, open: true });
    if (l.wear.includes("circlet")) {                               // the monkey king's gold band and his two long feathers
      const gold = [0.95, 0.55, 0.08];
      mesh.loft([0.04, 0.046, 0.054, 0.06].map((y, i) => ({ p: [0, y, -0.004], a: i % 3 ? 0.094 : 0.09, b: i % 3 ? 0.113 : 0.109, c: gold, g: 0.85 })), X, { M: 36, open: true });
      mesh.egg([0, 0.058, 0.108], AXES, [0.013, 0.016, 0.008], team, { e: [1.4, 0, 0], g: 0.8 });
      for (const s of [1, -1]) { mesh.egg([s * 0.026, 0.056, 0.106], AXES, [0.014, 0.009, 0.007], gold, { g: 0.85 });
        mesh.strand([[s * 0.05, 0.09, 0.055], [s * 0.075, 0.2, 0.05], [s * 0.11, 0.31, -0.02], [s * 0.14, 0.36, -0.15], [s * 0.15, 0.33, -0.27]], Z, 0.0115, 0.002, mix3([0.75, 0.2, 0.05], team, 0.25), { e: [0.18, 0, 0], flat: 0.35, M: 6 }); }
    }
  }

  // --- hands: x out of the back of it, y the way the arm points, z down from the thumb ----------------------
  function finger(mesh, pts, r, c) { mesh.strand(pts, Z, r, r * 0.78, c, { M: 7, g: 0.12, k: SKIN }); }
  const HANDS = {
    fist(mesh, c) {
      mesh.egg([0.002, 0.018, 0], AXES, [0.0225, 0.045, 0.04], c, { g: 0.12, N: 14, V: 10, k: SKIN });
      for (let i = 0; i < 4; i++) { const z = (i - 1.5) * 0.0195, l = [0.96, 1.04, 1, 0.9][i]; finger(mesh, [[0.016, 0.034, z], [0.0145, 0.063 * l, z], [-0.008, 0.073 * l, z], [-0.0245, 0.058, z], [-0.018, 0.036, z]], 0.0118 * (0.85 + 0.15 * l), scale(c, 0.97)); }
      finger(mesh, [[-0.006, 0.004, -0.036], [-0.027, 0.032, -0.036], [-0.0365, 0.054, -0.02], [-0.036, 0.061, 0.0]], 0.0122, c);
    },
    open(mesh, c) {
      mesh.egg([0, 0.022, 0.001], AXES, [0.0165, 0.046, 0.0385], c, { g: 0.12, N: 14, V: 10, k: SKIN });
      for (let i = 0; i < 4; i++) { const z = (i - 1.5) * 0.0192, l = [0.9, 1.02, 0.97, 0.78][i], q = (i - 1.5) * 0.0032; finger(mesh, [[0.003, 0.045, z], [0.004, 0.045 + 0.034 * l, z + q], [-0.0005, 0.045 + 0.058 * l, z + q * 1.7], [-0.0075, 0.045 + 0.076 * l, z + q * 2]], 0.0096, c); }
      finger(mesh, [[-0.004, 0.0, -0.028], [-0.011, 0.024, -0.047], [-0.014, 0.046, -0.054], [-0.014, 0.06, -0.053]], 0.0112, c);
    },
    claw(mesh, c) {                                                 // the tiger's
      mesh.egg([0, 0.02, 0], AXES, [0.018, 0.044, 0.038], c, { g: 0.12, N: 14, V: 10, k: SKIN });
      for (let i = 0; i < 4; i++) { const z = (i - 1.5) * 0.022, q = (i - 1.5) * 0.009; finger(mesh, [[0.004, 0.045, z * 0.85], [0.012, 0.074, z + q * 0.6], [-0.005, 0.089, z + q], [-0.025, 0.082, z + q]], 0.0102, c); }
      finger(mesh, [[-0.006, 0.0, -0.028], [-0.012, 0.028, -0.053], [-0.028, 0.05, -0.052], [-0.037, 0.053, -0.042]], 0.0115, c);
    },
    beak(mesh, c) {                                                 // the crane's, and the monkey's
      mesh.egg([0.002, 0.018, 0], AXES, [0.018, 0.042, 0.033], c, { g: 0.12, N: 14, V: 10, k: SKIN });
      for (let i = 0; i < 4; i++) { const z = (i - 1.5) * 0.0165; finger(mesh, [[0.006, 0.042, z], [0.001, 0.067, z * 0.8], [-0.018, 0.084, z * 0.5], [-0.042, 0.09, z * 0.28]], 0.0096, c); }
      finger(mesh, [[-0.008, 0.004, -0.028], [-0.024, 0.032, -0.03], [-0.036, 0.058, -0.016], [-0.044, 0.08, -0.006]], 0.011, c);
    },
    glove(mesh, c, { team, extra }) {
      const leather = scale(team, 0.8), e = [0.07, 0, 0];
      sculpt(mesh, 24, 18, (u, v) => { const a = u * 2 * PI, b = PI * (v - 0.5), y = sin(b), x = cos(a) * cos(b), z = sin(a) * cos(b), big = 1 + 0.16 * step(-0.2, 0.6, y); return [x * 0.061 * big - 0.007 * step(0.2, 0.9, y), 0.036 + y * 0.085, z * 0.064 * big]; }, () => ({ c: leather, e, g: 0.62 }));
      mesh.strand([[-0.016, 0.0, -0.052], [-0.03, 0.04, -0.07], [-0.04, 0.086, -0.052]], Z, 0.026, 0.021, leather, { e, g: 0.62, M: 10 });
      mesh.loft([[-0.095, 0.045], [-0.085, 0.052], [-0.05, 0.053], [-0.038, 0.047]].map(([y, r]) => ({ p: [0, y, 0], a: r, b: r, c: extra, g: 0.4, e: [0.05, 0, 0] })), X, { M: 18 });
      mesh.loft([-0.074, -0.064].map((y) => ({ p: [0, y, 0], a: 0.0545, b: 0.0545, c: team, e: [0.7, 0, 0] })), X, { M: 18, open: true });
    },
  };
  function hand(mesh, kind, o) {
    HANDS[kind](mesh, o.wrap && kind === "fist" ? o.extra : o.skin, o);
    if (o.wrap && kind !== "glove") for (let i = 0; i < 4; i++) mesh.loft([0, 0.0135].map((d) => ({ p: [0.001, -0.02 + i * 0.015 + d, 0], a: 0.0215 + i * 0.0007 + (d ? 0 : 0.0012), b: 0.031 + i * 0.0035, c: o.extra, g: 0.02, k: CLOTH })), X, { M: 14, open: true });
  }

  // --- feet: x outward, y up off the sole, z toward the toes ------------------------------------------
  const FOOT = [[-0.062, -0.011, 0.018, 0.02], [-0.045, -0.006, 0.03, 0.03], [-0.012, 0.004, 0.034, 0.039], [0.03, -0.001, 0.037, 0.034], [0.075, -0.012, 0.0435, 0.0235], [0.108, -0.0185, 0.0455, 0.0165], [0.126, -0.022, 0.04, 0.0125]];
  function foot(mesh, kind, { skin, team, black = [0.028, 0.028, 0.036] }) {
    const body = (more, c, g, k, e) => mesh.loft(FOOT.map(([z, y, a, b]) => ({ p: [z > 0.06 ? -0.003 : 0, y + more * 0.4, z], a: a + more, b: b + more * 0.8, c, g, k, e })), X, { M: 16 });
    if (kind === "bare") {
      body(0, skin, 0.12, SKIN);
      [[-0.03, 0.15, 0.0135, 0.027], [-0.0095, 0.1525, 0.0098, 0.023], [0.0075, 0.1475, 0.0092, 0.021], [0.0225, 0.1395, 0.0086, 0.019], [0.0355, 0.1295, 0.0082, 0.017]].forEach(([x, z, r, l]) => {
        mesh.egg([x, -0.0235, z - 0.008], AXES, [r, r * 0.92, l], skin, { g: 0.12, N: 10, V: 8, k: SKIN });
        mesh.egg([x, -0.0165 + r * 0.14, z + l * 0.42], AXES, [r * 0.62, r * 0.3, l * 0.28], mix3(skin, [0.9, 0.7, 0.62], 0.5), { g: 0.5, N: 6, V: 4 });
      });
      for (const s of [1, -1]) mesh.egg([s * 0.033, 0.034, -0.012], AXES, [0.011, 0.014, 0.014], skin, { g: 0.12, N: 8, V: 6, k: SKIN });       // the ankle bones
      return;
    }
    const toe = (c, g, more) => mesh.egg([-0.002, -0.0185, 0.124], AXES, [0.043 + more, 0.0165 + more, 0.04], c, { g, N: 16, V: 8 });
    const sole = (c, t = 0.008) => mesh.loft(FOOT.concat([[0.155, -0.024, 0.026, 0.01]]).map(([z, , a]) => ({ p: [0, -0.034, z], a: a + 0.0075, b: t, c, g: 0.1 })), X, { M: 16 });
    if (kind === "slipper") { body(0.004, black, 0.12, CLOTH); toe(black, 0.12, 0.003); sole([0.62, 0.62, 0.6]); mesh.loft([0.026, 0.036].map((y) => ({ p: [0, y, -0.008], a: 0.04, b: 0.044, c: [0.7, 0.7, 0.68], g: 0 })), X, { M: 16, open: true }); }
    else if (kind === "boot") {
      const c = scale(team, 0.5); body(0.005, c, 0.5, PLAIN); toe(c, 0.5, 0.004); sole([0.7, 0.7, 0.7], 0.01);
      mesh.loft([[0.0, 0.041], [0.06, 0.042], [0.12, 0.047], [0.17, 0.053], [0.178, 0.05]].map(([y, r], i) => ({ p: [0, y, -0.012 - y * 0.02], a: r, b: r, c: i > 2 ? [0.75, 0.75, 0.75] : c, g: 0.45, e: i === 3 ? [0.4, 0, 0] : undefined })), X, { M: 18, open: true });
      for (let i = 0; i < 6; i++) mesh.strand([[-0.016, 0.03 + i * 0.021, 0.03 - i * 0.004], [0, 0.035 + i * 0.021, 0.036 - i * 0.004], [0.016, 0.03 + i * 0.021, 0.03 - i * 0.004]], [0, 1, 0], 0.0028, 0.0028, [0.8, 0.8, 0.8], { M: 5 });
    } else {                                                        // tabi: the big toe on its own
      const c = kind === "tabi" ? [0.62, 0.62, 0.6] : black;
      body(0.004, c, 0.06, CLOTH); sole(kind === "tabi" ? [0.34, 0.25, 0.12] : [0.02, 0.02, 0.025], 0.006);
      mesh.egg([-0.0295, -0.02, 0.135], AXES, [0.0165, 0.0155, 0.033], c, { g: 0.06, N: 12, V: 8 }); mesh.egg([0.0135, -0.021, 0.126], AXES, [0.0275, 0.0145, 0.034], c, { g: 0.06, N: 14, V: 8 });
    }
  }

  MR.fightparts = { head, hand, foot, HANDS, SKIN, HAIR, step, hill };
})();

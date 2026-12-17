"use strict";
// Mars in the 3D chase: its dusty sky with a blue sunset, mesas and air plants beside the road,
// sandstorms and dust devils, running aliens for police and black cars, and the predators.
// Loaded after moon3d.js, whose colony and portal it shares.
(function () {
  const X = MR.chase3d;
  if (!X || !X.colony) return;
  const { at, add, scale, frame, UNIT, REGOLITH } = X;
  const { metal, glass, plain, lamp, sheet, hull, limb, box, rod, egg } = X.kit;
  const { KINDS, FOOT, PLANS, SIGNS, LAMPS, turned, chance, shader, QUAD_VS, HULL, HULL2, FRAME, RED, WARM } = X.colony;
  const { m4 } = MR.gl, { PREDATOR } = MR.chase;
  const R = X.Renderer.prototype;

  const SKY_FS = REGOLITH + `
    uniform mat4 u_inv; uniform vec3 u_eye; uniform vec3 u_ahead; uniform float u_time; uniform vec3 u_fog; uniform float u_fogd; uniform float u_storm;
    in vec2 v_ndc; out vec4 o;
    float h3(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
    float n1(float x) { float i = floor(x), f = fract(x); return mix(mh(vec2(i, 1.7)), mh(vec2(i + 1.0, 1.7)), f * f * (3.0 - 2.0 * f)); }
    // A line of mesas: flat tops, steep sides.
    float mesas(float az, float n, float high) {
      float v = n1(az * n);
      return high * (smoothstep(0.42, 0.5, v) * 0.55 + smoothstep(0.64, 0.7, v) * 0.45) + high * 0.12 * n1(az * n * 9.0);
    }
    void main() {
      vec4 a = u_inv * vec4(v_ndc, -1.0, 1.0), b = u_inv * vec4(v_ndc, 1.0, 1.0);
      vec3 dir = normalize(b.xyz / b.w - a.xyz / a.w), right = vec3(-u_ahead.z, 0.0, u_ahead.x);
      float e = dir.y;
      vec3 sand = vec3(0.3, 0.13, 0.062), c;
      vec3 sd = normalize(u_ahead + vec3(0.0, 0.17, 0.0) + right * 0.16);
      float off = acos(clamp(dot(dir, sd), -1.0, 1.0));
      if (e < 0.0) {
        float far = (u_eye.y + 0.3) / max(-e, 1e-4);
        vec2 p = u_eye.xz + dir.xz * far;
        c = mix(u_fog, martian(vec2(dot(p, right.xz), dot(p, u_ahead.xz)), vec2(0.0), far), exp(-far * u_fogd));
      } else {
        c = mix(sand, vec3(0.15, 0.055, 0.035), smoothstep(0.0, 0.2, e));
        c = mix(c, vec3(0.022, 0.011, 0.016), smoothstep(0.12, 0.62, e));
        // a few stars through the dust, and one blue one: home
        vec3 cell = floor(dir * 210.0);
        c += vec3(0.9, 0.8, 0.75) * step(0.9972, h3(cell + 400.0)) * smoothstep(0.5, 0.1, length(fract(dir * 210.0) - 0.5)) * smoothstep(0.22, 0.6, e);
        float home = acos(clamp(dot(dir, normalize(u_ahead + vec3(0.0, 0.46, 0.0) + right * 0.52)), -1.0, 1.0));
        c += vec3(0.35, 0.7, 1.6) * (smoothstep(0.004, 0.0015, home) * 2.0 + exp(-home * 130.0) * 0.6);
        // the sun goes down blue here, small and white in the dust
        c += vec3(0.1, 0.27, 0.6) * (exp(-off * off * 22.0) * 0.75 + exp(-off * 3.6) * 0.24);
        c += vec3(1.5, 1.8, 2.2) * smoothstep(0.024, 0.02, off);
        // Phobos, a lump of rock, and little Deimos
        vec3 md = normalize(u_ahead + vec3(0.0, 0.33, 0.0) - right * 0.3), mr = normalize(cross(md, vec3(0.0, 1.0, 0.0)));
        vec2 q = vec2(dot(dir, mr), dot(dir, cross(mr, md))) / 0.043;
        if (dot(dir, md) > 0.0) {
          float ang = atan(q.y, q.x), edge = 1.0 + 0.12 * sin(ang * 2.0 + 0.6) + 0.06 * sin(ang * 5.0), l = length(q * vec2(0.82, 1.0)) / edge;
          if (l < 1.0) {
            vec3 n = normalize(vec3(q + crater(q * 3.0, 1.3, 0.2) * 0.35, sqrt(max(0.05, 1.0 - l * l))));
            c = mix(c, vec3(0.5, 0.4, 0.34) * (0.1 + 1.1 * max(0.0, dot(n, normalize(vec3(0.75, -0.2, 0.5))))), smoothstep(1.0, 0.93, l));
          }
        }
        float small = acos(clamp(dot(dir, normalize(u_ahead + vec3(0.0, 0.5, 0.0) - right * 0.08)), -1.0, 1.0));
        c = mix(c, vec3(0.75, 0.62, 0.52), smoothstep(0.0085, 0.0065, small));
        // Olympus: a volcano so wide that it fills the horizon; then two lines of mesas before it
        float az = atan(dot(dir, right), dot(dir, u_ahead)), w = abs(az + 0.52);
        float olympus = min(0.15, 0.185 * pow(max(0.0, 1.0 - w / 0.62), 1.25)) + 0.003 * n1(az * 60.0);
        if (w < 0.12) olympus -= 0.006 * smoothstep(0.12, 0.08, w);
        if (e < olympus) c = mix(c, vec3(0.13, 0.05, 0.034) + sand * smoothstep(0.1, 0.0, e) * 0.45, 0.8);
        float far_ = mesas(az + 9.0, 6.0, 0.05), near = mesas(az + 4.0, 9.0, 0.038);
        if (e < far_) c = mix(vec3(0.17, 0.066, 0.035), sand * 0.8, smoothstep(0.05, 0.0, e)) * (0.88 + 0.12 * step(0.5, fract(e * 160.0)));
        if (e < near) {
          c = vec3(0.1, 0.034, 0.018) * (0.8 + 0.3 * step(0.45, fract(e * 190.0)));
          float lamp_ = step(0.93, mh(floor(vec2(az * 130.0, e * 190.0)))) * smoothstep(0.4, 0.2, length(fract(vec2(az * 130.0, e * 190.0)) - 0.5));
          c += vec3(1.3, 0.8, 0.35) * lamp_ * step(e, 0.02);      // (towns at their feet)
        }
        c = mix(c, sand, exp(-e * 60.0) * 0.5);
      }
      // the storm: sand streaming across everything
      float blown = 0.6 + 0.5 * mnoise(vec2(atan(dir.x, dir.z) * 7.0 + u_time * 2.2, e * 9.0)) + 0.25 * mnoise(vec2(atan(dir.x, dir.z) * 22.0 + u_time * 5.0, e * 40.0));
      c = mix(c, u_fog * blown * 1.25, u_storm * (e < 0.0 ? 0.35 : 0.93 - 0.25 * smoothstep(0.2, 0.9, e)));
      o = vec4(c, 1.0);
    }`;

  // --- what stands beside the road -----------------------------------------------------------------------
  const ROCK = [plain([0.3, 0.1, 0.045], 0.9), plain([0.38, 0.16, 0.08], 0.9), plain([0.22, 0.065, 0.03], 0.9), plain([0.42, 0.2, 0.1], 0.9)];
  // A mesa, in bands of rock, its sides cut by gullies.
  function mesa(B) {
    const N = 26, prof = [[-0.4, 1.5], [0.05, 1.28], [0.3, 1.0], [0.36, 0.93], [0.62, 0.89], [0.66, 0.82], [0.92, 0.79], [0.96, 0.72], [1.2, 0.69], [1.24, 0.6], [1.25, 0.01]], P = [];
    for (let i = 0; i <= N; i++) {
      const k = i % N, a = (k / N) * Math.PI * 2, cut = 0.82 + 0.16 * Math.sin(a * 3 + 1) + 0.2 * chance(k, 3);
      P.push(prof.map(([y, r], j) => [Math.cos(a) * r * (j > 9 ? 1 : cut), y + (j > 2 ? 0.05 * chance(k, j) : 0), Math.sin(a) * r * (j > 9 ? 1 : cut) * 0.85]));
    }
    sheet(B, P, (i, j) => ROCK[j < 2 ? 2 : j % 4]);
  }
  // A plant that makes air: a great cooling cone, pipes, a furnace's glow at its top.
  function plant(B) {
    turned(B, [0, 0, 0], [[-0.6, 1.7], [0.2, 1.65], [1.2, 1.2], [2.6, 0.86], [3.6, 0.82], [4.3, 0.98]], HULL2, 26);
    turned(B, [0, 0, 0], [[4.3, 0.98], [4.28, 0.86], [3.9, 0.7], [3.9, 0.01]], lamp([0.9, 0.3, 0.07]), 26);
    for (const [y, r] of [[0.6, 1.5], [1.9, 1.02], [3.1, 0.845]]) turned(B, [0, 0, 0], [[y, r], [y + 0.09, r - 0.01]], lamp([2.2, 0.7, 0.16]), 26);
    for (let k = 0; k < 6; k++) {
      const a = k * Math.PI / 3, p = (r, y) => [Math.cos(a) * r, y, Math.sin(a) * r];
      limb(B, [[...p(1.5, 0.1), 0.09], [...p(1.75, 0.9), 0.09], [...p(1.35, 1.9), 0.08], [...p(0.98, 2.9), 0.07]], FRAME, { N: 4, M: 8 });
    }
    hull(B, [{ z: 1.6, y: 0.3, h: 0.9, w: 1.2, n: 5 }, { z: 2.7, y: 0.3, h: 0.9, w: 1.2, n: 5 }], HULL, { N: 4, M: 16 });
    for (const x of [-0.36, 0, 0.36]) box(B, x, 0.42, 2.71, 0.2, 0.24, 0.02, lamp(scale(WARM, 0.9)));
    rod(B, [0.9, 4.2, 0], [0.9, 5.2, 0], 0.02, FRAME, 4); egg(B, 0.9, 5.22, 0, 0.06, RED, 1, 6);
  }
  KINDS.push(["mesa", 0, mesa, 3.6, 7.5], ["plant", 2, plant, 0.95, 1.4]);
  FOOT.mesa = 1.5; FOOT.plant = 2.2;
  PLANS.mars = ["mesa", "dome", "habitat", "plant", "mesa", "solar", "garden", "mesa", "rocket", "dome", "mesa", "tower", "habitat"];
  SIGNS.mars = ["MARS CITY", [2.6, 0.75, 0.16], [2.4, 1.7, 1.2]];
  LAMPS.mars = [0.85, 0.5, 0.26];

  // --- the aliens, and the predators: all on foot, running -----------------------------------------------------
  // Each is a body (from its hips up), a head, and six bones' models, put together anew every frame.
  const BONE = { thigh: 0.44, shin: 0.46, arm: 0.33, hand: 0.36 };
  const EYE = glass([0.004, 0.006, 0.006], 0.04), PLATE = metal([0.24, 0.22, 0.2], 0.3), BLADE = metal([0.75, 0.78, 0.82], 0.1), QUILL = plain([0.025, 0.02, 0.018], 0.5);
  const KINDRED = {
    alien: { k: 1.0, lean: 0.62, skin: plain([0.2, 0.46, 0.1], 0.32), dark: plain([0.07, 0.2, 0.05], 0.4), spots: [0.5, 2.4, 0.5], thin: 1, glow: [0.25, 1.6, 0.4] },
    brute: { k: 1.28, lean: 0.75, skin: plain([0.24, 0.07, 0.32], 0.3), dark: plain([0.09, 0.025, 0.13], 0.4), spots: [2.4, 0.5, 1.7], thin: 1.45, glow: [1.2, 0.25, 1.5] },
    predator: { k: 1.1, lean: 0.5, skin: plain([0.2, 0.15, 0.075], 0.5), dark: plain([0.09, 0.06, 0.03], 0.5), spots: [2.6, 0.5, 0.12], thin: 1.35, glow: [1.6, 0.3, 0.1] },
  };
  function body(B, name) {
    const { skin, dark, spots, thin: w } = KINDRED[name], hunter = name === "predator";
    limb(B, [[0, -0.08, 0, 0.1 * w, 0.09], [0, 0.06, 0, 0.115 * w, 0.095], [0, 0.22, 0.01, 0.095 * w, 0.085], [0, 0.4, 0.015, 0.16 * w, 0.125], [0, 0.54, 0, 0.17 * w, 0.115], [0, 0.63, 0, 0.07 * w, 0.065], [0, 0.72, 0.02, 0.05 * w, 0.05]], skin, { N: 6, M: 18 });
    for (const s of [-1, 1]) {
      egg(B, s * 0.19 * w, 0.54, 0, 0.075 * w ** 0.6, hunter ? PLATE : skin, 0.95, 12);
      for (let i = 0; i < 4; i++) limb(B, [[s * 0.02, 0.27 + i * 0.065, 0.115, 0.012], [s * 0.09 * w, 0.3 + i * 0.065, 0.1, 0.014], [s * 0.145 * w, 0.33 + i * 0.06, 0.02, 0.008]], dark, { N: 4, M: 6 });     // ribs
    }
    if (KINDRED[name].tame) return;
    for (let i = 0; i < 7; i++) {                                                         // its spine: spikes, lights between them
      const y = 0.06 + i * 0.085, z = -0.09 - 0.035 * Math.sin(i / 6 * Math.PI);
      if (!hunter) limb(B, [[0, y, z, 0.022, 0.03], [0, y + 0.04, z - 0.07, 0.006]], dark, { N: 2, M: 6 });
      egg(B, 0, y + 0.04, z - 0.005, 0.014, lamp(spots), 1, 6);
    }
    if (hunter) {
      limb(B, [[0, 0.36, 0.03, 0.2, 0.125], [0, 0.46, 0.035, 0.235, 0.135], [0, 0.56, 0.02, 0.22, 0.115]], PLATE, { N: 4, M: 18 });
      limb(B, [[0, -0.1, 0, 0.15, 0.11], [0, 0.0, 0, 0.165, 0.12], [0, 0.06, 0, 0.15, 0.11]], PLATE, { N: 3, M: 16 });
      rod(B, [0.16, 0.6, -0.1], [0.16, 0.68, 0.14], 0.035, PLATE, 10); egg(B, 0.16, 0.685, 0.15, 0.02, lamp([0.6, 1.4, 3]), 1, 8);      // the gun on its shoulder
    } else limb(B, [[0, -0.02, -0.05, 0.07 * w, 0.07], [0, 0.02, -0.28, 0.05 * w], [0, 0.16, -0.5, 0.035 * w], [0, 0.4, -0.66, 0.02], [0, 0.62, -0.66, 0.004]], (f) => (f > 0.6 ? dark : skin), { N: 6, M: 10 });      // a tail
  }
  function head(B, name) {
    const { skin, dark, spots } = KINDRED[name];
    if (KINDRED[name].head) return KINDRED[name].head(B);
    if (name === "predator") {
      egg(B, 0, 0.09, 0, 0.125, skin, 1.15, 16);                                             // a smooth mask with a ridge, two lit slits
      hull(B, [{ z: 0.0, y: 0.08, h: 0.27, w: 0.24 }, { z: 0.09, y: 0.07, h: 0.24, w: 0.21 }, { z: 0.15, y: 0.045, h: 0.14, w: 0.11 }], PLATE, { N: 8, M: 18 });
      limb(B, [[0, 0.21, 0.02, 0.02], [0, 0.15, 0.125, 0.018], [0, 0.02, 0.155, 0.012]], BLADE, { N: 4, M: 8 });
      for (const s of [-1, 1]) { box(B, s * 0.052, 0.095, 0.127, 0.052, 0.016, 0.02, lamp([2.6, 1.1, 0.12])); limb(B, [[s * 0.03, -0.03, 0.13, 0.014], [s * 0.06, -0.08, 0.16, 0.011], [s * 0.035, -0.11, 0.18, 0.003]], skin, { N: 4, M: 6 }); }
      for (let i = 0; i < 13; i++) {                                                          // quills, swept back
        const a = (i / 12 - 0.5) * 3.8, x = Math.sin(a), y = Math.cos(a);
        limb(B, [[x * 0.1, 0.1 + y * 0.09, -0.03, 0.02], [x * 0.17, 0.1 + y * 0.13, -0.16, 0.02], [x * 0.22, 0.02 + y * 0.09, -0.32, 0.015], [x * 0.24, -0.06 + y * 0.07, -0.46 - 0.06 * chance(i), 0.005]], QUILL, { N: 4, M: 7 });
      }
      return;
    }
    const brute = name === "brute";
    hull(B, [{ z: -0.34, y: 0.2, h: 0.05, w: 0.05 }, { z: -0.22, y: 0.17, h: 0.2, w: 0.2 }, { z: -0.05, y: 0.12, h: 0.31, w: 0.29 }, { z: 0.08, y: 0.07, h: 0.27, w: 0.25 }, { z: 0.17, y: 0.0, h: 0.13, w: 0.14 }, { z: 0.2, y: -0.02, h: 0.06, w: 0.08 }], skin, { N: 18, M: 24 });
    hull(B, [{ z: 0.0, y: -0.07, h: 0.05, w: 0.14 }, { z: 0.12, y: -0.09, h: 0.04, w: 0.11 }, { z: 0.185, y: -0.085, h: 0.02, w: 0.05 }], dark, { N: 6, M: 12 });      // the jaw, open
    for (const s of [-1, 1]) {
      egg(B, s * 0.088, 0.1, 0.095, 0.058, EYE, 1.2, 14);
      egg(B, s * 0.095, 0.11, 0.145, 0.011, lamp(spots), 1, 6);
      for (let i = 0; i < 4; i++) limb(B, [[s * (0.012 + i * 0.014), -0.045, 0.2 - i * 0.012, 0.007], [s * (0.012 + i * 0.013), -0.08, 0.205 - i * 0.012, 0.001]], BLADE, { N: 2, M: 5 });
      if (brute) limb(B, [[s * 0.1, 0.2, -0.04, 0.035], [s * 0.2, 0.3, -0.1, 0.028], [s * 0.21, 0.42, 0.0, 0.005]], dark, { N: 5, M: 8 });      // horns
      else { rod(B, [s * 0.05, 0.25, -0.05], [s * 0.1, 0.4, -0.12], 0.007, dark, 5); egg(B, s * 0.1, 0.405, -0.12, 0.018, lamp(spots), 1, 8); }
    }
  }
  // The bones hang from their joint, down (-y); their fronts look along z.
  const LIMBS = {
    thigh: (B, { skin, thin: w }) => limb(B, [[0, 0.05, 0, 0.06 * w], [0, -0.1, 0.01, 0.083 * w], [0, -0.3, 0.005, 0.06 * w], [0, -BONE.thigh, 0, 0.045 * w]], skin, { N: 5 }),
    shin: (B, { skin, dark, thin: w }, name) => {
      limb(B, [[0, 0.02, 0.005, 0.046 * w], [0, -0.13, -0.018, 0.053 * w], [0, -0.33, 0, 0.03 * w], [0, -BONE.shin, 0, 0.028 * w]], skin, { N: 5 });
      if (name === "predator") limb(B, [[0, 0.04, 0.03, 0.06], [0, -0.14, 0.02, 0.072], [0, -0.32, 0.005, 0.045]], PLATE, { N: 4, M: 14 });
      for (const x of [-1, 0, 1]) limb(B, [[0, -BONE.shin + 0.02, -0.01, 0.03 * w], [x * 0.035, -BONE.shin - 0.01, 0.1, 0.02 * w], [x * 0.06, -BONE.shin - 0.035, 0.2, 0.004]], dark, { N: 4, M: 8 });      // clawed toes
    },
    arm: (B, { skin, thin: w }) => limb(B, [[0, 0.03, 0, 0.045 * w], [0, -0.1, 0.005, 0.054 * w], [0, -0.25, 0, 0.038 * w], [0, -BONE.arm, 0, 0.034 * w]], skin, { N: 4 }),
    hand: (B, { skin, dark, thin: w }, name) => {
      limb(B, [[0, 0.02, 0, 0.034 * w], [0, -0.1, 0.005, 0.04 * w], [0, -0.28, 0, 0.022 * w], [0, -BONE.hand, 0, 0.03 * w]], skin, { N: 4 });
      for (const x of [-1, -0.3, 0.4, 1]) limb(B, [[x * 0.02, -BONE.hand + 0.01, 0, 0.012 * w], [x * 0.045, -BONE.hand - 0.08, 0.03, 0.011 * w], [x * 0.05, -BONE.hand - 0.15, -0.015, 0.002]], dark, { N: 4, M: 6 });      // long fingers
      if (name !== "predator") return;
      limb(B, [[0, -0.06, 0, 0.058], [0, -0.17, 0, 0.06], [0, -0.28, 0, 0.046]], PLATE, { N: 3, M: 14 });
      for (const x of [-0.02, 0.02]) rod(B, [x, -0.2, 0.05], [x, -0.72, 0.07], 0.012, BLADE, 5, 0.002);      // wrist blades
    },
  };

  const before = R.make_models;
  R.make_models = function () {
    before.call(this);
    this.mars_sky = shader(this.gl, QUAD_VS, SKY_FS);
    for (const name of Object.keys(KINDRED)) {
      this.model(`${name} body`, (B) => body(B, name)); this.model(`${name} head`, (B) => head(B, name));
      for (const k of Object.keys(LIMBS)) this.model(`${name} ${k}`, (B) => LIMBS[k](B, KINDRED[name], name));
    }
    this.standing = [];
  };

  // Two bones from a to c (or as near as they reach), l1 and l2 long, their joint towards way; each hangs down its own -y.
  function two_bones(F, a, c, l1, l2, way, put) {
    let d = add(c, scale(a, -1)), l = Math.hypot(...d);
    d = scale(d, 1 / l); l = Math.min(l, (l1 + l2) * 0.995);
    const along = (l1 * l1 - l2 * l2 + l * l) / (2 * l), out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    let w = add(way, scale(d, -dot3(way, d))); w = scale(w, 1 / (Math.hypot(...w) || 1));
    const j = add(a, add(scale(d, along), scale(w, out))), end = add(a, scale(d, l));
    [[a, j], [j, end]].forEach(([p, q], i) => {
      const e = add(p, scale(q, -1)), u = scale(e, 1 / Math.hypot(...e));
      let f = add(F.f, scale(u, -dot3(F.f, u)));
      if (Math.hypot(...f) < 0.2) f = add(F.u, scale(u, -dot3(F.u, u)));
      f = scale(f, 1 / Math.hypot(...f));
      put(i, { o: p, u, f, r: cross3(f, u) });
    });
  }
  X.colony.two_bones = two_bones; X.colony.KINDRED = KINDRED;
  // One of them, at F, running: step how far its stride is along (1: a left and a right), down when it is dead.
  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  R.build_runner = function (F, name, step, { on = 1, dead = false, limp = 0, lean = 0, reach = 0 } = {}) {
    const K = KINDRED[name], k = K.k, floor = F.o[1], turn = step * Math.PI * 2;
    const put = (part, G, side = 1) => this.stand(this.model(`${name} ${part}`), G, { k, side, on, floor: dead ? floor - 9 : floor });
    const G = dead ? frame(at(F, 0, 0.14 * k, 0), F.f, { pitch: -1.45 }) : frame(at(F, 0, (0.8 + 0.055 * Math.cos(turn * 2) - 0.1 * limp) * k, -0.12 * k), F.f, { pitch: -K.lean, roll: lean });
    put("body", G);
    const neck = at(G, 0, 0.74 * k, 0.03 * k);
    put("head", dead ? { ...G, o: neck } : frame(neck, F.f, { pitch: -0.12 + 0.05 * Math.sin(turn * 2) - 0.6 * limp, roll: lean + 0.5 * limp * Math.sin(this.time * 20) }));
    const pair = (a, c, names, way, side) => two_bones(F, a, c, BONE[names[0]] * k, BONE[names[1]] * k, way, (i, G_) => put(names[i], G_, side));
    for (const s of [-1, 1]) {
      const p = (((step + (s > 0 ? 0.5 : 0)) % 1) + 1) % 1, hip = at(G, s * 0.1 * k * K.thin ** 0.5, -0.02 * k, 0), shoulder = at(G, s * 0.2 * k * K.thin, 0.54 * k, 0);
      if (dead) {
        pair(hip, at(F, s * 0.32 * k, 0.08, -0.75 * k), ["thigh", "shin"], F.r, s); pair(shoulder, at(F, s * 0.62 * k, 0.06, (0.55 + s * 0.25) * k), ["arm", "hand"], F.u, s);
        continue;
      }
      const down = p < 0.42, q = down ? p / 0.42 : (p - 0.42) / 0.58;
      const z = down ? 0.5 - 1.0 * q : -0.5 + 1.0 * (q * q * (3 - 2 * q)), y = down ? 0.05 : 0.05 + 0.42 * Math.sin(q * Math.PI) ** 0.8 * (1 - 0.35 * q);
      pair(hip, at(F, s * 0.1 * k, y * k, (z * (1 - 0.6 * limp) - 0.05) * k), ["thigh", "shin"], add(F.f, scale(F.u, 0.3)), s);
      const swing = Math.sin(turn + (s > 0 ? 0 : Math.PI));
      pair(shoulder, at(F, s * (0.3 + 0.04 * swing) * k * K.thin ** 0.5, (0.98 + 0.16 * swing + 0.25 * reach) * k, (0.52 + 0.3 * swing * (1 - reach) + 0.25 * reach) * k), ["arm", "hand"], add(scale(F.u, -1), scale(F.r, s * 0.6)), s);
    }
    return neck;
  };
  // (how far along its stride: by the way it has gone, a stride for so many road units)
  const stride = (v) => (v.y * UNIT) / 3.3;

  const car_model = R.car_model;
  R.car_model = function (g, v, F, W, L, paint_, kind, flash, burnt = false) {
    if (this.world !== "mars" || (kind !== "police" && kind !== "federal")) return car_model.call(this, g, v, F, W, L, paint_, kind, flash, burnt);
    const name = kind === "police" ? "alien" : "brute", K = KINDRED[name];
    if (burnt) { this.build_runner(F, name, 0, { dead: true, on: 0.4 }); return; }
    const warn = v.state === "warn", side = Math.max(-0.4, Math.min(0.4, (v.vx || 0) * 0.12));
    const neck = this.build_runner(F, name, stride(v), { limp: v.stunned > 0 ? 1 : 0, lean: side, reach: warn || v.state === "lunge" ? 1 : 0 });
    this.shadow(at(F, 0, 0.01, 0), F, 0.8 * K.k, 1.3 * K.k, 0.6);
    this.glow_quad(at(F, 0, 0.015, 0), F, 1.2 * K.k, 1.9 * K.k, K.glow, 0.3);
    if (warn && Math.floor(g.t * 12) % 2) this.dot(add(neck, [0, 0.1, 0]), [4, 0.4, 0.2], 0.9, 0.7);      // about to spring
  };
  const signs = R.hunter_signs;
  R.hunter_signs = function (g, v, F, Wd, L) {
    const alien = this.world === "mars" && (v.kind === "police" || v.kind === "federal");
    signs.call(this, g, alien && v.state === "warn" ? Object.create(v, { state: { value: "" } }) : v, F, Wd, L);
  };

  R.build_predator = function (g, v) {
    const base = this.P(g, v.x, v.y), F = frame(base, scale(this.forward(g, v.y), -1)), t = g.t;
    if (v.wrecked) {
      this.build_runner(F, "predator", 0, { dead: true });
      this.dot(at(F, 0, 0.3, 0), [0.4, 2.2, 0.3], 0.9, 0.4);                                  // (it bleeds green)
      return;
    }
    const far = Math.abs(v.y - g.y), seen = Math.max(0, Math.min(1, (PREDATOR.seen + 4 - far) / 5));
    const leap = v.locked ? Math.sin(Math.max(0, Math.min(1, (PREDATOR.locks - far) / PREDATOR.locks)) * Math.PI) : 0, H = { ...F, o: at(F, 0, leap * 0.3, 0) };
    if (!v.cloaked) {
      this.shadow(add(base, [0, 0.008, 0]), F, 1.0, 1.5, 0.7);
      const neck = this.build_runner(H, "predator", -stride(v), { reach: leap, lean: Math.max(-0.3, Math.min(0.3, (v.to_x - v.x) * -0.3)) });
      for (const s of [-1, 1]) this.dot(add(neck, add(scale(F.f, 0.17), add(scale(F.r, s * 0.057), [0, 0.1, 0]))), [2.2, 0.8, 0.1], 0.13, 0.6);
      this.glow_quad(at(F, 0, 0.015, 0), F, 1.3, 2.2, KINDRED.predator.glow, 0.4);
    }
    // unseen: a shimmer in the air where it is, breaking up as it shows itself
    if (seen < 1 || v.cloaked) for (let i = 0; i < 34; i++) {
      const a = chance(i, 2) * Math.PI * 2 + t, y = 0.2 + 1.25 * chance(i, 5), wide = 0.16 + 0.26 * Math.sin(Math.min(1, y / 1.45) * Math.PI);
      const k = 0.5 + 0.5 * Math.sin(t * (6 + 5 * chance(i, 7)) + i);
      this.dot(at(H, Math.cos(a) * wide, y, Math.sin(a) * 0.2), [0.7, 1.5, 2.0], 0.2 + 0.12 * k, 0.55 * k * (v.cloaked ? 1 : 1 - seen));
    }
    if (v.cloaked) for (const s of [-1, 1]) this.dot(at(H, s * 0.06, 1.4, 0.24), [2.4, 0.9, 0.1], 0.28, 0.35 + 0.35 * Math.sin(t * 7));
  };
  // --- each frame -------------------------------------------------------------------------------------------
  R.draw_mars_sky = function (vp, eye, fog, fogd, t, storm) {
    const gl = this.gl, u = this.mars_sky.u, f = (this.leg && this.leg.f) || [0, 0, -1];
    gl.useProgram(this.mars_sky.p);
    gl.uniformMatrix4fv(u.u_inv, false, m4.invert(vp));
    gl.uniform3fv(u.u_eye, eye); gl.uniform3fv(u.u_ahead, f); gl.uniform3fv(u.u_fog, fog);
    gl.uniform1f(u.u_fogd, fogd); gl.uniform1f(u.u_time, t); gl.uniform1f(u.u_storm, storm);
    gl.depthMask(false);
    gl.bindVertexArray(this.skyquad);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.depthMask(true);
  };

  R.build_mars = function (g) {
    const t = this.time, eye = this.eye;
    // sand in the air, a little always, streaming in a storm
    const n = 14 + Math.round(130 * g.storm), f = this.forward(g, g.y), r = [-f[2], 0, f[0]], speed = 5 + 16 * g.storm;
    for (let i = 0; i < n; i++) {
      const d = 2.5 + 22 * chance(i, 1), x = ((chance(i, 2) * 40 + t * speed * (0.7 + 0.6 * chance(i, 3))) % 40) - 20, y = 0.1 + 4.2 * chance(i, 4) ** 1.5 + 0.2 * Math.sin(t * 3 + i);
      const p = add(eye, add(scale(f, d), scale(r, x)));
      for (let k = 0; k < (g.storm > 0.2 ? 5 : 1); k++) this.dot([p[0] - r[0] * k * 0.045, y, p[2] - r[2] * k * 0.045], [0.95, 0.45, 0.2], 0.09 + 0.05 * chance(i, 6), (0.2 + 0.1 * g.storm) * (1 - k * 0.18));
    }
    for (const d of g.devils) this.build_devil(g, d);
  };
  // A dust devil: a whirling funnel of sand, dark at its foot.
  R.build_devil = function (g, d) {
    if (this.range && (d.y < this.range[0] || d.y > this.range[1])) return;
    const base = this.P(g, d.x, d.y, 0), F = frame(base, this.forward(g, d.y)), t = this.time;
    this.shadow(add(base, [0, 0.01, 0]), F, 1.7, 1.7, 0.75);
    this.glow_quad(at(F, 0, 0.02, 0), F, 2.6, 2.6, [0.9, 0.4, 0.16], 0.4);
    for (let i = 0; i < 130; i++) {
      const s = (chance(i, 1) + t * (0.12 + 0.1 * chance(i, 2))) % 1, a = i * 2.4 + t * (9 - 5 * s), wide = 0.16 + 1.15 * s ** 1.5, h = s * 5.4;
      const bend = 0.35 * Math.sin(t * 1.4 + s * 3) * s;
      this.dot(at(F, Math.cos(a) * wide + bend, h + 0.05, Math.sin(a) * wide), i % 5 ? [0.8, 0.36, 0.15] : [1.2, 0.65, 0.32], 0.34 + 0.5 * s, 0.5 * (1 - s * 0.75));
    }
  };
})();

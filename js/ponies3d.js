"use strict";
// Ponyland in the 3D chase: the one stage by day. A very blue sky, green hills, rainbows over the road,
// and ponies: for the cars, for the police, pulling the wagons, grazing in the meadows.
// Loaded after mars3d.js; it shares the colony's way of placing things, and the portal.
(function () {
  const X = MR.chase3d;
  if (!X || !X.colony || !X.colony.two_bones) return;
  const { at, add, scale, frame, ZERO, UNIT, LANE_W, REGOLITH, SPAN, WIDE, moon_hill } = X;
  const { coat, metal, plain, lamp, sheet, box, rod } = X.kit;
  // (how finely the round things are made: 1, or less for a pony seen from afar)
  let fine = 1;
  const some = (n, least) => Math.max(least, Math.round(n * fine));
  const hull = (B, keys, m, { N = 16, M = 20, ...o } = {}) => X.kit.hull(B, keys, m, { ...o, N: some(N, 4), M: some(M, 7) });
  const limb = (B, pts, m, { N = 5, M = 12 } = {}) => X.kit.limb(B, pts, m, { N: some(N, 2), M: some(M, 5) });
  const egg = (B, x, y, z, r, m, sy = 1, N = 10) => X.kit.egg(B, x, y, z, r, m, sy, some(N, 5));
  const { KINDS, FOOT, PLANS, SIGNS, LAMPS, turned, chance, shader, QUAD_VS, two_bones } = X.colony;
  const { m4 } = MR.gl, { LANES } = MR.chase;
  const R = X.Renderer.prototype;
  const RAINBOW = [[0.95, 0.1, 0.12], [1.0, 0.45, 0.05], [1.0, 0.85, 0.1], [0.15, 0.75, 0.2], [0.1, 0.4, 1.0], [0.55, 0.2, 0.9]];

  const SKY_FS = REGOLITH + `
    uniform mat4 u_inv; uniform vec3 u_eye; uniform vec3 u_ahead; uniform float u_time; uniform vec3 u_fog; uniform float u_fogd;
    in vec2 v_ndc; out vec4 o;
    float puffs(vec2 p) { return mnoise(p) * 0.5 + mnoise(p * 2.1 + 7.0) * 0.27 + mnoise(p * 4.3 + 3.0) * 0.15 + mnoise(p * 8.9) * 0.08; }
    vec3 bow(float b) { return b < 1.0 ? vec3(0.55, 0.2, 0.95) : b < 2.0 ? vec3(0.1, 0.35, 1.0) : b < 3.0 ? vec3(0.1, 0.8, 0.2) : b < 4.0 ? vec3(1.0, 0.95, 0.1) : b < 5.0 ? vec3(1.0, 0.5, 0.05) : vec3(1.0, 0.08, 0.1); }
    void main() {
      vec4 a = u_inv * vec4(v_ndc, -1.0, 1.0), b = u_inv * vec4(v_ndc, 1.0, 1.0);
      vec3 dir = normalize(b.xyz / b.w - a.xyz / a.w), right = vec3(-u_ahead.z, 0.0, u_ahead.x);
      float e = dir.y, az = atan(dot(dir, right), dot(dir, u_ahead));
      vec3 c;
      if (e < 0.0) {
        float far = (u_eye.y + 0.3) / max(-e, 1e-4);
        vec2 p = u_eye.xz + dir.xz * far;
        c = mix(u_fog, meadow(vec2(dot(p, right.xz), dot(p, u_ahead.xz)), vec2(0.0), far, u_time), exp(-far * u_fogd));
      } else {
        // blue, very blue
        c = mix(vec3(0.16, 0.42, 0.85), vec3(0.008, 0.15, 0.78), smoothstep(0.0, 0.15, e));
        c = mix(c, vec3(0.0, 0.055, 0.55), smoothstep(0.12, 0.6, e));
        vec3 sd = normalize(u_ahead * 0.8 - right * 0.62 + vec3(0.0, 0.5, 0.0));
        float off = acos(clamp(dot(dir, sd), -1.0, 1.0));
        c += vec3(1.0, 0.85, 0.5) * (exp(-off * off * 90.0) * 0.8 + exp(-off * 5.0) * 0.12);
        c = mix(c, vec3(2.6, 2.4, 1.8), smoothstep(0.052, 0.046, off));
        // the great rainbow, behind the clouds
        float r = acos(clamp(dot(dir, normalize(u_ahead + right * 0.22 - vec3(0.0, 0.12, 0.0))), -1.0, 1.0)), band = (r - 0.46) / 0.0125;
        if (band > 0.0 && band < 6.0) c = mix(c, mix(bow(band), bow(min(band + 0.5, 5.9)), 0.5), 0.62 * smoothstep(0.0, 0.5, band) * smoothstep(6.0, 5.5, band));
        // round white clouds, flat below, going by slowly
        for (int i = 0; i < 2; i++) {
          float k = float(i), high = 0.12 + 0.17 * k, w = 0.36 + 0.16 * k;
          vec2 q = vec2(az + u_time * (0.004 + 0.003 * k) + 3.7 * k, 0.0);
          float cell = floor(q.x / w), x = fract(q.x / w) - 0.5, size = mh(vec2(cell, k + 2.0));
          if (size < 0.35) continue;
          float y = (e - high - 0.05 * mh(vec2(cell, k + 9.0))) / (0.034 + 0.05 * size), side = x / 0.4;
          float lump = puffs(vec2(q.x * 26.0, e * 30.0 + k * 5.0)), top = (1.0 - side * side) * (0.55 + 0.9 * lump);
          float in_ = smoothstep(0.0, 0.14, top - y) * smoothstep(-0.28, 0.02, y + lump * 0.2) * smoothstep(1.0, 0.72, abs(side) + lump * 0.15);
          vec3 white = mix(vec3(0.62, 0.76, 0.98), vec3(1.12, 1.1, 1.08), smoothstep(-0.1, 0.75, y + lump * 0.5 - 0.15));
          c = mix(c, white, in_ * 0.96);
        }
        // hills, one behind another
        float h2 = 0.05 + 0.022 * sin(az * 4.0 + 0.7) + 0.012 * sin(az * 9.0), h1 = 0.026 + 0.016 * sin(az * 6.0 + 2.0) + 0.007 * sin(az * 15.0);
        if (e < h2) c = mix(vec3(0.2, 0.5, 0.42), vec3(0.4, 0.68, 0.82), 0.45 - e * 3.0);
        if (e < h1) c = mix(vec3(0.16, 0.46, 0.1), vec3(0.36, 0.64, 0.35), 0.4) * (0.85 + 0.3 * mnoise(vec2(az * 60.0, e * 160.0)));
        c = mix(c, u_fog, exp(-e * 90.0) * 0.5);
      }
      o = vec4(c, 1.0);
    }`;

  // --- the ponies ----------------------------------------------------------------------------------------------
  // Small and round, with a big mane. Their coat is whatever paint they are given; built standing with
  // the middle of the body at the origin, looking along z. Head and neck turn at the shoulder; legs are bones.
  const COAT = plain([-1, 1, 0], 0.5), DARKER = plain([-1, 0.62, 0], 0.55), MUZZLE = plain([0.75, 0.55, 0.5], 0.55), HOOF = plain([0.09, 0.065, 0.05], 0.5);
  const EYE = coat([0.012, 0.008, 0.008], 0.05), SHINE = lamp([1.1, 1.1, 1.1]), WHITE = plain([0.95, 0.93, 0.9], 0.55);
  const hair = (c) => plain(c, 0.5);
  const MANES = { cream: [hair([0.95, 0.85, 0.6])], black: [hair([0.03, 0.025, 0.03])], pink: [hair([1.0, 0.3, 0.6]), hair([1.0, 0.55, 0.75])], brown: [hair([0.2, 0.08, 0.03])],
                  rainbow: RAINBOW.map(hair), night: [hair([0.35, 0.04, 0.6]), hair([0.75, 0.08, 0.8])], blue: [hair([0.15, 0.4, 1.0]), hair([0.5, 0.8, 1.0])] };
  const COATS = [[[0.5, 0.2, 0.07], "cream"], [[0.92, 0.9, 0.86], "pink"], [[0.8, 0.5, 0.18], "cream"], [[0.17, 0.085, 0.045], "black"], [[0.95, 0.62, 0.78], "blue"],
                 [[0.6, 0.56, 0.52], "black"], [[0.62, 0.5, 0.92], "pink"], [[0.36, 0.14, 0.05], "brown"], [[0.5, 0.82, 0.92], "rainbow"], [[0.93, 0.91, 0.88], "cream"]];
  const LEG = { upper: 0.2, lower: 0.23 }, SHOULDER = [0, 0.07, 0.25], STAND = 0.46;

  function pony_body(B) {
    hull(B, [{ z: -0.42, y: 0.02, h: 0.14, w: 0.14 }, { z: -0.35, y: 0.015, h: 0.33, w: 0.31 }, { z: -0.2, y: -0.005, h: 0.39, w: 0.37 }, { z: 0.02, y: -0.025, h: 0.4, w: 0.385 }, { z: 0.2, y: 0.0, h: 0.38, w: 0.34 }, { z: 0.32, y: 0.025, h: 0.28, w: 0.25 }, { z: 0.38, y: 0.04, h: 0.12, w: 0.11 }], COAT, { N: 26, M: 28 });
  }
  function pony_front(B, mane) {
    const M = MANES[mane], of = (i) => M[i % M.length];
    limb(B, [[0, -0.05, 0.0, 0.125, 0.15], [0, 0.1, 0.07, 0.1, 0.125], [0, 0.24, 0.13, 0.08, 0.095], [0, 0.32, 0.17, 0.07, 0.08]], COAT, { N: 7, M: 20 });
    hull(B, [{ z: 0.06, y: 0.36, h: 0.1, w: 0.1 }, { z: 0.12, y: 0.36, h: 0.2, w: 0.185 }, { z: 0.21, y: 0.34, h: 0.205, w: 0.19 }, { z: 0.31, y: 0.29, h: 0.15, w: 0.14 }, { z: 0.38, y: 0.265, h: 0.125, w: 0.13 }], COAT, { N: 18, M: 24 });
    hull(B, [{ z: 0.345, y: 0.272, h: 0.11, w: 0.115 }, { z: 0.39, y: 0.26, h: 0.135, w: 0.142 }, { z: 0.43, y: 0.252, h: 0.11, w: 0.12 }, { z: 0.45, y: 0.25, h: 0.05, w: 0.06 }], MUZZLE, { N: 10, M: 20 });
    limb(B, [[0, 0.448, 0.17, 0.016, 0.012], [0, 0.42, 0.25, 0.026, 0.014], [0, 0.365, 0.32, 0.02, 0.012], [0, 0.335, 0.36, 0.008]], WHITE, { N: 5, M: 10 });      // a white blaze
    for (const s of [-1, 1]) {
      egg(B, s * 0.083, 0.365, 0.225, 0.035, EYE, 1.25, 14); egg(B, s * 0.108, 0.383, 0.243, 0.0105, SHINE, 1, 6);
      egg(B, s * 0.036, 0.275, 0.438, 0.011, HOOF, 1, 6);
      limb(B, [[s * 0.055, 0.43, 0.13, 0.034, 0.02], [s * 0.07, 0.5, 0.135, 0.028, 0.015], [s * 0.074, 0.56, 0.15, 0.004]], COAT, { N: 5, M: 10 });      // ears
      limb(B, [[s * 0.057, 0.45, 0.15, 0.016, 0.006], [s * 0.071, 0.5, 0.15, 0.013, 0.005], [s * 0.074, 0.54, 0.157, 0.002]], MUZZLE, { N: 4, M: 6 });
    }
    for (let i = 0; i < 11; i++) {                                                            // the mane, thrown over both sides
      const f = i / 10, y = 0.45 - f * 0.37, z = 0.1 - f * 0.17, s = i % 2 ? 1 : -1, long = 0.17 + 0.07 * chance(i, 3);
      limb(B, [[0, y, z + 0.01, 0.03], [s * 0.07, y + 0.02, z - 0.035, 0.04], [s * 0.13, y - long * 0.5, z - 0.05, 0.034], [s * 0.135, y - long, z - 0.085, 0.005]], of(i), { N: 4, M: 8 });
      egg(B, 0, y + 0.005, z - 0.012, 0.045, of(i + 1), 1.1, 6);
    }
    for (let i = 0; i < 4; i++) { const x = (i - 1.5) * 0.028; limb(B, [[x * 0.6, 0.46, 0.11, 0.026], [x * 1.1, 0.48, 0.18, 0.028], [x * 1.7, 0.43, 0.245, 0.02], [x * 1.9, 0.385, 0.27, 0.004]], of(i + 2), { N: 5, M: 8 }); }      // the forelock
  }
  function pony_tail(B, mane) {
    const M = MANES[mane];
    for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2, x = Math.cos(a) * 0.03, y = Math.sin(a) * 0.03; limb(B, [[x * 0.4, y * 0.4, 0.02, 0.022], [x * 1.4, 0.05 + y, -0.08, 0.04], [x * 2.0, -0.06 + y, -0.19, 0.042], [x * 1.8, -0.25 + y, -0.24 - 0.02 * i / 7, 0.026], [x, -0.36 + y, -0.22, 0.003]], M[i % M.length], { N: 5, M: 8 }); }
  }
  const pony_upper = (B) => limb(B, [[0, 0.06, 0, 0.07, 0.085], [0, -0.06, 0, 0.066, 0.076], [0, -LEG.upper, 0, 0.042]], COAT, { N: 6, M: 14 });
  const pony_lower = (B) => {
    limb(B, [[0, 0.02, 0, 0.042], [0, -0.07, 0, 0.034], [0, -0.14, 0, 0.034], [0, -0.17, 0, 0.044]], DARKER, { N: 5, M: 12 });
    turned(B, [0, -LEG.lower, 0.006], [[-0.005, 0.001], [-0.005, 0.054], [0.06, 0.042], [0.065, 0.001]], HOOF, 14);
  };
  function horn(B) {                                                                           // a unicorn's, with a twist
    for (let i = 0; i < 14; i++) { const f = i / 14, g = (i + 1) / 14, p = (q, w) => [Math.cos(q * 16 + w) * 0.008 * (1 - q), q * 0.3, Math.sin(q * 16 + w) * 0.008 * (1 - q)]; rod(B, p(f, 0), p(g, 0), 0.028 * (1 - f) + 0.002, i % 2 ? GOLD : GOLD2, 9, 0.028 * (1 - g) + 0.001); }
  }
  const GOLD = metal([1.0, 0.78, 0.3], 0.2), GOLD2 = { ...metal([1.0, 0.85, 0.5], 0.2), e: [0.25, 0.18, 0.06] };
  function cap(B) {                                                                            // a policeman's
    const NAVY = coat([0.02, 0.05, 0.3], 0.35);
    turned(B, [0, 0, 0], [[-0.01, 0.083], [0.03, 0.085], [0.045, 0.115], [0.075, 0.115], [0.095, 0.07], [0.1, 0.001]], NAVY, 22);
    turned(B, [0, 0, 0], [[0.0, 0.0865], [0.022, 0.0875]], coat([0.01, 0.01, 0.015], 0.2), 22);
    hull(B, [{ z: 0.03, y: 0.0, h: 0.02, w: 0.16 }, { z: 0.1, y: -0.012, h: 0.016, w: 0.15 }, { z: 0.135, y: -0.02, h: 0.01, w: 0.08 }], coat([0.01, 0.01, 0.015], 0.1), { N: 6, M: 14 });
    egg(B, 0, 0.055, 0.112, 0.018, GOLD, 1.2, 8);
  }
  function blanket(B) {                                                                        // and the blue cloth on its back
    const BLUE = plain([0.03, 0.12, 0.6], 0.6), P = [];
    for (let i = 0; i <= 8; i++) P.push(Array.from({ length: 13 }, (_, j) => { const a = -0.25 + (j / 12) * (Math.PI + 0.5); return [Math.cos(a) * 0.205, -0.02 + Math.sin(a) * 0.213, -0.17 + i * 0.04]; }));
    sheet(B, P, (i, j) => (i === 0 || i === 7 || j === 0 || j === 11 ? WHITE : BLUE));
  }

  // --- what stands in the meadows ---------------------------------------------------------------------------------
  const BARK = plain([0.24, 0.13, 0.06], 0.8), LEAVES = [plain([0.1, 0.36, 0.05], 0.75), plain([0.17, 0.46, 0.07], 0.75), plain([0.24, 0.54, 0.1], 0.75)], WOOD = plain([0.42, 0.24, 0.1], 0.7), STRAW = plain([0.88, 0.66, 0.22], 0.8), STRAW2 = plain([0.74, 0.52, 0.15], 0.8);
  const RED = plain([0.72, 0.07, 0.05], 0.6), ROOF = plain([0.2, 0.1, 0.09], 0.7), PINK = [plain([1.0, 0.5, 0.7], 0.7), plain([1.0, 0.66, 0.8], 0.7), plain([0.96, 0.4, 0.62], 0.7)], STONE = plain([0.85, 0.82, 0.76], 0.7);
  const tree_of = (leaves) => (B) => {
    limb(B, [[0, -0.4, 0, 0.17], [0.02, 0.3, 0, 0.12], [-0.02, 0.9, 0.02, 0.1], [0, 1.4, 0, 0.06]], BARK, { N: 5, M: 10 });
    for (let i = 0; i < 13; i++) { const a = i * 2.4, r = i ? 0.28 + 0.3 * chance(i, 1) : 0; egg(B, Math.cos(a) * r, 1.35 + 0.75 * chance(i, 2), Math.sin(a) * r, 0.34 + 0.16 * chance(i, 3), leaves[i % 3], 0.92, 9); }
  };
  function barn(B) {
    box(B, 0, 0.5, 0, 1.6, 1.6, 2.2, RED);
    const P = (z) => [[-0.92, 1.18, z], [-0.62, 1.72, z], [0, 2.02, z], [0.62, 1.72, z], [0.92, 1.18, z]];
    sheet(B, [P(-1.2), P(1.2)], ROOF); sheet(B, [P(-1.2), P(1.2)].map((r) => r.map(([x, y, z]) => [x * 0.97, y - 0.05, z])), WHITE);
    for (const z of [-1.1, 1.1]) { const q = P(z).map(([x, y, w]) => [x * 0.87, y - 0.03, w]); sheet(B, [q, q.map(([x, , w]) => [x, 1.1, w])], RED); }
    for (const z of [-1.11, 1.11]) { box(B, 0, 0.5, z, 0.8, 1.05, 0.03, WHITE); box(B, 0, 0.5, z * 1.012, 0.7, 0.95, 0.03, RED); for (const s of [-1, 1]) rod(B, [-0.35 * s, 0.04, z * 1.028], [0.35 * s, 0.97, z * 1.028], 0.025, WHITE, 5); box(B, 0, 1.5, z, 0.3, 0.3, 0.04, WHITE); }
  }
  function windmill(B) {
    turned(B, [0, 0, 0], [[-0.4, 0.62], [0.0, 0.6], [2.3, 0.4], [2.35, 0.47], [2.42, 0.47], [2.85, 0.02]], (j) => (j < 2 ? STONE : j < 4 ? WOOD : RED), 24);
    box(B, 0, 0.35, 0.57, 0.3, 0.7, 0.08, WOOD); for (const y of [1.1, 1.75]) box(B, 0, y, 0.5 - y * 0.02, 0.18, 0.24, 0.08, WOOD);
    rod(B, [0, 2.15, 0.3], [0, 2.15, 0.62], 0.05, WOOD, 8);
  }
  function sails(B) {
    for (let k = 0; k < 4; k++) { const c = Math.cos(k * Math.PI / 2), s = Math.sin(k * Math.PI / 2), p = (x, y, z) => [x * c - y * s, x * s + y * c, z]; rod(B, p(0, 0, 0), p(0, 1.45, 0), 0.025, WOOD, 5);
      sheet(B, [[p(0.03, 0.3, 0.01), p(0.03, 1.42, 0.01)], [p(0.3, 0.3, 0.05), p(0.3, 1.42, 0.05)]], WHITE);
      for (let i = 0; i < 6; i++) rod(B, p(0, 0.32 + i * 0.21, 0.02), p(0.3, 0.32 + i * 0.21, 0.06), 0.012, WOOD, 4); }
    egg(B, 0, 0, 0.02, 0.08, WOOD, 1, 8);
  }
  const bale = (B, x, y, z, k) => { hull(B, [{ z: z - 0.3 * k, y, h: 0.6 * k, w: 0.6 * k, n: 2 }, { z: z + 0.3 * k, y, h: 0.6 * k, w: 0.6 * k, n: 2 }], (m, q) => (Math.floor(q * 20) % 2 ? STRAW : STRAW2), { N: 5, M: 20, x }); };
  function hay(B) { bale(B, 0, 0.3, 0, 1); bale(B, 0.72, 0.3, 0.12, 1); bale(B, 0.36, 0.8, 0.04, 0.9); }
  function paddock(B) { box(B, 0, 0.16, 0, 1.0, 0.3, 0.34, WOOD); box(B, 0, 0.3, 0, 0.9, 0.06, 0.26, STRAW); }            // (a trough; its ponies come each frame)
  function fence(B) {                                                                                                     // white, two rails, one unit long along z
    for (const z of [-1, 1]) box(B, 0, 0.25, z * 0.9, 0.07, 0.66, 0.07, WHITE);
    for (const y of [0.24, 0.45]) box(B, 0, y, 0, 0.04, 0.07, 3.62, WHITE);
  }
  function wagon(B) {                                                                                                      // of hay, 1.7 long
    box(B, 0, 0.36, 0, 0.82, 0.07, 1.7, WOOD);
    for (const s of [-1, 1]) { for (const y of [0.5, 0.64]) box(B, s * 0.4, y, 0, 0.035, 0.08, 1.7, WOOD); for (const z of [-0.8, 0, 0.8]) box(B, s * 0.41, 0.55, z, 0.05, 0.36, 0.06, WOOD); }
    hull(B, [{ z: -0.82, y: 0.68, h: 0.4, w: 0.7 }, { z: -0.5, y: 0.82, h: 0.85, w: 0.84 }, { z: 0, y: 0.87, h: 0.98, w: 0.88 }, { z: 0.5, y: 0.82, h: 0.85, w: 0.84 }, { z: 0.82, y: 0.68, h: 0.4, w: 0.7 }], (m) => (chance(Math.floor(m[1] * 17), Math.floor(m[2] * 13)) > 0.5 ? STRAW : STRAW2), { N: 22, M: 26 });
    for (const s of [-1, 1]) rod(B, [s * 0.27, 0.34, 0.8], [s * 0.24, 0.46, 1.75], 0.022, WOOD, 6);
  }
  const BOW = LANES * LANE_W / 2 + 0.45;
  function rainbow(B) {                                                                                                    // over the road, a cloud at each end
    const M = 40;
    for (let j = 0; j < 6; j++) {
      const r = BOW + j * 0.2, c = RAINBOW[5 - j], m = { ...plain(c, 0.6), e: scale(c, 0.4) }, P = [];
      for (let i = 0; i <= M; i++) { const a = i / M * Math.PI, q = (e, z) => [Math.cos(a) * e, Math.sin(a) * e * 1.08, z]; P.push([q(r, -0.12), q(r + 0.2, -0.12), q(r + 0.2, 0.12), q(r, 0.12), q(r, -0.12)]); }
      sheet(B, P, m);
    }
    const CLOUD = { ...plain([1, 1, 1], 0.8), e: [0.12, 0.12, 0.14] };
    for (const s of [-1, 1]) for (let i = 0; i < 7; i++) egg(B, s * (BOW + 0.6 + 0.48 * Math.cos(i * 1.9)), 0.12 + 0.3 * chance(i, 2), 0.4 * Math.sin(i * 2.3), 0.36 + 0.12 * chance(i, 3), CLOUD, 0.9, 12);
  }
  function cart_wheel(B) {
    for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2, b = (i + 1) / 18 * Math.PI * 2; rod(B, [0, Math.cos(a), Math.sin(a)], [0, Math.cos(b), Math.sin(b)], 0.11, WOOD, 6); }
    for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI; rod(B, [0, Math.cos(a), Math.sin(a)], [0, -Math.cos(a), -Math.sin(a)], 0.07, RED, 5); }
    egg(B, 0, 0, 0, 0.2, WOOD, 1, 8);
  }
  KINDS.push(["tree", 0, tree_of(LEAVES), 1.1, 2.1], ["blossom", 0, tree_of(PINK), 1.0, 1.6], ["barn", 1, barn, 1.1, 1.4], ["windmill", 1, windmill, 1.2, 1.7], ["hay", 0, hay, 0.8, 1.1], ["paddock", 0, paddock, 1, 1]);
  Object.assign(FOOT, { tree: 1.0, blossom: 1.0, barn: 1.7, windmill: 1.2, hay: 1.2, paddock: 2.4 });
  PLANS.ponies = ["paddock", "tree", "barn", "blossom", "paddock", "windmill", "tree", "hay", "paddock", "blossom", "tree"];
  SIGNS.ponies = ["PONYLAND", [1.3, 0.35, 0.8], [1.3, 1.2, 1.05]];
  LAMPS.ponies = ZERO;

  const before = R.make_models;
  R.make_models = function () {
    before.call(this);
    this.pony_sky = shader(this.gl, QUAD_VS, SKY_FS);
    for (const far of ["", " far"]) {
      fine = far ? 0.38 : 1;
      this.model(`pony body${far}`, pony_body); this.model(`pony upper${far}`, pony_upper); this.model(`pony lower${far}`, pony_lower);
      for (const m of Object.keys(MANES)) { this.model(`pony front ${m}${far}`, (B) => pony_front(B, m)); this.model(`pony tail ${m}${far}`, (B) => pony_tail(B, m)); }
    }
    fine = 1;
    for (const [name, make] of Object.entries({ horn, cap, blanket, rainbow, sails, bale: (B) => bale(B, 0, 0.3, 0, 1), fence, wagon, "cart wheel": cart_wheel })) this.model(name, make);
    this.standing = [];
  };

  // One pony, its feet on the road at F. step: how far along its gallop (1: one whole stride); pose: "run",
  // "graze" (step: the time) or "dizzy", sat down.
  R.build_pony = function (F, { paint, mane, k = 1, step = 0, pose = "run", lean = 0, wear = null, horned = false }) {
    const turn = step * Math.PI * 2, run = pose === "run", dizzy = pose === "dizzy", floor = F.o[1], far = Math.hypot(F.o[0] - this.eye[0], F.o[2] - this.eye[2]) > 13 ? " far" : "";
    const put = (name, G, side = 1) => this.stand(this.model(name), G, { k, side, paint, floor });
    const G = dizzy ? frame(at(F, 0, 0.33 * k, 0), F.f, { pitch: 0.62, roll: 0.06 * Math.sin(turn) })
      : frame(at(F, 0, (STAND + (run ? 0.05 + 0.05 * Math.sin(turn) : 0)) * k, 0), F.f, { pitch: run ? 0.13 * Math.sin(turn + 1.1) : 0, roll: lean });
    put(`pony body${far}`, G);
    if (wear === "police") put("blanket", G);
    const nod = run ? 0.12 * Math.sin(turn + 2.4) - 0.12 : pose === "graze" ? -1.75 - 0.06 * Math.sin(turn * 2) : -0.7 + 0.12 * Math.sin(turn);
    const H = frame(at(G, ...SHOULDER.map((v) => v * k)), G.f, { pitch: Math.asin(Math.max(-1, Math.min(1, G.f[1]))) + nod, roll: lean + (dizzy ? 0.28 * Math.cos(turn) : 0) });
    put(`pony front ${mane}${far}`, H);
    if (wear === "police") put("cap", { ...H, o: at(H, 0, 0.47 * k, 0.15 * k) });
    if (horned) { const P = frame(at(H, 0, 0.43 * k, 0.21 * k), H.f, { pitch: Math.asin(Math.max(-1, Math.min(1, H.f[1]))) - 0.7 }); put("horn", P); }
    put(`pony tail ${mane}${far}`, frame(at(G, 0, 0.1 * k, -0.4 * k), F.f, { pitch: run ? -0.75 + 0.18 * Math.sin(turn + 0.5) : 0.1, roll: 0.2 * Math.sin(turn * (run ? 1 : 0.6)) }));
    for (const s of [-1, 1]) for (const front of [true, false]) {
      const hip = at(G, s * 0.105 * k, -0.08 * k, (front ? 0.23 : -0.27) * k), x = s * 0.105 * k, z0 = front ? 0.25 : -0.27;
      let y = 0.0, z = z0;
      if (run) {                                                          // a gallop: behind, then in front, one just after the other
        const p = (((step + (front ? 0.5 : 0) + (s > 0 ? 0.12 : 0)) % 1) + 1) % 1, down = p < 0.35, q = down ? p / 0.35 : (p - 0.35) / 0.65;
        z = z0 + (down ? 0.27 - 0.54 * q : -0.27 + 0.54 * q * q * (3 - 2 * q)); y = down ? 0 : 0.19 * Math.sin(q * Math.PI);
      } else if (dizzy) z = front ? 0.34 : 0.16;
      two_bones(F, hip, at(F, x * (dizzy && !front ? 1.9 : 1), y * k, z * k), LEG.upper * k, LEG.lower * k, front ? add(F.f, scale(F.u, 0.2)) : scale(F.f, dizzy ? 1 : -1), (i, L) => put((i ? "pony lower" : "pony upper") + far, L, s));
    }
    return H;
  };

  // Which pony a vehicle is (as long as it is there), and the strides it has gone.
  R.pony_of = function (v) {
    this.herd = this.herd || new WeakMap();
    let p = this.herd.get(v);
    if (!p) { const [paint, mane] = COATS[Math.floor(Math.random() * COATS.length)]; this.herd.set(v, (p = { paint, mane, k: 1.12 + 0.12 * Math.random(), off: Math.random() })); }
    return p;
  };
  const STRIDE = 2.3;
  const KIN = {
    police: { paint: [0.9, 0.89, 0.86], mane: "brown", k: 1.25, wear: "police" },
    federal: { paint: [0.03, 0.025, 0.045], mane: "night", k: 1.5, horned: true },
    rogue: { paint: [0.98, 0.97, 1.0], mane: "rainbow", k: 1.5, horned: true },
  };
  // Stars going round over a dizzy one's head.
  R.build_stars = function (c, t) {
    for (let i = 0; i < 5; i++) { const a = t * 3.2 + i / 5 * Math.PI * 2, F = frame(add(c, [Math.cos(a) * 0.3, 0.05 * Math.sin(a * 2), Math.sin(a) * 0.3]), [Math.sin(t * 2), 0, Math.cos(t * 2)], { roll: t * 2 }); for (const r of [0, Math.PI / 4]) this.B.box(frame(F.o, F.f, { roll: r + t }), 0, 0, 0, 0.075, 0.075, 0.03, [1.0, 0.8, 0.1], [0.4, 0.3, 0.02]); }
  };

  const build_thing = R.build_thing;
  R.build_thing = function (g, v) {
    const pony = v.kind === "car" || KIN[v.kind], cart = v.kind === "truck" && !v.ramp;
    if (this.world !== "ponies" || !(pony || cart || v.kind === "ghost" || v.kind === "barrier")) return build_thing.call(this, g, v);
    if ((this.range && (v.y < this.range[0] || v.y > this.range[1])) || v.y < -1e8) return;
    const base = this.P(g, v.x, v.y), fwd = this.forward(g, v.y), L = v.h * UNIT, W = v.w * LANE_W;
    if (v.kind === "barrier") {                                              // hay across the lane
      const F = frame(base, fwd);
      this.shadow(add(base, [0, 0.008, 0]), F, W * 1.2, 0.95, 0.6);
      for (const x of [-1, 0, 1]) this.stand(this.model("bale"), { ...F, o: at(F, x * W * 0.33, 0, 0) }, { k: W * 0.33 / 0.62 });
      this.stand(this.model("bale"), { ...F, o: at(F, 0, W * 0.3, 0) }, { k: W * 0.33 / 0.62 });
      return;
    }
    const across = v.wrecked ? 0 : KIN[v.kind] ? v.vx : Math.max(-1.2, Math.min(1.2, (v.to_x - v.x) * 4)), lean = Math.max(-0.25, Math.min(0.25, across * 0.07));
    const F = frame(base, v.oncoming ? scale(fwd, -1) : fwd, { yaw: v.wrecked ? Math.sin(v.x * 13) * 0.8 : -lean * 0.9 }), P = this.pony_of(v), t = g.t;
    const step = (v.y * UNIT * (v.oncoming ? -1 : 1)) / STRIDE + P.off;
    this.shadow(add(base, [0, 0.008, 0]), F, W * 1.1, L * 1.05, 0.62);
    if (cart) {
      const C = { ...F, o: at(F, 0, 0, -L * 0.2) };
      this.stand(this.model("wagon"), C);
      for (const z of [-0.52, 0.52]) for (const s of [-1, 1]) this.stand(this.model("cart wheel"), { ...C, o: at(C, s * 0.47, 0.25, z) }, { k: 0.25, turn: -(v.y * UNIT) / 0.25 * 0.3, floor: base[1] });
      const H = this.build_pony({ ...F, o: at(F, 0, 0, L * 0.5 - 0.5) }, { ...P, k: 1.2, step: v.wrecked ? t * 0.4 : step, pose: v.wrecked ? "dizzy" : "run" });
      if (v.wrecked) this.build_stars(add(H.o, [0, 0.75, 0]), t);
      return;
    }
    if (v.kind === "ghost") {                                                // the white unicorn's: only the shape of one, in light
      this.build_pony(F, { ...KIN.rogue, paint: [0.35, 0.75, 1.0], mane: "blue", step });
      for (let i = 0; i < 12; i++) this.dot(at(F, 0.45 * Math.sin(i * 2.4 + t * 3), 0.2 + 0.09 * i, 0.6 * Math.cos(i * 1.7 + t * 2)), [0.6, 0.9, 1.4], 0.2, 0.6);
      return;
    }
    const who = { ...P, ...(KIN[v.kind] || {}) };
    if (v.wrecked) {                                                         // nobody is hurt: it sits down, seeing stars
      const H = this.build_pony(F, { ...who, step: t * 0.5 + P.off, pose: "dizzy" });
      this.build_stars(add(H.o, [0, 0.62 * who.k, 0]), t + P.off);
      return;
    }
    const H = this.build_pony(F, { ...who, step: v.stunned > 0 ? t * 0.5 : step, pose: v.stunned > 0 ? "dizzy" : "run", lean });
    if (v.kind === "police") { const on = Math.floor(t * 6) % 2; this.dot(at(H, 0, 0.62 * who.k, 0.15 * who.k), on ? [3, 0.15, 0.1] : [0.15, 0.4, 3.2], 0.75, 0.95); }
    if (who.horned) this.dot(at(H, 0, 0.62 * who.k, 0.43 * who.k), v.kind === "rogue" ? [1.6, 1.4, 0.6] : [2.2, 0.3, 2.4], 0.5, 0.6 + 0.3 * Math.sin(t * 9));
    this.hunter_signs(g, v, F, W, L);
  };

  // Confetti, and a white puff, where things blow up elsewhere.
  const build_effects = R.build_effects;
  R.build_effects = function (g) {
    if (this.world !== "ponies") return build_effects.call(this, g);
    build_effects.call(this, Object.create(g, { blasts: { value: [] }, sparks: { value: g.sparks.filter((s) => s[5] !== "fire" && s[5] !== "debris") } }));
    for (const [x, y, age, size] of g.blasts) {
      const s = age / 0.9, c = this.P(g, x, y, 0.5);
      for (let i = 0; i < 44; i++) {
        const a = chance(i, 1) * Math.PI * 2, r = (0.4 + 1.9 * chance(i, 2)) * size * (1 - (1 - s) ** 2), h = 2.4 * chance(i, 3) * size * Math.sin(Math.min(1, s * 1.1) * Math.PI) + 0.1;
        const F = frame(add(c, [Math.cos(a) * r, h, Math.sin(a) * r]), [Math.sin(i + s * 9), 0, Math.cos(i + s * 9)], { roll: i + s * 11 }), col = RAINBOW[i % 6];
        this.B.box(F, 0, 0, 0, 0.11 * (1.15 - s), 0.11 * (1.15 - s), 0.02, col, scale(col, 0.25));
      }
      this.dot(add(c, [0, 0.5, 0]), [0.7, 0.7, 0.75], size * (0.9 + s * 0.9), (1 - s) * 0.6);
    }
  };

  // --- each frame -----------------------------------------------------------------------------------------------
  R.draw_pony_sky = function (vp, eye, fog, fogd, t) {
    const gl = this.gl, u = this.pony_sky.u, f = (this.leg && this.leg.f) || [0, 0, -1];
    gl.useProgram(this.pony_sky.p);
    gl.uniformMatrix4fv(u.u_inv, false, m4.invert(vp));
    gl.uniform3fv(u.u_eye, eye); gl.uniform3fv(u.u_ahead, f); gl.uniform3fv(u.u_fog, fog);
    gl.uniform1f(u.u_fogd, fogd); gl.uniform1f(u.u_time, t);
    gl.depthMask(false);
    gl.bindVertexArray(this.skyquad);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.depthMask(true);
  };

  R.build_ponies = function (g) {
    const [lo, hi] = this.range, t = this.time, B = this.B, EVERY = 11, N = PLANS.ponies.length;
    const was = this.r; this.r = 0;
    const clear = (y, d) => !g.portals.some((p) => Math.abs(y - p.y) < d);
    // in the paddocks (the plots are where build_moon puts them): two or three grazing, one sometimes playing; and the mills' sails
    for (let k = Math.floor(lo / EVERY); k * EVERY < hi; k++) for (const side of [-1, 1]) {
      const y = (k + (side > 0 ? 0.5 : 0)) * EVERY, name = PLANS.ponies[(((k * 5 + (side > 0 ? 6 : 0)) % N) + N) % N];
      if (!clear(y, 14) || (name !== "paddock" && name !== "windmill")) continue;
      const [, , , small, large] = KINDS.find((d) => d[0] === name), c = chance(k, side), size = small + (large - small) * c, out = 1.2 + FOOT[name] * size / LANE_W + 4.5 * chance(k + 40, side);
      const X_ = (o) => (side < 0 ? -o : SPAN() + WIDE() + o), high = (x, yy) => moon_hill(side < 0 ? x : x - SPAN(), yy), f = this.forward(g, y);
      if (name === "windmill") {
        const x = X_(out), p = this.P(g, x, y, high(x, y) * 0.9, 0), F = frame(p, side < 0 ? [-f[2], 0, f[0]] : [f[2], 0, -f[0]], { yaw: (c - 0.5) * 0.9 });
        this.stand(this.model("sails"), frame(at(F, 0, 2.15 * size, 0.64 * size), F.f, { roll: t * 0.9 + k }), { k: size, floor: p[1] - 5 });
        continue;
      }
      if (Math.abs(y - g.y) > 75) continue;
      const many = 2 + Math.floor(chance(k, 7) * 2);
      for (let i = 0; i < many; i++) {
        const o = out + (i - 1) * 1.1 + chance(k, i + 11) * 0.6, yy = y + (i % 2 ? 1.6 : -1.7) + chance(k, i + 21), x = X_(o), plays = chance(k, i + 3) > 0.72, [paint, mane] = COATS[Math.floor(chance(k * side, i + 5) * COATS.length)];
        const way = plays ? t * 0.9 + i : chance(k, i + 31) * 6.28, px = plays ? x + Math.cos(way) * 0.7 : x, py = plays ? yy + Math.sin(way) * 1.1 : yy, h = high(px, py);
        const F = frame(this.P(g, px, py, h, 0), plays ? add(scale(f, Math.cos(way)), scale([-f[2], 0, f[0]], -Math.sin(way))) : [Math.sin(way), 0, Math.cos(way)]);
        this.build_pony(F, { paint, mane, k: 1 + 0.2 * chance(k, i + 41), step: plays ? t * 1.6 : t * 0.35 + i * 0.3, pose: plays ? "run" : "graze" });
        this.shadow(add(F.o, [0, 0.03, 0]), F, 0.6, 1.0, 0.45);
      }
    }
    // a white fence along the road
    for (let y = Math.floor(lo / 4) * 4; y < Math.min(hi, g.y + 80); y += 4) {
      if (g.in_tunnel(y, 4) || !clear(y, 10)) continue;
      const p = this.P(g, -0.62, y, 0, 0);
      this.stand(this.model("fence"), frame(p, this.forward(g, y)), { floor: p[1] - 1 });
    }
    // the rainbows over it
    for (const o of g.rainbows || []) {
      if (o.y < lo || o.y > hi) continue;
      const F = frame(this.P(g, WIDE() / 2, o.y, 0, 0), this.forward(g, o.y)), r0 = BOW;
      this.stand(this.model("rainbow"), F, { on: o.past ? 0.5 : 1 + 0.25 * Math.sin(t * 5), floor: F.o[1] - 2 });
      if (!o.past) for (let i = 0; i < 16; i++) { const a = chance(i, 4) * Math.PI, z = chance(i, 6) - 0.5, e = r0 * (0.35 + 0.6 * chance(i, 8)), w = (t * 0.7 + chance(i, 5)) % 1; this.dot(at(F, Math.cos(a) * e, Math.sin(a) * e, z), [1.4, 1.3, 0.8], 0.3, Math.sin(w * Math.PI) * 0.9); }
    }
    // butterflies, near the road
    for (let k = Math.floor((g.y - 4) / 3); k * 3 < g.y + 26; k++) {
      if (chance(k, 51) > 0.45) continue;
      const s = chance(k, 52) < 0.5 ? -1 : 1, x = (s < 0 ? -1.4 : WIDE() + 1.2) + 0.7 * Math.sin(t * 1.1 + k), y = k * 3 + 0.8 * Math.cos(t * 0.8 + k * 2), F = frame(this.P(g, x, y, 0.8 + 0.35 * Math.sin(t * 2.3 + k), 0), [Math.sin(t + k), 0, Math.cos(t + k)]), open = Math.sin(t * 17 + k) * 0.9, col = [[1, 0.55, 0.05], [0.25, 0.5, 1], [1, 0.9, 0.2], [1, 0.4, 0.7]][((k % 4) + 4) % 4];
      for (const w of [-1, 1]) { const a = at(F, 0, 0, 0.05), b = at(F, 0, 0, -0.05), c = at(F, w * 0.13 * Math.cos(open), 0.13 * Math.sin(open), 0.09), d = at(F, w * 0.1 * Math.cos(open), 0.1 * Math.sin(open), -0.09); B.tri(a, c, b, col, scale(col, 0.3)); B.tri(b, c, d, col, scale(col, 0.3)); }
    }
    this.r = was;
  };
})();

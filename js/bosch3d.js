"use strict";
// The Garden of Earthly Delights in the 3D chase, after Hieronymus Bosch: paradise, the garden and hell,
// one after the other along one road. Creatures for the cars, fruit as big as houses, and a burning city.
// Loaded after ponies3d.js; it shares the colony's way of placing things, the ponies and Mars's runners.
(function () {
  const X = MR.chase3d;
  if (!X || !X.colony || !X.colony.KINDRED || !X.Renderer.prototype.build_pony) return;
  const { at, add, scale, norm, frame, ZERO, UNIT, LANE_W, REGOLITH, SPAN, WIDE, moon_hill, LETTERS } = X;
  const { coat, metal, plain, lamp, glass, sheet, hull, limb, box, rod, egg } = X.kit;
  const { KINDS, FOOT, PLANS, SIGNS, LAMPS, KINDRED, turned, chance, shader, QUAD_VS, two_bones } = X.colony;
  const { m4 } = MR.gl, { LANES } = MR.chase;
  const R = X.Renderer.prototype;

  const SKY_FS = REGOLITH + `
    uniform mat4 u_inv; uniform vec3 u_eye; uniform vec3 u_ahead; uniform float u_time; uniform vec3 u_fog; uniform float u_fogd; uniform float u_part;
    in vec2 v_ndc; out vec4 o;
    float puffs(vec2 p) { return mnoise(p) * 0.5 + mnoise(p * 2.1 + 7.0) * 0.27 + mnoise(p * 4.3 + 3.0) * 0.15 + mnoise(p * 8.9) * 0.08; }
    // paradise and the garden: a pale blue morning; blue rocks like thorns, then a lake and its four strange towers
    vec3 morning(float az, float e, float garden) {
      vec3 c = mix(vec3(0.62, 0.74, 0.7), vec3(0.13, 0.36, 0.66), smoothstep(0.0, 0.42, e));
      c = mix(c, vec3(0.9, 0.88, 0.78), 0.65 * smoothstep(0.52, 0.72, puffs(vec2(az * 3.0 + u_time * 0.006, e * 13.0))) * smoothstep(0.02, 0.16, e));
      // birds going up in a winding line
      for (int i = 0; i < 14; i++) {
        float k = float(i) / 14.0, f = fract(k + u_time * 0.01);
        vec2 p = vec2(0.5 + 0.16 * sin(f * 9.0), 0.1 + f * 0.34), d = vec2(az, e) - p;
        float wing = abs(d.y - abs(d.x) * (0.5 + 0.5 * sin(u_time * 7.0 + k * 40.0)));
        c = mix(c, vec3(0.08, 0.09, 0.14), smoothstep(0.0016, 0.0006, wing) * step(abs(d.x), 0.007));
      }
      // far blue hills
      float h = 0.035 + 0.02 * sin(az * 5.0) + 0.01 * sin(az * 13.0 + 1.0);
      if (e < h) c = mix(vec3(0.32, 0.52, 0.6), vec3(0.45, 0.62, 0.66), e / h);
      float w = 0.42, cell = floor(az / w), x = (fract(az / w) - 0.5) * w, r = mh(vec2(cell, 4.0)), up = e / (0.75 + 0.5 * r);
      vec3 tint = mod(cell, 2.0) < 0.5 ? vec3(0.9, 0.42, 0.48) : vec3(0.2, 0.42, 0.72);
      float shade = 0.75 + 0.5 * smoothstep(-0.06, 0.06, x), in_ = 0.0;
      if (garden < 0.5) {                                          // rocks: a heap of points leaning together
        for (int i = 0; i < 5; i++) { float k = float(i) - 2.0, q = x - k * 0.022 - up * k * 0.1, top = 0.2 - 0.035 * abs(k) * (1.0 + r); in_ = max(in_, smoothstep(0.004, 0.0, abs(q) - 0.02 * (1.0 - up / top)) * step(up, top)); }
        tint = mix(vec3(0.16, 0.36, 0.6), vec3(0.5, 0.6, 0.62), r);
      } else {                                                     // towers: a foot, a globe, horns, a needle
        in_ = smoothstep(0.003, 0.0, abs(x) - 0.035 + up * 0.3) * step(up, 0.07);
        in_ = max(in_, smoothstep(0.004, 0.0, length(vec2(x, up - 0.085)) - 0.036));
        in_ = max(in_, smoothstep(0.003, 0.0, abs(length(vec2(x, up - 0.155)) - 0.04) - 0.006) * step(up, 0.155 + 0.02 * r));
        in_ = max(in_, smoothstep(0.002, 0.0, abs(x) - 0.006 * (1.0 - up / 0.27)) * step(up, 0.26));
        tint = mix(tint, tint.bgr, step(abs(up - 0.085), 0.008) * 0.8);
      }
      c = mix(c, tint * shade * 0.85, in_ * 0.88);
      if (garden > 0.5 && e < 0.014) c = mix(vec3(0.3, 0.52, 0.62), vec3(0.65, 0.78, 0.78), 0.5 + 0.5 * sin(e * 2600.0 + az * 30.0 + u_time));      // the lake
      return c;
    }
    // hell: night, a city burning, its light fanning out through the smoke
    vec3 night(float az, float e) {
      float smoke = puffs(vec2(az * 5.0 + u_time * 0.03, e * 9.0 - u_time * 0.05));
      vec3 c = mix(vec3(0.055, 0.014, 0.01), vec3(0.004, 0.004, 0.009), smoothstep(0.0, 0.5, e));
      float w = 0.62, cell = floor(az / w), x = (fract(az / w) - 0.5) * w, hot = 0.45 + 0.55 * mh(vec2(cell, 8.0)), flick = 0.8 + 0.2 * sin(u_time * 5.0 + cell * 3.0) * sin(u_time * 8.3);
      c += vec3(1.5, 0.36, 0.06) * exp(-length(vec2(x * 1.1, e * 2.2)) * 8.0) * hot * flick * (0.35 + 1.1 * smoke);
      float a = atan(x, e + 0.015), ray = smoothstep(0.55, 1.0, sin(a * 15.0 + cell * 2.0 + sin(u_time * 0.2))) * exp(-e * 6.0) * smoothstep(1.2, 0.3, abs(a));
      c += vec3(0.75, 0.42, 0.18) * ray * hot * 0.3;
      c *= 0.55 + 0.8 * smoke;
      // the city: broken walls, one row behind another, windows with fire in them
      for (int i = 0; i < 2; i++) {
        float n = float(i), wide = 0.05 - 0.014 * n, k = floor(az / wide + n * 0.4), u = fract(az / wide + n * 0.4), tall = (0.035 + 0.085 * mh(vec2(k, 2.0 + n)) * (0.4 + 0.6 * mnoise(vec2(az * 3.0, n)))) * (1.2 - 0.45 * n);
        if (mh(vec2(k, 6.0)) > 0.72) tall += 0.03 * (1.0 - abs(u - 0.5) * 2.0);
        tall -= 0.012 * step(0.5, fract(u * 3.0));
        if (e < tall) {
          vec2 g = vec2(u * 4.0, e * 95.0), f = fract(g) - 0.5;
          float lit = step(0.6, mh(floor(g) + k * 7.0 + n)) * step(abs(f.x), 0.22) * step(abs(f.y), 0.3) * step(0.02, tall - e);
          c = vec3(0.012, 0.006, 0.006) * (1.5 - n * 0.6) + vec3(2.1, 0.6, 0.1) * lit * (0.6 + 0.4 * sin(u_time * 6.0 + k * 5.0));
        }
      }
      return c;
    }
    void main() {
      vec4 a = u_inv * vec4(v_ndc, -1.0, 1.0), b = u_inv * vec4(v_ndc, 1.0, 1.0);
      vec3 dir = normalize(b.xyz / b.w - a.xyz / a.w), right = vec3(-u_ahead.z, 0.0, u_ahead.x);
      float e = max(dir.y, 0.0), az = atan(dot(dir, right), dot(dir, u_ahead)), garden = min(u_part, 1.0), hell = max(u_part - 1.0, 0.0);
      vec3 c = vec3(0.0);
      if (hell < 1.0) {
        if (garden < 1.0) c += morning(az, e, 0.0) * (1.0 - garden);
        if (garden > 0.0) c += morning(az, e, 1.0) * garden;
        c *= mix(vec3(1.0), vec3(1.0, 0.5, 0.3), smoothstep(0.0, 0.6, hell));
      }
      if (hell > 0.0) c = mix(c, night(az, e), hell);
      c = mix(c, u_fog, dir.y < 0.0 ? 1.0 : exp(-e * 110.0) * 0.75);
      o = vec4(c, 1.0);
    }`;

  // --- what they are made of --------------------------------------------------------------------------------
  const PINK = plain([0.86, 0.34, 0.4], 0.42), PINK2 = plain([0.95, 0.58, 0.58], 0.5), BLUE = plain([0.12, 0.3, 0.6], 0.42), BLUE2 = plain([0.36, 0.56, 0.74], 0.5), STONE = plain([0.62, 0.58, 0.5], 0.75);
  const BERRY = coat([0.72, 0.03, 0.03], 0.22), SEED = plain([0.95, 0.75, 0.25], 0.5), LEAF = plain([0.13, 0.38, 0.06], 0.6), BARK = plain([0.26, 0.17, 0.1], 0.8), SHELL = plain([0.62, 0.55, 0.45], 0.55), DARK = plain([0.02, 0.013, 0.012], 0.7);
  const EYE = coat([0.012, 0.008, 0.008], 0.05), WHITE = plain([0.92, 0.9, 0.85], 0.5), HORN = plain([0.75, 0.5, 0.14], 0.45), SKIN = plain([0.82, 0.58, 0.45], 0.5), STEEL = metal([0.45, 0.46, 0.5], 0.25), BLADE = metal([0.8, 0.83, 0.88], 0.08), GOLD = metal([0.95, 0.68, 0.25], 0.2), WOOD = plain([0.45, 0.2, 0.07], 0.35);
  const GREY = plain([0.42, 0.4, 0.4], 0.6), BONE = plain([0.85, 0.82, 0.72], 0.4), BROWN = plain([0.36, 0.2, 0.09], 0.6), FIRE = lamp([2.4, 0.75, 0.12]), CRYSTAL = glass([0.28, 0.4, 0.45], 0.05), BLACK = plain([0.03, 0.03, 0.035], 0.45), YELLOW = plain([0.95, 0.65, 0.05], 0.45);
  const eyes = (B, x, y, z, r) => { for (const s of [-1, 1]) { egg(B, s * x, y, z, r, WHITE, 1, 10); egg(B, s * (x + r * 0.35), y, z + r * 0.55, r * 0.62, EYE, 1, 8); } };
  const beak = (B, p, l, r, m = HORN, drop = 0.02) => limb(B, [[p[0], p[1], p[2], r, r * 0.9], [p[0], p[1], p[2] + l * 0.5, r * 0.6], [p[0], p[1] - drop, p[2] + l, 0.004]], m, { N: 4, M: 9 });

  // --- the creatures that walk on two legs: built with the hips at the origin, looking along z ----------------
  function strawberry(B, y = 0.36, k = 1) {
    turned(B, [0, y, 0], [[-0.42, 0.001], [-0.38, 0.09], [-0.2, 0.25], [0.02, 0.35], [0.18, 0.335], [0.28, 0.2], [0.3, 0.001]].map((q) => q.map((v) => v * k)), BERRY, 26);
    for (let i = 0; i < 46; i++) { const f = (i + 0.5) / 46, h = -0.36 + 0.58 * f, r = 0.35 * Math.sin(Math.min(1, (h + 0.42) / 0.46) * Math.PI / 2) * (h > 0.16 ? 0.93 : 1), a = i * 2.4; egg(B, Math.cos(a) * r * k, y + h * k, Math.sin(a) * r * k, 0.017 * k, SEED, 1.4, 5); }
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, c = Math.cos(a) * k, s = Math.sin(a) * k; limb(B, [[0, y + 0.3 * k, 0, 0.03 * k], [c * 0.16, y + 0.32 * k, s * 0.16, 0.05 * k, 0.012], [c * 0.32, y + 0.2 * k, s * 0.32, 0.004]], LEAF, { N: 3, M: 7 }); }
    limb(B, [[0, y + 0.28 * k, 0, 0.025 * k], [0.02, y + 0.42 * k, 0, 0.02 * k], [0.09 * k, y + 0.52 * k, 0.02, 0.018 * k]], LEAF, { N: 4, M: 7 });
  }
  const WALKERS = {
    strawberry: { k: 1.1, legs: "claw", make(B) { strawberry(B); eyes(B, 0.11, 0.42, 0.3, 0.05); } },
    finch: { k: 1.15, legs: "claw", make(B) {                                   // a goldfinch, as tall as a horse
      hull(B, [{ z: -0.34, y: 0.12, h: 0.1, w: 0.1 }, { z: -0.2, y: 0.16, h: 0.34, w: 0.32 }, { z: 0.02, y: 0.22, h: 0.46, w: 0.42 }, { z: 0.2, y: 0.34, h: 0.36, w: 0.34 }, { z: 0.28, y: 0.44, h: 0.1, w: 0.1 }], ([, y]) => (y < 0.16 ? WHITE : BROWN), { N: 18, M: 24 });
      for (const s of [-1, 1]) hull(B, [{ z: -0.5, y: 0.14, h: 0.05, w: 0.02 }, { z: -0.2, y: 0.22, h: 0.24, w: 0.05 }, { z: 0.1, y: 0.3, h: 0.22, w: 0.05 }, { z: 0.16, y: 0.32, h: 0.06, w: 0.02 }], ([, , z]) => (z > -0.12 && z < -0.02 ? YELLOW : BLACK), { N: 14, M: 12, x: s * 0.205 });
      limb(B, [[0, 0.13, -0.3, 0.07, 0.03], [0, 0.1, -0.5, 0.08, 0.02], [0, 0.06, -0.7, 0.06, 0.01]], BLACK, { N: 4, M: 10 });
      egg(B, 0, 0.62, 0.26, 0.165, WHITE, 1, 18); egg(B, 0, 0.66, 0.2, 0.155, BLACK, 1, 16); egg(B, 0, 0.615, 0.315, 0.125, plain([0.75, 0.04, 0.02], 0.5), 1, 14);
      beak(B, [0, 0.6, 0.41], 0.2, 0.055, plain([0.9, 0.8, 0.6], 0.4)); for (const s of [-1, 1]) egg(B, s * 0.12, 0.65, 0.34, 0.028, EYE, 1, 8);
    } },
    owl: { k: 1.1, legs: "claw", make(B) { owl(B, -0.12); } },
    fish: { k: 1.1, legs: "claw", make(B) {                                     // on a walk
      hull(B, [{ z: -0.5, y: 0.22, h: 0.08, w: 0.05 }, { z: -0.3, y: 0.22, h: 0.22, w: 0.16 }, { z: 0.0, y: 0.22, h: 0.44, w: 0.3 }, { z: 0.3, y: 0.24, h: 0.38, w: 0.28 }, { z: 0.5, y: 0.24, h: 0.2, w: 0.17 }, { z: 0.55, y: 0.24, h: 0.1, w: 0.1 }], ([, y, z], f) => (y < 0.12 ? PINK2 : (Math.floor(z * 16) + Math.floor(f * 16)) % 2 ? BLUE2 : STEEL), { N: 26, M: 26 });
      const fin = (P, m) => sheet(B, P, m);
      fin([[[0, 0.24, -0.46], [0, 0.2, -0.46]], [[0, 0.52, -0.78], [0, 0.22, -0.66]], [[0, 0.22, -0.66], [0, -0.08, -0.78]]], PINK);
      fin([[[0, 0.4, 0.2], [0, 0.38, -0.2]], [[0, 0.62, 0.02], [0, 0.5, -0.28]]], PINK); for (const s of [-1, 1]) fin([[[s * 0.14, 0.2, 0.22], [s * 0.14, 0.12, 0.12]], [[s * 0.3, 0.1, 0.04], [s * 0.24, 0.02, 0.0]]], PINK);
      eyes(B, 0.115, 0.31, 0.36, 0.045); limb(B, [[-0.07, 0.2, 0.53, 0.018], [0, 0.18, 0.575, 0.022], [0.07, 0.2, 0.53, 0.018]], PINK, { N: 4, M: 7 });
    } },
    egg: { k: 1.1, legs: "stalk", make(B) {                                     // cracked, a light inside, an arrow through it
      turned(B, [0, 0.34, 0], [[-0.38, 0.001], [-0.32, 0.17], [-0.12, 0.29], [0.08, 0.3], [0.28, 0.2], [0.4, 0.06], [0.42, 0.001]], SHELL, 26);
      const P = Array.from({ length: 15 }, (_, i) => { const a = i / 14 * Math.PI * 2, r = 0.13 * (0.75 + 0.5 * chance(i % 14, 4)); return [Math.cos(a) * r, 0.36 + Math.sin(a) * r * 1.1, 0.302 - 0.6 * r * r]; });
      sheet(B, [P, P.map(() => [0, 0.36, 0.307])], DARK); egg(B, 0, 0.34, 0.275, 0.055, FIRE, 1, 8);
      rod(B, [-0.5, 0.62, -0.14], [0.5, 0.2, 0.1], 0.013, WOOD, 6); limb(B, [[0.46, 0.215, 0.09, 0.035, 0.01], [0.58, 0.165, 0.12, 0.002]], STEEL, { N: 2, M: 4 }); for (let i = 0; i < 3; i++) box(B, -0.44 + i * 0.04, 0.6 - i * 0.017, -0.125 + i * 0.01, 0.03, 0.11, 0.008, PINK);
    } },
    helmet: { k: 1.1, legs: "stalk", make(B) {                                  // and nobody in it
      turned(B, [0, 0.26, 0], [[-0.2, 0.33], [-0.17, 0.36], [-0.12, 0.31], [0.1, 0.31], [0.28, 0.22], [0.36, 0.08], [0.38, 0.001]], STEEL, 26);
      hull(B, [{ z: 0.18, y: 0.2, h: 0.28, w: 0.46 }, { z: 0.34, y: 0.18, h: 0.2, w: 0.24 }, { z: 0.44, y: 0.15, h: 0.04, w: 0.04 }], BLADE, { N: 8, M: 18 });
      for (const s of [-1, 1]) { box(B, s * 0.13, 0.345, 0.27, 0.15, 0.028, 0.05, DARK); egg(B, s * 0.12, 0.345, 0.285, 0.02, FIRE, 1, 6); egg(B, s * 0.315, 0.3, 0, 0.045, GOLD, 1, 10); }
      limb(B, [[0, 0.62, 0.02, 0.02], [0, 0.82, -0.1, 0.07, 0.05], [0, 0.78, -0.36, 0.06, 0.05], [0, 0.56, -0.5, 0.005]], PINK, { N: 5, M: 10 });      // its plume
    } },
    lute: { k: 1.15, legs: "stalk", make(B) {
      const ribs = (p, f) => (Math.floor(f * 18) % 2 ? WOOD : BROWN);
      hull(B, [{ z: -0.36, y: 0.2, h: 0.05, w: 0.1 }, { z: -0.28, y: 0.2, h: 0.28, w: 0.5 }, { z: -0.05, y: 0.22, h: 0.34, w: 0.62 }, { z: 0.2, y: 0.24, h: 0.22, w: 0.4 }, { z: 0.42, y: 0.28, h: 0.06, w: 0.1 }], ribs, { N: 18, M: 36 });
      limb(B, [[0, 0.3, 0.3, 0.05, 0.03], [0, 0.4, 0.62, 0.04, 0.025], [0, 0.48, 0.84, 0.045, 0.025]], DARK, { N: 3, M: 8 }); limb(B, [[0, 0.48, 0.82, 0.045, 0.025], [0, 0.66, 0.76, 0.05, 0.02]], WOOD, { N: 2, M: 8 });
      for (let i = 0; i < 5; i++) { const x = (i - 2) * 0.016; rod(B, [x * 2, 0.39, -0.24], [x, 0.5, 0.82], 0.003, GOLD, 4); rod(B, [-0.08, 0.52 + i * 0.03, 0.8 - i * 0.01], [0.08, 0.52 + i * 0.03, 0.8 - i * 0.01], 0.008, BONE, 5); }
      turned(B, [0, 0.365, -0.02], [[0.02, 0.09], [0.026, 0.075], [0.022, 0.001]], DARK, 18);
    } },
    treeman: { k: 1.75, legs: "trunk", make: treeman }, "treeman ghost": { k: 1.75, legs: "trunk ghost", make: (B) => treeman(B, { ...plain([0.2, 0.4, 0.6], 0.5), e: [0.12, 0.5, 0.95] }) },
  };
  function owl(B, y0, k = 1) {
    const M = ([x, y, z]) => (Math.floor(y * 22 / k) + Math.floor(x * 18 / k)) % 2 ? BROWN : plain([0.5, 0.32, 0.17], 0.65);
    hull(B, [{ z: -0.24, y: 0.4, h: 0.2, w: 0.2 }, { z: -0.14, y: 0.42, h: 0.72, w: 0.46 }, { z: 0.04, y: 0.44, h: 0.82, w: 0.54 }, { z: 0.16, y: 0.44, h: 0.66, w: 0.42 }, { z: 0.21, y: 0.44, h: 0.3, w: 0.2 }].map((q) => ({ z: q.z * k, y: y0 + q.y * k, h: q.h * k, w: q.w * k })), M, { N: 16, M: 26 });
    for (const s of [-1, 1]) {
      turned_z(B, [s * 0.115 * k, y0 + 0.64 * k, 0.17 * k], [[0.0, 0.12 * k], [0.035 * k, 0.1 * k], [0.02 * k, 0.001]], SHELL); egg(B, s * 0.115 * k, y0 + 0.64 * k, 0.185 * k, 0.05 * k, YELLOW, 1, 10); egg(B, s * 0.115 * k, y0 + 0.64 * k, 0.215 * k, 0.03 * k, EYE, 1, 8);
      limb(B, [[s * 0.15 * k, y0 + 0.78 * k, 0.05 * k, 0.05 * k], [s * 0.21 * k, y0 + 0.95 * k, 0.04 * k, 0.004]], BROWN, { N: 3, M: 7 });
    }
    beak(B, [0, y0 + 0.57 * k, 0.2 * k], 0.07 * k, 0.03 * k, HORN, 0.05 * k);
  }
  function turned_z(B, c, prof, m, N = 18) { sheet(B, Array.from({ length: N + 1 }, (_, i) => { const a = i / N * Math.PI * 2; return prof.map(([z, r]) => [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, c[2] + z]); }), m); }
  // The tree man: an eggshell broken open behind, a tavern inside, a pale face looking round, bagpipes on his hat.
  function treeman(B, all = null) {
    const m = (q) => all || q;
    hull(B, [{ z: -0.42, y: 0.28, h: 0.36, w: 0.36 }, { z: -0.25, y: 0.26, h: 0.52, w: 0.5 }, { z: 0.0, y: 0.26, h: 0.56, w: 0.54 }, { z: 0.24, y: 0.3, h: 0.4, w: 0.38 }, { z: 0.34, y: 0.34, h: 0.14, w: 0.14 }], m(SHELL), { N: 18, M: 26 });
    const rim = Array.from({ length: 19 }, (_, i) => { const a = i / 18 * Math.PI * 2, r = 0.165 * (0.85 + 0.35 * chance(i % 18, 9)); return [Math.cos(a) * r, 0.28 + Math.sin(a) * r, -0.428]; });
    sheet(B, [rim, rim.map(() => [0, 0.28, -0.432])], m(DARK)); if (!all) { egg(B, -0.05, 0.25, -0.43, 0.035, FIRE, 1, 6); egg(B, 0.07, 0.29, -0.43, 0.022, FIRE, 1, 6); }
    limb(B, [[0, 0.4, 0.24, 0.09], [0, 0.5, 0.36, 0.075], [0, 0.58, 0.42, 0.08]], m(SHELL), { N: 4, M: 12 });
    hull(B, [{ z: 0.3, y: 0.68, h: 0.2, w: 0.18 }, { z: 0.4, y: 0.67, h: 0.3, w: 0.26 }, { z: 0.5, y: 0.65, h: 0.26, w: 0.22 }, { z: 0.55, y: 0.64, h: 0.12, w: 0.1 }], m(SKIN), { N: 12, M: 20 });
    if (!all) { eyes(B, 0.055, 0.69, 0.52, 0.026); limb(B, [[0, 0.68, 0.54, 0.018], [0, 0.63, 0.585, 0.022], [0, 0.615, 0.55, 0.01]], SKIN, { N: 3, M: 8 }); limb(B, [[-0.05, 0.575, 0.525, 0.01], [0, 0.565, 0.545, 0.012], [0.05, 0.58, 0.525, 0.008]], PINK, { N: 3, M: 6 }); }
    turned(B, [0, 0.83, 0.4], [[-0.02, 0.001], [-0.02, 0.36], [0.015, 0.365], [0.02, 0.001]], m(STONE), 28);
    limb(B, [[-0.02, 0.87, 0.34, 0.08], [0.0, 0.98, 0.38, 0.14, 0.11], [0.02, 1.1, 0.43, 0.12, 0.1], [0.02, 1.2, 0.46, 0.04]], m(PINK), { N: 6, M: 16 });      // the bagpipes
    for (const s of [-1, 0, 1]) rod(B, [s * 0.03, 1.16, 0.45], [s * 0.16, 1.42, 0.4 + 0.05 * s], 0.016, m(PINK2), 7, 0.03);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) limb(B, [[s * 0.22, 0.3 - i * 0.05, -0.1 + i * 0.16, 0.035], [s * (0.36 + i * 0.03), 0.36 + i * 0.06, -0.14 + i * 0.2, 0.02], [s * 0.46, 0.52 - i * 0.12, -0.22 + i * 0.28, 0.003]], m(BARK), { N: 3, M: 6 });      // branches grown through it
  }
  // Their legs: [upper, lower], each down from its joint.
  const LEG = { upper: 0.27, lower: 0.3 };
  const bird_leg = (up, low, r) => [(B) => limb(B, [[0, 0.04, 0, r * 1.9], [0, -0.1, 0, r * 1.6], [0, -LEG.upper, 0, r]], up, { N: 4, M: 9 }), (B) => {
    limb(B, [[0, 0.01, 0, r * 1.05], [0, -LEG.lower + 0.02, 0, r * 0.8]], low, { N: 2, M: 8 });
    for (const [x, z] of [[-0.07, 0.13], [0, 0.16], [0.07, 0.13], [0, -0.09]]) limb(B, [[0, -LEG.lower + 0.025, 0, r * 0.8], [x * 0.6, -LEG.lower + 0.03, z * 0.6, r * 0.6], [x, -LEG.lower + 0.004, z, 0.004]], low, { N: 3, M: 6 });
  }];
  const trunk = (m, boat) => [(B) => limb(B, [[0, 0.06, 0, 0.12], [0.02, -0.1, 0.01, 0.085], [0, -LEG.upper, 0, 0.06]], m, { N: 5, M: 10 }), (B) => {
    limb(B, [[0, 0.02, 0, 0.065], [-0.015, -0.12, 0, 0.055], [0, -LEG.lower + 0.04, 0, 0.07]], m, { N: 4, M: 10 });
    limb(B, [[0, -0.02, 0, 0.03], [0.1, 0.06, -0.04, 0.02], [0.17, 0.18, -0.06, 0.003]], m, { N: 3, M: 6 });
    hull(B, [{ z: -0.2, y: -LEG.lower + 0.07, h: 0.05, w: 0.04 }, { z: -0.12, y: -LEG.lower + 0.045, h: 0.08, w: 0.13 }, { z: 0.08, y: -LEG.lower + 0.045, h: 0.08, w: 0.14 }, { z: 0.24, y: -LEG.lower + 0.08, h: 0.05, w: 0.03 }], boat, { N: 10, M: 14 });      // he stands in two boats
  }];
  const GHOSTLY = { ...plain([0.2, 0.4, 0.6], 0.5), e: [0.1, 0.4, 0.8] };
  const LEGS = { claw: bird_leg(PINK2, plain([0.8, 0.42, 0.2], 0.5), 0.026), stalk: bird_leg(GREY, SKIN, 0.034), trunk: trunk(BARK, BLUE), "trunk ghost": trunk(GHOSTLY, GHOSTLY) };

  // --- and the ones on four: an elephant, and the white giraffe --------------------------------------------------
  const BEASTS = {
    elephant: { hip: 0.5, up: 0.27, low: 0.26, at: [0.15, 0.27, -0.3], body(B) { hull(B, [{ z: -0.5, y: 0.1, h: 0.2, w: 0.2 }, { z: -0.38, y: 0.12, h: 0.52, w: 0.46 }, { z: 0, y: 0.14, h: 0.64, w: 0.56 }, { z: 0.34, y: 0.18, h: 0.5, w: 0.44 }, { z: 0.42, y: 0.2, h: 0.2, w: 0.2 }], GREY, { N: 18, M: 26 }); limb(B, [[0, 0.22, -0.48, 0.02], [0, 0.04, -0.58, 0.015], [0, -0.16, -0.58, 0.022]], GREY, { N: 4, M: 6 });
      box(B, 0, 0.5, 0, 0.34, 0.2, 0.36, PINK); for (const s of [-1, 1]) sheet(B, [[[s * 0.17, 0.47, 0.18], [s * 0.17, 0.47, -0.18]], [[s * 0.31, 0.2, 0.18], [s * 0.31, 0.2, -0.18]]], PINK); turned(B, [0, 0.6, 0], [[0, 0.24], [0.08, 0.16], [0.2, 0.02], [0.24, 0.001]], BLUE, 14);
      egg(B, 0, 0.3, 0.52, 0.2, GREY, 1.1, 16); eyes(B, 0.14, 0.36, 0.62, 0.022);
      limb(B, [[0, 0.28, 0.66, 0.09], [0, 0.08, 0.78, 0.065], [0, -0.16, 0.8, 0.05], [0, -0.3, 0.9, 0.035], [0, -0.24, 1.0, 0.028]], GREY, { N: 6, M: 12 });
      for (const s of [-1, 1]) { limb(B, [[s * 0.09, 0.2, 0.66, 0.025], [s * 0.13, 0.08, 0.8, 0.02], [s * 0.1, 0.12, 0.96, 0.003]], BONE, { N: 4, M: 7 }); sheet(B, [[[s * 0.15, 0.46, 0.46], [s * 0.15, 0.16, 0.5]], [[s * 0.4, 0.48, 0.32], [s * 0.38, 0.1, 0.36]], [[s * 0.46, 0.34, 0.26], [s * 0.4, 0.2, 0.28]]], (i, j) => GREY); } }, leg: [0.1, 0.085, GREY] },
    giraffe: { hip: 0.62, up: 0.33, low: 0.33, at: [0.1, 0.24, -0.24], body(B) { const W = WHITE, S = plain([0.76, 0.7, 0.6], 0.55), spots = ([x, y, z]) => (chance(Math.floor(y * 14), Math.floor(z * 12) + (x > 0 ? 5 : 0)) > 0.62 ? S : W);
      hull(B, [{ z: -0.36, y: 0.04, h: 0.14, w: 0.14 }, { z: -0.28, y: 0.05, h: 0.32, w: 0.28 }, { z: 0.05, y: 0.09, h: 0.38, w: 0.32 }, { z: 0.26, y: 0.14, h: 0.34, w: 0.26 }, { z: 0.33, y: 0.18, h: 0.12, w: 0.1 }], spots, { N: 18, M: 24 });
      limb(B, [[0, 0.1, 0.22, 0.12, 0.14], [0, 0.42, 0.38, 0.075, 0.09], [0, 0.86, 0.5, 0.055, 0.065], [0, 1.02, 0.54, 0.055]], (f, a) => (chance(Math.floor(f * 12), Math.floor(a * 6)) > 0.66 ? S : W), { N: 8, M: 14 });
      hull(B, [{ z: 0.46, y: 1.05, h: 0.1, w: 0.09 }, { z: 0.54, y: 1.06, h: 0.16, w: 0.14 }, { z: 0.68, y: 1.01, h: 0.1, w: 0.09 }, { z: 0.8, y: 0.97, h: 0.07, w: 0.075 }, { z: 0.83, y: 0.97, h: 0.03, w: 0.03 }], W, { N: 12, M: 16 }); eyes(B, 0.055, 1.08, 0.6, 0.018);
      for (const s of [-1, 1]) { rod(B, [s * 0.03, 1.12, 0.53], [s * 0.04, 1.23, 0.51], 0.012, S, 6); egg(B, s * 0.04, 1.235, 0.51, 0.02, BROWN, 1, 6); limb(B, [[s * 0.06, 1.1, 0.5, 0.02, 0.01], [s * 0.15, 1.13, 0.47, 0.004]], W, { N: 3, M: 6 }); }
      limb(B, [[0, 0.12, -0.34, 0.016], [0, -0.1, -0.42, 0.012], [0, -0.24, -0.42, 0.026]], S, { N: 3, M: 6 }); }, leg: [0.06, 0.042, WHITE] },
  };

  // --- Mars's runners, in other clothes -------------------------------------------------------------------------
  // The bird with the cauldron on its head (the Prince of Hell's people), and the hare that hunts the hunters.
  const NAVY = plain([0.07, 0.2, 0.42], 0.4);
  KINDRED.birdman = { k: 1.02, lean: 0.5, skin: plain([0.16, 0.38, 0.62], 0.4), dark: NAVY, spots: [0.4, 1.2, 2.4], thin: 1.25, glow: [0.2, 0.5, 1.4], tame: true, head(B) {
    egg(B, 0, 0.08, 0.02, 0.125, KINDRED.birdman.skin, 1.1, 16); beak(B, [0, 0.06, 0.11], 0.34, 0.06, HORN, 0.07); for (const s of [-1, 1]) { egg(B, s * 0.075, 0.12, 0.095, 0.036, YELLOW, 1, 10); egg(B, s * 0.083, 0.122, 0.12, 0.019, EYE, 1, 8); }
    turned(B, [0, 0.19, 0], [[-0.02, 0.14], [0.02, 0.17], [0.12, 0.19], [0.22, 0.16], [0.23, 0.18], [0.25, 0.17], [0.22, 0.001]], STEEL, 22); for (const s of [-1, 1]) rod(B, [s * 0.08, 0.4, 0], [s * 0.11, 0.56, 0], 0.016, STEEL, 6); } };
  KINDRED.hare = { k: 1.32, lean: 0.55, skin: plain([0.4, 0.25, 0.13], 0.6), dark: plain([0.2, 0.11, 0.06], 0.6), spots: [2.4, 0.5, 0.1], thin: 1.35, glow: [1.4, 0.35, 0.1], tame: true, head(B) {
    const f = KINDRED.hare.skin; hull(B, [{ z: -0.14, y: 0.12, h: 0.14, w: 0.13 }, { z: -0.04, y: 0.12, h: 0.25, w: 0.23 }, { z: 0.09, y: 0.09, h: 0.21, w: 0.2 }, { z: 0.2, y: 0.05, h: 0.12, w: 0.12 }, { z: 0.23, y: 0.05, h: 0.04, w: 0.04 }], f, { N: 14, M: 20 });
    for (const s of [-1, 1]) { limb(B, [[s * 0.05, 0.2, -0.03, 0.035, 0.025], [s * 0.085, 0.4, -0.1, 0.055, 0.022], [s * 0.1, 0.62, -0.2, 0.006]], f, { N: 6, M: 10 }); limb(B, [[s * 0.052, 0.22, 0.0, 0.016, 0.006], [s * 0.086, 0.4, -0.078, 0.032, 0.006], [s * 0.098, 0.57, -0.17, 0.004]], PINK2, { N: 5, M: 7 }); egg(B, s * 0.09, 0.13, 0.09, 0.034, FIRE, 1, 8); box(B, s * 0.013, -0.02, 0.215, 0.022, 0.06, 0.012, WHITE); }
    egg(B, 0, 0.075, 0.232, 0.022, PINK, 1, 8); limb(B, [[-0.2, -0.16, 0.1, 0.02], [0.0, -0.22, 0.17, 0.03], [0.2, -0.14, 0.14, 0.055], [0.26, -0.06, 0.16, 0.075]], GOLD, { N: 6, M: 10 }); } };      // and its horn

  // --- what stands along the road ---------------------------------------------------------------------------------
  const ball = (B, x, y, z, r, m, sy = 1, N = 16) => egg(B, x, y, z, r, m, sy, N);
  const spike = (B, c, y0, y1, r, m, out = 0.4) => { for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; limb(B, [[c[0], y0, c[1], r], [c[0] + Math.cos(a) * out * 0.8, (y0 + y1) / 2, c[1] + Math.sin(a) * out * 0.8, r * 0.7], [c[0] + Math.cos(a) * out, y1, c[1] + Math.sin(a) * out, 0.005]], m, { N: 3, M: 6 }); } };
  const SCENE = {
    // paradise
    fountain: [1.0, 1.4, 1.6, (B) => {                                          // the pink fountain of life, with the owl in its door
      ball(B, 0, -0.1, 0, 1.25, BLUE, 0.5); for (let i = 0; i < 16; i++) ball(B, Math.cos(i * 2.4) * 1.0, 0.2 + 0.16 * chance(i), Math.sin(i * 2.4) * 1.0, 0.12 + 0.12 * chance(i, 2), i % 3 ? CRYSTAL : STONE, 0.8, 8);
      turned(B, [0, 0.4, 0], [[0, 0.62], [0.12, 0.66], [0.2, 0.42], [0.7, 0.36], [0.8, 0.6], [0.9, 0.62], [1.0, 0.3], [1.3, 0.22], [1.4, 0.4], [1.5, 0.38], [1.62, 0.16], [2.3, 0.1], [3.0, 0.001]], PINK, 24);
      turned_z(B, [0, 0.82, 0.36], [[0, 0.17], [0.04, 0.16], [0.02, 0.001]], DARK); owl(B, 0.71, 0.16 / 0.9); spike(B, [0, 0], 1.25, 1.95, 0.07, PINK2, 0.72); spike(B, [0, 0], 1.85, 2.5, 0.05, PINK, 0.48);
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.78; limb(B, [[Math.cos(a) * 0.55, 1.28, Math.sin(a) * 0.55, 0.02], [Math.cos(a) * 0.85, 1.2, Math.sin(a) * 0.85, 0.018], [Math.cos(a) * 1.02, 0.4, Math.sin(a) * 1.02, 0.012]], CRYSTAL, { N: 5, M: 6 }); } }],
    dragon: [1.0, 1.1, 1.6, (B) => {                                            // a dragon tree
      limb(B, [[0, -0.4, 0, 0.2], [0.05, 0.5, 0, 0.13], [0, 1.1, 0, 0.14]], BARK, { N: 6, M: 12 });
      for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.35 + 0.5 * chance(i, 1), x = Math.cos(a) * r, z = Math.sin(a) * r, y = 1.75 + 0.28 * chance(i, 2); limb(B, [[0, 1.0, 0, 0.1], [x * 0.5, 1.35, z * 0.5, 0.06], [x, y, z, 0.05]], BARK, { N: 4, M: 7 }); for (let j = 0; j < 12; j++) { const b = j / 12 * Math.PI * 2, e = 0.3 + 0.08 * chance(i, j); limb(B, [[x, y, z, 0.035, 0.012], [x + Math.cos(b) * e * 0.7, y + 0.18, z + Math.sin(b) * e * 0.7, 0.03, 0.008], [x + Math.cos(b) * e, y + 0.08, z + Math.sin(b) * e, 0.002]], LEAF, { N: 2, M: 5 }); } } }],
    "great owl": [0.9, 1.6, 2.3, (B) => { owl(B, 0.0); limb(B, [[0, -0.4, 0, 0.3], [0, 0.05, 0, 0.24]], BARK, { N: 2, M: 10 }); }],
    // the garden
    "great berry": [0.9, 2.4, 3.6, (B) => { strawberry(B, 0.36); }],
    "pink tower": [1.2, 1.0, 1.5, (B) => { turned(B, [0, 0, 0], [[-0.5, 0.9], [0.1, 0.85], [0.35, 0.5], [0.9, 0.34], [1.3, 0.75], [1.8, 0.92], [2.3, 0.72], [2.6, 0.26], [3.1, 0.2], [3.3, 0.36], [3.5, 0.2], [4.6, 0.001]], (j) => (j === 3 || j === 9 ? BLUE : j > 6 ? PINK2 : PINK), 26); spike(B, [0, 0], 2.5, 3.5, 0.09, BLUE, 0.95); for (let i = 0; i < 5; i++) { const a = i / 5 * 6.28; turned_z(B, [0, 0, 0], [], PINK); ball(B, Math.cos(a) * 0.88, 1.8, Math.sin(a) * 0.88, 0.14, DARK, 1.3, 8); } }],
    "blue tower": [1.2, 1.0, 1.5, (B) => { ball(B, 0, 0.75, 0, 1.0, BLUE, 1, 22); turned(B, [0, 0, 0], [[0.65, 1.03], [0.85, 1.04]], GOLD, 26); turned(B, [0, 1.6, 0], [[0, 0.4], [0.3, 0.2], [0.7, 0.3], [0.9, 0.5], [1.0, 0.2], [2.4, 0.001]], PINK, 20); limb(B, [[-0.75, 2.9, 0, 0.005], [-0.6, 2.4, 0, 0.09], [0, 2.15, 0, 0.14], [0.6, 2.4, 0, 0.09], [0.75, 2.9, 0, 0.005]], BLUE2, { N: 6, M: 10 }); turned_z(B, [0, 0.5, 0.93], [[0, 0.26], [0.08, 0.24], [0.05, 0.001]], DARK); }],
    globe: [0.9, 1.0, 1.5, (B) => { limb(B, [[0, -0.3, 0, 0.1], [0.1, 0.5, 0, 0.07], [0, 1.0, 0, 0.1]], LEAF, { N: 5, M: 9 }); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.28, c = Math.cos(a), s = Math.sin(a); limb(B, [[0, 0.98, 0, 0.06], [c * 0.5, 1.02, s * 0.5, 0.16, 0.03], [c * 0.85, 1.35, s * 0.85, 0.01]], i % 2 ? PINK : PINK2, { N: 4, M: 8 }); } ball(B, 0, 1.65, 0, 0.7, CRYSTAL, 1, 24); for (let i = 0; i < 5; i++) limb(B, [[0, 2.35, 0, 0.012], [Math.cos(i * 1.256) * 0.5, 2.15, Math.sin(i * 1.256) * 0.5, 0.008], [Math.cos(i * 1.256) * 0.71, 1.65, Math.sin(i * 1.256) * 0.71, 0.004]], GOLD, { N: 5, M: 5 }); }],
    mussel: [1.0, 1.1, 1.6, (B) => { for (const s of [-1, 1]) hull(B, [{ z: -0.9, y: 0, h: 0.05, w: 0.1 }, { z: -0.5, y: 0.02, h: 0.2, w: 0.7 }, { z: 0.2, y: 0.02, h: 0.28, w: 0.95 }, { z: 0.8, y: 0, h: 0.1, w: 0.5 }, { z: 0.9, y: 0, h: 0.03, w: 0.1 }].map((q) => ({ ...q, y: s > 0 ? 0.42 - q.z * 0.42 + q.y : 0.1 + q.y })), ([, y], f) => (Math.floor(f * 30) % 5 ? BLACK : NAVY), { N: 16, M: 30 }); for (const p of [[0, 0.3, 0.45], [0.2, 0.28, 0.2], [-0.2, 0.3, 0.3]]) ball(B, ...p, 0.12, WHITE, 1, 12); }],
    // hell
    harp: [0.9, 1.4, 1.9, (B) => { limb(B, [[-0.6, -0.2, 0, 0.14], [-0.35, 0.7, 0, 0.12], [0.3, 1.9, 0, 0.09]], WOOD, { N: 5, M: 12 }); limb(B, [[0.3, 1.9, 0, 0.08], [0.1, 2.15, 0, 0.09], [-0.3, 2.0, 0, 0.07], [-0.75, 2.45, 0, 0.06]], WOOD, { N: 6, M: 10 }); limb(B, [[-0.75, 2.45, 0, 0.05], [-0.85, 1.3, 0, 0.06], [-0.6, 0.0, 0, 0.07]], GOLD, { N: 5, M: 10 }); for (let i = 0; i < 12; i++) { const f = i / 12; rod(B, [-0.5 + f * 0.7, 0.3 + f * 1.5, 0], [-0.68 + f * 0.85, 2.33 - Math.sin(f * 3.1) * 0.28, 0], 0.008, GOLD, 4); } }],
    "great lute": [1.0, 1.8, 2.5, (B) => { const C = { make: WALKERS.lute.make }; C.make(B); }],
    "great treeman": [1.3, 2.0, 2.6, (B) => { treeman_up(B); }],
    ruin: [1.3, 1.2, 1.9, (B) => {                                              // a house on fire
      for (const [x, z, h, w] of [[-0.6, 0, 1.7, 0.75], [0.25, -0.15, 1.1, 0.9], [0.95, 0.1, 2.1, 0.5]]) { box(B, x, h / 2 - 0.2, z, w, h + 0.4, 0.8, plain([0.045, 0.025, 0.022], 0.8)); for (let i = 0; i < 4; i++) box(B, x + (i - 1.5) * w * 0.27, h + 0.08 * chance(i, x), z, w * 0.2, 0.2 + 0.25 * chance(i, 3), 0.7, plain([0.05, 0.028, 0.022], 0.8)); for (let i = 0; i * 0.5 + 0.35 < h; i++) for (const s of [-1, 1]) if (chance(i + x, s) > 0.25) box(B, x + s * w * 0.22, 0.35 + i * 0.5, z + 0.4, w * 0.2, 0.24, 0.03, FIRE); } box(B, 0.25, 0.1, 0.3, 0.34, 0.6, 0.04, FIRE); }],
    gallows: [0.8, 1.2, 1.6, (B) => { limb(B, [[0, -0.3, 0, 0.1], [0.06, 1.1, 0, 0.08], [0, 2.3, 0, 0.05]], BARK, { N: 5, M: 9 }); for (let i = 0; i < 7; i++) { const a = i * 2.4, y = 1.0 + i * 0.2; limb(B, [[0.03, y, 0, 0.05], [Math.cos(a) * 0.45, y + 0.3, Math.sin(a) * 0.45, 0.03], [Math.cos(a) * 0.95, y + 0.35, Math.sin(a) * 0.95, 0.004]], BARK, { N: 4, M: 6 }); } limb(B, [[0.75, 1.75, 0, 0.012], [0.78, 1.35, 0, 0.012]], GOLD, { N: 2, M: 5 }); turned(B, [0.78, 0.95, 0], [[0, 0.14], [0.05, 0.16], [0.3, 0.16], [0.36, 0.1], [0.4, 0.001]], FIRE, 10); for (let i = 0; i < 6; i++) rod(B, [0.78 + Math.cos(i) * 0.17, 0.94, Math.sin(i) * 0.17], [0.78 + Math.cos(i) * 0.17, 1.28, Math.sin(i) * 0.17], 0.015, DARK, 4); }],
  };
  function treeman_up(B) {                                                      // the tree man standing, as he does in the painting
    const up = { vert: (p, ...r) => B.vert([p[0], p[1] + 0.5, p[2]], ...r) };
    const lifted = Object.create(B, { vert: { value: up.vert } });
    hull(lifted, [{ z: -0.42, y: 0.28, h: 0.36, w: 0.36 }, { z: -0.25, y: 0.26, h: 0.52, w: 0.5 }, { z: 0.0, y: 0.26, h: 0.56, w: 0.54 }, { z: 0.24, y: 0.3, h: 0.4, w: 0.38 }, { z: 0.34, y: 0.34, h: 0.14, w: 0.14 }], SHELL, { N: 18, M: 26 });
    ball(B, 0, 0.78, -0.4, 0.13, FIRE, 1, 10); limb(B, [[0, 0.9, 0.24, 0.09], [0, 1.0, 0.36, 0.075], [0, 1.08, 0.42, 0.08]], SHELL, { N: 4, M: 12 });
    hull(lifted, [{ z: 0.3, y: 0.68, h: 0.2, w: 0.18 }, { z: 0.4, y: 0.67, h: 0.3, w: 0.26 }, { z: 0.5, y: 0.65, h: 0.26, w: 0.22 }, { z: 0.55, y: 0.64, h: 0.12, w: 0.1 }], SKIN, { N: 12, M: 20 }); eyes(B, 0.055, 1.19, 0.52, 0.026);
    turned(B, [0, 1.33, 0.4], [[-0.02, 0.001], [-0.02, 0.36], [0.015, 0.365], [0.02, 0.001]], STONE, 28); limb(B, [[-0.02, 1.37, 0.34, 0.08], [0.0, 1.48, 0.38, 0.14, 0.11], [0.02, 1.6, 0.43, 0.12, 0.1], [0.02, 1.7, 0.46, 0.04]], PINK, { N: 6, M: 16 });
    for (const s of [-1, 1]) { limb(B, [[s * 0.15, 0.62, 0, 0.11], [s * 0.26, 0.35, 0.04, 0.07], [s * 0.2, 0.08, 0, 0.09]], BARK, { N: 5, M: 10 }); hull(B, [{ z: -0.3, y: 0.06, h: 0.05, w: 0.04 }, { z: -0.15, y: 0.03, h: 0.12, w: 0.2 }, { z: 0.15, y: 0.03, h: 0.12, w: 0.2 }, { z: 0.34, y: 0.08, h: 0.05, w: 0.04 }], BLUE, { N: 10, M: 14, x: s * 0.2 }); for (let i = 0; i < 3; i++) limb(B, [[s * 0.2, 0.75, -0.1 + i * 0.16, 0.035], [s * 0.38, 0.88, -0.14 + i * 0.2, 0.02], [s * 0.5, 1.08 - i * 0.1, -0.2 + i * 0.26, 0.003]], BARK, { N: 3, M: 6 }); }
  }
  const PANELS = [["fountain", "tree", "dragon", "great owl", "tree", "dragon", "globe", "tree", "fountain", "dragon", "tree"],
                  ["great berry", "pink tower", "globe", "tree", "blue tower", "great berry", "mussel", "great owl", "pink tower", "globe", "blue tower"],
                  ["ruin", "harp", "gallows", "great treeman", "ruin", "great lute", "gallows", "ruin", "harp", "great treeman", "ruin"]];
  for (const [name, [foot, small, large, make]] of Object.entries(SCENE)) { KINDS.push([name, 0, make, small, large]); FOOT[name] = foot; }
  PLANS.bosch = (g, y) => (art.ready ? [null] : PANELS[Math.round(g.bosch_part(y))]);
  SIGNS.bosch = (g, y) => [["PARADISE", [0.5, 0.3, 0.06], [0.9, 0.8, 0.6]], ["GARDEN", [0.6, 0.22, 0.24], [0.9, 0.8, 0.6]], ["HELL", [1.2, 0.35, 0.05], [1.8, 0.5, 0.1]]][Math.round(g.bosch_part(y))];
  Object.assign(LETTERS, { G: [" ####", "#", "#  ##", "#   #", " ####"], H: ["#   #", "#   #", "#####", "#   #", "#   #"] });
  LAMPS.bosch = ZERO;

  // --- the ears and their knife ---------------------------------------------------------------------------------
  function ears(B) {
    for (const s of [-1, 1]) {
      hull(B, [{ z: -0.42, y: 0.5, h: 0.4, w: 0.12 }, { z: -0.25, y: 0.56, h: 0.88, w: 0.2 }, { z: 0.02, y: 0.6, h: 1.02, w: 0.22 }, { z: 0.24, y: 0.66, h: 0.8, w: 0.18 }, { z: 0.34, y: 0.7, h: 0.4, w: 0.1 }], SKIN, { N: 16, M: 24, x: s * 0.17 });
      limb(B, [[s * 0.27, 0.22, -0.16, 0.03], [s * 0.29, 0.4, -0.32, 0.04], [s * 0.29, 0.8, -0.28, 0.045], [s * 0.28, 1.02, 0.02, 0.045], [s * 0.28, 0.82, 0.22, 0.04], [s * 0.29, 0.6, 0.1, 0.03]], PINK2, { N: 6, M: 9 });      // the rim of it
      egg(B, s * 0.265, 0.52, -0.06, 0.1, DARK, 1.2, 10);
    }
    sheet(B, [[[0.0, 0.42, 0.2], [0.0, 0.74, 0.2]], [[0.0, 0.34, 1.0], [0.0, 0.76, 1.0]], [[0.0, 0.42, 1.45], [0.0, 0.72, 1.5]], [[0.0, 0.66, 1.72], [0.0, 0.67, 1.73]]], BLADE);
    limb(B, [[0, 0.74, 0.2, 0.03], [0, 0.76, 1.0, 0.022], [0, 0.68, 1.7, 0.006]], BLADE, { N: 4, M: 8 }); box(B, 0, 0.6, 1.0, 0.012, 0.09, 0.07, GOLD);
    rod(B, [-0.4, 0.28, -0.05], [0.4, 0.28, -0.05], 0.04, STEEL, 8);
  }
  const ear_wheel = (B) => { for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, b = (i + 1) / 16 * 6.283; rod(B, [0, Math.cos(a), Math.sin(a)], [0, Math.cos(b), Math.sin(b)], 0.13, STEEL, 5); if (i % 2) rod(B, [0, 0, 0], [0, Math.cos(a), Math.sin(a)], 0.05, STEEL, 4); } };
  const PIPS = [[[0, 0]], [[-1, -1], [1, 1]], [[-1, -1], [0, 0], [1, 1]], [[-1, -1], [1, 1], [-1, 1], [1, -1]], [[-1, -1], [1, 1], [-1, 1], [1, -1], [0, 0]], [[-1, -1], [1, 1], [-1, 1], [1, -1], [-1, 0], [1, 0]]];
  function die(B) {
    box(B, 0, 0.5, 0, 1, 1, 1, BONE);
    const put = (n, f) => { for (const [a, b] of PIPS[n - 1]) egg(B, ...f(a * 0.25, b * 0.25), 0.085, DARK, 1, 7); };
    put(1, (a, b) => [a, 0.5 + b, -0.47]); put(6, (a, b) => [a, 0.5 + b, 0.47]); put(2, (a, b) => [-0.47, 0.5 + b, a]); put(5, (a, b) => [0.47, 0.5 + b, a]); put(3, (a, b) => [a, 0.97, b]);
  }

  const before = R.make_models;
  R.make_models = function () {
    before.call(this);
    this.bosch_sky = shader(this.gl, QUAD_VS, SKY_FS);
    for (const [n, w] of Object.entries(WALKERS)) this.model(`walker ${n}`, w.make);
    for (const [n, [up, low]] of Object.entries(LEGS)) { this.model(`leg ${n} upper`, up); this.model(`leg ${n} lower`, low); }
    for (const [n, b] of Object.entries(BEASTS)) {
      const [r0, r1, m] = b.leg;
      this.model(`beast ${n}`, b.body); this.model(`beast ${n} upper`, (B) => limb(B, [[0, 0.06, 0, r0 * 1.15], [0, -b.up * 0.5, 0, r0], [0, -b.up, 0, r1]], m, { N: 3, M: 12 }));
      this.model(`beast ${n} lower`, (B) => { limb(B, [[0, 0.01, 0, r1], [0, -b.low * 0.6, 0, r1 * 0.85], [0, -b.low + 0.01, 0, r1 * 1.1]], m, { N: 3, M: 12 }); turned(B, [0, -b.low, 0.005], [[-0.004, 0.001], [-0.004, r1 * 1.2], [0.05, r1 * 1.1]], BROWN, 12); });
    }
    for (const [n, f] of Object.entries({ "bosch ears": ears, "ear wheel": ear_wheel, die, "small berry": (B) => strawberry(B, 0.36) })) this.model(n, f);
    this.standing = [];
  };

  // --- the painting itself ------------------------------------------------------------------------------------------
  // Bosch's own figures, cut out of a photograph of the panels (js/boschart.js, a megabyte: fetched only when a ride
  // comes near), standing up like a paper theatre's; and the far part of each panel all round as the sky. Until that
  // file is there, or if it cannot be had, everything above stands in for it.
  const art = { asked: false, ready: false };
  X.bosch_art = art;
  const UNPAINT = `vec3 unpaint(vec3 c) { c = clamp(c, 0.0, 0.93); vec3 a = 2.43 * c - 2.51, b = 0.59 * c - 0.03; return (-b - sqrt(b * b - 0.56 * a * c)) / (2.0 * a) / 1.5; }`;
  R.unpaint = (c) => c.map((y) => { const a = 2.43 * y - 2.51, b = 0.59 * y - 0.03; return (-b - Math.sqrt(b * b - 0.56 * a * y)) / (2 * a) / 1.5; });
  const PAINTED_SKY_FS = UNPAINT + `
    uniform sampler2D u_back; uniform mat4 u_inv; uniform vec3 u_ahead; uniform vec3 u_fog; uniform float u_part;
    in vec2 v_ndc; out vec4 o;
    // One panel over and over, every other one in the mirror so that they join: wide, high: what it covers of the sky.
    vec3 panel(float az, float e, float wide, float high, vec4 where_) {
      float u = 1.0 - abs(mod(az / wide + 0.5, 2.0) - 1.0), v = 1.0 - e / high;
      vec3 c = textureLod(u_back, where_.xy + where_.zw * vec2(clamp(u, 0.002, 0.998), clamp(v, 0.004, 0.996)), 0.0).rgb;
      return c * (v < 0.0 ? max(0.6, 1.0 + v * 0.5) : 1.0);
    }
    void main() {
      vec4 a = u_inv * vec4(v_ndc, -1.0, 1.0), b = u_inv * vec4(v_ndc, 1.0, 1.0);
      vec3 dir = normalize(b.xyz / b.w - a.xyz / a.w), right = vec3(-u_ahead.z, 0.0, u_ahead.x);
      float e = atan(dir.y, length(dir.xz)), az = atan(dot(dir, right), dot(dir, u_ahead)), garden = min(u_part, 1.0), hell = max(u_part - 1.0, 0.0);
      float up = max(e, 0.0); vec3 c = vec3(0.0);
      if (garden < 1.0) c += panel(az + 0.12, up, 1.0472, 0.555, vec4(0.0, 0.0, 0.5, 0.4452)) * (1.0 - garden);
      if (garden > 0.0 && hell < 1.0) c += panel(az, up, 1.5708, 0.526, vec4(0.0, 0.4452, 1.0, 0.5548)) * garden * (1.0 - hell);
      if (hell > 0.0) c += panel(az - 0.1, up, 1.0472, 0.557, vec4(0.5, 0.0, 0.5, 0.4452)) * 1.25 * hell;
      c = mix(c * 1.06, mix(vec3(0.55, 0.58, 0.5), vec3(0.06, 0.05, 0.05), hell), 0.16);      // (far away: the traffic stands out against it)
      o = vec4(mix(unpaint(c), u_fog, e < 0.0 ? 1.0 : 0.85 * exp(-e * 70.0)), 1.0);
    }`;
  const CUT_VS = `uniform mat4 u_vp; in vec3 a_pos; in vec2 a_uv; in vec4 a_tint; out vec2 v_uv; out vec4 v_tint; out vec3 v_pos;
    void main() { v_uv = a_uv; v_tint = a_tint; v_pos = a_pos; gl_Position = u_vp * vec4(a_pos, 1.0); }`;
  const CUT_FS = UNPAINT + `
    uniform sampler2D u_atlas; uniform vec3 u_eye; uniform vec3 u_fog; uniform float u_fogd;
    in vec2 v_uv; in vec4 v_tint; in vec3 v_pos; out vec4 o;
    void main() {
      vec4 t = texture(u_atlas, v_uv);
      float a = smoothstep(0.25, 0.7, t.a);
      if (a < 0.1) discard;
      vec3 c = t.rgb / t.a * 1.12;
      if (v_tint.a < 0.99) c = vec3(0.35, 0.62, 0.85) * (0.35 + dot(c, vec3(0.4, 0.5, 0.3)));      // a ghost
      float f = (1.0 - exp(-length(v_pos - u_eye) * u_fogd)) * 0.55;
      o = vec4(mix(unpaint(c * v_tint.rgb), u_fog, f), a * v_tint.a);
    }`;
  const tex = (gl, im, alpha) => {
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, alpha);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    if (alpha) gl.generateMipmap(gl.TEXTURE_2D);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, alpha ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  };
  const here = typeof document !== "undefined" && document.currentScript ? document.currentScript.src : "";
  async function fetch_art() {
    art.asked = true;
    try {
      if (!MR.boschart) await new Promise((ok, no) => { const s = document.createElement("script"); s.src = here.replace("bosch3d.js", "boschart.js"); s.onload = ok; s.onerror = no; document.head.appendChild(s); });
      const load = async (src) => { const im = new Image(); im.src = src; await im.decode(); return im; };
      [art.atlas, art.back] = await Promise.all([load(MR.boschart.atlas), load(MR.boschart.back)]);
      art.at = MR.boschart.at; art.size = MR.boschart.size; MR.boschart = null; art.ready = true;
    } catch (e) { console.warn("the painting could not be loaded", e); }
  }
  R.near_painting = function (g) {
    if (!art.asked && here && g.stage >= MR.chase.STAGES.findIndex((s) => s.world === "bosch") - 1) fetch_art();
    if (!art.ready || this.cuts) return;
    const gl = this.gl;
    this.painted_sky = shader(gl, QUAD_VS, PAINTED_SKY_FS); this.cut_shader = shader(gl, CUT_VS, CUT_FS);
    this.atlas_tex = tex(gl, art.atlas, true); this.back_tex = tex(gl, art.back, false);
    this.cuts = new MR.gl.Batch(gl, this.cut_shader, [["a_pos", 3], ["a_uv", 2], ["a_tint", 4]]);
  };
  const draw = R.draw;
  R.draw = function (g, ...rest) { this.near_painting(g); if (this.cuts) this.cuts.clear(); return draw.call(this, g, ...rest); };
  const draw_models = R.draw_models;
  R.draw_models = function () {
    draw_models.call(this);
    if (this.world !== "bosch" || !this.cuts || !this.cuts.n) return;
    const gl = this.gl, u = this.cut_shader.u;
    gl.useProgram(this.cut_shader.p);
    gl.uniformMatrix4fv(u.u_vp, false, this.vp_now); gl.uniform3fv(u.u_eye, this.eye); gl.uniform3fv(u.u_fog, this.unpaint([0.4, 0.4, 0.25].map((c, i) => c * (this.day || 0) + [0.11, 0.08, 0.051][i] * (1 - (this.day || 0))))); gl.uniform1f(u.u_fogd, 0.006);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.atlas_tex); gl.uniform1i(u.u_atlas, 0);
    gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    this.cuts.draw();
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.useProgram(this.lit.p);
  };
  // One of the figures, upright on p and facing the eye: high in world units; roll: leaning, about its feet.
  R.cutout = function (name, p, high, { flip = false, roll = 0, ghost = false, shade = 1, squash = 1 } = {}) {
    const [ax, ay, aw, ah] = art.at[name], [sw, sh] = art.size, d = [p[0] - this.eye[0], 0, p[2] - this.eye[2]], l = Math.hypot(d[0], d[2]) || 1, r = [-d[2] / l, 0, d[0] / l];
    const w = high * aw / ah / squash, h = high * squash, c = Math.cos(roll), s = Math.sin(roll), u0 = (flip ? ax + aw : ax) / sw, u1 = (flip ? ax : ax + aw) / sw, v0 = ay / sh, v1 = (ay + ah) / sh, tint = [shade, shade, shade, ghost ? 0.6 : 1];
    const q = (x, y, a, b) => { const X = x * c + y * s, Y = y * c - x * s; return [p[0] + r[0] * X, p[1] + Y, p[2] + r[2] * X, a, b, ...tint]; };
    const A = q(-w / 2, 0, u0, v1), B = q(w / 2, 0, u1, v1), C = q(w / 2, h, u1, v0), D = q(-w / 2, h, u0, v0);
    for (const v of [A, B, C, A, C, D]) this.cuts.vertex(...v);
  };
  // Who is who: [as high as it may be], no wider than its lane allows.
  const TALL = { elephant: 2.0, giraffe: 3.1, unicorn: 1.5, boar: 1.2, monkey: 1.4, peacock: 1.7, leopard: 1.6, pig: 1.6, goat: 2.0, deer: 2.0, camel: 2.6, goldfinch: 1.7, strawberry: 1.3, owl: 2.2, bagpipe: 1.9, "big fish": 1.4, beast: 1.9, butterfly: 2.1, reader: 2.1, mouse: 2.2, lizard: 1.3, drum: 1.4, lute: 2.5, harp: 2.5, skater: 1.8, nun: 2.1, gurdy: 2.9, hydra: 2.1, pink: 2.3, knight: 1.9, prince: 3.3, treeman: 3.2 };
  const CARS = [["elephant", "giraffe", "unicorn", "boar", "monkey", "peacock"], ["pig", "goat", "deer", "goldfinch", "strawberry", "pig"], ["mouse", "butterfly", "reader", "lizard", "skater", "nun"]];      // (hell: only its demons; the instruments and the big fish stand along the road)
  const CARTS = ["elephant", "camel", "beast"], HUNT = { police: ["hydra", "pink", "knight"], federal: ["leopard", "owl", "prince"], rogue: ["treeman", "treeman", "treeman"] };
  const LEFTWARD = new Set(["unicorn", "boar", "monkey", "leopard", "peacock", "deer", "giraffe", "bagpipe", "nun", "prince", "butterfly", "mouse", "lizard", "big fish"]);      // (which way it looks in the painting)
  const LIT_UP = { butterfly: 1.7, beast: 1.5, reader: 1.45, lizard: 1.3, skater: 1.6 };      // (dark ones in a dark place: lit up some)
  const fit = (name, wide, k = 1) => Math.min(TALL[name] * k, wide * art.at[name][3] / art.at[name][2]);
  R.build_painted = function (g, v) {
    const hunts = HUNT[v.kind], cart = v.kind === "truck" && !v.ramp;
    if (!(cart || hunts || ["car", "ghost", "barrier"].includes(v.kind))) return false;
    if ((this.range && (v.y < this.range[0] || v.y > this.range[1])) || v.y < -1e8) return true;
    const t = g.t, part = Math.round(g.bosch_part(v.y)), base = this.P(g, v.x, v.y), F = frame(base, this.forward(g, v.y)), W = v.w * LANE_W;
    if (v.kind === "barrier") {
      if (part === 2) return false;
      this.shadow(add(base, [0, 0.008, 0]), F, W * 1.2, 0.95, 0.6);
      for (const x of [-1, 0, 1]) this.cutout("strawberry", at(F, x * W * 0.34, 0, 0.1 * x), 0.95, { flip: x > 0 });
      return true;
    }
    this.cast = this.cast || new WeakMap();
    let c = this.cast.get(v);
    if (!c) { const list = v.kind === "ghost" ? ["treeman"] : hunts ? [hunts[part]] : cart ? [CARTS[part]] : CARS[part]; this.cast.set(v, (c = { name: list[Math.floor(Math.random() * list.length)], off: Math.random() * 9, right: Math.random() < 0.5 })); }
    const name = c.name, wide = v.kind === "rogue" || v.kind === "ghost" ? 2.5 : hunts ? 2.0 : cart ? 2.3 : 1.65, high = fit(name, wide, cart ? 1.35 : 1), dizzy = v.wrecked || v.stunned > 0;
    const across = v.wrecked ? 0 : hunts ? v.vx : (v.to_x - v.x) * 4;
    if (Math.abs(across) > 0.6) c.right = across > 0;
    // it hops along, rocking, the way paper figures run
    const step = (v.y * UNIT) / 1.15 * (v.oncoming ? -1 : 1) + c.off, hop = v.wrecked ? 0 : Math.abs(Math.sin(step)) * 0.16, roll = v.wrecked ? 1.35 * (c.right ? 1 : -1) : dizzy ? 0.3 * Math.sin(t * 9) : 0.085 * Math.sin(step) + Math.max(-0.2, Math.min(0.2, across * 0.06));
    this.shadow(add(base, [0, 0.008, 0]), F, Math.min(W, high) * 1.05, v.h * UNIT * 0.8, 0.6);
    const warn = v.state === "warn", lunge = warn || v.state === "lunge";
    this.cutout(name, add(base, [0, hop + (v.wrecked ? 0.35 : 0), 0]), high * (lunge && hunts ? 1.12 : 1), { shade: LIT_UP[name] || 1, flip: c.right === LEFTWARD.has(name), roll, ghost: v.kind === "ghost", squash: v.wrecked ? 1 : 1 + 0.05 * Math.cos(step * 2) });
    const head = add(base, [0, v.wrecked ? 1.1 : high, 0]);
    if (v.kind === "ghost") { for (let i = 0; i < 8; i++) this.dot(add(base, [0.7 * Math.sin(i * 2.4 + t * 3), 0.3 + 0.28 * i, 0.4 * Math.cos(i * 1.7 + t * 2)]), [0.4, 0.8, 1.4], 0.25, 0.45); return true; }
    if (v.wrecked) { this.build_stars(head, t + c.off); return true; }
    if (!hunts) return true;
    this.glow_quad(at(F, 0, 0.015, 0), F, 1.9, 2.4, v.kind === "rogue" ? [1.6, 1.3, 0.8] : [1.8, 0.2, 0.08], 0.32);      // (a hunter: a red light goes with it)
    if (warn && Math.floor(t * 12) % 2) this.dot(add(head, [0, 0.25, 0]), [5, 0.4, 0.2], 1.0, 0.8);
    this.hunter_signs(g, warn && v.kind !== "rogue" ? Object.create(v, { state: { value: "" } }) : v, F, W, v.h * UNIT);
    return true;
  };
  // What stands along the road: the great things by themselves, woods behind them, small ones close to the road.
  const GREAT = [[["fountain", 11], ["dragon", 8], ["giraffe", 4.2], ["palm", 6.5], ["elephant", 3.2], ["dragon", 7]],
                 [["pink tower", 12], ["strawberry", 4], ["blue fountain", 12], ["camel", 4], ["gold tower", 9.5], ["right globe", 12], ["red tower", 9]],
                 [["big fish", 6], ["harp", 7.5], ["treeman", 9], ["gurdy", 8.5], ["drum", 4.5], ["lute", 8], ["bagpipe", 6], ["prince", 7.5], ["ears", 5]]];
  const SMALL = [["peacock", "boar", "palm", "monkey", "unicorn"], ["goldfinch", "goat", "strawberry", "pig", "deer"], ["drum", "bagpipe", "harp", "lute"]];
  R.build_painting = function (g, lo, hi, a, b) {
    const right = SPAN() + WIDE(), t = this.time, free = (y, pad) => !g.portals.some((p) => Math.abs(y - p.y) < pad);
    const put = (name, side, out, y, high, o) => { const x = side < 0 ? -out : right + out, h = moon_hill(side < 0 ? x : x - SPAN(), y), p = this.P(g, x, y, h - 0.06, 0); this.cutout(name, p, high, o); if (high < 5) this.shadow(add(p, [0, 0.09, 0]), frame(p, this.forward(g, y)), high * 0.5, 0.5, 0.4); };
    for (let k = Math.floor(lo / 19); k * 19 < hi; k++) for (const side of [-1, 1]) {
      const y = k * 19 + (side > 0 ? 9 : 0), part = Math.round(g.bosch_part(y)), list = GREAT[part], [name, high] = list[(((k * 2 + (side > 0 ? 3 : 0)) % list.length) + list.length) % list.length], c = chance(k, side + 5);
      if (!free(y, 14)) continue;
      put(name, side, 2.8 + (high * art.at[name][2] / art.at[name][3]) / 2 / LANE_W + 3.5 * c, y, high * (0.88 + 0.24 * c), { flip: c > 0.5 && name !== "fountain" });
    }
    for (let k = Math.floor(lo / 6); k * 6 < hi; k++) for (const side of [-1, 1]) {
      const y = k * 6 + 2 * chance(k, side + 20), part = Math.round(g.bosch_part(y)), c = chance(k, side + 30);
      if (part === 2 || !free(y, 12)) continue;
      put(part ? "hedge" : "wood", side, 13 + 5 * c, y, part ? 4.4 + 1.5 * c : 5 + 2.5 * c, { flip: k % 2 === 0, shade: 0.85 + 0.25 * c });
    }
    for (let k = Math.floor(lo / 5); k * 5 < Math.min(hi, g.y + 85); k++) {
      const y = k * 5 + 2.5 * chance(k, 40), c = chance(k, 41), part = Math.round(g.bosch_part(y)), list = SMALL[part], name = list[((k * 2 + Math.floor(chance(k, 42) * 2)) % list.length + list.length) % list.length];
      if (c > 0.72 || !free(y, 10) || g.in_tunnel(y, 2)) continue;
      const bob = 0.04 * Math.sin(t * 1.7 + k);
      put(name, -1, (part === 2 ? 3.6 : 1.0) + 4.2 * c, y, Math.min(TALL[name] || 2.4, 2.1) * 0.85, { flip: chance(k, 43) > 0.5, roll: bob });
      if (c < 0.3 && part < 2) { const p = this.P(g, WIDE() + 1.1 + 2.0 * c, y + 2, -0.05, 0); this.cutout(name, p, Math.min(TALL[name] || 2, 1.8) * 0.8, { flip: c > 0.15, roll: -bob }); }
    }
    // where one panel ends the next begins, between two of its greatest
    for (const [y, l, r, high] of [[a, "pink tower", "blue fountain", 14], [b, "treeman", "ears", 11]]) if (y > lo && y < hi) for (const [name, side] of [[l, -1], [r, 1]]) {
      const k = name === "ears" ? high * 0.5 : high, x = k * art.at[name][2] / art.at[name][3] / 2 / LANE_W + 0.7; this.cutout(name, this.P(g, side < 0 ? -x : WIDE() + x, y, -0.1, 0), k);
    }
  };

  // --- moving them ------------------------------------------------------------------------------------------------
  // On two legs, its feet on the road at F; step: how far along its stride; dizzy: sat down.
  R.build_walker = function (F, name, step, { dizzy = false, lean = 0, k = 1, on = 1 } = {}) {
    const W = WALKERS[name], K = W.k * k, turn = step * Math.PI * 2, floor = F.o[1], hip = dizzy ? 0.1 : 0.47 + 0.04 * Math.cos(turn * 2);
    const put = (n, G, side = 1) => this.stand(this.model(n), G, { k: K, side, floor, on });
    const G = frame(at(F, 0, hip * K, 0), F.f, { roll: lean + (dizzy ? 0.12 * Math.sin(turn) : 0.09 * Math.sin(turn)), pitch: dizzy ? 0.15 : -0.08 + 0.05 * Math.sin(turn * 2) });
    put(`walker ${name}`, G);
    for (const s of [-1, 1]) {
      const p = (((step + (s > 0 ? 0.5 : 0)) % 1) + 1) % 1, down = p < 0.45, q = down ? p / 0.45 : (p - 0.45) / 0.55, z = dizzy ? 0.42 : down ? 0.34 - 0.68 * q : -0.34 + 0.68 * q * q * (3 - 2 * q), y = dizzy ? 0.04 : down ? 0.0 : 0.24 * Math.sin(q * Math.PI);
      two_bones(F, at(G, s * 0.12 * K, 0.02 * K, 0), at(F, s * (dizzy ? 0.22 : 0.12) * K, y * K, z * K), LEG.upper * K, LEG.lower * K, add(scale(F.f, W.legs === "claw" ? -1 : 1), scale(F.u, 0.2)), (i, L) => put(`leg ${W.legs} ${i ? "lower" : "upper"}`, L, s));
    }
    return { ...G, o: at(G, 0, 0.75 * K, 0) };
  };
  R.build_beast = function (F, name, step, { k = 1, dizzy = false, lean = 0, still = false } = {}) {
    const b = BEASTS[name], turn = step * Math.PI * 2, floor = F.o[1], put = (n, G, side = 1) => this.stand(this.model(n), G, { k, side, floor });
    const G = frame(at(F, 0, (dizzy ? b.hip * 0.55 : b.hip + (still ? 0 : 0.03 * Math.sin(turn * 2))) * k, 0), F.f, { roll: lean + (dizzy ? 0.08 * Math.sin(turn) : 0), pitch: still ? 0.02 * Math.sin(turn) : 0.05 * Math.sin(turn) });
    put(`beast ${name}`, G);
    for (const s of [-1, 1]) for (const front of [true, false]) {
      const z0 = front ? b.at[1] : b.at[2], p = (((step + (front ? 0.5 : 0) + (s > 0 ? 0.25 : 0)) % 1) + 1) % 1, down = p < 0.5, q = down ? p / 0.5 : (p - 0.5) / 0.5, go = still || dizzy ? 0 : 1;
      const z = z0 + go * (down ? 0.2 - 0.4 * q : -0.2 + 0.4 * q * q * (3 - 2 * q)), y = down ? 0 : go * 0.14 * Math.sin(q * Math.PI);
      two_bones(F, at(G, s * b.at[0] * k, -0.02 * k, z0 * k), at(F, s * b.at[0] * (dizzy ? 1.8 : 1) * k, y * k, (dizzy ? z0 * 1.5 : z) * k), b.up * k, b.low * k, scale(F.f, front ? 1 : -1), (i, L) => put(`beast ${name} ${i ? "lower" : "upper"}`, L, s));
    }
    return { ...G, o: at(G, 0, (name === "giraffe" ? 1.3 : 0.75) * k, name === "giraffe" ? 0.5 * k : 0.2) };
  };
  const CAST = [["elephant", "giraffe", "unicorn", "giraffe", "finch"], ["strawberry", "finch", "owl", "fish", "strawberry"], ["egg", "helmet", "egg", "owl"]];
  R.creature_of = function (g, v) {
    this.zoo = this.zoo || new WeakMap();
    let c = this.zoo.get(v);
    if (!c) { const list = CAST[Math.round(g.bosch_part(v.y))]; this.zoo.set(v, (c = { name: list[Math.floor(Math.random() * list.length)], off: Math.random(), k: 0.95 + 0.15 * Math.random() })); }
    return c;
  };
  // Any of them, by its name. Returns a place over its head.
  R.build_creature = function (F, { name, k = 1 }, step, { dizzy = false, lean = 0, still = false } = {}) {
    if (name === "unicorn") { const H = this.build_pony(F, { paint: [0.92, 0.9, 0.88], mane: "cream", k: 1.3 * k, step, pose: dizzy ? "dizzy" : still ? "graze" : "run", lean, horned: true }); return { ...H, o: at(H, 0, 0.55, 0) }; }
    return BEASTS[name] ? this.build_beast(F, name, step, { k: (name === "elephant" ? 1.1 : 1.15) * k, dizzy, lean, still }) : this.build_walker(F, name, step, { k, dizzy, lean });
  };
  const STRIDE = { elephant: 1.5, giraffe: 1.9, unicorn: 2.3 };
  const gait = (v, name, off = 0) => (v.y * UNIT * (v.oncoming ? -1 : 1)) / (STRIDE[name] || 1.7) * 0.8 + off;

  const build_thing = R.build_thing;
  R.build_thing = function (g, v) {
    const cart = v.kind === "truck" && !v.ramp;
    if (this.world === "bosch" && art.ready && this.cuts && this.build_painted(g, v)) return;
    if (this.world !== "bosch" || !(cart || ["car", "police", "federal", "rogue", "ghost", "barrier"].includes(v.kind))) return build_thing.call(this, g, v);
    if ((this.range && (v.y < this.range[0] || v.y > this.range[1])) || v.y < -1e8) return;
    const base = this.P(g, v.x, v.y), fwd = this.forward(g, v.y), L = v.h * UNIT, W = v.w * LANE_W, t = g.t, hell = g.bosch_part(v.y) > 1.5;
    if (v.kind === "barrier") {                                              // strawberries across the lane; in hell, dice
      const F = frame(base, fwd);
      this.shadow(add(base, [0, 0.008, 0]), F, W * 1.2, 0.95, 0.6);
      for (const x of [-1, 0, 1]) this.stand(this.model(hell ? "die" : "small berry"), frame(at(F, x * W * 0.33, hell ? 0 : 0.04, 0), fwd, { yaw: hell ? chance(x, v.x) - 0.5 : x }), { k: hell ? W * 0.27 : 0.6, floor: base[1] });
      if (hell) this.stand(this.model("die"), frame(at(F, 0.05, W * 0.27, 0), fwd, { yaw: 0.6 }), { k: W * 0.25, floor: base[1] });
      return;
    }
    const hunts = ["police", "federal", "rogue"].includes(v.kind), across = v.wrecked ? 0 : hunts ? v.vx : Math.max(-1.2, Math.min(1.2, (v.to_x - v.x) * 4)), lean = Math.max(-0.25, Math.min(0.25, across * 0.07));
    const F = frame(base, v.oncoming ? scale(fwd, -1) : fwd, { yaw: v.wrecked ? Math.sin(v.x * 13) * 0.8 : -lean * 0.9 }), dizzy = v.wrecked || v.stunned > 0;
    this.shadow(add(base, [0, 0.008, 0]), F, W * 1.0, L * 0.95, 0.62);
    if (v.kind === "ghost") { this.build_walker(F, "treeman ghost", gait(v, ""), { k: 0.9 }); for (let i = 0; i < 10; i++) this.dot(at(F, 0.5 * Math.sin(i * 2.4 + t * 3), 0.2 + 0.14 * i, 0.5 * Math.cos(i * 1.7 + t * 2)), [0.4, 0.8, 1.4], 0.25, 0.5); return; }
    if (cart) {                                                              // the haywain
      const C = { ...F, o: at(F, 0, 0, -L * 0.2) }, who = this.creature_of(g, v);
      this.stand(this.model("wagon"), C);
      for (const z of [-0.52, 0.52]) for (const s of [-1, 1]) this.stand(this.model("cart wheel"), { ...C, o: at(C, s * 0.47, 0.25, z) }, { k: 0.25, turn: -(v.y * UNIT) / 0.25 * 0.3, floor: base[1] });
      const H = this.build_creature({ ...F, o: at(F, 0, 0, L * 0.5 - 0.5) }, { ...who, k: 0.85 }, dizzy ? t * 0.4 : gait(v, who.name), { dizzy });
      if (hell) for (let i = 0; i < 9; i++) { const a = (t * 0.9 + i / 9) % 1; this.dot(at(C, 0.4 * Math.sin(i * 2.4), 1.0 + a * 0.9, 0.6 * Math.cos(i * 1.9)), [2.6, 0.9 - a * 0.5, 0.12], 0.6 * (1 - a) + 0.15, 0.6 * (1 - a)); }      // its load alight
      if (v.wrecked) this.build_stars(H.o, t);
      return;
    }
    if (v.kind === "car") {
      const who = this.creature_of(g, v), H = this.build_creature(F, who, dizzy ? t * 0.5 + who.off : gait(v, who.name, who.off), { dizzy, lean });
      if (v.wrecked) this.build_stars(H.o, t + who.off);
      else if (hell) this.glow_quad(at(F, 0, 0.012, 0), F, 1.1, 1.5, [1.2, 0.35, 0.08], 0.22);
      return;
    }
    if (v.kind === "rogue") {
      const H = this.build_walker(F, "treeman", dizzy ? t * 0.5 : gait(v, ""), { dizzy, lean });
      if (v.wrecked) { this.build_stars(H.o, t); return; }
      for (let i = 0; i < 5; i++) { const a = (t * 0.8 + i / 5) % 1; this.dot(at(H, 0.12 * Math.sin(i * 3), 0.55 + a * 0.8, 0.5 - a * 0.6), [0.9, 0.5, 0.45], 0.3 + a * 0.5, 0.3 * (1 - a)); }      // what the pipes breathe
      this.glow_quad(at(F, 0, 0.012, 0), F, 1.6, 2.2, [1.4, 0.4, 0.1], 0.3);
    } else {
      const name = v.kind === "police" ? "birdman" : "hare", K = KINDRED[name];
      if (v.wrecked) { this.build_runner(F, name, 0, { dead: true }); this.build_stars(at(F, 0, 0.7, -0.6), t); return; }
      const warn = v.state === "warn", neck = this.build_runner(F, name, (v.y * UNIT) / 3.3, { limp: v.stunned > 0 ? 1 : 0, lean, reach: warn || v.state === "lunge" ? 1 : 0 });
      this.glow_quad(at(F, 0, 0.015, 0), F, 1.2 * K.k, 1.9 * K.k, K.glow, 0.25);
      if (warn && Math.floor(t * 12) % 2) this.dot(add(neck, [0, 0.1, 0]), [4, 0.4, 0.2], 0.9, 0.7);
    }
    this.hunter_signs(g, v.state === "warn" && v.kind !== "rogue" ? Object.create(v, { state: { value: "" } }) : v, F, W, L);
  };

  // --- each frame ---------------------------------------------------------------------------------------------------
  R.draw_bosch_sky = function (vp, eye, fog, fogd, t, part) {
    const painted = art.ready && this.back_tex, sky = painted ? this.painted_sky : this.bosch_sky;
    const gl = this.gl, u = sky.u, f = (this.leg && this.leg.f) || [0, 0, -1];
    gl.useProgram(sky.p);
    if (painted) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.back_tex); gl.uniform1i(u.u_back, 0); }
    gl.uniformMatrix4fv(u.u_inv, false, m4.invert(vp));
    if (u.u_eye) gl.uniform3fv(u.u_eye, eye);
    if (u.u_fogd) gl.uniform1f(u.u_fogd, fogd);
    gl.uniform3fv(u.u_ahead, f); gl.uniform3fv(u.u_fog, fog); if (u.u_time) gl.uniform1f(u.u_time, t); gl.uniform1f(u.u_part, part);
    gl.depthMask(false);
    gl.bindVertexArray(this.skyquad);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.depthMask(true);
  };
  // A bubble as light on its skin: a rim that faces the eye, colours running round it, two highlights.
  R.build_bubble = function (c, r, t, k = 1) {
    const f = norm(add(c, scale(this.eye, -1))), F = frame(c, f);
    for (let i = 0; i < 44; i++) { const a = i / 44 * Math.PI * 2, h = a * 2 + t * 1.3, w = 1 + 0.02 * Math.sin(a * 3 + t * 4); this.dot(at(F, Math.cos(a) * r * w, Math.sin(a) * r * w, 0), [0.75 + 0.55 * Math.sin(h), 0.75 + 0.5 * Math.sin(h + 2.1), 0.9 + 0.5 * Math.sin(h + 4.2)], 0.2 * r, 0.75 * k); }
    for (const [x, y, s] of [[-0.45, 0.5, 0.5], [0.5, -0.52, 0.28]]) this.dot(at(F, x * r, y * r, 0), [1.5, 1.5, 1.5], s * r, 0.8 * k);
    this.dot(c, [0.35, 0.5, 0.6], r * 2.1, 0.16 * k);
  };
  R.build_bosch = function (g) {
    const [lo, hi] = this.range, t = this.time, was = this.r, N = 11, EVERY = 11, [a, b] = g.bosch_ends();
    for (const o of g.bubbles) if (o.y >= lo && o.y <= hi) { const c = this.P(g, o.x, o.y, 1.0 + 0.08 * Math.sin(t * 2 + o.from)), F = frame(this.P(g, o.x, o.y, 0.02), this.forward(g, o.y)); this.build_bubble(c, 0.85, t + o.from); this.shadow(F.o, F, 1.1, 1.1, 0.35); }
    if (g.floating && this.view !== "first") { const { F } = this.bike_frame(g); this.build_bubble(at(F, 0, 0.5, 0), 1.0, t, Math.min(1, g.air * 4)); }
    const painted = art.ready && !!this.cuts;
    for (const o of g.ears) {
      if (o.y < lo || o.y > hi) continue;
      const p = this.P(g, o.x, o.y), f = this.forward(g, o.y), r = [-f[2], 0, f[0]], F = frame(p, norm(add(scale(r, o.way >= 0 ? 1 : -1), scale(f, -0.55))), { roll: 0.05 * Math.sin(t * 9) });      // (the blade goes first, and leans to the bike)
      this.shadow(add(p, [0, 0.01, 0]), F, 0.9, 2.2, 0.7);
      if (painted) { this.cutout("ears", add(p, [0, 0.08 + 0.1 * Math.abs(Math.sin(t * 6)), 0]), 2.1, { flip: o.way < 0, roll: 0.07 * Math.sin(t * 9) }); continue; }
      this.stand(this.model("bosch ears"), F);
      for (const s of [-1, 1]) this.stand(this.model("ear wheel"), { ...F, o: at(F, s * 0.4, 0.28, -0.05) }, { k: 0.28, turn: -t * 7, floor: p[1] });
      this.glow_quad(at(F, 0, 0.015, 0.4), F, 1.8, 3.0, [2.2, 0.3, 0.1], 0.35);
      this.dot(at(F, 0, 0.6, 1.0 + 0.6 * Math.sin(t * 5)), [1.6, 1.6, 1.8], 0.25, 0.7);                  // (a gleam along it)
    }
    this.r = 0;
    // creatures at peace in the first two panels; fires in the third
    for (let k = Math.floor(lo / 7); k * 7 < Math.min(hi, g.y + 80); k++) for (const side of [-1, 1]) {
      const y = k * 7 + 3 * chance(k, side), part = g.bosch_part(y);
      if (g.in_tunnel(y, 2) || g.portals.some((p) => Math.abs(y - p.y) < 12)) continue;
      const c = chance(k, side + 60), out = 1.6 + 3.2 * chance(k, side + 70), x = side < 0 ? -out : WIDE() + 0.9 + out * 0.35, h = side < 0 ? moon_hill(x, y) : -0.03;
      if (painted && part < 1.5) continue;
      if (part < 1.5) {
        if (c > 0.55 || side > 0) continue;
        const list = CAST[Math.round(part)], name = list[Math.floor(c / 0.55 * list.length)], way = chance(k, 9) * 6.28 + 0.2 * Math.sin(t * 0.5 + k), F = frame(this.P(g, x, y, h, 0), [Math.sin(way), 0, Math.cos(way)]);
        this.build_creature(F, { name, k: 0.95 }, BEASTS[name] || name === "unicorn" ? t * 0.3 + k : t * 0.9 + k, { still: true });
        this.shadow(add(F.o, [0, 0.03, 0]), F, 0.7, 0.9, 0.45);
      } else if (c < 0.6) {
        const p = this.P(g, x, y, h, 0), F = frame(p, this.forward(g, y));
        for (let i = 0; i < 9; i++) { const q = (t * (0.7 + 0.3 * chance(i, k)) + i / 9) % 1; this.dot(at(F, (0.25 * Math.sin(i * 2.4 + k)) * (1 - q), 0.05 + q * 1.3, 0.2 * Math.cos(i * 1.7)), [2.8, 1.1 - 0.8 * q, 0.14 * (1 - q)], 0.6 * (1 - q) + 0.12, 0.75 * (1 - q)); }
        this.glow_quad(at(F, 0, 0.04, 0), F, 3, 3, [2.0, 0.5, 0.08], 0.35);
      }
    }
    // embers in the air of hell; in the garden petals
    const here = g.bosch_part(g.y), f = this.forward(g, g.y), r = [-f[2], 0, f[0]];
    if (painted) this.build_painting(g, lo, hi, a, b);
    if (!painted || here > 1.2) for (let i = 0; i < 34; i++) {
      const d = 5 + 15 * chance(i, 1), x = ((chance(i, 2) * 22 + t * (0.5 + chance(i, 3))) % 22) - 11, up = here > 1.2, y = up ? (chance(i, 4) * 5 + t * (0.5 + 0.7 * chance(i, 5))) % 5 : 5 - (chance(i, 4) * 5 + t * 0.35) % 5, p = add(this.eye, add(scale(f, d), scale(r, x)));
      this.dot([p[0], y, p[2]], up ? [2.6, 0.8, 0.12] : [1.0, 0.5, 0.6], up ? 0.08 + 0.05 * Math.sin(t * 9 + i) : 0.07, up ? 0.8 : 0.35);
    }
    // where a panel ends: the garden's two towers, hell's two great ears and the knife between them
    for (const [y, hell] of [[a, false], [b, true]]) {
      if (painted || y < lo || y > hi) continue;
      const F = frame(this.P(g, WIDE() / 2, y, 0, 0), this.forward(g, y)), half = WIDE() * LANE_W / 2 + 1.4;
      for (const s of [-1, 1]) {
        if (!hell) this.stand(this.model(s < 0 ? "pink tower" : "blue tower"), { ...F, o: at(F, s * (half + 0.2), 0, 0) }, { k: 1.25, floor: F.o[1] - 2 });
        else this.stand(this.model("ruin"), frame(at(F, s * (half + 0.9), 0, 0), scale(F.f, -1)), { k: 1.9, floor: F.o[1] - 2 });
      }
      if (hell) this.stand(this.model("bosch ears"), frame(at(F, -1.9, 3.5, 0), F.r, { roll: 0.05 * Math.sin(t * 1.3) }), { k: 2.5, floor: F.o[1] - 2 });
    }
    this.r = was;
  };
})();

"use strict";
// The bike of the 3D chase as it is ridden: the rider hanging off it in the corners, and in first person
// what the rider sees: two dials with a screen between them, the bars and gloved hands, and mirrors that
// show what is coming up behind. Loaded last.
(function () {
  const X = MR.chase3d;
  if (!X || !X.colony || !X.colony.two_bones) return;
  const { at, add, scale, norm, crossv, frame, ZERO, UNIT } = X, C = MR.chase;
  const { coat, metal, plain, lamp, glass, sheet, hull, limb, box, rod, egg, bike_body, bike_wheel, helmet, passenger, passenger_leg, AX } = X.kit;
  const { turned, two_bones } = X.colony, { shader, m4, Batch, target } = MR.gl;
  const R = X.Renderer.prototype, KMH = 9;

  const RED = coat([0.62, 0.012, 0.018], 0.08), WHITE = coat([0.85, 0.86, 0.88], 0.12), CARBON = coat([0.02, 0.02, 0.024], 0.25), BLACK = plain([0.022, 0.022, 0.026], 0.5), RUBBER = plain([0.03, 0.03, 0.032], 0.8);
  const CHROME = metal([0.85, 0.87, 0.9], 0.08), ALU = metal([0.55, 0.57, 0.6], 0.3), STEEL = metal([0.2, 0.21, 0.235], 0.34), BLUE = metal([0.08, 0.42, 0.85], 0.2), GOLD = metal([0.9, 0.6, 0.18], 0.22);

  // --- the rider: racing leathers, black, with flames up them ---------------------------------------------------
  const L_BLACK = plain([0.03, 0.03, 0.035], 0.36), L_RED = plain([0.66, 0.03, 0.02], 0.34), L_ORANGE = plain([0.95, 0.25, 0.015], 0.34), L_YELLOW = plain([1.0, 0.66, 0.06], 0.34), L_WHITE = plain([0.85, 0.85, 0.83], 0.36);
  // Flames along a limb from f0 (their roots, red) to f1 (the tips): licks round it.
  const flames = (f0, f1, n = 4, back = L_BLACK) => (f, a) => {
    const lick = 0.5 + 0.5 * Math.cos(a * Math.PI * 2 * n + 2.0 * Math.sin(f * 9)), t = (f - f0) / (f1 - f0), edge = 0.35 + 0.65 * lick;
    return t < 0 ? L_RED : t < edge * 0.45 ? L_RED : t < edge * 0.78 ? L_ORANGE : t < edge ? L_YELLOW : back;
  };
  function torso(B) {
    limb(B, [[0, 0.535, -0.135, 0.088, 0.078], [0, 0.6, -0.095, 0.083, 0.072], [0, 0.69, -0.01, 0.101, 0.075], [0, 0.755, 0.075, 0.114, 0.072], [0, 0.79, 0.125, 0.06, 0.045]],
      (f, a) => flames(1.0, 0.12, 5)(f, a), { N: 14, M: 48 });
    hull(B, [{ z: -0.06, y: 0.735, h: 0.02, w: 0.05 }, { z: 0.0, y: 0.782, h: 0.05, w: 0.085 }, { z: 0.075, y: 0.822, h: 0.05, w: 0.09 }, { z: 0.115, y: 0.83, h: 0.02, w: 0.05 }], ([x]) => (Math.abs(x) < 0.012 ? L_YELLOW : L_BLACK), { N: 10, M: 26 });   // the hump
    for (const sd of [-1, 1]) {
      egg(B, sd * 0.107, 0.768, 0.08, 0.043, L_RED, 0.9);
      limb(B, [[sd * 0.105, 0.765, 0.08, 0.041], [sd * 0.148, 0.695, 0.1, 0.035], [sd * 0.172, 0.635, 0.112, 0.032], [sd * 0.165, 0.595, 0.15, 0.028], [sd * 0.155, 0.572, 0.182, 0.021]], flames(0.0, 0.75, 3), { N: 10, M: 30 });
      egg(B, sd * 0.174, 0.634, 0.1, 0.031, L_WHITE, 1);
      egg(B, sd * 0.15, 0.567, 0.194, 0.0265, BLACK, 0.85); rod(B, [sd * 0.125, 0.562, 0.206], [sd * 0.172, 0.556, 0.2], 0.011, BLACK, 8);
    }
  }
  const THIGH = 0.235, SHIN = 0.235;
  const thigh = (B) => { limb(B, [[0, 0.03, 0, 0.06, 0.062], [0, -0.08, 0.004, 0.056, 0.058], [0, -THIGH, 0, 0.041]], flames(1.0, 0.1, 4), { N: 14, M: 34 }); };
  const shin = (B) => {
    egg(B, 0, 0.005, 0.018, 0.041, L_WHITE, 1.15); egg(B, 0, 0.0, 0.038, 0.025, L_YELLOW, 1.1);                          // the knee, its slider
    limb(B, [[0, 0.0, 0, 0.04], [0, -0.07, -0.006, 0.041], [0, -0.14, -0.002, 0.035]], L_RED, { N: 5, M: 18 });
    limb(B, [[0, -0.1, -0.002, 0.04], [0, -0.17, 0, 0.034], [0, -SHIN, 0, 0.03]], (f) => (f < 0.14 ? L_WHITE : BLACK), { N: 8, M: 18 });
    limb(B, [[0, -SHIN, -0.035, 0.025, 0.022], [0, -SHIN - 0.006, 0.01, 0.028, 0.022], [0, -SHIN - 0.01, 0.06, 0.025, 0.017], [0, -SHIN - 0.01, 0.088, 0.012, 0.01]], BLACK, { N: 5, M: 14 });
  };

  R.bike_model = function (g, F, L, h) {
    const floor = F.o[1], turn = -(g.y * UNIT) / AX.rf * 0.3, t = g.t;
    const s = Math.max(-1, Math.min(1, (this.lean_of === g ? this.lean : 0) / 0.7)), kick = g.kick ? (g.kick[0] === "left" ? -1 : 1) : 0;
    this.stand(this.model("bike alone"), F, { floor });
    // (the front wheel turned a little into the corner)
    const W = { ...F, o: at(F, 0, AX.rf, AX.front) }, c = Math.cos(s * 0.1), q = Math.sin(s * 0.1);
    this.stand(this.model("bike front"), { ...W, r: add(scale(F.r, c), scale(F.f, -q)), f: add(scale(F.f, c), scale(F.r, q)) }, { k: AX.rf, turn, floor });
    this.stand(this.model("bike rear"), { ...F, o: at(F, 0, AX.rr, AX.rear) }, { k: AX.rr, turn, floor });
    // a body about the seat, tipped further in than the bike is, and off to that side
    const tipped = (more, out, drop) => {
      const a = s * more, ca = Math.cos(a), sa = Math.sin(a), r = add(scale(F.r, ca), scale(F.u, -sa)), u = add(scale(F.u, ca), scale(F.r, sa)), o = at(F, s * out, 0.53 - Math.abs(s) * drop, 0);
      return { r, u, f: F.f, o: add(o, scale(u, -0.53)) };
    };
    const T = tipped(0.3, 0.05, 0.03), P = tipped(0.12, 0.012, 0.0);
    this.stand(this.model("rider torso"), T, { floor });
    // the head stays more upright, and looks into the corner
    const neck = at(T, 0, 0.872, 0.172), level = norm(add(T.u, [0, 0.9 * Math.abs(s) + 0.001, 0])), look = norm(add(F.f, scale(F.r, s * 0.4))), hr = norm(crossv(look, level)), hf = norm(crossv(level, hr));
    this.stand(this.model("rider head"), { o: neck, r: hr, u: level, f: hf }, { floor });
    for (const sd of [-1, 1]) {                                          // the legs: feet on the pegs, the inside knee out to the road
      const inside = Math.max(0, s * sd), hip = at(T, sd * 0.055, 0.535, -0.13), foot = at(F, sd * 0.115, 0.335, -0.125);
      const way = add(scale(F.f, 1 - 0.55 * inside), add(scale(F.r, sd * (0.42 + 1.5 * inside)), scale(F.u, 0.45 - 0.35 * inside)));
      two_bones(F, hip, foot, THIGH, SHIN, way, (i, G) => this.stand(this.model(i ? "rider shin" : "rider thigh"), G, { side: sd, floor }));
    }
    this.stand(this.model("passenger"), P, { floor });
    for (const sd of [-1, 1]) this.stand(this.model(`leg ${sd} ${kick === sd}`, (B) => passenger_leg(B, sd, kick === sd)), F, { floor });
    if (kick) this.dot(at(F, kick * 0.64, 0.48, -0.18), [1.5, 1.2, 0.3], 0.5, 0.5);
    for (const sd of [-1, 1]) {
      this.dot(at(F, sd * 0.045, 0.56, -0.53), [0.4, 0.8, 2.4], 0.08, 0.35 + 0.25 * Math.sin(t * 30 + sd));
      this.dot(at(F, sd * 0.034, 0.489, 0.53), [1.6, 1.6, 1.4], 0.2, 0.5);
    }
    this.dot(at(F, 0, 0.6, -0.52), [2.2, 0.1, 0.05], 0.2, 0.55);
    const road = frame(add(F.o, [0, 0.012 - h, 0]), F.f);
    this.glow_quad(at(road, 0, 0, L / 2 + 2.8), road, 1.2, 5.0, [0.8, 0.85, 0.7], this.world === "ponies" ? 0 : 0.09);
    if (Math.abs(s) > 0.8 && g.air <= 0 && !g.top && g.state === "ride" && !g.carried)                // the knee's slider touches down
      for (let i = 0; i < 5; i++) { const a = (t * 6 + i / 5) % 1; this.dot(at(F, s * (0.33 + 0.05 * Math.sin(i * 9)), 0.06 + 0.12 * a * (1 - a) * 4 - 0.1, 0.05 - a * 0.8), [3, 1.7, 0.5], 0.09, 1 - a); }
  };

  // --- first person: the dash -----------------------------------------------------------------------------------
  // In its own space: x right, y up its face, z away from the rider.
  const ring = (B, c, prof, m, N = 40) => sheet(B, Array.from({ length: N + 1 }, (_, i) => { const a = i / N * Math.PI * 2; return prof.map(([z, r]) => [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, c[2] + z]); }), m);
  const DIAL = 0.115, SWEEP = 2.3;                                       // (where the dials are; their needles go from -SWEEP to SWEEP)
  const FACE = { ...plain([0.34, 0.34, 0.325], 0.85), e: [0.1, 0.105, 0.1] }, INK = plain([0.01, 0.01, 0.012], 0.8), HOT = { ...plain([0.8, 0.02, 0.02], 0.6), e: [0.3, 0.01, 0.01] };
  const SEGS = { 0: "abcdef", 1: "bc", 2: "abged", 3: "abgcd", 4: "fgbc", 5: "afgcd", 6: "afgedc", 7: "abc", 8: "abcdefg", 9: "abcdfg" };
  const SEG = { a: [[-1, 2], [1, 2]], b: [[1, 2], [1, 0]], c: [[1, 0], [1, -2]], d: [[1, -2], [-1, -2]], e: [[-1, -2], [-1, 0]], f: [[-1, 0], [-1, 2]], g: [[-1, 0], [1, 0]] };
  function numeral(B, text, x, y, z, k, m, r) {
    const n = text.length, step = 3.4 * k;
    [...text].forEach((ch, i) => { const cx = x + (i - (n - 1) / 2) * step; for (const s of SEGS[ch]) { const [p, q] = SEG[s]; rod(B, [cx + p[0] * k, y + p[1] * k, z], [cx + q[0] * k, y + q[1] * k, z], r, m, 4); } });
  }
  function dial(B, x, labels, hot) {
    ring(B, [x, 0, 0], [[-0.008, 0.088], [-0.026, 0.087], [-0.033, 0.083], [-0.031, 0.078], [-0.018, 0.076]], CHROME);
    ring(B, [x, 0, 0], [[-0.018, 0.077], [-0.018, 0.0005]], FACE);
    const n = labels.length - 1, way = (f) => { const a = -SWEEP + 2 * SWEEP * f; return [Math.sin(a), Math.cos(a)]; };
    for (let i = 0; i <= n * 5; i++) {
      const f = i / (n * 5), [c, s] = way(f), big = i % 5 === 0, r0 = big ? 0.06 : 0.066;
      rod(B, [x + c * r0, s * r0, -0.0188], [x + c * 0.0725, s * 0.0725, -0.0188], big ? 0.0016 : 0.0008, f >= hot ? HOT : INK, 4);
      if (big) numeral(B, String(labels[i / 5]), x + c * 0.047, s * 0.047, -0.0188, 0.0027, f >= hot ? HOT : INK, 0.0009);
    }
  }
  function dash(B) {
    hull(B, [{ z: -0.011, y: 0.004, h: 0.2, w: 0.43, n: 3.4 }, { z: 0.0, y: 0.004, h: 0.216, w: 0.45, n: 3.4 }, { z: 0.05, y: 0.0, h: 0.2, w: 0.43, n: 3.2 }, { z: 0.1, y: -0.01, h: 0.12, w: 0.32, n: 3 }], BLACK, { N: 10, M: 48 });
    limb(B, [[-0.21, 0.02, -0.004, 0.012], [-0.15, 0.098, -0.008, 0.013], [-0.05, 0.112, -0.01, 0.013], [0.05, 0.112, -0.01, 0.013], [0.15, 0.098, -0.008, 0.013], [0.21, 0.02, -0.004, 0.012]], CARBON, { N: 6, M: 12 });      // a lip over the top
    dial(B, -DIAL, [0, 40, 80, 120, 160, 200, 240], 0.99); dial(B, DIAL, [0, 2, 4, 6, 8, 10, 12, 14], 0.78);
    box(B, 0, 0.05, -0.012, 0.082, 0.062, 0.012, CARBON);                                                                     // the screen between them
    box(B, 0, 0.05, -0.0182, 0.07, 0.05, 0.001, lamp([0.2, 0.52, 0.78]));
    for (const [x, y] of [[-0.205, 0.07], [0.205, 0.07], [-0.205, -0.07], [0.205, -0.07]]) ring(B, [x * 0.96, y * 1.05, -0.012], [[0, 0.007], [-0.004, 0.006], [-0.004, 0.0005]], ALU, 10);
    for (let i = 0; i < 3; i++) for (let j = 0; j <= i; j++) for (const s of [-1, 1]) egg(B, s * (0.004 + 0.0) + (j - i / 2) * 0.014, -0.028 - i * 0.011, -0.0115, 0.0038, INK, 1, 6);
  }
  const needle = (B) => {
    limb(B, [[0, -0.016, -0.024, 0.0028], [0, 0.0, -0.024, 0.0032], [0, 0.066, -0.024, 0.0011]], { ...plain([0.9, 0.06, 0.02], 0.5), e: [0.7, 0.05, 0.02] }, { N: 3, M: 8 });
    ring(B, [0, 0, 0], [[-0.018, 0.0095], [-0.029, 0.0085], [-0.03, 0.0005]], CARBON, 18);
  };

  // --- the bars: in the bike's directions, about the top of the steering ------------------------------------------
  function bars(B) {
    // the top clamp, machined; the stem nut; the ignition
    for (const s of [-1, 1]) limb(B, [[0, -0.006, 0.0, 0.062, 0.013], [s * 0.07, -0.004, 0.004, 0.05, 0.014], [s * 0.135, 0, 0.0, 0.05, 0.016], [s * 0.185, 0, -0.008, 0.02, 0.012]], STEEL, { N: 6, M: 18 });
    turned(B, [0, 0.006, -0.018], [[0, 0.033], [0.006, 0.033], [0.01, 0.03], [0.016, 0.022], [0.019, 0.001]], CHROME, 26);
    turned(B, [0, 0.0, 0.058], [[0, 0.034], [0.03, 0.033], [0.038, 0.028], [0.038, 0.001]], BLACK, 26);
    turned(B, [0, 0.038, 0.058], [[0, 0.016], [0.007, 0.015], [0.008, 0.001]], CHROME, 18);
    box(B, 0, 0.058, 0.058, 0.007, 0.026, 0.02, ALU); egg(B, 0, 0.082, 0.058, 0.018, BLACK, 0.95, 12);
    for (const s of [-1, 1]) {
      // the forks: their tops blue, as racers have them, and the clamp's bolts
      turned(B, [s * 0.135, 0, 0], [[-0.08, 0.036], [0.012, 0.036], [0.017, 0.032], [0.017, 0.024]], GOLD, 28);
      turned(B, [s * 0.135, 0, 0], [[0.013, 0.027], [0.02, 0.026], [0.02, 0.018]], CHROME, 24);
      turned(B, [s * 0.135, 0, 0], [[0.016, 0.0185], [0.034, 0.0185], [0.036, 0.016], [0.036, 0.008], [0.03, 0.007], [0.03, 0.0005]], BLUE, 6);
      for (const z of [-0.043, 0.043]) turned(B, [s * 0.098, 0.006, z * 0.8], [[0, 0.0085], [0.007, 0.008], [0.007, 0.0005]], CHROME, 12);
      // the clip-ons, the switches, the grips and their ends
      rod(B, [s * 0.15, -0.008, 0.0], [s * 0.46, -0.026, -0.085], 0.0115, STEEL, 12);
      hull(B, [{ z: -0.028, y: 0, h: 0.04, w: 0.04, n: 4 }, { z: 0.028, y: 0, h: 0.042, w: 0.044, n: 4 }].map((k) => ({ ...k, z: k.z - 0.038, y: -0.012 })), BLACK, { N: 4, M: 20, x: s * 0.272 });
      for (const [z, m] of s < 0 ? [[-0.052, lamp([1.3, 0.7, 0.1])], [-0.032, L_WHITE]] : [[-0.05, lamp([1.5, 0.12, 0.08])], [-0.03, L_YELLOW]]) box(B, s * 0.272, 0.011, z, 0.013, 0.006, 0.01, m);
      rod(B, [s * 0.295, -0.0165, -0.04], [s * 0.452, -0.0256, -0.083], 0.0185, RUBBER, 18);
      rod(B, [s * 0.452, -0.0256, -0.083], [s * 0.482, -0.0274, -0.091], 0.0175, BLUE, 16, 0.015);
      // the lever, its perch, its reservoir under a black cap, and the hose
      rod(B, [s * 0.2, 0.002, 0.0], [s * 0.235, 0.0, 0.035], 0.013, BLACK, 10);
      limb(B, [[s * 0.225, 0.0, 0.036, 0.009, 0.006], [s * 0.3, -0.006, 0.034, 0.008, 0.0055], [s * 0.39, -0.014, 0.004, 0.007, 0.005], [s * 0.445, -0.018, -0.02, 0.009, 0.006]], ALU, { N: 6, M: 10 });
      rod(B, [s * 0.218, 0.0, 0.025], [s * 0.21, 0.05, 0.06], 0.006, STEEL, 8);
      turned(B, [s * 0.21, 0.036, 0.068], [[0, 0.02], [0.004, 0.026], [0.046, 0.027]], glass([0.42, 0.38, 0.3], 0.15), 24);
      turned(B, [s * 0.21, 0.082, 0.068], [[0, 0.03], [0.015, 0.03], [0.018, 0.027], [0.018, 0.0005]], BLACK, 24);
      for (const k of [-1, 1]) egg(B, s * 0.21 + k * 0.015, 0.1005, 0.068, 0.0035, CHROME, 0.6, 8);
      limb(B, [[s * 0.24, 0.004, 0.045, 0.006], [s * 0.3, 0.035, 0.1, 0.006], [s * 0.29, 0.0, 0.17, 0.006], [s * 0.2, -0.07, 0.17, 0.006], [s * 0.1, -0.11, 0.1, 0.006]], BLACK, { N: 8, M: 8 });
      limb(B, [[s * 0.28, -0.01, -0.02, 0.0045], [s * 0.36, 0.012, 0.05, 0.0045], [s * 0.34, -0.02, 0.13, 0.0045], [s * 0.2, -0.09, 0.13, 0.0045]], BLACK, { N: 8, M: 7 });
      limb(B, [[s * 0.25, -0.02, -0.01, 0.005], [s * 0.2, -0.035, 0.045, 0.005], [s * 0.1, -0.03, 0.06, 0.005], [s * 0.05, -0.06, 0.05, 0.005]], BLACK, { N: 8, M: 7 });
    }
  }
  // A hand on its grip, and the arm to it.
  function hand(B, s) {
    const on = (u, y, z) => [s * (0.315 + u), -0.0178 - u * 0.058 + y, -0.0455 - u * 0.272 + z];
    hull(B, [{ z: -0.1, y: 0.02, h: 0.045, w: 0.074 }, { z: -0.07, y: 0.021, h: 0.052, w: 0.094 }, { z: -0.04, y: 0.018, h: 0.04, w: 0.098 }, { z: -0.022, y: 0.012, h: 0.022, w: 0.092 }], L_BLACK, { N: 10, M: 22, x: s * 0.368 });
    for (let i = 0; i < 4; i++) {                                                           // fingers round the grip; two on the lever
      const u = 0.018 + i * 0.0265, far = i < 2, p = (y, z, r) => [...on(u, y, z), r];
      limb(B, far ? [p(0.026, 0.004, 0.0145), p(0.032, 0.034, 0.0135), p(0.022, 0.062, 0.012), p(0.004, 0.066, 0.01)] : [p(0.024, 0.002, 0.0145), p(0.024, 0.026, 0.0135), p(0.002, 0.034, 0.0125), p(-0.02, 0.022, 0.0105)], (f) => (f < 0.3 ? L_BLACK : L_RED), { N: 5, M: 12 });
      egg(B, ...on(u, 0.036, 0.006), 0.0115, i % 2 ? L_WHITE : CARBON, 0.65, 10);                // the knuckles' armour
    }
    limb(B, [[...on(0.004, 0.02, -0.03), 0.016], [...on(-0.012, 0.014, 0.0), 0.0145], [...on(-0.01, -0.006, 0.018), 0.012]], L_RED, { N: 5, M: 12 });
    limb(B, [[s * 0.37, 0.018, -0.095, 0.037, 0.028], [s * 0.375, 0.022, -0.13, 0.044, 0.037], [s * 0.383, 0.02, -0.165, 0.046, 0.041]], (f) => (f > 0.55 && f < 0.8 ? L_WHITE : L_BLACK), { N: 5, M: 20 });   // the cuff
    limb(B, [[s * 0.376, 0.018, -0.14, 0.037, 0.034], [s * 0.4, 0.0, -0.26, 0.048, 0.045], [s * 0.425, -0.03, -0.42, 0.056, 0.053]], flames(1.0, 0.0, 4), { N: 14, M: 36 });
  }
  // The nose round the dash, its wings out to the mirrors, the screen's edge; and the tank below.
  function nose(B) {
    for (const s of [-1, 1]) {
      limb(B, [[s * 0.15, 0.725, 0.5, 0.1, 0.05], [s * 0.27, 0.755, 0.545, 0.085, 0.036], [s * 0.4, 0.79, 0.56, 0.05, 0.022], [s * 0.5, 0.815, 0.548, 0.02, 0.012]], (f) => (f > 0.4 && f < 0.48 ? WHITE : RED), { N: 9, M: 24 });
      limb(B, [[s * 0.19, 0.745, 0.41, 0.03, 0.02], [s * 0.26, 0.772, 0.47, 0.024, 0.012], [s * 0.36, 0.795, 0.52, 0.012, 0.008]], BLACK, { N: 6, M: 12 });
      limb(B, [[s * 0.46, 0.807, 0.55, 0.012], [s * 0.52, 0.815, 0.543, 0.01], [s * 0.56, 0.826, 0.53, 0.011]], CARBON, { N: 5, M: 10 });      // the stalk
    }
    limb(B, [[-0.27, 0.775, 0.52, 0.006], [-0.17, 0.85, 0.585, 0.006], [0, 0.885, 0.615, 0.006], [0.17, 0.85, 0.585, 0.006], [0.27, 0.775, 0.52, 0.006]], glass([0.05, 0.07, 0.09], 0.05), { N: 8, M: 8 });
    hull(B, [{ z: -0.25, y: 0.5, h: 0.16, w: 0.24 }, { z: -0.1, y: 0.53, h: 0.2, w: 0.34 }, { z: 0.02, y: 0.54, h: 0.19, w: 0.34 }, { z: 0.12, y: 0.53, h: 0.1, w: 0.24 }], ([x]) => (Math.abs(x) < 0.02 ? WHITE : RED), { N: 14, M: 34 });
    turned(B, [0, 0.63, -0.06], [[0, 0.05], [0.008, 0.048], [0.01, 0.04], [0.012, 0.0005]], ALU, 28);
  }
  // A mirror's shape, x outward; and its shell behind.
  const SHAPE = [[-0.108, -0.012], [-0.1, 0.02], [-0.068, 0.046], [-0.015, 0.062], [0.045, 0.064], [0.088, 0.048], [0.104, 0.018], [0.094, -0.018], [0.06, -0.044], [0.01, -0.058], [-0.045, -0.054], [-0.088, -0.036]];
  const MIRROR = [0.605, 0.835, 0.515];
  function mirror_shell(B) {
    const row = (k, z) => [...SHAPE, SHAPE[0]].map(([x, y]) => [x * k, y * k, z]);
    sheet(B, [row(1.0, -0.004), row(1.06, -0.006), row(1.1, 0.004)], CARBON); sheet(B, [row(1.1, 0.004), row(1.04, 0.026), row(0.78, 0.048), row(0.35, 0.06), row(0.002, 0.062)], RED);
  }

  const before = R.make_models;
  R.make_models = function () {
    before.call(this);
    this.model("bike alone", (B) => bike_body(B, true)); this.model("bike front", (B) => bike_wheel(B, 0.2)); this.model("bike rear", (B) => bike_wheel(B, 0.3));
    this.model("rider torso", torso); this.model("rider thigh", thigh); this.model("rider shin", shin); this.model("passenger", passenger);
    this.model("rider head", (B) => helmet(B, 0, 0, 0, 0.069, coat([0.75, 0.03, 0.02], 0.1), coat([1.0, 0.66, 0.06], 0.1)));
    for (const [n, f] of Object.entries({ dash, needle, bars, nose, "mirror shell": mirror_shell })) this.model(n, f);
    for (const s of [-1, 1]) this.model(`hand ${s}`, (B) => hand(B, s));
    this.standing = [];
    this.glassy = shader(this.gl, `uniform mat4 u_vp; in vec3 a_pos; in vec2 a_uv; out vec2 v_uv; void main() { v_uv = a_uv; gl_Position = u_vp * vec4(a_pos, 1.0); }`,
      `uniform sampler2D u_back; uniform float u_seen; in vec2 v_uv; out vec4 o;
       void main() { vec3 c = texture(u_back, v_uv).rgb; c = c.r >= 0.0 && c.g >= 0.0 && c.b >= 0.0 ? min(c, 8.0) : vec3(0.0); o = vec4(mix(vec3(0.05, 0.06, 0.08), c * 0.92 + vec3(0.004, 0.008, 0.012), u_seen), 1.0); }`);
    this.panes = new Batch(this.gl, this.glassy, [["a_pos", 3], ["a_uv", 2]]);
    this.back = null;
  };

  R.cockpit = function (g, F, L, h) {
    const floor = F.o[1], t = g.t, B = this.B, lean = this.lean_of === g ? this.lean : 0;
    const put = (name, G, side = 1) => this.stand(this.model(name), G, { side, floor });
    const buzz = g.state === "ride" && !g.carried && g.air <= 0 ? 0.0006 * Math.sin(t * 71) : 0;      // (the engine, felt)
    put("nose", F);
    // the dash, tilted to the rider's eyes
    const tilt = 0.6, ct = Math.cos(tilt), st = Math.sin(tilt), D = { o: at(F, 0, 0.765 + buzz, 0.41), r: F.r, u: add(scale(F.u, ct), scale(F.f, st)), f: add(scale(F.f, ct), scale(F.u, -st)) };
    put("dash", D);
    const share = Math.max(0, Math.min(0.999, (g.speed - C.SPEED_MIN) / (C.SPEED_MAX - C.SPEED_MIN))), gear = 1 + Math.floor(share * 6), pull = share * 6 % 1;
    const rev = g.air > 0 ? 0.9 : g.carried ? 0.16 : 0.48 + 0.4 * pull, want = [g.carried && !(g.speed > 0) ? 0 : g.speed * KMH / 240, rev + 0.006 * Math.sin(t * 43)];
    // (the needles swing after what they show)
    if (this.dials_of !== g) { this.dials = want.slice(); this.dials_of = g; this.dials_t = t; }
    const step = 1 - Math.exp(-9 * Math.max(0, t - this.dials_t)); this.dials_t = t;
    [-DIAL, DIAL].forEach((x, i) => {
      this.dials[i] += (want[i] - this.dials[i]) * step;
      const a = -SWEEP + 2 * SWEEP * Math.max(0, Math.min(1.02, this.dials[i])), c = Math.cos(a), s = Math.sin(a);
      put("needle", { o: at(D, x, 0, 0), r: add(scale(D.r, c), scale(D.u, -s)), u: add(scale(D.u, c), scale(D.r, s)), f: D.f });
    });
    // the screen: the gear, the speed, how much slow motion there is
    const ink = [0.005, 0.02, 0.05], digit = (ch, x, y, k) => { for (const q of SEGS[ch]) { const [a, b] = SEG[q], up = a[0] === b[0]; B.box(D, x + (a[0] + b[0]) / 2 * k, y + (a[1] + b[1]) / 2 * k, -0.0192, up ? k * 0.5 : k * 1.7, up ? k * 1.7 : k * 0.5, 0.0006, ink); } };
    digit(String(gear), -0.023, 0.055, 0.0062);
    [...String(Math.trunc(g.speed * KMH)).padStart(3, " ")].forEach((ch, i) => { if (ch !== " ") digit(ch, -0.001 + i * 0.0135, 0.058, 0.0044); });
    const full = Math.max(0, Math.min(1, g.focus ?? 1)); for (let i = 0; i < 10; i++) if (i < full * 10) B.box(D, -0.0285 + i * 0.0063, 0.0325, -0.0192, 0.0045, 0.006, 0.0006, ink);
    // the lamps under it: indicators, slow motion, damage, a full tank
    const on = Math.floor(t * 5) % 2, lamps = [[lean < -0.25 && on, [0.3, 2.6, 0.5]], [g.slowing, [0.3, 1.0, 3.2]], [g.health <= 2 && on, [3.2, 0.2, 0.1]], [true, [0.25, 1.6, 0.4]], [lean > 0.25 && on, [0.3, 2.6, 0.5]]];
    lamps.forEach(([lit, col], i) => B.box(D, (i - 2) * 0.0165, 0.005, -0.0135, 0.009, 0.006, 0.004, scale(col, 0.03), lit ? col : ZERO));
    // the bars turn a little with the steering, and the hands with them
    const y = -lean * 0.16, c = Math.cos(y), s = Math.sin(y), rake = 0.3, cr = Math.cos(rake), sr = Math.sin(rake), u = add(scale(F.u, cr), scale(F.f, -sr)), f0 = add(scale(F.f, cr), scale(F.u, sr));
    const H = { o: at(F, 0, 0.775 + buzz, 0.175), u, r: add(scale(F.r, c), scale(f0, s)), f: add(scale(f0, c), scale(F.r, -s)) };
    put("bars", H);
    for (const sd of [-1, 1]) put(`hand ${sd}`, H);
    // the mirrors, turned to the rider
    this.panes.clear();
    for (const sd of [-1, 1]) {
      const o = at(F, sd * MIRROR[0], MIRROR[1] + buzz * 2, MIRROR[2]), eye = at(F, 0, 1.17, -0.2), f = norm(add(add(o, scale(eye, -1)), scale(F.f, 0.45))), r = norm(crossv(f, F.u)), up = crossv(r, f), M = { o, r: scale(r, sd), u: up, f };
      this.stand(this.model("mirror shell"), { o, r, u: up, f }, { side: sd, floor });
      const p = (q) => [...at(M, q[0], q[1], -0.0045), 0.5 - sd * (0.27 + q[0] / 0.104 * 0.22), 0.5 + q[1] / 0.064 * 0.46];
      for (let i = 0; i < SHAPE.length; i++) for (const q of [[0, 0], SHAPE[i], SHAPE[(i + 1) % SHAPE.length]]) this.panes.vertex(...p(q));
    }
    const road = frame(add(F.o, [0, 0.012 - h, 0]), F.f);
    if (this.world !== "ponies") this.glow_quad(at(road, 0, 0, L / 2 + 3.5), road, 1.6, 6.0, [0.8, 0.85, 0.7], 0.09);   // the lamp's beam
  };

  // --- the mirrors: the road behind, drawn small after each frame, seen in them the next one ----------------------
  R.draw_mirrors = function (vp) {
    if (!this.panes.n) return;
    const gl = this.gl, u = this.glassy.u;
    gl.useProgram(this.glassy.p);
    gl.uniformMatrix4fv(u.u_vp, false, vp);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.back ? this.back.tex : null);
    gl.uniform1i(u.u_back, 0); gl.uniform1f(u.u_seen, this.back ? 1 : 0);
    this.panes.draw();
    gl.bindTexture(gl.TEXTURE_2D, null);
  };
  R.look_back = function (F, draw_sky, { fogd, day, deep }) {
    if (this.sharpness != null && this.back && (this.back_turn = !this.back_turn)) return;      // (on a phone every other frame will do)
    const gl = this.gl, wide = 720, high = 216;
    if (!this.back) this.back = target(gl, wide, high, { float: this.post.float, depth: true });
    const back = norm([-F.f[0], 0, -F.f[2]]), eye = add(at(F, 0, 1.15, 0), scale(back, 0.75)), proj = m4.perspective(0.5, wide / high, 0.1, 400), vp = m4.mul(proj, m4.look_at(eye, add(eye, add(scale(back, 10), [0, -0.9, 0])), [0, 1, 0]));
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.back.fb); gl.viewport(0, 0, wide, high);
    gl.disable(gl.BLEND); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    draw_sky(vp, eye);
    gl.useProgram(this.ground.p); gl.uniformMatrix4fv(this.ground.u.u_vp, false, vp); gl.uniform3fv(this.ground.u.u_eye, eye);
    this.land.redraw();
    const u = this.lit.u;
    gl.useProgram(this.lit.p); gl.uniformMatrix4fv(u.u_vp, false, vp); gl.uniform3fv(u.u_eye, eye); gl.uniform1f(u.u_fogd, fogd); gl.uniform1f(u.u_day, day); gl.uniform1f(u.u_deep, deep);
    gl.uniformMatrix4fv(u.u_m, false, new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])); gl.uniform1f(u.u_on, 1); gl.uniform1f(u.u_floor, -1e4);
    this.solid.redraw();
    const all = this.standing;
    this.standing = all.filter(({ at: m }) => { const d = (m[12] - eye[0]) * back[0] + (m[14] - eye[2]) * back[2]; return d > 0.3 && d < 45; });
    this.draw_models();
    this.standing = all;
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    gl.useProgram(this.dots.p); gl.uniformMatrix4fv(this.dots.u.u_vp, false, vp); gl.uniform1f(this.dots.u.u_scale, high * proj[5] / 2);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.glyphs);
    this.points.redraw();
    gl.depthMask(true); gl.disable(gl.BLEND);
  };
})();

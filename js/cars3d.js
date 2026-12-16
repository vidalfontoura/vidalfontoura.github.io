"use strict";
// More realistic cars for the 3D chase: better proportions, wheel arches, alloy wheels, bumpers,
// grilles, light clusters, number plates, mirrors, door lines, chrome window surrounds; liveries for
// the police and the black cars, a low supercar for the white one, and proper lorry cabs. Loaded
// after chase3d.js: it replaces the Renderer's car_model, lights and cab.
(function () {
  const X = MR.chase3d;
  if (!X) return;
  const { at, add, scale, rgb, ZERO, NOBOX, UNIT, HEAD, TAIL } = X;
  const R = X.Renderer.prototype;

  // Body and cabin rings: [where along (0 rear .. 1 nose), height, share of the width]; the cabin's
  // rings sit on the body; roof: the stretch the roof panel covers; n: how square the sections are;
  // wheel: [radius, axle positions as shares of the length from the middle].
  const SHAPES = {
    sedan: { n: 3.6, wheel: [0.13, 0.305], roof: [0.33, 0.56],
             body: [[0, 0.17, 0.88], [0.025, 0.25, 0.96], [0.07, 0.285, 1], [0.2, 0.3, 1], [0.5, 0.29, 1], [0.7, 0.275, 1],
                    [0.86, 0.25, 0.99], [0.95, 0.21, 0.96], [1, 0.14, 0.86]],
             cabin: [[0.17, 0.01, 0.8], [0.26, 0.15, 0.84], [0.33, 0.2, 0.86], [0.56, 0.205, 0.86], [0.66, 0.13, 0.85], [0.73, 0.01, 0.82]] },
    hatch: { n: 3.6, wheel: [0.13, 0.32], roof: [0.08, 0.52],
             body: [[0, 0.2, 0.9], [0.02, 0.27, 0.97], [0.08, 0.3, 1], [0.5, 0.29, 1], [0.74, 0.27, 1], [0.9, 0.23, 0.98], [1, 0.14, 0.86]],
             cabin: [[0.02, 0.02, 0.82], [0.06, 0.19, 0.85], [0.1, 0.215, 0.86], [0.52, 0.22, 0.86], [0.64, 0.12, 0.85], [0.71, 0.01, 0.82]] },
    coupe: { n: 3.2, wheel: [0.13, 0.31], roof: [0.36, 0.55],
             body: [[0, 0.17, 0.9], [0.03, 0.23, 0.97], [0.1, 0.255, 1], [0.5, 0.245, 1], [0.78, 0.22, 1], [0.93, 0.17, 0.97], [1, 0.1, 0.86]],
             cabin: [[0.1, 0.01, 0.78], [0.25, 0.11, 0.82], [0.38, 0.165, 0.84], [0.55, 0.165, 0.84], [0.65, 0.1, 0.83], [0.72, 0.01, 0.8]] },
    suv: { n: 5, wheel: [0.15, 0.3], roof: [0.06, 0.66],
           body: [[0, 0.27, 0.93], [0.02, 0.33, 0.98], [0.08, 0.35, 1], [0.5, 0.35, 1], [0.78, 0.335, 1], [0.92, 0.3, 0.98], [1, 0.22, 0.92]],
           cabin: [[0.02, 0.02, 0.88], [0.05, 0.24, 0.9], [0.1, 0.255, 0.91], [0.64, 0.255, 0.91], [0.74, 0.12, 0.9], [0.79, 0.01, 0.88]] },
    wedge: { n: 2.8, wheel: [0.135, 0.31], roof: [0.4, 0.54], low: true,
             body: [[0, 0.17, 0.95], [0.04, 0.21, 1], [0.2, 0.225, 1], [0.45, 0.21, 1], [0.7, 0.16, 1], [0.88, 0.11, 0.98], [1, 0.06, 0.88]],
             cabin: [[0.18, 0.01, 0.76], [0.3, 0.09, 0.8], [0.42, 0.135, 0.8], [0.54, 0.13, 0.8], [0.66, 0.06, 0.78], [0.74, 0.01, 0.76]] },
  };
  X.SHAPES = SHAPES;

  const DARK = [0.012, 0.012, 0.016], TRIM = [0.02, 0.02, 0.025], CHROME = [0.78, 0.8, 0.86];
  const GLASS = [0.012, 0.018, 0.03], PLATE = [0.85, 0.85, 0.8];

  // Flat pieces, straight onto the batch.
  function quad(B, p0, p1, p2, p3, n, col, emit = ZERO, gloss = 0) {
    for (const p of [p0, p1, p2, p0, p2, p3]) B.vert(p, n, col, emit, NOBOX, gloss);
  }
  // A band round centre c in the plane across the frame's r axis (a wheel's face, an arch): from
  // radius r0 to r1, between angles a0 and a1 (0 straight up, toward the front positive).
  function band(B, F, c, side, r0, r1, a0, a1, N, col, emit = ZERO, gloss = 0) {
    const n = scale(F.r, side);
    const P = (a, r) => add(c, add(scale(F.u, Math.cos(a) * r), scale(F.f, Math.sin(a) * r)));
    for (let k = 0; k < N; k++) {
      const s0 = a0 + (a1 - a0) * k / N, s1 = a0 + (a1 - a0) * (k + 1) / N;
      quad(B, P(s0, r0), P(s0, r1), P(s1, r1), P(s1, r0), n, col, emit, gloss);
    }
  }

  // An alloy wheel: tyre tread and sidewall, a chrome lip, five spokes over a dark dish, a hub cap;
  // a neon ring for the chasers. side: which way its face looks (+1 right).
  function alloy(B, F, x, y, z, r, wdt, side, spin, { glow = null, rim = CHROME, N = 10 } = {}) {
    const c = at(F, x, y, z);
    const face = (off) => add(c, scale(F.r, side * off));
    const P = (a, rr, off) => add(face(off), add(scale(F.u, Math.cos(a) * rr), scale(F.f, Math.sin(a) * rr)));
    const tyre = [0.03, 0.03, 0.034];
    for (let k = 0; k < N; k++) {                                   // the tread
      const a0 = (k / N) * Math.PI * 2, a1 = ((k + 1) / N) * Math.PI * 2;
      const n0 = add(scale(F.u, Math.cos(a0)), scale(F.f, Math.sin(a0))), n1 = add(scale(F.u, Math.cos(a1)), scale(F.f, Math.sin(a1)));
      const v = [[P(a0, r, -wdt / 2), n0], [P(a0, r, wdt / 2), n0], [P(a1, r, wdt / 2), n1],
                 [P(a0, r, -wdt / 2), n0], [P(a1, r, wdt / 2), n1], [P(a1, r, -wdt / 2), n1]];
      for (const [p, n] of v) B.vert(p, n, tyre, ZERO, NOBOX, 0.12);
    }
    band(B, F, face(wdt / 2), side, r * 0.74, r, 0, Math.PI * 2, N, [0.045, 0.045, 0.05], ZERO, 0.15);   // the sidewall
    band(B, F, face(wdt / 2 - 0.004), side, r * 0.66, r * 0.74, 0, Math.PI * 2, N, rim, ZERO, 0.95);     // the lip
    if (glow) band(B, F, face(wdt / 2 + 0.002), side, r * 0.75, r * 0.8, 0, Math.PI * 2, N, ZERO, glow, 0);
    band(B, F, face(wdt / 2 - 0.016), side, r * 0.14, r * 0.66, 0, Math.PI * 2, 8, [0.03, 0.03, 0.035], ZERO, 0.3);   // the dish
    const s = face(wdt / 2 - 0.008), n = scale(F.r, side);
    const S = (a, rr) => add(s, add(scale(F.u, Math.cos(a) * rr), scale(F.f, Math.sin(a) * rr)));
    for (let k = 0; k < 5; k++) {                                   // five spokes, turning
      const a = spin + (k / 5) * Math.PI * 2;
      quad(B, S(a - 0.2, r * 0.14), S(a + 0.2, r * 0.14), S(a + 0.085, r * 0.67), S(a - 0.085, r * 0.67), n, rim, ZERO, 0.9);
    }
    band(B, F, face(wdt / 2 - 0.006), side, 0, r * 0.15, 0, Math.PI * 2, 6, scale(rim, 0.9), ZERO, 0.95);   // the hub cap
  }

  // A ring value (k: 1 height, 2 width share) at s along a list of rings.
  function share_at(rings, s, k) {
    for (let i = 0; i + 1 < rings.length; i++) if (s <= rings[i + 1][0]) {
      const t = (s - rings[i][0]) / (rings[i + 1][0] - rings[i][0]);
      return rings[i][k] + (rings[i + 1][k] - rings[i][k]) * t;
    }
    return rings[rings.length - 1][k];
  }

  R.car_model = function (g, v, F, W, L, paint, kind, flash) {
    const B = this.B;
    const style = kind === "car" ? ["sedan", "hatch", "coupe", "sedan", "hatch"][Math.trunc(Math.abs(v.x * 3 + v.speed * 7)) % 5]
                                 : { police: "sedan", federal: "suv", rogue: "wedge" }[kind] || "sedan";
    const S = SHAPES[style];
    const y0 = S.low ? 0.075 : style === "suv" ? 0.12 : 0.095;
    const z = (s) => (s - 0.5) * L;
    const top = (s) => y0 + share_at(S.body, s, 1);
    const gloss = kind === "federal" ? 0.9 : kind === "rogue" ? 0.85 : 0.65;
    const body = kind === "police" ? rgb("blue", 0.55) : paint;
    // the body, a little darker toward its sills
    B.shell(F, S.body.map(([s, h, w]) => ({ z: z(s), w: w * W, h, y: y0, n: S.n })),
            (i, k, x, yr) => [yr < -0.35 ? scale(body, 0.6) : body, ZERO, gloss], { M: 14 });
    // the glass, deeply tinted, and the roof over it
    const cab = S.cabin.map(([s, h, w]) => ({ z: z(s), w: w * W, h, y: top(s) - 0.01, n: S.n + 0.6, tumble: 0.32 }));
    B.shell(F, cab, () => [kind === "federal" ? [0.006, 0.008, 0.012] : GLASS, [0, 0.008, 0.014], 0.98], { M: 14 });
    const lid = cab.filter((r) => r.z >= z(S.roof[0]) - 1e-6 && r.z <= z(S.roof[1]) + 1e-6);
    const roof = kind === "police" ? rgb("white", 0.92) : scale(body, 1.04);
    if (lid.length >= 2) B.shell(F, lid.map((r) => ({ z: r.z, w: r.w * 0.7, h: 0.03, y: r.y + r.h - 0.02, n: 4 })), () => [roof, ZERO, gloss], { M: 10, caps: false });
    // chrome round the windows (along the belt line), a dark pillar between the doors
    const c0 = S.cabin[0][0], c1 = S.cabin[S.cabin.length - 1][0], mid = (c0 + c1) / 2;
    const chrome = kind === "federal" || kind === "rogue" ? CHROME : scale(CHROME, 0.8);
    for (const sd of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= 3; i++) {
        const s = c0 + (c1 - c0) * (0.08 + 0.84 * i / 3);
        pts.push([sd * (share_at(S.cabin, s, 2) * W / 2 + 0.002), top(s) + 0.004, z(s)]);
      }
      for (let i = 0; i + 1 < pts.length; i++) B.tube(F, pts[i], pts[i + 1], 0.006, 0.006, chrome, { gloss: 0.95, n: 4, ends: false });
      B.box(F, sd * share_at(S.cabin, mid, 2) * W * 0.47, top(mid) + share_at(S.cabin, mid, 1) * 0.5, z(mid) + 0.02, 0.012,
            share_at(S.cabin, mid, 1) * 0.9, 0.045, TRIM);
    }
    // wheels in dark arches
    const [wr, wz] = S.wheel;
    const spin = -(v.y * UNIT) / wr;
    const ring = { police: [0.2, 0.5, 3], federal: [1.2, 0.2, 2.6], rogue: [2.4, 2.6, 3] }[kind] || null;
    for (const zz of [L * wz, -L * wz]) for (const sd of [-1, 1]) {
      const bw = share_at(S.body, zz / L + 0.5, 2) * W;
      alloy(B, F, sd * (bw / 2 - 0.045), wr, zz, wr, 0.085, sd, spin, { glow: ring });
      const c = at(F, sd * (bw / 2 + 0.003), wr, zz);
      band(B, F, c, sd, wr * 1.0, wr * 1.2, -Math.PI * 0.55, Math.PI * 0.55, 8, DARK, ZERO, 0.2);   // the arch
    }
    // the sides: a shoulder line, door seams, handles, sills; the police's white doors
    const doors = style === "coupe" || style === "wedge" ? [[0.38, 0.66]] : [[0.27, 0.48], [0.48, 0.68]];
    for (const sd of [-1, 1]) {
      const sx = (s) => sd * (share_at(S.body, s, 2) * W / 2 + 0.003);
      B.tube(F, [sx(0.1), top(0.1) - 0.05, z(0.1)], [sx(0.88), top(0.88) - 0.05, z(0.88)], 0.004, 0.004, scale(body, 1.35), { gloss, n: 4, ends: false });
      for (const [d0, d1] of doors) {
        const h = share_at(S.body, d0, 1) * 0.72;
        if (kind === "police") B.box(F, sx(d0) + sd * 0.001, y0 + h * 0.62, z((d0 + d1) / 2), 0.004, h * 0.82, (d1 - d0) * L * 0.96, rgb("white", 0.95), ZERO);
        B.box(F, sx(d0), y0 + h * 0.55, z(d0), 0.004, h * 0.95, 0.006, TRIM);                          // the seam
        B.box(F, sx(d1 - 0.06), top(d1) - 0.06, z(d1 - 0.06), 0.008, 0.012, 0.035, CHROME);           // the handle
      }
      B.box(F, sx(0.5) - sd * 0.002, y0 + 0.012, 0, 0.008, 0.022, L * 0.5, kind === "rogue" ? [0.06, 0.06, 0.07] : TRIM);   // the sill
      if (kind === "police") B.box(F, sx(0.5) + sd * 0.002, y0 + share_at(S.body, 0.5, 1) * 0.25, z(0.5), 0.004, 0.018, L * 0.7, ZERO, [0.3, 0.8, 4]);
      else if (kind === "federal") B.box(F, sx(0.5) + sd * 0.002, y0 + 0.045, z(0.5), 0.004, 0.012, L * 0.72, ZERO, [1.4, 0.25, 3]);
      else if (kind === "rogue") {
        B.box(F, sx(0.5) + sd * 0.002, y0 + 0.05, z(0.5), 0.004, 0.012, L * 0.75, ZERO, [2.2, 2.4, 3]);
        B.box(F, sx(0.3), y0 + 0.13, z(0.3), 0.01, 0.06, L * 0.12, DARK);                                // its side intakes
      }
      // the mirror, at the windscreen's foot
      const ms = c1 - 0.05, mx = sd * (share_at(S.cabin, ms, 2) * W / 2 + 0.045), my = top(ms) + 0.035;
      B.box(F, mx, my, z(ms), 0.05, 0.035, 0.03, kind === "police" ? rgb("white", 0.9) : body);
      B.box(F, mx + sd * 0.002, my, z(ms) - 0.016, 0.042, 0.027, 0.003, scale(CHROME, 0.6), ZERO);
    }
    // the front: a bumper with a splitter, the grille between the lights; the back: bumper, plate
    const nose = S.body[S.body.length - 1], tail = S.body[0];
    const fy = y0 + share_at(S.body, 0.96, 1) * 0.68, ry = y0 + share_at(S.body, 0.03, 1) * 0.74;
    const trim_paint = kind === "rogue" ? [0.03, 0.03, 0.035] : scale(body, 0.8);
    B.box(F, 0, y0 + 0.035, L / 2 - 0.02, nose[2] * W * 1.02, 0.06, 0.06, trim_paint);
    B.box(F, 0, y0 + 0.012, L / 2 - 0.005, nose[2] * W * 0.9, 0.012, 0.05, DARK);
    const gw = style === "suv" ? 0.5 : style === "wedge" ? 0.6 : 0.4, gh = style === "suv" ? 0.08 : 0.045;
    B.box(F, 0, fy - 0.035, L / 2 + 0.002, nose[2] * W * gw, gh, 0.012, DARK);
    for (const i of [-1, 1])
      B.box(F, 0, fy - 0.035 + i * gh * 0.25, L / 2 + 0.006, nose[2] * W * gw * 0.96, 0.004, 0.004,
            kind === "federal" || style === "suv" ? CHROME : scale(CHROME, 0.5));
    B.box(F, 0, y0 + 0.045, -L / 2 + 0.02, tail[2] * W * 1.02, 0.07, 0.06, trim_paint);
    B.box(F, 0, y0 + 0.012, -L / 2 + 0.03, tail[2] * W * 0.6, 0.02, 0.04, DARK);                          // the diffuser
    B.box(F, 0, ry - 0.06, -L / 2 - 0.004, W * 0.22, 0.05, 0.006, PLATE, [0.12, 0.12, 0.1]);              // the plate
    for (const sd of [-1, 1]) B.box(F, sd * W * 0.3, y0 + 0.03, -L / 2 - 0.004, 0.035, 0.025, 0.03, scale(CHROME, 0.7));   // exhausts
    if (kind === "rogue") {                                         // a wing on the supercar's tail
      const wy = top(0.04) + 0.08;
      for (const sd of [-1, 1]) B.box(F, sd * W * 0.28, wy - 0.04, z(0.05), 0.015, 0.08, 0.04, DARK);
      B.box(F, 0, wy, z(0.04), W * 0.94, 0.014, 0.12, rgb("white", 0.95));
      B.box(F, 0, wy + 0.009, z(0.04) - 0.055, W * 0.94, 0.006, 0.01, ZERO, [2.2, 0.1, 0.08]);
    }
    this.lights(F, W, L, fy, v, { ry, car: true });
    if (kind === "police") {                                        // the light bar on its roof
      const [a, b] = flash ? [[4, 0.2, 0.15], [0.2, 0.4, 4]] : [[0.2, 0.4, 4], [4, 0.2, 0.15]];
      const r = lid[Math.floor(lid.length / 2)] || cab[2];
      const y = r.y + r.h + 0.02;
      B.box(F, 0, y - 0.005, r.z, W * 0.62, 0.02, 0.09, [0.04, 0.04, 0.05]);
      B.box(F, -W * 0.16, y + 0.02, r.z, W * 0.28, 0.04, 0.08, ZERO, a);
      B.box(F, W * 0.16, y + 0.02, r.z, W * 0.28, 0.04, 0.08, ZERO, b);
      this.dot(at(F, -W * 0.16, y + 0.05, r.z), a, 0.7, 0.45);
      this.dot(at(F, W * 0.16, y + 0.05, r.z), b, 0.7, 0.45);
    }
    const under = { federal: [0.5, 0.1, 0.9], rogue: [0.8, 0.9, 1.2], police: [0.1, 0.3, 1.0] }[kind];
    if (under) this.glow_quad(at(F, 0, 0.02, 0), F, W * 1.5, L * 1.2, under, 0.22);
    if (kind === "rogue") {
      for (let k = 1; k < 12; k++) for (const sd of [-1, 1])
        this.dot(at(F, sd * W * 0.32, 0.22, -L / 2 - k * 0.25), [1.4, 1.5, 1.8], 0.22, 0.6 * (1 - k / 12));
    }
  };

  // Head and tail lights: clusters in dark housings (projectors and a running-light strip at the
  // front, red clusters and a light bar at the back), an indicator, the beams on the road and the
  // reflections in it. For lorries also the trailer's back: doors, locking bars, an under-run bar,
  // side skirts.
  R.lights = function (F, Wd, L, y, v, { ry = y, led = true, car = false } = {}) {
    const B = this.B;
    const fz = L / 2 + 0.004, rz = -L / 2 - 0.004;
    for (const s of [-1, 1]) {
      const hx = s * Wd * 0.34, hw = Wd * (car ? 0.24 : 0.2);
      B.box(F, hx, y, fz - 0.006, hw, 0.05, 0.02, [0.03, 0.035, 0.045], ZERO);                      // the housing
      B.box(F, hx - s * hw * 0.22, y, fz + 0.004, hw * 0.34, 0.03, 0.006, ZERO, HEAD);               // the projectors
      if (led) B.box(F, hx, y + 0.022, fz + 0.006, hw * 0.92, 0.006, 0.004, ZERO, [1.5, 1.9, 2.6]);  // running light
      const tx = s * Wd * 0.36, tw = Wd * 0.22;
      B.box(F, tx, ry, rz + 0.006, tw, 0.05, 0.02, [0.08, 0.0, 0.0], ZERO);                         // red housing
      B.box(F, tx, ry + 0.008, rz - 0.003, tw * 0.86, 0.014, 0.006, ZERO, TAIL);
      this.dot(at(F, hx, y, L / 2 + 0.05), [1.5, 1.45, 1.3], 0.3, 0.5);
      this.dot(at(F, tx, ry, -L / 2 - 0.05), [2, 0.1, 0.05], 0.28, 0.6);
      this.glow_quad(at(F, tx, 0.012, -L / 2 - 0.5), F, 0.16, 1.0, [1, 0.05, 0.03], 0.35);
    }
    if (led) B.box(F, 0, ry + 0.035, rz - 0.002, Wd * 0.5, 0.008, 0.006, ZERO, [2.2, 0.06, 0.05]);    // the light bar
    this.glow_quad(at(F, 0, 0.01, L / 2 + 1.7), F, Wd * 1.1, 3.0, [0.9, 0.9, 0.7], 0.08);           // the beams ahead
    if (v.blink > 0 && Math.floor(v.blink * 4) % 2) {
      const right = v.next_lane + 0.5 > v.x;
      const s = (right ? 1 : -1) * (v.oncoming ? -1 : 1);
      B.box(F, s * Wd * 0.48, ry, -L / 2 + 0.01, 0.04, 0.035, 0.03, ZERO, [3.2, 1.6, 0.1]);
      B.box(F, s * Wd * 0.48, y, L / 2 - 0.01, 0.04, 0.03, 0.03, ZERO, [3.2, 1.6, 0.1]);
      this.dot(at(F, s * Wd * 0.5, ry, -L / 2 + 0.05), [2.5, 1.2, 0.1], 0.35, 0.7);
    }
    if (v.kind === "truck") {                                        // the trailer's back and sides
      for (const sd of [-1, 1]) {
        B.box(F, sd * Wd * 0.25, 0.75, rz - 0.002, 0.008, 1.16, 0.004, TRIM);
        B.box(F, sd * Wd * 0.04, 0.72, rz - 0.006, 0.02, 0.3, 0.01, CHROME);
        B.box(F, sd * (Wd * 0.51 + 0.002), 0.17, -L * 0.12, 0.006, 0.12, L * 0.42, [0.05, 0.05, 0.06]);
      }
      B.box(F, 0, 0.75, rz - 0.002, 0.008, 1.16, 0.004, TRIM);
      B.box(F, 0, 0.12, rz - 0.03, Wd * 0.9, 0.05, 0.04, [0.15, 0.15, 0.17]);
      for (const sd of [-1, 1]) B.box(F, sd * Wd * 0.4, 0.12, rz - 0.06, 0.06, 0.05, 0.01, ZERO, [2.5, 0.08, 0.05]);
    }
  };

  // A lorry's cab from z0 to z1: rounded and glossy, side windows, a wide windscreen, a chrome
  // grille and bumper, mirrors on arms, steps, and lights over the windscreen.
  R.cab = function (F, W, z0, z1, h, paint) {
    const B = this.B, d = z1 - z0;
    B.shell(F, [{ z: z0, w: W, h, y: 0.12, n: 8 }, { z: z0 + d * 0.72, w: W, h, y: 0.12, n: 8 },
                { z: z0 + d * 0.93, w: W * 0.98, h: h * 0.93, y: 0.12, n: 7 }, { z: z1, w: W * 0.95, h: h * 0.78, y: 0.14, n: 6 }],
            () => [paint, ZERO, 2.14], { M: 16 });                  // (2.14: lacquered paint, as the cars have)
    const wy = 0.12 + h * 0.56;
    B.shell(F, [{ z: z0 + d * 0.88, w: W * 0.92, h: 0.3, y: wy, n: 6 }, { z: z0 + d * 0.97, w: W * 0.9, h: 0.27, y: wy, n: 6 }],
            () => [GLASS, [0, 0.01, 0.018], 0.98], { M: 14 });
    for (const sd of [-1, 1]) {
      B.box(F, sd * (W / 2 + 0.003), wy + 0.15, z0 + d * 0.62, 0.006, 0.24, d * 0.42, GLASS, [0, 0.01, 0.018]);   // side windows
      B.box(F, sd * (W / 2 + 0.004), wy + 0.15, z0 + d * 0.62, 0.008, 0.26, 0.01, TRIM);
      B.tube(F, [sd * (W / 2), wy + 0.2, z1 - d * 0.18], [sd * (W / 2 + 0.08), wy + 0.2, z1 - d * 0.18], 0.008, 0.008, CHROME, { gloss: 0.9, n: 4, ends: false });
      B.box(F, sd * (W / 2 + 0.09), wy + 0.12, z1 - d * 0.18, 0.025, 0.16, 0.04, [0.04, 0.04, 0.05]);         // the mirror
      for (const st of [0.2, 0.32]) B.box(F, sd * (W / 2 - 0.01), st, z0 + d * 0.62, 0.03, 0.015, 0.12, scale(CHROME, 0.7));   // steps
    }
    B.box(F, 0, 0.12 + h * 0.3, z1 + 0.004, W * 0.6, h * 0.3, 0.012, DARK);                                       // the grille
    for (let i = 0; i < 5; i++) B.box(F, 0, 0.12 + h * (0.17 + i * 0.065), z1 + 0.01, W * 0.58, 0.008, 0.006, CHROME);
    B.box(F, 0, 0.16, z1 + 0.015, W * 1.0, 0.08, 0.05, scale(CHROME, 0.75));                                    // the bumper
    B.box(F, 0, 0.12 + h * 0.97, z0 + d * 0.8, W * 0.8, 0.02, 0.04, ZERO, [2.6, 1.6, 0.3]);                      // lights over its windscreen
  };
})();

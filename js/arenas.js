"use strict";
// Where the fight takes place (arenas.py): each arena with its own light, scenery and
// weather. An arena gives the fight
// - backdrop: parts that never move (the floor, the walls, what stands at the sides);
// - scenery(t, cam_u): parts that move, at step t, with the camera at cam_u (parallax);
// - light: where the moon, the sun or the lamp is;
// - weather: what drifts down through the air (see Effects.step);
// - outline(): the arena as a few plain lines, for the simpler line drawings;
// - reflect: whether the floor shines.
(function () {
  const { py, R } = MR;
  const { accent, boxed, circle, disk, ellipse, filled, limb, petal, polygon, rays, segments, tint, union } = MR.shapes;

  const TOP = -0.98;            // the top of the arena

  // Mark a wide, faint fill (a glow, mist, a shaft of light): it tints the rain passing
  // through, and the line-drawing looks leave it out.
  function haze(part) { part.haze = true; return part; }

  // A floor seen a little from above: boards running toward the viewer, spreading out
  // as they come nearer, and seams across them further apart.
  function boards(g, w, { k = 0.2 } = {}) {
    const near = g + 0.3;
    const run = [];
    for (let i = 1; i < Math.trunc(2 * w / 0.25); i++) {
      const x = -w + 0.25 * i;
      run.push([[x, g + 0.03], [x * 1.5, near]]);
    }
    const seams = [g + 0.07, g + 0.13, g + 0.22].map((y) => [[-w * 1.6, y], [w * 1.6, y]]);
    return [segments(run, { w: 0.012, k }), segments(seams, { w: 0.01, k: k * 0.8 })];
  }

  function floor_line(g, w, { k = 0.45 } = {}) {
    const near = g + 0.3;
    return [segments([[[-w, g + 0.03], [w, g + 0.03]]], { w: 0.03, k }),
            segments([[[-w, g + 0.03], [-w * 1.5, near]], [[w, g + 0.03], [w * 1.5, near]]], { w: 0.03, k: k * 0.9 })];
  }

  // A paper lantern hanging from hang, swaying, a candle flickering inside.
  function lantern(hang, t, i, { length = 0.09, colour = "spec1" } = {}) {
    const a = py.radians(7 * Math.sin(t * 0.25 + i * 1.3));
    const cx = hang[0] + Math.sin(a) * length, cy = hang[1] + Math.cos(a) * length;
    const flicker = 0.85 + 0.15 * Math.sin(t * 1.7 + i * 2.1);
    return [tint(ellipse(cx, cy, 0.035, 0.045, { k: 1.0 * flicker }), colour),
            tint(circle(cx, cy + 0.005, 0.075, { w: 0.01, k: 0.3 * flicker }), colour),
            tint(limb([hang, [cx, cy - 0.04]], 0.006, 0.006, { k: 0.4 }), colour),
            tint(limb([[cx, cy + 0.045], [cx + Math.sin(a) * 0.03, cy + 0.08]], 0.005, 0.003, { k: 0.7 }), colour)];
  }

  // A line of mountains.
  function ridge(xs, base, height, seed, { rough = 0.08, freq = 1.7 } = {}) {
    const r = new R.Random(seed);
    return xs.map((x) => [x, base - height * Math.abs(Math.sin(x * freq + seed)) - rough * r.random()]);
  }

  function shifted(points, dx) { return points.map(([x, y]) => [x + dx, y]); }

  function path(points) {
    const out = [];
    for (let i = 0; i + 1 < points.length; i++) out.push([points[i], points[i + 1]]);
    return out;
  }

  // part, only above the height line (a sun going down behind the sea).
  function above(part, line) {
    const cut = (u, v) => (v > line ? null : part(u, v));
    const out = boxed(cut, part.box[0], part.box[1], part.box[2], Math.min(part.box[3], line));
    for (const name of ["tint", "accent", "haze"]) {
      if (name in part) out[name] = part[name];
    }
    return out;
  }

  // A sun (or a big low moon): a bright disk, rings of glow breathing round it.
  function sun(cx, cy, r, t, { colour = "spec2", halo = "spec1" } = {}) {
    const glow = 0.03 * Math.sin(t * 0.12);
    return [tint(haze(disk(cx, cy, r, { k: 0.55 })), colour), tint(circle(cx, cy, r, { w: 0.014, k: 0.9 }), colour),
            tint(circle(cx, cy, r * 1.45 + glow, { w: 0.012, k: 0.25 }), halo),
            tint(circle(cx, cy, r * 1.9 + glow, { w: 0.008, k: 0.15 }), halo)];
  }

  // Smoke rising from (x, y): puffs that drift up, sway, spread and fade, one after another.
  function smoke(x, y, t, { seed = 0, rise = 0.5, colour = null, k = 0.16 } = {}) {
    const out = [];
    for (let i = 0; i < 5; i++) {
      const age = py.mod(t * 0.012 + i / 5 + seed * 0.37, 1.0);
      const py_ = y - rise * age;
      const px = x + 0.05 * Math.sin(t * 0.06 + age * 5 + seed) * age;
      const r = 0.012 + 0.05 * age;
      const part = haze(ellipse(px, py_, r, r * 0.8, { k: k * (1 - age) }));
      out.push(colour ? tint(part, colour) : part);
    }
    return out;
  }

  // Fireflies: each wanders round its spot [u, v, phase], glowing and fading.
  function fireflies(t, spots, { colour = "spec2" } = {}) {
    const out = [];
    for (const [u, v, phase] of spots) {
      const glow = Math.sin(t * 0.21 + phase);
      if (glow < 0.1) continue;
      const x = u + 0.08 * Math.sin(t * 0.013 + phase * 3);
      const y = v + 0.05 * Math.sin(t * 0.017 + phase * 5);
      out.push(tint(ellipse(x, y, 0.007, 0.011, { k: 0.5 + 0.8 * glow }), colour));
    }
    return out;
  }

  // Python class attributes: readable on the class (ARENAS[i].training_only, .name) and on
  // its instances (this.weather, stage.name), and overridden by instance attributes.
  function attrs(cls, values) {
    for (const [key, value] of Object.entries(values)) {
      cls.prototype[key] = value;
      Object.defineProperty(cls, key, { value, writable: true, configurable: true, enumerable: true });
    }
    if ("name" in values) {
      Object.defineProperty(cls, "arena_name", { value: values.name, writable: true, configurable: true });
    }
  }

  class Arena {
    constructor(ground, wall) {
      this.g = ground;
      this.w = wall;
      this.rng = new R.Random(this.name);   // (Python: hash(name) & 0xFFFF)
      this.backdrop = this.build();
    }

    build() { return []; }

    scenery(t, cam_u) { return []; }

    // Polylines: the floor and the walls, and the moon or sun if there is one.
    outline() {
      const g = this.g + 0.03, w = this.w;
      const lines = [[[-w, g], [w, g]], [[-w, TOP], [-w, g]], [[w, TOP], [w, g]]];
      if (this.sky) {
        const [mx, my] = this.light, r = this.light_r;
        const ring = [];
        for (let a = 0; a < 25; a++) ring.push([mx + r * Math.cos(a * Math.PI / 12), my + r * Math.sin(a * Math.PI / 12)]);
        lines.push(ring);
      }
      return lines;
    }

    // Things that happen now and then (lightning): a list of sound names, once each.
    events(t) { return []; }
  }
  attrs(Arena, { name: "?", light: [0.5, -0.6], weather: null, reflect: true, sky: true, training_only: false,
                 code_rain: 0.35, rain_speed: 1.0, light_r: 0.2 });

  // A temple courtyard at night: a full moon, mountains, a pagoda, paper lanterns on a
  // rope, a cherry tree in blossom, petals drifting down.
  class Temple extends Arena {
    build() {
      const g = this.g, w = this.w;
      this.light = [w * 0.45, -0.62];
      const [mx, my] = this.light;
      const bricks = [];
      for (const sx of [-1, 1]) {
        for (let i = 1; i < 11; i++) { const y = g - 0.18 * i; bricks.push([[sx * w, y], [sx * (w - 0.05), y]]); }
      }
      const xs = py.range(Math.trunc(w * 2.8 / 0.12) + 2).map((i) => -w * 1.4 + i * 0.12);
      this.peaks = ridge(xs, g - 0.28, 0.25, 0.6);
      const r = new R.Random(3);
      this.stars = [];
      for (let i = 0; i < 28; i++) {
        this.stars.push([r.uniform(-w * 1.3, w * 1.3), r.uniform(-0.98, g - 0.62), r.uniform(0.15, 0.5), r.uniform(0, 6.3)]);
      }
      this.stars = this.stars.filter((s) => py.hypot(s[0] - mx, s[1] - my) > 0.34);
      this.hills = ridge(xs, g - 0.08, 0.12, 4.2, { rough: 0.03, freq: 2.6 });
      this.flies = [];
      for (let i = 0; i < 9; i++) this.flies.push([r.uniform(-w, w), r.uniform(g - 0.45, g - 0.05), r.uniform(0, 6.3)]);
      // A cherry branch reaching in from the left, over the fight, in blossom.
      const bx = -w;
      const branch = [[bx, -0.72], [bx + 0.25, -0.78], [bx + 0.5, -0.74], [bx + 0.72, -0.8]];
      const twigs = [[[bx + 0.25, -0.78], [bx + 0.3, -0.88]], [[bx + 0.5, -0.74], [bx + 0.58, -0.66]],
                     [[bx + 0.5, -0.74], [bx + 0.55, -0.84]]];
      const blossoms = py.range(9).map((i) => [bx + 0.08 + 0.09 * i + 0.03 * Math.sin(i * 2.3), -0.76 + 0.06 * Math.sin(i * 1.7)]);
      for (const [, end] of twigs) blossoms.push(end);
      return [
        ...floor_line(g, w),
        segments([[[-w, TOP], [-w, g + 0.03]], [[w, TOP], [w, g + 0.03]]], { w: 0.03, k: 0.5 }),
        segments(bricks, { w: 0.018, k: 0.3 }), ...boards(g, w),
        circle(mx, my, 0.2, { k: 0.55 }), haze(disk(mx, my, 0.2, { k: 0.16 })),
        segments(path(branch).concat(twigs), { w: 0.02, k: 0.4 }),
        ...blossoms.map(([x, y]) => accent(union(ellipse(x, y, 0.03, 0.02, { k: 0.8 }),
                                                 ellipse(x + 0.015, y - 0.012, 0.018, 0.014, { k: 1.0 })))),
      ];
    }

    scenery(t, cam_u) {
      const g = this.g, w = this.w;
      const far = cam_u * 0.75, mid = cam_u * 0.5;
      const out = [];
      for (const [x, y, rate, phase] of this.stars) {
        const k = 0.5 + 0.5 * Math.sin(t * rate + phase);
        if (k > 0.3) out.push(tint(ellipse(x + cam_u * 0.9, y, 0.011, 0.018, { k: 0.35 + 0.8 * k }), "white"));
      }
      const [mx, my] = this.light;
      const glow = 0.04 * Math.sin(t * 0.15);
      out.push(circle(mx, my, 0.27 + glow, { w: 0.012, k: 0.22 }), circle(mx, my, 0.35 + glow, { w: 0.008, k: 0.16 }));
      out.push(segments(path(shifted(this.peaks, far)), { w: 0.018, k: 0.3 }));
      out.push(segments(path(shifted(this.hills, cam_u * 0.6)), { w: 0.014, k: 0.2 }));
      out.push(...fireflies(t, this.flies));
      const sx = w - 0.3;
      out.push(segments([[[sx - 0.05, g + 0.03], [sx - 0.04, g - 0.1]], [[sx + 0.05, g + 0.03], [sx + 0.04, g - 0.1]],
                         [[sx - 0.09, g - 0.1], [sx + 0.09, g - 0.1]], [[sx - 0.07, g - 0.2], [sx + 0.07, g - 0.2]],
                         [[sx - 0.09, g - 0.2], [sx, g - 0.27]], [[sx, g - 0.27], [sx + 0.09, g - 0.2]]],
                        { w: 0.016, k: 0.35 }));
      out.push(tint(ellipse(sx, g - 0.15, 0.03, 0.03, { k: 0.7 + 0.15 * Math.sin(t * 1.3) }), "spec1"));
      out.push(...smoke(sx, g - 0.28, t, { seed: 1, rise: 0.45 }));
      const px = -w * 0.45 + mid, lines = [];
      for (let i = 0; i < 3; i++) {
        const y = g - 0.16 - 0.18 * i, hw = 0.22 - 0.05 * i;
        lines.push([[px - hw, y + 0.025], [px - hw * 0.6, y]], [[px - hw * 0.6, y], [px + hw * 0.6, y]],
                   [[px + hw * 0.6, y], [px + hw, y + 0.025]],
                   [[px - hw * 0.55, y], [px - hw * 0.55, y + 0.16]], [[px + hw * 0.55, y], [px + hw * 0.55, y + 0.16]]);
      }
      lines.push([[px, g - 0.52], [px, g - 0.64]]);
      out.push(segments(lines, { w: 0.016, k: 0.3 }));
      for (let i = 0; i < 3; i++) {
        const y = g - 0.08 - 0.18 * i;
        out.push(tint(ellipse(px, y, 0.025, 0.03, { k: 0.45 + 0.1 * Math.sin(t * 0.9 + i) }), "spec1"));
      }
      const rope = py.range(17).map((i) => -w + i * w / 8).map((x) => [x, -0.8 + 0.12 * (1 - (x / w) ** 2)]);
      out.push(segments(path(rope), { w: 0.012, k: 0.25 }));
      [-0.25 * w, 0.25 * w, 0.75 * w].forEach((x, i) => {
        out.push(...lantern([x, -0.8 + 0.12 * (1 - (x / w) ** 2)], t, i));
      });
      for (let i = 0; i < 2; i++) {
        const cx = mx - 0.6 + py.mod(t * 0.004 + i * 0.55, 1.2);
        const cy = my - 0.05 + 0.1 * i;
        out.push(union(ellipse(cx, cy, 0.1, 0.03, { k: 0.22 }), ellipse(cx + 0.07, cy - 0.025, 0.06, 0.03, { k: 0.22 }),
                       ellipse(cx - 0.07, cy - 0.015, 0.05, 0.025, { k: 0.22 })));
      }
      return out;
    }
  }
  attrs(Temple, { name: "Temple courtyard", weather: "petal" });

  // A bamboo grove at dawn: the sun low through the stalks, mist lying in bands, the stalks
  // swaying, leaves coming down.
  class Bamboo extends Arena {
    build() {
      const g = this.g, w = this.w;
      this.light = [-w * 0.3, -0.3];
      const r = this.rng;
      this.far = py.range(14).map(() => r.uniform(-w * 1.5, w * 1.5));
      this.near = [-w + 0.02, -w + 0.16, w - 0.14, w - 0.02];
      this.middle = py.range(7).map(() => r.uniform(-w * 1.2, w * 1.2));
      const xs = py.range(Math.trunc(w * 3 / 0.12) + 2).map((i) => -w * 1.5 + i * 0.12);
      this.peaks = ridge(xs, g - 0.45, 0.3, 1.3, { rough: 0.04, freq: 1.1 });
      const stones = py.range(7).map(() => ellipse(r.uniform(-w, w), g + r.uniform(0.04, 0.2), r.uniform(0.03, 0.06), 0.015,
                                                   { k: 0.3 }));
      const tufts = [];
      for (let i = 0; i < 16; i++) {
        const x = r.uniform(-w, w), y = g + r.uniform(0.03, 0.25);
        for (const dx of [-0.015, 0.0, 0.015]) tufts.push([[x, y], [x + dx, y - 0.04]]);
      }
      return [...floor_line(g, w, { k: 0.35 }), ...stones, tint(segments(tufts, { w: 0.008, k: 0.4 }), "spec3")];
    }

    stalk(x, sway, w_, k, { nodes = true, colour = null } = {}) {
      const g = this.g;
      const top = [x + sway, TOP - 0.05];
      const mid = [x + sway * 0.4, (g + TOP) / 2];
      const out = [segments([[[x, g + 0.03], mid], [mid, top]], { w: w_, k })];
      if (nodes) {
        const ticks = [];
        for (let i = 1; i < 7; i++) {
          const y = g - 0.26 * i;
          const f = (g - y) / (g - TOP);
          const cx = x + sway * f * (f < 0.5 ? 0.4 : 0.4 + (f - 0.5) * 1.2);
          ticks.push([[cx - w_ * 0.9, y], [cx + w_ * 0.9, y]]);
        }
        out.push(segments(ticks, { w: w_ * 0.35, k: k * 1.2 }));
      }
      return colour ? out.map((p) => tint(p, colour)) : out;
    }

    scenery(t, cam_u) {
      const g = this.g, w = this.w;
      const far = cam_u * 0.7, mid = cam_u * 0.35;
      const [sx, sy] = this.light;
      const out = sun(sx + far, sy, this.light_r, t);
      out.push(...rays(sx + far, sy, 0.22, 0.6, py.range(200, 340, 20), 0.012, 0.002, { k: 0.18 }).map((p) => tint(p, "spec2")));
      out.push(haze(segments(path(shifted(this.peaks, cam_u * 0.85)), { w: 0.02, k: 0.16 })));
      const cx = py.mod(t * 0.0035, 3.6) - 1.8 + cam_u * 0.8;
      const cy = -0.62 + 0.03 * Math.sin(t * 0.05), flap = 0.04 * Math.sin(t * 0.5);
      out.push(tint(segments([[[cx - 0.09, cy - flap], [cx - 0.03, cy]], [[cx - 0.03, cy], [cx + 0.05, cy]],
                              [[cx + 0.05, cy], [cx + 0.09, cy - flap]], [[cx + 0.05, cy], [cx + 0.08, cy + 0.01]]],
                             { w: 0.008, k: 0.55 }), "white"));
      this.far.forEach((x, i) => { out.push(...this.stalk(x + far, 0.02 * Math.sin(t * 0.2 + i), 0.01, 0.2, { nodes: false })); });
      this.middle.forEach((x, i) => {
        out.push(...this.stalk(x + cam_u * 0.5, 0.03 * Math.sin(t * 0.18 + i * 1.4), 0.016, 0.3, { colour: "spec3" }));
      });
      [g - 0.12, g - 0.35, g - 0.6].forEach((y, i) => {
        const cx2 = py.mod(t * 0.003 * (i + 1) + i * 0.7, 2.4) - 1.2 + mid;
        out.push(haze(union(ellipse(cx2, y, 0.7, 0.025, { k: 0.13 }), ellipse(cx2 + 0.9, y + 0.01, 0.5, 0.02, { k: 0.11 }))));
      });
      this.near.forEach((x, i) => {
        const sway = 0.04 * Math.sin(t * 0.17 + i * 1.9);
        out.push(...this.stalk(x, sway, 0.028, 0.45, { colour: "spec3" }));
        const top = [x + sway, TOP + 0.12];
        const leaves = [];
        [-150, -120, -60, -30, -100, -80].forEach((a, j) => {
          const ang = py.radians(a + 8 * Math.sin(t * 0.3 + i + j));
          const base = [top[0] + 0.01 * j * (py.mod(i, 2) ? 1 : -1), top[1] + 0.05 * py.mod(j, 3)];
          leaves.push(petal(base[0], base[1], base[0] + Math.cos(ang) * 0.12, base[1] - Math.sin(ang) * 0.05,
                            0.014, { k: 0.6 }));
        });
        out.push(...leaves.map((p) => tint(p, "spec3")));
      });
      return out;
    }
  }
  attrs(Bamboo, { name: "Bamboo grove", weather: "leaf", reflect: false, light_r: 0.16 });

  // Rooftops of a city at night in the rain: dark towers, a few windows lit, a neon sign,
  // a water tower and a radio mast, now and then lightning.
  class Rooftops extends Arena {
    build() {
      const g = this.g, w = this.w;
      this.light = [w * 0.55, -0.45];
      const r = this.rng;
      this.blocks = [];
      this.windows = [];
      let x = -w * 1.6;
      while (x < w * 1.6) {
        const bw = r.uniform(0.25, 0.5), top = g - r.uniform(0.45, 1.25);
        this.blocks.push([x, x + bw, top]);
        if (r.random() < 0.6) {
          const cols = py.range(Math.trunc((bw - 0.08) / 0.07)).map((i) => x + 0.06 + 0.07 * i);
          for (let j = 0; j < Math.trunc((g - 0.25 - top) / 0.09); j++) {
            const wy = top + 0.08 + 0.09 * j;
            for (const wx of cols) {
              if (r.random() < 0.18) this.windows.push([wx, wy, r.uniform(0, 6.3), r.random() < 0.1]);
            }
          }
        }
        x += bw + r.uniform(0.02, 0.08);
      }
      this.bolt = null;
      this.bolt_until = -1.0;
      this.next_bolt = 40.0;
      const tank_x = -w + 0.25;
      const legs = [[[tank_x - 0.1, g + 0.03], [tank_x - 0.08, g - 0.3]], [[tank_x + 0.1, g + 0.03], [tank_x + 0.08, g - 0.3]]];
      const tank = [[tank_x - 0.12, g - 0.3], [tank_x - 0.12, g - 0.55], [tank_x, g - 0.62], [tank_x + 0.12, g - 0.55],
                    [tank_x + 0.12, g - 0.3]];
      const mast = [[[w - 0.2, g + 0.03], [w - 0.2, g - 0.9]], [[w - 0.26, g - 0.7], [w - 0.14, g - 0.7]]];
      const parapet = [[[-w, g - 0.06], [-w + 0.08, g - 0.06]], [[w - 0.08, g - 0.06], [w, g - 0.06]]];
      return [
        ...floor_line(g, w, { k: 0.5 }),
        segments([[[-w, TOP], [-w, g + 0.03]], [[w, TOP], [w, g + 0.03]]], { w: 0.03, k: 0.45 }),
        segments(legs.concat(path(tank), parapet), { w: 0.02, k: 0.4 }), segments(mast, { w: 0.014, k: 0.4 }),
      ];
    }

    events(t) {
      if (t >= this.next_bolt) {
        const r = this.rng;
        let x = r.uniform(-this.w * 0.8, this.w * 0.8);
        let y = TOP;
        const pts = [[x, TOP]];
        while (y < this.g - 0.7) {
          y += r.uniform(0.08, 0.16);
          x += r.uniform(-0.1, 0.1);
          pts.push([x, y]);
        }
        this.bolt = pts;
        this.bolt_until = t + 1.6;
        this.next_bolt = t + r.uniform(50, 110);
        return ["thunder"];
      }
      return [];
    }

    scenery(t, cam_u) {
      const g = this.g, w = this.w;
      const far = cam_u * 0.8, mid = cam_u * 0.5;
      const flash = this.bolt !== null && t < this.bolt_until;
      const bottom = g - 0.05;
      const out = [];
      for (const [x0, x1, top] of this.blocks) {
        out.push(haze(filled([[x0 + far, bottom], [x0 + far, top], [x1 + far, top], [x1 + far, bottom]],
                             { k: flash ? 0.16 : 0.07 })));
      }
      out.push(segments(this.blocks.map(([x0, x1, top]) => [[x0 + far, top], [x1 + far, top]]),
                        { w: 0.01, k: flash ? 0.45 : 0.24 }));
      const px = py.mod(t * 0.01, 4.0) - 2.0 + cam_u * 0.92;
      if (py.mod(Math.trunc(t * 0.8), 3)) out.push(tint(ellipse(px, -0.88, 0.008, 0.012, { k: 1.0 }), "spec0"));
      out.push(tint(ellipse(px - 0.03, -0.88, 0.006, 0.009, { k: 0.6 }), "white"));
      const lit = [];
      for (const [x, y, phase, blinks] of this.windows) {
        if (blinks && Math.sin(t * 0.08 + phase) < 0) continue;
        lit.push(ellipse(x + far, y, 0.011, 0.014, { k: 0.45 + 0.1 * Math.sin(phase) }));
      }
      out.push(...lit.map((p) => tint(p, "spec2")));
      const nx = this.light[0] + mid * 0.3, ny = this.light[1];
      const on = Math.sin(t * 2.3) > -0.85 || Math.sin(t * 0.37) > 0;
      const k = on ? 1.0 : 0.15;
      const frame = [[nx - 0.22, ny - 0.08], [nx + 0.22, ny - 0.08], [nx + 0.22, ny + 0.08], [nx - 0.22, ny + 0.08],
                     [nx - 0.22, ny - 0.08]];
      out.push(tint(segments(path(frame), { w: 0.014, k }), "spec5"));
      out.push(tint(segments(py.range(3).map((i) => [[nx - 0.15 + 0.15 * i, ny - 0.04], [nx - 0.15 + 0.15 * i, ny + 0.04]]),
                             { w: 0.016, k }), "spec6"));
      if (on) out.push(tint(haze(ellipse(nx, ny, 0.34, 0.16, { k: 0.1 })), "spec5"));
      if (py.mod(Math.trunc(t * 0.5), 2) === 0) out.push(tint(ellipse(w - 0.2, g - 0.92, 0.015, 0.02, { k: 1.2 }), "spec0"));
      if (flash) {
        out.push(tint(segments(path(this.bolt), { w: 0.016, k: 1.4 }), "white"));
        out.push(tint(haze(ellipse(this.bolt[this.bolt.length - 1][0], this.bolt[0][1] + 0.3, 0.9, 0.4, { k: 0.09 })), "white"));
      }
      return out;
    }
  }
  attrs(Rooftops, { name: "Rooftops in the rain", weather: "splash", code_rain: 0.6, rain_speed: 1.5, sky: false });

  // A mountain pass in winter: snow-capped peaks under a pale moon, pines heavy with snow,
  // a red gate, snow falling and blowing.
  class Snow extends Arena {
    build() {
      const g = this.g, w = this.w;
      this.light = [-w * 0.5, -0.66];
      const r = this.rng;
      const xs = py.range(Math.trunc(w * 3 / 0.1) + 2).map((i) => -w * 1.5 + i * 0.1);
      this.peaks = ridge(xs, g - 0.3, 0.45, 2.1, { rough: 0.05, freq: 1.3 });
      this.caps = path(this.peaks).filter(([a, b]) => Math.min(a[1], b[1]) < g - 0.6);
      this.pines = py.range(9).map(() => [r.uniform(-w * 1.3, w * 1.3), r.uniform(0.22, 0.38)]).sort(py.cmp);
      const xs2 = py.range(Math.trunc(w * 3.2 / 0.14) + 2).map((i) => -w * 1.6 + i * 0.14);
      this.farther = ridge(xs2, g - 0.5, 0.35, 5.3, { rough: 0.03, freq: 0.9 });
      const fence = [-w, -w + 0.12, w - 0.12, w].map((x) => [[x, g + 0.03], [x, g - 0.18]]);
      const rails = [[[-w, g - 0.08], [-w + 0.12, g - 0.08]], [[-w, g - 0.15], [-w + 0.12, g - 0.15]],
                     [[w - 0.12, g - 0.08], [w, g - 0.08]], [[w - 0.12, g - 0.15], [w, g - 0.15]]];
      const drifts = [-w + 0.2, 0.1, w - 0.3].map((x) => tint(ellipse(x, g + 0.05, 0.25, 0.025, { k: 0.35 }), "white"));
      const [mx, my] = this.light;
      return [...drifts, tint(segments([[[-w, g + 0.03], [w, g + 0.03]]], { w: 0.03, k: 0.6 }), "white"),
              ...floor_line(g, w, { k: 0.5 }),
              segments([[[-w, TOP], [-w, g + 0.03]], [[w, TOP], [w, g + 0.03]]], { w: 0.03, k: 0.4 }),
              segments(fence.concat(rails), { w: 0.018, k: 0.4 }),
              tint(circle(mx, my, this.light_r, { k: 0.6 }), "white"),
              tint(haze(disk(mx, my, this.light_r, { k: 0.2 })), "white")];
    }

    pine(x, h, k) {
      const g = this.g;
      const lines = [[[x, g - 0.02], [x, g - 0.08]]], caps = [];
      for (let i = 0; i < 3; i++) {
        const base = g - 0.08 - h * 0.25 * i, top = g - 0.08 - h * 0.25 * i - h * 0.4, half = h * 0.32 * (1 - 0.25 * i);
        lines.push([[x - half, base], [x, top]], [[x, top], [x + half, base]], [[x - half, base], [x + half, base]]);
        caps.push([[x - half * 0.5, top + (base - top) * 0.5], [x, top]], [[x, top], [x + half * 0.5, top + (base - top) * 0.5]]);
      }
      return [tint(segments(lines, { w: 0.014, k }), "spec3"), tint(segments(caps, { w: 0.014, k: k * 1.4 }), "white")];
    }

    scenery(t, cam_u) {
      const g = this.g, w = this.w;
      const far = cam_u * 0.75, mid = cam_u * 0.45;
      const [mx, my] = this.light;
      const out = [tint(circle(mx, my, this.light_r * 1.7 + 0.02 * Math.sin(t * 0.1), { w: 0.01, k: 0.2 }), "white"),
                   segments(path(shifted(this.peaks, far)), { w: 0.018, k: 0.3 }),
                   tint(segments(this.caps.map(([a, b]) => [[a[0] + far, a[1]], [b[0] + far, b[1]]]), { w: 0.022, k: 0.6 }), "white")];
      out.unshift(tint(haze(segments(path(shifted(this.farther, cam_u * 0.88)), { w: 0.02, k: 0.18 })), "white"));
      const hx = -w * 0.55 + mid, hy = g - 0.03;
      out.push(segments([[[hx - 0.12, hy], [hx - 0.12, hy - 0.14]], [[hx + 0.12, hy], [hx + 0.12, hy - 0.14]],
                         [[hx - 0.16, hy - 0.14], [hx, hy - 0.26]], [[hx, hy - 0.26], [hx + 0.16, hy - 0.14]],
                         [[hx + 0.07, hy - 0.2], [hx + 0.07, hy - 0.28]]], { w: 0.014, k: 0.35 }));
      out.push(tint(segments([[[hx - 0.16, hy - 0.15], [hx, hy - 0.27]], [[hx, hy - 0.27], [hx + 0.16, hy - 0.15]]],
                             { w: 0.014, k: 0.6 }), "white"));
      out.push(tint(ellipse(hx - 0.04, hy - 0.07, 0.025, 0.025, { k: 0.6 + 0.2 * Math.sin(t * 1.1) }), "spec1"));
      out.push(...smoke(hx + 0.07, hy - 0.29, t, { seed: 3, rise: 0.5, k: 0.14 }));
      for (const [x, h] of this.pines) out.push(...this.pine(x + mid, h, 0.32));
      const gx = w * 0.25 + mid, gy = g - 0.02;
      const beam = py.range(9).map((i) => [gx - 0.28 + 0.56 * i / 8,
                                           gy - 0.5 - 0.03 * Math.sin(Math.PI * i / 8) + 0.02 * Math.abs(i - 4) / 4]);
      out.push(tint(segments([[[gx - 0.2, gy], [gx - 0.18, gy - 0.5]], [[gx + 0.2, gy], [gx + 0.18, gy - 0.5]],
                              [[gx - 0.24, gy - 0.4], [gx + 0.24, gy - 0.4]]].concat(path(beam)), { w: 0.02, k: 0.5 }), "spec0"));
      return out;
    }
  }
  attrs(Snow, { name: "Snowy pass", weather: "snow", light_r: 0.15 });

  // Inside a dojo: paper screens glowing warm, a scroll with a brushed circle, lamps, a
  // weapon rack, light slanting in from a high window with dust in it.
  class Dojo extends Arena {
    build() {
      const g = this.g, w = this.w;
      this.light = [-w * 0.6, -0.8];
      const panels = [], lattice = [], glows = [];
      let x = -w + 0.12;
      while (x + 0.3 < w - 0.12) {
        const x0 = x, x1 = x + 0.3, y0 = -0.55, y1 = g - 0.1;
        panels.push([[x0, y0], [x1, y0]], [[x1, y0], [x1, y1]], [[x0, y1], [x1, y1]], [[x0, y0], [x0, y1]]);
        for (const i of [1, 2]) lattice.push([[x0 + 0.1 * i, y0], [x0 + 0.1 * i, y1]]);
        for (let j = 1; j < Math.trunc((y1 - y0) / 0.2) + 1; j++) lattice.push([[x0, y0 + 0.2 * j], [x1, y0 + 0.2 * j]]);
        if ([2, 5].includes(Math.floor(panels.length / 4))) {
          glows.push(tint(haze(filled([[x0 + 0.02, y0 + 0.02], [x1 - 0.02, y0 + 0.02], [x1 - 0.02, y1 - 0.02],
                                       [x0 + 0.02, y1 - 0.02]], { k: 0.1 })), "spec1"));
        }
        x += 0.34;
      }
      const beams = [[[-w, -0.6], [w, -0.6]], [[-w, -0.85], [w, -0.85]]];
      const pillars = [-1, 1].map((sx) => [[sx * w, TOP], [sx * w, g + 0.03]]);
      const rack = [[[w - 0.35, g + 0.03], [w - 0.35, g - 0.4]], [[w - 0.12, g + 0.03], [w - 0.12, g - 0.4]],
                    [[w - 0.37, g - 0.35], [w - 0.1, g - 0.35]], [[w - 0.37, g - 0.12], [w - 0.1, g - 0.12]]];
      const staves = py.range(4).map((i) => [[w - 0.31 + 0.05 * i, g - 0.42], [w - 0.31 + 0.05 * i, g + 0.0]]);
      const sx_ = 0.0, sy0 = -0.52, sy1 = -0.12;
      const scroll = [[[sx_ - 0.1, sy0], [sx_ + 0.1, sy0]], [[sx_ + 0.1, sy0], [sx_ + 0.1, sy1]],
                      [[sx_ + 0.1, sy1], [sx_ - 0.1, sy1]], [[sx_ - 0.1, sy1], [sx_ - 0.1, sy0]],
                      [[sx_, sy0 - 0.05], [sx_ - 0.06, sy0]], [[sx_, sy0 - 0.05], [sx_ + 0.06, sy0]]];
      const enso = py.range(-60, 260, 15).map((a) => [sx_ + 0.065 * Math.cos(py.radians(a)),
                                                      (sy0 + sy1) / 2 + 0.1 * Math.sin(py.radians(a))]);
      return [...glows, ...floor_line(g, w, { k: 0.5 }), ...boards(g, w, { k: 0.25 }),
              segments(panels, { w: 0.016, k: 0.35 }), segments(lattice, { w: 0.008, k: 0.2 }),
              segments(beams, { w: 0.03, k: 0.4 }), segments(pillars, { w: 0.05, k: 0.5 }),
              segments(rack, { w: 0.014, k: 0.35 }), tint(segments(staves, { w: 0.012, k: 0.45 }), "spec1"),
              haze(filled([[sx_ - 0.1, sy0], [sx_ + 0.1, sy0], [sx_ + 0.1, sy1], [sx_ - 0.1, sy1]], { k: 0.12 })),
              segments(scroll, { w: 0.012, k: 0.4 }), tint(limb(enso, 0.016, 0.004, { k: 1.0 }), "white")];
    }

    scenery(t, cam_u) {
      const g = this.g, w = this.w;
      const out = [];
      [-w * 0.5, w * 0.5].forEach((x, i) => { out.push(...lantern([x, -0.6], t, i, { length: 0.07, colour: "spec2" })); });
      const [wx, wy] = this.light;
      out.push(tint(segments(path([[wx - 0.12, wy - 0.08], [wx + 0.12, wy - 0.08], [wx + 0.12, wy + 0.08],
                                   [wx - 0.12, wy + 0.08], [wx - 0.12, wy - 0.08]])
                             .concat([[[wx, wy - 0.08], [wx, wy + 0.08]]]), { w: 0.012, k: 0.6 }), "spec2"));
      out.push(tint(ellipse(0.0, g - 0.02, 0.012, 0.012, { k: 1.0 }), "spec0"));
      out.push(...smoke(0.0, g - 0.04, t, { seed: 4, rise: 0.35, k: 0.13 }));
      const breathe = 0.02 * Math.sin(t * 0.05);
      for (const dx of [-0.06, 0.06]) {
        out.push(tint(haze(limb([[wx + dx, wy + 0.08], [wx + dx + 0.6, g]], 0.04, 0.12 + breathe, { k: 0.13 })), "spec2"));
      }
      return out;
    }
  }
  attrs(Dojo, { name: "Dojo", weather: "dust", sky: false });

  // A pier at sunset: the sun going down into the sea, its light shimmering on the water,
  // boats out there, gulls, clouds lit from below.
  class Harbour extends Arena {
    build() {
      const g = this.g, w = this.w;
      this.horizon = g - 0.3;
      this.light = [w * 0.35, this.horizon - 0.08];
      const posts = [-w, -w + 0.15, w - 0.15, w].map((x) => [[x, g + 0.1], [x, g - 0.25]]);
      const rope = py.range(7).map((i) => [-w + 0.15 * i / 6, g - 0.2 + 0.03 * Math.sin(Math.PI * i / 6)]);
      const rope2 = py.range(7).map((i) => [w - 0.15 + 0.15 * i / 6, g - 0.2 + 0.03 * Math.sin(Math.PI * i / 6)]);
      return [...floor_line(g, w, { k: 0.5 }), ...boards(g, w, { k: 0.25 }),
              segments([[[-w * 1.6, this.horizon], [w * 1.6, this.horizon]]], { w: 0.014, k: 0.35 }),
              segments(posts, { w: 0.03, k: 0.45 }), segments(path(rope).concat(path(rope2)), { w: 0.01, k: 0.35 })];
    }

    outline() { return super.outline().concat([[[-this.w, this.horizon], [this.w, this.horizon]]]); }

    scenery(t, cam_u) {
      const g = this.g, w = this.w;
      const far = cam_u * 0.8, mid = cam_u * 0.5;
      const sx = this.light[0] + far, sy = this.light[1];
      const h = this.horizon;
      const out = sun(sx, sy, this.light_r, t, { colour: "spec1", halo: "spec0" }).slice(0, 3).map((p) => above(p, h));
      out.push(tint(haze(ellipse(sx, h, 1.0, 0.06, { k: 0.12 })), "spec0"));
      const glints = [];
      for (let j = 0; j < 7; j++) {
        const y = h + 0.03 + 0.045 * j;
        for (let i = 0; i < 5; i++) {
          const x = sx + (i - 2) * (0.06 + 0.03 * j) + 0.03 * Math.sin(t * 0.4 + i * 1.7 + j);
          if (Math.sin(t * 0.9 + i * 2.3 + j * 1.1) > -0.2) {
            glints.push(limb([[x - 0.03 - 0.01 * j, y], [x + 0.03 + 0.01 * j, y]], 0.006, 0.006, { k: 0.7 }));
          }
        }
      }
      out.push(...glints.map((p) => tint(p, "spec2")));
      const waves = [];
      for (const y of [h + 0.06, h + 0.15, h + 0.24]) {
        for (let i = 0; i < 10; i++) {
          const x = -w * 1.2 + 0.35 * i;
          waves.push([[x + 0.12 * Math.sin(t * 0.05 + x * 3), y], [x + 0.08 + 0.12 * Math.sin(t * 0.05 + x * 3), y]]);
        }
      }
      out.push(segments(waves, { w: 0.008, k: 0.22 }));
      const lx = -w * 0.9 + far, ly = h;
      out.push(segments([[[lx - 0.4, ly], [lx - 0.15, ly - 0.08]], [[lx - 0.15, ly - 0.08], [lx + 0.2, ly - 0.06]],
                         [[lx + 0.2, ly - 0.06], [lx + 0.45, ly]],
                         [[lx - 0.025, ly - 0.07], [lx - 0.018, ly - 0.3]], [[lx + 0.025, ly - 0.07], [lx + 0.018, ly - 0.3]]],
                        { w: 0.01, k: 0.3 }));
      const a = t * 0.06;
      const reach = 0.9 * Math.cos(a);
      if (Math.abs(reach) > 0.15) {
        out.push(tint(haze(limb([[lx, ly - 0.32], [lx + reach, ly - 0.36]], 0.01, 0.07, { k: 0.16 })), "spec2"));
      }
      out.push(tint(ellipse(lx, ly - 0.32, 0.014, 0.016, { k: 0.6 + 0.6 * Math.abs(Math.cos(a)) }), "spec2"));
      [[-w * 0.6, 0.0008], [w * 0.8, -0.0005]].forEach(([bx0, speed], i) => {
        const bx = bx0 + far * 0.3 + (py.mod(t * speed + 1.5, 3.0) - 1.5) * 0.3;
        const hull = [[bx - 0.12, h - 0.01], [bx + 0.12, h - 0.01], [bx + 0.08, h + 0.02], [bx - 0.08, h + 0.02]];
        out.push(polygon(hull, { w: 0.012, k: 0.4 }));
        out.push(polygon([[bx, h - 0.02], [bx, h - 0.2], [bx + 0.1 * (i ? 1 : -1), h - 0.03]], { w: 0.01, k: 0.35 }));
      });
      [[-w * 0.5, -0.7], [w * 0.1, -0.55], [w * 0.7, -0.78]].forEach(([cx0, cy], i) => {
        const cx = cx0 + mid * 0.5 + py.mod(t * 0.002 * (i + 1), 0.6);
        out.push(tint(union(ellipse(cx, cy, 0.22, 0.03, { k: 0.25 }), ellipse(cx + 0.12, cy - 0.025, 0.12, 0.025, { k: 0.2 })),
                      py.mod(i, 2) ? "spec6" : "spec0"));
      });
      for (let i = 0; i < 3; i++) {
        const gx = py.mod(t * (0.006 + 0.002 * i) + i * 0.8, 3.0) - 1.5;
        const gy = -0.45 - 0.12 * i + 0.03 * Math.sin(t * 0.2 + i);
        const flap = 0.03 * Math.sin(t * 1.5 + i * 2);
        out.push(segments([[[gx - 0.05, gy - flap], [gx, gy]], [[gx, gy], [gx + 0.05, gy - flap]]], { w: 0.008, k: 0.5 }));
      }
      return out;
    }
  }
  attrs(Harbour, { name: "Harbour at sunset", weather: null, light_r: 0.22 });

  // The training hall: plain and bright, to see the moves clearly. Marks along the floor
  // every quarter of a stride, and lines along the back wall at a fighter's head, chest and
  // knee height.
  class Training extends Arena {
    build() {
      const g = this.g, w = this.w;
      this.light = [0.0, -0.95];
      const ticks = [];
      for (let i = -Math.trunc(w / 0.25); i < Math.trunc(w / 0.25) + 1; i++) {
        const x = i * 0.25;
        ticks.push([[x, g + 0.03], [x * 1.08, g + (py.mod(i, 2) === 0 ? 0.12 : 0.07)]]);
      }
      const heights = [g - 0.78, g - 0.55, g - 0.2];
      const rails = heights.map((y) => [[-w, y], [w, y]]);
      const lamps = [-w * 0.6, 0.0, w * 0.6].map((x) => [[x - 0.12, -0.9], [x + 0.12, -0.9]]);
      return [...floor_line(g, w, { k: 0.55 }),
              segments([[[-w, TOP], [-w, g + 0.03]], [[w, TOP], [w, g + 0.03]]], { w: 0.03, k: 0.5 }),
              tint(segments(ticks, { w: 0.012, k: 0.6 }), "white"),
              segments(rails, { w: 0.008, k: 0.22 }),
              tint(segments(lamps, { w: 0.02, k: 1.0 }), "spec2")];
    }

    scenery(t, cam_u) {
      return [-this.w * 0.6, 0.0, this.w * 0.6].map((x) =>
        tint(haze(limb([[x, -0.9], [x, this.g]], 0.04, 0.16, { k: 0.06 })), "spec2"));
    }
  }
  attrs(Training, { name: "Training hall", training_only: true, sky: false, code_rain: 0.2, light_r: 0.0 });

  const ARENAS = [Temple, Bamboo, Rooftops, Snow, Dojo, Harbour, Training];
  const ARENA_NAMES = ARENAS.map((a) => a.arena_name);

  MR.arenas = {
    TOP, haze, boards, floor_line, lantern, ridge, shifted, path, above, sun, smoke, fireflies,
    Arena, Temple, Bamboo, Rooftops, Snow, Dojo, Harbour, Training, ARENAS, ARENA_NAMES,
  };
})();

"use strict";
// Effects for the fight (effects.py): particles (sparks, dust, and the arena's weather:
// petals, leaves, rain, snow, dust in the light), shockwave rings, and big block letters
// for the round banners. The scenery itself is in arenas.js.
(function () {
  const { py, R } = MR;
  const { accent, circle, ellipse, limb, tint } = MR.shapes;

  const GRAVITY = 0.012;        // what sparks fall by, per step, per step
  const SPARK_BOUNCE = 0.4;     // share of its speed a spark keeps bouncing off the floor

  // What drifts through the air in each arena: [most at once, new ones a step,
  // life in steps, how fast they fall, colour].
  const WEATHER = {
    petal: [12, 0.3, [25, 40], [0.003, 0.006], "accent"],
    leaf: [10, 0.25, [25, 40], [0.004, 0.007], "spec3"],
    snow: [40, 2.0, [40, 70], [0.002, 0.005], "white"],
    rain: [45, 9.0, [8, 10], [0.07, 0.09], "white"],
    splash: [14, 4.0, [1.5, 1.5], [0.0, 0.0], "white"],      // the code rain landing
    fleck: [14, 0.4, [40, 70], [0.0, 0.0], "spec2"],
  };

  // Particles and rings that live for a few steps, plus the scenery.
  class Effects {
    constructor(ground, wall, arena) {
      this.ground = ground;
      this.wall = wall;
      this.arena = arena;       // where the fight is (see arenas.js): its scenery and weather
      this.particles = [];      // [u, v, du, dv, life, full life, kind, colour]
      this.rings = [];          // [u, v, age, life, colour, growth]
      this.t = 0.0;
      this.rng = new R.Random(7);
    }

    // --- making effects

    // A burst of sparks that fly out and fall.
    sparks(u, v, n, speed, colour) {
      for (let i = 0; i < n; i++) {
        const a = py.radians(this.rng.uniform(-170, -10));
        const s = speed * this.rng.uniform(0.5, 1.2);
        const life = this.rng.random() < 0.67 ? this.rng.uniform(2.5, 5) : this.rng.uniform(10, 15);
        this.particles.push([u, v, Math.cos(a) * s, Math.sin(a) * s, life, life, "spark", colour]);
      }
    }

    dust(u, { n = 8 } = {}) {
      for (let i = 0; i < n; i++) {
        const life = this.rng.uniform(3, 5);
        this.particles.push([u + this.rng.uniform(-0.05, 0.05), this.ground - 0.01,
                             this.rng.uniform(-0.03, 0.03), -this.rng.uniform(0.0, 0.006),
                             life, life, "dust", "box"]);
      }
    }

    // A mote of light rising off a fighter fading away, drifting as it goes.
    mote(u, v, colour) {
      const life = this.rng.uniform(6, 11);
      this.particles.push([u + this.rng.uniform(-0.02, 0.02), v, this.rng.uniform(-0.004, 0.004),
                           -this.rng.uniform(0.004, 0.012), life, life, "mote", colour]);
    }

    // A shockwave: a ring that spreads out and fades.
    ring(u, v, colour, { growth = 0.06, life = 3.0 } = {}) {
      this.rings.push([u, v, 0.0, life, colour, growth]);
    }

    // --- moving them on

    // Move everything on by dt of a step. view is [left, right, top] of what the camera
    // sees, so the petals drift down where they can be seen.
    step(dt, view) {
      this.t += dt;
      const keep = [];
      for (const p of this.particles) {
        p[0] += p[2] * dt;
        p[1] += p[3] * dt;
        p[4] -= dt;
        const kind = p[6];
        if (kind === "spark") {
          p[3] += GRAVITY * dt;
          if (p[1] > this.ground) {
            if (p[3] < 0.012) continue;
            p[1] = this.ground;
            p[2] = p[2] * 0.6;
            p[3] = -p[3] * SPARK_BOUNCE;
          }
        } else if (kind === "dust") {
          p[2] *= 0.92;
        } else if (kind === "mote") {
          p[3] -= 0.0012 * dt;
          p[2] += 0.002 * Math.sin(this.t * 1.3 + p[5] * 7) * dt;
        } else if (kind === "petal") {
          p[2] = 0.006 * Math.sin(this.t * 0.7 + p[5] * 10);
        } else if (kind === "leaf") {
          p[2] = 0.012 * Math.sin(this.t * 0.5 + p[5] * 10);
        } else if (kind === "snow") {
          p[2] = 0.003 * Math.sin(this.t * 0.3 + p[5] * 10) + 0.004 * Math.sin(this.t * 0.05);
        } else if (kind === "fleck") {
          p[2] = 0.0015 * Math.sin(this.t * 0.2 + p[5] * 10);
          p[3] = 0.0008 * Math.sin(this.t * 0.15 + p[5] * 7);
        }
        if (kind === "rain" && p[1] > this.ground) {
          if (this.rng.random() < 0.5) {
            const life = 1.5;
            this.particles.push([p[0], this.ground, 0.0, 0.0, life, life, "splash", "white"]);
          }
          continue;
        }
        if (p[4] > 0) keep.push(p);
      }
      this.particles = keep;
      this.rings = this.rings.filter((r) => r[2] < r[3]);
      for (const r of this.rings) r[2] += dt;
      this.weather(dt, view);
    }

    weather(dt, view) {
      const w = this.arena.weather;
      const kind = w === "dust" ? "fleck" : w;
      if (kind == null || !(kind in WEATHER)) return;
      const [most, rate, [l0, l1], [f0, f1], colour] = WEATHER[kind];
      const [left, right, top] = view;
      this.particles = this.particles.filter((p) => p[6] !== kind ||
        (left - 0.3 < p[0] && p[0] < right + 0.3 && p[1] > top - 0.25));
      let now = 0;
      for (const p of this.particles) if (p[6] === kind) now++;
      const sparse = now < Math.floor(most / 2);
      const n = Math.trunc(rate * dt) + (this.rng.random() < py.mod(rate * dt, 1) ? 1 : 0);
      for (let i = 0; i < Math.min(n, most - now); i++) {
        const life = this.rng.uniform(l0, l1);
        if (kind === "splash") {
          this.particles.push([this.rng.uniform(left, right), this.ground, 0.0, 0.0, life, life, kind, colour]);
          continue;
        }
        let u, v;
        if (kind === "fleck") {
          const [wx, wy] = this.arena.light;
          const s = this.rng.random();
          u = wx + s * 0.6 + this.rng.uniform(-0.1, 0.1);
          v = wy + s * (this.ground - wy);
        } else {
          u = this.rng.uniform(left - 0.2, right + 0.1);
          v = sparse ? this.rng.uniform(top, this.ground - 0.1) : top - this.rng.uniform(0, 0.05);
        }
        const du = kind === "rain" ? 0.012 : 0.0;
        this.particles.push([u, v, du, this.rng.uniform(f0, f1), life, kind !== "rain" ? this.rng.random() : life,
                             kind, colour]);
      }
    }

    // --- drawing

    parts() {
      const out = [];
      for (const [u, v, du, dv, life, full, kind, colour] of this.particles) {
        const fade = Math.max(0.0, Math.min(1.0, life / (["petal", "leaf", "snow", "fleck"].includes(kind) ? 3 : full)));
        let part;
        if (kind === "spark") {
          part = limb([[u, v], [u - du * 1.6, v - dv * 1.6]], 0.009, 0.004, { k: 0.6 + 0.9 * fade });
        } else if (kind === "mote") {
          part = ellipse(u, v, 0.008 + 0.006 * fade, 0.012 + 0.008 * fade, { k: 0.35 + 0.9 * fade });
        } else if (kind === "dust") {
          const r = 0.02 + 0.03 * (1 - fade);
          part = ellipse(u, v - 0.02 * (1 - fade), r, r * 0.6, { k: 0.65 * fade });
        } else if (kind === "rain") {
          part = limb([[u, v], [u - du * 2.5, v - dv * 2.5]], 0.004, 0.002, { k: 0.5 });
        } else if (kind === "splash") {
          part = ellipse(u, v - 0.01, 0.02 * (2 - life), 0.008, { k: 0.5 * life });
        } else if (kind === "snow") {
          part = ellipse(u, v, 0.009, 0.013, { k: 0.9 });
        } else if (kind === "fleck") {
          part = ellipse(u, v, 0.006, 0.009, { k: 0.5 + 0.3 * Math.sin(this.t * 0.4 + full * 9) });
        } else if (kind === "leaf") {
          const a = Math.sin(this.t * 0.5 + full * 10);
          part = limb([[u - 0.02 * a, v - 0.006], [u + 0.02 * a, v + 0.006]], 0.008, 0.003, { k: 0.8 });
        } else {
          part = ellipse(u, v, 0.014, 0.009, { k: 0.9 });
        }
        out.push(colour === "accent" ? accent(part) : tint(part, colour));
      }
      for (const [u, v, age, life, colour, growth] of this.rings) {
        const fade = 1 - age / life;
        out.push(tint(circle(u, v, 0.03 + growth * age, { w: 0.012, k: 0.4 + 0.9 * fade }), colour));
      }
      return out;
    }

    // The scenery behind the fight (see arenas.js).
    scenery(cam_u) { return this.arena.scenery(this.t, cam_u); }
  }
  Effects.WEATHER = WEATHER;
  Effects.prototype.WEATHER = WEATHER;

  // --- big block letters, for the banners

  const FONT = {
    "A": ".###.|#...#|#####|#...#|#...#", "B": "####.|#...#|####.|#...#|####.", "C": ".####|#....|#....|#....|.####",
    "D": "####.|#...#|#...#|#...#|####.", "E": "#####|#....|####.|#....|#####", "F": "#####|#....|####.|#....|#....",
    "G": ".####|#....|#..##|#...#|.####", "H": "#...#|#...#|#####|#...#|#...#", "I": "#####|..#..|..#..|..#..|#####",
    "J": "..###|....#|....#|#...#|.###.", "K": "#...#|#..#.|###..|#..#.|#...#", "L": "#....|#....|#....|#....|#####",
    "M": "#...#|##.##|#.#.#|#...#|#...#", "N": "#...#|##..#|#.#.#|#..##|#...#", "O": ".###.|#...#|#...#|#...#|.###.",
    "P": "####.|#...#|####.|#....|#....", "Q": ".###.|#...#|#.#.#|#..#.|.##.#", "R": "####.|#...#|####.|#..#.|#...#",
    "S": ".####|#....|.###.|....#|####.", "T": "#####|..#..|..#..|..#..|..#..", "U": "#...#|#...#|#...#|#...#|.###.",
    "V": "#...#|#...#|#...#|.#.#.|..#..", "W": "#...#|#...#|#.#.#|##.##|#...#", "X": "#...#|.#.#.|..#..|.#.#.|#...#",
    "Y": "#...#|.#.#.|..#..|..#..|..#..", "Z": "#####|...#.|..#..|.#...|#####", "0": ".###.|#..##|#.#.#|##..#|.###.",
    "1": "..#..|.##..|..#..|..#..|.###.", "2": ".###.|#...#|..##.|.#...|#####", "3": "####.|....#|.###.|....#|####.",
    "4": "#..#.|#..#.|#####|...#.|...#.", "5": "#####|#....|####.|....#|####.", "6": ".###.|#....|####.|#...#|.###.",
    "7": "#####|...#.|..#..|.#...|.#...", "8": ".###.|#...#|.###.|#...#|.###.", "9": ".###.|#...#|.####|....#|.###.",
    "!": "..#..|..#..|..#..|.....|..#..", ".": ".....|.....|.....|.....|..#..", " ": ".....|.....|.....|.....|.....",
  };

  // Five rows of block letters for text (unknown characters are left out).
  function big_text(text) {
    const rows = ["", "", "", "", ""];
    for (const ch of text.toUpperCase()) {
      const glyph = FONT[ch];
      if (glyph === undefined) continue;
      glyph.split("|").forEach((line, i) => {
        rows[i] += line.replace(/#/g, "█").replace(/\./g, " ") + " ";
      });
    }
    return rows.map((r) => r.replace(/\s+$/, ""));
  }

  MR.effects = { GRAVITY, SPARK_BOUNCE, WEATHER, Effects, FONT, big_text };
})();

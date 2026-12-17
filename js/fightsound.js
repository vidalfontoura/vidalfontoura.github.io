"use strict";
// The sound of the neon fight: the text version's effects (sound.js) through the chase's mixing desk and
// with its music (chasesound.js), and what this version adds, all made here from noise and tones too: the
// fighters' shouts, the smack of a blow, blades, cloth, steps on each arena's floor, drums and strings for
// the rounds, and the air of each place (rain, wind, the sea, crickets).
(function () {
  const { R } = MR;
  const { ChaseSounds } = MR.chasesound;
  const { WALL, HEALTH, ROUND_STEPS } = MR.fight;
  const { ARENA_NAMES } = MR.arenas;
  const { RATE, _n, tone, noise, lowpass, highpass, env, bell, mix, partials, boom, crack, rumble, whoosh, tail } = MR.sound;
  const map = (x, f) => x.map((v, i) => f(v, i / RATE));
  const at = (points, t) => {                                // a line through [when, value] points
    for (let i = 1; i < points.length; i++) if (t <= points[i][0]) { const [a, x] = points[i - 1], [b, y] = points[i]; return x + (y - x) * (t - a) / (b - a); }
    return points[points.length - 1][1];
  };

  // --- a voice: a buzz from the throat (and breath) through the mouth's three resonances -------------
  const MOUTH = { a: [780, 1250, 2600], i: [330, 2150, 2950], u: [360, 820, 2350], o: [520, 900, 2500], e: [520, 1800, 2600] };
  // pitch: [[when, Hz], ...]; mouth: [[when, vowel], ...]; breath 0..1; both times in shares of the whole.
  function voice(rng, seconds, pitch, mouth, { breath = 0.25, attack = 0.015, hold = 0.45, rough = 0.2 } = {}) {
    const n = _n(seconds), out = new Float32Array(n), vowels = mouth.map(([, v]) => MOUTH[v]);
    const formants = [0, 1, 2].map((k) => mouth.map(([w], i) => [w, vowels[i][k]]));
    const y1 = [0, 0, 0], y2 = [0, 0, 0], loud = [1, 0.75, 0.4], wide = [95, 120, 190];
    let phase = 0, was = 0, jitter = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      jitter += (rng.uniform(-1, 1) - jitter) * 0.02;
      phase += at(pitch, t) * (1 + jitter * rough) / RATE;
      if (phase >= 1) phase -= 1;
      // the vocal cords: open, then snapping shut
      const open = phase < 0.62 ? 0.5 - 0.5 * Math.cos(Math.PI * phase / 0.62 * 1.25) : 0;
      const flow = open - was; was = open;
      const x = flow * 3.2 + rng.uniform(-1, 1) * (0.03 + 0.12 * breath) * (t < 0.12 ? 2.2 : 1);
      let sum = 0;
      for (let k = 0; k < 3; k++) {
        const f = at(formants[k], t), r = Math.exp(-Math.PI * wide[k] / RATE), w = 2 * Math.cos(2 * Math.PI * f / RATE);
        const y = (1 - r) * 4 * x + r * w * y1[k] - r * r * y2[k];
        y2[k] = y1[k]; y1[k] = y; sum += y * loud[k];
      }
      const end = t < hold ? 1 : Math.pow(Math.max(0, 1 - (t - hold) / (1 - hold)), 1.6);
      out[i] = Math.tanh(sum * 1.6) * Math.min(1, i / RATE / attack) * end;
    }
    return tail(highpass(out, 130), { seconds: 0.35, gain: 0.22 });
  }

  // A plucked string (a zither's): noise going round a short loop, softening as it goes.
  function pluck(rng, seconds, hz, bright = 0.5) {
    const n = _n(seconds), loop = Math.max(2, Math.round(RATE / hz)), ring = new Float32Array(loop), out = new Float32Array(n);
    let soft = 0;
    for (let i = 0; i < loop; i++) { soft += (rng.uniform(-1, 1) - soft) * bright; ring[i] = soft; }
    for (let i = 0; i < n; i++) {
      const k = i % loop, next = (k + 1) % loop;
      out[i] = ring[k];
      ring[k] = 0.4985 * (ring[k] + ring[next]);
    }
    return env(out, { attack: 0.001, hold: seconds * 0.5, decay: seconds * 0.5 });
  }
  const PENTA = [293.7, 349.2, 392, 440, 523.3, 587.3, 698.5, 784, 880, 1046.5];        // D F G A C

  // Every sound this version adds: [samples, loudness, importance].
  function recipes(rng) {
    const taiko = (size = 1) => mix([boom(0.8, 105 / size, 52 / size, 0.34), 1], [crack(rng, { seconds: 0.02, cut: 700 }), 0.35], [rumble(rng, 0.4, { cut: 240, decay: 0.12 }), 0.6]);
    const drum = taiko(), small = taiko(0.62);
    const smack = (cut, body) => mix([crack(rng, { seconds: 0.018, cut: 2600 }), 0.8], [env(highpass(lowpass(noise(0.16, rng), cut), 500), { attack: 0.001, decay: 0.055 }), 1], [boom(0.2, body, body * 0.45, 0.06), 0.9]);
    const sword = (seconds, base) => mix([partials(seconds, base, [1, 1.51, 2.27, 3.08], seconds * 0.5), 0.35], [bell(highpass(noise(seconds * 0.6, rng), 3600)), 0.55]);
    const strings = (notes, gap, seconds) => mix(...notes.map((k, i) => [pluck(rng, seconds, PENTA[k]), 0.8, i * gap]));
    return {
      // the fighters
      hai: [voice(rng, 0.3, [[0, 215], [0.25, 285], [1, 190]], [[0, "a"], [0.35, "a"], [1, "i"]], { breath: 0.5 }), 0.5, 4],
      hiya: [voice(rng, 0.42, [[0, 250], [0.3, 345], [1, 205]], [[0, "i"], [0.22, "i"], [0.45, "a"], [1, "a"]], { breath: 0.4 }), 0.55, 5],
      hoo: [voice(rng, 0.2, [[0, 190], [1, 145]], [[0, "u"], [1, "o"]], { breath: 0.8, hold: 0.25 }), 0.36, 3],
      tss: [bell(highpass(noise(0.16, rng), 3200)), 0.16, 1],
      waa: [voice(rng, 0.62, [[0, 260], [0.18, 430], [0.6, 400], [1, 250]], [[0, "u"], [0.2, "a"], [1, "a"]], { breath: 0.3, hold: 0.6 }), 0.55, 6],
      ugh: [voice(rng, 0.22, [[0, 185], [1, 105]], [[0, "a"], [1, "u"]], { breath: 0.7, hold: 0.2, rough: 0.5 }), 0.42, 4],
      oof: [voice(rng, 0.28, [[0, 150], [1, 88]], [[0, "o"], [1, "u"]], { breath: 0.9, hold: 0.2, rough: 0.6 }), 0.42, 4],
      cry: [voice(rng, 1.15, [[0, 300], [0.12, 390], [0.5, 290], [1, 120]], [[0, "a"], [0.6, "a"], [1, "o"]], { breath: 0.4, hold: 0.4, rough: 0.4 }), 0.6, 8],
      // the blows
      slap: [tail(smack(4200, 210), { seconds: 0.2, gain: 0.25 }), 0.6, 5],
      whack: [tail(smack(2600, 150), { seconds: 0.3, gain: 0.3 }), 0.75, 6],
      snap: [mix([env(map(highpass(noise(0.13, rng), 1400), (v, t) => v * (0.55 + 0.45 * Math.sin(2 * Math.PI * 62 * t))), { attack: 0.012, decay: 0.05 }), 1], [crack(rng, { seconds: 0.012, cut: 3000 }), 0.5, 0.05]), 0.2, 1],
      shing: [tail(sword(0.6, 2350), { seconds: 0.4, gain: 0.3 }), 0.26, 3],
      slash: [tail(mix([bell(highpass(noise(0.2, rng), 2400)), 0.8], [env(lowpass(noise(0.2, rng), 1500), { attack: 0.03, decay: 0.08 }), 0.7], [partials(0.4, 1900, [1, 1.7, 2.6], 0.15), 0.25]), { seconds: 0.3 }), 0.5, 5],
      pole: [bell(map(lowpass(noise(0.3, rng), 900, { cut1: 420 }), (v, t) => v * (0.6 + 0.4 * Math.sin(2 * Math.PI * 24 * t)))), 0.34, 2],
      charge: [tail(mix([bell(map(tone(0.9, 180, { f1: 720 }), (v, t) => Math.tanh(v * 2.5) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 18 * t)))), 0.5], [whoosh(rng, 0.9, 300, 4200), 0.7]), { seconds: 0.4 }), 0.3, 4],
      count: [partials(0.3, 660, [1, 2, 3.01], 0.16), 0.22, 3],
      // their feet
      wood: [mix([boom(0.12, 165, 85, 0.035), 1], [env(lowpass(noise(0.06, rng), 1100), { attack: 0.001, decay: 0.018 }), 0.5]), 0.2, 1],
      stone: [mix([env(lowpass(noise(0.08, rng), 1900), { attack: 0.001, decay: 0.022 }), 1], [boom(0.08, 120, 70, 0.025), 0.6]), 0.17, 1],
      grass: [bell(highpass(lowpass(noise(0.14, rng), 3600), 700)), 0.12, 1],
      snow: [env(map(highpass(lowpass(noise(0.17, rng), 4200), 900), (v) => (rng.uniform(0, 1) < 0.3 ? v * 2 : v * 0.3)), { attack: 0.02, decay: 0.08 }), 0.2, 1],
      wet: [mix([env(map(lowpass(noise(0.2, rng), 3200), (v, t) => v * (0.6 + 0.4 * Math.sin(2 * Math.PI * 70 * t))), { attack: 0.004, decay: 0.07 }), 0.9], [boom(0.1, 340, 620, 0.04), 0.25, 0.03]), 0.2, 1],
      // the rounds
      taiko: [tail(drum, { seconds: 0.5, gain: 0.35 }), 0.75, 6],
      roll: [tail(mix(...[0, 0.17, 0.31, 0.43, 0.53, 0.62, 0.7, 0.77].map((w, i) => [small, 0.35 + i * 0.06, w]), [drum, 1.1, 0.9]), { seconds: 0.6, gain: 0.35 }), 0.7, 7],
      zither: [tail(strings([0, 1, 2, 3, 4, 5, 6, 7], 0.045, 1.3), { seconds: 0.6, gain: 0.3 }), 0.4, 6],
      won: [tail(mix(strings([2, 3, 5, 4, 5, 7, 8], 0.14, 1.5), [drum, 0.8, 0], [small, 0.6, 0.42], [drum, 1, 0.84]), { seconds: 0.8, gain: 0.35 }), 0.6, 8],
      tick: [mix([env(tone(0.05, 1650), { attack: 0.001, decay: 0.014 }), 1], [crack(rng, { seconds: 0.008, cut: 2500 }), 0.4]), 0.22, 4],
      heart: [mix([boom(0.2, 78, 42, 0.07), 1], [boom(0.2, 66, 38, 0.08), 0.75, 0.17]), 0.55, 4],
      // the menu
      move: [pluck(rng, 0.35, 587.3, 0.35), 0.28, 5],
      start: [tail(mix([drum, 1], [strings([0, 2, 4, 5], 0.05, 1.1), 0.5]), { seconds: 0.5 }), 0.6, 8],
      // the places
      windbell: [tail(partials(1.6, 2093, [1, 2.76, 5.4], 1.1), { seconds: 0.6 }), 0.09, 1],
      far_bell: [tail(partials(2.6, 131, [1, 2.0, 2.76, 5.4], 2.0), { seconds: 0.9 }), 0.16, 1],
      cricket: [map(tone(0.5, 4300), (v, t) => v * Math.max(0, Math.sin(2 * Math.PI * 27 * t)) ** 2 * (t % 0.25 < 0.14 ? 1 : 0)), 0.035, 1],
      knock: [tail(mix(...[0, 0.16].map((w, i) => [env(tone(0.12, 520 - i * 60, { f1: 430 }), { attack: 0.001, decay: 0.035 }), 1 - i * 0.4, w])), { seconds: 0.4 }), 0.12, 1],
      gull: [bell(mix(...[0, 0.3].map((w) => [bell(map(tone(0.26, 1450, { f1: 980 }), (v) => Math.tanh(v * 2))), 1, w]))), 0.05, 1],
      ship: [tail(env(lowpass(mix(...[92, 93.1, 138].map((f) => [map(tone(1.9, f), (v) => Math.tanh(v * 3)), 0.5])), 420), { attack: 0.25, hold: 0.9, decay: 0.6 }), { seconds: 0.9 }), 0.12, 1],
      blip: [env(tone(0.07, 1400, { f1: 1900 }), { attack: 0.004, decay: 0.03 }), 0.04, 1],
    };
  }

  // The air of each place: its noise [how bright, Hz; how loud; how much it swells; how often, Hz], what is
  // heard now and then [name, about every so many seconds], what is underfoot, how much it echoes.
  const PLACES = {
    "Temple courtyard": { air: [420, 0.022, 0.5, 0.11], now: [["windbell", 5], ["far_bell", 17], ["cricket", 3.5]], step: "stone", echo: 0.1 },
    "Bamboo grove": { air: [1500, 0.03, 0.75, 0.16], now: [["cricket", 1.8], ["knock", 6]], step: "grass", echo: 0.04 },
    "Rooftops in the rain": { air: [3400, 0.075, 0.15, 0.3], now: [], step: "wet", echo: 0.08 },
    "Snowy pass": { air: [620, 0.06, 0.85, 0.13], now: [["far_bell", 22]], step: "snow", echo: 0.07 },
    "Dojo": { air: [240, 0.012, 0.3, 0.1], now: [["knock", 11]], step: "wood", echo: 0.17 },
    "Harbour at sunset": { air: [700, 0.055, 0.9, 0.15], now: [["gull", 5], ["ship", 24]], step: "wood", echo: 0.05 },
    "Training hall": { air: [180, 0.025, 0.2, 0.5], now: [["blip", 2.5]], step: "stone", echo: 0.2 },
  };
  const SHOUTS = { power: ["hiya", "waa", "hai"], plain: ["hai", "hoo", "hoo", "tss"] };
  const BLADES = { katana: "shing", tanto: "shing", staff: "pole" };
  const STRUCK = { hit: "slap", power: "whack", uppercut: "whack", finisher: "whack" };   // (laid over the engine's own)

  class FightSounds extends ChaseSounds {
    prepare() {
      if (this.samples) return;
      super.prepare();
      const S = MR.sound, rng = new R.Random(7), made = S.recipes(rng), more = recipes(new R.Random(21));
      for (const name of Object.keys(made)) this.samples["f:" + name] = [made[name], S.GAIN[name] * 0.85, S.PRIORITY[name]];
      for (const name of Object.keys(more)) this.samples["n:" + name] = more[name];
      this.men = new WeakMap(); this.due = []; this.rng = new R.Random(5); this.slow_rate = 1;
    }
    // One of this version's sounds; later: so many seconds from now.
    cue(name, { side = 0, rate = 1, level = 1, later = 0 } = {}) {
      if (!this.on || !this.ctx || !this.buffers) return;
      if (later > 0) { this.due.push([this.ctx.currentTime + later, name, { side, rate, level }]); return; }
      this.play("n:" + name, { side, rate, level });
    }

    // Once a picture: what the engine heard, and what there is to hear in how the fight stands.
    hear(noises, { slow = 0, fighting = false, hot = false, quiet = false, fight = null } = {}) {
      if (!this.on || !this.ctx) return;
      const rate = this.slow_rate = 1 - 0.38 * slow, rng = this.rng;
      for (const [name, u] of noises) {
        const side = u / WALL, sway = name === "slowdown" ? 1 : rate * (name === "ko" || name === "gong" ? 1 : rng.uniform(0.93, 1.08));
        if (("f:" + name) in this.samples) this.play("f:" + name, { side, rate: sway });
        if (name in STRUCK) this.cue(STRUCK[name], { side, rate: rate * rng.uniform(0.88, 1.14) });
        if (name === "slowdown") this.cue("charge", { side });
      }
      const now = this.ctx.currentTime;
      this.due = this.due.filter(([when, name, how]) => { if (when > now) return true; this.cue(name, how); return false; });
      if (fight) { this.place(fight, rate, quiet); if (fighting) this.watch(fight, rate); else this.round = null; }
      this.glide(this.muffle.frequency, 18000 * Math.pow(0.06, slow), 0.08);
      this.play_track(rate, quiet);
      this.glide(this.tune.gain, !this.music || this.track ? 0 : quiet ? 0.28 : 0.5, 0.4);
      this.schedule(rate, { riding: fighting, chased: hot });
    }

    // The air of the arena, and what is heard there now and then.
    place(fight, rate, quiet) {
      const P = PLACES[ARENA_NAMES[fight.arena]], now = this.ctx.currentTime;
      if (!P) return;
      if (this.here !== P) { this.here = P; this.next_one = P.now.map(([, every]) => now + every * this.rng.uniform(0.3, 1)); }
      const [bright, loud, swells, often] = P.air, w = 0.5 + 0.5 * Math.sin(now * often * 6.283) * Math.sin(now * often * 2.1 + 1);
      this.glide(this.wind.gain, loud * 2.4 * (1 - swells + swells * w), 0.25);
      this.glide(this.gust.frequency, bright * rate * (0.75 + 0.5 * swells * w), 0.25);
      this.glide(this.echo.gain, P.echo, 0.3);
      P.now.forEach(([name, every], i) => {
        if (now < this.next_one[i]) return;
        this.next_one[i] = now + every * this.rng.uniform(0.6, 1.5);
        this.cue(name, { side: this.rng.uniform(-0.8, 0.8), rate: rate * this.rng.uniform(0.92, 1.1), level: quiet ? 0.7 : 1 });
      });
    }

    // Shouts, steps, blades, the rounds: from how the fighters stand now, next to a moment ago.
    watch(fight, rate) {
      const rng = this.rng, now = this.ctx.currentTime, P = this.here;
      if (this.round !== fight.fighters) {                      // a new round
        this.round = fight.fighters; this.ended = false; this.last_tick = null; this.next_beat = 0;
        if (!fight.training) { this.cue("roll"); this.cue("zither", { later: 1.15 }); }
      }
      fight.fighters.forEach((f, i) => {
        const pitch = (i ? 0.9 : 1.04) * (2 - Math.min(1.3, f.weight)) * rate, side = f.x / WALL, m = f.plan[0];
        let was = this.men.get(f);
        if (!was) this.men.set(f, was = { move: m, cur: f.cur, hp: f.hp, x: f.x, spoke: 0, count: 0 });
        if (m && m !== was.move) {
          const big = m.power || m.finisher || m.named || m.wall_attack;
          if (m.hit) {
            if (f.weapon && m.hit === "weapon") this.cue(BLADES[f.weapon] || "shing", { side, rate: rate * rng.uniform(0.9, 1.15) });
            else if (m.hit === "foot" || big) this.cue("snap", { side, rate: rate * rng.uniform(0.85, 1.2) });
            if (now - was.spoke > (big ? 0.5 : 0.9) && rng.random() < (m.finisher ? 1 : big ? 0.75 : 0.3)) {
              was.spoke = now;
              this.cue(m.finisher ? "waa" : rng.choice(big ? SHOUTS.power : SHOUTS.plain), { side, rate: pitch * rng.uniform(0.94, 1.07) });
            }
          } else if (m.throw) this.cue("tss", { side, rate });
        }
        if (f.cur !== was.cur) {                                 // a foot comes down
          const floor = f.cur.at === "ground" && !(f.cur.arc > 0.05) && f.cur.tag !== "down";
          if (floor && P && (Math.abs(f.x - was.x) > 0.06 || (f.cur.hit && f.cur.power))) {
            was.x = f.x;
            this.cue(P.step, { side, rate: rng.uniform(0.85, 1.15), level: f.cur.power ? 1.6 : 1 });
          }
          if (f.cur.hit === "weapon" && fight.combo.get(f) && Math.abs(fight.combo.get(f)[1] - fight.steps) < 0.5) this.cue("slash", { side, rate: rate * rng.uniform(0.9, 1.1) });
        }
        const lost = was.hp - f.hp;
        if (f.hp <= 0 && was.hp > 0) this.cue("cry", { side, rate: pitch });
        else if (lost > 2 && now - was.spoke > 0.35 && rng.random() < (lost > 11 ? 0.9 : 0.45)) { was.spoke = now; this.cue(rng.choice(["ugh", "oof"]), { side, rate: pitch * rng.uniform(0.95, 1.1) }); }
        const count = (fight.combo.get(f) || [0])[0];
        if (count > was.count && count >= 2) this.cue("count", { side, rate: 2 ** ([0, 3, 5, 7, 10, 12, 15, 17, 19][Math.min(8, count - 2)] / 12) });
        was.move = m; was.cur = f.cur; was.hp = f.hp; was.count = count;
      });
      if (fight.over > 0 && !this.ended) {
        this.ended = true;
        if (fight.loser) this.cue("won", { later: 1.5 }); else this.cue("taiko");
      }
      if (fight.over > 0 || fight.training || fight.intro > 0) return;
      const left = Math.ceil((ROUND_STEPS - fight.steps) / 10);
      if (left <= 10 && left >= 0 && left !== this.last_tick) { this.last_tick = left; this.cue(left <= 3 ? "taiko" : "tick"); }
      const you = fight.player != null ? fight.fighters[fight.player] : null;
      if (you && you.hp > 0 && you.hp < HEALTH * 0.3 && now > this.next_beat) { this.next_beat = now + 0.62 + you.hp / HEALTH; this.cue("heart"); }
    }
  }

  MR.fightsound = { recipes, voice, pluck, PLACES, FightSounds };
})();

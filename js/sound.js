"use strict";
// Sound effects for the fight (sound.py), made here from noise and tones and played
// through Web Audio. The synthesis is the Python one, sample for sample in shape (the
// noise comes from a seeded R.Random, so not Python's exact numbers). Each sound is
// built once, at three places (left, centre, right), the first time sound is switched
// on; bullet time plays it at SLOW speed, which is what sound.slowed() does: longer
// and lower, by linear resampling.
(function () {
  const { R } = MR;

  const RATE = 22050;
  const SLOW = 0.62;
  const MAX_AT_ONCE = 4;
  const AGAIN_AFTER = 0.1;
  const PANS = { left: [0.92, 0.38], centre: [0.71, 0.71], right: [0.38, 0.92] };
  const DEFAULT_VOLUME = 70;

  // A sound is a Float32Array of samples between -1 and 1, mono.
  function _n(seconds) { return Math.max(1, Math.trunc(seconds * RATE)); }

  function silence(seconds) { return new Float32Array(_n(seconds)); }

  function noise(seconds, rng) {
    const out = new Float32Array(_n(seconds));
    for (let i = 0; i < out.length; i++) out[i] = rng.uniform(-1.0, 1.0);
    return out;
  }

  // A sine sweeping from f0 to f1 Hz (shape > 1 sweeps fast at first).
  function tone(seconds, f0, { f1 = null, shape = 1.0 } = {}) {
    f1 = f1 == null ? f0 : f1;
    const n = _n(seconds), out = new Float32Array(n);
    let phase = 0.0;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const f = f1 + (f0 - f1) * (1 - t) ** shape;
      phase += 2 * Math.PI * f / RATE;
      out[i] = Math.sin(phase);
    }
    return out;
  }

  // A one-pole low-pass filter, its cutoff (Hz) moving from cut0 to cut1.
  function lowpass(x, cut0, { cut1 = null } = {}) {
    cut1 = cut1 == null ? cut0 : cut1;
    const n = x.length, out = new Float32Array(n);
    let y = 0.0;
    for (let i = 0; i < n; i++) {
      const c = cut0 + (cut1 - cut0) * i / n;
      const a = 1 - Math.exp(-2 * Math.PI * c / RATE);
      y += a * (x[i] - y);
      out[i] = y;
    }
    return out;
  }

  function highpass(x, cut) {
    const low = lowpass(x, cut), out = new Float32Array(x.length);
    for (let i = 0; i < x.length; i++) out[i] = x[i] - low[i];
    return out;
  }

  // Fade in over attack seconds, hold, then die away (decay: seconds to about 1/20).
  function env(x, { attack = 0.005, decay = 0.2, hold = 0.0 } = {}) {
    const out = new Float32Array(x.length);
    for (let i = 0; i < x.length; i++) {
      const t = i / RATE;
      let g;
      if (t < attack) g = t / attack;
      else if (t < attack + hold) g = 1.0;
      else g = Math.exp(-3.0 * (t - attack - hold) / decay);
      out[i] = x[i] * g;
    }
    return out;
  }

  // Rise from nothing to full at the end: a reversed hit, before a big blow.
  function swell(x) {
    const n = x.length, out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = x[i] * (i / n) ** 2.5;
    return out;
  }

  // In and out again, smoothly: a whoosh.
  function bell(x) {
    const n = x.length, out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = x[i] * Math.sin(Math.PI * i / n) ** 2;
    return out;
  }

  // Lay sounds over each other: [sound, gain, start in seconds] (or [sound, gain]) or a plain sound.
  function mix(...parts) {
    parts = parts.map((p) => (Array.isArray(p) ? p : [p, 1.0, 0.0]));
    parts = parts.map((p) => (p.length === 2 ? [p[0], p[1], 0.0] : p));
    const n = Math.max(...parts.map(([s, , at]) => _n(at) + s.length));
    const out = new Float32Array(n);
    for (const [s, g, at] of parts) {
      const o = at ? _n(at) : 0;
      for (let i = 0; i < s.length; i++) out[o + i] += s[i] * g;
    }
    return out;
  }

  // A struck metal or bell: inharmonic partials, the higher dying sooner.
  function partials(seconds, base, ratios, decay) {
    return mix(...ratios.map((r, i) => [env(tone(seconds, base * r), { attack: 0.002, decay: decay / (1 + 0.4 * i) }),
                                        1 / (1 + i), 0.0]));
  }

  // A deep hit: a sine falling fast in pitch.
  function boom(seconds, f0, f1, decay) {
    return env(tone(seconds, f0, { f1, shape: 3 }), { attack: 0.003, decay });
  }

  // The sharp front of a hit.
  function crack(rng, { seconds = 0.03, cut = 1800 } = {}) {
    return env(highpass(noise(seconds, rng), cut), { attack: 0.0005, decay: seconds / 2 });
  }

  function rumble(rng, seconds, { cut = 180, decay = 0.4 } = {}) {
    return env(lowpass(noise(seconds, rng), cut), { attack: 0.01, decay });
  }

  function whoosh(rng, seconds, cut0, cut1) {
    return bell(lowpass(noise(seconds, rng), cut0, { cut1 }));
  }

  // A little room: a few soft, darker echoes after the sound.
  function tail(x, { seconds = 0.5, gain = 0.35 } = {}) {
    const dark = lowpass(x, 1400);
    const delays = [0.043, 0.071, 0.113, 0.17];
    let len = x.length;
    for (const delay of delays) len = Math.max(len, _n(delay) + dark.length);
    const out = new Float32Array(len);
    out.set(x);
    delays.forEach((delay, k) => {
      const o = _n(delay);
      for (let i = 0; i < dark.length; i++) out[o + i] += dark[i] * gain * (0.7 ** k);
    });
    return out.slice(0, x.length + _n(seconds));
  }

  function _map(x, f) {
    const out = new Float32Array(x.length);
    for (let i = 0; i < x.length; i++) out[i] = f(x[i], i);
    return out;
  }

  // Every sound, by name.
  function recipes(rng) {
    return {
      swish_punch: whoosh(rng, 0.17, 900, 3200),
      swish_kick: whoosh(rng, 0.27, 500, 1800),
      hit: tail(mix(boom(0.35, 140, 45, 0.15), [crack(rng), 0.6], [rumble(rng, 0.25, { cut: 300, decay: 0.12 }), 0.5])),
      power: tail(mix(boom(0.8, 110, 30, 0.35), [crack(rng, { seconds: 0.05, cut: 1200 }), 0.8],
                      [rumble(rng, 0.7, { cut: 220, decay: 0.3 }), 0.8]), { seconds: 0.8, gain: 0.45 }),
      uppercut: tail(mix([tone(0.07, 70, { f1: 170 }), 0.5], [boom(0.6, 150, 40, 0.25), 1.0, 0.06],
                         [crack(rng, { seconds: 0.04, cut: 1500 }), 0.8, 0.06],
                         [rumble(rng, 0.5, { cut: 260, decay: 0.22 }), 0.6, 0.06]), { seconds: 0.7 }),
      block: tail(mix(env(tone(0.2, 210), { attack: 0.002, decay: 0.05 }),
                      [env(tone(0.2, 330), { attack: 0.002, decay: 0.04 }), 0.5],
                      [env(lowpass(noise(0.1, rng), 900), { attack: 0.001, decay: 0.03 }), 0.6]), { seconds: 0.3 }),
      clash: tail(mix(partials(0.9, 1150, [1.0, 1.63, 2.31, 2.97, 3.84], 0.5),
                      [crack(rng, { seconds: 0.03, cut: 3000 }), 0.6]), { seconds: 0.6, gain: 0.4 }),
      thud: tail(mix(boom(0.6, 80, 32, 0.25), [rumble(rng, 0.6, { cut: 160, decay: 0.3 }), 0.9],
                     [env(lowpass(noise(0.15, rng), 600), { attack: 0.002, decay: 0.08 }), 0.4]), { seconds: 0.5 }),
      splat: tail(mix(boom(0.6, 95, 35, 0.22),
                      [_map(env(lowpass(noise(0.45, rng), 2200), { attack: 0.002, decay: 0.2 }),
                            (s, i) => s * (0.5 + 0.5 * Math.sin(2 * Math.PI * 28 * i / RATE))), 0.6],
                      [crack(rng, { seconds: 0.04, cut: 1000 }), 0.7]), { seconds: 0.6 }),
      jump: whoosh(rng, 0.15, 400, 1200),
      land: mix(env(lowpass(noise(0.2, rng), 500), { attack: 0.002, decay: 0.07 }), [boom(0.25, 70, 40, 0.08), 0.6]),
      whistle: bell(mix(tone(0.4, 1900, { f1: 1250 }), [highpass(noise(0.4, rng), 2500), 0.15])),
      hiss: bell(highpass(noise(0.5, rng), 2000)),
      slowdown: tail(mix(bell(tone(1.0, 320, { f1: 55, shape: 1.5 })), [whoosh(rng, 1.0, 1800, 150), 0.9]),
                     { seconds: 0.6 }),
      finisher: tail(mix([swell(lowpass(noise(0.45, rng), 400, { cut1: 3000 })), 0.7],
                         [boom(1.2, 120, 28, 0.5), 1.0, 0.45], [crack(rng, { seconds: 0.06, cut: 1000 }), 0.9, 0.45],
                         [rumble(rng, 1.0, { cut: 200, decay: 0.5 }), 0.9, 0.45]), { seconds: 1.0, gain: 0.5 }),
      ko: tail(mix(boom(1.8, 100, 25, 0.8), [crack(rng, { seconds: 0.07, cut: 900 }), 0.9],
                   [rumble(rng, 1.6, { cut: 160, decay: 0.8 }), 1.0],
                   [partials(2.0, 98, [1.0, 2.76, 5.4, 8.93], 1.4), 0.5, 0.5]), { seconds: 1.2, gain: 0.5 }),
      gong: tail(mix(partials(1.6, 147, [1.0, 2.76, 5.4, 8.93], 1.1),
                     [partials(1.4, 220, [1.0, 2.76, 5.4, 8.93], 0.9), 0.8, 0.35]), { seconds: 1.0, gain: 0.4 }),
      thunder: tail(mix([crack(rng, { seconds: 0.08, cut: 600 }), 0.6], [rumble(rng, 2.4, { cut: 120, decay: 1.4 }), 1.0, 0.05],
                        [rumble(rng, 1.6, { cut: 70, decay: 1.0 }), 0.8, 0.4]), { seconds: 1.0, gain: 0.5 }),
      chime: tail(mix(partials(0.7, 1320, [1.0, 1.5, 2.0], 0.4), [partials(0.6, 1980, [1.0, 2.0], 0.3), 0.5, 0.08]),
                  { seconds: 0.5 }),
      shimmer: bell(mix(...[880, 1320, 1760, 2210].map((f) =>
        [_map(tone(1.3, f, { f1: f * 1.5 }), (s, i) => s * (0.6 + 0.4 * Math.sin(2 * Math.PI * 7 * i / RATE))), 0.3]))),
    };
  }

  const GAIN = {
    swish_punch: 0.35, swish_kick: 0.4, hit: 0.8, power: 0.95, uppercut: 0.95, block: 0.5,
    clash: 0.55, thud: 0.8, splat: 0.85, jump: 0.3, land: 0.45, whistle: 0.3, hiss: 0.35,
    slowdown: 0.7, finisher: 1.0, ko: 1.0, gong: 0.75, chime: 0.4, shimmer: 0.4, thunder: 0.7,
  };
  const PRIORITY = {
    ko: 9, finisher: 8, power: 7, uppercut: 7, splat: 6, gong: 6, hit: 5, slowdown: 5,
    thud: 4, clash: 4, block: 3, chime: 3, shimmer: 3, land: 2, whistle: 2, hiss: 2,
    swish_kick: 1, swish_punch: 1, jump: 1, thunder: 4,
  };
  const NAMES = Object.keys(GAIN);

  // Played slower: longer and lower, as in bullet time. (The browser plays the sounds
  // at playbackRate SLOW instead, which is the same thing; this is kept for the tests.)
  function slowed(x, { rate = SLOW } = {}) {
    const n = Math.trunc(x.length / rate), out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const p = i * rate, j = Math.trunc(p);
      const a = x[j], b = j + 1 < x.length ? x[j + 1] : 0.0;
      out[i] = a + (b - a) * (p - j);
    }
    return out;
  }

  // The stereo samples of a sound at gain (its peak), placed at pan: [left, right].
  function stereo(x, pan, gain) {
    let peak = 1e-9;
    for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
    const [left, right] = PANS[pan];
    const k = gain / peak;
    return [_map(x, (v) => v * k * left), _map(x, (v) => v * k * right)];
  }

  // Every sound at every pan: {name: {pan: [left, right]}}, at volume (0..100).
  function build({ volume = DEFAULT_VOLUME } = {}) {
    const rng = new R.Random(7);                    // the same sounds every time
    const level = Math.max(0, Math.min(100, volume)) / 100;
    const out = {};
    for (const [name, x] of Object.entries(recipes(rng))) {
      out[name] = {};
      for (const pan of Object.keys(PANS)) out[name][pan] = stereo(x, pan, 0.9 * level * GAIN[name]);
    }
    return out;
  }

  function audio_context() {
    const g = typeof globalThis !== "undefined" ? globalThis : window;
    const C = g.AudioContext || g.webkitAudioContext;
    return C ? new C() : null;
  }

  // The fight's sound effects: off until switched on (toggle). The first time on,
  // an AudioContext is made (a key press allows it) and the sounds are built.
  class Sounds {
    constructor({ on = false, volume = DEFAULT_VOLUME, context = audio_context,
                  clock = () => (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000 } = {}) {
      this.on = false;
      this.volume = volume;
      this.make_context = context;
      this.ctx = null;
      this.clock = clock;
      this.ready = false;
      this.buffers = {};      // name -> pan -> AudioBuffer
      this.playing = [];      // [{ node, done }, priority] still going
      this.last = {};         // sound name -> when it last started
      this.missing = false;   // switched on, but this browser can't play sound
      if (on) this.toggle();
    }

    get available() { return this.ctx !== null; }

    toggle() {
      if (!this.on && this.ctx === null) {
        try { this.ctx = this.make_context ? this.make_context() : null; } catch (e) { this.ctx = null; }
        this.missing = this.ctx === null;
      }
      this.on = !this.on && this.available;
      if (this.on) {
        if (this.ctx.resume) this.ctx.resume();
        if (!this.ready) this._build();
      } else {
        this.stop();
      }
      return this.on;
    }

    _build() {
      const made = build({ volume: this.volume });
      for (const [name, pans] of Object.entries(made)) {
        this.buffers[name] = {};
        for (const [pan, [l, r]] of Object.entries(pans)) {
          const buf = this.ctx.createBuffer(2, l.length, RATE);
          buf.getChannelData(0).set(l);
          buf.getChannelData(1).set(r);
          this.buffers[name][pan] = buf;
        }
      }
      this.ready = true;
    }

    // Start the sounds for this frame's events: [name, u] pairs, u where it happened
    // (where turns it into left, centre or right). Too many at once and the least
    // important are dropped; the same sound twice within AGAIN_AFTER plays once.
    play(events, { slow = false, where = (u) => "centre" } = {}) {
      if (!(this.on && this.ready && events && events.length)) return [];
      const now = this.clock();
      this.playing = this.playing.filter(([p]) => p !== null && !p.done);
      const started = [];
      const order = events.slice().sort((a, b) => -(PRIORITY[a[0]] || 0) + (PRIORITY[b[0]] || 0));
      for (const [name, u] of order) {
        if (!(name in GAIN) || now - (this.last[name] ?? -1e9) < AGAIN_AFTER) continue;
        const rank = PRIORITY[name];
        if (this.playing.length >= MAX_AT_ONCE) {
          let low = 0;
          for (let i = 1; i < this.playing.length; i++) if (this.playing[i][1] < this.playing[low][1]) low = i;
          if (this.playing[low][1] >= rank) continue;   // everything playing matters more
          const p = this.playing.splice(low, 1)[0][0];
          if (p !== null) p.stop();
        }
        let proc;
        try { proc = this._start(name, where(u), slow); } catch (e) { continue; }
        this.playing.push([proc, rank]);
        this.last[name] = now;
        started.push(name);
      }
      return started;
    }

    _start(name, pan, slow) {
      const node = this.ctx.createBufferSource();
      node.buffer = this.buffers[name][pan] || this.buffers[name].centre;
      node.playbackRate.value = slow ? SLOW : 1.0;
      node.connect(this.ctx.destination);
      const p = { node, done: false, stop() { if (!this.done) { this.done = true; try { node.stop(); } catch (e) { /* */ } } } };
      node.onended = () => { p.done = true; };
      node.start();
      return p;
    }

    stop() {
      for (const [p] of this.playing) if (p !== null && !p.done) p.stop();
      this.playing = [];
    }
  }

  MR.sound = {
    RATE, SLOW, MAX_AT_ONCE, AGAIN_AFTER, PANS, DEFAULT_VOLUME,
    _n, silence, noise, tone, lowpass, highpass, env, swell, bell, mix, partials, boom, crack, rumble,
    whoosh, tail, recipes, GAIN, PRIORITY, NAMES, slowed, stereo, build, audio_context, Sounds,
  };
})();

"use strict";
// The sound of Mona Lisa Overdrive (the browser version's own): the engine, the wind, the
// sirens, the music and the effects, all made here from noise and tones (no audio files).
//
// The effects are built once as samples, like the fight's (sound.js). The engine, the wind and
// the chasers sound all the time, and follow the game every frame (update). The game says what
// happened in its events: [name, x, own]; `own` is this file's sound for it, where it has one.
(function () {
  const { R } = MR;
  const S = MR.sound;
  const { RATE, tone, noise, lowpass, highpass, env, swell, bell, mix, partials, boom, crack, rumble, whoosh, tail } = S;

  const map = (x, f) => x.map((v, i) => f(v, i / RATE));
  const square = (seconds, f0, opts) => map(tone(seconds, f0, opts), (v) => Math.tanh(v * 4));
  const beep = (seconds, f) => env(tone(seconds, f), { attack: 0.003, hold: seconds * 0.5, decay: seconds * 0.4 });
  // Notes one after another, `gap` seconds apart.
  const run = (notes, gap, seconds) => mix(...notes.map((f, i) => [partials(seconds, f, [1, 2, 3], seconds * 0.7), 0.8, i * gap]));

  // Every effect: [samples, loudness (its peak), importance].
  function recipes(rng) {
    const old = S.recipes(rng);
    const blast = (seconds, low) => tail(mix(
      [crack(rng, { seconds: 0.08, cut: 700 }), 0.7],
      [boom(seconds, 105, low, seconds * 0.45), 1.0],
      [env(lowpass(noise(seconds, rng), 2600, { cut1: 120 }), { attack: 0.004, decay: seconds * 0.6 }), 1.3],
      [rumble(rng, seconds, { cut: 130, decay: seconds * 0.8 }), 1.2, 0.05]), { seconds: 0.8, gain: 0.45 });
    const metal = (seconds) => mix(
      partials(seconds, 290, [1, 1.47, 2.09, 3.31, 4.73, 6.2], seconds * 0.4),
      [env(highpass(noise(seconds, rng), 1800), { attack: 0.002, decay: seconds * 0.3 }), 0.5]);
    const tyres = (seconds) => bell(mix(
      [map(tone(seconds, 980, { f1: 760 }), (v, t) => v * (0.6 + 0.4 * Math.sin(2 * Math.PI * 43 * t))), 0.5],
      [map(tone(seconds, 1310, { f1: 1040 }), (v, t) => v * (0.6 + 0.4 * Math.sin(2 * Math.PI * 37 * t))), 0.3],
      [highpass(lowpass(noise(seconds, rng), 3200), 900), 0.8]));
    return {
      // what the bike and its passenger do
      launch: [mix([whoosh(rng, 0.9, 300, 2400), 1.0], [bell(tone(0.8, 90, { f1: 260 })), 0.5]), 0.5, 5],
      touch: [mix(old.land, [boom(0.3, 90, 40, 0.1), 0.9], [tyres(0.22), 0.35, 0.02]), 0.5, 4],
      shot: [tail(mix(crack(rng, { seconds: 0.05, cut: 1500 }), [boom(0.16, 420, 90, 0.05), 0.8]), { seconds: 0.4 }), 0.5, 5],
      fuse: [mix([boom(0.2, 130, 60, 0.07), 0.7], ...[0.15, 0.45, 0.7, 0.88, 1.0, 1.1].map((at) => [beep(0.06, 1480), 0.4, at])), 0.4, 4],
      oil: [bell(map(lowpass(noise(0.6, rng), 1100, { cut1: 300 }), (v, t) => v * (0.5 + 0.5 * Math.sin(2 * Math.PI * (14 + 20 * t) * t)))), 0.45, 4],
      emp: [tail(mix([env(tone(1.3, 2400, { f1: 45, shape: 3 }), { attack: 0.004, decay: 1.0 }), 0.7],
                     [map(env(highpass(noise(0.9, rng), 1500), { decay: 0.6 }), (v, t) => (Math.sin(2 * Math.PI * 31 * t) > 0.2 ? v : 0)), 0.45],
                     [boom(1.0, 140, 28, 0.5), 0.9]), { seconds: 0.7, gain: 0.45 }), 0.75, 7],
      near: [whoosh(rng, 0.38, 500, 3400), 0.42, 2],
      crash: [tail(mix([boom(0.5, 130, 38, 0.2), 1.0], [metal(0.7), 0.7], [crack(rng, { seconds: 0.07, cut: 900 }), 0.8]), { seconds: 0.6 }), 0.85, 8],
      wipeout: [tail(mix([blast(1.8, 24), 1.0], [env(square(1.6, 220, { f1: 38 }), { hold: 0.3, decay: 1.2 }), 0.22]), { seconds: 1.0 }), 0.95, 9],
      // what happens around them
      clang: [tail(metal(0.5), { seconds: 0.4 }), 0.5, 4],
      screech: [tyres(0.55), 0.3, 3],
      lock: [mix([beep(0.07, 1900), 0.8], [beep(0.07, 1900), 0.8, 0.12], [beep(0.1, 2400), 0.8, 0.24]), 0.22, 5],
      gun: [tail(mix(crack(rng, { seconds: 0.06, cut: 900 }), [boom(0.2, 260, 60, 0.07), 1.0]), { seconds: 0.35 }), 0.5, 4],
      cannon: [tail(mix([boom(0.9, 170, 32, 0.35), 1.0], [crack(rng, { seconds: 0.06, cut: 700 }), 0.8], [whoosh(rng, 0.7, 2600, 300), 0.5]), { seconds: 0.7 }), 0.75, 6],
      explosion: [blast(1.3, 30), 0.85, 7],
      big_explosion: [blast(2.3, 23), 1.0, 8],
      horn: [env(lowpass(mix(square(0.6, 370), square(0.6, 466)), 2200), { attack: 0.02, hold: 0.35, decay: 0.15 }), 0.26, 3],
      tunnel: [whoosh(rng, 1.1, 150, 900), 0.6, 3],
      portal: [tail(mix([swell(old.shimmer), 0.7], [bell(tone(2.0, 55, { f1: 165 })), 0.9], [whoosh(rng, 1.8, 120, 1400), 0.6]), { seconds: 1.0 }), 0.6, 7],
      through: [tail(mix([whoosh(rng, 1.4, 2600, 120), 1.0], [bell(tone(1.4, 330, { f1: 55 })), 0.8], [boom(0.9, 110, 30, 0.4), 0.7]), { seconds: 1.2 }), 0.7, 9],
      neigh: [tail(bell(map(mix([square(1.0, 1150, { f1: 520 }), 0.35], [tone(1.0, 1180, { f1: 540 }), 0.8]), (v, t) => v * (0.55 + 0.45 * Math.sin(2 * Math.PI * (13 + 5 * t) * t)) * Math.min(1, t * 14))), { seconds: 0.5 }), 0.22, 4],
      rainbow: [tail(mix(...[523, 659, 784, 1047, 1319].map((f, i) => [map(tone(1.1, f), (v, t) => (t < i * 0.07 ? 0 : v * Math.exp(-(t - i * 0.07) * 4.5))), 0.35])), { seconds: 1.0 }), 0.45, 6],
      devil: [bell(mix([whoosh(rng, 1.1, 300, 2000), 1.0], [map(tone(1.1, 180, { f1: 420 }), (v, t) => v * (0.5 + 0.5 * Math.sin(2 * Math.PI * 9 * t))), 0.5])), 0.5, 6],
      predator: [tail(bell(map(tone(1.0, 95, { f1: 70 }), (v, t) => v * (Math.sin(2 * Math.PI * 17 * t) > 0.1 ? 1 : 0.15))), { seconds: 0.9 }), 0.5, 7],      // a throaty clicking
      pounce: [mix([whoosh(rng, 0.5, 400, 2600), 0.9], [env(square(0.4, 160, { f1: 420 }), { attack: 0.02, decay: 0.3 }), 0.25]), 0.5, 7],
      storm: [bell(map(lowpass(noise(3.0, rng), 900, { cut1: 420 }), (v, t) => v * (0.7 + 0.3 * Math.sin(2 * Math.PI * 1.3 * t)))), 0.4, 5],
      bubble: [tail(mix([tone(0.5, 300, { f1: 1250 }), 0.5], [partials(0.7, 988, [1, 1.5, 2], 0.5), 0.5, 0.25]), { seconds: 0.8 }), 0.4, 6],
      ears: [tail(bell(mix([metal(0.8), 0.5], [whoosh(rng, 0.8, 900, 5200), 0.8])), { seconds: 0.5 }), 0.34, 5],      // a knife being drawn
      choir: [tail(bell(mix(...[262, 330, 392, 523].map((f) => [map(tone(2.2, f), (v, t) => v * (0.8 + 0.2 * Math.sin(2 * Math.PI * 5 * t + f))), 0.4]))), { seconds: 1.2 }), 0.45, 8],
      hell: [tail(mix([boom(2.0, 80, 24, 0.8), 1.0], ...[65, 92.5, 110].map((f) => [bell(tone(2.2, f, { f1: f * 0.94 })), 0.5])), { seconds: 1.4 }), 0.8, 9],
      meteor: [bell(mix([tone(1.7, 1250, { f1: 260 }), 0.35], [whoosh(rng, 1.7, 2400, 260), 0.8])), 0.28, 4],
      ghosts: [tail(mix([swell(old.shimmer), 0.8], [bell(tone(1.2, 180, { f1: 95 })), 0.6]), { seconds: 0.8 }), 0.5, 6],
      rogue: [tail(mix(old.gong, [env(lowpass(square(1.8, 55, { f1: 41 }), 500), { attack: 0.05, hold: 0.7, decay: 0.8 }), 0.8]), { seconds: 1.0 }), 0.8, 8],
      // good news
      shard: [partials(0.35, 1175, [1, 2, 3], 0.22), 0.26, 4],
      repair: [tail(run([523, 659, 784, 1047], 0.07, 0.4), { seconds: 0.4 }), 0.42, 5],
      crate: [mix([metal(0.16), 0.6], [crack(rng, { seconds: 0.04, cut: 1200 }), 0.6, 0.11], [metal(0.2), 0.8, 0.13], [beep(0.12, 988), 0.3, 0.26]), 0.42, 5],
      stage: [tail(run([440, 523, 659, 880, 1047, 1319], 0.085, 0.6), { seconds: 0.8 }), 0.55, 8],
      delivered: [tail(mix(run([440, 554, 659, 880, 1109, 1319, 1760], 0.12, 0.9), [old.gong, 0.6, 0.75]), { seconds: 1.0 }), 0.7, 9],
      // shared with the fight
      swish_kick: [old.swish_kick, 0.45, 3], hit: [old.hit, 0.7, 5], thud: [old.thud, 0.6, 4], whistle: [old.whistle, 0.25, 3],
      slowdown: [old.slowdown, 0.65, 7], shimmer: [old.shimmer, 0.4, 5], hiss: [old.hiss, 0.3, 2], land: [old.land, 0.5, 3],
      // the music's drums
      kick: [boom(0.32, 150, 42, 0.16), 0.5, 0],
      snare: [mix([env(highpass(noise(0.25, rng), 1100), { attack: 0.001, decay: 0.12 }), 0.8], [boom(0.15, 240, 150, 0.06), 0.7]), 0.2, 0],
      hat: [env(highpass(noise(0.06, rng), 6000), { attack: 0.001, decay: 0.03 }), 0.07, 0],
      open: [env(lowpass(highpass(noise(0.12, rng), 6500), 9500), { attack: 0.002, decay: 0.04 }), 0.045, 0],
      clap: [mix(...[0, 0.011, 0.024].map((at) => [env(highpass(lowpass(noise(0.2, rng), 5200), 900), { attack: 0.001, decay: at ? 0.05 : 0.012 }), 0.7, at])), 0.09, 0],
      tom: [boom(0.22, 230, 95, 0.1), 0.3, 0],
    };
  }

  const MAX_AT_ONCE = 12;
  const AGAIN_AFTER = 0.06;
  const DEFAULT_VOLUME = 70;

  // The engine's gearbox: revs climb through a gear and drop at the next, with a little slack so
  // it does not hunt between two.
  const GEARS = 5;
  function shift(gear, s) {
    const x = s * GEARS - gear;
    if (x > 1.08 && gear < GEARS - 1) return gear + 1;
    if (x < -0.12 && gear > 0) return gear - 1;
    return gear;
  }

  // The music: fast, dark techno. Sixteen bars that build up, drop and go round again, over four
  // chords (E minor twice, F, G); notes are MIDI numbers. BASS rolls between the kicks; ACID is the
  // squelching line; STABS are short chords like an orchestra's brass, off the beat.
  const BPM = 140;
  const CHORDS = [[40, [64, 67, 71]], [40, [64, 67, 74]], [41, [65, 69, 72]], [43, [62, 67, 71]]];
  const BASS = [null, 0, 0, 12, null, 0, 0, 0, null, 0, 0, 12, null, 0, 10, 12];
  const ACID = [0, null, 12, 0, 3, null, 0, 15, null, 0, 12, null, 7, 0, 10, 12];
  const STABS = [[0, 3, 6, 10], [0, 3, 6, 8, 11, 14]];
  const ARP = [0, 1, 2, 1, 0, 2, 1, 2];
  const BARS = 16;
  const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

  // The player's own music, if there is any: music/track.mp3 (or one of the others) next to the
  // page, or a file dropped on it. It plays in place of the tune below.
  const TRACKS = ["mp3", "m4a", "aac", "ogg", "flac", "wav"].map((kind) => `music/track.${kind}`);
  const TRACK_LEVEL = 0.6;

  class ChaseSounds {
    // The sound is wanted (on), but a browser only lets it start from a key press: see wake.
    constructor({ on = true, music = true, volume = DEFAULT_VOLUME, context = S.audio_context } = {}) {
      this.on = on;
      this.music = music;
      this.volume = Math.max(0, Math.min(100, volume)) / 100;
      this.make_context = context;
      this.ctx = null;
      this.missing = false;
      this.samples = null;
      this.playing = [];           // [node, importance, when it ends]
      this.last = {};
      this.gear = 0;
      this.streak = 0; this.streak_until = 0;
      this.honked = new WeakSet();
      this.step = 0; this.next = 0;
      this.track = null;           // the player's own music: an <audio> element
      if (on) this.prepare();
    }

    // Make the samples (a moment's work, so done before the ride and not during it).
    prepare() { if (!this.samples) this.samples = recipes(new R.Random(7)); }

    // Use the first of these addresses that plays as the music; then() is called if one does.
    // (A plain <audio>, not part of the mixing desk: a page opened from disk may not route a file there.)
    find_track(addresses = TRACKS, then = () => {}) {
      if (!addresses.length || typeof Audio === "undefined") return;
      const a = new Audio();
      a.loop = true; a.preload = "auto";
      a.preservesPitch = false;                            // (slow motion drags its pitch down too)
      a.addEventListener("canplay", () => {
        if (this.track) this.track.pause();
        this.track = a;
        then();
      }, { once: true });
      a.addEventListener("error", () => { if (this.track !== a) this.find_track(addresses.slice(1), then); }, { once: true });
      a.src = addresses[0];
    }

    play_track(rate, over) {
      const a = this.track;
      if (!a) return;
      if (!this.music) { a.pause(); return; }
      a.volume = this.volume * TRACK_LEVEL * (over ? 0.4 : 1);
      a.playbackRate += (rate - a.playbackRate) * 0.15;
      if (a.paused) a.play().catch(() => {});
    }

    // Called on every key press: start the sound if it is on and has not started yet.
    wake() {
      if (!this.on || this.missing) return;
      if (!this.ctx) {
        try { this.ctx = this.make_context(); } catch (e) { this.ctx = null; }
        if (!this.ctx) { this.missing = true; return; }
        this.prepare();
        this.wire();
      }
      if (this.ctx.state !== "running" && this.ctx.resume) this.ctx.resume();
    }

    toggle() {
      this.on = !this.on;
      if (this.on) this.wake();
      else this.rest();
      return this.on;
    }
    toggle_music() { this.music = !this.music; return this.music; }

    // Hold everything where it is (paused, or the page hidden); wake goes on from there.
    rest() {
      if (this.track) this.track.pause();
      if (this.ctx && this.ctx.suspend) this.ctx.suspend();      // (whatever its state: it may be about to start)
    }

    // --- the mixing desk ------------------------------------------------------
    gain(to, value = 0) {
      const g = this.ctx.createGain();
      g.gain.value = value;
      g.connect(to);
      return g;
    }
    filter(type, frequency, to, q = 0.7) {
      const f = this.ctx.createBiquadFilter();
      f.type = type; f.frequency.value = frequency; f.Q.value = q;
      f.connect(to);
      return f;
    }
    osc(type, frequency, to) {
      const o = this.ctx.createOscillator();
      o.type = type; o.frequency.value = frequency;
      o.connect(to); o.start();
      return o;
    }
    pan(to) {
      if (!this.ctx.createStereoPanner) return { node: to, pan: null };     // (an old browser: no left and right)
      const p = this.ctx.createStereoPanner();
      p.connect(to);
      return { node: p, pan: p.pan };
    }

    wire() {
      const ctx = this.ctx;
      this.buffers = {};
      for (const [name, [x, loud]] of Object.entries(this.samples)) {
        let peak = 1e-9;
        for (const v of x) peak = Math.max(peak, Math.abs(v));
        const b = ctx.createBuffer(1, x.length, RATE);
        b.getChannelData(0).set(x.map((v) => v * loud / peak));
        this.buffers[name] = b;
      }
      // everything -> the slow motion's muffling -> a limiter -> the speakers
      const limit = ctx.createDynamicsCompressor();
      limit.threshold.value = -14; limit.knee.value = 10; limit.ratio.value = 10;
      limit.attack.value = 0.003; limit.release.value = 0.2;
      limit.connect(this.gain(ctx.destination, this.volume * 0.8));
      this.muffle = this.filter("lowpass", 18000, limit);
      this.effects = this.gain(this.muffle, 1);
      this.world = this.gain(this.muffle, 1);
      this.tune = this.gain(this.muffle, 0);
      this.pump = this.gain(this.tune, 1);
      // the tunnel's echo, heard only inside one
      this.echo = this.gain(this.muffle, 0);
      const back = this.filter("lowpass", 1800, this.echo);
      for (const [time, again] of [[0.083, 0.5], [0.131, 0.42]]) {
        const d = ctx.createDelay(0.5);
        d.delayTime.value = time;
        this.effects.connect(d); this.world.connect(d);
        d.connect(back);
        d.connect(this.gain(d, again));
      }
      // the engine
      this.engine = this.gain(this.world, 0);
      this.exhaust = this.filter("lowpass", 400, this.engine, 1.5);
      this.cylinders = [["sawtooth", 1, 0.5], ["sawtooth", 1.007, 0.4], ["square", 0.5, 0.5], ["sawtooth", 2.01, 0.18]]
        .map(([type, ratio, level]) => [this.osc(type, 50 * ratio, this.gain(this.exhaust, level)), ratio]);
      // the wind
      const hiss = ctx.createBufferSource();
      hiss.buffer = ctx.createBuffer(1, RATE * 2, RATE);
      const rng = new R.Random(11), air = hiss.buffer.getChannelData(0);
      for (let i = 0; i < air.length; i++) air[i] = rng.uniform(-1, 1);
      hiss.loop = true;
      this.wind = this.gain(this.world, 0);
      this.gust = this.filter("bandpass", 600, this.wind, 0.6);
      hiss.connect(this.gust); hiss.start();
      // the nearest police car's siren, and the nearest black or white car's growl
      const voice = (type, frequency, cut) => {
        const side = this.pan(this.world), level = this.gain(side.node, 0);
        const osc = this.osc(type, frequency, this.filter("lowpass", cut, level));
        return { osc, level, pan: side.pan };
      };
      this.siren = voice("square", 700, 1500);
      this.growl = voice("sawtooth", 42, 260);
      this.next = ctx.currentTime + 0.1;
    }

    glide(param, value, seconds = 0.06) { if (param) param.setTargetAtTime(value, this.ctx.currentTime, seconds); }

    // --- the effects ------------------------------------------------------------
    // Start a sound. side: -1 (left) .. 1; rate: its speed (and pitch).
    play(name, { side = 0, rate = 1, level = 1 } = {}) {
      const now = this.ctx.currentTime, rank = this.samples[name][2];
      if (now - (this.last[name] ?? -9) < AGAIN_AFTER) return false;
      this.playing = this.playing.filter(([, , end]) => end > now);
      if (this.playing.length >= MAX_AT_ONCE) {
        const least = this.playing.reduce((a, b) => (b[1] < a[1] ? b : a));
        if (least[1] >= rank) return false;
        least[0].stop();
        this.playing.splice(this.playing.indexOf(least), 1);
      }
      const { node, pan } = this.pan(this.effects);
      if (pan) pan.value = Math.max(-0.8, Math.min(0.8, side));
      const s = this.sample(name, now, level === 1 ? node : this.gain(node, level), rate);
      this.playing.push([s, rank, now + s.buffer.duration / rate]);
      this.last[name] = now;
      return true;
    }
    sample(name, when, to, rate = 1) {
      const s = this.ctx.createBufferSource();
      s.buffer = this.buffers[name];
      s.playbackRate.value = rate;
      s.connect(to); s.start(when);
      return s;
    }

    // --- every frame --------------------------------------------------------------
    // The game as it is now, and the events since the last frame.
    update(g, events) {
      if (!this.on || !this.ctx) return;
      const { SPEED_MAX, SLOW } = MR.chase;
      const scale = g.time_scale ?? 1;
      const slow = Math.max(0, Math.min(1, (1 - scale) / (1 - SLOW)));
      const rate = 1 - 0.42 * slow;
      const way = g.dir < 0 ? -1 : 1;                      // (riding back, left and right change places)
      const side = (x) => (x - g.x) * way / 2.5;
      const over = g.state === "wipeout" || g.state === "delivered";

      for (const [name, x, own] of events) {
        const sound = own || name;
        if (!(sound in this.samples)) continue;
        let pitch = sound === "slowdown" ? 1 : rate;
        if (sound === "shard") {                           // a run of them climbs the scale
          const now = this.ctx.currentTime;
          this.streak = now < this.streak_until ? Math.min(9, this.streak + 1) : 0;
          this.streak_until = now + 1.2;
          pitch *= 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19, 21][this.streak] / 12);
        }
        this.play(sound, { side: side(x), rate: pitch });
      }
      if (g.state === "ride") this.horns(g, side, rate);

      this.glide(this.muffle.frequency, 18000 * (1 - slow) ** 2 + 1100, 0.12);
      this.glide(this.echo.gain, g.inside ? 0.5 : 0, 0.15);

      // The engine: revs from the speed and the gear, harder on the throttle, free in the air.
      const s = Math.max(0, Math.min(1, g.speed / SPEED_MAX));
      this.gear = shift(this.gear, s);
      const pull = !over && g.want - g.speed > 0.3 ? 1 : 0;
      const flying = g.air > 0 ? 1 : 0;
      const revs = 0.35 + 0.65 * Math.max(0, Math.min(1.1, s * GEARS - this.gear)) + 0.3 * flying;
      const f = (46 + 11 * this.gear + 52 * revs) * rate;
      const idling = g.carried ? 0.55 : 1;
      for (const [osc, ratio] of this.cylinders) this.glide(osc.frequency, f * ratio, 0.05);
      this.glide(this.exhaust.frequency, 260 + 900 * revs + 700 * pull + 400 * s, 0.08);
      this.glide(this.engine.gain, over ? 0.05 * s : idling * (0.055 + 0.03 * s + 0.03 * pull), 0.1);
      this.glide(this.wind.gain, 0.07 * s * s * (flying ? 1.6 : 1), 0.15);
      this.glide(this.gust.frequency, (350 + 1100 * s) * rate, 0.15);

      // The chasers: louder as they close in, on the side they are.
      const nearest = (kinds, reach) => {
        let best = null, bd = reach;
        for (const v of g.vehicles) {
          if (!kinds.includes(v.kind) || v.wrecked || v.stunned > 0) continue;
          const d = Math.hypot(v.x - g.x, v.y - g.y);
          if (d < bd) { best = v; bd = d; }
        }
        return best && [best, (1 - bd / reach) ** 1.4];
      };
      const follow = (voice, found, level, frequency) => {
        this.glide(voice.level.gain, found && !over ? level * found[1] : 0, 0.15);
        this.glide(voice.osc.frequency, frequency * rate, 0.04);
        if (found && voice.pan) this.glide(voice.pan, Math.max(-0.8, Math.min(0.8, side(found[0].x))), 0.1);
      };
      const police = nearest(["police"], 20), dark = nearest(["federal", "rogue"], 16);
      const close = police && police[1] > 0.6;             // (right behind you it yelps)
      if (g.world_at(g.y) === "ponies") follow(this.siren, police, 0.05, 700 + 140 * Math.sign(Math.sin(g.t * 2 * Math.PI * 1.5)));      // (a toy siren)
      else if (g.world_at(g.y) === "mars") follow(this.siren, police, 0.07, 520 + 260 * Math.sin(g.t * 2 * Math.PI * (close ? 9 : 6)) * Math.sin(g.t * 2.3));      // (aliens chitter)
      else if (g.world_at(g.y) === "bosch") follow(this.siren, police, 0.06, 900 + 420 * Math.abs(Math.sin(g.t * 2 * Math.PI * (close ? 3.4 : 1.7))) ** 3);      // (birds caw)
      else follow(this.siren, police, 0.11, 880 + 330 * Math.sin(g.t * 2 * Math.PI * (close ? 2.6 : 0.5)));
      let train = null;                                    // (a train rumbles all along its length)
      for (const v of g.vehicles) if (v.kind === "train") {
        const near = 1 - Math.hypot((v.x - g.x) * 2, Math.max(0, Math.abs(v.y - g.y) - v.h / 2)) / 14;
        if (near > (train ? train[1] : 0)) train = [v, near];
      }
      if (dark || !train) follow(this.growl, dark, 0.3, dark && dark[0].kind === "rogue" ? 34 + 3 * Math.sin(g.t * 9) : 47);
      else follow(this.growl, train, 0.2, 29 + 2 * Math.sin(g.t * 23) + Math.abs(train[0].speed - g.speed * g.dir) * 0.4);

      this.play_track(rate, over);
      this.glide(this.tune.gain, !this.music || this.track ? 0 : over ? 0.25 : 0.75, 0.4);
      this.schedule(rate, { riding: g.state === "ride" && !g.carried, chased: Boolean(police || dark) });
    }

    // Oncoming cars in your lane sound their horns, the pitch falling as they come past.
    horns(g, side, rate) {
      for (const v of g.vehicles) {
        if ((v.kind !== "car" && v.kind !== "truck" && v.kind !== "train") || v.wrecked || this.honked.has(v)) continue;
        const ahead = (v.y - g.y) * g.dir;
        if (v.speed * g.dir >= 0 || ahead < 3 || ahead > (v.kind === "train" ? 45 : 13) || Math.abs(v.x - g.x) > 0.6) continue;
        this.honked.add(v);
        this.play("horn", { side: side(v.x), rate: rate * { truck: 0.6, train: 0.42 }[v.kind] || rate * 1.05 });
      }
    }

    // --- the music --------------------------------------------------------------
    // Write the notes of the next moment: bass and drums once you ride, more when you are chased.
    schedule(rate, { riding, chased }) {
      const ctx = this.ctx, sixteenth = 60 / BPM / 4 / (0.55 + 0.45 * rate);
      if (this.next < ctx.currentTime - 0.3) this.next = ctx.currentTime + 0.05;     // (the page was away)
      while (this.next < ctx.currentTime + 0.15) {
        if (this.music && !this.track) this.beat(this.step, this.next, sixteenth, rate, { riding, chased });
        this.step = (this.step + 1) % (BARS * 16);
        this.next += sixteenth;
      }
    }

    beat(step, when, long, rate, { riding, chased }) {
      const bar = step >> 4, [root, chord] = CHORDS[bar % 4], i = step % 16;
      const at = Math.max(when, this.ctx.currentTime);
      if (BASS[i] != null) this.note("sawtooth", hz(root + BASS[i] - 12) * rate, at, long * 0.95, { level: 0.24, cut: riding ? 620 + 380 * (bar / BARS) : 300 });
      if (i === 0) this.note("sawtooth", chord.map((n) => hz(n - 12) * rate), at, long * 15, { level: 0.022, cut: 900, attack: 0.15 });
      if (!riding) return;
      // the last bar builds up: no kick in its second half, a run on the toms
      const last = bar === BARS - 1, gone = last && i >= 8;
      if (i % 4 === 0 && !gone) { this.sample("kick", at, this.tune); this.duck(at, long); }
      if (i === 14 && bar % 4 === 1) this.sample("kick", at, this.tune);
      if (i % 8 === 4 && !gone) this.sample("clap", at, this.tune);
      if (gone && (i % 2 === 0 || i >= 12)) this.sample("tom", at, this.tune);
      if (i % 4 === 2) this.sample("open", at, this.tune);
      // the acid line: its filter opens and closes over eight bars
      if ((bar >= 4 || chased) && ACID[i] != null) {
        const open = 0.5 - 0.5 * Math.cos(2 * Math.PI * step / 128);
        this.note("sawtooth", hz(root + 12 + ACID[i]) * rate, at, long * (i % 4 === 3 ? 1.5 : 0.85), { level: i % 4 === 2 ? 0.1 : 0.075, cut: 340 + 1500 * open, q: 7 });
      }
      // the stabs, two saws a little out of tune
      if ((bar >= 8 || chased) && STABS[bar % 2].includes(i))
        this.note("sawtooth", chord.flatMap((n) => [hz(n) * 0.994 * rate, hz(n) * 1.007 * rate]), at, long * 1.1, { level: 0.034, cut: 2600, q: 1 });
      if (chased && bar % 4 >= 2) this.note("square", hz(chord[ARP[step % 8]] + 12) * rate, at, long * 0.6, { level: 0.028, cut: 3000 });
    }

    // Everything but the drums dips under each kick and swells back: the pump.
    duck(at, long) {
      const g = this.pump.gain;
      g.setTargetAtTime(0.4, at, 0.006);                  // (not all at once: that clicks)
      g.setTargetAtTime(1, at + 0.035, long * 0.85);
    }

    note(type, frequency, at, seconds, { level, cut, attack = 0.005, q = 2 }) {
      const g = this.gain(this.pump, 0), f = this.filter("lowpass", cut, g, q);
      for (const one of [].concat(frequency)) {             // (a chord: several, through one filter)
        const o = this.ctx.createOscillator();
        o.type = type; o.frequency.value = one;
        o.connect(f);
        o.start(at); o.stop(at + seconds * 1.6);
      }
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(level, at + attack);
      g.gain.setTargetAtTime(0, at + Math.max(attack, seconds * 0.5), seconds * 0.2);
      f.frequency.setValueAtTime(cut * 1.8, at);
      f.frequency.setTargetAtTime(cut * 0.6, at, seconds * 0.4);
    }
  }

  MR.chasesound = { recipes, GEARS, shift, BPM, CHORDS, MAX_AT_ONCE, AGAIN_AFTER, DEFAULT_VOLUME, ChaseSounds };
})();

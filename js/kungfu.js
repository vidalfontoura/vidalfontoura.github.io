"use strict";
// Kung fu, done properly: the neon fight's own repertoire for the art, over the engine's (fight.js, which
// stays as it is in the text version). Deep stances and open hands; the tiger's claw, the crane, the snake
// and the dragon's tail; blows that run into each other instead of going back on guard after every one.
// (The way the blows follow each other, and what the keys do, is for every art with a book of its own: book
// = { strings, strong, flurry, idle, arrows }, see also morearts.js.)
(function () {
  const F = MR.fight;
  const { stance, S_, A_, M, flow, ARTS, LOOKS, ART_POWER, ORDER_LABELS, Fighter, LiveFight, SWEEP_LOAD, CAT, _clamp } = F;
  const NAME = "Kung Fu";

  // --- the shapes. palm: 0 a fist, 1 an open hand, 2 the tiger's claw, 3 the crane's beak (see fightbody.js) ---
  const BACK = { fl: [50, 38], bl: [8, 58] };                 // the weight on the back leg
  const BOW = { fl: [56, 56], bl: [-39, 0] };                 // the bow stance: front knee bent, back leg straight
  const LOW = { fl: [70, 78], bl: [-48, 0] };                 // ... and a deeper one
  const GUARD = stance({ lean: 1, fa: [60, 50], ba: [26, 92], ...BACK, palm: 1 });
  const SINK = stance({ lean: 4, fa: [82, 32], ba: [6, 108], fl: [52, 44], bl: [10, 64], palm: 1 });
  const PARRY_1 = stance({ lean: -5, fa: [112, 42], ba: [44, 96], ...BACK, palm: 1 });
  const PARRY_2 = stance({ lean: -3, fa: [52, 92], ba: [106, 46], fl: [52, 42], bl: [9, 61], palm: 1 });
  const CREEP = stance({ lean: 26, fa: [64, 0], ba: [-112, 8], fl: [70, 0], bl: [70, 140], palm: 1 });   // the snake creeps down
  const CLOUD_1 = stance({ lean: -3, fa: [138, 38], ba: [14, 62], fl: [48, 34], bl: [4, 52], palm: 1 });    // hands like clouds
  const CLOUD_2 = stance({ lean: 5, fa: [24, 64], ba: [128, 42], fl: [54, 50], bl: [-22, 34], palm: 1 });
  const WHIP = stance({ lean: 1, fa: [88, 6], ba: [-98, 6], ...BOW, palm: 1 });                             // the single whip
  const TRAP = stance({ lean: 2, fa: [72, 68], ba: [66, 46], ...BACK, palm: 1 });
  const CHAIN_A = stance({ lean: 6, fa: [90, 0], ba: [46, 96], fl: [52, 44], bl: [-20, 30] });
  const CHAIN_B = stance({ lean: 8, fa: [46, 96], ba: [90, 0], fl: [52, 44], bl: [-20, 30] });
  const PALM = stance({ lean: 9, fa: [90, 0], ba: [-38, 112], ...BOW, palm: 1 });
  const REVERSE = stance({ lean: 11, fa: [-38, 112], ba: [90, 0], ...BOW });
  const TIGER_LOAD = stance({ lean: -6, fa: [-12, 128], ba: [-34, 124], ...BACK, palm: 2 });
  const TIGER = stance({ lean: 19, fa: [98, 8], ba: [70, 18], ...BOW, palm: 2 });
  const RAKE = stance({ lean: 25, fa: [48, 26], ba: [34, 34], ...BOW, palm: 2 });
  const COBRA = stance({ lean: -4, fa: [30, 122], ba: [72, 60], fl: [56, 52], bl: [12, 70], palm: 1 });
  const SNAKE = stance({ lean: 17, fa: [90, 0], ba: [-70, 20], ...LOW, palm: 1 });
  const CRANE_UP = stance({ lean: -2, fa: [124, 14], ba: [-122, 14], fl: [94, 112], bl: [0, 5], palm: 3 });
  const CRANE_KICK = stance({ lean: -18, fa: [104, 10], ba: [-126, 10], fl: [112, 0], bl: [1, 4], palm: 3 });
  const SNAP_UP = stance({ lean: -4, fa: [66, 62], ba: [18, 104], fl: [94, 116], bl: [-2, 8], palm: 1 });
  const SNAP = stance({ lean: -15, fa: [52, 74], ba: [-46, 44], fl: [104, 0], bl: [-3, 5], palm: 1 });
  const STAMP = stance({ lean: -16, fa: [72, 52], ba: [-40, 60], fl: [66, 0], bl: [4, 16], palm: 1 });
  const TURN = stance({ lean: 4, fa: [112, 22], ba: [96, 34], fl: [34, 62], bl: [2, 16], palm: 1 });
  const LOTUS_UP = stance({ lean: -16, fa: [98, 16], ba: [112, 12], fl: [138, 34], bl: [-3, 5], palm: 1 });
  const LOTUS = stance({ lean: -27, fa: [64, 14], ba: [-84, 14], fl: [116, 0], bl: [-5, 4], palm: 1 });
  const SPLIT_UP = stance({ lean: -7, fa: [186, 6], ba: [-24, 52], fl: [46, 32], bl: [2, 48], palm: 1 });   // an arm right over the top ...
  const SPLIT = stance({ lean: 15, fa: [92, 2], ba: [-84, 12], ...BOW, palm: 1 });                          // ... and down
  const DRAGON_LOAD = stance({ lean: -8, fa: [4, 128], ba: [-8, 130], fl: [54, 48], bl: [12, 68], palm: 1 });
  const DRAGON = stance({ lean: 15, fa: [90, 4], ba: [82, 6], ...LOW, palm: 1 });                            // both palms
  const TAIL = stance({ lean: 41, fa: [34, 8], ba: [-104, 8], fl: [72, 0], bl: [70, 140], palm: 1 });
  const LEAP = stance({ lean: 24, fa: [104, 4], ba: [88, 10], fl: [58, 88], bl: [-52, 34], palm: 2 });

  // --- the moves: a step on the way, and a blow. more: what the moment gets besides (swing: a trail;
  // named: called out; trip; push; flow: straight on into the next, the blow not held) ---
  const on = (pose, dx, steps, more = {}, how = {}) => ({ ...S_(pose, { dx, steps, tag: "attack", ...how }), more });
  const hit = (pose, limb, dx, steps, more = {}, how = {}) => ({ ...A_(pose, { dx, steps, hit: limb, ...how }), more });
  const strong = { power: true }, away = { face: -1 }, quick = { flow: true };

  const CHAIN = [on(TRAP, 0.02, 1), hit(CHAIN_A, "hand", 0.06, 2, quick), hit(CHAIN_B, "back", 0.1, 2, quick),
                 hit(CHAIN_A, "hand", 0.14, 2, quick), hit(CHAIN_B, "back", 0.18, 2)];
  const TIGER_CLAW = [on(TIGER_LOAD, 0, 2), hit(TIGER, "hand", 0.12, 2, { named: "Tiger claw!", ...quick }, strong), on(RAKE, 0.14, 2, { swing: "hand" })];
  const CRANE = [on(CRANE_UP, 0.02, 3), hit(CRANE_KICK, "foot", 0.06, 2, { named: "White crane!" }, strong)];
  const SNAP_SPLIT = [on(SNAP_UP, 0.02, 1), hit(SNAP, "foot", 0.05, 2, quick), on(SPLIT_UP, 0.08, 2, { swing: "hand" }), hit(SPLIT, "hand", 0.16, 2)];
  const DRAGON_TAIL = [on(CREEP, 0, 2), on(SWEEP_LOAD, 0.04, 2, { swing: "foot" }, away), hit(TAIL, "foot", 0.08, 2, { named: "Dragon's tail!", trip: true }, strong)];
  const LOTUS_KICK = [on(TURN, 0.04, 2, {}, away), on(LOTUS_UP, 0.06, 1, { swing: "foot" }), hit(LOTUS, "foot", 0.08, 2)];
  const SNAKE_BITE = [on(COBRA, 0, 2), hit(SNAKE, "hand", 0.12, 1, quick), hit(REVERSE, "back", 0.16, 2)];
  const WINDMILL = [on(SPLIT_UP, 0.18, 2, { swing: "hand" }), hit(SPLIT, "hand", 0.4, 2, quick), hit(REVERSE, "back", 0.44, 2)];
  const DRAGON_PALM = [on(DRAGON_LOAD, 0, 3), hit(DRAGON, "hand", 0.16, 2, { named: "Dragon palm!", push: true }, strong)];

  const art = ARTS.find((a) => a.name === NAME);
  Object.assign(art, {
    guard: GUARD, bounce: SINK, block: [PARRY_1, PARRY_2], dodge: CREEP,
    moves: [
      ["close", 3, CHAIN], ["close", 1.4, TIGER_CLAW], ["close", 1.3, CRANE], ["close", 1.8, SNAP_SPLIT],
      ["close", 1.2, DRAGON_TAIL], ["close", 1.6, LOTUS_KICK], ["close", 1.6, SNAKE_BITE], ["close", 0.8, DRAGON_PALM],
      ["mid", 1.6, WINDMILL],
      ["mid", 0.7, [S_(CLOUD_1, { dx: 0.06, steps: 3 }), S_(CLOUD_2, { dx: 0.14, steps: 3 }), S_(WHIP, { dx: 0.2, steps: 3 })]],
    ],
  });
  LOOKS[NAME].tempo = 1.2;                                     // quick
  ART_POWER[NAME] = 0.88;                                      // (as measured: it wins about half of its fights)

  // What each key does, one blow after another: press again in time and the next one follows.
  const STRINGS = {
    high_punch: [[hit(PALM, "hand", 0.06, 2)], [hit(REVERSE, "back", 0.08, 2)], [hit(CHAIN_A, "hand", 0.05, 1, quick), hit(CHAIN_B, "back", 0.08, 2)], [on(SPLIT_UP, 0.04, 2, { swing: "hand" }), hit(SPLIT, "hand", 0.12, 2)]],
    low_punch: [[hit(SNAKE, "hand", 0.08, 2)], [hit(REVERSE, "back", 0.08, 2)], [on(TIGER_LOAD, 0.02, 1), hit(TIGER, "hand", 0.1, 2, quick), on(RAKE, 0.12, 1, { swing: "hand" })]],
    high_kick: [[on(SNAP_UP, 0.02, 1), hit(SNAP, "foot", 0.05, 2)], LOTUS_KICK, [on(CRANE_UP, 0.02, 2), hit(CRANE_KICK, "foot", 0.06, 2)]],
    low_kick: [[hit(STAMP, "foot", 0.05, 2)], [on(SWEEP_LOAD, 0.04, 2, { swing: "foot" }, away), hit(TAIL, "foot", 0.08, 2, { trip: true })]],
  };
  const STRONG = { high_punch: TIGER_CLAW, low_punch: DRAGON_PALM, high_kick: CRANE, low_kick: DRAGON_TAIL };
  const STRING_WAITS = 9;                                      // steps before a string starts again from its first blow
  // The slow-motion combo: always the same dance, up to the two palms.
  const light = (seq) => seq.map((s) => ({ ...s, power: false, more: { ...s.more, named: undefined, trip: undefined } }));
  const FLURRY = [CHAIN, SNAP_SPLIT, light(DRAGON_TAIL), LOTUS_KICK, DRAGON_PALM];

  // --- how the fighter uses them -------------------------------------------------------------
  const was = {};
  const BOOK = {
    strings: STRINGS, strong: STRONG, flurry: FLURRY, presses: 0.5,
    // On guard, the hands never stop: clouds, the whip, a crane.
    idle: [[[CLOUD_1, 3], [CLOUD_2, 3]], [[CLOUD_2, 3], [WHIP, 4]], [[SINK, 3], [PARRY_1, 3]], [[CRANE_UP, 4], [CRANE_UP, 2]]],
  };
  art.book = BOOK;
  const kung_fu = (f) => Boolean(f.style && f.style.book);
  const instead = (name, f) => {
    was[name] = Fighter.prototype[name];
    Fighter.prototype[name] = function (...a) { return kung_fu(this) ? f.apply(this, a) : was[name].apply(this, a); };
  };

  // The engine's way of making key moments from a move, then what each moment gets besides.
  instead("from_art", function (seq, x, d, dist, how = {}) {
    const out = was.from_art.call(this, seq, x, d, dist, how);
    const held = seq.reduce((n, s) => n + (s.hit ? 2 : 1), 0);
    let i = out.length - 1 - held;                             // (a wind-up may come first)
    const drop = new Set();
    for (const s of seq) {
      const { flow: on_it_goes, ...more } = s.more || {};
      for (const k in more) if (more[k] !== undefined) out[i][k] = more[k];
      if (s.hit) { i++; if (on_it_goes) drop.add(out[i]); }
      i++;
    }
    return out.filter((m) => !drop.has(m));
  });

  instead("blow", function (height, kind, power, other) {
    const { strings: STRINGS, strong: STRONG } = this.style.book, key = height + "_" + kind, d = other.x > this.x ? 1 : -1;
    let x = this.x, dist = Math.abs(other.x - x), out = [], seq = STRONG[key];
    if (!power) {
      const s = this.string && this.string.key === key && this.clock - this.string.at < STRING_WAITS ? this.string.n + 1 : 0;
      seq = STRINGS[key][s % STRINGS[key].length];
      this.string = { key, n: s, at: this.clock };
    }
    if (dist < this.style.reach + 0.35) [out, x, dist] = this.close_in(x, d, dist);
    const moves = out.concat(this.from_art(seq, x, d, dist, { other, quick: !power, want: height }));
    for (const m of moves) if (m.hit) m.move = ORDER_LABELS[key];
    return moves;
  });

  instead("begin_rush", function () {
    was.begin_rush.call(this);
    this.rush = this.style.book.flurry.length;
  });
  instead("rush_step", function (other) {
    const FLURRY = this.style.book.flurry, d = other.x > this.x ? 1 : -1, last = this.rush === 1, seq = FLURRY[Math.max(0, FLURRY.length - this.rush)];
    const [out, x, dist] = this.close_in(this.x, d, Math.abs(other.x - this.x));
    this.rush -= 1;
    const moves = this.from_art(seq, x, d, dist, { other, quick: true });
    if (last) Object.assign(moves.filter((m) => m.hit).pop(), { power: true, finisher: true });
    return out.concat(last ? moves : moves.slice(0, -1));
  });

  instead("move_bounce", function (x, d) {
    return this.rng.choice(this.style.book.idle).map(([pose, steps]) => M(pose, { x, face: d, steps })).concat([this.g(x, d)]);
  });

  instead("move_arrow", function (way, blow, power, x, d, dist, other) {
    if (this.style.book.arrows) { const own = this.style.book.arrows.call(this, way, blow, power, x, d, dist, other); if (own) return own; }
    if (this.style.name !== NAME) return was.move_arrow.call(this, way, blow, power, x, d, dist, other);
    const end = (at) => M(this.style.guard, { x: at, face: d, steps: 2, tag: "ready" });
    const strike = (pose, to, want, more) => Object.assign(
      M(this.aim(pose, "hand", to, d, other, { want }), { x: to, face: d, steps: 2, hit: "hand", tag: "attack", power, curve: "in" }), more);
    const go = (pose, at, steps, face = d) => M(pose, { x: at, face, steps, tag: "attack" });
    const which = way + "," + blow;
    if (which === "forward,high_punch") {                      // a leap, both claws out
      const to = this.reach_to(LEAP, "fa2", x, d, other, "head", { most: 0.42 });
      const pounce = strike(LEAP, to, "high", { named: "Leaping tiger!", move: "Superman punch", arc: 0.1 });
      return [go(TIGER_LOAD, x, 1), pounce, Object.assign(go(RAKE, to, 1), { swing: "hand" }), end(to)];
    }
    if (which === "back,low_punch") {                          // both palms into the chest
      const to = this.reach_to(DRAGON, "fa2", x, d, other, "shoulder", { most: 0.16, back: 0.05 });
      return [go(DRAGON_LOAD, x, 2), strike(DRAGON, to, "chest", { named: "Dragon palm!", move: "Palm strike", push: true }), go(DRAGON, to, 1), end(to)];
    }
    if (which === "back,high_punch") {                         // turned right round, the arm coming down like an axe
      const to = this.reach_to(SPLIT, "fa2", x, d, other, "head", { most: 0.24 });
      const round = Object.assign(go(TURN, x + (to - x) * 0.5, 2, -d), { swing: "hand" });
      return [round, strike(SPLIT, to, "high", { named: "Splitting palm!", move: "Spinning backfist" }), go(SPLIT, to, 1), end(to)];
    }
    return was.move_arrow.call(this, way, blow, power, x, d, dist, other);
  });

  // The blow is out and only the way back on guard is left: with another to come (the player's next key, or
  // the computer pressing on) it goes straight into it from where the hands are.
  instead("tick", function (how = {}) {
    const { dt = 1 } = how;
    this.clock = (this.clock || 0) + dt;
    const reached = was.tick.call(this, how), next = this.plan[0];
    if (this.rushing || !next || this.plan.length !== 1 || next.pose !== this.style.guard || next.at !== "ground" || !this.cur.tag) return reached;
    if (this.cur.tag !== "attack" || this.cur.at !== "ground" || this.hp <= 0) return reached;
    const pressed = this.orders.length > 0;
    if (reached && !pressed) this.presses_on = this.rng.random() < this.style.book.presses && (this.linked = (this.linked || 0) + 1) < 3;
    if (reached && !this.presses_on) this.linked = 0;
    if (pressed || (this.presses_on && this.wants)) {
      const [, [x], pose, face] = this.now();
      this.cur = M(pose, { x, face, tag: "attack" });
      this.plan = []; this.s = 0; this.presses_on = false;
    }
    return reached;
  });
  // (wants: the computer is at this one's controls, and the other is near)
  const step = LiveFight.prototype.step;
  LiveFight.prototype.step = function (dt) {
    const [a, b] = this.fighters;
    for (const [me, other] of [[a, b], [b, a]]) {
      me.wants = !this.is_player(me) && !this.passive(me) && !this.over && other.doing !== "down" && Math.abs(me.x - other.x) < me.style.reach;
    }
    return step.call(this, dt);
  };

  MR.kungfu = { art, STRINGS, STRONG, FLURRY, GUARD, SINK, CLOUD_1, CLOUD_2, WHIP, CREEP, TIGER, CRANE_UP, CRANE_KICK, LOTUS, TAIL, DRAGON, SPLIT_UP, SNAKE };
})();

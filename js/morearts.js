"use strict";
// Two more arts for the neon fight, over the engine's ten (fight.js): aikido, which waits for the blow and
// turns it into a throw, and monkey kung fu, low, quick and never still. Both use the book of strings and
// the flowing blows of kungfu.js.
(function () {
  const F = MR.fight, C = MR.costumes;
  const { stance, S_, A_, M, art, flow, ARTS, ART_NAMES, LOOKS, ART_POWER, ART_AGGRESSION, RUSH_NAMES, LiveFight, GRAB, COIL, TUMBLE, FALLEN, HIT_HEAD,
    CAT, SWEEP_LOAD, HEAVE, GROUND, DAMAGE, HEALTH, HIT_STOP, _clamp } = F;
  const on = (pose, dx, steps, more = {}, how = {}) => ({ ...S_(pose, { dx, steps, tag: "attack", ...how }), more });
  const hit = (pose, limb, dx, steps, more = {}, how = {}) => ({ ...A_(pose, { dx, steps, hit: limb, ...how }), more });
  const strong = { power: true }, away = { face: -1 }, quick = { flow: true };
  const light = (seq) => seq.map((s) => ({ ...s, power: false, more: { ...s.more, named: undefined, trip: undefined } }));

  // --- aikido: upright, half turned, open hands -----------------------------------------------
  const HANMI = { fl: [30, 26], bl: [-28, 12] }, STEP = { fl: [48, 46], bl: [-40, 4] };
  const A_GUARD = stance({ lean: 2, fa: [62, 34], ba: [34, 58], ...HANMI, palm: 1 });
  const A_SOFT = stance({ lean: 1, fa: [54, 46], ba: [40, 50], fl: [28, 22], bl: [-24, 12], palm: 1 });
  const A_LOW = stance({ lean: 5, fa: [40, 30], ba: [26, 46], fl: [38, 42], bl: [-30, 14], palm: 1 });
  const A_MEET = stance({ lean: -2, fa: [112, 30], ba: [78, 48], ...HANMI, palm: 1 });                 // the hands meet the blow
  const A_LEAD = stance({ lean: 6, fa: [84, 18], ba: [64, 30], ...STEP, palm: 1 });                    // ... and lead it on
  const A_TURN = stance({ lean: 3, fa: [98, 12], ba: [88, 20], fl: [24, 40], bl: [-6, 22], palm: 1 });
  const A_RAISE = stance({ lean: -5, fa: [168, 14], ba: [150, 24], fl: [34, 30], bl: [-24, 10], palm: 1 });
  const A_SHOMEN = stance({ lean: 12, fa: [86, 4], ba: [44, 38], ...STEP, palm: 1 });                  // the hand comes down like a sword
  const A_YOKO_UP = stance({ lean: -2, fa: [140, 52], ba: [24, 60], fl: [34, 30], bl: [-26, 10], palm: 1 });
  const A_YOKO = stance({ lean: 11, fa: [96, 2], ba: [30, 70], ...STEP, palm: 1 });
  const A_TSUKI = stance({ lean: 12, fa: [90, 0], ba: [6, 112], ...STEP });
  const A_PALM = stance({ lean: 12, fa: [102, 10], ba: [60, 50], ...STEP, palm: 1 });
  const A_KNEEL = stance({ lean: 34, fa: [34, 8], ba: [22, 16], fl: [84, 96], bl: [-6, 112], palm: 1 });   // down with it, on one knee
  const A_IRIMI = stance({ lean: 17, fa: [104, 6], ba: [-50, 30], fl: [58, 56], bl: [-46, 0], palm: 1 });   // straight in, the arm under the chin
  const A_DOWN = stance({ lean: 27, fa: [52, 4], ba: [-30, 40], fl: [60, 62], bl: [-46, 0], palm: 1 });
  const A_FRONT_UP = stance({ lean: -4, fa: [60, 52], ba: [36, 70], fl: [92, 106], bl: [-4, 8], palm: 1 });
  const A_FRONT = stance({ lean: -12, fa: [56, 56], ba: [20, 70], fl: [96, 0], bl: [-5, 8], palm: 1 });
  const A_SWEEP = stance({ lean: 28, fa: [40, 14], ba: [-40, 30], fl: [74, 0], bl: [66, 132], palm: 1 });

  const SHOMEN = [on(A_RAISE, 0.02, 2), hit(A_SHOMEN, "hand", 0.1, 2)];
  const YOKOMEN = [on(A_YOKO_UP, 0.03, 2, { swing: "hand" }), hit(A_YOKO, "hand", 0.1, 2)];
  const TSUKI = [hit(A_TSUKI, "hand", 0.1, 2)];
  const ATEMI = [hit(A_PALM, "hand", 0.06, 1, quick), hit(A_TSUKI, "hand", 0.12, 2)];
  const TURNING = [on(A_TURN, 0.06, 2, { swing: "hand" }, away), hit(A_SHOMEN, "hand", 0.12, 2, { named: "Turning sword hand!" }, strong)];
  const FRONT = [on(A_FRONT_UP, 0.02, 1), hit(A_FRONT, "foot", 0.05, 2)];
  const ANKLES = [on(SWEEP_LOAD, 0.04, 2, { swing: "foot" }, away), hit(A_SWEEP, "foot", 0.08, 2, { trip: true })];
  const ENTER = [on(A_LEAD, 0.12, 2), on(GRAB, 0.3, 2, {}, { grab: true })];
  const HEAVEN = [on(A_LOW, 0, 2), hit(A_PALM, "hand", 0.16, 2, { named: "Heaven and earth!", push: true }, strong)];

  // --- monkey kung fu: down on bent legs, hands hanging, hooked or scratching ---------------------
  const M_LEGS = { fl: [72, 96], bl: [-8, 84] };
  const M_GUARD = stance({ lean: 20, fa: [72, 78], ba: [24, 96], ...M_LEGS, palm: 3 });
  const M_BOB = stance({ lean: 15, fa: [96, 88], ba: [40, 70], fl: [62, 78], bl: [-12, 66], palm: 3 });
  const M_SCRATCH = stance({ lean: 18, fa: [30, 20], ba: [150, 128], fl: [66, 88], bl: [-6, 78], palm: 3 });
  const M_PEEK = stance({ lean: 12, fa: [128, 112], ba: [-40, 40], fl: [70, 92], bl: [-4, 78], palm: 1 });        // who is there?
  const M_SWAT_1 = stance({ lean: 14, fa: [136, 62], ba: [30, 100], ...M_LEGS, palm: 1 });
  const M_SWAT_2 = stance({ lean: 20, fa: [60, 84], ba: [120, 70], ...M_LEGS, palm: 1 });
  const M_SLAP_1 = stance({ lean: 18, fa: [92, 4], ba: [30, 100], fl: [74, 84], bl: [-28, 46], palm: 1 });
  const M_SLAP_2 = stance({ lean: 20, fa: [32, 104], ba: [92, 4], fl: [74, 84], bl: [-28, 46], palm: 1 });
  const M_PLUCK = stance({ lean: 34, fa: [74, 0], ba: [-60, 40], fl: [84, 98], bl: [-34, 50], palm: 3 });
  const M_HOIST = stance({ lean: 6, fa: [116, 60], ba: [-70, 40], fl: [44, 50], bl: [-20, 40], palm: 3 });
  const M_FLICK = stance({ lean: 18, fa: [104, 2], ba: [-70, 70], fl: [70, 80], bl: [-26, 48], palm: 3 });
  const M_COIL = stance({ lean: 42, fa: [40, 60], ba: [20, 80], fl: [100, 146], bl: [60, 142], palm: 3 });
  const M_POUNCE = stance({ lean: 28, fa: [104, 6], ba: [94, 12], fl: [70, 120], bl: [-30, 70], palm: 2 });
  const M_HAND = stance({ lean: 78, fa: [12, 4], ba: [-12, 10], fl: [168, 0], bl: [112, 60], palm: 1 });         // up on the hands, a foot comes over
  const M_KICK_UP = stance({ lean: 8, fa: [60, 80], ba: [-30, 70], fl: [96, 120], bl: [20, 82], palm: 3 });
  const M_KICK = stance({ lean: -14, fa: [48, 80], ba: [-60, 50], fl: [98, 0], bl: [14, 60], palm: 3 });
  const M_TAIL = stance({ lean: 46, fa: [26, 10], ba: [-80, 10], fl: [76, 0], bl: [72, 142], palm: 1 });
  const M_BLOCK_1 = stance({ lean: 8, fa: [124, 88], ba: [104, 96], ...M_LEGS, palm: 3 });
  const M_BLOCK_2 = stance({ lean: 14, fa: [108, 104], ba: [124, 84], ...M_LEGS, palm: 3 });
  const M_SHRINK = stance({ lean: 56, fa: [70, 110], ba: [50, 120], fl: [104, 148], bl: [74, 146], palm: 3 });

  const SLAPS = [on(M_SWAT_1, 0.02, 1), hit(M_SLAP_1, "hand", 0.06, 1, quick), hit(M_SLAP_2, "back", 0.1, 1, quick), hit(M_SLAP_1, "hand", 0.14, 1, quick), hit(M_SLAP_2, "back", 0.17, 2)];
  const PEACH = [on(M_SHRINK, 0.06, 2), hit(M_PLUCK, "hand", 0.16, 2, { named: "Monkey steals the peach!", ...quick }, strong), on(M_HOIST, 0.16, 2, { swing: "hand" })];
  const POUNCE = [on(M_COIL, 0, 2), hit(M_POUNCE, "hand", 0.2, 3, { named: "Monkey pounce!" }, { ...strong, arc: 0.05 })];
  const HANDSTAND = [on(M_COIL, 0.02, 2), hit(M_HAND, "foot", 0.1, 3, { named: "Upside down!", swing: "foot" }, strong)];
  const FLICKS = [hit(M_FLICK, "hand", 0.08, 1, quick), on(M_SWAT_2, 0.1, 1), hit(M_SLAP_2, "back", 0.14, 2)];
  const M_KICKS = [on(M_KICK_UP, 0.02, 1), hit(M_KICK, "foot", 0.06, 2)];
  const M_SWEEPS = [on(SWEEP_LOAD, 0.04, 2, { swing: "foot" }, away), hit(M_TAIL, "foot", 0.08, 2, { trip: true })];
  const ROLL_IN = [S_(COIL, { dx: 0.34, steps: 5, tag: "evade", flip: 360, arc: 0.04 }), hit(M_PLUCK, "hand", 0.4, 2)];
  const ROLL_OUT = [S_(CAT, { dx: -0.3, steps: 6, tag: "evade", flip: -360, arc: 0.12 })];

  // --- both, for the engine --------------------------------------------------------------------
  const arts = [
    art("Aikido", A_GUARD, A_SOFT, [A_MEET, A_LEAD], A_TURN, { aggr: 1, acro: 0.2, react: 0.92 }, [
      ["close", 2, SHOMEN], ["close", 1.6, YOKOMEN], ["close", 1.4, ATEMI], ["close", 1.2, TURNING], ["close", 1.1, FRONT], ["close", 0.8, ANKLES], ["close", 1, HEAVEN], ["close", 2.6, ENTER],
      ["mid", 1.4, ENTER], ["mid", 1.2, [S_(A_SOFT, { dx: 0.08, steps: 4 }), S_(A_GUARD, { dx: 0.14, steps: 5 })]],
    ], { jumps: false }),
    art("Monkey Kung Fu", M_GUARD, M_BOB, [M_BLOCK_1, M_BLOCK_2], M_SHRINK, { aggr: 1.15, acro: 2, react: 0.5 }, [
      ["close", 2.2, SLAPS], ["close", 1.6, PEACH], ["close", 1.2, HANDSTAND], ["close", 1.6, FLICKS], ["close", 1.4, M_KICKS], ["close", 1, M_SWEEPS], ["close", 0.9, ROLL_OUT],
      ["mid", 2, ROLL_IN], ["mid", 1.4, POUNCE], ["mid", 0.8, [S_(M_PEEK, { dx: 0, steps: 7 })]],
    ]),
  ];
  Object.assign(arts[0], { throws: true, book: {
    strings: { high_punch: [SHOMEN, TSUKI, YOKOMEN], low_punch: [TSUKI, ATEMI], high_kick: [FRONT], low_kick: [ANKLES] },
    strong: { high_punch: TURNING, low_punch: HEAVEN, high_kick: [on(A_FRONT_UP, 0.02, 2), hit(A_FRONT, "foot", 0.08, 2, { push: true }, strong)], low_kick: ANKLES },
    flurry: [light(SHOMEN), light(TURNING), ATEMI, YOKOMEN, HEAVEN], presses: 0.25,
    idle: [[[A_SOFT, 4], [A_GUARD, 3]], [[A_LOW, 4], [A_SOFT, 3]], [[A_MEET, 4]]],
    arrows(way, blow, power, x, d, dist, other) {
      if (way === "back" && blow === "low_punch") return flow(this.from_art(HEAVEN, x, d, dist, { other, quick: true, want: "chest" }).map((m) => (m.hit ? Object.assign(m, { move: "Palm strike" }) : m)));
      return null;
    },
  } });
  Object.assign(arts[1], { book: {
    strings: { high_punch: [[hit(M_SLAP_1, "hand", 0.06, 1)], [hit(M_SLAP_2, "back", 0.08, 1)], FLICKS, SLAPS], low_punch: [[hit(M_PLUCK, "hand", 0.1, 2)], FLICKS], high_kick: [M_KICKS, [on(M_COIL, 0.02, 1), hit(M_HAND, "foot", 0.1, 2)]], low_kick: [M_SWEEPS] },
    strong: { high_punch: POUNCE, low_punch: PEACH, high_kick: HANDSTAND, low_kick: M_SWEEPS.map((s) => (s.hit ? { ...s, power: true, more: { ...s.more, named: "Monkey's tail!" } } : s)) },
    flurry: [SLAPS, M_KICKS, light(M_SWEEPS), light(HANDSTAND), SLAPS, PEACH], presses: 0.35,
    idle: [[[M_BOB, 2], [M_GUARD, 2], [M_BOB, 2]], [[M_SCRATCH, 3], [M_BOB, 2], [M_SCRATCH, 2]], [[M_PEEK, 3], [M_PEEK, 4]], [[M_SHRINK, 2], [M_BOB, 2]]],
  } });
  ARTS.push(...arts); ART_NAMES.push(...arts.map((a) => a.name));
  Object.assign(LOOKS, { "Aikido": { height: 1.0, build: 1.0, tempo: 1.1 }, "Monkey Kung Fu": { height: 0.94, build: 0.98, tempo: 1.16 } });
  Object.assign(ART_POWER, { "Aikido": 0.92, "Monkey Kung Fu": 0.64 });
  Object.assign(ART_AGGRESSION, { "Aikido": arts[0].temper.aggr, "Monkey Kung Fu": arts[1].temper.aggr });
  Object.assign(RUSH_NAMES, { "Aikido": "Ten Thousand Circles", "Monkey Kung Fu": "Havoc in Heaven" });

  // --- what they wear -----------------------------------------------------------------------------
  const wear = (name, hair, list, colours) => ({ name, hair, hat: null, wear: list, colours: Object.fromEntries(C.ROLES.map((r, i) => [r, colours[i]])) });
  C.OUTFITS["Aikido"] = [
    wear("Dojo", "short", ["hakama"], ["skin_light", "hair_black", "white", true, "black", null, "white"]),
    wear("Founder", "bald", ["hakama"], ["skin_light", "hair_grey", "white", true, "indigo", null, "white"]),
    wear("Night class", "ponytail", ["hakama", "wraps"], ["skin_tan", "hair_brown", "black", true, "indigo", null, "white"]),
  ];
  C.OUTFITS["Monkey Kung Fu"] = [
    wear("Monkey king", "wild", ["sash", "circlet", "tiger", "sleeves", "monkeytail"], ["skin_tan", "hair_brown", "gold", true, "red", null, "red"]),
    wear("Wild one", "wild", ["tiger", "fur", "beads", "monkeytail"], ["skin_tan", "hair_red", null, false, "brown", null, "straw"]),
    wear("Street", "bun", ["sash", "wraps"], ["skin_brown", "hair_black", "red", false, "black", null, "white"]),
  ];

  // --- aikido's throws --------------------------------------------------------------------------------
  // me has hold of other: one of three ways to send it to the floor, with its own force.
  const THROWS = [
    { name: "Irimi nage!", mine: (x, d) => [M(A_IRIMI, { x: x + d * 0.06, face: d, steps: 2, tag: "attack" }), M(A_DOWN, { x: x + d * 0.08, face: d, steps: 3, tag: "attack" })],
      // the head stops, the feet go on: flat on the back where it stood
      theirs: (x, d, o) => [M(HIT_HEAD, { x: o + d * 0.03, at: "air", y: GROUND - 0.5, face: -d, spin: -35, steps: 2, tag: "down", curve: "out" }), { ...M(FALLEN, { x: o + d * 0.16, face: -d, spin: -90, steps: 3, tag: "down", curve: "in" }), slam: true }] },
    { name: "Kote gaeshi!", mine: (x, d) => [M(A_TURN, { x, face: d, steps: 2, tag: "attack" }), M(A_KNEEL, { x, face: d, steps: 4, tag: "attack" })],
      // the wrist turns, and the rest has to follow: a whole somersault
      theirs: (x, d, o) => [M(TUMBLE, { x: o + d * 0.08, at: "air", y: GROUND - 0.78, face: -d, spin: 150, steps: 3, tag: "down", curve: "out" }), { ...M(FALLEN, { x: o + d * 0.24, face: -d, spin: -90, flip: 360, steps: 3, tag: "down", curve: "in" }), slam: true }] },
    { name: "Shiho nage!", over: true, mine: (x, d) => [M(HEAVE, { x, face: d, steps: 2, tag: "attack" }), M(A_KNEEL, { x: x - d * 0.02, face: -d, steps: 3, tag: "attack" })] },
  ];
  function send_down(fight, me, other, power, called) {
    const x = _clamp(me.x), d = other.x > x ? 1 : -1, o = _clamp(other.x);
    const behind = Math.abs(_clamp(x - d * 0.42) - x) > 0.3, ahead = Math.abs(_clamp(o + d * 0.24) - o) > 0.2;
    const t = me.rng.choice(THROWS.filter((t) => (t.over ? behind : ahead || !behind)));
    me.plan = flow([...t.mine(x, d), M(me.style.guard, { x: t.over ? x : t.mine(x, d).pop().x, face: t.over ? -d : d, steps: 4 })]);
    me.s = 0;
    const damage = F_round(power * (ART_POWER[me.style.name] ?? 1));
    other.hp -= damage;
    if (fight.training != null) { if (fight.is_player(me)) fight.record("Throw", "hit", { damage }); other.hp = HEALTH; }
    const [sx, sy] = other.points().shoulder;
    fight.fx.sparks(sx, sy, 8, 0.04, "white"); fight.fx.ring(sx, sy, me === fight.fighters[0] ? "fighterA" : "fighterB", { growth: 0.1, life: 3 });
    fight.impact(HIT_STOP.hit);
    fight.slow = Math.max(fight.slow, 1.8);
    fight._caption(me, called ? called : t.name, 14);
    me.focus = Math.min(1, me.focus + 0.14); other.focus = Math.min(1, other.focus + 0.09);
    if (other.rushing) { other.rush = 0; other.rushing = false; }
    const out = other.hp <= 0;
    if (out) other.hp = 0;
    if (t.over) other.thrown(x, d, { out });
    else {
      const path = t.theirs(x, d, o), land = path[path.length - 1].x, flat = (steps) => M(FALLEN, { x: land, face: -d, spin: -90, steps, tag: "down" });
      path.push(M(FALLEN, { x: _clamp(land + d * 0.03), face: -d, spin: -90, arc: 0.04, steps: 2, tag: "down" }));
      other.interrupt(flow(out ? path.concat([flat(60)]) : path.concat([flat(7), M(COIL, { x: land, face: -d, arc: 0.15, steps: 4, tag: "down" }), M(other.style.guard, { x: land, face: -d, steps: 3 })])));
    }
    if (out) fight.end_round(me, "K.O.");
  }
  const F_round = MR.py.round;

  const { grab, counter } = LiveFight.prototype;
  LiveFight.prototype.grab = function (me, other) {
    if (!(me.style && me.style.throws)) return grab.call(this, me, other);
    if (this.over) return;
    if (this.unseen(other)) { this.record("Throw", "done"); return; }
    const moving = other.plan.length ? other.plan[0] : other.cur;
    if (Math.abs(other.x - me.x) > 0.36 || moving.at !== "ground" || moving.arc > 0.05 || moving.flip || ["dodge", "evade", "down"].includes(other.doing)) return;
    send_down(this, me, other, DAMAGE.power * 1.2);
  };
  // me has just blocked other's blow. In aikido the block is the beginning of the throw: one that was made in
  // time (not held up and waited behind) takes the arm that struck and goes round with it.
  LiveFight.prototype.counter = function (me, other) {
    if (!(me.style && me.style.throws)) return counter.call(this, me, other);
    const mine = this.is_player(me), moving = other.plan.length ? other.plan[0] : other.cur;
    if (this.over || this.passive(me) || other.hp <= 0 || Math.abs(other.x - me.x) > 0.6 || moving.at !== "ground" || moving.arc > 0.05 || other.cur.wall_attack) return;
    if (me.rng.random() > (mine ? 0.6 : 0.5 * me.style.temper.react)) return;
    if (Math.abs(other.x - me.x) > 0.3) other.shove((me.x - other.x) * 0.4);                            // (drawn in)
    send_down(this, me, other, DAMAGE.power);
  };

  MR.morearts = { arts, THROWS, send_down, A_GUARD, A_MEET, A_IRIMI, A_KNEEL, A_SHOMEN, A_RAISE, M_GUARD, M_SCRATCH, M_PEEK, M_HAND, M_POUNCE, M_PLUCK, M_SLAP_1 };
})();

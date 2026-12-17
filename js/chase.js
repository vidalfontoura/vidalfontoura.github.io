"use strict";
// Mona Lisa Overdrive, the chase (chase.py up to KEYS): the game itself, with no screen.
// A motorbike with a passenger carrying a package to the highway's exit; traffic, chasers,
// ramps, barriers, barrels, the passenger's kicks, shots, bombs, oil and EMP.
// x: lanes from the left edge of the road (0 .. LANES); y: road units along it.
(function () {
  const { py, R } = MR;
  const hypot = py.hypot;

  const LANES = 5;          // (a stage may have more: lanes; each game keeps its own count, g.lanes)
  const SPEED_MIN = 8.0, SPEED_MAX = 20.0, SPEED_START = 12.0;
  const SPEED_STEP = 2.5;
  const ACCEL = 7.0;
  const STEER = 5.6;       // the fastest the bike goes across, lanes a second; it eases in and out of it
  const NUDGE = 0.5;
  const HEALTH = 5;
  // Points are for getting on: a point for each road unit never ridden before, and no more points of
  // any kind after this many seconds without one (riding up and down would be worth any amount).
  const SLACK = 25.0, SLACK_BACK = 0.15;     // (and what each new road unit gives back)
  const EASE = 20.0;
  const FORGIVE = [0.07, 0.2];
  const FOCUS_TIME = 6.0;
  const GAINS = { near: 0.08, jump: 0.12, shard: 0.15, takedown: 0.25, kick: 0.05 };
  const SHOT_COST = 0.05;
  const FAST_SHOT = { cost: 0.15, reload: 0.6 };      // at full speed a shot takes more of the bar, and a moment (seconds) to the next
  const SHOT_SPEED = 30.0;
  const SHOT_RANGE = 22.0;

  const SLOW = 0.32;
  const NEAR = 0.28;
  const KICK_REACH = 0.75;
  const KICK_COOLDOWN = 0.5;
  const INVULNERABLE = 1.6;
  const KMH = 9;

  const RAMP_ANGLE = 1.4;
  const RAMP_MIDDLE = 0.42;
  const AIR = [0.55, 0.045];
  const BLAST = 1.3;
  const AMMO = { bomb: 3, oil: 2, emp: 1 };
  const AMMO_MAX = { bomb: 6, oil: 4, emp: 2 };
  const CRATE = { bomb: 2, oil: 1, emp: 1 };
  const BOMB_FUSE = 1.2, BOMB_ARM = 0.25;
  const OIL_TIME = 9.0;
  const EMP_REACH = 9.0;
  const EMP_STUN = 2.6;
  const DRIFT = 0.025;

  // Sizes, in lanes across and road units long.
  const SIZES = { bike: [0.26, 1.0], car: [0.56, 1.45], truck: [0.7, 3.2],
                  police: [0.58, 1.5], federal: [0.6, 1.6], rogue: [0.6, 1.6],
                  ramp: [0.62, 1.1], barrier: [0.92, 0.5], barrel: [0.3, 0.42], shard: [0.34, 0.5],
                  repair: [0.36, 0.5], crate: [0.4, 0.5], bomb: [0.3, 0.36], oil: [0.8, 1.4],
                  carrier: [0.74, 4.4] };
  // The browser version's road is wider: lanes are ROAD times as wide as the Python's, with
  // everything on them as big as it was, so it is that much narrower in lanes (more room).
  const ROAD = 1.4;
  // (Only the vehicles and what hurts: pickups, ramps, bombs and oil keep their widths in lanes,
  // so they are bigger targets on the wider road.)
  for (const k of ["bike", "car", "truck", "police", "federal", "rogue", "carrier", "barrier", "barrel"])
    SIZES[k] = [SIZES[k][0] / ROAD, SIZES[k][1]];
  SIZES.bomb = [0.6, 0.36];
  SIZES.ghost = SIZES.rogue.slice();
  SIZES.predator = [0.6, 1.2];
  SIZES.leap = [0.95, 1.8];

  // (the browser version's own) A second road: a bridge running beside the highway, GAP lanes off to
  // its right and up in the air; now and then a jump ramp at the edge of the road launches the bike
  // across to the other one. Each road has its own traffic; chasers can't follow you across.
  const GAP = 4;
  const LEAP = { every: [150, 240], air: 1.3, first: 110 };
  // Overpasses: a road crossing over the highway; a ramp under it in the middle lane lifts the bike
  // up onto it, turning left or right in the air: a new road, in a new direction.
  // (seen: how far ahead one is first there; onto: how far along the new road the bike lands;
  // clear: the new road stays up, and free of jump ramps, this far)
  const OVERPASS = { every: [260, 380], first: 230, ahead: 19, seen: 130, onto: 12, clear: 100 };
  // Ramp trucks: long lorries with a ramp down at the back, to ride up, along the roof and off the
  // front. h: their length; ramp: how much of it the ramp is; roof: how high (world units); cab: the
  // front end, which the bike leaves the roof before.
  const BIG = { h: 8.6, ramp: 3.0, roof: 1.37, cab: 1.2, every: [100, 170], first: 60 };
  // The underground stages: every lane is a track, with trains on some of them and always two or
  // more left empty. car: how long one carriage is; a train with a ramp down at its back can be ridden.
  const TRAIN = { car: 5.2, ahead: 72, ramp_cars: 2 };
  SIZES.train = [0.84, TRAIN.car * 3];
  SIZES.lift = [1.1, 1.8];      // a bomb goes off for anything passing near it, not only right over it

  // The browser version's road: straights and curves, one after another (the Python's winds all
  // the time). A curve turns the road by a share of a lane per unit, easing in and out; the next
  // one tends to turn it back, so the road keeps heading for the horizon.
  const COURSE_STEP = 0.5;
  function course(seed, length, bends) {
    const bends_at = typeof bends === "function" ? bends : () => bends;
    const rng = new R.Random(seed);
    const n = Math.ceil(length / COURSE_STEP) + 2;
    const off = new Float32Array(n);
    let y = 0, heading = 0, x = 0, i = 0;
    const segs = [[45, 0, 0]];                          // [length, curvature at its height, curve?]: a straight start
    while (y < length) {
      const dir = heading > 0.06 ? -1 : heading < -0.06 ? 1 : (rng.random() < 0.5 ? -1 : 1);
      const len = rng.uniform(16, 38);
      const turn = dir * rng.uniform(0.14, 0.3) * bends_at(y) / 1.1 + (Math.abs(heading) > 0.06 ? -heading * 0.5 : 0);
      segs.push([len, (turn * Math.PI) / (2 * len), 1]);
      segs.push([rng.random() < 0.25 ? rng.uniform(4, 10) : rng.uniform(25, 75), 0, 0]);   // sometimes an S-bend
      y += len + segs[segs.length - 1][0];
      heading += turn;
    }
    heading = 0;
    let seg = 0, into = 0;
    for (i = 0; i < n; i++) {
      off[i] = x;
      while (seg < segs.length - 1 && into >= segs[seg][0]) { into -= segs[seg][0]; seg++; }
      const [len, k] = segs[seg];
      const c = k * Math.sin((Math.PI * Math.min(into, len)) / len);   // eased in and out
      heading += c * COURSE_STEP;
      x += heading * COURSE_STEP;
      into += COURSE_STEP;
    }
    return off;
  }
  const CARRIER_WAIT = 6.0;
  const OBSTACLES = ["ramp", "leap", "lift", "barrier", "barrel", "shard", "repair", "crate", "bomb", "oil"];
  const PICKUPS = ["shard", "repair", "crate"];
  const MINE = ["bomb", "oil"];
  const GUNS = { federal: { speed: 15.0, every: [2.6, 4.0], burst: 3, gap: 0.22, aim: 0.55, kind: "bullet", reach: 10.0 },
                 rogue: { speed: 10.0, every: [3.0, 4.2], burst: 1, gap: 0.0, aim: 0.7, kind: "round", reach: 12.0 } };
  const LANE_LONG = 2.0;

  const HUNTERS = ["police", "federal", "rogue"];
  const HUNTER = {
    police: { hp: 1, catch: 6.0, steer: 1.6, lunge: 4.0, warn: 0.5, beside: [0.5, 1.1], kick: 4.5, name: "POLICE" },
    federal: { hp: 2, catch: 7.5, steer: 2.0, lunge: 4.8, warn: 0.38, beside: [0.3, 0.8], kick: 3.5, name: "BLACK CAR" },
    rogue: { hp: 4, catch: 12.0, steer: 3.4, lunge: 6.8, warn: 0.2, beside: [0.15, 0.4], kick: 1.2, name: "THE WHITE CAR" },
    // (the browser version's own) the white car's ghosts: phantom copies of it that split off and hunt
    // the bike, passing through everything else; a ram from one hurts; the EMP or a shot dispels it.
    ghost: { hp: 1, catch: 10.0, steer: 3.0, lunge: 6.0, warn: 0.3, beside: [0.2, 0.55], kick: 0, name: "A GHOST" },
  };
  const GHOST = { every: [6.0, 9.0], life: 7.0, at_once: 2 };

  const STAGES = [
    { name: "The overpass", bends: 1.1, length: 900, traffic: 6, police: 2, federal: 1, rogue: false, every: 10.0,
      oncoming: 0, trucks: 0.15, obstacles: [70, 110], walls: false, blurb: "Get the package to the exit." },
    { name: "The subway", under: true, bends: 0.35, length: 700, traffic: 6, police: 1, federal: 0, rogue: false, every: 11.0,
      oncoming: 0, trucks: 0.15, obstacles: [60, 95], walls: false, blurb: "Trains! A green light: that track is empty.",
      trains: { gap: [16, 28], against: 0.25, parked: 0.2, ramp: 0.45, most: 3 } },
    { name: "The interchange", bends: 1.3, length: 1100, traffic: 7, police: 3, federal: 1, rogue: true, every: 7.5,
      oncoming: 0, trucks: 0.25, obstacles: [55, 90], walls: false, blurb: "More of them now." },
    { name: "The express line", under: true, bends: 0.35, length: 800, traffic: 7, police: 2, federal: 1, rogue: false, every: 8.5,
      oncoming: 0, trucks: 0.2, obstacles: [50, 80], walls: false, blurb: "Faster trains, and more of them coming at you.",
      trains: { gap: [11, 20], against: 0.45, parked: 0.15, ramp: 0.45, most: 3 } },
    { name: "Against the flow", bends: 1.5, length: 1300, traffic: 9, police: 3, federal: 2, rogue: true, every: 6.5,
      oncoming: 2, trucks: 0.2, obstacles: [50, 80], walls: true, blurb: "Oncoming traffic on the left. Stay sharp." },
    { name: "The moon", world: "moon", bends: 0.9, length: 1200, traffic: 8, police: 3, federal: 2, rogue: true, every: 6.0,
      oncoming: 1, trucks: 0.25, obstacles: [48, 78], walls: true, blurb: "Low gravity: you jump further. Keep off the red rings: meteors!",
      meteors: [3.2, 6.0] },
    { name: "Mars", world: "mars", bends: 1.2, length: 1300, traffic: 8, police: 3, federal: 2, rogue: true, every: 5.5,
      oncoming: 1, trucks: 0.25, obstacles: [46, 74], walls: true, blurb: "Aliens chase you on foot, predators come from the front!",
      devils: [5.0, 9.0], storms: [13, 20], predators: [11, 18] },
    { name: "Ponyland", world: "ponies", bends: 1.0, length: 1300, traffic: 9, police: 3, federal: 1, rogue: true, every: 6.0,
      oncoming: 1, trucks: 0.2, obstacles: [48, 78], walls: true, blurb: "Ponies! Ride under a rainbow to get a heart back.",
      rainbows: 260 },
    { name: "Paradise", world: "bosch", panel: 0, lanes: 7, bends: 0.9, length: 1000, traffic: 7, police: 2, federal: 1, rogue: true, every: 7.0,
      oncoming: 1, trucks: 0.15, obstacles: [56, 90], walls: true, blurb: "Inside Bosch's painting. Ride into a bubble: it carries you.",
      bubbles: [5.0, 9.0] },
    { name: "The Garden of Delights", world: "bosch", panel: 1, lanes: 7, bends: 1.0, length: 1100, traffic: 7, police: 3, federal: 1, rogue: true, every: 6.5,
      oncoming: 1, trucks: 0.15, obstacles: [54, 86], walls: true, blurb: "Everybody is out riding today.",
      bubbles: [5.0, 9.0] },
    { name: "Hell", world: "bosch", panel: 2, lanes: 7, bends: 1.1, length: 1200, traffic: 7, police: 3, federal: 2, rogue: true, every: 6.0,
      oncoming: 1, trucks: 0.15, obstacles: [52, 84], walls: true, blurb: "Mind the knife between the ears!",
      ears: [4.5, 8.0] },
  ];

  // Other worlds: through a portal across the road, which opens as the bike gets near; jumps last longer
  // there. On the moon meteors fall (fall: seconds from a meteor's warning to its landing); on Mars there
  // are sandstorms (storm: how long one lasts), and dust devils that throw the bike (throws: its seconds in the air).
  const MOON = { opens: 125, jump: 1.6, fall: 1.9 }, MARS = { jump: 1.35, storm: 7, throws: 1.2, reach: [0.55, 0.9] };
  // Mars's predators: one at a time, from the front, all but unseen until they are near (seen); they follow
  // the bike across the road until they leap (locks: from how far), and then no more.
  const PREDATOR = { speed: [8, 10], from: 78, seen: 32, locks: 13 };
  // Bosch's painting, its three panels one after the other, a stage each (panel): in the first two there are bubbles
  // that carry the bike (floats: its seconds in the air), in hell a pair of ears with a knife that sweeps the road.
  const BOSCH = { parts: ["PARADISE", "THE GARDEN", "HELL"], blend: 22, floats: 1.7, bubble: [0.75, 0.8], ears: [0.75, 0.7] };
  const world_of = (stage) => STAGES[stage].world || "earth";

  const isHunter = (k) => HUNTERS.includes(k);
  const isChaser = (k) => k === "ghost" || HUNTERS.includes(k);   // (hunters, and the white car's ghosts)

  // A car, truck, interceptor or thing on the road: x the middle (lanes from the left edge),
  // y the middle (road units), speed (units a second, negative for oncoming).
  class Vehicle {
    constructor(kind, x, y, speed) {
      this.kind = kind; this.x = x; this.y = y; this.speed = speed;
      [this.w, this.h] = SIZES[kind];
      this.vx = 0.0;
      this.to_x = x;
      this.blink = 0.0;
      this.next_lane = null;
      this.wrecked = false;
      this.passed = false;
      this.state = "chase"; this.timer = 0.0;
      this.hit_this_ram = false;
      this.hp = kind in HUNTER ? HUNTER[kind].hp : 1;
      this.prey = null;
      this.gun = R.uniform(1.5, 3.0);
      this.aiming = 0.0;
      this.rounds = 0;
      this.fuse = 0.0;
      this.armed = 0.0;
      this.stunned = 0.0;
    }
    get oncoming() { return this.speed < 0; }
    get obstacle() { return OBSTACLES.includes(this.kind); }
    box() { return [this.x - this.w / 2, this.x + this.w / 2, this.y - this.h / 2, this.y + this.h / 2]; }
  }

  // The bike as a vehicle-like thing (for the traffic to keep its distance).
  function types_bike(g) {
    const b = Object.create(Vehicle.prototype);
    b.kind = "bike"; b.x = g.x; b.y = g.y; b.speed = g.speed;
    [b.w, b.h] = SIZES.bike;
    return b;
  }

  function overlap(a, b) {
    const [ax0, ax1, ay0, ay1] = a, [bx0, bx1, by0, by1] = b;
    return ax0 < bx1 && bx0 < ax1 && ay0 < by1 && by0 < ay1;
  }

  // The browser version's U-turn (u): it takes this long, and the bike slows to this share of its
  // speed through it; riding the wrong way, near misses count double and nobody new gives chase.
  const TURN_TIME = 0.75, TURN_SLOW = 0.45;
  // The black cars' jumpers (the browser version's own): they leap from roof to roof across the
  // traffic toward the bike, and onto it if they can; a kick throws one off.
  const JUMPER = { every: [4.5, 7.5], reach: [6.5, 2.6], bike_reach: [4.5, 2.0], leap: 0.75, ride: [0.5, 1.1],
                   hold: 1.6, most: 2, give_up: 7.0 };
  const ROOF = { car: 0.5, police: 0.49, federal: 0.56, rogue: 0.37, truck: 1.4, carrier: 0.7, train: 1.4 };

  // How hard the browser version is (d chooses): health, and how much traffic and how many
  // chasers each stage brings, how often, and how close together the things on the road are.
  const DIFFICULTY = {
    easy: { health: 7, traffic: 0.7, police: -1, federal: -1, every: 1.5, obstacles: 1.25, rogue_from: 4 },
    normal: { health: HEALTH, traffic: 1, police: 0, federal: 0, every: 1, obstacles: 1, rogue_from: 0 },
    hard: { health: 4, traffic: 1.25, police: 1, federal: 1, every: 0.75, obstacles: 0.85, rogue_from: 0 },
  };
  const DIFFICULTIES = Object.keys(DIFFICULTY);

  function harden(spec, stage, level) {
    const d = DIFFICULTY[level] || DIFFICULTY.normal;
    return { ...spec, traffic: Math.max(2, Math.round(spec.traffic * d.traffic)),
             police: Math.max(1, spec.police + d.police), federal: Math.max(0, spec.federal + d.federal),
             every: spec.every * d.every, obstacles: spec.obstacles.map((o) => o * d.obstacles),
             rogue: spec.rogue && stage >= d.rogue_from,
             meteors: spec.meteors && spec.meteors.map((s) => s * d.every),
             devils: spec.devils && spec.devils.map((s) => s * d.every),
             predators: spec.predators && spec.predators.map((s) => s * d.every),
             ears: spec.ears && spec.ears.map((s) => s * d.every),
             trains: spec.trains && { ...spec.trains, gap: spec.trains.gap.map((o) => o * d.obstacles), most: level === "easy" ? 2 : spec.trains.most } };
  }

  // What a jumper's attack looks like to crash(): a vehicle-like thing beside the bike.
  function j_hit(g) {
    const b = Object.create(Vehicle.prototype);
    b.kind = "federal"; b.x = g.x; b.y = g.y; b.speed = g.speed; b.w = 0.3; b.h = 0.5; b.vx = 0; b.wrecked = false;
    return b;
  }

  class Chase {
    constructor({ seed = null, stage = 0, difficulty = "normal", gentle = false } = {}) {
      this.gentle = gentle;                  // an easier first EASE seconds, for somebody new
      this.difficulty = DIFFICULTY[difficulty] ? difficulty : "normal";
      this.rng = new R.Random(seed);
      this.score = 0;
      this.furthest = 0; this.paid = 0;      // the furthest along the road so far, and how much of it has been paid for
      this.slack = SLACK;                    // seconds of points left without any new road (see earn)
      this.best_combo = 0;
      this.winding = 1.0;
      this.start(stage);
    }

    // Stage number stage, from its beginning (the score is kept).
    start(stage) {
      this.stage = stage;
      this.spec = harden(STAGES[stage], stage, this.difficulty);
      this.lanes = this.spec.lanes || LANES;
      this.max_health = DIFFICULTY[this.difficulty].health;
      this.dir = 1; this.turning = 0.0; this.turn_from = 1;
      this.road = 0; this.others = []; this.cross = null; this.next_leap = LEAP.first;   // the two roads
      this.legs = [{ y: 0, side: 0 }];   // the roads ridden so far: where each began (y) and which way it turned off
      this.overpasses = []; this.next_overpass = OVERPASS.first; this.lifting = null;
      this.base_oncoming = this.spec.oncoming;
      this.bridge_flow = 1;           // which way the bridge's traffic runs: 1 with the highway, -1 against it      // which way the bike rides, and its U-turn
      this.jumpers = [];          // {x, y, h, state: "ride" | "leap" | "board" | "fall", on, from, t, dur, timer}
      this.x = this.to_x = this.lanes / 2 + 0.5; this.y = 0.0;
      this.speed = this.want = SPEED_START;
      this.health = this.max_health;
      this.focus = 0.5; this.slowing = false; this.time_scale = 1.0;
      this.shots = [];          // [x, y, target, life]
      this.ammo = { ...AMMO };
      this.pulses = [];         // [x, y, age]
      this.bullets = [];        // [x, y, dx, dy, life, kind ("bullet" or "round"), who fired]
      this.shards = 0;
      this.hurt = 0.0; this.reload = 0.0;
      this.kick = null; this.kick_cool = 0.0;   // [side, seconds left] while kicking
      this.vehicles = []; this.sparks = [];   // sparks: [x, y, dx, dy, life, kind]: "spark", "fire", "debris"
      this.blasts = [];         // [x, y, age, size]
      this.air = 0.0; this.air_full = 0.0;
      this.air_base = 0.0; this.air_hop = null;   // how high up a jump started, how high it goes (null: the usual)
      this.top = null;            // the ramp truck the bike is up on
      this.next_big = BIG.first;
      this.fresh = 0.0;           // seconds since a change of road during which new traffic comes from further off
      this.vx = 0.0;
      this.next_obstacle = 45.0;
      this.next_shard = 20.0;
      this.next_hunter = 4.0;
      this.rogue_sent = false;
      this.state = "intro"; this.timer = 2.5;   // intro, ride, clear, wipeout, delivered
      this.messages = [];       // [text, seconds left]
      this.events = [];         // sounds this step: [name, x, chasesound.js's own sound for it, if it has one]
      this.shake = 0.0;
      this.t = 0.0;
      this.near_misses = this.takedowns = 0;
      this.phases = [0, 1, 2].map(() => this.rng.uniform(0, 2 * Math.PI));
      // (one road for the whole journey: the stages follow on from each other along it)
      const ends = []; let sum = 0;
      for (const st of STAGES) ends.push(sum += st.length);
      const before = stage ? ends[stage - 1] : 0;
      this.course = course(this.phases[0], sum + 600, (y) => (STAGES[ends.findIndex((e) => y + before < e)] || STAGES[STAGES.length - 1]).bends);
      this.y0 = 0;                // where this stage began along the road
      this.unders = []; this.portals = []; this.first_world = world_of(stage); this.plan_unders(); this.next_train = 0;
      this.meteors = []; this.next_meteor = 5.0; this.portal_seen = false;      // meteors on their way down: { x, y, t: seconds left }
      this.devils = []; this.next_devil = 4.0; this.next_predator = 8.0;        // dust devils: { x, y, t, from: its own beginning }
      this.rainbows = []; this.next_rainbow = null; this.next_neigh = 2;      // where the rainbows stand: { y, past }
      this.bubbles = []; this.next_bubble = 5.0; this.ears = []; this.next_ears = 2.0; this.floating = false; this.part = this.spec.panel || 0;      // Bosch's: { x, y, t, from }
      this.storm = 0; this.storm_for = 0; this.next_storm = 9.0;      // how thick the sand is in the air: 0 .. 1
      // tunnels along the road: [where one starts, where it ends]
      this.tunnels = [];
      const trng = new R.Random(this.phases[1]);       // (its own numbers: the rest of the game's stay as they were)
      for (let y = 380; y < sum; ) {
        const len = trng.uniform(70, 140);
        this.tunnels.push([y, y + len]);
        y += len + trng.uniform(260, 430);
      }
      this.tunnels = this.tunnels.filter(([a, b]) => !this.unders.some((u) => b > u.a - 70 && a < u.b + 70) && !this.portals.some((p) => b > p.y - 70 && a < p.y + 110));
      // (nor where one of Bosch's panels ends: there is something to see)
      const gates = [];
      for (let s = stage || 0, y = 0; s < STAGES.length; y += STAGES[s++].length) if (STAGES[s].world === "bosch") gates.push(y);
      this.tunnels = this.tunnels.filter(([a, b]) => !gates.some((y) => b > y - 60 && a < y + 25));
      this.inside = false;
      this.stage_banner = 0;      // seconds the next stage's title still shows (riding on into it)
      this.off_at = null;         // when it rode off the carrier
      if (this.easy_going()) this.next_obstacle = 110.0;
      for (let i = 0; i < this.traffic_wanted(); i++) this.spawn_traffic({ ahead: this.rng.uniform(6, 40) });
      const lane = Math.max(this.spec.oncoming, Math.floor(this.lanes / 2));
      this.vehicles = this.vehicles.filter((v) => !(Math.abs(v.x - lane - 0.5) < 0.7 && -4 < v.y && v.y < 36));
      this.carrier = new Vehicle("carrier", lane + 0.5, SIZES.carrier[1] / 2 - 0.9, SPEED_START);
      this.vehicles.push(this.carrier);
      this.carried = true; this.carried_for = 0.0;
      this.x = this.to_x = this.carrier.x;
    }

    // --- what the player does ---------------------------------------------------
    command(name) {
      if (this.state !== "ride") return;
      if (this.carried) {
        if (name === "faster") this.ride_off();
        return;
      }
      if (this.dir < 0) name = { left: "right", right: "left", kick_left: "kick_right", kick_right: "kick_left" }[name] || name;
      if (name === "turn") return this.turn();
      if (this.turning > 0 && (name === "left" || name === "right")) return;
      if (name === "left") this.to_x = Math.max(this.half_w(), this.to_x - NUDGE);
      else if (name === "right") this.to_x = Math.min(this.lanes - this.half_w(), this.to_x + NUDGE);
      else if (name === "faster") this.want = Math.min(SPEED_MAX, this.want + SPEED_STEP);
      else if (name === "slower") this.want = Math.max(SPEED_MIN, this.want - SPEED_STEP);
      else if (name === "focus") {
        if (this.slowing) this.slowing = false;
        else if (this.focus > 0.03) {
          this.slowing = true;
          this.events.push(["slowdown", this.x]);
          this.say("SLOW MOTION");
        } else this.say("THE BAR IS EMPTY");
      } else if (name === "fire") this.fire();
      else if (name === "bomb" || name === "oil" || name === "emp") this.use(name);
      else if ((name === "kick_left" || name === "kick_right") && this.kick_cool <= 0) {
        const side = name.slice(5);
        this.kick = [side, 0.3]; this.kick_cool = KICK_COOLDOWN;
        this.events.push(["swish_kick", this.x]);
        const d = side === "left" ? -1 : 1;
        for (const j of this.jumpers) {                  // a jumper on the bike, or about to land on it
          const close = j.state === "board" || (j.state === "leap" && j.on === "bike" && j.t > j.dur * 0.55);
          if (close) this.throw_off(j, d);
        }
        if (this.vehicles.some((v) => v.kind === "ghost" && Math.abs(v.x - this.x) < 1.2 && Math.abs(v.y - this.y) < 1.2))
          this.say("A GHOST: KICKS GO THROUGH IT");
        for (const v of this.vehicles) {
          if (!isHunter(v.kind) || v.wrecked) continue;
          const gap = (v.x - this.x) * d;
          if (0 < gap - v.w / 2 && gap - v.w / 2 < KICK_REACH && Math.abs(v.y - this.y) < (v.h + 1.0) / 2) {
            v.vx = d * HUNTER[v.kind].kick; v.state = "back"; v.timer = 1.2;
            v.speed *= v.kind !== "rogue" ? 0.8 : 0.95;
            this.gain("kick");
            this.events.push(["hit", v.x]);
            this.burst(v.x - d * v.w / 2, v.y, 10);
            this.say("KICK!");
          }
        }
      }
    }

    // Off the car carrier: a jump onto the road ahead; the carrier brakes and drops back.
    // A U-turn, to ride the other way (against the traffic, or back with it).
    turn() {
      if (this.carried || this.air > 0 || this.turning > 0 || this.top) return;
      if (this.dir > 0 && this.y < 12) { this.say("NOT HERE"); return; }
      this.turning = TURN_TIME; this.turn_from = this.dir;
      this.events.push(["hiss", this.x, "screech"]);
      this.burst(this.x, this.y, 8);
      this.say(this.dir > 0 ? "WRONG WAY!" : "BACK WITH THE TRAFFIC", { seconds: 1.6 });
    }

    // How far round the bike has turned: 0 facing along the road, 1 facing back down it.
    facing() {
      const from = this.turn_from > 0 ? 0 : 1;
      if (this.turning <= 0) return this.dir > 0 ? 0 : 1;
      const t = 1 - this.turning / TURN_TIME;
      return from + (from ? -1 : 1) * t * t * (3 - 2 * t);
    }

    roof(v) { return v === "bike" ? 0.55 : ROOF[v.kind] ?? 0.5; }

    // A jumper leaps from where it is onto target (a vehicle, or "bike").
    leap(j, target) {
      const to = target === "bike" ? this : target;
      j.from = [j.x, j.y, j.h];
      j.on = target; j.state = "leap"; j.t = 0;
      j.dur = JUMPER.leap + 0.05 * Math.hypot((to.x - j.x) * 2, to.y - j.y);
      this.events.push(["whistle", j.x]);
    }

    throw_off(j, d) {
      j.state = "fall"; j.t = 0; j.dur = 0.8; j.from = [j.x, j.y, j.h]; j.on = null;
      j.vx = d * 3.2; j.vy = this.dir * -3;
      this.earn(300); this.takedowns += 1;
      this.gain("kick");
      this.events.push(["hit", j.x]);
      this.burst(j.x, j.y, 12);
      this.say("THROWN OFF!");
    }

    // The nearest vehicle j can leap to that brings it closer to the bike (or the bike itself).
    next_hop(j, from) {
      const [ry, rx] = JUMPER.reach, [by, bx] = JUMPER.bike_reach;
      if (this.state === "ride" && !this.carried && !this.top && this.hurt <= 0 && Math.abs(this.y - j.y) < by && Math.abs(this.x - j.x) < bx) return "bike";
      const here = Math.hypot((this.x - j.x) * 2, this.y - j.y);
      let best = null, bd = here - 1.0;
      for (const v of this.vehicles) {
        if (v === from || v.obstacle || v.wrecked || v.kind === "carrier" || v.kind === "ghost" || this.jumpers.some((o) => o.on === v)) continue;
        if (Math.abs(v.y - j.y) > ry || Math.abs(v.x - j.x) > rx) continue;
        const d = Math.hypot((this.x - v.x) * 2, this.y - v.y);
        if (d < bd) { best = v; bd = d; }
      }
      return best;
    }

    jumpers_step(dt) {
      // The black cars send them out.
      for (const v of this.vehicles) {
        if (v.kind !== "federal" || v.wrecked || v.stunned > 0 || v.state === "back") continue;
        v.jumper_cool = (v.jumper_cool ?? this.rng.uniform(1.5, 3.5)) - dt;
        if (v.jumper_cool > 0 || this.jumpers.length >= JUMPER.most || Math.abs(v.y - this.y) > 16) continue;
        v.jumper_cool = this.rng.uniform(...JUMPER.every);
        const j = { x: v.x, y: v.y, h: this.roof(v), state: "ride", on: v, t: 0, dur: 0, timer: 0, age: 0 };
        const hop = this.next_hop(j, v);
        if (hop) { this.jumpers.push(j); this.leap(j, hop); this.say("A JUMPER!", { seconds: 1.4 }); }
      }
      for (const j of this.jumpers) {
        j.age += dt;
        if (j.state === "ride") {
          const v = j.on;
          if (!this.vehicles.includes(v) || v.wrecked || (v.stunned > 0)) { this.throw_down(j); continue; }
          j.x = v.x; j.y = v.y; j.h = this.roof(v);
          j.timer -= dt;
          if (j.timer <= 0) {
            const hop = this.next_hop(j, v);
            if (hop) this.leap(j, hop);
            else j.timer = 0.3;
            if (j.age > JUMPER.give_up && !hop) this.throw_down(j);
          }
        } else if (j.state === "leap") {
          j.t += dt;
          const to = j.on === "bike" ? this : j.on;
          const s = Math.min(1, j.t / j.dur);
          const [x0, y0, h0] = j.from;
          j.x = x0 + (to.x - x0) * s; j.y = y0 + (to.y - y0) * s;
          j.h = h0 + (this.roof(j.on) - h0) * s + Math.sin(Math.PI * s) * (0.9 + j.dur * 0.6);
          if (to !== this && (!this.vehicles.includes(to) || to.wrecked)) { this.throw_down(j); continue; }
          if (s >= 1) {
            if (j.on === "bike") {
              if (this.air > 0 || this.hurt > 0 || this.state !== "ride") { this.throw_down(j); continue; }
              j.state = "board"; j.timer = JUMPER.hold;
              this.events.push(["thud", this.x]);
              this.shake = Math.max(this.shake, 0.3);
              this.say("A JUMPER ON THE BIKE: z / x TO KICK!", { seconds: JUMPER.hold });
            } else {
              j.state = "ride"; j.timer = this.rng.uniform(...JUMPER.ride);
              this.events.push(["thud", j.x]);
              j.on.vx += this.rng.choice([-1, 1]) * 0.5;        // the driver swerves, startled
            }
          }
        } else if (j.state === "board") {
          j.x = this.x; j.y = this.y - this.dir * 0.42; j.h = 0.55 + this.top_h();
          j.timer -= dt;
          if (this.state !== "ride") this.throw_down(j);
          else if (j.timer <= 0) {
            this.say("THE JUMPER GOT YOU", { seconds: 1.4 });
            if (this.hurt <= 0) this.crash(j_hit(this));
            this.throw_down(j);
          }
        } else if (j.state === "fall") {
          j.t += dt;
          j.x += (j.vx || 0) * dt; j.y += ((j.vy || 0) + this.speed * this.dir * 0.2) * dt;
          j.h = Math.max(0, j.from[2] * (1 - j.t / j.dur) + Math.sin(Math.PI * Math.min(1, j.t / j.dur)) * 0.4);
        }
      }
      this.jumpers = this.jumpers.filter((j) => !(j.state === "fall" && j.t >= j.dur) && Math.abs(j.y - this.y) < 40);
    }

    // A ghost is gone: dispelled (a shot, the EMP), spent (it hit), or faded.
    vanish(v, { quiet = false } = {}) {
      if (!this.vehicles.includes(v)) return;
      v.wrecked = true; v.state = "gone";
      this.vehicles = this.vehicles.filter((o) => o !== v);
      for (let i = 0; i < 14; i++) {
        const a = this.rng.uniform(0, Math.PI * 2), sp = this.rng.uniform(1, 3);
        this.sparks.push([v.x, v.y, Math.cos(a) * sp, Math.sin(a) * sp * 2 + v.speed * 0.5, this.rng.uniform(0.3, 0.7), "ghost"]);
      }
      if (!quiet) { this.events.push(["shimmer", v.x]); this.earn(150); this.say("GHOST DISPELLED"); }
    }

    // A jumper lost its footing: it tumbles down onto the road and is gone.
    throw_down(j) {
      if (j.state === "fall") return;
      j.state = "fall"; j.t = 0; j.dur = 0.7; j.from = [j.x, j.y, j.h]; j.on = null;
      j.vx = this.rng.uniform(-1.5, 1.5); j.vy = -2;
    }

    ride_off() {
      this.carried = false;
      this.speed = SPEED_START + 6;
      this.want = Math.max(this.want, SPEED_START + 2.5);
      this.air = this.air_full = 1.15;
      this.air_base = 0.62;                        // (the deck's height)
      this.carrier.state = "leaving";
      this.events.push(["jump", this.x, "launch"]);
      this.messages = this.messages.filter(([t]) => !t.startsWith("↑"));
      this.say("GO!");
      this.off_at = this.t;
      this.next_hunter = Math.max(this.next_hunter, this.gentle ? EASE : 4.0);
    }

    // Still in the easier beginning of somebody's first rides?
    easy_going() { return this.gentle && this.stage === 0 && (this.off_at == null || this.t - this.off_at < EASE); }
    traffic_wanted() { return this.easy_going() ? Math.ceil(this.spec.traffic / 2) : this.spec.traffic; }

    // A bomb or oil dropped behind the bike, or the EMP set off.
    use(weapon) {
      if (this.ammo[weapon] <= 0) {
        this.say({ bomb: "NO BOMBS LEFT", oil: "NO OIL LEFT", emp: "NO EMP LEFT" }[weapon]);
        return;
      }
      this.ammo[weapon] -= 1;
      if (weapon === "emp") {
        for (const j of this.jumpers) if (Math.abs(j.y - this.y) < EMP_REACH) this.throw_down(j);
        this.pulses.push([this.x, this.y, 0.0]);
        this.events.push(["shimmer", this.x, "emp"]);
        this.shake = Math.max(this.shake, 0.3);
        let hit = 0;
        for (const v of this.vehicles.filter((o) => o.kind === "ghost" && Math.abs(o.y - this.y) < EMP_REACH)) { this.vanish(v); hit += 1; }
        for (const v of this.vehicles.filter((o) => o.kind === "predator" && !o.wrecked && Math.abs(o.y - this.y) < EMP_REACH)) { this.wreck(v); hit += 1; }
        for (const v of this.vehicles) {
          if (isHunter(v.kind) && !v.wrecked && Math.abs(v.y - this.y) < EMP_REACH) {
            v.stunned = EMP_STUN * (v.kind === "rogue" ? 0.5 : 1.0);
            v.state = "back"; v.timer = v.stunned;
            v.aiming = 0.0; v.rounds = 0; v.gun = Math.max(v.gun, v.stunned + 0.8);
            v.vx = 0.0;
            this.burst(v.x, v.y, 6);
            hit += 1;
          }
        }
        this.bullets = this.bullets.filter((b) => Math.abs(b[1] - this.y) > EMP_REACH);
        this.say(hit ? `EMP! ${hit} KNOCKED OUT` : "EMP!");
        return;
      }
      const back = SIZES.bike[1] / 2 + SIZES[weapon][1] / 2 + 0.15;
      const v = new Vehicle(weapon, this.x, this.y - this.dir * back, 0.0);
      if (weapon === "bomb") {
        v.fuse = BOMB_FUSE; v.armed = BOMB_ARM;
        this.events.push(["thud", this.x, "fuse"]);
        this.say("BOMB DROPPED");
      } else {
        v.fuse = OIL_TIME;
        this.events.push(["hiss", this.x, "oil"]);
        this.say("OIL!");
      }
      this.vehicles.push(v);
    }

    earn(points) { if (this.slack > 0) this.score += points; }

    // New road under the wheels: paid by the unit, however many frames it takes.
    new_road(dt) {
      const got = this.y - this.furthest;
      if (got > 0) {
        this.furthest = this.y;
        this.slack = Math.min(SLACK, this.slack + got * SLACK_BACK);
        const whole = Math.floor(this.furthest) - this.paid;
        if (whole > 0) { this.paid += whole; this.score += whole; }
        return;
      }
      const had = this.slack;
      this.slack = Math.max(0, this.slack - dt);
      if (had > 0 && this.slack === 0) this.say("NO MORE POINTS: GET TO THE EXIT", { seconds: 2.5 });
    }

    gain(what) { this.focus = Math.min(1.0, this.focus + GAINS[what]); }

    // The passenger fires at the nearest interceptor in sight: in slow motion as fast as you like, at full speed
    // for more of the bar, one shot at a time.
    can_fire() { return this.slowing || (this.reload <= 0 && this.focus >= FAST_SHOT.cost); }
    fire() {
      if (!this.slowing && this.reload > 0) return;
      const targets = this.vehicles.filter((v) => (isChaser(v.kind) || v.kind === "predator") && !v.wrecked && Math.abs(v.y - this.y) < SHOT_RANGE);
      if (!targets.length) { this.say("NO TARGET"); return; }
      if (!this.can_fire()) { this.say("BAR TOO LOW TO FIRE"); return; }
      const target = py.min_by(targets, (v) => hypot(v.x - this.x, v.y - this.y));
      this.shots.push([this.x, target.y < this.y ? this.y - 0.3 : this.y + 0.3, target, 1.5]);
      this.focus = Math.max(0.0, this.focus - (this.slowing ? SHOT_COST : FAST_SHOT.cost));
      if (!this.slowing) this.reload = FAST_SHOT.reload;
      this.events.push(["whistle", this.x, "shot"]);
    }

    // Where the road's middle is at road y, in lanes to the side of where it started.
    bend(y) {
      if (!this.winding || y <= 0) return 0;
      const c = this.course, f = y / COURSE_STEP, i = Math.floor(f);
      if (i >= c.length - 1) return this.winding * c[c.length - 1];
      return this.winding * (c[i] + (c[i + 1] - c[i]) * (f - i));
    }

    // How sharply the road bends at y (lanes a unit, a unit: positive to the right).
    curvature(y) {
      const e = 0.5;
      return (this.bend(y + e) - 2 * this.bend(y) + this.bend(y - e)) / (e * e);
    }

    half_w() { return SIZES.bike[0] / 2; }

    say(text, { seconds = 1.4 } = {}) {
      this.messages = this.messages.filter(([t]) => t !== text).concat([[text, seconds]]);
    }

    // --- the world moving on ----------------------------------------------------
    // dt seconds of real time on.
    step(dt) {
      this.events = [];
      this.fresh = Math.max(0, this.fresh - dt);
      this.messages = this.messages.filter(([, s]) => s - dt > 0).map(([t, s]) => [t, s - dt]);
      this.shake = Math.max(0.0, this.shake - dt);
      if (this.state === "intro" || this.state === "clear") {
        this.timer -= dt;
        if (this.timer <= 0) {
          if (this.state === "clear") {
            this.start(this.stage + 1);
            this.state = "intro"; this.timer = 2.5;
          } else this.state = "ride";
        }
        this.move_world(dt * 0.6, { ride: false });
        return;
      }
      if (this.state === "wipeout" || this.state === "delivered") {
        this.speed = Math.max(0.0, this.speed - 12 * dt);
        this.move_world(dt, { ride: false });
        return;
      }
      if (this.slowing) {
        this.focus = Math.max(0.0, this.focus - dt / FOCUS_TIME);
        if (this.focus <= 0) {
          this.slowing = false;
          this.say("OUT OF SLOW MOTION");
        }
      }
      const target = this.slowing ? SLOW : 1.0;
      this.time_scale += (target - this.time_scale) * Math.min(1.0, dt * (target < this.time_scale ? 6 : 2.5));
      const world = dt * this.time_scale;
      this.t += world;
      this.hurt = Math.max(0.0, this.hurt - dt); this.reload = Math.max(0.0, this.reload - dt);
      if (this.carried && !this.vehicles.includes(this.carrier)) this.carried = false;
      if (this.carried) {
        const c = this.carrier;
        this.carried_for += dt;
        if (!this.messages.some(([t]) => t.startsWith("↑"))) this.say("↑ TO RIDE OFF THE CARRIER", { seconds: 99 });
        this.speed = this.want = c.speed;
        this.y += this.speed * world;
        this.x = this.to_x = c.x;
        this.vx = 0.0;
        this.move_world(world);
        this.y = c.y - c.h / 2 + 0.9;
        this.traffic_and_hunters(world, { hunters: false });
        if (this.carried_for > CARRIER_WAIT) this.ride_off();
        return;
      }
      if (this.turning > 0) {
        this.turning = Math.max(0, this.turning - world);
        this.speed = Math.max(SPEED_MIN * 0.5, this.speed - (1 - TURN_SLOW) * this.speed * world / TURN_TIME * 1.6);
        if (this.turning === 0) {
          this.dir = -this.turn_from;
          for (const v of this.vehicles) v.passed = false;
        }
      }
      if (this.dir < 0 && this.y < 10 && this.turning <= 0) { this.say("END OF THE ROAD", { seconds: 1.4 }); this.turning = TURN_TIME; this.turn_from = -1; }
      this.kick_cool = Math.max(0.0, this.kick_cool - dt);
      if (this.kick) this.kick = this.kick[1] > dt ? [this.kick[0], this.kick[1] - dt] : null;
      if (this.cross || this.lifting) this.to_x = this.x;
      const d = this.to_x - this.x;
      const was = this.x;
      if (dt > 0) {
        const want = Math.max(-STEER, Math.min(STEER, d * 11)), v = this.vx + Math.max(-60 * dt, Math.min(60 * dt, want - this.vx)), go = v * dt;
        this.x = Math.abs(d) < 0.003 || (go * d > 0 && Math.abs(go) >= Math.abs(d)) ? this.to_x : this.x + go;
      }
      this.vx = dt > 0 ? (this.x - was) / dt : 0.0;
      if (this.air <= 0 && !this.top) {
        const pull = -this.curvature(this.y) * this.speed ** 2 * DRIFT * world;
        const lo = this.half_w(), hi = this.lanes - this.half_w();
        this.x = Math.max(lo, Math.min(hi, this.x + pull));
        this.to_x = Math.max(lo, Math.min(hi, this.to_x + pull));
      }
      if (this.air > 0) {
        this.air = Math.max(0.0, this.air - world);
        if (this.lifting && this.air > 0) {
          const s = 1 - this.air / this.air_full;
          this.y = this.lifting.y0 + (this.lifting.y1 - this.lifting.y0) * s;
        }
        if (this.air === 0) {
          if (this.lifting) this.land_lift();
          if (this.cross) this.land_across();
          this.air_base = 0.0; this.air_hop = null;
          this.events.push(["land", this.x, "touch"]);
          this.burst(this.x, this.y - 0.3, 6);
        }
      }
      if (this.turning <= 0) this.speed += Math.max(-ACCEL * world, Math.min(ACCEL * world, this.want - this.speed));
      // (through a U-turn the bike goes from riding one way to the other: along the road it slows to a stop and back)
      const along = this.turning > 0 ? this.turn_from * Math.cos(Math.PI * (1 - this.turning / TURN_TIME)) : this.dir;
      if (!this.lifting) this.y += along * this.speed * world;
      this.new_road(dt);
      this.move_world(world);
      this.ride_top(world);
      this.bridge_end();
      this.collide();
      this.traffic_and_hunters(world);
      this.jumpers_step(world);
      this.meteors_step(world);
      this.mars_step(world);
      this.ponies_step(world);
      this.bosch_step(world);
      const portal = this.portal_ahead();
      if (portal != null && portal < MOON.opens && !this.portal_seen) {
        this.portal_seen = true;
        this.events.push(["shimmer", this.x, "portal"]);
        this.say("A PORTAL IS OPENING!", { seconds: 2.2 });
      }
      this.stage_banner = Math.max(0, this.stage_banner - dt);
      const inside = this.road === 0 && this.in_tunnel(this.y);
      if (inside && !this.inside) { this.say(this.under_at(this.y) ? "DOWN INTO THE SUBWAY" : this.world_at(this.y) !== "earth" ? "INTO THE GLASS TUNNEL" : "INTO THE TUNNEL", { seconds: 1.2 }); this.events.push(["whistle", this.x, "tunnel"]); }
      this.inside = inside;
      if (this.y - this.y0 >= this.spec.length) {
        if (this.stage + 1 < STAGES.length) this.next_stage();
        else {
          this.state = "delivered";
          this.events.push(["gong", this.x, "delivered"]);
          this.say("PACKAGE DELIVERED", { seconds: 99 });
        }
      }
    }

    move_world(dt, { ride = true } = {}) {
      if (!ride) this.y += this.dir * this.speed * dt;
      for (const v of this.others) { v.y += v.speed * dt; if (v.wrecked) v.speed *= 0.6 ** dt; }
      for (const o of this.overpasses) {
        for (const v of o.cars || []) {
          v.y += v.speed * dt;
          if (this.lifting) continue;                // (round and round, until it is the bike's road)
          if (v.speed > 0 && v.y > o.y + 100) v.y -= 180;
          else if (v.speed < 0 && v.y < o.y - 80) v.y += 180;
        }
      }
      if (this.lifting) this.make_room((this.lifting.over && this.lifting.over.cars) || [], this.lanes / 2, this.lifting.y1, dt);
      if (this.cross) this.make_room(this.others, this.cross.x1, this.y + this.speed * this.air, dt);
      if (this.below) {                     // (the road we left, its traffic going on below for a while)
        for (const [v] of this.below) v.y += v.speed * dt;
        this.below_t -= dt;
        if (this.below_t <= 0) this.below = null;
      }
      this.others = this.others.filter((v) => { const ahead = (v.y - this.y) * this.dir; return -30 < ahead && ahead < 90; });
      this.follow();
      for (const v of this.vehicles) {
        if (v.kind === "carrier" && v.state === "leaving") v.speed = Math.max(5.0, v.speed - 9 * dt);
        v.y += v.speed * dt;
        if (v.wrecked) {
          v.speed *= 0.6 ** dt;
          v.vx *= 0.4 ** dt;
        }
        v.x += v.vx * dt;
        if (!v.wrecked && !isChaser(v.kind)) v.x += Math.max(-1.2 * dt, Math.min(1.2 * dt, v.to_x - v.x));
        if (v.kind === "ghost") { v.life -= dt; if (v.life <= 0) this.vanish(v, { quiet: true }); }
        if (v.x - v.w / 2 < 0 || v.x + v.w / 2 > this.lanes) {
          if (Math.abs(v.vx) > 1.5 && !v.wrecked && v.kind !== "ghost") this.wreck(v);
          v.x = Math.max(v.w / 2, Math.min(this.lanes - v.w / 2, v.x));
          v.vx = 0.0;
        }
      }
      for (const s of this.sparks) {
        s[0] += s[2] * dt;
        s[1] += s[3] * dt;
        s[4] -= dt;
      }
      this.sparks = this.sparks.filter((s) => s[4] > 0);
      for (const shot of this.shots) {
        const [x, y, target, life] = shot;
        const dx = target.x - x, dy = target.y - y;
        const d = hypot(dx, dy) || 1e-9;
        const step = SHOT_SPEED * dt;
        shot[0] = x + dx / d * Math.min(step, d);
        shot[1] = y + dy / d * Math.min(step, d);
        shot[3] = life - dt;
        if (d <= Math.max(step, 0.4) && !target.wrecked) {
          shot[3] = 0;
          if (target.kind === "ghost") { this.vanish(target); continue; }
          target.hp -= 1;
          this.burst(target.x, target.y, 8);
          this.events.push(["hit", target.x, "clang"]);
          if (target.hp <= 0) this.wreck(target);
          else {
            target.state = "back"; target.timer = 1.4;
            target.vx = target.x > this.x ? 2.0 : -2.0;
            this.say("HIT IT!");
          }
        }
      }
      this.shots = this.shots.filter((s) => s[3] > 0 && !s[2].wrecked);
      for (const v of this.vehicles.slice()) {
        if (MINE.includes(v.kind)) {
          v.fuse -= dt;
          v.armed = Math.max(0.0, v.armed - dt);
          if (v.fuse <= 0) {
            if (v.kind === "bomb") this.wreck(v);
            else this.vehicles = this.vehicles.filter((o) => o !== v);
          }
        } else if (v.stunned > 0) v.stunned = Math.max(0.0, v.stunned - dt);
      }
      for (const p of this.pulses) p[2] += dt;
      this.pulses = this.pulses.filter((p) => p[2] < 0.8);
      this.fly(dt);
      for (const b of this.blasts) b[2] += dt;
      this.blasts = this.blasts.filter((b) => b[2] < 0.9);
      this.vehicles = this.vehicles.filter((v) => { const ahead = (v.y - this.y) * this.dir; return (v.kind === "train" ? -12 - v.h / 2 : -16) < ahead && ahead < (v.far ? 95 : 60); });
    }

    // Their bullets and rounds: a bullet stops in whatever it hits; a round explodes.
    fly(dt) {
      const keep = [];
      const passes = [...PICKUPS, ...MINE, "ramp", "leap", "lift"];
      for (const b of this.bullets) {
        b[0] += b[2] * dt;
        b[1] += b[3] * dt;
        b[4] -= dt;
        const x = b[0], y = b[1], kind = b[5], owner = b[6];
        let hit = null;
        if (this.air <= 0 && !this.top && this.state === "ride" &&
            Math.abs(x - this.x) < SIZES.bike[0] / 2 + 0.06 && Math.abs(y - this.y) < SIZES.bike[1] / 2 + 0.1) {
          hit = "bike";
        } else {
          for (const v of this.vehicles) {
            if (v === owner || passes.includes(v.kind)) continue;
            const [x0, x1, y0, y1] = v.box();
            if (x0 < x && x < x1 && y0 < y && y < y1) { hit = v; break; }
          }
        }
        if (hit === null && b[4] > 0 && 0 <= x && x <= this.lanes) { keep.push(b); continue; }
        if (kind === "round") {
          if (hit === "bike" && this.hurt <= 0) this.crash(owner, { harm: 2 });
          this.explode(x, y, { size: 0.9 });
        } else if (hit === "bike") {
          if (this.hurt <= 0) {
            this.crash(owner);
            this.say("SHOT!");
          }
        } else if (hit !== null) {
          this.sparks.push([x, y, 0.0, 0.0, 0.3, "spark"]);
          if (hit.kind === "barrel") this.wreck(hit);
        }
      }
      this.bullets = keep;
    }

    // A black car or the white car with its prey in reach: it takes aim, then fires.
    take_aim(v, prey, dt) {
      const gun = GUNS[v.kind];
      if (gun == null || v.state === "ram" || v.state === "wreck") return;
      const reach = Math.abs(prey.y - v.y) < gun.reach && Math.abs(prey.x - v.x) < 3.0;
      if (v.aiming > 0) {
        v.aiming -= dt;
        if (v.aiming <= 0) {
          v.rounds = gun.burst;
          v.gun = 0.0;
        }
      } else if (v.rounds > 0) {
        v.gun -= dt;
        if (v.gun <= 0) {
          this.shoot(v, prey, gun);
          v.rounds -= 1;
          v.gun = v.rounds ? gun.gap : this.rng.uniform(...gun.every);
        }
      } else {
        v.gun -= dt;
        if (v.gun <= 0 && reach) {
          v.aiming = gun.aim;
          this.events.push(["hiss", v.x, "lock"]);
        }
      }
    }

    shoot(v, prey, gun) {
      const rx = prey.x - v.x, ry = (prey.y - v.y) / LANE_LONG;
      const d = hypot(rx, ry) || 1e-9;
      const sp = gun.speed;
      const start = v.y + (prey.y > v.y ? v.h / 2 : -v.h / 2);
      this.bullets.push([v.x + rx / d * v.w / 2, start, rx / d * sp / LANE_LONG, v.speed + ry / d * sp, 2.5, gun.kind, v]);
      this.events.push(gun.kind === "round" ? ["power", v.x, "cannon"] : ["block", v.x, "gun"]);
    }

    // Each vehicle goes no faster than whatever is just ahead in its lane (the bike too).
    follow() {
      const bike = types_bike(this);
      const all = this.vehicles.concat([bike]);
      for (const v of this.vehicles) {
        if (v.wrecked || v.obstacle || (v.kind === "train" && v.oncoming)) continue;      // (an oncoming train does not stop)
        const ahead = v.speed >= 0 ? 1 : -1;
        for (const o of all) {
          if (o === v || (o !== bike && (o.obstacle || o.oncoming !== v.oncoming))) continue;
          const gap = (o.y - v.y) * ahead - (o.h + v.h) / 2;
          if (Math.abs(o.x - v.x) < (o.w + v.w) / 2 + 0.05 && 0 <= gap && gap < 1.2) {
            if (ahead > 0) v.speed = Math.min(v.speed, Math.max(0.0, o.speed) * (gap < 0.3 ? 0.6 : 1.0));
            else v.speed = Math.max(v.speed, -Math.max(0.0, -o.speed));
          }
        }
      }
    }

    wreck(v) {
      if (v.wrecked || v.kind === "train") return;
      v.wrecked = true; v.state = "wreck";
      if (v.kind === "barrel" || v.kind === "bomb") {
        this.vehicles = this.vehicles.filter((o) => o !== v);
        this.explode(v.x, v.y, { size: v.kind === "barrel" ? 1.0 : 1.25 });
        return;
      }
      this.explode(v.x, v.y, { size: v.kind === "truck" || v.kind === "rogue" ? 1.6 : isHunter(v.kind) ? 1.1 : 0.8 });
      if (isHunter(v.kind)) {
        this.takedowns += 1;
        this.earn(v.kind === "rogue" ? 2000 : v.kind === "federal" ? 800 : 500);
        this.gain("takedown");
        this.say(v.kind === "rogue" ? `${this.name_of("rogue")} IS DOWN!` : "TAKEDOWN!");
      } else if (v.kind === "predator") {
        this.takedowns += 1;
        this.earn(1200);
        this.gain("takedown");
        this.say("PREDATOR DOWN!");
      }
    }

    burst(x, y, n) {
      for (let i = 0; i < n; i++) {
        const a = this.rng.uniform(0, 2 * Math.PI);
        const s = this.rng.uniform(0.5, 3.0);
        this.sparks.push([x, y, Math.cos(a) * s, Math.sin(a) * s * 2 + this.speed * 0.6, this.rng.uniform(0.3, 0.9), "spark"]);
      }
    }

    // --- crashes and near misses --------------------------------------------------
    bike_box() {
      const [w, h] = SIZES.bike;
      return [this.x - w / 2, this.x + w / 2, this.y - h / 2, this.y + h / 2];
    }

    collide() {
      if (this.lifting) return;                    // (up in the air, onto the overpass)
      const me = this.bike_box();
      if (!this.top && !this.carried && this.air <= 0 && this.dir > 0 && this.turning <= 0) {
        const v = this.vehicles.find((o) => o.ramp && !o.wrecked && Math.abs(this.x - o.x) < o.w / 2 + 0.1 &&
                                            this.y + SIZES.bike[1] / 2 > o.y - o.h / 2 && this.y < o.y - o.h / 2 + 1.0);
        if (v) this.mount(v);
      }
      for (const v of this.top ? [] : this.vehicles) {         // (up on a truck, it all goes by below)
        const [x0, x1, y0, y1] = v.box();
        const near = [x0 + FORGIVE[0], x1 - FORGIVE[0], y0 + FORGIVE[1], y1 - FORGIVE[1]];
        if (MINE.includes(v.kind) || v.kind === "carrier") continue;
        if (this.carried) continue;
        const pick = PICKUPS.includes(v.kind) && overlap(me, v.box());
        if (pick || overlap(me, v.kind !== "ramp" ? near : v.box())) {
          if (v.kind === "crate") {
            v.y = -1e9;
            for (const [k, n] of Object.entries(CRATE)) this.ammo[k] = Math.min(AMMO_MAX[k], this.ammo[k] + n);
            this.earn(100);
            this.events.push(["chime", this.x, "crate"]);
            this.say("AMMO!");
            continue;
          }
          if (v.kind === "repair") {
            v.y = -1e9;
            this.health = Math.min(this.max_health, this.health + 1);
            this.events.push(["chime", this.x, "repair"]);
            this.say("REPAIRED");
            continue;
          }
          if (v.kind === "shard") {
            v.y = -1e9;
            this.shards += 1;
            this.earn(50);
            this.gain("shard");
            this.events.push(["chime", this.x, "shard"]);
            continue;
          }
          if (v.kind === "lift") {
            if (this.air > 0 || v.passed || this.dir < 0) continue;
            const straight = Math.abs(this.vx) < RAMP_ANGLE && Math.abs(this.x - v.x) < v.w * RAMP_MIDDLE;
            if (straight && this.speed > SPEED_MIN * 0.9) this.lift_off(v);
            else if (this.hurt <= 0) { v.passed = true; this.say("BAD ANGLE"); this.crash(v); }
            continue;
          }
          if (v.kind === "ramp" || v.kind === "leap") {
            if (this.air > 0 || v.passed) continue;
            const straight = Math.abs(this.vx) < RAMP_ANGLE && Math.abs(this.x - v.x) < v.w * RAMP_MIDDLE;
            if (straight && this.speed > SPEED_MIN * 0.9) v.kind === "leap" ? this.leap_across(v) : this.jump(v);
            else if (this.hurt <= 0) {
              v.passed = true;
              this.say("BAD ANGLE");
              this.crash(v);
            }
            continue;
          }
          if (this.air > 0) continue;
          if (this.hurt <= 0) {
            this.crash(v);
            if (v.kind === "barrel") this.wreck(v);
          }
          continue;
        }
        if (v.obstacle) continue;
        if (!v.passed && Math.abs(v.y - this.y) < (v.h + SIZES.bike[0]) / 2) {
          const gap = Math.abs(v.x - this.x) - (v.w + SIZES.bike[0]) / 2;
          if (gap < NEAR && !v.wrecked) {
            v.passed = true;
            this.near_misses += 1;
            this.earn(this.dir < 0 ? 200 : 100);
            this.gain("near");
            this.events.push(["swish_punch", v.x, "near"]);
          }
        }
        if (Math.abs(v.y - this.y) > v.h) v.passed = false;
      }
      // Vehicles into each other. (As in Python: the outer loop runs over the list as it was,
      // the inner one over the list as it is now.)
      const outer = this.vehicles;
      for (let i = 0; i < outer.length; i++) {
        const a = outer[i];
        for (const b of this.vehicles.slice(i + 1)) {
          if ((a.wrecked && b.wrecked) || PICKUPS.includes(a.kind) || PICKUPS.includes(b.kind) || a.kind === "ghost" || b.kind === "ghost" || a.kind === "predator" || b.kind === "predator" ||
              !overlap(a.box(), b.box())) continue;
          if (a.kind === "train" || b.kind === "train") { this.into_train(...(a.kind === "train" ? [b, a] : [a, b])); continue; }
          if (a.obstacle !== b.obstacle) {
            const [o, v] = a.obstacle ? [a, b] : [b, a];
            if (o.kind === "oil") {
              if (!v.wrecked && v.stunned <= 0 && Math.abs(v.vx) < 2.5) {
                v.vx = this.rng.choice([-1, 1]) * this.rng.uniform(2.6, 3.6);
                v.speed *= 0.7;
                if (isHunter(v.kind)) {
                  v.state = "back"; v.timer = 1.8;
                  v.aiming = 0.0; v.rounds = 0;
                  this.earn(200);
                  this.say("SPUN OUT!");
                }
                this.events.push(["swish_punch", v.x, "screech"]);
              }
              continue;
            }
            if (v.kind === "carrier") {
              if (o.kind === "barrel") this.wreck(o);
              else if (o.kind !== "ramp" && o.kind !== "leap" && o.kind !== "lift" && o.kind !== "oil") o.y = -1e9;
              continue;
            }
            if (o.kind === "bomb") {
              if (o.armed <= 0) this.wreck(o);
              continue;
            }
            if (!v.wrecked) this.wreck(v);
            if (o.kind === "barrel") this.wreck(o);
            continue;
          }
          if (a.obstacle) continue;
          if ((a.kind === "rogue" || b.kind === "rogue") && !(a.wrecked || b.wrecked)) {
            const [w_, o] = a.kind === "rogue" ? [a, b] : [b, a];
            if (o.kind !== "rogue") {
              this.wreck(o);
              w_.vx *= 0.5;
              continue;
            }
          }
          {
            // A chaser into another vehicle while swerving, ramming or skidding after the bike.
            const ha = isHunter(a.kind) && !a.wrecked, hb = isHunter(b.kind) && !b.wrecked;
            if (ha !== hb) {
              const [h, o] = ha ? [a, b] : [b, a];
              const moving = Math.abs(h.lat || 0) > 0.6 || h.state === "ram" || h.state === "skid";
              if (!o.wrecked && moving) { this.crash_into(h, o, { harm: h.state === "ram" || h.state === "skid" ? 2 : 1 }); continue; }
            }
          }
          if (Math.abs(a.vx) > 1.0 || Math.abs(b.vx) > 1.0 || a.wrecked || b.wrecked) {
            for (const v of [a, b]) if (Math.abs(v.vx) > 1.0 || isHunter(v.kind)) this.wreck(v);
            a.vx = -a.vx * 0.3; b.vx = -b.vx * 0.3;
          }
        }
      }
    }

    // The bike hits v (null: thrown by a blast), or is shot by v: it hurts.
    crash(v, { harm = null } = {}) {
      const train = v != null && v.kind === "train";
      this.health -= harm != null ? harm : v != null && (v.kind === "rogue" || (train && v.speed * this.dir < 0)) ? 2 : 1;
      this.hurt = INVULNERABLE;
      this.speed *= 0.45;
      this.want = Math.max(SPEED_MIN, this.want - SPEED_STEP);
      const side = v == null || this.x > v.x ? 1 : -1;
      this.to_x = Math.max(this.half_w(), Math.min(this.lanes - this.half_w(), this.x + side * 0.6));
      if (train) {                                   // thrown onto an empty track beside it
        const t = Math.trunc(v.x), free = this.free_tracks().filter((l) => Math.abs(l - t) === 1);
        if (free.length) this.to_x = py.min_by(free, (l) => Math.abs(l + 0.5 - this.x)) + 0.5;
      }
      this.shake = 0.8;
      this.burst(this.x, this.y + 0.4, 14);
      this.events.push(["thud", this.x, "crash"]);
      if (v != null && isChaser(v.kind)) v.hit_this_ram = true;
      if (v != null && v.kind === "ghost") this.vanish(v, { quiet: true });
      if (this.health <= 0) {
        this.state = "wipeout";
        this.events.push(["ko", this.x, "wipeout"]);
        this.say("WIPEOUT", { seconds: 99 });
      } else this.say("HIT!");
    }

    // --- traffic and interceptors ------------------------------------------------
    lane_free(lane, y, span, { ignore = null } = {}) {
      const cx = lane + 0.5;
      return this.vehicles.every((v) => v === ignore || Math.abs(v.x - cx) > 0.7 || Math.abs(v.y - y) > span + (v.kind === "train" ? v.h / 2 : v.ramp ? 2.7 : 0));
    }

    spawn_traffic({ ahead = null } = {}) {
      const spec = this.spec;
      for (let i = 0; i < 8; i++) {
        const lane = this.rng.randrange(this.lanes);
        const oncoming = lane < spec.oncoming;
        const truck = !oncoming && this.rng.random() < spec.trucks;
        const y = this.y + this.dir * (ahead != null ? ahead : (this.fresh > 0 ? this.rng.uniform(46, 58) : this.rng.uniform(22, 34)) + ((oncoming ? 1 : -1) * this.dir > 0 ? 12 : 0));
        if (this.no_cars(y)) return;
        if (this.lane_free(lane, y, 4.5)) {
          const kind = truck ? "truck" : "car";
          const speed = oncoming ? -this.rng.uniform(6, 9) : truck ? this.rng.uniform(5, 7) : this.rng.uniform(7, 11);
          this.vehicles.push(new Vehicle(kind, lane + 0.5, y, speed));
          return;
        }
      }
    }

    // Something on the road at y: a barrier, a ramp, a ramp with a barrier past it, barrels;
    // in the last stage, now and then a wall across every lane but the one with a ramp.
    place_obstacles(y) {
      if (this.under_at(y)) return this.place_on_tracks(y);
      const spec = this.spec, r = this.rng;
      const lanes = py.range(this.lanes);
      const add = (kind, lane, at, dx = 0.0) => this.vehicles.push(new Vehicle(kind, lane + 0.5 + dx, at, 0.0));
      for (const v of this.vehicles.filter((v) => Math.abs(v.y - y) < 4 && !v.obstacle && !v.ramp)) v.y -= 6;
      if (this.vehicles.some((v) => v.ramp && Math.abs(v.y - y) < 9)) return;     // (not under a ramp truck)
      const choice = r.random();
      if (spec.walls && choice < 0.3) {
        // (on a wider road the wall leaves the rest of it free)
        const first = this.lanes > LANES ? r.randrange(this.lanes - LANES + 1) : 0, wall = lanes.slice(first, first + LANES), gap = r.randrange(Math.max(first, spec.oncoming), first + LANES);
        for (const lane of wall) {
          if (lane === gap) add("ramp", lane, y - 2.2);
          add("barrier", lane, y);
        }
      } else if (choice < 0.5) {
        const lane = r.choice(lanes);
        add("ramp", lane, y - 2.2);
        add("barrier", lane, y);
      } else if (choice < 0.7) {
        add("ramp", r.choice(lanes), y);
      } else if (choice < 0.85) {
        const first = r.randrange(this.lanes - 1);
        for (const lane of [first, first + 1].slice(0, r.choice([1, 2]))) add("barrier", lane, y);
      } else {
        const lane = r.choice(lanes);
        const n = r.choice([2, 3]);
        for (let i = 0; i < n; i++) add("barrel", lane, y + i * 0.6, r.uniform(-0.25, 0.25));
      }
    }

    // A blast at (x, y): fire, debris, a shockwave that throws (and close in, wrecks) what is near.
    explode(x, y, { size = 1.0 } = {}) {
      this.blasts.push([x, y, 0.0, BLAST * size]);
      this.shake = Math.max(this.shake, 0.5 + 0.3 * size);
      this.events.push(size > 1.2 ? ["ko", x, "big_explosion"] : ["power", x, "explosion"]);
      for (let i = 0; i < Math.trunc(26 * size); i++) {
        const a = this.rng.uniform(0, 2 * Math.PI);
        const sp = this.rng.uniform(0.8, 4.0) * size;
        const kind = this.rng.choice(["fire", "fire", "spark", "debris"]);
        this.sparks.push([x, y, Math.cos(a) * sp, Math.sin(a) * sp * 1.6 + this.speed * 0.5, this.rng.uniform(0.4, 1.2), kind]);
      }
      const spared = ["ramp", "leap", "lift", "oil", "train", ...PICKUPS];
      for (const v of this.vehicles.slice()) {
        const d = hypot(v.x - x, (v.y - y) * 0.6);
        if (d < BLAST * size && !spared.includes(v.kind) && !(v.x === x && v.y === y)) {
          const away = v.x >= x ? 1 : -1;
          if (v.kind !== "barrier" && v.kind !== "bomb") v.vx += away * 3.5 * (1 - d / (BLAST * size));
          if (d < BLAST * size * 0.55 && ["barrel", "bomb", "car", "truck", "predator", ...HUNTERS].includes(v.kind)) {
            if (v.kind === "rogue") {
              v.hp -= 1;
              if (v.hp > 0) continue;
            }
            this.wreck(v);
          }
        }
      }
      const d = hypot(this.x - x, (this.y - y) * 0.6);
      if (d < BLAST * size && this.air <= 0 && !this.top) {
        this.to_x = Math.max(this.half_w(), Math.min(this.lanes - this.half_w(), this.x + (this.x >= x ? 0.7 : -0.7)));
        if (d < BLAST * size * 0.4 && this.hurt <= 0 && this.state === "ride") this.crash(null);
      }
    }

    // Off a jump ramp at the edge of the road, across the gap to the other road.
    leap_across(ramp) {
      const to = 1 - this.road;
      this.air = this.air_full = LEAP.air + 0.02 * this.speed;
      this.cross = { from: this.road, to, x0: this.x, x1: to === 1 ? 0.6 : this.lanes - 0.6 };
      ramp.passed = true;
      this.to_x = this.x;
      this.events.push(["jump", this.x, "launch"]);
      this.earn(300);
      this.gain("jump");
      this.say(to === 1 ? "UP ONTO THE BRIDGE!" : "DOWN TO THE HIGHWAY!", { seconds: 1.6 });
    }

    // --- the ramp trucks --------------------------------------------------------------
    // Up the ramp at the back of truck v.
    mount(v) {
      this.top = v; this.top_x = v.x;
      v.cruise = v.cruise ?? v.speed; v.passed = true;
      this.to_x = v.x;
      this.earn(100);
      this.gain("jump");
      this.events.push(["land", this.x, "touch"]);
      this.say(v.kind === "train" ? "UP ON THE TRAIN!" : "UP THE TRUCK!");
    }

    // How high the bike is on the truck under it (world units).
    top_h() {
      const v = this.top;
      if (!v) return 0;
      return BIG.roof * Math.max(0, Math.min(1, (this.y - (v.y - v.h / 2)) / BIG.ramp));
    }

    // On a truck: it carries the bike along; off the front is a jump, off the side a drop.
    ride_top(dt) {
      const v = this.top;
      if (!v) return;
      const h = this.top_h();
      const off = (air, hop) => { this.top = null; this.air = this.air_full = air; this.air_base = h; this.air_hop = hop; };
      if (v.wrecked || !this.vehicles.includes(v)) { off(0.8, 0.8); this.say("CLEAR OF IT!"); return; }
      this.x += v.x - this.top_x; this.to_x += v.x - this.top_x;
      this.top_x = v.x;
      // (it speeds up under the bike, so there is time to enjoy the roof)
      v.speed += Math.max(-6 * dt, Math.min(6 * dt, Math.max(v.cruise, this.speed - 4.5) - v.speed));
      const along = this.y - v.y;
      if (along < -v.h / 2 - 0.7) { this.top = null; return; }         // slid back down the ramp
      if (Math.abs(this.x - v.x) > v.w / 2 + 0.1) {
        if (h > 0.15) off(0.25 + 0.2 * h, 0.12); else this.top = null;
        return;
      }
      if (along > v.h / 2 - BIG.cab) {
        off((0.6 + 0.03 * this.speed) * (this.low_gravity(0.6 + 0.03 * this.speed) > 1 ? 1.35 : 1), null);
        v.cruise = Math.max(3, Math.min(v.cruise, this.speed - 5));     // (it falls back, to be clear of the landing)
        v.speed = Math.min(v.speed, Math.max(3, this.speed - 4));
        this.earn(250);
        this.gain("jump");
        this.events.push(["jump", this.x, "launch"]);
        this.say("OVER THE TOP!");
      }
    }

    // The traffic of the road the bike is about to land on, at (x, y), opens a gap for it.
    make_room(list, x, y, dt) {
      for (const v of list) {
        if (v.obstacle || v.wrecked || Math.abs(v.x - x) > 0.95) continue;
        const d = v.y + v.speed * this.air - y;
        if (d >= -1 ? d < 10 + v.h / 2 : d > -3.5 - v.h / 2) v.y += (d >= -1 ? 1 : -1) * 9 * dt;       // (more room ahead than behind)
      }
    }

    in_tunnel(y, pad = 0) {
      return (this.tunnels || []).some(([a, b]) => y > a - pad && y < b + pad) || (this.unders || []).some((u) => y > u.a - pad && y < u.b + pad) ||
        (this.portals || []).some((p) => Math.abs(y - p.y) < pad);      // (and clear of the portals)
    }

    // --- the moon, and Mars ---------------------------------------------------------------
    // Which world the road is on at y: "earth", "moon" or "mars"; and where that stretch of it begins.
    world_at(y) { let w = this.first_world; for (const p of this.portals) if (y >= p.y) w = p.to; return w; }
    world_from(y) { let a = -1e9; for (const p of this.portals) if (y >= p.y) a = p.y; return a; }
    // (Mars has aliens for police)
    name_of(kind) { return (({ mars: { police: "ALIEN", federal: "ALIEN BRUTE" },
                                ponies: { police: "PONY POLICE", federal: "DARK UNICORN", rogue: "THE WHITE UNICORN" },
                                bosch: [{ police: "THREE-HEADED BIRD", federal: "THE BEAST", rogue: "THE TREE MAN" },
                                        { police: "THE HOWLER", federal: "THE OWL", rogue: "THE TREE MAN" },
                                        { police: "DEMON KNIGHT", federal: "THE PRINCE OF HELL", rogue: "THE TREE MAN" }][Math.round(this.bosch_part(this.y))] })[this.world_at(this.y)] || {})[kind] || HUNTER[kind].name; }
    // How much longer a jump of so many seconds lasts here (not in the glass tunnels: there is a roof).
    low_gravity(air) {
      const more = { moon: MOON.jump, mars: MARS.jump }[this.world_at(this.y)] || 1, lands = this.y + this.dir * this.speed * air * more;
      return more > 1 && this.road === 0 && (this.in_tunnel(this.y) || this.in_tunnel(lands)) ? 1 : more;
    }
    // How far ahead the next portal is (null: there are no more).
    portal_ahead() {
      const p = this.portals.find((o) => o.y > this.y);
      return p ? p.y - this.y : null;
    }
    // Meteors: one picks a spot ahead, its ring shows on the road, and a moment later it lands there.
    meteors_step(dt) {
      for (const m of this.meteors) {
        m.t -= dt;
        if (m.t <= 0) this.explode(m.x, m.y, { size: 1.1 });
      }
      this.meteors = this.meteors.filter((m) => m.t > 0);
      if (!this.spec.meteors || this.world_at(this.y) !== this.spec.world || this.dir < 0 || this.cross) return;
      this.next_meteor -= dt;
      if (this.next_meteor > 0) return;
      const r = this.rng, y = this.y + this.speed * MOON.fall + r.uniform(-1, 8);
      this.next_meteor = r.uniform(...this.spec.meteors);
      if (this.road === 0 && this.in_tunnel(y, 3)) return;                      // (the glass tunnels keep them out)
      const lane = r.random() < 0.55 ? Math.trunc(this.x) : r.randrange(this.lanes);
      this.meteors.push({ x: lane + 0.5, y, t: MOON.fall });
      this.events.push(["whistle", lane + 0.5, "meteor"]);
    }
    // Rainbows over the road, one every so often: a heart back for going under one. And ponies neigh.
    ponies_step(dt) {
      this.rainbows = this.rainbows.filter((o) => o.y > this.y - 40);
      if (!this.spec.rainbows || this.world_at(this.y) !== this.spec.world) return;
      if (this.next_rainbow == null) this.next_rainbow = this.y + 150;
      if (this.y + 130 > this.next_rainbow) {
        if (this.in_tunnel(this.next_rainbow, 14)) this.next_rainbow += 20;
        else if (this.next_rainbow < this.y0 + this.spec.length - 20) {
          this.rainbows.push({ y: this.next_rainbow, past: false });
          this.next_rainbow += this.spec.rainbows;
        }
      }
      for (const o of this.rainbows) if (!o.past && this.road === 0 && this.dir > 0 && this.y >= o.y) {
        o.past = true;
        const hurt = this.health < this.max_health;
        this.health = Math.min(this.max_health, this.health + 1);
        this.earn(500);
        this.events.push(["shimmer", this.x, "rainbow"]);
        this.say(hurt ? "RAINBOW! A HEART BACK" : "RAINBOW! +500");
      }
      this.next_neigh -= dt;
      if (this.next_neigh > 0) return;
      this.next_neigh = this.rng.uniform(3, 7);
      const near = this.vehicles.find((v) => Math.abs(v.y - this.y) < 14 && !v.obstacle && (v.kind === "car" || isHunter(v.kind)));
      if (near) this.events.push(["whistle", near.x, "neigh"]);
    }
    // Where in the painting y is: 0 paradise, 1 the garden, 2 hell, and in between where one becomes the next.
    // (a ride that began in a panel has nothing of the one before it)
    bosch_ends() {
      const p = this.spec.panel || 0, next = this.y0 + this.spec.length, here = this.y0 > 0 ? this.y0 : -1e6, garden = STAGES.find((s) => s.panel === 1).length;
      return [[next, next + garden], [here, next], [here - garden, here]][p];
    }
    bosch_part(y) {
      if (this.spec.world !== "bosch") return 0;
      const s = (at) => { const t = Math.max(0, Math.min(1, (y - at) / BOSCH.blend / 2 + 0.5)); return t * t * (3 - 2 * t); };
      const [a, b] = this.bosch_ends();
      return s(a) + s(b);
    }
    bosch_step(dt) {
      const here = this.spec.world === "bosch" && this.world_at(this.y) === "bosch", r = this.rng;
      if (this.air <= 0) this.floating = false;
      if (!here) { this.bubbles = []; this.ears = []; return; }
      const part = Math.round(this.bosch_part(this.y));
      if (part > this.part) {
        this.part = part;
        this.events.push(["gong", this.x, part === 2 ? "hell" : "choir"]);
      }
      const free = this.air <= 0 && !this.top && !this.cross && !this.lifting && this.turning <= 0 && this.state === "ride";
      const meets = (o, [w, l]) => Math.abs(o.x - this.x) < w && Math.abs(o.y - this.y) < l;
      for (const o of this.bubbles) {
        o.t += dt; o.x = o.x0 + 0.35 * Math.sin(o.from + o.t * 1.1);
        if (!free || this.floating || !meets(o, BOSCH.bubble)) continue;
        o.y = -1e9; this.floating = true;
        this.air = this.air_full = BOSCH.floats; this.air_base = 0; this.air_hop = null;
        this.earn(300); this.gain("jump");
        this.events.push(["jump", this.x, "bubble"]);
        this.say("INTO THE BUBBLE! +300");
      }
      for (const o of this.ears) {
        o.t += dt; o.x = this.lanes / 2 + (this.lanes / 2 - 0.3) * Math.sin(o.from + o.t * 0.8); o.way = Math.cos(o.from + o.t * 0.8);
        if (!free || this.hurt > 0 || !meets(o, BOSCH.ears)) continue;
        this.crash(null); this.events.push(["hit", o.x, "ears"]);
      }
      this.bubbles = this.bubbles.filter((o) => Math.abs(o.y - this.y) < 110); this.ears = this.ears.filter((o) => Math.abs(o.y - this.y) < 110);
      if (this.dir < 0 || this.cross) return;
      const [, hell] = this.bosch_ends();
      this.next_bubble -= dt;
      if (this.next_bubble <= 0) {
        const y = this.y + r.uniform(48, 62);
        if (!this.spec.bubbles || this.in_tunnel(y, 14) || y > hell) this.next_bubble = 1;
        else {
          this.next_bubble = r.uniform(...this.spec.bubbles);
          const x0 = r.randrange(this.lanes) + 0.5;
          this.bubbles.push({ x: x0, x0: Math.max(0.9, Math.min(this.lanes - 0.9, x0)), y, t: 0, from: r.uniform(0, 2 * Math.PI) });
        }
      }
      if (!this.spec.ears) return;
      this.next_ears -= dt;
      if (this.next_ears > 0) return;
      const y = this.y + r.uniform(52, 72);
      if (this.in_tunnel(y, 12)) { this.next_ears = 1; return; }
      this.next_ears = r.uniform(...this.spec.ears);
      this.ears.push({ x: this.lanes / 2, y, t: 0, from: r.uniform(0, 2 * Math.PI), way: 1 });
      this.events.push(["whistle", this.x, "ears"]);
    }
    // Sandstorms come and go; dust devils wander across the road, and throw the bike if it meets one.
    mars_step(dt) {
      const here = this.spec.devils && this.world_at(this.y) === this.spec.world, r = this.rng;
      this.storm_for = here ? Math.max(0, this.storm_for - dt) : 0;
      this.storm = Math.max(0, Math.min(1, this.storm + (this.storm_for > 0 ? 0.7 : -0.5) * dt));
      for (const d of this.devils) {
        d.t += dt;
        d.x = this.lanes / 2 + 2.1 * Math.sin(d.from + d.t * 0.75);
        if (!here || this.air > 0 || this.top || this.hurt > 0 || this.cross || this.turning > 0) continue;
        if (Math.abs(d.x - this.x) > MARS.reach[0] || Math.abs(d.y - this.y) > MARS.reach[1]) continue;
        this.air = this.air_full = MARS.throws; this.air_base = 0; this.air_hop = null;
        this.to_x = Math.max(this.half_w(), Math.min(this.lanes - this.half_w(), this.x + (this.x >= this.lanes / 2 ? -1 : 1) * 1.6));
        this.shake = Math.max(this.shake, 0.5);
        this.events.push(["jump", this.x, "devil"]);
        this.say("A DUST DEVIL!");
        d.y = -1e9;
      }
      for (const v of this.vehicles) {
        if (v.kind !== "predator" || v.wrecked) continue;
        const ahead = (v.y - this.y) * this.dir;
        v.cloaked = ahead > PREDATOR.seen;
        if (ahead > PREDATOR.locks) v.to_x = Math.max(0.5, Math.min(this.lanes - 0.5, this.x));
        else if (!v.locked) { v.locked = true; v.to_x = v.x; this.events.push(["whistle", v.x, "pounce"]); }
      }
      this.devils = this.devils.filter((d) => Math.abs(d.y - this.y) < 110);
      if (!here || this.dir < 0) return;
      this.next_storm -= dt;
      if (this.next_storm <= 0) {
        this.storm_for = MARS.storm; this.next_storm = MARS.storm + r.uniform(...this.spec.storms);
        this.events.push(["hiss", this.x, "storm"]);
        this.say("SANDSTORM!", { seconds: 1.8 });
      }
      this.next_predator -= dt;
      if (this.next_predator <= 0 && !this.cross) {
        this.next_predator = r.uniform(...this.spec.predators);
        const v = new Vehicle("predator", r.randrange(this.lanes) + 0.5, this.y + PREDATOR.from, -r.uniform(...PREDATOR.speed));
        v.far = true; v.cloaked = true;
        this.vehicles.push(v);
        this.events.push(["whistle", v.x, "predator"]);
        this.say("SOMETHING IS HUNTING YOU ...", { seconds: 1.8 });
      }
      this.next_devil -= dt;
      if (this.next_devil > 0 || this.cross) return;
      const y = this.y + r.uniform(50, 75);
      if (this.in_tunnel(y, 12)) { this.next_devil = 1; return; }
      this.next_devil = r.uniform(...this.spec.devils);
      this.devils.push({ x: this.lanes / 2, y, t: 0, from: r.uniform(0, 2 * Math.PI) });
    }

    // --- the underground -----------------------------------------------------------------
    // Where the road runs underground, from this stage on: { a, b: from, to; s: the stage }.
    plan_unders() {
      const was = this.unders.filter((u) => u.s <= this.stage);
      this.unders = was;
      let y = this.y0;
      this.portals = this.portals.filter((p) => p.y <= y);      // (the ones it has been through)
      for (let s = this.stage; s < STAGES.length; s++) {
        const b = y + STAGES[s].length;
        const now = was.find((u) => u.s === s);
        if (now) now.b = b;
        else if (STAGES[s].under) this.unders.push({ a: s === this.stage ? y - 60 : y, b, s });      // (begun down there: no way in to see)
        if (s > this.stage && world_of(s) !== world_of(s - 1)) this.portals.push({ y, to: world_of(s), from: world_of(s - 1) });
        y = b;
      }
    }
    under_at(y) { return this.unders.find((u) => y >= u.a && y < u.b) || null; }
    no_cars(y) { return this.unders.some((u) => y > u.a - 75 && y < u.b + 8); }

    // The tracks with no train on them and nothing in the way.
    free_tracks() {
      return py.range(this.lanes).filter((l) => !this.vehicles.some((v) => Math.trunc(v.x) === l &&
        (v.kind === "train" || ((v.kind === "barrier" || v.kind === "barrel") && (v.y - this.y) * this.dir > -2))));
    }
    // Can track t be taken too? Beside every taken track there must still be an empty one.
    can_take(t, free = this.free_tracks()) {
      const left = free.filter((l) => l !== t);
      return free.includes(t) && left.length >= 2 && py.range(this.lanes).every((l) => left.some((f) => Math.abs(f - l) <= 1));
    }

    rails(dt) {
      for (const v of this.vehicles) {
        if (v.kind !== "train") continue;
        const u = this.under_at(v.y);
        if (v.speed > 0 && (!u || v.y + v.h / 2 > u.b - 10)) v.speed = Math.max(0, v.speed - 14 * dt);      // the end of the line
      }
      for (const u of this.unders) for (const v of this.vehicles) {        // the highway's last cars hurry off
        if ((v.kind !== "car" && v.kind !== "truck") || v.wrecked || v.oncoming || v.y < u.a - 40 || v.y > u.b) continue;
        v.speed = Math.min(24, v.speed + 8 * dt);
        if (v.y > u.a + 10 && v.y - this.y > 35 && this.top !== v) v.y = -1e9;
      }
      if (this.carried) return;
      this.next_train -= this.speed * dt;
      if (this.next_train > 0) return;
      this.next_train = 3;
      const r = this.rng, mid = this.y + this.dir * (TRAIN.ahead + 8), u = this.under_at(mid);
      if (!u || mid - 9 < u.a + 10 || mid + 9 > u.b - 10) return;
      const cfg = harden(STAGES[u.s], u.s, this.difficulty).trains;
      if (this.vehicles.filter((v) => v.kind === "train").length >= cfg.most) return;
      const free = this.free_tracks(), able = free.filter((t) => this.can_take(t, free));
      if (!able.length) return;
      const mine = Math.trunc(this.x), t = able.includes(mine) && r.random() < 0.35 ? mine : r.choice(able);
      const roll = r.random(), room = u.b - mid > 130;
      const speed = roll < cfg.against ? -r.uniform(7, 10) : roll < cfg.against + cfg.parked || !room ? 0 : r.uniform(5, 7.5);
      const v = new Vehicle("train", t + 0.5, mid, speed);
      v.ramp = speed > 0 && this.dir > 0 && r.random() < cfg.ramp;
      v.cars = v.ramp ? TRAIN.ramp_cars : r.choice([2, 3, 3]);
      v.h = v.cars * TRAIN.car + (v.ramp ? BIG.ramp : 0);
      v.line = r.randrange(5);                         // (its colour)
      v.far = true;
      this.vehicles.push(v);
      this.next_train = r.uniform(...cfg.gap);
    }

    // On the tracks: a jump ramp, sometimes with a barrier past it, or barrels; never in the only way through.
    place_on_tracks(y) {
      const r = this.rng, free = this.free_tracks(), able = free.filter((t) => this.can_take(t, free)), choice = r.random();
      const add = (kind, lane, at, dx = 0.0) => this.vehicles.push(new Vehicle(kind, lane + 0.5 + dx, at, 0.0));
      if (choice < 0.4 || !able.length) { if (free.length) add("ramp", r.choice(free), y); return; }
      const t = r.choice(able);
      if (choice < 0.75) { add("ramp", t, y - 2.2); add("barrier", t, y); }
      else for (let i = 0; i < 2; i++) add("barrel", t, y + i * 0.6, r.uniform(-0.2, 0.2));
    }

    // Something runs into a train, or a train into it: the train goes on.
    into_train(o, train) {
      if (o.kind === "train" || o.wrecked || o.kind === "oil" || o.kind === "carrier") return;
      if (o.kind === "barrel") this.wreck(o);
      else if (o.kind === "bomb") { if (o.armed <= 0) this.wreck(o); }
      else if (o.obstacle) { this.burst(o.x, o.y, 8); o.y = -1e9; }
      else if (isHunter(o.kind)) this.crash_into(o, train);
      else this.wreck(o);
    }

    // A chaser keeps off the trains, unless it is ramming: round the one ahead, not into the one beside it.
    mind_trains(v, x0, dt) {
      if (v.state === "ram" || v.state === "skid") return;
      for (const t of this.vehicles) {
        if (t.kind !== "train") continue;
        const need = (t.w + v.w) / 2 + 0.04, gap = t.y - t.h / 2 - (v.y + v.h / 2);
        if (Math.abs(t.y - v.y) < (t.h + v.h) / 2 + 0.4) {
          if (Math.abs(x0 - t.x) >= need - 0.05 && Math.abs(v.x - t.x) < need) v.x = t.x + (x0 >= t.x ? 1 : -1) * need;
        } else if (gap > 0 && gap < 4 + Math.max(0, v.speed - t.speed) * 1.1 && Math.abs(v.x - t.x) < need) {
          const free = this.free_tracks();
          if (free.length) {
            const to = py.min_by(free, (l) => Math.abs(l + 0.5 - x0)) + 0.5, most = HUNTER[v.kind].steer * 1.8 * dt;
            v.x = x0 + Math.max(-most, Math.min(most, to - x0));
          }
          if (gap < 5) v.speed = Math.max(Math.max(0, t.speed), v.speed - 16 * dt);
        }
      }
    }

    // The bridge stops where the road goes underground, or through the portal: down to the highway, ramp or no ramp.
    bridge_end() {
      if (this.road !== 1 || this.cross || this.air > 0 || this.top || this.dir < 0 || this.turning > 0) return;
      const u = this.unders.find((o) => o.b > this.y), near = 2 * this.speed + 14, portal = this.portal_ahead();
      const to_portal = portal != null && portal <= near;
      if (!to_portal && (!u || u.a - this.y > near)) return;
      this.leap_across({});
      this.say(to_portal ? "THE BRIDGE ENDS: DOWN TO THE PORTAL!" : "THE BRIDGE ENDS: DOWN TO THE SUBWAY!", { seconds: 1.8 });
    }

    // The road has more lanes from here (or fewer): its middle stays where it was, so everything keeps its place in
    // the world, half the new lanes coming in on either side; what comes the other way goes over to the new left.
    widen(lanes) {
      const by = (lanes - this.lanes) / 2;
      this.lanes = lanes;
      if (!by) return;
      const on = (x, w = 0.5) => Math.max(w / 2, Math.min(lanes - w / 2, x));
      this.x = on(this.x + by, this.half_w() * 2); this.to_x = on(this.to_x + by, this.half_w() * 2);
      for (const v of [...this.vehicles, ...this.others]) {
        const d = v.oncoming && !isChaser(v.kind) ? 0 : by;
        v.x = on(v.x + d, v.w); if (v.to_x != null) v.to_x = on(v.to_x + d, v.w);
      }
      for (const j of this.jumpers) j.x += by;
      for (const list of [this.bullets, this.sparks, this.blasts, this.pulses, this.shots]) for (const b of list) b[0] += by;
    }

    // Into the next stage without stopping: the same road, the same traffic, on it goes; its own
    // rules from here (more chasers, oncoming lanes ...), the hearts refilled, the ammo topped up.
    next_stage() {
      const done = this.stage + 1;
      this.stage += 1;
      this.y0 = this.y;
      this.plan_unders();
      this.spec = harden(STAGES[this.stage], this.stage, this.difficulty);
      this.widen(this.spec.lanes || LANES);
      this.base_oncoming = this.spec.oncoming;
      if (this.road === 1) this.spec = { ...this.spec, oncoming: this.bridge_flow < 0 ? this.lanes : 0 };
      this.health = this.max_health;
      for (const k of Object.keys(AMMO)) this.ammo[k] = Math.max(this.ammo[k], AMMO[k]);
      this.rogue_sent = false;
      this.next_hunter = Math.min(this.next_hunter, 4);
      this.next_obstacle = Math.max(this.next_obstacle, this.y + 25);
      this.stage_banner = 3.5;
      this.portal_seen = false;
      if (world_of(this.stage) !== world_of(this.stage - 1)) {
        this.messages = this.messages.filter(([t]) => !t.includes("PORTAL"));
        this.next_meteor = 5.0; this.next_devil = 4.0; this.next_storm = 9.0; this.next_predator = 8.0;
        this.meteors = []; this.next_rainbow = null;
        this.bubbles = []; this.next_bubble = 5.0; this.ears = []; this.next_ears = 2.0; this.part = this.spec.panel || 0;
        this.events.push(["shimmer", this.x, "through"]);
      }
      this.earn(1000);
      this.events.push(["gong", this.x, "stage"]);
      this.say(`STAGE ${done} CLEAR  +1000`, { seconds: 2.5 });
    }

    // Up the ramp under an overpass, onto it, turning in the air to ride it.
    lift_off(ramp) {
      const o = ramp.over;
      ramp.passed = true;
      const y1 = o.y + OVERPASS.onto;
      this.air = this.air_full = Math.max(1.0, Math.min(2.6, (y1 - this.y) * 0.95 / Math.max(6, this.speed)));
      this.lifting = { y0: this.y, y1, side: o.side, x0: this.x, over: o };
      this.to_x = this.x;
      this.events.push(["jump", this.x, "launch"]);
      this.earn(400);
      this.gain("jump");
      this.say(o.side < 0 ? "UP AND LEFT, ONTO THE CROSSING!" : "UP AND RIGHT, ONTO THE CROSSING!", { seconds: 1.8 });
    }

    // On the overpass: it is the road now, running off in its own direction, with its own traffic.
    land_lift() {
      const l = this.lifting;
      this.lifting = null;
      this.y = l.y1;
      const o = l.over || { y: l.y1 - OVERPASS.onto, cars: [], oncoming: 0 };
      this.legs.push({ y: o.y, side: l.side });
      const left = this.vehicles.filter((v) => isHunter(v.kind) && !v.wrecked && Math.abs(v.y - this.y) < 30).length;
      this.road = 0; this.cross = null;
      this.x = this.to_x = this.lanes / 2;
      this.below = [...this.vehicles.map((v) => [v, 0]), ...this.others.map((v) => [v, 1])].filter(([v]) => v.y > -1e8);
      this.below_t = 8;
      this.fresh = 5;
      // (the crossing road's traffic was on its way all along: it is the traffic now)
      this.vehicles = (o.cars || []).filter((v) => !(Math.abs(v.x - this.x) < 0.9 && Math.abs(v.y - this.y) < 1.8));
      for (const v of this.vehicles) v.far = true;
      this.others = [];
      this.bullets = []; this.shots = []; this.jumpers = [];
      this.overpasses = this.overpasses.filter((p) => p !== o && p.y > this.y + 40);
      this.base_oncoming = o.oncoming || 0;
      this.spec = { ...this.spec, oncoming: this.base_oncoming };
      while (this.vehicles.filter((v) => !v.obstacle).length < 3) {
        const n = this.vehicles.length;
        this.spawn_traffic({ ahead: this.rng.uniform(46, 58) });
        if (this.vehicles.length === n) break;
      }
      this.next_leap = Math.max(this.next_leap, o.y + OVERPASS.clear);
      this.next_big = Math.max(this.next_big, this.y + 10);
      this.next_obstacle = Math.max(this.next_obstacle, this.y + 40);
      this.next_hunter = Math.max(this.next_hunter, 3);
      if (left) this.earn(250 * left);
      if (left) this.say(left > 1 ? `LOST ${left} OF THEM!` : "LOST THEM!", { seconds: 1.8 });
    }

    // Landed on the other road: its traffic is the traffic now; the chasers are left on the old one.
    land_across() {
      const c = this.cross;
      this.cross = null;
      this.road = c.to;
      this.x = this.to_x = c.x1;
      const left = this.vehicles.filter((v) => isHunter(v.kind) && !v.wrecked && Math.abs(v.y - this.y) < 25).length;
      [this.vehicles, this.others] = [this.others, this.vehicles];
      for (const list of [this.vehicles, this.others]) for (const v of list.filter((o) => o.kind === "ghost")) list.splice(list.indexOf(v), 1);
      this.vehicles = this.vehicles.filter((v) => !(Math.abs(v.x - this.x) < 0.8 && Math.abs(v.y - this.y) < 1.8));   // (room to land)
      for (const v of this.vehicles) v.far = true;
      this.fresh = 5;
      this.bullets = []; this.shots = []; this.jumpers = []; this.meteors = []; this.devils = [];
      this.spec = { ...this.spec, oncoming: this.road === 1 ? (this.bridge_flow < 0 ? this.lanes : 0) : this.base_oncoming };
      if (this.road === 1 && this.bridge_flow < 0) this.say("ONCOMING TRAFFIC ON THE BRIDGE!", { seconds: 1.8 });
      if (this.road === 0) this.bridge_flow = this.rng.random() < 0.4 ? -1 : 1;   // (the next bridge may run the other way)
      if (left) { this.earn(250 * left); this.say(left > 1 ? `LOST ${left} OF THEM!` : "LOST THEM!", { seconds: 1.6 }); }
    }

    jump(ramp) {
      const air = AIR[0] + AIR[1] * this.speed;
      this.air = this.air_full = air * this.low_gravity(air);
      ramp.passed = true;
      this.events.push(["jump", this.x, "launch"]);
      this.earn(150);
      this.gain("jump");
      this.say("AIR!");
    }

    traffic_and_hunters(dt, { hunters = true } = {}) {
      const spec = this.spec;
      this.rails(dt);
      const cars = this.vehicles.filter((v) => (v.kind === "car" || v.kind === "truck") && !v.wrecked);
      if (cars.length < this.traffic_wanted()) this.spawn_traffic();
      const in_the_way = (x, v) => this.vehicles.some((o) => o.obstacle && !PICKUPS.includes(o.kind) &&
                                                       Math.abs(o.x - x) < 0.6 && 0 < o.y - v.y && o.y - v.y < (v.ramp ? 26 : 14));
      for (const v of cars) {
        if (v.oncoming || v.obstacle) continue;
        const lane = Math.trunc(v.to_x);
        const blocked = in_the_way(v.x, v);
        if (blocked && v.blink <= 0 && Math.abs(v.x - v.to_x) < 0.05) {
          for (const nl of this.rng.sample([lane - 1, lane + 1], 2)) {
            const near_bike = Math.abs(nl + 0.5 - this.x) < 0.8 && Math.abs(v.y - this.y) < 4.0;
            if (spec.oncoming <= nl && nl < this.lanes && !near_bike && this.lane_free(nl, v.y, 2.5, { ignore: v }) &&
                !in_the_way(nl + 0.5, v)) {
              v.blink = 0.4; v.next_lane = nl;
              break;
            }
          }
          continue;
        }
        if (v.blink > 0) {
          v.blink -= dt;
          if (v.blink <= 0) {
            if (Math.abs(v.next_lane + 0.5 - this.x) > 0.8 || Math.abs(v.y - this.y) > 3.0) v.to_x = v.next_lane + 0.5;
          }
        } else if (!v.ramp && Math.abs(v.x - v.to_x) < 0.05 && this.rng.random() < dt * 0.08) {
          const step = this.rng.choice([-1, 1]);
          const nl = lane + step;
          const clear_of_bike = Math.abs(nl + 0.5 - this.x) > 0.8 || Math.abs(v.y - this.y) > 3.5;
          if (spec.oncoming <= nl && nl < this.lanes && clear_of_bike && this.lane_free(nl, v.y, 3.0, { ignore: v })) {
            v.blink = 1.2; v.next_lane = nl;
          }
        }
      }
      if (this.dir > 0 && !this.carried && this.y + 50 > this.next_big) {        // a ramp truck
        const lane = this.rng.randrange(Math.min(spec.oncoming, this.lanes - 1), this.lanes);
        if (spec.oncoming >= this.lanes || this.in_tunnel(this.next_big + 20, 50)) this.next_big += 20;
        else if (this.lane_free(lane, this.y + 52, 8)) {
          const v = new Vehicle("truck", lane + 0.5, this.y + 52, this.rng.uniform(6, 7.5));
          v.ramp = true; v.h = BIG.h;
          this.vehicles.push(v);
          this.next_big = this.y + 50 + this.rng.uniform(...BIG.every);
        } else this.next_big += 4;
      }
      if (this.y + 32 > this.next_shard) {
        // (underground they lie on an empty track)
        const some = () => (this.under_at(this.next_shard) ? this.rng.choice(this.free_tracks()) : this.rng.randrange(this.lanes));
        let lane = some();
        const n = this.rng.choice([1, 3, 3, 5]);
        for (let i = 0; i < n; i++) {
          if (this.lane_free(lane, this.next_shard + i * 1.5, 0.8))
            this.vehicles.push(new Vehicle("shard", lane + 0.5, this.next_shard + i * 1.5, 0.0));
        }
        if (this.rng.random() < 0.18) {
          lane = some();
          if (this.lane_free(lane, this.next_shard + 9, 1.0)) this.vehicles.push(new Vehicle("repair", lane + 0.5, this.next_shard + 9, 0.0));
        }
        if (this.rng.random() < 0.22) {
          lane = some();
          if (this.lane_free(lane, this.next_shard + 15, 1.0)) this.vehicles.push(new Vehicle("crate", lane + 0.5, this.next_shard + 15, 0.0));
        }
        this.next_shard += this.rng.uniform(22, 40);
      }
      if (this.y + 32 > this.next_obstacle && this.next_obstacle < this.y0 + spec.length - 20) {
        this.place_obstacles(this.next_obstacle);
        this.next_obstacle += this.rng.uniform(...spec.obstacles);
      }
      if (this.dir > 0 && this.y + 45 > this.next_leap && this.next_leap < this.y0 + spec.length - 40 && !this.carried) {
        const lane = this.road === 0 ? this.lanes - 1 : 0;
        if (this.in_tunnel(this.next_leap, 25) || (this.road === 0 && (this.in_tunnel(this.next_leap + 130) || (this.portal_ahead() != null && this.y + this.portal_ahead() - this.next_leap < 180)))) this.next_leap += 15;
        else if (this.lane_free(lane, this.next_leap, 6)) {
          this.vehicles.push(new Vehicle("leap", lane + 0.5, this.next_leap, 0.0));
          this.next_leap += this.rng.uniform(...LEAP.every);
        } else this.next_leap += 8;
      }
      if (this.dir > 0 && this.road === 0 && !spec.world && this.y + OVERPASS.seen > this.next_overpass && this.next_overpass < this.y0 + spec.length - 60 && !this.carried) {
        const o = { y: this.next_overpass, side: this.rng.choice([-1, 1]), oncoming: this.rng.random() < 0.4 ? 2 : 0, cars: [] };
        const pace = py.range(this.lanes).map((l) => (l < o.oncoming ? -this.rng.uniform(6, 9) : this.rng.uniform(7, 11)));   // (one a lane: nobody catches up)
        for (let i = 0; i < Math.max(6, spec.traffic + 2); i++) {          // (the crossing road's own traffic, already on its way)
          const lane = this.rng.randrange(this.lanes), against = lane < o.oncoming;
          const y = o.y + this.rng.uniform(-78, 98);
          if (o.cars.some((c) => Math.abs(c.x - lane - 0.5) < 0.6 && Math.abs(c.y - y) < 5)) continue;
          o.cars.push(new Vehicle(this.rng.random() < spec.trucks && !against ? "truck" : "car", lane + 0.5, y, pace[lane]));
        }
        if (this.in_tunnel(o.y, OVERPASS.clear)) this.next_overpass += 20;
        else {
          this.overpasses.push(o);
          this.next_overpass += this.rng.uniform(...OVERPASS.every);
        }
      }
      for (const o of this.overpasses) {                     // the ramp up to it, once it is near
        const at = o.y - OVERPASS.ahead, lane = Math.floor(this.lanes / 2);
        if (o.ramp || this.road !== 0 || this.dir < 0 || at > this.y + 55 || at < this.y + 20) continue;
        if (!this.lane_free(lane, at, 8)) continue;
        o.ramp = new Vehicle("lift", lane + 0.5, at, 0.0);
        o.ramp.over = o;
        this.vehicles.push(o.ramp);
        this.next_leap = Math.max(this.next_leap, o.y + 40);
      }
      this.overpasses = this.overpasses.filter((o) => this.lifting || o.y > this.y - 60);
      const other_cars = this.others.filter((v) => v.kind === "car" || v.kind === "truck").length;
      if (other_cars < Math.max(3, spec.traffic - 2) && this.rng.random() < dt * 3) {
        const lane = this.rng.randrange(this.road === 1 ? Math.min(this.base_oncoming, this.lanes - 1) : 0, this.lanes), y = this.y + this.dir * this.rng.uniform(55, 88);
        const against = this.road === 1 ? lane < this.base_oncoming : this.bridge_flow < 0;   // (the other road's flow)
        if (!this.no_cars(y) && !this.others.some((o) => Math.abs(o.x - lane - 0.5) < 0.6 && Math.abs(o.y - y) < 5)) {
          const truck = this.rng.random() < spec.trucks;
          const sp = against ? -this.rng.uniform(6, 9) : truck ? this.rng.uniform(5, 7) : this.rng.uniform(7, 11);
          this.others.push(new Vehicle(truck && !against ? "truck" : "car", lane + 0.5, y, sp));
        }
      }
      if (!hunters || this.dir < 0) return;
      const chasers = this.vehicles.filter((v) => isChaser(v.kind) && !v.wrecked);
      for (const v of chasers) {
        if (v.kind !== "rogue" || v.stunned > 0 || Math.abs(v.y - this.y) > 18) continue;
        v.ghost_cool = (v.ghost_cool ?? this.rng.uniform(0.8, 1.8)) - dt;
        if (v.ghost_cool > 0 || chasers.filter((o) => o.kind === "ghost").length >= GHOST.at_once) continue;
        v.ghost_cool = this.rng.uniform(...GHOST.every);
        for (const side of [-1, 1]) {
          const x = Math.max(0.5, Math.min(this.lanes - 0.5, v.x + side * 1.1));
          const g = new Vehicle("ghost", x, v.y + this.rng.uniform(-0.6, 0.6), v.speed);
          g.life = GHOST.life; g.from = v;
          this.vehicles.push(g);
        }
        this.events.push(["shimmer", v.x, "ghosts"]);
        this.say(`${this.name_of("rogue")} SPLITS: GHOSTS!`, { seconds: 1.8 });
      }
      this.next_hunter -= dt;
      const count = (kind) => chasers.filter((v) => v.kind === kind).length;
      if (this.next_hunter <= 0) {
        this.next_hunter = spec.every;
        const room = ["police", "federal"].filter((k) => count(k) < spec[k]);
        if (room.length) {
          const kind = room.includes("police") && (room.length === 1 || this.rng.random() < 0.72) ? "police" : room[room.length - 1];
          this.send(kind);
        }
      }
      if (spec.rogue && !this.rogue_sent && this.progress() > 0.35) {
        this.rogue_sent = true;
        this.send("rogue");
      }
      for (const v of chasers) this.hunt(v, dt);
    }

    // Another one after the bike, coming up from behind.
    send(kind) {
      const free = this.under_at(this.y) ? this.free_tracks() : [];
      const lane = free.length ? this.rng.choice(free) : this.rng.randrange(Math.min(this.spec.oncoming, this.lanes - 1), this.lanes);
      this.vehicles.push(new Vehicle(kind, lane + 0.5, this.y - 13, this.speed + HUNTER[kind].catch));
      this.say(kind !== "rogue" ? `${this.name_of(kind)} BEHIND` : `${this.name_of("rogue")}!`, { seconds: 2.0 });
      if (kind === "rogue") this.events.push(["gong", this.x, "rogue"]);
    }

    // A chaser: catch up, pull alongside, flash, swerve into whoever it is after.
    hunt(v, dt) {
      const spec = HUNTER[v.kind];
      if (v.kind === "rogue") {
        if (v.prey != null && (v.prey.wrecked || !this.vehicles.includes(v.prey))) v.prey = null;
        if (v.prey == null && v.state === "chase" && this.rng.random() < dt * 0.5) {
          const near = this.vehicles.filter((o) => (o.kind === "police" || o.kind === "federal") && !o.wrecked &&
                                            Math.abs(o.y - v.y) < 10);
          if (near.length) v.prey = py.min_by(near, (o) => Math.abs(o.y - v.y));
        }
      }
      const prey = v.prey || this;
      const dy = prey.y - v.y;
      let side = v.x >= prey.x ? 1 : -1;
      v.timer -= dt;
      if (v.stunned > 0) {
        v.speed += Math.max(-6 * dt, Math.min(6 * dt, this.speed - 4 - v.speed));
        return;
      }
      this.take_aim(v, prey, dt);
      const catch_ = spec.catch;
      const x0 = v.x;
      v.bump = Math.max(0, (v.bump || 0) - dt);
      if (v.state === "chase") {
        v.speed += Math.max(-6 * dt, Math.min(6 * dt, prey.speed + Math.max(-3.0, Math.min(catch_, dy * 1.5)) - v.speed));
        let want = prey.x + side * 0.85;
        if (!(0.35 < want && want < this.lanes - 0.35)) { want = prey.x - side * 0.85; side = -side; }
        v.x += Math.max(-spec.steer * dt, Math.min(spec.steer * dt, want - v.x));
        if (Math.abs(dy) < 0.5) { v.state = "beside"; v.timer = this.rng.uniform(...spec.beside); }
      } else if (v.state === "beside") {
        v.speed += Math.max(-8 * dt, Math.min(8 * dt, prey.speed + dy * 3 - v.speed));
        if (v.timer <= 0) { v.state = "warn"; v.timer = spec.warn; }
      } else if (v.state === "warn") {
        v.speed += Math.max(-8 * dt, Math.min(8 * dt, prey.speed + dy * 3 - v.speed));
        if (v.timer <= 0) {
          v.state = "ram"; v.timer = 0.4; v.hit_this_ram = false;
          v.vx = -side * spec.lunge;
          this.events.push(["whistle", v.x, "screech"]);
        }
      } else if (v.state === "ram") {
        if (v.timer <= 0) {
          if (!v.hit_this_ram && prey === this && Math.abs(v.y - this.y) < 3) {
            // The bike got out of the way: the chaser can't stop, and skids on across the road.
            v.state = "skid"; v.timer = 0.55; v.vx *= 0.85;
            this.events.push(["swish_kick", v.x, "screech"]);
            this.earn(150); this.gain("near");
            this.say("DODGED!");
          } else {
            v.vx = 0.0;
            v.state = "back"; v.timer = 1.0;
          }
        }
      } else if (v.state === "skid") {
        v.vx *= 0.2 ** dt;
        v.speed += Math.max(-4 * dt, Math.min(4 * dt, this.speed - 3 - v.speed));
        if (v.timer <= 0) { v.vx = 0.0; v.state = "back"; v.timer = 1.0; }
      } else if (v.state === "back") {
        v.speed += Math.max(-6 * dt, Math.min(6 * dt, this.speed - 2 - v.speed));
        v.vx *= 0.3 ** dt;
        if (v.timer <= 0) v.state = "chase";
      }
      if (v.kind !== "rogue" && v.kind !== "ghost") {
        for (const o of this.vehicles) {
          if (o !== v && !o.oncoming && !o.obstacle && Math.abs(o.x - v.x) < (o.w + v.w) / 2 &&
              0 < o.y - v.y && o.y - v.y < (o.h + v.h) / 2 + 0.6) {
            // Too close and too fast behind it (it swerved in after the bike): no time to brake.
            if (o.y - v.y < (o.h + v.h) / 2 + 0.12 && v.speed - o.speed > 3.5 && !o.wrecked) this.crash_into(v, o);
            else v.speed = Math.min(v.speed, o.speed);
          }
        }
      }
      this.mind_trains(v, x0, dt);
      v.lat = dt > 0 ? (v.x - x0) / dt + v.vx : v.vx;
    }

    // Chaser h runs into vehicle o, chasing the bike: it hurts the chaser (the black cars take two,
    // the police one), shoves o, and counts for the bike when it happens near it.
    crash_into(h, o, { harm = 1 } = {}) {
      if (h.wrecked || (h.bump || 0) > 0) return;
      h.bump = 0.8;
      const away = h.x >= o.x ? 1 : -1;
      if (o.kind !== "train") {
        o.vx += -away * Math.min(2.4, 0.8 + Math.abs(h.lat || 0) * 0.4);
        o.speed *= 0.85;
      }
      if (o.kind === "car" && Math.abs(h.lat || 0) > 3) this.wreck(o);
      this.events.push(["power", h.x, "crash"]);
      this.burst((h.x + o.x) / 2, (h.y + o.y) / 2, 12);
      this.shake = Math.max(this.shake, 0.25);
      h.hp -= harm;
      const near = Math.abs(h.y - this.y) < 20;
      if (h.hp <= 0) {
        this.wreck(h);
        if (near) {
          this.earn(500); this.takedowns += 1; this.gain("takedown");
          this.say(`${this.name_of(h.kind)} CRASHED!`, { seconds: 1.6 });
        }
      } else {
        h.state = "back"; h.timer = 1.3; h.vx = away * 1.6; h.aiming = 0; h.rounds = 0;
        if (near) { this.earn(200); this.say(o.kind === "train" ? "THEY HIT A TRAIN!" : this.world_at(this.y) === "ponies" ? "THEY HIT A PONY!" : this.world_at(this.y) === "bosch" ? "THEY HIT A CREATURE!" : "THEY HIT A CAR!"); }
      }
    }

    progress() { return Math.max(0, Math.min(1.0, (this.y - (this.y0 || 0)) / this.spec.length)); }
  }

  // The keys (the browser's e.key) and their commands.
  const KEYS = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "faster", ArrowDown: "slower",
                 " ": "focus", u: "turn", U: "turn", z: "kick_left", Z: "kick_left", x: "kick_right", X: "kick_right", f: "fire", F: "fire",
                 b: "bomb", B: "bomb", o: "oil", O: "oil", e: "emp", E: "emp", a: "left", d: "right", w: "faster", s: "slower" };

  // Colours: [a costume colour's name or a colour group, brightness, a light?].
  const BODY_COLOURS = ["steel", "gold", "green", "purple", "brown", "indigo", "red", "blue", "black", "white"];
  const MATERIALS = {
    glass: ["steel", 0.34, false], dark_glass: ["indigo", 0.3, false],
    head: [2, 1.0, true], tail: ["red", 1.0, true],
    bar_red: ["red", 1.0, true], bar_blue: ["blue", 1.0, true],
    wheel: ["steel", 0.4, false], stripe: ["black", 0.85, false],
    burnt: ["black", 0.42, false], ember: ["saffron", 0.85, true], shadow: [0, 0.3, false],
    bomb: ["black", 0.8, false], bomb_light: ["red", 1.0, true], bomb_shine: ["steel", 0.9, false],
    oil: ["indigo", 0.4, false], oil_sheen: ["purple", 0.6, false],
    crate: ["brown", 0.8, false], deck: ["steel", 0.34, false], deck_rib: ["steel", 0.55, false], crate_band: ["gold", 0.95, false],
    plate: ["white", 0.55, false], barrier_red: ["red", 0.9, false], barrier_white: ["white", 0.85, false],
    ramp: ["gold", 0.6, false], ramp_mark: ["gold", 1.0, false], grille: ["black", 0.7, false],
    barrel_side: ["saffron", 0.75, false], barrel_lid: ["red", 0.95, false], barrel_hot: ["gold", 1.0, true],
    tire: ["steel", 0.45, false], frame: [0, 1.0, false], bars: ["steel", 0.95, false],
    grip: ["steel", 0.6, false], lamp: [2, 1.0, true], bike_tail: ["red", 1.0, true],
    rider_helmet: ["white", 1.0, false], rider: ["black", 1.0, false], seat: ["black", 0.8, false],
    passenger_helmet: ["gold", 1.0, false], passenger: ["gold", 0.72, false],
  };
  for (const c of BODY_COLOURS) {
    MATERIALS["body_" + c] = [c, 0.45, false];
    MATERIALS["hood_" + c] = [c, 0.7, false];
    MATERIALS["roof_" + c] = [c, 1.0, false];
    MATERIALS["cargo_" + c] = [c, 0.62, false];
  }
  for (const m of ["body", "hood", "cargo", "roof", "bar_l", "bar_r"]) MATERIALS[m] = ["steel", 0.8, m.startsWith("bar")];

  // A vehicle's paint (as both Python views paint it: behind.screen_body).
  function screen_body(v) {
    if (v.kind === "police") return "blue";
    if (v.kind === "federal") return "black";
    if (v.kind === "rogue") return "white";
    if (v.kind === "carrier") return "red";
    if (v.kind === "truck") return ["steel", "red", "green"][Math.trunc(Math.abs(v.x * 5 + v.speed)) % 3];
    return ["steel", "gold", "green", "purple", "brown", "indigo", "red"][Math.trunc(Math.abs(v.x * 7 + v.speed * 3)) % 7];
  }

  MR.chase = { MOON, BOSCH, MARS, PREDATOR, world_of, TRAIN, OVERPASS, BIG, GAP, LEAP, GHOST, isChaser, TURN_TIME, TURN_SLOW, JUMPER, ROOF, j_hit, DIFFICULTY, DIFFICULTIES, harden, ROAD, COURSE_STEP, course, LANES, SPEED_MIN, SPEED_MAX, SPEED_START, SPEED_STEP, ACCEL, STEER, NUDGE, HEALTH, FORGIVE, FOCUS_TIME,
               GAINS, SHOT_COST, FAST_SHOT, SHOT_SPEED, SHOT_RANGE, SLOW, NEAR, KICK_REACH, KICK_COOLDOWN, INVULNERABLE, KMH,
               RAMP_ANGLE, RAMP_MIDDLE, AIR, BLAST, AMMO, AMMO_MAX, CRATE, BOMB_FUSE, BOMB_ARM, OIL_TIME, EMP_REACH,
               EMP_STUN, DRIFT, SIZES, CARRIER_WAIT, OBSTACLES, PICKUPS, MINE, GUNS, LANE_LONG, HUNTERS, HUNTER,
               STAGES, Vehicle, types_bike, overlap, Chase, KEYS, BODY_COLOURS, MATERIALS, screen_body };
})();

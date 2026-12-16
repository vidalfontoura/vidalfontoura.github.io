"use strict";
// The martial arts fight (fight.py, up to class LiveFight): poses, the ten arts, fighters
// who choose their own moves. LiveFight is in livefight.js.
// A pose is a set of joint angles in degrees, measured from straight down and positive
// toward the way the fighter faces: [upper arm, elbow] for the arms, [thigh, knee] for the
// legs. blade turns a held weapon. Where a fighter is comes separately (see M).
(function () {
  const { py, R: random } = MR;
  const { V_BOTTOM, V_TOP, _lerp, circle, disk, ellipse, limb, rays, segments, tint } = MR.shapes;
  const costumes = MR.costumes;
  const { OUTFITS } = MR.costumes;
  const { ARENAS, ARENA_NAMES, haze } = MR.arenas || {};
  const { Effects } = MR.effects || {};
  const { Figure } = MR.render || {};

  const isDict = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
  // Python == on poses (dicts of numbers and pairs): equal by value.
  function same(a, b) {
    if (a === b) return true;
    if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
    if (isDict(a) && isDict(b)) {
      const ka = Object.keys(a);
      return ka.length === Object.keys(b).length && ka.every((k) => k in b && same(a[k], b[k]));
    }
    return false;
  }
  const among = (x, list) => list.some((y) => same(x, y));   // Python's `x in (a, b, c)`
  // A weighted pick, as the Python loops do: r = random * total, subtract until <= 0.
  function pick(rnd, moves) {
    let r = rnd() * py.sum(moves.map((m) => m[1]));
    let name;
    for (const [n, w] of moves) {
      name = n;
      r -= w;
      if (r <= 0) break;
    }
    return name;
  }

  function stance({ lean = 0, fa = [70, 95], ba = [40, 110], fl = [25, 30], bl = [-22, 15], palm = 0.0, blade = 0.0 } = {}) {
    return { lean, fa, ba, fl, bl, palm, blade };
  }

  // A guard with the feet further apart: the middle of a step.
  function stride_pose(guard) {
    const p = { ...guard };
    p.fl = [guard.fl[0] + 14, guard.fl[1] + 8];
    p.bl = [guard.bl[0] - 12, Math.max(0, guard.bl[1] - 5)];
    return p;
  }

  // One step of a style's move: dx forward from where the move starts, face +1 toward the
  // opponent (-1 turned away, as in a spin), hit "hand", "back", "foot", "knee", "elbow" or
  // "weapon"; power strikes can knock down. Other keywords pass on to M.
  function S_(pose, { dx = 0.0, steps = 2, hit = null, tag = null, face = 1, power = false, ...kw } = {}) {
    return { p: pose, dx, steps, hit, tag, face, power, kw };
  }

  function A_(pose, { dx = 0.0, steps = 2, hit = "hand", power = false, ...kw } = {}) {
    return S_(pose, { dx, steps, hit, tag: "attack", power, ...kw });
  }

  // leaps: whether it does jumping kicks (by default, if it jumps at all).
  function art(name, guard, bounce, block, dodge, temper, moves,
               { weapon = null, gloves = false, jumps = true, reach = 0.42, leaps = null } = {}) {
    return { name, guard, bounce, block, dodge, temper, moves, weapon, gloves, jumps, reach,
             leaps: leaps == null ? jumps : leaps };
  }

  const GROUND = 0.9;
  const FIGHT_WIDTH = 1.6;
  const WALL = (V_BOTTOM - V_TOP) * FIGHT_WIDTH / 2 - 0.07;   // the two walls stand at u = -WALL and u = WALL
  const S = 0.5;
  const R = 0.8;
  const GUARD = stance({lean: 8, fa: [70, 95], ba: [40, 110], fl: [25, 30], bl: [-22, 15]});
  // (fight.py names this pose BOUNCE and later rebinds BOUNCE = 0.35, the wall bounce: here it keeps its own name)
  const BOUNCE_POSE = stance({lean: 11, fa: [58, 100], ba: [30, 112], fl: [30, 40], bl: [-16, 32]});
  const PUNCH = stance({lean: 18, fa: [90, 0], ba: [20, 115], fl: [38, 32], bl: [-30, 5]});
  const PUNCH_2 = stance({lean: 18, fa: [30, 110], ba: [90, 0], fl: [38, 32], bl: [-30, 5]});
  const BLOCK = stance({lean: -6, fa: [135, 40], ba: [50, 105], fl: [18, 20], bl: [-24, 14], palm: 1});
  const BLOCK_2 = stance({lean: -4, fa: [60, 100], ba: [125, 45], fl: [18, 20], bl: [-24, 14], palm: 1});
  const HIGH_KICK = stance({lean: -45, fa: [30, 100], ba: [-60, 40], fl: [118, 0], bl: [-8, 5]});
  const DODGE = stance({lean: -78, fa: [100, 25], ba: [-150, 20], fl: [48, 95], bl: [22, 85], palm: 1});
  const RUN_1 = stance({lean: 22, fa: [-35, 95], ba: [55, 95], fl: [55, 70], bl: [-40, 45]});
  const RUN_2 = stance({lean: 22, fa: [55, 95], ba: [-35, 95], fl: [-35, 50], bl: [50, 75]});
  const COIL = stance({lean: 35, fa: [60, 90], ba: [30, 100], fl: [80, 135], bl: [70, 135]});
  const FLYING = stance({lean: -22, fa: [60, 90], ba: [-40, 40], fl: [96, 0], bl: [12, 115]});
  const TUMBLE = stance({lean: -30, fa: [150, 30], ba: [120, 30], fl: [40, 70], bl: [-20, 50], palm: 1});
  const LANDING = stance({lean: 40, fa: [8, 8], ba: [-70, 60], fl: [80, 105], bl: [-15, 120], palm: 1});
  const CAT = stance({lean: 4, fa: [98, 50], ba: [60, 100], fl: [40, 75], bl: [25, 70], palm: 1});
  const CRANE = stance({lean: 0, fa: [150, 25], ba: [-125, 35], fl: [95, 105], bl: [0, 5], palm: 1});
  const SWEEP = stance({lean: 35, fa: [20, 30], ba: [-60, 40], fl: [85, 0], bl: [75, 145], palm: 1});
  const RECOIL = stance({lean: -32, fa: [150, 30], ba: [118, 30], fl: [34, 14], bl: [-30, 10], palm: 1});
  const FALLEN = stance({lean: 0, fa: [160, 10], ba: [140, 20], fl: [15, 20], bl: [-10, 10], palm: 1});
  const LOW_PUNCH = stance({lean: 30, fa: [60, 0], ba: [25, 115], fl: [55, 70], bl: [-35, 10]});
  const LOW_KICK = stance({lean: -12, fa: [45, 100], ba: [-40, 60], fl: [68, 0], bl: [-12, 8]});
  const DUCK = stance({lean: 22, fa: [80, 105], ba: [50, 115], fl: [88, 140], bl: [62, 140]});
  const AIR_LOW = stance({lean: -12, fa: [60, 90], ba: [-40, 40], fl: [52, 0], bl: [12, 115]});
  const LAUNCH = stance({lean: -6, fa: [150, 30], ba: [115, 45], fl: [15, 45], bl: [-35, 60], palm: 1});
  const TUCK = stance({lean: -12, fa: [80, 110], ba: [40, 120], fl: [105, 140], bl: [80, 145]});
  const SCISSOR = stance({lean: -18, fa: [40, 90], ba: [95, 60], fl: [25, 120], bl: [98, 0]});
  const UPPER_LOAD = stance({lean: 32, fa: [15, 100], ba: [70, 100], fl: [85, 125], bl: [60, 130]});
  const UPPERCUT = stance({lean: 15, fa: [110, 40], ba: [45, 110], fl: [35, 40], bl: [-30, 15]});
  const UPPER_HIGH = stance({lean: -8, fa: [165, 15], ba: [40, 110], fl: [25, 25], bl: [-25, 12]});
  const CROUCH_JAB = stance({lean: 26, fa: [88, 0], ba: [50, 115], fl: [88, 140], bl: [62, 140]});
  const SWEEP_LOAD = stance({lean: 38, fa: [20, 60], ba: [-30, 50], fl: [60, 130], bl: [80, 145], palm: 1});
  const FLOOR_SWEEP = stance({lean: 42, fa: [15, 30], ba: [-50, 40], fl: [88, 0], bl: [80, 145], palm: 1});
  const RISING_KICK = stance({lean: -28, fa: [60, 90], ba: [-35, 60], fl: [150, 0], bl: [-5, 10]});
  const ROUND_CHAMBER = stance({lean: -12, fa: [55, 100], ba: [-25, 85], fl: [95, 130], bl: [-5, 8]});
  const ROUND_SWING = stance({lean: -28, fa: [45, 100], ba: [-40, 70], fl: [80, 45], bl: [-6, 6]});
  const ROUNDHOUSE = stance({lean: -42, fa: [35, 100], ba: [-55, 60], fl: [112, 0], bl: [-8, 5]});
  const DUCK_BLOCK = stance({lean: 18, fa: [55, 75], ba: [35, 95], fl: [88, 140], bl: [62, 140], palm: 1});
  const SIDE_CHAMBER = stance({lean: -8, fa: [60, 100], ba: [-20, 90], fl: [100, 140], bl: [-5, 8]});
  const SIDE_KICK = stance({lean: -52, fa: [40, 90], ba: [-70, 40], fl: [95, 0], bl: [-10, 5]});
  const BACK_KICK = stance({lean: 48, fa: [60, 90], ba: [30, 100], fl: [-100, 0], bl: [10, 10]});
  const LEG_KICK = stance({lean: -22, fa: [50, 100], ba: [-40, 70], fl: [70, 0], bl: [-8, 6]});
  const STOP_KICK = stance({lean: -30, fa: [60, 100], ba: [20, 110], fl: [80, 0], bl: [-15, 10]});
  const HOOK_WIND = stance({lean: -30, fa: [40, 100], ba: [-40, 70], fl: [140, 60], bl: [-8, 6]});
  const HOOK_KICK = stance({lean: -45, fa: [35, 100], ba: [-55, 60], fl: [112, 30], bl: [-8, 5]});
  const SUPERMAN = stance({lean: 28, fa: [100, 0], ba: [30, 110], fl: [45, 70], bl: [-70, 10]});
  const BACKFIST = stance({lean: -5, fa: [95, 0], ba: [40, 110], fl: [25, 30], bl: [-22, 15]});
  const ELBOW = stance({lean: 22, fa: [100, 150], ba: [40, 110], fl: [38, 32], bl: [-30, 5]});
  const PALM = stance({lean: 18, fa: [90, 10], ba: [30, 110], fl: [38, 32], bl: [-30, 5], palm: 1});
  const AIR_PUNCH = stance({lean: 8, fa: [105, 0], ba: [30, 110], fl: [60, 100], bl: [20, 115]});
  const AIR_HAMMER = stance({lean: 24, fa: [45, 10], ba: [55, 15], fl: [55, 95], bl: [25, 110]});
  const GETUP_KICK = stance({lean: -78, fa: [-15, 5], ba: [-30, 5], fl: [92, 0], bl: [70, 120], palm: 1});
  const FLY_KNEE = stance({lean: -4, fa: [150, 130], ba: [140, 135], fl: [118, 150], bl: [-25, 60]});
  const BECKON_1 = stance({lean: -5, fa: [85, 10], ba: [30, 100], fl: [20, 20], bl: [-20, 10], palm: 1});
  const BECKON_2 = stance({lean: -5, fa: [85, 75], ba: [30, 100], fl: [20, 20], bl: [-20, 10], palm: 1});
  const CALL_LINES = ["Come on.", "Is that all?", "Show me.", "Again.", "Your move.", "Get up."];
  const REPLY_LINES = ["Here I come!", "Hai!", "As you wish.", "Hiyaa!", "You asked for it."];
  const PLANT_GIVE = 0.05;
  const GRAB = stance({lean: 22, fa: [85, 55], ba: [78, 65], fl: [48, 52], bl: [-32, 8], palm: 1});
  const HEAVE = stance({lean: 50, fa: [165, 35], ba: [150, 45], fl: [62, 92], bl: [-18, 30], palm: 1});
  const THROW_LINES = ["Gotcha!", "Over you go!", "Down!"];
  const WIND_UP = 0.28;
  const WIND_UP_POWER = 0.45;
  // Cloth and hair that trail behind the body as it moves: [tip, what it hangs from].
  const TAILS = [["hood1", "head"], ["hood2", "hood1"], ["braid", "hair"], ["band_t", "band"],
                 ["tail", "hip"], ["knot_t", "knot"], ...costumes.TAILS];
  const TAIL_SPRING = 0.3;
  const TAIL_DAMP = 0.7;
  const TAIL_DROOP = 0.006;
  const VICTORY = stance({lean: -5, fa: [175, 5], ba: [30, 100], fl: [10, 10], bl: [-10, 5]});
  const BOW = stance({lean: 35, fa: [40, 62], ba: [40, 58], fl: [4, 0], bl: [-4, 0], palm: 1});
  const WIN_LINES = ["Victory!", "Respect.", "Too easy.", "Who's next?", "A good fight."];
  const HIT_HEAD = stance({lean: -40, fa: [120, 60], ba: [100, 70], fl: [25, 20], bl: [-25, 10], palm: 1});
  const HIT_BODY = stance({lean: 38, fa: [40, 120], ba: [35, 125], fl: [35, 50], bl: [-20, 35]});
  const HIT_LEGS = stance({lean: 10, fa: [80, 60], ba: [-30, 40], fl: [10, 70], bl: [-25, 60], palm: 1});
  const K_KAMAE = stance({lean: 5, fa: [75, 45], ba: [-20, 135], fl: [55, 60], bl: [-40, 0]});
  const K_OI = stance({lean: 10, fa: [90, 0], ba: [-20, 135], fl: [58, 62], bl: [-45, 0]});
  const K_GYAKU = stance({lean: 12, fa: [-15, 130], ba: [90, 0], fl: [58, 62], bl: [-45, 0]});
  const K_CHAMBER = stance({lean: 0, fa: [60, 80], ba: [-20, 130], fl: [100, 115], bl: [-3, 5]});
  const K_MAEGERI = stance({lean: -10, fa: [60, 80], ba: [-20, 130], fl: [92, 0], bl: [-3, 5]});
  const K_SHUTO = stance({lean: 8, fa: [120, 10], ba: [-10, 120], fl: [50, 55], bl: [-40, 0], palm: 1});
  const K_AGE = stance({lean: -3, fa: [140, 90], ba: [-20, 135], fl: [40, 45], bl: [-35, 5]});
  const K_GEDAN = stance({lean: 0, fa: [25, 0], ba: [-20, 135], fl: [50, 55], bl: [-40, 0]});
  const T_GUARD = stance({lean: 0, fa: [45, 100], ba: [30, 110], fl: [15, 22], bl: [-15, 15]});
  const T_BOUNCE = stance({lean: 2, fa: [48, 105], ba: [32, 112], fl: [18, 35], bl: [-12, 30]});
  const T_CHAMBER = stance({lean: -15, fa: [45, 100], ba: [-20, 90], fl: [105, 125], bl: [-3, 5]});
  const T_ROUND = stance({lean: -38, fa: [30, 100], ba: [-50, 60], fl: [110, 0], bl: [-8, 5]});
  const T_AXE_UP = stance({lean: -20, fa: [40, 100], ba: [-30, 80], fl: [165, 0], bl: [-3, 3]});
  const T_AXE_DN = stance({lean: 5, fa: [40, 100], ba: [-30, 80], fl: [70, 0], bl: [-5, 5]});
  const T_SPIN = stance({lean: 10, fa: [80, 90], ba: [40, 100], fl: [30, 60], bl: [-10, 10]});
  const MT_GUARD = stance({lean: 3, fa: [100, 75], ba: [95, 80], fl: [15, 25], bl: [-20, 15]});
  const MT_BOUNCE = stance({lean: 5, fa: [102, 72], ba: [97, 78], fl: [20, 38], bl: [-16, 30]});
  const MT_TEEP = stance({lean: -15, fa: [100, 75], ba: [60, 70], fl: [92, 0], bl: [-5, 5]});
  const MT_KNEE = stance({lean: -12, fa: [70, 40], ba: [65, 45], fl: [115, 150], bl: [-5, 0]});
  const MT_ELBOW = stance({lean: 15, fa: [100, 150], ba: [95, 80], fl: [40, 40], bl: [-35, 5]});
  const MT_LOW = stance({lean: -25, fa: [110, 75], ba: [-40, 40], fl: [78, 8], bl: [-6, 5]});
  const MT_JAB = stance({lean: 10, fa: [90, 0], ba: [95, 80], fl: [25, 30], bl: [-25, 10]});
  const MT_CROSS = stance({lean: 14, fa: [100, 75], ba: [90, 0], fl: [30, 35], bl: [-30, 5]});
  const C_GINGA_1 = stance({lean: 25, fa: [60, 95], ba: [-40, 30], fl: [45, 60], bl: [-45, 20]});
  const C_GINGA_2 = stance({lean: 25, fa: [-40, 30], ba: [60, 95], fl: [-35, 25], bl: [50, 70]});
  const C_AU = stance({lean: 0, fa: [178, 0], ba: [172, 0], fl: [35, 0], bl: [-35, 0], palm: 1});
  const C_COMPASS = stance({lean: 75, fa: [15, 0], ba: [-20, 20], fl: [160, 0], bl: [15, 10], palm: 1});
  const C_ARMADA = stance({lean: -25, fa: [80, 40], ba: [-60, 40], fl: [120, 0], bl: [-5, 5]});
  const C_ROLE = stance({lean: 60, fa: [10, 0], ba: [30, 60], fl: [70, 120], bl: [40, 110], palm: 1});
  const B_GUARD = stance({lean: 12, fa: [45, 120], ba: [35, 125], fl: [18, 22], bl: [-22, 18]});
  const B_BOUNCE = stance({lean: 14, fa: [48, 118], ba: [38, 122], fl: [22, 38], bl: [-18, 32]});
  const B_JAB = stance({lean: 14, fa: [90, 0], ba: [35, 125], fl: [25, 25], bl: [-25, 15]});
  const B_CROSS = stance({lean: 18, fa: [45, 120], ba: [90, 0], fl: [30, 30], bl: [-32, 5]});
  const B_HOOK = stance({lean: 10, fa: [88, 85], ba: [35, 125], fl: [25, 30], bl: [-25, 12]});
  const B_UPPER = stance({lean: 2, fa: [60, 110], ba: [35, 125], fl: [20, 15], bl: [-20, 8]});
  const B_DIP = stance({lean: 35, fa: [50, 120], ba: [40, 125], fl: [40, 70], bl: [-15, 55]});
  const D_SWAY_1 = stance({lean: -22, fa: [120, 110], ba: [30, 60], fl: [15, 25], bl: [10, 30]});
  const D_SWAY_2 = stance({lean: 28, fa: [60, 40], ba: [-40, 60], fl: [35, 60], bl: [-30, 20]});
  const D_STRIKE = stance({lean: 40, fa: [95, 0], ba: [-60, 50], fl: [55, 70], bl: [-40, 5]});
  const D_FALL = stance({lean: -60, fa: [150, 30], ba: [120, 40], fl: [70, 90], bl: [40, 100]});
  const SA_KAMAE = stance({lean: 3, fa: [55, 65], ba: [50, 70], fl: [25, 25], bl: [-30, 5], blade: -30});
  const SA_JODAN = stance({lean: -5, fa: [150, 40], ba: [145, 45], fl: [28, 30], bl: [-30, 5], blade: -10});
  const SA_CUT = stance({lean: 15, fa: [95, 0], ba: [90, 5], fl: [55, 60], bl: [-45, 0], blade: -10});
  const SA_LOW = stance({lean: 20, fa: [40, 0], ba: [38, 5], fl: [55, 60], bl: [-45, 0], blade: 20});
  const SA_THRUST = stance({lean: 12, fa: [88, 0], ba: [84, 5], fl: [55, 60], bl: [-45, 0], blade: 0});
  const SA_PARRY = stance({lean: -5, fa: [110, 60], ba: [100, 60], fl: [25, 30], bl: [-30, 5], blade: -80});
  const ST_GUARD = stance({lean: 5, fa: [75, 40], ba: [35, 60], fl: [40, 45], bl: [-35, 5]});
  const ST_THRUST = stance({lean: 15, fa: [90, 0], ba: [80, 15], fl: [58, 62], bl: [-45, 0]});
  const ST_RAISE = stance({lean: -8, fa: [160, 10], ba: [150, 15], fl: [30, 30], bl: [-30, 5]});
  const ST_SMASH = stance({lean: 20, fa: [85, 0], ba: [70, 10], fl: [58, 62], bl: [-45, 0]});
  const ST_SWEEP = stance({lean: 35, fa: [35, 0], ba: [25, 20], fl: [80, 0], bl: [75, 145]});
  const ST_TWIRL = stance({lean: 5, fa: [75, 40], ba: [35, 60], fl: [40, 45], bl: [-35, 5], blade: 720});
  const N_CROUCH = stance({lean: 30, fa: [70, 70], ba: [20, 100], fl: [60, 100], bl: [-20, 70], blade: 60});
  const N_SLINK = stance({lean: 35, fa: [60, 80], ba: [25, 100], fl: [70, 110], bl: [-10, 80], blade: 60});
  const N_WINDUP = stance({lean: -5, fa: [60, 90], ba: [-150, 40], fl: [40, 50], bl: [-30, 10], blade: 60});
  const N_THROW = stance({lean: 25, fa: [30, 90], ba: [95, 0], fl: [55, 60], bl: [-45, 0], blade: 60});
  const N_SLASH = stance({lean: 20, fa: [100, 0], ba: [20, 100], fl: [55, 60], bl: [-45, 0], blade: 0});
  const ARTS = [art("Kung Fu", GUARD, BOUNCE_POSE, [BLOCK, BLOCK_2], DODGE, {aggr: 1.3, acro: 1.2, react: 0.55}, [["close", 3, [A_(PUNCH, {dx: 0.05, steps: 2}), A_(PUNCH_2, {dx: 0.05, steps: 2, hit: "back"}), A_(PUNCH, {dx: 0.05, steps: 2})]], ["close", 2, [A_(HIGH_KICK, {dx: 0.03, steps: 3, hit: "foot", power: true})]], ["close", 1.2, [A_(SWEEP, {dx: 0, steps: 3, hit: "foot", power: true})]], ["mid", 0.5, [S_(CRANE, {dx: 0, steps: 4}), S_(CRANE, {dx: 0, steps: 6})]]]), art("Karate", K_KAMAE, K_KAMAE, [K_AGE, K_GEDAN], DODGE, {aggr: 1.2, acro: 0.3, react: 0.65}, [["close", 3, [A_(K_OI, {dx: 0.06, steps: 2}), A_(K_GYAKU, {dx: 0.1, steps: 2, hit: "back", power: true})]], ["close", 2, [S_(K_CHAMBER, {dx: 0, steps: 2}), A_(K_MAEGERI, {dx: 0.02, steps: 2, hit: "foot"}), S_(K_CHAMBER, {dx: 0, steps: 1})]], ["close", 1.5, [A_(K_SHUTO, {dx: 0.05, steps: 2})]], ["mid", 2, [S_(K_KAMAE, {dx: 0.15, steps: 2}), A_(K_OI, {dx: 0.3, steps: 2})]], ["mid", 0.4, [S_(K_KAMAE, {dx: 0, steps: 8})]]], {jumps: false}), art("Taekwondo", T_GUARD, T_BOUNCE, [BLOCK, BLOCK_2], DODGE, {aggr: 1.3, acro: 1.0, react: 0.5}, [["close", 3, [S_(T_CHAMBER, {dx: 0, steps: 2}), A_(T_ROUND, {dx: 0.03, steps: 2, hit: "foot"}), S_(T_CHAMBER, {dx: 0, steps: 1})]], ["close", 1.5, [S_(T_CHAMBER, {dx: 0, steps: 1}), A_(T_ROUND, {dx: 0.03, steps: 2, hit: "foot"}), S_(T_CHAMBER, {dx: 0, steps: 1}), A_(T_ROUND, {dx: 0.03, steps: 2, hit: "foot"})]], ["close", 1.5, [S_(T_AXE_UP, {dx: 0, steps: 3}), A_(T_AXE_DN, {dx: 0.05, steps: 2, hit: "foot", power: true})]], ["close", 2, [S_(T_SPIN, {dx: 0, steps: 2, face: -1}), A_(HIGH_KICK, {dx: 0.05, steps: 2, hit: "foot", power: true})]], ["mid", 1.5, [S_(COIL, {dx: 0, steps: 2}), S_(T_SPIN, {dx: 0.15, steps: 2, face: -1, at: "air", y: 0.3}), A_(T_ROUND, {dx: 0.3, steps: 3, hit: "foot", power: true, at: "air", y: 0.3})]]]), art("Muay Thai", MT_GUARD, MT_BOUNCE, [MT_GUARD, MT_GUARD], B_DIP, {aggr: 1.6, acro: 0.2, react: 0.45}, [["close", 2.5, [A_(MT_JAB, {dx: 0.04, steps: 1}), A_(MT_CROSS, {dx: 0.06, steps: 2, hit: "back"})]], ["close", 2, [A_(MT_ELBOW, {dx: 0.06, steps: 2, hit: "elbow", power: true})]], ["close", 2.5, [A_(MT_KNEE, {dx: 0.05, steps: 2, hit: "knee", power: true})]], ["close", 2, [A_(MT_LOW, {dx: 0.02, steps: 3, hit: "foot"})]], ["mid", 1.5, [A_(MT_TEEP, {dx: 0.05, steps: 2, hit: "foot"})]]], {jumps: false, leaps: true}), art("Capoeira", C_GINGA_1, C_GINGA_2, [C_ROLE, C_ROLE], C_ROLE, {aggr: 0.9, acro: 1.8, react: 0.6}, [["close", 2.5, [S_(C_ROLE, {dx: 0, steps: 2, face: -1}), A_(C_COMPASS, {dx: 0.05, steps: 3, hit: "foot", power: true})]], ["close", 2, [S_(C_GINGA_1, {dx: 0, steps: 1, face: -1}), A_(C_ARMADA, {dx: 0.04, steps: 3, hit: "foot"})]], ["close", 1.5, [S_(C_AU, {dx: -0.3, steps: 8, tag: "evade", flip: 360, arc: 0.12})]], ["mid", 2, [S_(C_AU, {dx: 0.35, steps: 8, tag: "evade", flip: 360, arc: 0.12})]], ["mid", 2, [S_(C_GINGA_1, {dx: 0.05, steps: 3}), S_(C_GINGA_2, {dx: 0.1, steps: 3}), S_(C_GINGA_1, {dx: 0.15, steps: 3})]]]), art("Boxing", B_GUARD, B_BOUNCE, [B_GUARD, B_GUARD], B_DIP, {aggr: 1.5, acro: 0.0, react: 0.75}, [["close", 3, [A_(B_JAB, {dx: 0.04, steps: 1}), S_(B_GUARD, {dx: 0.04, steps: 1}), A_(B_JAB, {dx: 0.06, steps: 1}), A_(B_CROSS, {dx: 0.08, steps: 2, hit: "back", power: true})]], ["close", 2, [S_(B_DIP, {dx: 0, steps: 1}), A_(B_HOOK, {dx: 0.05, steps: 2, power: true})]], ["close", 2, [S_(B_DIP, {dx: 0, steps: 2}), A_(B_UPPER, {dx: 0.04, steps: 2, power: true})]], ["mid", 2, [S_(B_BOUNCE, {dx: 0.1, steps: 2}), S_(B_GUARD, {dx: 0.2, steps: 2})]]], {gloves: true, jumps: false}), art("Drunken Fist", D_SWAY_1, D_SWAY_2, [D_FALL, D_SWAY_1], D_FALL, {aggr: 0.9, acro: 1.0, react: 0.8}, [["close", 2.5, [S_(D_SWAY_1, {dx: -0.05, steps: 3}), A_(D_STRIKE, {dx: 0.1, steps: 2, power: true})]], ["any", 2, [S_(D_SWAY_2, {dx: 0.1, steps: 4}), S_(D_SWAY_1, {dx: 0.12, steps: 4})]], ["close", 1.5, [S_(D_FALL, {dx: -0.05, steps: 3}), A_(HIGH_KICK, {dx: 0, steps: 2, hit: "foot"})]], ["any", 1, [S_(COIL, {dx: 0.25, steps: 6, tag: "evade", flip: -360, arc: 0.02})]]]), art("Samurai", SA_KAMAE, SA_KAMAE, [SA_PARRY, SA_PARRY], DODGE, {aggr: 1.2, acro: 0.4, react: 0.6}, [["close", 3, [S_(SA_JODAN, {dx: 0, steps: 3}), A_(SA_CUT, {dx: 0.12, steps: 2, hit: "weapon", power: true})]], ["close", 2, [S_(SA_JODAN, {dx: 0, steps: 2}), A_(SA_LOW, {dx: 0.1, steps: 2, hit: "weapon"})]], ["close", 2, [S_(SA_KAMAE, {dx: 0.05, steps: 1}), A_(SA_THRUST, {dx: 0.18, steps: 2, hit: "weapon"})]]], {weapon: "katana", jumps: false, reach: 0.55}), art("Shaolin Staff", ST_GUARD, ST_GUARD, [ST_TWIRL, ST_GUARD], DODGE, {aggr: 1.1, acro: 0.9, react: 0.6}, [["close", 2.5, [S_(ST_GUARD, {dx: 0, steps: 1}), A_(ST_THRUST, {dx: 0.12, steps: 2, hit: "weapon"})]], ["close", 2, [S_(ST_RAISE, {dx: 0, steps: 3}), A_(ST_SMASH, {dx: 0.1, steps: 2, hit: "weapon", power: true})]], ["close", 1.5, [A_(ST_SWEEP, {dx: 0.05, steps: 3, hit: "weapon", power: true})]], ["mid", 1.5, [S_(ST_TWIRL, {dx: 0.15, steps: 6, tag: "block"})]]], {weapon: "staff", reach: 0.6}), art("Ninjutsu", N_CROUCH, N_SLINK, [BLOCK, BLOCK_2], DODGE, {aggr: 1.2, acro: 1.4, react: 0.6}, [["close", 2.5, [S_(N_CROUCH, {dx: 0, steps: 1}), A_(N_SLASH, {dx: 0.12, steps: 2, hit: "weapon"})]], ["any", 2, [S_(N_WINDUP, {dx: 0, steps: 2}), S_(N_THROW, {dx: 0, steps: 2, throw: true})]], ["mid", 1.5, [S_(N_CROUCH, {dx: 0, steps: 2, tag: "evade", vanish: true})]], ["close", 1.2, [A_(HIGH_KICK, {dx: 0.03, steps: 3, hit: "foot"})]]], {weapon: "tanto"})];
  const ART_NAMES = ARTS.map((a) => a.name);
  const ART_POWER = {"Kung Fu": 0.82, "Karate": 1.7, "Taekwondo": 1.16, "Muay Thai": 0.97, "Capoeira": 2.34, "Boxing": 0.62, "Drunken Fist": 4.61, "Samurai": 1.72, "Shaolin Staff": 0.91, "Ninjutsu": 1.27};
  const ART_AGGRESSION = {"Kung Fu": 1.19, "Karate": 1.56, "Taekwondo": 1.4, "Muay Thai": 1.59, "Capoeira": 1.38, "Boxing": 1.19, "Drunken Fist": 3.06, "Samurai": 1.58, "Shaolin Staff": 1.06, "Ninjutsu": 1.36};
  for (const _art of ARTS) _art.temper.aggr = ART_AGGRESSION[_art.name];
  const LOOKS = {"Kung Fu": {height: 1.0, build: 1.0, tempo: 1.05}, "Karate": {height: 1.0, build: 1.08, tempo: 1.0}, "Taekwondo": {height: 1.08, build: 0.9, tempo: 1.08}, "Muay Thai": {height: 0.97, build: 1.15, tempo: 1.0}, "Capoeira": {height: 1.06, build: 0.88, tempo: 0.95}, "Boxing": {height: 1.0, build: 1.22, tempo: 1.1}, "Drunken Fist": {height: 0.93, build: 1.12, tempo: 0.88, sway: true}, "Samurai": {height: 1.0, build: 1.05, tempo: 0.92}, "Shaolin Staff": {height: 1.02, build: 1.0, tempo: 1.0}, "Ninjutsu": {height: 0.95, build: 0.92, tempo: 1.15}};
  const POSE_EVERY = 2;
  const CLOSE = ["braid", "tail", "hair", "w0", "w1", "wh", "spike1", "spike2", "spike3", "hood1", "hood2",
                 "band", "band_t", "knot", "knot_t", "gourd", ...costumes.POINTS];   // hair, cloth, weapons: they don't stand on the floor

  const LIMIT = WALL - 0.14;                             // how far out the hips can go on the floor
  const REACH = 0.13;                                    // how near a strike must come to count
  const WEAPONS = { katana: 0.75, tanto: 0.4 };          // blade lengths, in body units

  // A key moment of a move: pose; where ("ground", "wall" or "air"); x (the hips, ignored on
  // a wall); y (the hips' height, for wall and air); face (+1 right, -1 left); spin (the body
  // turned around the hips). How the way in looks: flip (a somersault), arc (a jump's
  // height), steps (in-between poses). On arrival: hit strikes, throw lets a shuriken fly,
  // vanish puts the fighter behind the opponent. tag is what the fighter is doing meanwhile.
  // curve is how the way in eases. say puts words over the head on arrival. grab tries a throw.
  function M(pose, { x = 0.0, at = "ground", y = 0.0, face = 1, spin = 0, flip = 0, arc = 0.0, steps = 3, hit = null,
                     tag = null, power = false, throw: throw_ = false, vanish = false, curve = "both", say = null,
                     grab = false } = {}) {
    return { pose, x, at, y, face, spin, flip, arc, steps, hit, tag, power, throw: throw_, vanish, curve, say, grab };
  }

  const CURVES = { both: (t) => t * t * (3 - 2 * t), in: (t) => t * t,
                   out: (t) => 1 - (1 - t) * (1 - t), linear: (t) => t };

  // Give a move momentum: it starts slowly, keeps its speed through the middle and settles
  // at the end, instead of stopping at every pose.
  function flow(moments) {
    moments.forEach((m, i) => {
      if (m.curve === "both") {
        if (m.arc > 0 || m.at === "air") m.curve = "linear";
        else m.curve = moments.length === 1 ? "both" : i === 0 ? "in" : i === moments.length - 1 ? "out" : "linear";
      }
    });
    return moments;
  }

  function _ease(t) { return t * t * (3 - 2 * t); }

  function _mix(p, q, t) {
    const out = {};
    for (const key in p) {
      const a = p[key], b = q[key];
      out[key] = Array.isArray(a) ? a.map((x, i) => _lerp(x, b[i], t)) : _lerp(a, b, t);
    }
    return out;
  }

  function _clamp(x) { return Math.max(-LIMIT, Math.min(LIMIT, x)); }

  const COCKED = { hand: "fa", back: "ba", elbow: "fa", foot: "fl", knee: "fl", weapon: "fa" };

  // The pose a strike draws back to: from before, the way away from strike, share of the
  // distance, with the striking limb bent (cocked) at least 35 degrees more than it will be
  // at the blow. Elbows and knees never bend backward.
  function wind_up(before, strike, share, hit) {
    const back = (a, b) => a - (b - a) * share;
    const out = {};
    for (const key in before) {
      const a = before[key], b = strike[key];
      out[key] = Array.isArray(a) ? a.map((x, i) => back(x, b[i])) : back(a, b);
    }
    const limb_key = COCKED[hit];
    if (limb_key) {
      const [first, bend] = out[limb_key];
      out[limb_key] = [first, Math.max(bend, strike[limb_key][1] + 35)];
    }
    for (const key of ["fa", "ba", "fl", "bl"]) out[key] = [out[key][0], Math.max(0.0, Math.min(160.0, out[key][1]))];
    out.palm = strike.palm;
    return out;
  }

  // The joints of a fighter (and its weapon), relative to the hips.
  function body(pose, face, look, spin, { weapon = null, size = S } = {}) {
    const f = face;
    const up = (p, ang, length) => [p[0] + f * Math.sin(py.radians(ang)) * length * size,
                                    p[1] + Math.cos(py.radians(ang)) * length * size];
    const hip = [0.0, 0.0];
    const lean = pose.lean;
    const shoulder = up(hip, 180 - lean, 0.55);
    const head = up(shoulder, 180 - lean, 0.16);
    let pts = { hip, shoulder, head, tail: up(hip, -55, 0.17) };
    costumes.add_points(pts, up, (typeof look === "string" || look == null) ? { hair: look, wear: [] } : look, lean);
    for (const leg of ["fl", "bl"]) {
      const [th, kn] = pose[leg];
      pts[leg + "1"] = up(hip, th, 0.42);
      pts[leg + "2"] = up(pts[leg + "1"], th - kn, 0.42);
    }
    for (const arm of ["fa", "ba"]) {
      const [ua, el] = pose[arm];
      pts[arm + "1"] = up(shoulder, ua, 0.28);
      pts[arm + "2"] = up(pts[arm + "1"], ua + el, 0.26);
    }
    if (weapon in WEAPONS) {                              // a blade held in the front hand
      const ang = pose.fa[0] + pose.fa[1] + pose.blade;
      pts.w0 = pts.fa2;
      pts.w1 = up(pts.fa2, ang, WEAPONS[weapon]);
      pts.wh = up(pts.fa2, ang + 180, 0.1);
    } else if (weapon === "staff") {                      // a staff through both hands
      const [ax, ay] = pts.fa2, [bx, by] = pts.ba2;
      const mx = (ax + bx) / 2, my = (ay + by) / 2;
      let a = py.hypot(ax - bx, ay - by) > 0.02 ? Math.atan2(ay - by, ax - bx) : Math.atan2(ay - my + 1e-9, ax - mx);
      a += py.radians(pose.blade);
      const half = 0.85 * size;
      pts.w1 = [mx + half * Math.cos(a), my + half * Math.sin(a)];
      pts.w0 = [mx - half * Math.cos(a), my - half * Math.sin(a)];
    }
    if (spin) {
      const r = py.radians(spin) * f;
      const c = Math.cos(r), s = Math.sin(r);
      const turned = {};
      for (const n in pts) { const [px, py_] = pts[n]; turned[n] = [px * c - py_ * s, px * s + py_ * c]; }
      pts = turned;
    }
    return pts;
  }

  // Where the hips go for a key moment m: on the floor, against a wall or in the air.
  function place(m, look, { size = S } = {}) {
    const pts = body(m.pose, m.face, look, m.spin, { size });
    if (m.at === "ground") {
      let low = -Infinity;
      for (const n in pts) if (!CLOSE.includes(n)) low = Math.max(low, pts[n][1]);
      return [m.x, GROUND - low];
    }
    if (m.at === "wall") {
      const feet = [pts.fl2[0], pts.bl2[0]];
      return [m.face > 0 ? (WALL - Math.max(...feet)) : (-WALL - Math.min(...feet)), m.y];
    }
    return [m.x, m.y];
  }

  function draw_fighter(pts, hip, pose, k, { weapon = null, gloves = false, size = S, look = null, thick = 1.0 } = {}) {
    const [hx, hy] = hip;
    const p = {};
    for (const n in pts) p[n] = [pts[n][0] + hx, pts[n][1] + hy];
    const build = isDict(look) ? look.build : 1.0;
    const wear = isDict(look) ? look.wear : [];
    const r = R * size / S * build * thick;
    const fist = gloves ? 0.045 : 0.03;
    const hand = (q, kk) => (pose.palm > 0.5 && !gloves ? ellipse(q[0], q[1], 0.024 * r, 0.038 * r, { k: kk })
                             : ellipse(q[0], q[1], fist * r, fist * r, { k: kk }));
    const style = isDict(look) ? look.hair : look;
    const c = costumes.solid(p, r, k, isDict(look) ? look : { hair: look, wear: [] });
    const P = costumes.paint(look);
    const masked = isDict(look) && look.hat === "mask";
    let clothes = [], waist = ellipse(p.hip[0], p.hip[1], 0.06 * r, 0.024 * r, { k: 1.2 * k });
    if (wear.includes("headband")) {
      clothes.push(P(ellipse(p.band[0], p.band[1], 0.016 * r, 0.016 * r, { k: 1.3 * k }), "team"),
                   P(limb([p.band, p.band_t], 0.012 * r, 0.004 * r, { k: 1.2 * k }), "team"));
    }
    if ("knot" in p) clothes.push(P(limb([p.knot, p.knot_t], 0.013 * r, 0.006 * r, { k: 1.3 * k }), "team"));
    if (wear.includes("trunks")) waist = ellipse(p.hip[0], p.hip[1], 0.075 * r, 0.042 * r, { k: 1.15 * k });
    waist = P(waist, "team");
    if (wear.includes("armbands")) {
      for (const [arm, kk] of [["fa", 1.3], ["ba", 0.8]]) {
        const [sx, sy] = p.shoulder, [ex, ey] = p[arm + "1"];
        clothes.push(P(ellipse((sx + ex) / 2, (sy + ey) / 2, 0.026 * r, 0.026 * r, { k: kk * k }), "team"));
      }
    }
    if (wear.includes("gourd")) {
      const [gx, gy] = p.gourd;
      clothes.push(P(ellipse(gx, gy, 0.03 * r, 0.032 * r, { k: 1.1 * k }), "=straw"),
                   P(ellipse(gx, gy - 0.04 * r, 0.02 * r, 0.02 * r, { k: 1.1 * k }), "=straw"));
    }
    let robe = [];
    if (wear.includes("robe")) {                          // a monk's robe, down to the knees
      const kx = (p.fl1[0] + p.bl1[0]) / 2, ky = (p.fl1[1] + p.bl1[1]) / 2;
      robe = [P(limb([p.hip, [kx, ky]], 0.065 * r, 0.09 * r, { k: 0.7 * k }), "top")];
    }
    const [leg, back_leg] = costumes.legs(wear, r);
    let arms = [];
    if (weapon in WEAPONS) {
      arms = [P(limb([p.w0, p.w1], 0.012, 0.004, { k: 1.3 }), "=steel"),      // the blade, catching the light
              P(limb([p.wh, p.w0], 0.016, 0.016, { k: 0.7 }), "=black")];      // its hilt
    } else if (weapon === "staff") {
      arms = [P(limb([p.w0, p.w1], 0.013, 0.013, { k: 1.05 }), "=brown")];
    }
    const sash_tail = (!wear.length || wear.includes("sash"))
      ? [P(limb([p.hip, p.tail], 0.014 * r, 0.006 * r, { k: 0.9 * k }), "team")] : [];
    const glove = gloves ? "team" : "skin";
    return [
      ...arms,
      ...c.front_arm,                                                           // wraps and sleeves
      P(hand(p.fa2, 1.1 * k), glove),                                           // front hand
      P(limb([p.shoulder, p.fa1, p.fa2], 0.03 * r, 0.022 * r, { k }), "arms"),  // front arm
      ...clothes,
      ...c.hat,                                                                 // a hat, or the hair on top
      P(ellipse(p.head[0], p.head[1], 0.05 * r, 0.062 * r, { k: (style === "bald" ? 1.05 : 1.0) * k }),
        masked ? "hair" : "skin"),                                              // head
      ...c.hair,
      ...robe,
      ...c.chest,                                                               // beads, a jacket's lapels
      ...c.front_leg,                                                           // shin guards
      ...c.hem,                                                                 // a jacket's skirt
      P(limb([p.hip, p.fl1, p.fl2], leg[0], leg[1], { k: 0.92 * k }), "bottom"),   // front leg
      waist,                                                                    // sash, belt or trunks
      ...sash_tail,
      P(limb([p.hip, p.shoulder], 0.05 * r, 0.06 * r, { k: 0.78 * k }), "top"),   // body
      ...c.back_body,                                                           // jacket, vest, scarf, long hair
      ...c.legs,
      P(limb([p.hip, p.bl1, p.bl2], back_leg[0], back_leg[1], { k: 0.62 * k }), "bottom"),   // back leg
      ...c.back_arm,
      P(hand(p.ba2, 0.7 * k), glove),
      P(limb([p.shoulder, p.ba1, p.ba2], 0.028 * r, 0.022 * r, { k: 0.58 * k }), "arms"),  // back arm
    ];
  }

  // A line through points about one screen cell thick whatever the zoom: cell is
  // [width, height] of a screen cell in world units. One point makes a dot of radius r cells.
  // (Also accepts stroke(points, cell, k, r) with k and r by position.)
  function stroke(points, cell, opts = {}, r_) {
    let k = 1.0, r = 0.5;
    if (typeof opts === "number") { k = opts; if (typeof r_ === "number") r = r_; }
    else { if (opts.k != null) k = opts.k; if (opts.r != null) r = opts.r; }
    const [cu, cv] = cell;
    const segs = [];
    for (let i = 0; i + 1 < points.length; i++) segs.push([points[i], points[i + 1]]);
    if (!segs.length) segs.push([points[0], points[0]]);
    const rr = r * r;
    const part = (u, v) => {
      for (const [[ax, ay], [bx, by]] of segs) {
        const dx = (bx - ax) / cu, dy = (by - ay) / cv;
        const px = (u - ax) / cu, py_ = (v - ay) / cv;
        const length = dx * dx + dy * dy;
        const t = length === 0 ? 0.0 : Math.max(0.0, Math.min(1.0, (px * dx + py_ * dy) / length));
        const ex = px - t * dx, ey = py_ - t * dy;
        if (ex * ex + ey * ey <= rr) return k;
      }
      return null;
    };
    const xs = points.map((q) => q[0]), ys = points.map((q) => q[1]);
    part.box = [Math.min(...xs) - r * cu, Math.max(...xs) + r * cu, Math.min(...ys) - r * cv, Math.max(...ys) + r * cv];
    return part;
  }

  // An optional trailing argument that may come by position or in an options object.
  const opt = (a, name, d) => (a == null ? d : typeof a === "object" ? (a[name] ?? d) : a);

  // A fighter as a line drawing (the lines-and-dots look): one line for each limb and the
  // spine, a ring for the head, ribs across the chest, dots at the joints, hands and feet, and
  // thin lines for hair, hood and sash tails. thick widens the lines (for the chi aura).
  // The callbacks handed to costumes.wire: line(names, k), dot(name, k, r = 1.0).
  function draw_wire(pts, hip, k, { weapon = null, size = S, look = null, cell = [0.01, 0.02], thick = 1.0, ribs = true,
                                    joints = true } = {}) {
    const [hx, hy] = hip;
    const p = {};
    for (const n in pts) p[n] = [pts[n][0] + hx, pts[n][1] + hy];
    cell = [cell[0] * thick, cell[1] * thick];
    const s = size / S;
    const line = (names, kk) => stroke(names.map((n) => p[n]), cell, { k: kk });
    const dot = (n, kk, r) => {
      r = opt(r, "r", 1.0);
      return joints || n === "fa2" || n === "fl2" ? stroke([p[n]], cell, { k: kk, r }) : stroke([p[n]], cell, { k: kk, r: 0.4 });
    };
    const P = costumes.paint(look);
    const masked = isDict(look) && look.hat === "mask";
    const out = [];
    if (weapon in WEAPONS) out.push(P(line(["w0", "w1"], 1.4), "=steel"), P(line(["wh", "w0"], 0.8), "=black"));
    else if (weapon === "staff") out.push(P(line(["w0", "w1"], 1.15), "=brown"));
    out.push(P(dot("fa2", 1.25 * k, 1.1), "skin"), P(dot("fa1", 1.1 * k, 0.9), "arms"),
             P(line(["shoulder", "fa1", "fa2"], k), "arms"));                       // front arm
    const [cx, cy] = p.head;                             // the head: a ring
    const rh = 0.055 * s;
    const ring = [];
    for (let a = 0; a < 17; a++) ring.push([cx + rh * Math.cos(a / 8 * Math.PI), cy + rh * 1.15 * Math.sin(a / 8 * Math.PI)]);
    out.push(P(stroke(ring, cell, { k: 1.05 * k }), masked ? "hair" : "skin"));
    const style = isDict(look) ? look.hair : look;
    const wear = isDict(look) ? look.wear : [];
    out.push(...costumes.wire(p, line, dot, stroke, cell, s, k, isDict(look) ? look : { hair: style, wear: [] }));
    if ("band" in p) out.push(P(line(["band", "band_t"], 1.1 * k), "team"));
    if ("knot" in p) out.push(P(line(["knot", "knot_t"], 1.1 * k), "team"));
    if (!wear.length || wear.includes("sash")) out.push(P(line(["hip", "tail"], 0.85 * k), "team"));
    if ("gourd" in p) out.push(P(dot("gourd", 1.0 * k, 1.4), "=straw"));
    const [sx, sy] = p.shoulder, [bx, by] = p.hip;
    const neck = [sx + (cx - sx) * 0.45, sy + (cy - sy) * 0.45];
    out.push(P(stroke([[bx, by], [sx, sy], neck], cell, { k: 0.95 * k }), "top"));   // spine
    const length = py.hypot(sx - bx, sy - by) || 1e-9;
    const nx = -(sy - by) / length, ny = (sx - bx) / length;                       // across the spine
    for (const [t, w] of ribs ? [[0.5, 0.035], [0.68, 0.045], [0.85, 0.04]] : []) {  // ribs
      const mx = bx + (sx - bx) * t, my = by + (sy - by) * t;
      out.push(P(stroke([[mx - nx * w * s, my - ny * w * s], [mx + nx * w * s, my + ny * w * s]], cell, { k: 0.8 * k }),
                 "top"));
    }
    out.push(P(dot("shoulder", 1.1 * k, 1.0), "top"), P(dot("hip", 1.1 * k, 1.1), "team"),
             P(dot("fl2", 1.1 * k, 1.0), "bottom"), P(dot("fl1", 1.0 * k, 0.9), "bottom"),
             P(line(["hip", "fl1", "fl2"], 0.95 * k), "bottom"),                    // front leg
             P(dot("bl2", 0.75 * k, 1.0), "bottom"), P(dot("bl1", 0.7 * k, 0.9), "bottom"),
             P(line(["hip", "bl1", "bl2"], 0.65 * k), "bottom"),                    // back leg
             P(dot("ba2", 0.75 * k, 1.0), "skin"), P(dot("ba1", 0.7 * k, 0.9), "arms"),
             P(line(["shoulder", "ba1", "ba2"], 0.6 * k), "arms"));                 // back arm
    return out;
  }

  // A fighter as a stick figure (the sticks look): thick, round-ended lines for the limbs
  // and the body and a solid round head. The back limbs are darker than the front ones.
  // The callback handed to costumes.sticks: line(names, k, ww = w).
  function draw_sticks(pts, hip, k, { weapon = null, size = S, look = null, cell = [0.01, 0.02], thick = 1.0 } = {}) {
    const [hx, hy] = hip;
    const p = {};
    for (const n in pts) p[n] = [pts[n][0] + hx, pts[n][1] + hy];
    const s = size / S;
    const w = Math.max(0.011 * s, cell[1] * 0.5) * thick;   // a limb's half-width: about a cell's height across
    const line = (names, kk, ww) => { ww = opt(ww, "ww", w); return limb(names.map((n) => p[n]), ww, ww, { k: kk }); };
    const P = costumes.paint(look);
    const masked = isDict(look) && look.hat === "mask";
    const out = [];
    if (weapon in WEAPONS) out.push(P(line(["w0", "w1"], 1.4, w * 0.45), "=steel"), P(line(["wh", "w0"], 0.8, w * 0.7), "=black"));
    else if (weapon === "staff") out.push(P(line(["w0", "w1"], 1.15, w * 0.55), "=brown"));
    out.push(P(line(["shoulder", "fa1", "fa2"], k), "arms"));                          // front arm
    out.push(P(ellipse(p.head[0], p.head[1], 0.068 * s * thick, 0.068 * s * thick, { k: 1.05 * k }),
               masked ? "hair" : "skin"));                                          // the head
    const style = isDict(look) ? look.hair : look;
    if ("braid" in p) out.push(P(line(["hair", "braid"], 0.8 * k, w * 0.6), "hair"));
    else if (style === "hood") out.push(P(line(["head", "hood1", "hood2"], 0.8 * k, w * 0.6), "hair"));
    out.push(...costumes.sticks(p, line, w, k, isDict(look) ? look : { hair: style, wear: [] }));
    if ("band" in p) out.push(P(line(["band", "band_t"], 1.1 * k, w * 0.5), "team"));
    const [sx, sy] = p.shoulder, [cx, cy] = p.head;
    const neck = [sx + (cx - sx) * 0.5, sy + (cy - sy) * 0.5];
    out.push(P(limb([p.hip, p.shoulder, neck], w * 1.15, w * 1.1, { k: 0.95 * k }), "top"));   // the body
    out.push(P(line(["hip", "fl1", "fl2"], 0.95 * k), "bottom"),                       // front leg
             P(line(["hip", "bl1", "bl2"], 0.62 * k), "bottom"),                       // back leg
             P(line(["shoulder", "ba1", "ba2"], 0.58 * k), "arms"));                   // back arm
    return out;
  }

  // One fighter: its art, where it is, what it is doing.
  class Fighter {
    constructor(x, face, look, brightness, style, seed, { size = S, outfit = null } = {}) {
      this.outfit = 0;     // which of the art's outfits it wears (see costumes.OUTFITS)
      if (style && style.name in LOOKS) {           // an art's fighter looks and moves its own way
        const n = OUTFITS[style.name].length;
        this.outfit = outfit != null ? py.mod(outfit, n) : new random.Random(seed ^ 0x0C1074E5).randrange(n);
        look = { ...LOOKS[style.name], ...OUTFITS[style.name][this.outfit] };
        size = size * look.height;
      }
      this.look = look; this.k = brightness; this.style = style; this.size = size;
      this.tempo = isDict(look) ? (look.tempo ?? 1.0) : 1.0;
      this.rng = new random.Random(seed);
      this.cur = M(style ? style.guard : GUARD, { x, face });
      this.plan = [];      // the key moments still to come in the current move
      this.s = 0;          // steps taken toward plan[0]
      this.tails = {};     // tip -> [u, v, du, dv]: where trailing cloth and hair are
      this.focus = 0.0;    // 0..1: full, it can start a slow-motion combo
      this.rush = 0;       // blows of a slow-motion combo still to plan
      this.rushing = false;    // in a slow-motion combo (until its last blow is over)
      this.rush_new = false;   // a combo just began (for LiveFight to announce)
      this.orders = [];    // what the player last asked for, if a player controls this fighter
      this.vx = 0.0;       // sliding speed across the floor (knocked back), per step
      this.flying = false; // in the air at the last key moment (for the thud on landing)
      this.wire = null;    // [cell width, cell height] when drawn as a line drawing, else null
      this.detail = null;  // what the line drawing shows (see rain.DETAILS)
      this.sticks = false; // drawn as a stick figure rather than a line drawing
      this._now = [null];
    }

    get weapon() {
      return this.style ? this.style.weapon : this.style;
    }

    // [joints, hips, pose, face, turn] as drawn at this step.
    now() {
      const m0 = this.cur;
      const m1 = this.plan.length ? this.plan[0] : m0;
      const key = this._now[0];
      if (key && key[0] === m0 && key[1] === m1 && key[2] === this.s) return this._now[1];
      const e = this.plan.length ? CURVES[m1.curve](this.s / m1.steps) : 0.0;
      const [x0, y0] = place(m0, this.look, { size: this.size });
      const [x1, y1] = place(m1, this.look, { size: this.size });
      const face = e < 0.5 ? m0.face : m1.face;
      // Turn smoothly on screen even when the fighter changes the way it faces mid-flip:
      // interpolate the rotation as drawn (spin * face).
      const turn = _lerp(m0.spin * m0.face, (m1.spin + m1.flip) * m1.face, e);
      let pose = _mix(m0.pose, m1.pose, e);
      const step = this.plan.length ? this.feet(m0, m1, x0, x1) : null;
      let pts = body(pose, face, this.look, turn * face, { weapon: this.weapon, size: this.size });
      // Planted feet (but not when running: a runner's hips keep a steady speed)...
      const running = among(m1.pose, [RUN_1, RUN_2]);
      let hx = step && !running ? Fighter.planted(step, e, x0, x1, pts) : _lerp(x0, x1, e);
      if (step) {
        pose = Fighter.lift(pose, step, e, face);                 // ...then the swinging foot rises
        pts = body(pose, face, this.look, turn * face, { weapon: this.weapon, size: this.size });
      }
      if (hx == null) hx = _lerp(x0, x1, e);
      // A jump is a parabola: up fast, slowing at the top, down fast.
      const hip = [hx, _lerp(y0, y1, e) - m1.arc * 4 * e * (1 - e)];
      this._now = [[m0, m1, this.s], [pts, hip, pose, face, turn]];
      return this._now[1];
    }

    // For a movement on the floor: the poses at both ends, the foot bearing the weight at
    // the start and at the end, and the foot that swings (with how far it travels). null
    // when this isn't a movement on the floor.
    feet(m0, m1, x0, x1) {
      if (!(m0.at === m1.at && m1.at === "ground" && m0.face === m1.face && !m1.flip
            && m1.arc <= 0.03 && m0.spin === m1.spin && m1.spin === 0 && Math.abs(x1 - x0) < 0.5)) return null;
      const start = body(m0.pose, m0.face, this.look, 0, { weapon: null, size: this.size });
      const end = body(m1.pose, m1.face, this.look, 0, { weapon: null, size: this.size });
      const support = py.max_by(["fl2", "bl2"], (n) => start[n][1]);     // the lower foot bears the weight
      const landing = py.max_by(["fl2", "bl2"], (n) => end[n][1]);
      const travel = {};
      for (const n of ["fl2", "bl2"]) travel[n] = (x1 + end[n][0]) - (x0 + start[n][0]);
      const swing = py.max_by(["fl2", "bl2"].filter((n) => n !== support), (n) => Math.abs(travel[n]));
      return { start, end, support, landing, swing, travel: travel[swing], face: m0.face };
    }

    // Raise the swinging foot off the floor mid-step, as real feet do: the knee bends and
    // the thigh comes through, most in the middle of the step.
    static lift(pose, step, e, face) {
      if (Math.abs(step.travel) < 0.04) return pose;
      const amount = Math.sin(Math.PI * e) * Math.min(1.0, Math.abs(step.travel) / 0.15);
      const leg = step.swing === "fl2" ? "fl" : "bl";
      const [thigh, knee] = pose[leg];
      const forward = step.travel * face > 0 ? 1 : -1;
      const lifted = { ...pose };
      lifted[leg] = [thigh + 14 * amount * forward, knee + 32 * amount];
      return lifted;
    }

    // Where the hips are while the feet are on the floor: the foot that bears the weight
    // stays planted, then the weight moves onto the foot that will bear it next, so feet
    // don't slide. This covers steps, runs and pose changes.
    static planted(step, e, x0, x1, pts) {
      const { start, end, support, landing } = step;
      const held = x0 + start[support][0] - pts[support][0];          // that foot stays where it was
      const arrived = x1 + end[landing][0] - pts[landing][0];         // the next one lands where it will be
      const w = e * e * (3 - 2 * e);                                   // the weight moves across over the step
      const planted_x = _lerp(held, arrived, w);
      // Never pull the hips far off their smooth path.
      const smooth_x = _lerp(x0, x1, e);
      return smooth_x + Math.max(-PLANT_GIVE, Math.min(PLANT_GIVE, planted_x - smooth_x));
    }

    get x() { return this.now()[1][0]; }

    get doing() { return (this.plan.length ? this.plan[0] : this.cur).tag; }

    points() {
      const [pts, [hx, hy]] = this.now();
      const out = {};
      for (const n in pts) out[n] = [pts[n][0] + hx, pts[n][1] + hy];
      return out;
    }

    parts() {
      let [pts, hip, pose] = this.now();
      if (Object.keys(this.tails).length) {            // cloth and hair where they have swung to
        pts = { ...pts };
        for (const tip in this.tails) {
          const [u, v] = this.tails[tip];
          if (tip in pts) pts[tip] = [u - hip[0], v - hip[1]];
        }
      }
      if (this.wire && this.sticks) {
        return draw_sticks(pts, hip, this.k, { weapon: this.weapon, size: this.size, look: this.look, cell: this.wire });
      }
      if (this.wire) {
        const dt = this.detail || {};
        return draw_wire(pts, hip, this.k, { weapon: this.weapon, size: this.size, look: this.look, cell: this.wire,
                                             ribs: dt.ribs ?? true, joints: dt.joints ?? true });
      }
      return draw_fighter(pts, hip, pose, this.k, { weapon: this.weapon, gloves: this.style ? this.style.gloves : this.style,
                                                    size: this.size, look: this.look });
    }

    // Put on the art's outfit number outfit (counting round): its hair, hat and clothes
    // (see costumes.OUTFITS). Returns its name.
    dress(outfit) {
      if (!(this.style && this.style.name in LOOKS)) return null;
      const wear = OUTFITS[this.style.name];
      this.outfit = py.mod(outfit, wear.length);
      this.look = { ...LOOKS[this.style.name], ...wear[this.outfit] };
      this.tails = {};                               // cloth and hair start again at rest
      this._now = [null];                            // (the pose is worked out again)
      return wear[this.outfit].name;
    }

    // Let cloth and hair follow the body: each tail springs back toward its resting shape,
    // keeps some of its swing and droops a little, but never stretches. Worked out in
    // sub-steps of at most half a step, so it swings the same at any pace.
    settle(dt) {
      const n = Math.max(1, Math.ceil(dt / 0.5 - 1e-9));
      for (let i = 0; i < n; i++) this._settle(dt / n);
    }

    _settle(dt) {
      const rigid = this.points();
      for (const [tip, root] of TAILS) {
        if (!(tip in rigid) || !(root in rigid)) continue;
        const length = py.hypot(rigid[tip][0] - rigid[root][0], rigid[tip][1] - rigid[root][1]);
        const [ru, rv] = root in this.tails ? this.tails[root].slice(0, 2) : rigid[root];
        const tu = ru + rigid[tip][0] - rigid[root][0], tv = rv + rigid[tip][1] - rigid[root][1];
        const state = this.tails[tip];
        if (state == null || py.hypot(state[0] - tu, state[1] - tv) > 3 * length + 0.05) {
          this.tails[tip] = [tu, tv, 0.0, 0.0];      // new, or the fighter vanished: start at rest
          continue;
        }
        let [u, v, du, dv] = state;
        du = du * TAIL_DAMP ** dt + (tu - u) * TAIL_SPRING * dt;
        dv = dv * TAIL_DAMP ** dt + ((tv - v) * TAIL_SPRING + TAIL_DROOP) * dt;
        u = u + du * dt; v = v + dv * dt;
        const gap = py.hypot(u - ru, v - rv) || 1e-9;
        u = ru + (u - ru) * length / gap; v = rv + (v - rv) * length / gap;
        this.tails[tip] = [u, v, du, dv];
      }
    }

    // dt of a step on (less than 1 for smooth or slow motion). Returns the key moment just
    // reached, if any.
    tick({ dt = 1.0 } = {}) {
      if (!this.plan.length) return null;
      this.s += dt;
      if (this.s >= this.plan[0].steps - 1e-9) {
        this.cur = this.plan.shift(); this.s = 0;
        if (this.cur.at === "ground") this.cur.x = _clamp(this.cur.x);
        return this.cur;
      }
      return null;
    }

    // Move the fighter, and the rest of its move, dx across the floor (not up a wall).
    // Returns how much of dx a wall stopped.
    shove(dx) {
      const x = this.x;
      const to = _clamp(x + dx);
      const moved = to - x;
      for (const m of [this.cur, ...this.plan]) {
        if (m.at !== "wall") m.x = _clamp(m.x + moved);
      }
      this._now = [null];
      const left = dx - moved;
      return Math.abs(left) > 1e-4 ? left : 0.0;
    }

    // Stop the current move where it is and do something else.
    interrupt(moments) {
      const [pts, [hx, hy], pose, face, turn] = this.now();
      this.cur = M(pose, { x: hx, at: "air", y: hy, face, spin: turn * face });
      this.plan = moments; this.s = 0;
    }

    // --- choosing moves -----------------------------------------------------------

    // Pick the next move, by this fighter's art, temper and the distance.
    choose(other) {
      const st = this.style;
      const x = this.x, d = other.x > this.x ? 1 : -1;
      const dist = Math.abs(other.x - x);
      const t = st.temper, rnd = () => this.rng.random();
      const band = dist < st.reach ? "close" : (dist < 0.85 ? "mid" : "far");
      if (this.rush > 0) return flow(this.rush_step(other));
      if (this.focus >= 1 && dist < 0.85 && other.doing !== "down" && !other.rushing && rnd() < 0.5 * t.aggr) {
        this.begin_rush();
        return flow(this.rush_step(other));
      }
      const jumps = st.jumps;
      const react = t.react * (other.rushing ? 0.4 : 1.0);     // a combo comes too fast to read
      let moves;
      if (other.doing === "attack" && dist < st.reach + 0.15 && rnd() < react) {
        moves = [["block", 3], ["dodge", 2], ["duck", 1.2], ["slip", 0.8]].concat(jumps ? [["backflip", 2 * t.acro]] : []);
        const low = other.plan.slice(0, 3).some((m) => m.hit &&
          (m.trip || among(m.pose, [SWEEP, MT_LOW, ST_SWEEP, C_COMPASS, FLOOR_SWEEP, LOW_KICK])));
        if (low) moves = [["duckblock", 3], ["hop", 2], ["block", 1], ["dodge", 1]];   // block it low, or jump over it
      } else if (other.doing === "taunt" && rnd() < 0.75) {
        moves = [["answer", 1]];                     // called out: go
      } else {
        moves = [];
        st.moves.forEach(([where, w], i) => {
          if (where === band || where === "any" || (where === "mid" && band === "far")) moves.push([["art", i], w * t.aggr]);
        });
        moves.push(...{ close: [["retreat", 1], ["bounce", 1], ["throw", (this.weapon ? 0.5 : 0.9) * t.aggr]],
                        mid: [["advance", 3], ["bounce", 1], ["beckon", 0.5]],
                        far: [["advance", 3], ["bounce", 0.6], ["beckon", 0.8]] }[band]);
        if (band === "close" && st.name !== "Boxing") moves.push(["roundhouse", 0.5 * t.aggr]);   // a roundhouse, now and then
        if (band === "close" || band === "mid") moves.push(["variation", 0.6 * t.aggr]);        // ... and the variations
        if (st.leaps && !jumps && band !== "close") moves.push(["flying", 0.8 * t.aggr]);
        if (jumps) {
          moves.push(...{ close: [["backflip", 1.2 * t.acro]],
                          mid: [["flying", 1.2 * t.aggr], ["wallrun", 1.0 * t.acro]],
                          far: [["flying", 1.2 * t.aggr], ["wallrun", 0.9 * t.acro]] }[band]);
        }
      }
      const name = pick(rnd, moves);
      if (Array.isArray(name)) return flow(this.from_art(st.moves[name[1]][2], x, d, dist, { other }));
      return flow(this["move_" + name](x, d, dist, other));
    }

    // The pose with its striking limb bent to reach a target on the opponent: the head or
    // chest for punches and high kicks, the legs for low kicks and sweeps, the body for
    // knees. Out of reach, the limb points at the target.
    aim(pose, hit, x, face, other, { want = null, hips = null } = {}) {
      if (!["hand", "back", "foot", "knee", "elbow"].includes(hit)) return pose;
      const tp = other.points();
      const chest = [(tp.hip[0] + tp.shoulder[0]) / 2, (tp.hip[1] * 0.4 + tp.shoulder[1] * 0.6)];
      const low = among(pose, [SWEEP, MT_LOW, ST_SWEEP, C_COMPASS]) || pose.lean > 30;
      const legs = [(tp.fl1[0] + tp.bl1[0]) / 2, (tp.fl1[1] + tp.bl1[1]) / 2];
      const belly = [(tp.hip[0] * 0.6 + tp.shoulder[0] * 0.4), (tp.hip[1] * 0.65 + tp.shoulder[1] * 0.35)];
      let target;
      if (want === "high") target = tp.head;                         // the player asked: at the head ...
      else if (want === "chest") target = chest;
      else if (want === "floor") target = [(tp.fl2[0] + tp.bl2[0]) / 2, (tp.fl2[1] + tp.bl2[1]) / 2];   // ... the ankles
      else if (want === "low") target = (hit === "foot" || hit === "knee") ? legs : belly;
      else if (hit === "foot") target = low ? legs : (pose.fl[0] > 105 && this.rng.random() < 0.5 ? tp.head : chest);
      else if (hit === "knee") target = chest;
      else target = this.rng.random() < 0.55 ? tp.head : chest;
      const [hx, hy] = hips || place(M(pose, { x, face }), this.look, { size: this.size });
      const rel = body(pose, face, this.look, 0, { weapon: null, size: this.size });
      const [limb_key, root] = { hand: ["fa", "shoulder"], back: ["ba", "shoulder"], elbow: ["fa", "shoulder"],
                                 foot: ["fl", "hip"], knee: ["fl", "hip"] }[hit];
      const rx = hx + rel[root][0], ry = hy + rel[root][1];
      const dx = target[0] - rx, dy = target[1] - ry;
      const theta = py.degrees(Math.atan2(face * dx, dy));         // the target's direction, as a pose angle
      let [a, b] = root === "shoulder" ? [0.28, 0.26] : [0.42, 0.42];
      a = a * this.size; b = b * this.size;
      const reach = py.hypot(dx, dy);
      const fresh = { ...pose };
      if (hit === "knee" || hit === "elbow") {                     // point the joint itself at the target
        const bend = pose[limb_key][1];
        fresh[limb_key] = [theta, bend];
        return fresh;
      }
      const dd = Math.min(reach, (a + b) * 0.97);
      const inner = py.degrees(Math.acos(Math.max(-1.0, Math.min(1.0, (a * a + dd * dd - b * b) / ((2 * a * dd) || 1e-9)))));
      const bend = 180 - py.degrees(Math.acos(Math.max(-1.0, Math.min(1.0, (a * a + b * b - dd * dd) / (2 * a * b)))));
      if (root === "shoulder") fresh[limb_key] = [theta - inner, bend];   // elbows bend up and forward
      else fresh[limb_key] = [theta + inner, bend];                       // knees bend the other way
      return fresh;
    }

    // Turn a move from an art's list into key moments, ending back on guard. Steps forward
    // stop short of the opponent (a weapon keeps its length away). A move that opens with a
    // strike on the floor first winds up, and every strike on the floor snaps out; quick (a
    // counter) leaves the wind-up out.
    from_art(seq, x, d, dist, { other = null, quick = false, want = null } = {}) {
      const out = [];
      let last = x;
      const keep = ["katana", "staff"].includes(this.weapon) ? 0.38 : 0.22;
      const room = Math.max(0.0, dist - keep);
      seq.forEach((st, i) => {
        const start = last;
        last = _clamp(x + d * Math.min(st.dx, room));
        const kw = { ...st.kw };
        let pose = st.p;
        const grounded = (kw.at ?? "ground") === "ground" && !kw.flip && (kw.arc ?? 0) <= 0.05;
        if (st.hit && other != null && grounded && st.face > 0) pose = this.aim(pose, st.hit, last, d, other, { want });
        if (st.hit && grounded && !quick && i === 0 && st.face > 0) {   // (a chamber is a wind-up already)
          const share = st.power ? WIND_UP_POWER : WIND_UP;
          out.push(M(wind_up(this.style.guard, pose, share, st.hit), { x: start, face: d, steps: st.power ? 2 : 1,
                                                                      tag: "attack", curve: "out" }));
        }
        if (st.hit && grounded && !("curve" in kw)) kw.curve = "in";   // snap: fastest at the moment of impact
        out.push(M(pose, { x: last, face: d * st.face, steps: st.steps, hit: st.hit, tag: st.tag, power: st.power, ...kw }));
        if (st.hit) {                              // follow through: hold the strike a beat
          out.push({ ...out[out.length - 1], hit: null, steps: 1, throw: false, vanish: false, flip: 0, arc: 0.0 });
        }
      });
      out.push(M(this.style.guard, { x: last, face: d, steps: 3 }));
      return out;
    }

    g(x, d, { steps = 3 } = {}) {
      return M(this.style.guard, { x, face: d, steps });
    }

    // --- slow-motion combos and the player's orders ---------------------------------

    // The art's moves that strike (on the floor, if ground): all of them, or only those
    // with (power=true) or without (false) a power blow.
    strikes({ power = null, ground = true } = {}) {
      const seqs = this.style.moves.map((m) => m[2]).filter((seq) => seq.some((s) => s.hit)
        && (!ground || seq.every((s) => (s.kw.at ?? "ground") === "ground" && !s.kw.flip && (s.kw.arc ?? 0) <= 0.05)));
      if (power == null) return seqs;
      const some = seqs.filter((seq) => seq.some((s) => s.power) === power);
      return some.length ? some : seqs;
    }

    // A quick step to within striking distance, if out of it: [moments, x, dist].
    close_in(x, d, dist) {
      const want = this.style.reach * 0.85;
      if (dist <= want + 0.04) return [[], x, dist];
      const to = _clamp(x + d * Math.min(dist - want, 0.5));
      return [[M(stride_pose(this.style.guard), { x: to, face: d, steps: 1, tag: "attack" })], to, Math.abs(dist - Math.abs(to - x))];
    }

    begin_rush() {
      this.rush = this.rng.randint(...RUSH_HITS);
      this.focus = 0.0;
      this.rushing = this.rush_new = true;
    }

    // The next blow of a slow-motion combo: close in, strike, no guard in between; the last
    // one is a power blow with a wind-up (the finisher).
    rush_step(other) {
      let x = this.x;
      const d = other.x > this.x ? 1 : -1;
      const seqs = this.strikes();
      if (!seqs.length) {
        this.rush = 0;
        return [this.g(x, d, { steps: 2 })];
      }
      let out, dist;
      [out, x, dist] = this.close_in(x, d, Math.abs(other.x - x));
      this.rush -= 1;
      const last = this.rush === 0;
      let moves = this.from_art(this.rng.choice(seqs), x, d, dist, { other, quick: !last });
      if (!last) moves = moves.slice(0, -1);         // straight into the next blow
      else {
        for (const m of py.reversed(moves)) {
          if (m.hit) { Object.assign(m, { power: true, finisher: true }); break; }
        }
      }
      return out.concat(moves);
    }

    // A punch or a kick, high (at the head) or low (the body, or the legs), from the art's
    // own moves when it has one, else a plain one; a power blow winds up first.
    blow(height, kind, power, other) {
      let x = this.x;
      const d = other.x > this.x ? 1 : -1;
      let dist = Math.abs(other.x - x);
      const hits = kind === "punch" ? ["hand", "back", "elbow", "weapon"] : ["foot", "knee"];
      let seqs = this.strikes({ ground: true }).filter((seq) =>
        seq.filter((s) => s.hit).length === 1 && hits.includes(seq.find((s) => s.hit).hit));
      const low_poses = [SWEEP, MT_LOW, ST_SWEEP, C_COMPASS];
      const first = (seq) => seq.find((st) => st.hit);
      if (kind === "kick") {               // sweeps and knees are low; the rest are high kicks
        const low = (seq) => among(first(seq).p, low_poses) || first(seq).hit === "knee";
        seqs = seqs.filter((seq) => low(seq) === (height === "low"));
      }
      if (!seqs.length) {
        const [pose, hit] = { "high,punch": [PUNCH, "hand"], "low,punch": [LOW_PUNCH, "hand"],
                              "high,kick": [HIGH_KICK, "foot"], "low,kick": [LOW_KICK, "foot"] }[height + "," + kind];
        seqs = [[A_(pose, { dx: 0.05, steps: 2, hit })]];
      }
      let seq = this.rng.choice(seqs).map((s) => ({ ...s, power: s.power || (power && Boolean(s.hit)) }));
      if (this.weapon && kind === "punch") {           // a blade or staff cuts high or low
        seq = seq.map((s) => (s.hit ? { ...s, p: { ...s.p, fa: [s.p.fa[0] + (height === "high" ? 25 : -20), s.p.fa[1]] } } : s));
      }
      let out;
      [out, x, dist] = dist < this.style.reach + 0.35 ? this.close_in(x, d, dist) : [[], x, dist];
      return out.concat(this.from_art(seq, x, d, dist, { other, quick: !power, want: height }));
    }

    // The moments for what the player asked: move left or right, jump, block, strike, a
    // power blow, a throw or (with full focus) a slow-motion combo. Empty if it can't be done.
    order(name, other) {
      let x = this.x;
      const d = other.x > this.x ? 1 : -1;
      let dist = Math.abs(other.x - x);
      const guard = this.style.guard;
      if (name === "left" || name === "right") {
        let dx = name === "left" ? -0.14 : 0.14;
        if (dx * d > 0) dx = Math.min(dx * d, Math.max(0.0, dist - 0.2)) * d;   // no walking through the opponent
        const to = _clamp(x + dx);
        return [M(stride_pose(guard), { x: x + (to - x) * 0.6, face: d, steps: 1, tag: "ready" }),
                M(guard, { x: to, face: d, steps: 1, tag: "ready" })];
      }
      if (name === "duck") return this.move_duck(x, d, dist, other, { hold: true });
      if (name === "block" && this.crouched()) return this.move_duckblock(x, d, dist, other);
      if (["forward", "back"].includes(name.split("_")[0])) {
        const parts = name.split("_");
        return this.move_arrow(parts[0], parts.slice(1, 3).join("_"), parts.includes("power"), x, d, dist, other);
      }
      if (name.startsWith("round_kick")) {
        const power = name.endsWith("power");
        if (this.crouched()) return this.move_spin_sweep(x, d, dist, other, { power });
        return this.move_roundhouse(x, d, dist, other, { spin: power });
      }
      if (name === "hop") return this.move_hop(x, d, dist, other);
      const blow = name.split("_");                  // e.g. high_kick, low_punch_power
      if (blow.length >= 2 && ["punch", "kick"].includes(blow[1]) && this.crouched()) {
        return this.move_crouched(blow[0] === "high", blow[1], blow.includes("power"), x, d, dist, other);
      }
      if (blow.length >= 2 && ["high", "low"].includes(blow[0]) && ["punch", "kick"].includes(blow[1])) {
        return this.blow(blow[0], blow[1], blow.includes("power"), other);
      }
      if (name === "jump") {
        if (!this.style.leaps) return this.move_dodge(x, d, dist, other);
        if (dist > 0.35 || !this.style.jumps) return this.move_flying(x, d, dist, other);
        return this.move_backflip(x, d, dist, other);
      }
      if (name === "block") {
        const [b1, b2] = this.style.block;
        return [M(b1, { x, face: d, steps: 1, tag: "block" }), M(b2, { x, face: d, steps: 3, tag: "block" }),
                M(guard, { x, face: d, steps: 1, tag: "ready" })];
      }
      if (name === "strike" || name === "power") {
        const power = name === "power";
        const seqs = this.strikes({ power, ground: !power });
        if (!seqs.length) return [];
        let out;
        [out, x, dist] = dist < this.style.reach + 0.35 ? this.close_in(x, d, dist) : [[], x, dist];
        const moves = this.from_art(this.rng.choice(seqs), x, d, dist, { other, quick: !power });
        if (power && !moves.some((m) => m.power)) {
          for (const m of py.reversed(moves)) {
            if (m.hit) { m.power = true; break; }
          }
        }
        return out.concat(moves);
      }
      if (name === "throw") return this.move_throw(x, d, dist, other);
      if (name === "wallrun") return this.move_wallrun(x, d, dist, other);
      if (name === "wallrun_left" || name === "wallrun_right") {
        return this.move_wallrun(x, d, dist, other, { wall: name.endsWith("left") ? -1 : 1 });
      }
      if (name === "rush" && this.focus >= 1 && !other.rushing) {
        this.begin_rush();
        return this.rush_step(other);
      }
      return [];
    }

    move_bounce(x, d, dist, other) {
      return [M(this.style.bounce, { x, face: d, steps: 3 }), this.g(x, d)];
    }

    move_advance(x, d, dist, other) {
      if (dist > 0.9) return this.move_dash(x, d, dist, other);
      const stride = Math.min(0.18 + 0.12 * this.rng.random(), Math.max(0.0, dist - 0.3));
      if (stride < 0.05) return this.move_bounce(x, d, dist, other);
      // A shuffle step: the front foot reaches, the back foot follows (see planted).
      const wide = stride_pose(this.style.guard);
      return [M(wide, { x: x + d * stride * 0.6, face: d, steps: 2 }), this.g(x + d * stride, d, { steps: 2 })];
    }

    // Run across the floor toward the opponent, stopping just out of reach.
    move_dash(x, d, dist, other) {
      const stop = _clamp(other.x - d * (0.32 + 0.15 * this.rng.random()));
      const far = Math.abs(stop - x);
      const strides = Math.max(2, Math.trunc(far / 0.16));
      const out = [];
      for (let i = 0; i < strides; i++) {
        out.push(M(i % 2 === 0 ? RUN_1 : RUN_2, { x: x + d * far * (i + 1) / strides, face: d, steps: 2, arc: 0.025 }));
      }
      return out.concat([this.g(stop, d, { steps: 3 })]);
    }

    // Call the other one in: the open hand, curling its fingers, come on.
    move_beckon(x, d, dist, other) {
      const line = this.rng.choice(CALL_LINES);
      return [M(BECKON_1, { x, face: d, steps: 3, tag: "taunt", say: line }),
              M(BECKON_2, { x, face: d, steps: 2, tag: "taunt" }), M(BECKON_1, { x, face: d, steps: 2, tag: "taunt" }),
              M(BECKON_2, { x, face: d, steps: 2, tag: "taunt" }), this.g(x, d, { steps: 3 })];
    }

    // Answer a call: say so, then charge in or leap at the caller.
    move_answer(x, d, dist, other) {
      const line = this.rng.choice(REPLY_LINES);
      let move;
      if (dist > 0.5 && this.style.jumps && this.rng.random() < 0.5) move = this.move_flying(x, d, dist, other);
      else move = this.move_dash(x, d, Math.max(dist, 0.95), other);
      move[0] = { ...move[0], say: line };
      return move;
    }

    // Step in and reach for a hold (see LiveFight.grab); a miss grabs air.
    move_throw(x, d, dist, other) {
      const reach = dist > 0.15 ? _clamp(other.x - d * 0.15) : x;
      return [M(GRAB, { x: reach, face: d, steps: 2, tag: "attack", grab: true, curve: "in" }), this.g(reach, d, { steps: 3 })];
    }

    // Heaved over a thrower at x facing d: up over the shoulder, a turn in the air, down
    // flat on the back behind them, then up again (or not).
    thrown(x, d, { out = false } = {}) {
      let land = _clamp(x - d * 0.42);
      const guard = this.style.guard;
      const slam = { ...M(FALLEN, { x: land, face: d, spin: -90, flip: 360, steps: 3, tag: "down", curve: "in" }), slam: true };
      const hop = M(FALLEN, { x: _clamp(land - d * 0.05), face: d, spin: -90, arc: 0.06, steps: 2, tag: "down" });   // bounce
      const path = [M(TUMBLE, { x: x + d * 0.04, at: "air", y: GROUND - 0.95, face: -d, spin: -150, steps: 3, tag: "down",
                                curve: "out" }), slam, hop];
      land = hop.x;
      if (out) {
        this.interrupt(flow(path.concat([M(FALLEN, { x: land, face: d, spin: -90, steps: 60, tag: "down" })])));
        return;
      }
      this.interrupt(flow(path.concat([M(FALLEN, { x: land, face: d, spin: -90, steps: 7, tag: "down" }),
                                       M(COIL, { x: land, face: d, arc: 0.15, steps: 4, tag: "down" }),
                                       M(guard, { x: land, face: d, steps: 3 })])));
    }

    move_retreat(x, d, dist, other) {
      const back = _clamp(x - d * 0.18);
      return [M(stride_pose(this.style.guard), { x: x - d * 0.1, face: d, steps: 2 }), this.g(back, d, { steps: 2 })];
    }

    move_block(x, d, dist, other) {
      const [b1, b2] = this.style.block;
      return [M(b1, { x, face: d, steps: 2, tag: "block" }), M(b2, { x, face: d, steps: 3, tag: "block" }),
              this.g(x, d, { steps: 2 })];
    }

    // Get down: a crouch that high blows pass over. Held (the player keeps the key down),
    // it stays down.
    move_duck(x, d, dist, other, { hold = false } = {}) {
      const out = [M(DUCK, { x, face: d, steps: 2, tag: "duck", curve: "out" }), M(DUCK, { x, face: d, steps: 2, tag: "duck" })];
      return hold ? out : out.concat([M(DUCK, { x, face: d, steps: 2, tag: "duck" }), this.g(x, d, { steps: 2 })]);
    }

    // Where the hips go so that point (of pose) meets aim_at on the opponent: a step in
    // (at most most) or back (at most back) from x.
    reach_to(pose, point, x, d, other, aim_at, { most = 0.2, back = 0.1 } = {}) {
      const rel = body(pose, d, this.look, 0, { weapon: null, size: this.size })[point][0] * d;
      const want = other.points()[aim_at][0] - d * rel;
      return _clamp(x + Math.max(-back, Math.min(most, (want - x) * d)) * d);
    }

    // Down in a crouch: a high punch is an uppercut, a low one a jab at the body that stays
    // down; a low kick sweeps the ankles along the floor, a high one rises up from the
    // crouch to the chin. The low ones end still down, so they can follow each other.
    move_crouched(high, kind, power, x, d, dist, other) {
      if (kind === "punch" && high) return this.move_uppercut(x, d, dist, other, { power });
      const down = [M(DUCK, { x: null, face: d, steps: 2, tag: "duck" })];         // (x filled in below)
      let to, hit, out;
      if (kind === "punch") {
        to = this.reach_to(CROUCH_JAB, "fa2", x, d, other, "hip", { most: 0.12 });
        hit = M(this.aim(CROUCH_JAB, "hand", to, d, other, { want: "low" }), { x: to, face: d, steps: 1, hit: "hand",
                tag: "attack", power, curve: "in" });
        hit.jab = true; hit.move = "Crouch jab";
        out = power ? [M(DUCK, { x, face: d, steps: 1, tag: "attack" })] : [];
        out.push(hit, M(CROUCH_JAB, { x: to, face: d, steps: 1, tag: "attack" }));
      } else if (!high) {
        to = this.reach_to(FLOOR_SWEEP, "fl2", x, d, other, "fl2", { most: 0.15 });
        hit = M(this.aim(FLOOR_SWEEP, "foot", to, d, other, { want: "floor" }), { x: to, face: d, steps: 2, hit: "foot",
                tag: "attack", power, curve: "in", say: null });
        hit.trip = true; hit.move = "Crouch sweep";
        out = [M(SWEEP_LOAD, { x, face: d, steps: power ? 3 : 2, tag: "attack", curve: "out" }), hit,
               M(SWEEP_LOAD, { x: to, face: d, steps: 2, tag: "attack" })];
      } else {
        to = this.reach_to(RISING_KICK, "fl2", x, d, other, "head", { most: 0.25 });
        const pose = this.aim(RISING_KICK, "foot", to, d, other, { want: "high" });
        hit = M(pose, { x: to, face: d, steps: 2, hit: "foot", tag: "attack", power, curve: "in" });
        hit.lift = "Rising kick!";
        return [M(UPPER_LOAD, { x, face: d, steps: power ? 2 : 1, tag: "attack", curve: "out" }), hit,
                M(RISING_KICK, { x: to, face: d, steps: 2, tag: "attack", curve: "out" }),
                M(this.style.guard, { x: to, face: d, steps: 3, tag: "ready" })];
      }
      down[0].x = to;
      return out.concat(down);
    }

    // A block from the crouch: the forearms down across the body, staying down.
    move_duckblock(x, d, dist, other) {
      return [M(DUCK_BLOCK, { x, face: d, steps: 1, tag: "block" }), M(DUCK_BLOCK, { x, face: d, steps: 3, tag: "block" }),
              M(DUCK, { x, face: d, steps: 1, tag: "duck" })];
    }

    // A roundhouse kick: the knee up, the leg sweeping round in an arc and snapping in at
    // the head. spin: turn the back first and whip round, a power blow from further.
    move_roundhouse(x, d, dist, other, { spin = false } = {}) {
      const to = this.reach_to(ROUNDHOUSE, "fl2", x, d, other, "head", { most: spin ? 0.3 : 0.2 });
      const pose = this.aim(ROUNDHOUSE, "foot", to, d, other, { want: "high" });
      const hit = M(pose, { x: to, face: d, steps: 2, hit: "foot", tag: "attack", power: spin, curve: "linear" });
      hit.named = spin ? "Spinning kick!" : "Roundhouse!";
      const swing = M(ROUND_SWING, { x: x + (to - x) * 0.6, face: d, steps: 1, tag: "attack", curve: "linear" });
      swing.swing = "foot";                         // the foot leaves a trail round the arc
      let out = [M(ROUND_CHAMBER, { x: x + (to - x) * 0.3, face: d, steps: 2, tag: "attack", curve: "in" })];
      if (spin) {                                   // the back turned, then all the way round
        out = [M(T_SPIN, { x: x + (to - x) * 0.2, face: -d, steps: 2, tag: "attack", curve: "in" }),
               M(ROUND_CHAMBER, { x: x + (to - x) * 0.4, face: -d, steps: 1, tag: "attack", curve: "linear" })];
      }
      return out.concat([swing, hit, M(ROUND_CHAMBER, { x: to, face: d, steps: 2, tag: "attack", curve: "out" }),
                         M(this.style.guard, { x: to, face: d, steps: 2, tag: "ready" })]);
    }

    // An arrow and a blow together: way "forward" (toward the opponent) or "back", blow
    // high_kick, low_kick, round_kick, high_punch or low_punch. Forward: a side kick, a leg
    // kick, a double kick, a superman punch, an elbow. Back: a back kick, a stop kick, a
    // hook kick, a spinning backfist, a palm strike that shoves them away.
    move_arrow(way, blow, power, x, d, dist, other) {
      const guard = this.style.guard;
      const end = (at) => M(guard, { x: at, face: d, steps: 2, tag: "ready" });
      const strike = (pose, hit, point, to, want, name, { steps = 2, face = null, ...extra } = {}) => {
        face = face == null ? d : face;
        const p = this.aim(pose, hit, to, face, other, { want });
        const strong = extra.strong ?? false;
        delete extra.strong;
        const m = M(p, { x: to, face, steps, hit, tag: "attack", power: power || strong, curve: "in" });
        Object.assign(m, { named: name, ...extra });
        return m;
      };
      const wb = way + "," + blow;
      let to;
      if (wb === "forward,high_kick") {             // skip in, the side kick driving them back
        to = this.reach_to(SIDE_KICK, "fl2", x, d, other, "shoulder", { most: 0.35 });
        return [M(SIDE_CHAMBER, { x: x + (to - x) * 0.5, face: d, steps: 2, tag: "attack", curve: "in" }),
                strike(SIDE_KICK, "foot", "fl2", to, "chest", "Side kick!", { push: true }),
                M(SIDE_CHAMBER, { x: to, face: d, steps: 1, tag: "attack" }), end(to)];
      }
      if (wb === "back,high_kick") {                // turn away, the heel driven back into them
        to = this.reach_to(BACK_KICK, "fl2", x, d, other, "hip", { most: 0.2 });
        return [M(T_SPIN, { x: x + (to - x) * 0.4, face: -d, steps: 2, tag: "attack", curve: "in" }),
                strike(BACK_KICK, "foot", "fl2", to, "chest", "Back kick!", { face: -d, strong: true, push: true }),
                M(T_SPIN, { x: to, face: -d, steps: 1, tag: "attack" }), end(to)];
      }
      if (wb === "forward,low_kick") {              // a low roundhouse into the thigh
        to = this.reach_to(LEG_KICK, "fl2", x, d, other, "fl1", { most: 0.25 });
        const swing = M(ROUND_SWING, { x: x + (to - x) * 0.6, face: d, steps: 1, tag: "attack", curve: "in" });
        swing.swing = "foot";
        return [swing, strike(LEG_KICK, "foot", "fl2", to, "low", "Leg kick!"), end(to)];
      }
      if (wb === "back,low_kick") {                 // a step back, a push kick at the knee
        to = this.reach_to(STOP_KICK, "fl2", x, d, other, "fl1", { most: 0.0, back: 0.12 });
        return [M(stride_pose(guard), { x: x + (to - x) * 0.6, face: d, steps: 1, tag: "attack" }),
                strike(STOP_KICK, "foot", "fl2", to, "low", "Stop kick!", { push: true }), end(to)];
      }
      if (wb === "forward,round_kick") {            // low, then high, without the foot coming down
        to = this.reach_to(ROUNDHOUSE, "fl2", x, d, other, "head", { most: 0.25 });
        const first = strike(LEG_KICK, "foot", "fl2", to, "low", null, { steps: 2 });
        delete first.named;
        first.move = "Double kick";
        const swing = M(ROUND_CHAMBER, { x: to, face: d, steps: 1, tag: "attack", curve: "linear" });
        swing.swing = "foot";
        return [M(ROUND_CHAMBER, { x: x + (to - x) * 0.5, face: d, steps: 1, tag: "attack", curve: "in" }), first, swing,
                strike(ROUNDHOUSE, "foot", "fl2", to, "high", "Double kick!"), end(to)];
      }
      if (wb === "back,round_kick") {               // turn away, the heel hooking round at the head
        to = this.reach_to(HOOK_KICK, "fl2", x, d, other, "head", { most: 0.25 });
        const wind = M(HOOK_WIND, { x: x + (to - x) * 0.6, face: d, steps: 1, tag: "attack", curve: "linear" });
        wind.swing = "foot";
        return [M(T_SPIN, { x: x + (to - x) * 0.3, face: -d, steps: 2, tag: "attack", curve: "in" }), wind,
                strike(HOOK_KICK, "foot", "fl2", to, "high", "Hook kick!", { strong: true }), end(to)];
      }
      if (wb === "forward,high_punch") {            // a leap, the fist driven down at the head
        to = this.reach_to(SUPERMAN, "fa2", x, d, other, "head", { most: 0.4 });
        const hit = strike(SUPERMAN, "hand", "fa2", to, "high", "Superman punch!");
        hit.arc = 0.08;
        return [M(COIL, { x, face: d, steps: 1, tag: "attack", curve: "out" }), hit, end(to)];
      }
      if (wb === "back,high_punch") {               // turn away and the back of the fist whips round
        to = this.reach_to(BACKFIST, "fa2", x, d, other, "head", { most: 0.2 });
        const swing = M(T_SPIN, { x: x + (to - x) * 0.5, face: -d, steps: 2, tag: "attack", curve: "in" });
        swing.swing = "hand";
        return [swing, strike(BACKFIST, "hand", "fa2", to, "high", "Spinning backfist!"), end(to)];
      }
      if (wb === "forward,low_punch") {             // in close, the elbow
        to = this.reach_to(ELBOW, "fa1", x, d, other, "shoulder", { most: 0.3 });
        return [M(stride_pose(guard), { x: x + (to - x) * 0.6, face: d, steps: 1, tag: "attack" }),
                strike(ELBOW, "elbow", "fa1", to, "chest", "Elbow!", { strong: power }), end(to)];
      }
      // back + low punch: a palm into the chest that shoves them away
      to = this.reach_to(PALM, "fa2", x, d, other, "shoulder", { most: 0.12, back: 0.05 });
      return [M(guard, { x, face: d, steps: 1, tag: "attack" }),
              strike(PALM, "hand", "fa2", to, "chest", "Palm strike!", { push: true }), end(to)];
    }

    // The computer's pick of an arrow-and-blow variation that suits the range (a boxer
    // only punches).
    move_variation(x, d, dist, other) {
      const blows = ["high_punch", "low_punch"].concat(this.style.name === "Boxing" ? [] : ["high_kick", "low_kick", "round_kick"]);
      const way = dist < 0.3 && this.rng.random() < 0.6 ? "back" : this.rng.choice(["forward", "back"]);
      return this.move_arrow(way, this.rng.choice(blows), this.rng.random() < 0.25, x, d, dist, other);
    }

    // From the crouch, the back turned and round again, the leg sweeping the floor at the
    // ankles: it takes the legs away more often than a plain sweep.
    move_spin_sweep(x, d, dist, other, { power = false } = {}) {
      const to = this.reach_to(FLOOR_SWEEP, "fl2", x, d, other, "fl2", { most: 0.2 });
      const hit = M(this.aim(FLOOR_SWEEP, "foot", to, d, other, { want: "floor" }), { x: to, face: d, steps: 2, hit: "foot",
                    tag: "attack", power: true, curve: "linear" });
      Object.assign(hit, { trip: true, named: "Spinning sweep!" });
      const swing = M(SWEEP_LOAD, { x: x + (to - x) * 0.5, face: -d, steps: power ? 2 : 1, tag: "attack", curve: "in" });
      swing.swing = "foot";
      return [swing, hit, M(SWEEP_LOAD, { x: to, face: d, steps: 2, tag: "attack" }), M(DUCK, { x: to, face: d, steps: 1, tag: "duck" })];
    }

    // Duck under the blow and answer from down there: an uppercut, a kick rising to the
    // chin or a sweep at the ankles.
    move_slip(x, d, dist, other) {
      const [high, kind] = this.rng.choice([[true, "punch"], [true, "punch"], [true, "kick"], [false, "kick"]]);
      const out = this.move_duck(x, d, dist, other, { hold: true }).slice(0, 1);
      const moves = this.move_crouched(high, kind, this.rng.random() < 0.3, x, d, dist, other);
      return out.concat(high ? moves : moves.concat([this.g(x, d, { steps: 2 })]));
    }

    // Down in a crouch (or just getting down)?
    crouched() {
      return this.doing === "duck" || this.cur.tag === "duck";
    }

    // From a crouch, a punch comes up as an uppercut: the fist drops, the legs drive the
    // body up and forward and the fist rises into the chin, lifting the opponent off the
    // floor (see LiveFight.land).
    move_uppercut(x, d, dist, other, { power = false } = {}) {
      const to = _clamp(x + d * Math.max(-0.1, Math.min(0.2, dist - 0.34)));   // surge in to where the fist meets the chin
      let pose = this.aim(UPPERCUT, "hand", to, d, other, { want: "high" });
      pose = { ...pose, fa: [pose.fa[0], Math.max(25, pose.fa[1])] };          // the elbow stays bent: it comes up, not out
      const hit = M(pose, { x: to, face: d, steps: 2, hit: "hand", tag: "attack", power, curve: "in" });
      hit.uppercut = true;
      hit.lift = "Uppercut!";
      const out = [M(UPPER_LOAD, { x, face: d, steps: power ? 2 : 1, tag: "attack", curve: "out" })];
      if (power) out.push(M(UPPER_LOAD, { x: x - d * 0.02, face: d, steps: 2, tag: "attack" }));   // sinks lower, holds a beat
      return out.concat([hit, M(UPPER_HIGH, { x: to, face: d, steps: 2, tag: "attack", curve: "out" }),
                         M(this.style.guard, { x: to, face: d, steps: 3, tag: "ready" })]);
    }

    // A jump straight up (drifting a little toward the opponent): low blows pass under it,
    // and a kick at the top makes it a jumping kick (see air_kick).
    move_hop(x, d, dist, other) {
      const to = _clamp(x + d * Math.min(0.12, Math.max(0.0, dist - 0.3)));
      const y0 = place(M(COIL, { x, face: d }), this.look, { size: this.size })[1];
      const y1 = place(M(LANDING, { x: to, face: d }), this.look, { size: this.size })[1];
      const peak = 0.3, steps = 12;
      const out = [M(COIL, { x, face: d, steps: 2, curve: "in", tag: "evade" })];
      out[0].launch = true;
      let last = 0.0;
      for (const [t, pose] of [[0.3, LAUNCH], [0.55, TUCK], [1.0, LANDING]]) {
        const span = t - last;
        const m = M(pose, { x: x + (to - x) * t, at: t < 1 ? "air" : "ground",
                            y: y0 + (y1 - y0) * t - 4 * peak * t * (1 - t), face: d, arc: peak * span * span,
                            steps: Math.max(2, py.round(steps * span)), tag: "evade", curve: "linear" });
        m.hop = true;
        out.push(m);
        last = t;
      }
      return out.concat([this.g(to, d, { steps: 2 })]);
    }

    // Up again in the middle of a jump: a second jump from wherever the fighter is in the
    // air, higher, with a somersault, drifting a little toward the opponent; once a jump. A
    // kick or punch can still follow (air_kick). Returns whether it could.
    double_jump(other) {
      if (!this.plan.length || !this.plan[0].hop || [this.cur, ...this.plan].some((m) => m.double)) return false;
      if (!this.plan.some((m) => m.at === "air")) return false;   // already coming down to land
      const [, [x, y], , face] = this.now();
      const d = other.x > x ? 1 : -1;
      const to = _clamp(x + d * Math.min(0.15, Math.max(0.0, Math.abs(other.x - x) - 0.3)));
      const y1 = place(M(LANDING, { x: to, face: d }), this.look, { size: this.size })[1];
      const rise = DOUBLE_JUMP;
      let peak = rise;                              // the bulge that takes the hips rise above where they are
      for (let n = 0; n < 30; n++) {
        const a = y1 - y;
        const t = peak > 0 ? Math.max(0.0, Math.min(1.0, (1 - a / (4 * peak)) / 2)) : 0.0;
        const low = y + a * t - 4 * peak * t * (1 - t);
        if (low <= y - rise) break;
        peak += 0.02;
      }
      const out = [];
      let last = 0.0;
      for (const [t, pose] of [[0.15, LAUNCH], [0.3, LAUNCH], [0.6, TUCK], [0.8, TUCK], [1.0, LANDING]]) {
        const span = t - last;
        const m = M(pose, { x: x + (to - x) * t, at: t < 1 ? "air" : "ground",
                            y: y + (y1 - y) * t - 4 * peak * t * (1 - t), face: d, arc: peak * span * span,
                            steps: Math.max(2, py.round(16 * span)), tag: "evade", curve: "linear" });
        Object.assign(m, { hop: true, double: true });
        out.push(m);
        last = t;
      }
      out[2].flip = -360;                           // a somersault over the top
      this.interrupt(out.concat([this.g(to, d, { steps: 2 })]));
      this.cur.hop = this.cur.double = true;
      return true;
    }

    // In the middle of a jump: strike at the next moment of the jump. A kick goes out level
    // (high) or down at the legs (low); a punch drives down at the head (high) or both fists
    // club down on the body (low). One strike a jump. Returns whether it could.
    air_kick(high, { kind = "kick", power = false, other = null } = {}) {
      const air = this.plan.filter((m) => m.hop && m.at === "air");
      if (!air.length || this.plan.some((m) => m.kick)) return false;
      const m = air.length === 1 || this.s > 0.3 * air[0].steps ? air[0] : air[Math.min(1, air.length - 1)];
      let [pose, hit, want, named] = {
        kick: [high ? FLYING : AIR_LOW, "foot", high ? "high" : "low", null],
        punch: [high ? AIR_PUNCH : AIR_HAMMER, "hand", high ? "high" : "low", high ? null : "Hammer fist!"],
        round: [T_ROUND, "foot", "high", "Tornado kick!"] }[kind];
      if (kind === "round") {                       // turned away on the way up, round into the kick
        const i = this.plan.indexOf(m);
        if (i > 0 && this.plan[i - 1].at === "air" && this.plan[i - 1] !== this.plan[0]) {
          Object.assign(this.plan[i - 1], { pose: T_SPIN, face: -m.face });
        }
      }
      if (other != null) {
        // Air control: drift (up to AIR_DRIFT) to where the striking limb meets them, the
        // rest of the jump with it; then the limb aimed at its target.
        const point = STRIKE_POINT[hit];
        const tp = other.points();
        const target = want === "high" ? tp.head : [hit === "foot" ? (tp.fl1[0] + tp.bl1[0]) / 2
                                                                   : (tp.hip[0] + tp.shoulder[0]) / 2, 0.0];
        const reach = body(pose, m.face, this.look, 0, { weapon: null, size: this.size })[point][0];
        const shift = Math.max(-AIR_DRIFT, Math.min(AIR_DRIFT, target[0] - reach * 0.85 - m.x));
        for (const later of this.plan.slice(this.plan.indexOf(m))) {
          if (later.hop || later === m) later.x = _clamp(later.x + shift);
        }
        pose = this.aim(pose, hit, m.x, m.face, other, { want, hips: [m.x, m.y] });
      }
      Object.assign(m, { pose, hit, tag: "attack", power: power || kind === "round", kick: true });
      m.move = { "kick,true": "Jumping kick", "kick,false": "Air low kick", "punch,true": "Jumping punch",
                 "punch,false": "Hammer fist" }[kind + "," + Boolean(high)] ?? "Tornado kick";
      if (named) m.named = named;
      return true;
    }

    // Lying on the back after a knockdown: kick from the floor without getting up. high:
    // the knee to the chest, then the foot thrust up and out at the body of someone standing
    // over them; low: a sweep along the floor at the ankles. Then back down, and up as
    // before. Up to three a knockdown. Returns whether it could.
    ground_kick(other, { high = true } = {}) {
      if (!this.plan.length || this.hp <= 0) return false;
      const rest = this.plan[0];
      const kip = this.plan.find((m) => m.kip) ?? null;
      if (rest.pose !== FALLEN || rest.at !== "ground" || rest.tag !== "down" || kip == null) return false;
      if (!("kicks" in kip)) kip.kicks = 0;
      if (kip.kicks >= 3 || this.plan.slice(0, 3).some((m) => m.ground_kick)) return false;
      kip.kicks += 1;
      const x = rest.x;
      const d = other.x > x ? 1 : -1;                // (turned on the back to have the feet toward them)
      const tp = other.points();
      const mid = (a, b, s = 0.5) => [tp[a][0] + (tp[b][0] - tp[a][0]) * s, tp[a][1] + (tp[b][1] - tp[a][1]) * s];
      // What the foot goes for (the first ones preferred): the body, else the thighs; or the
      // ankles, else the shins.
      const targets = high ? [mid("hip", "shoulder"), tp.hip, mid("hip", "fl1"), mid("hip", "bl1")]
                           : [tp.fl2, tp.bl2, mid("fl1", "fl2"), mid("bl1", "bl2")];
      const base = { ...FALLEN, bl: [25, 90], palm: 1 };
      const hips = place(M(FALLEN, { x, face: d, spin: -90 }), this.look, { size: this.size });
      const miss = (leg) => {
        const [fx, fy] = body({ ...base, fl: leg }, d, this.look, -90 * d, { weapon: null, size: this.size }).fl2;
        return Math.min(...targets.map(([tx, ty], i) => py.hypot(hips[0] + fx - tx, hips[1] + fy - ty) + 0.02 * i));
      };
      const legs = [];
      for (let a = -70; a < 125; a += 4) for (const b of [0, 30, 60, 90]) legs.push([a, b]);
      const leg = py.min_by(legs, miss);
      const angle = leg[0];
      const kick = M({ ...base, fl: leg }, { x, face: d, spin: -90, steps: 2, hit: "foot", tag: "attack", curve: "in" });
      Object.assign(kick, { ground_kick: true, named: high ? "Up-kick!" : "Ground sweep!" });
      if (!high) kick.trip = true;
      const chamber = M({ ...base, fl: [angle + 20, 120] }, { x, face: d, spin: -90, steps: 1, tag: "down", curve: "out" });
      this.plan.splice(0, 1, chamber, kick, M(FALLEN, { x, face: d, spin: -90, steps: 2, tag: "down" }), { ...rest, face: d });
      return true;
    }

    // Knocked down and about to get up: instead of a plain kip-up, kick out at the legs from
    // the floor on the way up. Returns whether it could.
    get_up_kick(other) {
      const found = this.plan.findIndex((m) => m.kip);
      const i = found < 0 ? null : found;
      if (i == null || i > 1 || this.plan.some((m) => m.rising)) return false;
      const x = this.plan[i].x;
      const d = other.x > x ? 1 : -1;
      const pose = this.aim(GETUP_KICK, "foot", x, d, other, { want: "low" });
      const hit = M(pose, { x, face: d, steps: 2, hit: "foot", tag: "attack", curve: "in" });
      hit.rising = true;
      hit.named = "Get-up kick!";
      this.plan.splice(i, this.plan.length - i, M(GETUP_KICK, { x, face: d, steps: 2, tag: "down", curve: "out" }), hit,
                       M(COIL, { x, face: d, steps: 2, tag: "ready" }), M(this.style.guard, { x, face: d, steps: 2 }));
      return true;
    }

    move_dodge(x, d, dist, other) {
      const dp = this.style.dodge;
      return [M(dp, { x: x - d * 0.03, face: d, steps: 4, tag: "dodge" }),
              M(dp, { x: x - d * 0.03, face: d, steps: 4, tag: "dodge" }), this.g(x, d)];
    }

    move_backflip(x, d, dist, other) {
      const back = _clamp(x - d * 0.32);
      return [M(CAT, { x: back, face: d, flip: -360, arc: 0.28, steps: 8, tag: "evade" }), this.g(back, d)];
    }

    // A jumping kick, of a kind that suits the art: a flying side kick, a scissor kick (one
    // leg, then the other), a spinning jump kick or a flying knee. A real jump: a crouch, off
    // the floor with the arms swinging up, a parabola through the air, a tuck at the top, the
    // kick snapping out on the way down, and a landing that bends the knees and slides on.
    move_flying(x, d, dist, other) {
      const name = this.style.name;
      const kinds = { "Taekwondo": ["spin", "scissor", "side"], "Muay Thai": ["knee", "knee", "side"],
                      "Capoeira": ["spin", "side"], "Kung Fu": ["side", "scissor", "spin"] }[name] ?? ["side", "scissor"];
      const kind = this.rng.choice(kinds);
      const tp = other.points();
      const target_v = kind !== "knee" ? tp.shoulder[1] * 0.6 + tp.hip[1] * 0.4 : (tp.shoulder[1] + tp.hip[1]) / 2;
      const hit_at = kind !== "scissor" ? 0.78 : 0.82;
      // Where the hips must be at the blow: the kicking leg's length short of the opponent
      // (a knee goes in closer).
      const reach = (kind === "knee" ? 0.2 : 0.4) * this.size / S;
      const strike_x = other.x - d * reach;
      const x1 = _clamp(x + (strike_x - x) / hit_at);
      const y0 = place(M(COIL, { x, face: d }), this.look, { size: this.size })[1];
      const y1 = place(M(LANDING, { x: x1, face: d }), this.look, { size: this.size })[1];
      // How high: the hips at the opponent's chest at the blow, not too low or too high.
      let peak = (y0 + (y1 - y0) * hit_at - target_v) / (4 * hit_at * (1 - hit_at));
      peak = Math.max(0.16, Math.min(0.45, peak));
      const flight = Math.max(10, Math.trunc(Math.abs(x1 - x) / 0.09) + 7);   // steps in the air: some hang time
      const shots = {   // [when, pose, face, hit] through the flight
        side: [[0.22, LAUNCH, d, null], [0.5, TUCK, d, null], [hit_at, FLYING, d, "foot"]],
        scissor: [[0.2, LAUNCH, d, null], [0.55, FLYING, d, "foot"], [hit_at, SCISSOR, d, "back_foot"]],
        spin: [[0.22, LAUNCH, d, null], [0.5, T_SPIN, -d, null], [hit_at, T_ROUND, d, "foot"]],
        knee: [[0.25, LAUNCH, d, null], [0.5, TUCK, d, null], [hit_at, FLY_KNEE, d, "knee"]],
      }[kind];
      const at = (t) => [x + (x1 - x) * t, y0 + (y1 - y0) * t - 4 * peak * t * (1 - t)];
      const out = [M(COIL, { x, face: d, steps: 2, curve: "in", tag: "attack" })];
      out[0].launch = true;                           // dust kicked up at take-off
      let last = 0.0;
      for (const [t, pose, face, hit] of shots.concat([[1.0, LANDING, d, null]])) {
        const span = t - last;
        const [px, py_] = at(t);
        const m = M(pose, { x: px, at: t < 1 ? "air" : "ground", y: py_, face, arc: peak * span * span,
                            steps: Math.max(2, py.round(flight * span)), hit, tag: "attack", power: Boolean(hit), curve: "linear" });
        if (hit) m.kick = true;
        out.push(m);
        last = t;
      }
      out.push(this.g(x1, d, { steps: 3 }));
      for (const m of out) m.homing = reach;          // steered toward the opponent (see LiveFight.steer)
      return out;
    }

    // Run to a wall, up it, and off it in an attack (see wall_dive): kind "dive", "heel",
    // "knee" or "spin". Chosen by the art if not given. wall (-1 left, +1 right) is the wall
    // to climb; if not given, the one behind. With the opponent in the way, the run flips
    // over them on the way there.
    move_wallrun(x, d, dist, other, { kind = null, wall = null } = {}) {
      let side = -d;                                  // the wall behind
      if (wall) side = wall;
      else if (Math.abs(side * WALL - x) < 0.2) side = Math.abs(d * WALL - x) > 0.6 ? d : side;
      const foot = side * (WALL - 0.16);
      let run = [], at = x;
      if ((other.x - x) * side > 0 && Math.abs(other.x - x) < Math.abs(foot - x)) {   // in the way: over them
        const near = other.x - side * 0.22;
        if ((near - x) * side > 0.05) {
          run = run.concat(this.strides(at, near, side, { least: 1 }));
          at = near;
        }
        const over = _clamp(other.x + side * 0.24);
        run.push(M(TUCK, { x: over, face: side, flip: 360, arc: 0.3, steps: 9, tag: "evade", curve: "linear" }));
        run[run.length - 1].vault = true;
        at = over;
      }
      run = run.concat(this.strides(at, foot, side));
      const up = [M(RUN_1, { at: "wall", y: 0.5, face: side, spin: -90, arc: 0.06, steps: 3, tag: "evade" }),
                  M(RUN_2, { at: "wall", y: 0.1, face: side, spin: -90, steps: 3, tag: "evade" }),
                  M(RUN_1, { at: "wall", y: -0.3, face: side, spin: -90, steps: 3, tag: "evade" }),
                  M(COIL, { at: "wall", y: -0.45, face: side, spin: -90, steps: 2, tag: "evade" })];
      for (const m of up) m.wallrun = true;
      if (kind == null) kind = this.rng.choice(WALL_ATTACKS[this.style.name] ?? ["dive", "heel", "knee"]);
      return run.concat(up, this.wall_dive(kind, up[up.length - 1], other));
    }

    // Running strides from start to end (at least least of them).
    strides(start, end, face, { least = 2 } = {}) {
      const n = Math.max(least, Math.trunc(Math.abs(end - start) / 0.16));
      const out = [];
      for (let i = 0; i < n; i++) {
        out.push(M(i % 2 === 0 ? RUN_1 : RUN_2, { x: start + (end - start) * (i + 1) / n, face, steps: 2, arc: 0.025 }));
      }
      return out;
    }

    // Off the wall (from perch, the last moment on it) in a real flight under gravity, timed
    // and aimed so that the strike meets the opponent where they stand, steering after them
    // in the air (see LiveFight.steer); then down onto the feet.
    wall_dive(kind, perch, other) {
      const side = perch.face;
      const dive = -side;
      const [ax, ay] = place(perch, this.look, { size: this.size });
      const [pose, point, want] = { dive: [FLYING, "fl2", "head"], heel: [T_AXE_DN, "fl2", "head"],
                                    knee: [FLY_KNEE, "fl1", "chest"], spin: [T_ROUND, "fl2", "head"] }[kind];
      const tp = other.points();
      const target = want === "head" ? tp.head : [(tp.hip[0] + tp.shoulder[0]) / 2, tp.hip[1] * 0.45 + tp.shoulder[1] * 0.55];
      const rel = body(pose, dive, this.look, 0, { weapon: null, size: this.size })[point];
      const hx = target[0] - rel[0], hy = target[1] - rel[1];             // where the hips are at the blow
      const T = Math.max(8.0, Math.abs(hx - ax) / 0.075);                 // steps to get there
      const vx = (hx - ax) / T, vy = (hy - ay - 0.5 * G * T * T) / T;
      const ground = place(M(LANDING, { x: hx, face: dive }), this.look, { size: this.size })[1];
      const after = (-(vy + G * T) + Math.sqrt((vy + G * T) ** 2 + 2 * G * Math.max(0.0, ground - hy))) / G;
      const total = T + Math.max(2.0, after);
      const poses = { dive: [[0.45, TUCK, dive], [1.0, pose, dive]],
                      heel: [[0.25, TUCK, dive], [0.7, TUCK, dive], [0.88, T_AXE_UP, dive], [1.0, pose, dive]],
                      knee: [[0.5, TUCK, dive], [1.0, pose, dive]],
                      spin: [[0.35, TUCK, dive], [0.7, T_SPIN, -dive], [1.0, pose, dive]] }[kind];
      const out = [];
      let last = 0.0;
      for (const [f, p, face] of poses) {                                 // up to the blow ...
        const t = f * T;
        const m = M(p, { x: ax + vx * t, at: "air", y: ay + vy * t + 0.5 * G * t * t, face,
                         steps: Math.max(1, py.round(t - last)), tag: "attack", curve: "linear" });
        m.dive = true; m.homing = Math.abs(hx - other.x);
        out.push(m);
        last = t;
      }
      if (kind === "heel") out[1].flip = -360;                            // the somersault on the way
      const hit = out[out.length - 1];
      Object.assign(hit, { pose: this.aim(pose, point === "fl1" ? "knee" : "foot", hx, dive, other,
                                          { want: want === "head" ? "high" : null, hips: [hx, hy] }),
                           hit: point === "fl1" ? "knee" : "foot", power: true, kick: true, named: WALL_NAMES[kind] });
      hit.wall_attack = kind;
      Object.assign(out[0], { launch: true, slowmo: true });              // off the wall: a beat of slow motion
      const lx = _clamp(ax + vx * total);                                 // ... and on down to the floor
      const land = M(LANDING, { x: lx, face: dive, steps: Math.max(2, py.round(total - T)), tag: "ready", curve: "linear" });
      land.dive = true; land.homing = Math.abs(hx - other.x);
      return out.concat([land, this.g(lx, dive, { steps: 2 })]);
    }

    // Something is coming off the wall at this fighter: block it, held until it arrives, get
    // down under it, or step back out of its way. The moments, or null if nothing is coming.
    defend_dive(attacker) {
      const found = attacker.plan.findIndex((m) => m.wall_attack);
      if (found < 0) return null;
      const i = found;
      const left = Math.max(0.0, attacker.plan[0].steps - attacker.s) + py.sum(attacker.plan.slice(1, i + 1).map((m) => m.steps));
      const kind = attacker.plan[i].wall_attack;
      const x = this.x, d = attacker.x > this.x ? 1 : -1;
      const [b1, b2] = this.style.block;
      const guard = this.style.guard;
      const ways = [["block", 3.0], ["back", 1.0]].concat(kind === "dive" || kind === "spin" ? [["duck", 1.5]] : []);
      const way = pick(() => this.rng.random(), ways);
      const hold = Math.max(2, py.round(left) + 3);
      if (way === "block") {
        return [M(b1, { x, face: d, steps: 1, tag: "block" }), M(b2, { x, face: d, steps: hold, tag: "block" }),
                M(guard, { x, face: d, steps: 2 })];
      }
      if (way === "duck") {
        return [M(DUCK, { x, face: d, steps: 1, tag: "duck", curve: "out" }), M(DUCK, { x, face: d, steps: hold, tag: "duck" }),
                M(guard, { x, face: d, steps: 2 })];
      }
      const back = _clamp(x - d * 0.3);
      return [M(stride_pose(guard), { x: (x + back) / 2, face: d, steps: 2 }), M(guard, { x: back, face: d, steps: hold })];
    }

    // How heavy this fighter is, next to an average one: bigger and stockier builds fly less
    // far when hit.
    get weight() {
      if (isDict(this.look)) return (this.look.height ?? 1.0) * (this.look.build ?? 1.0);
      return 1.0;
    }

    // Knocked flying by a blow from direction d (see fly); knocked out, the fighter stays down.
    knocked_down(d, { out = false, speed = null, lift = null } = {}) {
      if (speed == null) [speed, lift] = FLIGHT[out ? "knockout" : "head"];
      this.fly(d, speed, lift, { out });
    }

    // Sent flying, d away, at speed across and lift up (per step, before its weight): a real
    // flight under gravity, turning onto the back on the way (or, feet, landing on them),
    // bouncing off a wall it meets, then off the floor, sliding on and getting up with a
    // kip-up, unless out.
    fly(d, speed, lift, { out = false, feet = false } = {}) {
      let [x, y] = this.now()[1];
      const heavy = this.weight;
      let vx = d * speed / heavy, vy = -lift / heavy;
      const guard = this.style ? this.style.guard : GUARD;
      const [rest, rest_spin] = feet ? [LANDING, 0] : [FALLEN, -90];
      const floor = place(M(rest, { x: 0.0, face: -d, spin: rest_spin }), this.look, { size: this.size })[1];
      const airtime = (-vy + Math.sqrt(vy * vy + 2 * G * Math.max(0.0, floor - y))) / G;   // how long until the floor
      const out_moves = [];
      let t = 0.0;
      const seg = 2.0;
      for (;;) {
        let step = seg;
        const land = y + vy * step + 0.5 * G * step * step >= floor;
        if (land) step = Math.max(0.5, (-vy + Math.sqrt(Math.max(0.0, vy * vy + 2 * G * (floor - y)))) / G);
        let nx = x + vx * step;
        const ny = y + vy * step + 0.5 * G * step * step;
        let wall = null;
        if (Math.abs(nx) > LIMIT) {                   // meets a wall: off it, slower
          wall = nx > 0 ? 1 : -1;
          nx = wall * LIMIT;
          vx = -vx * BOUNCE;
        }
        t += step;
        const turn = Math.min(1.0, t / Math.max(1.0, airtime));
        const pose = land ? rest : TUMBLE;
        const spin = land ? rest_spin : (feet ? -20 * turn : -90 * turn);
        const m = M(pose, { x: nx, at: land ? "ground" : "air", y: ny, face: -d, spin,
                            arc: G * step * step / 8, steps: Math.max(1, py.round(step)), tag: "down", curve: "linear" });
        if (wall) m.wall = [wall, Math.abs(vx) / BOUNCE];
        out_moves.push(m);
        x = nx; y = ny; vy = vy + G * step;
        if (land || t > 40) break;
      }
      const hop = vy * FLOOR_BOUNCE;                  // off the floor again, a little
      if (!feet && hop > 0.012) {
        const span = 2 * hop / G;
        const bx = _clamp(x + vx * 0.6 * span);
        out_moves.push(M(FALLEN, { x: bx, face: -d, spin: -90, arc: hop * hop / (2 * G), steps: Math.max(1, py.round(span)),
                                   tag: "down", curve: "linear" }));
        x = bx; vx = vx * 0.6;
      }
      out_moves[out_moves.length - 1].slide = vx * 0.7;   // and on along the floor
      if (feet) this.interrupt(out_moves.concat([M(guard, { x, face: -d, steps: 3 })]));
      else if (out) this.interrupt(out_moves.concat([M(FALLEN, { x, face: -d, spin: -90, steps: 60, tag: "down" })]));
      else {
        this.interrupt(out_moves.concat([M(FALLEN, { x, face: -d, spin: -90, steps: 6, tag: "down" }),
                                         { ...M(COIL, { x, face: -d, arc: 0.15, steps: 4, tag: "down" }), kip: true },
                                         M(guard, { x, face: -d, steps: 3 })]));   // (kip-up)
      }
    }
  }

  const WALL_ATTACKS = {"Taekwondo": ["spin", "heel", "dive"], "Capoeira": ["spin", "heel"], "Muay Thai": ["knee"], "Ninjutsu": ["dive", "heel", "spin", "knee"], "Kung Fu": ["dive", "spin", "heel"]};
  const WALL_NAMES = {"dive": "Wall dive kick!", "heel": "Heel drop!", "knee": "Flying knee!", "spin": "Wall spin kick!"};
  const WALL_SEE = 9;
  const TRAINING_DUMMY = ["stand", "block", "duck", "jump", "fight", "none"];
  const TRAINING_MOVES = [["basic", [["a", "Punch high"], ["z", "Punch low"], ["s", "Kick high"], ["x", "Kick low"], ["w", "Roundhouse"], ["W", "Spinning kick"], ["v", "Throw"], ["d", "Block"], ["spc", "Combo"]]], ["arrows", [["→s", "Side kick"], ["←s", "Back kick"], ["→x", "Leg kick"], ["←x", "Stop kick"], ["→w", "Double kick"], ["←w", "Hook kick"], ["→a", "Superman punch"], ["←a", "Spinning backfist"], ["→z", "Elbow"], ["←z", "Palm strike"]]], ["down", [["↓a", "Uppercut"], ["↓z", "Crouch jab"], ["↓s", "Rising kick"], ["↓x", "Crouch sweep"], ["↓w", "Spinning sweep"], ["↓d", "Low block"]]], ["air", [["↑s", "Jumping kick"], ["↑x", "Air low kick"], ["↑w", "Tornado kick"], ["↑a", "Jumping punch"], ["↑z", "Hammer fist"], ["↑↑", "Double jump"]]], ["floor", [["s", "Up-kick"], ["x", "Ground sweep"], ["rising", "Get-up kick"]]], ["wall", [["e s", "Wall dive kick"], ["e x", "Heel drop"], ["e w", "Wall spin kick"], ["e a", "Flying knee"]]]];
  const ORDER_LABELS = {"high_punch": "Punch high", "low_punch": "Punch low", "high_kick": "Kick high", "low_kick": "Kick low"};
  const TRAINING_DIST = 0.45;
  const ROUND_STEPS = 450;
  const INTRO_STEPS = 14;
  const MOON = [WALL * 0.45, -0.62];
  const STRIKE_POINT = {"hand": "fa2", "back": "ba2", "foot": "fl2", "knee": "fl1", "elbow": "fa1", "weapon": "w1", "back_foot": "bl2"};
  const HEALTH = 100;
  const DAMAGE = {blocked: 1, hit: 7, power: 13, knockdown: 5};
  const STRIKER = {hand: 0.9, back: 1.0, elbow: 1.2, knee: 1.3, foot: 1.6, back_foot: 1.6, weapon: 1.25, star: 0.6};
  const PAUSE_STEPS = 40;
  const FLOOR_VIEW = 0.2;
  const MIRROR = GROUND + 0.015;   // the floor's surface, where the fighters' reflections start
  const LIGHT = 0.4;
  const HIT_STOP = {blocked: 1, hit: 2, power: 4, slam: 4, knockout: 7};
  const COUNTER = 0.45;
  const FRICTION = 0.5;
  const KNOCK = {hit: 0.1, power: 0.18, rush: 0.04};
  const SPLAT = 0.1;
  const BOUNCE = 0.35;
  const BODY_GAP = 0.17;
  const AIR_CONTROL = 0.035;
  const AIR_DRIFT = 0.2;
  const DOUBLE_JUMP = 0.25;
  const G = 0.016;
  const FLOOR_BOUNCE = 0.3;
  const FLIGHT = {head: [0.04, 0.07], body: [0.045, 0.05], legs: [0.016, 0.035], knockout: [0.055, 0.085], uppercut: [0.02, 0.1], air: [0.03, 0.015]};
  const PACE = 0.85;
  const HIT_SLOW = 0.28;
  const RUSH_HIT_SLOW = 0.18;
  const RUSH_SLOW = 0.5;
  const APEX_SLOW = 0.3;
  const APEX_CHANCE = 0.35;
  const INTO_SLOW = 0.45, OUT_OF_SLOW = 0.25;   // how fast time ramps down, and back up, per screen frame
  const SLOW_LEVELS = {"off": 0.0, "light": 0.6, "normal": 1.0, "more": 1.4, "max": 1.8};
  const SLOWMO_NAMES = Object.keys(SLOW_LEVELS);
  const DEFAULT_SLOWMO = "normal";
  const SLOWEST = 0.06;
  const RUSH_HITS = [3, 5];
  const FOCUS = {hit: 0.14, hurt: 0.09, block: 0.05};
  const FADE_AFTER = 9;
  const FADE_TAKES = 20;
  const APPEAR_TAKES = 10;
  const RUSH_DAMAGE = 0.5;
  const RUSH_NAMES = {"Kung Fu": "Dragon Flurry", "Karate": "Hundred Kata", "Taekwondo": "Tornado Rush", "Muay Thai": "Eight Limbs", "Capoeira": "Roda Storm", "Boxing": "Hurricane Rush", "Drunken Fist": "Tipsy Cyclone", "Samurai": "Falling Petals", "Shaolin Staff": "Whirlwind Staff", "Ninjutsu": "Shadow Dance"};


  MR.fight = {
    stance, stride_pose, S_, A_, art, GROUND, FIGHT_WIDTH, WALL, S, R, GUARD, BOUNCE_POSE, BOUNCE, PUNCH, PUNCH_2, BLOCK,
    BLOCK_2, HIGH_KICK, DODGE, RUN_1, RUN_2, COIL, FLYING, TUMBLE, LANDING, CAT, CRANE, SWEEP, RECOIL, FALLEN,
    LOW_PUNCH, LOW_KICK, DUCK, AIR_LOW, LAUNCH, TUCK, SCISSOR, UPPER_LOAD, UPPERCUT, UPPER_HIGH, CROUCH_JAB,
    SWEEP_LOAD, FLOOR_SWEEP, RISING_KICK, ROUND_CHAMBER, ROUND_SWING, ROUNDHOUSE, DUCK_BLOCK, SIDE_CHAMBER,
    SIDE_KICK, BACK_KICK, LEG_KICK, STOP_KICK, HOOK_WIND, HOOK_KICK, SUPERMAN, BACKFIST, ELBOW, PALM,
    AIR_PUNCH, AIR_HAMMER, GETUP_KICK, FLY_KNEE, BECKON_1, BECKON_2, CALL_LINES, REPLY_LINES, PLANT_GIVE, GRAB,
    HEAVE, THROW_LINES, WIND_UP, WIND_UP_POWER, TAILS, TAIL_SPRING, TAIL_DAMP, TAIL_DROOP, VICTORY, BOW,
    WIN_LINES, HIT_HEAD, HIT_BODY, HIT_LEGS, K_KAMAE, K_OI, K_GYAKU, K_CHAMBER, K_MAEGERI, K_SHUTO, K_AGE,
    K_GEDAN, T_GUARD, T_BOUNCE, T_CHAMBER, T_ROUND, T_AXE_UP, T_AXE_DN, T_SPIN, MT_GUARD, MT_BOUNCE, MT_TEEP,
    MT_KNEE, MT_ELBOW, MT_LOW, MT_JAB, MT_CROSS, C_GINGA_1, C_GINGA_2, C_AU, C_COMPASS, C_ARMADA, C_ROLE,
    B_GUARD, B_BOUNCE, B_JAB, B_CROSS, B_HOOK, B_UPPER, B_DIP, D_SWAY_1, D_SWAY_2, D_STRIKE, D_FALL, SA_KAMAE,
    SA_JODAN, SA_CUT, SA_LOW, SA_THRUST, SA_PARRY, ST_GUARD, ST_THRUST, ST_RAISE, ST_SMASH, ST_SWEEP, ST_TWIRL,
    N_CROUCH, N_SLINK, N_WINDUP, N_THROW, N_SLASH, ARTS, ART_NAMES, ART_POWER, ART_AGGRESSION, LOOKS,
    POSE_EVERY, CLOSE, LIMIT, REACH, WEAPONS, M, CURVES, flow, _ease, _mix, _clamp, COCKED, wind_up, body,
    place, draw_fighter, stroke, draw_wire, draw_sticks, Fighter, WALL_ATTACKS, WALL_NAMES, WALL_SEE,
    TRAINING_DUMMY, TRAINING_MOVES, ORDER_LABELS, TRAINING_DIST, ROUND_STEPS, INTRO_STEPS, MOON, STRIKE_POINT,
    HEALTH, DAMAGE, STRIKER, PAUSE_STEPS, FLOOR_VIEW, MIRROR, LIGHT, HIT_STOP, COUNTER, FRICTION, KNOCK, SPLAT,
    BODY_GAP, AIR_CONTROL, AIR_DRIFT, DOUBLE_JUMP, G, FLOOR_BOUNCE, FLIGHT, PACE, HIT_SLOW, RUSH_HIT_SLOW,
    RUSH_SLOW, APEX_SLOW, APEX_CHANCE, INTO_SLOW, OUT_OF_SLOW, SLOW_LEVELS, SLOWMO_NAMES, DEFAULT_SLOWMO,
    SLOWEST, RUSH_HITS, FOCUS, FADE_AFTER, FADE_TAKES, APPEAR_TAKES, RUSH_DAMAGE, RUSH_NAMES, same, among,
  };
})();

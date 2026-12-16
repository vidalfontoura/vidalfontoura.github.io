"use strict";
// The live fight (fight.py, from `dim` to the end): two martial artists who each choose
// their own moves, step by step, the rounds, the camera, and the fight as a Figure.
(function () {
  const { py, R } = MR;
  const { V_TOP, V_BOTTOM, ellipse, limb, rays, tint } = MR.shapes;
  const { Figure } = MR.render;
  const { ARENAS, ARENA_NAMES, haze } = MR.arenas;
  const { Effects } = MR.effects;
  const { OUTFITS } = MR.costumes;
  const {
    Fighter, ARTS, ART_NAMES, ART_POWER, M, flow, _clamp, LIMIT, WALL, GROUND, S, CLOSE, REACH,
    DUCK, FALLEN, LANDING, HIT_HEAD, HIT_LEGS, HIT_BODY, HEAVE, THROW_LINES, VICTORY, BOW, WIN_LINES,
    N_SLASH, RUN_1, RUN_2, stroke, draw_sticks, draw_wire, draw_fighter,
    TRAINING_DUMMY, ORDER_LABELS, TRAINING_DIST, ROUND_STEPS, INTRO_STEPS, MOON, STRIKE_POINT,
    HEALTH, DAMAGE, STRIKER, PAUSE_STEPS, FLOOR_VIEW, MIRROR, LIGHT, HIT_STOP, COUNTER, FRICTION,
    KNOCK, SPLAT, BOUNCE, BODY_GAP, AIR_CONTROL, FLIGHT, PACE, HIT_SLOW, RUSH_HIT_SLOW, RUSH_SLOW,
    APEX_SLOW, APEX_CHANCE, INTO_SLOW, OUT_OF_SLOW, SLOW_LEVELS, DEFAULT_SLOWMO, SLOWEST, FOCUS,
    FADE_AFTER, FADE_TAKES, APPEAR_TAKES, RUSH_DAMAGE, RUSH_NAMES, WALL_SEE,
  } = MR.fight;

  const hypot = py.hypot;

  // x in a Python container: a list/tuple, set, dict (object) or Map.
  function has(coll, x) {
    if (coll == null) return false;
    if (Array.isArray(coll) || typeof coll === "string") return coll.includes(x);
    if (coll instanceof Set || coll instanceof Map) return coll.has(x);
    return Object.prototype.hasOwnProperty.call(coll, x);
  }
  // A class attribute (training_only, ...), wherever the port of the class keeps it.
  function classAttr(A, name) {
    if (name in A) return A[name];          // a static field (inherited ones too)
    return A.prototype[name];
  }
  function copyAttrs(from, to, names) {
    for (const n of names) if (n in from) to[n] = from[n];
  }
  const team = (fight, who) => (who === fight.fighters[0] ? "fighterA" : "fighterB");
  const nextOf = (xs, f) => { for (const x of xs) if (f(x)) return x; return null; };
  const ofs = (pts) => Object.entries(pts);

  // The same part, fainter (for afterimages).
  function dim(part, k) {
    const faint = (u, v) => {
      const t = part(u, v);
      return t == null ? null : t * k;
    };
    if ("box" in part) faint.box = part.box;
    return faint;
  }

  // Two martial artists who each choose their own moves, step by step.
  class LiveFight {
    // How much of the falling code comes down in the arena: a share, so the fighters
    // stand out (all of it on the rooftops, where it is the rain).
    get sparse_rain() { return this.stage.code_rain; }

    constructor(width, theme, { every = 1 } = {}) {
      this.width = width; this.theme = theme; this.every = every;
      this.player = null;
      this.noises = [];
      this.slowmo = DEFAULT_SLOWMO;
      this.training = null;
      this.costume_colours = true;
      this.wire = null;
      this.detail = null;
      this.sticks = false;
      this.frames = [];
      this.stages = new Map();
      this.arena = 0;
      this.arena_chosen = false;
      this.reset();
    }

    _random_arena() {
      return R.choice(py.range(ARENAS.length).filter((i) => !classAttr(ARENAS[i], "training_only")));
    }

    // A new matchup: the arts given (kept until m is pressed), or two at random.
    reset({ arts = null } = {}) {
      this.chosen = Boolean(arts && arts.length);
      this.arts = this.chosen ? Array.from(arts) : R.sample(ARTS, 2);
      this.outfits = null;
      this.wins = [0, 0];
      if (!this.arena_chosen) this.arena = this._random_arena();
      this.round = 0;
      this.start_round();
    }

    // Both fighters back in their corners, at full health.
    start_round() {
      const [a, b] = this.arts;
      const seed = R.randrange(1 << 30);
      if (this.outfits == null) {
        const pick = new R.Random(seed ^ 0x0C1074E5);
        this.outfits = [a, b].map((art) => pick.randrange(OUTFITS[art.name].length));
        if (a === b && this.outfits[0] === this.outfits[1]) this.outfits[1] += 1;
      }
      this.fighters = [new Fighter(-0.6, 1, "topknot", 1.0, a, seed, { outfit: this.outfits[0] }),
                       new Fighter(0.6, -1, "braid", 0.85, b, seed + 1, { outfit: this.outfits[1] })];
      for (const f of this.fighters) f.hp = HEALTH;
      this.round += 1;
      this.over = 0.0;
      this.banner = null;
      this.loser = null;
      this.captions = [];
      this.ghosts = [];
      this.dust = [];
      this.slow = 0.0;
      this.shake = 0.0;
      this.cam = null;
      this.half = 0;
      this.flashes = [];
      this.stars = [];
      this.steps = 0;
      this.intro = INTRO_STEPS;
      this.whiteout = 0.0;
      this.trails = new Map();     // fighter -> recent points of its striking fist, foot or blade
      this.last_hip = new Map();
      this.speed_x = new Map();
      this.combo = new Map();
      this.freeze = 0;
      this.punch = 0.0;
      this.punch_at = 0.0;
      this.time_scale = this.time_scale ?? 1.0;
      this.swung = new Map();
      this.focused = new Set();
      this.cinema = 0.0;
      this.title = null;
      if (this.fx === undefined) this.fx = new Effects(GROUND, WALL, this.stage);
      if (this.fx.arena !== this.stage) {
        this.fx.arena = this.stage;
        this.fx.particles = [];
      }
      this.fx.particles = this.fx.particles.filter((p) => has(Effects.WEATHER, p[6]));
      this.fx.rings = [];
      this.rename();
    }

    // --- training ---------------------------------------------------------------

    train({ on = null } = {}) {
      on = on == null ? this.training == null : on;
      if (on) {
        this.training = { dummy: "stand", done: {}, last: null, joined: this.player == null };
        if (this.player == null) this.join();
        this.change_arena({ to: ARENA_NAMES.indexOf("Training hall") });
        this.restart();
      } else if (this.training != null) {
        if (this.training.joined && this.player != null) this.join();
        this.training = null;
        this.arena_chosen = false;
        this.reset({ arts: this.chosen ? this.arts : null });
      }
    }

    restart() {
      this.start_round();
      this.intro = 0;
      this.place_stand_in();
    }

    dummy(f) {
      return this.training != null && f === this.fighters[1] ? this.training.dummy : null;
    }

    unseen(f) { return this.dummy(f) === "none"; }

    passive(f) { const d = this.dummy(f); return !(d == null || d === "fight"); }

    next_dummy({ step = 1 } = {}) {
      const t = this.training;
      t.dummy = TRAINING_DUMMY[py.mod(TRAINING_DUMMY.indexOf(t.dummy) + step, TRAINING_DUMMY.length)];
      const d = this.fighters[1];
      d.plan = []; d.orders = [];
      this.place_stand_in();
    }

    place_stand_in() {
      if (!this.unseen(this.fighters[1])) return;
      const [me, ghost] = this.fighters;
      const face = me.cur.face ? me.cur.face : 1;
      let x = me.x + face * TRAINING_DIST;
      if (Math.abs(x) > LIMIT) x = me.x - face * TRAINING_DIST;
      x = _clamp(x);
      ghost.plan = [];
      ghost.cur = M(ghost.style.guard, { x, face: -face });
      ghost._now = [null];
      ghost.vx = 0.0;
    }

    dummy_plan(me, other) {
      const x = me.x, d = other.x > me.x ? 1 : -1;
      const mode = this.training.dummy;
      const guard = me.style.guard;
      if (mode === "block") {
        const [, b2] = me.style.block;
        return [M(b2, { x, face: d, steps: 4, tag: "block" })];
      }
      if (mode === "duck") return [M(DUCK, { x, face: d, steps: 4, tag: "duck" })];
      if (mode === "jump") return flow(me.move_hop(x, d, 0.0, other)).concat([M(guard, { x, face: d, steps: 6 })]);
      return [M(guard, { x, face: d, steps: 4 })];
    }

    // The name of the move m is a blow of, as the training list has it.
    static label(f, m) {
      if (f.rushing) return "Combo";
      const name = m.move || m.named || m.lift || "Strike";
      return name.replace(/!+$/, "");
    }

    label(f, m) { return LiveFight.label(f, m); }

    record(move, result, { damage = 0 } = {}) {
      const t = this.training;
      if (t == null) return;
      const best = { hit: 3, done: 2, blocked: 1, miss: 0 };
      if (best[result] >= (best[t.done[move]] ?? -1)) t.done[move] = result;
      t.last = [move, result, damage];
    }

    get stage() {
      if (!this.stages.has(this.arena)) this.stages.set(this.arena, new ARENAS[this.arena](GROUND, WALL));
      return this.stages.get(this.arena);
    }

    get backdrop() { return this.stage.backdrop; }

    change_arena({ step = 1, to = null } = {}) {
      if (to == null) {
        to = this.arena;
        for (let n = 0; n < ARENAS.length; n++) {
          to = py.mod(to + step, ARENAS.length);
          if (!classAttr(ARENAS[to], "training_only") || this.training != null) break;
        }
      }
      this.arena = to;
      this.arena_chosen = true;
      this.fx.arena = this.stage;
      this.fx.particles = this.fx.particles.filter((p) => !has(Effects.WEATHER, p[6]));
    }

    rename() {
      const [a, b] = this.fighters.map((f) => f.style.name);
      this.name = `Martial arts fight: ${a} vs ${b} (live)` + (this.chosen ? "" : "  m: new matchup");
    }

    _caption(who, text, steps) {
      this.captions = this.captions.filter((c) => c[1] !== who).concat([[text, who, steps]]);
    }

    dress_up(who, { step = 1 } = {}) {
      const f = this.fighters[who];
      const name = f.dress(f.outfit + step);
      if (name == null) return;
      this.outfits[who] = f.outfit;
      this._caption(f, name, 16);
    }

    change_art(who, step) {
      const old = this.fighters[who];
      const art = ARTS[py.mod(ART_NAMES.indexOf(old.style.name) + step, ARTS.length)];
      const x = _clamp(old.x);
      const face = this.fighters[1 - who].x > x ? 1 : -1;
      this.fighters[who] = new Fighter(x, face, old.look, old.k, art, R.randrange(1 << 30));
      this.outfits[who] = this.fighters[who].outfit;
      this.fighters[who].hp = old.hp;
      this.arts[who] = art;
      this.stars = this.stars.filter((st) => st[3] !== old);
      this.chosen = true;
      this.wins = [0, 0];
      this.steps = 0;
      this.captions = this.captions.filter((c) => c[1] !== old);
      this.rename();
    }

    // Called every screen frame: the fight moves on by PACE of a step (a much smaller
    // one in bullet time). On impact everything holds still for a few frames.
    advance() {
      if (this.freeze > 0) {
        this.freeze -= 1;
        this.shake = Math.max(0.0, this.shake - 0.1);
        this.aim({ at_once: this.cam == null });
        this.fx.step(0.2, this.view());
        return;
      }
      const rushing = this.fighters.some((f) => f.rushing);
      let target;
      if (this.slow > 0) target = rushing ? RUSH_HIT_SLOW : HIT_SLOW;
      else if (rushing) target = RUSH_SLOW;
      else if (this.fighters.some((f) => f.plan.length && f.plan[0].slowmo)) target = APEX_SLOW;
      else target = 1.0;
      target = this.slowed(target);
      const rate = target < this.time_scale ? INTO_SLOW : OUT_OF_SLOW;
      this.time_scale += (target - this.time_scale) * rate;
      this.cinema += ((rushing ? 1.0 : 0.0) - this.cinema) * 0.2;
      const dt = PACE * this.time_scale;
      this.slow = Math.max(0.0, this.slow - dt);
      this.shake = Math.max(0.0, this.shake - dt);
      this.whiteout = Math.max(0.0, this.whiteout - dt);
      this.punch = Math.max(0.0, this.punch - 0.12);
      this.step(dt);
      this.place_stand_in();
      for (const f of this.fighters) {
        f.settle(dt);
        if (this.training != null) f.hp = HEALTH;
      }
      this.aim({ at_once: this.cam == null });
      this.fx.step(dt, this.view());
    }

    get rain_pace() {
      return (this.freeze > 0 ? 0.1 : this.time_scale) * this.stage.rain_speed;
    }

    join() {
      this.player = this.player != null ? null : 0;
      this.fighters[0].orders = [];
      if (this.player != null) this._caption(this.fighters[0], "You", 16);
    }

    command(name, { arrow = null } = {}) {
      if (this.player == null) return;
      const me = this.fighters[this.player];
      const other = this.fighters[1 - this.player];
      if (name === "hop" && me.double_jump(other)) {
        this.hear("jump", { u: me.x });
        this.record("Double jump", "done");
        return;
      }
      if (name === "wallrun" && arrow) {
        me.orders = ["wallrun_" + arrow];
        return;
      }
      const parts = name.split("_");
      if (arrow && parts.length >= 2 && (parts[1] === "punch" || parts[1] === "kick") && !me.crouched() &&
          !(me.plan.length && me.plan[0].hop) && me.doing !== "down") {
        const toward = (arrow === "right") === (other.x > me.x);
        me.orders = [(toward ? "forward_" : "back_") + name];
        return;
      }
      if (parts.length >= 2 && (parts[1] === "punch" || parts[1] === "kick")) {
        const kind = parts[0] === "round" ? "round" : parts[1];
        const i = me.plan.findIndex((m) => m.dive);
        if (i > 0 && me.plan[i - 1].wallrun) {
          const pick = { high_kick: "dive", low_kick: "heel", round_kick: "spin" }[parts.slice(0, 2).join("_")] || "knee";
          const moves = me.wall_dive(pick, me.plan[i - 1], other);
          me.plan.splice(i, me.plan.length - i, ...moves);
          return;
        }
        if (me.plan.length && me.plan[0].hop &&
            me.air_kick(parts[0] === "high", { kind, power: parts.includes("power"), other })) return;
        if (me.doing === "down" && (me.ground_kick(other, { high: parts[0] !== "low" }) || me.get_up_kick(other))) return;
      }
      me.orders = [name];
    }

    is_player(f) { return this.player != null && f === this.fighters[this.player]; }

    obey(me, other) {
      const x = me.x, d = other.x > me.x ? 1 : -1;
      if (me.rush > 0) return flow(me.rush_step(other));
      while (me.orders.length) {
        const name = me.orders.shift();
        const crouched = me.crouched();
        const moves = me.order(name, other);
        if (moves && moves.length) {
          const base = name.replace("_power", "");
          for (const m of moves) {
            if (m.hit && !["move", "named", "lift"].some((k) => k in m)) m.move = ORDER_LABELS[base] || "Strike";
          }
          if (name === "block") this.record(crouched ? "Low block" : "Block", "done");
          return flow(moves);
        }
        if (name === "rush") this._caption(me, "Focus not full", 8);
      }
      return [M(me.style.guard, { x, face: d, steps: 1, tag: "ready" })];
    }

    // [left, right, top] of what the camera sees.
    view() {
      const [cu, cv, z] = this.cam;
      const half = (V_BOTTOM - V_TOP) * this.width / 2 / z;
      return [cu - half, cu + half, cv + (V_TOP - (V_TOP + V_BOTTOM) / 2) / z];
    }

    slowed(speed) {
      return speed >= 1 ? 1.0 : Math.max(SLOWEST, speed ** SLOW_LEVELS[this.slowmo]);
    }

    impact(frames, { u = null, punch = 0.0 } = {}) {
      frames = py.round(frames * (0.6 + 0.4 * SLOW_LEVELS[this.slowmo]));
      this.freeze = Math.max(this.freeze, frames);
      if (punch && u != null) {
        this.punch = Math.max(this.punch, punch);
        this.punch_at = u;
      }
    }

    // Both fighters move on by dt of a step, each on its own; strikes that reach land.
    step(dt) {
      this.steps += dt;
      for (const name of this.stage.events(this.fx.t)) this.hear(name);
      this.place_stand_in();
      if (this.over) {
        if (this.loser && PAUSE_STEPS - this.over < FADE_AFTER && FADE_AFTER <= PAUSE_STEPS - this.over + dt) {
          this.hear("shimmer", { u: this.loser.x });
        }
        this.over -= dt;
        if (this.over <= 0) {
          if (!this.chosen) {
            this.arts = R.sample(ARTS, 2);
            this.wins = [0, 0];
            if (!this.arena_chosen) this.arena = this._random_arena();
          }
          this.start_round();
          this.cam = null;
          this.rename();
          return;
        }
      } else if (this.intro > 0) {
        if (this.intro > INTRO_STEPS / 2 && INTRO_STEPS / 2 >= this.intro - dt) this.hear("gong");
        this.intro -= dt;
        this.steps = 0;
      } else if (this.steps > ROUND_STEPS && this.training == null) {
        const [a, b] = this.fighters;
        const winner = a.hp > b.hp ? a : b.hp > a.hp ? b : null;
        this.end_round(winner, "TIME");
      }
      const [a, b] = this.fighters;
      for (const [me, other] of [[a, b], [b, a]]) {
        if (!me.plan.length) {
          if (me.rush === 0) me.rushing = false;
          const waiting = this.over || this.intro > 0;
          if (waiting) {
            me.plan = [M(me.cur.pose, { x: me.x, face: me.cur.face, steps: !this.is_player(me) ? 8 : 1 })];
          } else if (this.is_player(me)) {
            me.plan = this.obey(me, other);
          } else if (this.passive(me)) {
            me.plan = this.dummy_plan(me, other);
          } else {
            me.plan = me.choose(other);
          }
          if (!me.rushing && me.plan.some((m) => m.flip || m.arc > 0.12) &&
              me.rng.random() < APEX_CHANCE * Math.min(1.0, SLOW_LEVELS[this.slowmo])) {
            for (const m of me.plan) {
              if (m.flip || m.arc > 0.12 || m.at !== "ground") m.slowmo = true;
            }
          }
          if (me.rush_new) this.announce(me);
        }
        if (LiveFight.fast(me) && (me.rushing || py.mod(Math.trunc(this.steps / 0.5), 2) === 0)) {
          this.ghosts.push([me.parts().map((p) => dim(p, 0.4)), me, 1.5]);
        }
        const coming = nextOf(other.plan, (m) => m.wall_attack);
        if (coming) {
          if (!coming.seen) coming.seen = new Set();
          if (!coming.seen.has(me) && !this.is_player(me) && !this.passive(me) &&
              me.doing !== "down" && me.doing !== "block" && !(me.plan.length && me.plan[0].at !== "ground")) {
            const i = other.plan.indexOf(coming);
            const left = Math.max(0.0, other.plan[0].steps - other.s) +
                         py.sum(other.plan.slice(1, i + 1).map((m) => m.steps));
            if (left <= WALL_SEE) {
              coming.seen.add(me);
              if (me.rng.random() < 0.35 + 0.5 * me.style.temper.react) {
                const moves = me.defend_dive(other);
                if (moves && moves.length) me.interrupt(flow(moves));
              }
            }
          }
        }
        const lying = me.plan.length && me.plan[0].pose === FALLEN && me.plan[0].tag === "down" && !this.over;
        if (lying && !this.is_player(me) && !this.passive(me) && !me.plan[0].tried && Math.abs(other.x - me.x) < 0.6) {
          me.plan[0].tried = true;
          if (me.rng.random() < 0.25 * me.style.temper.aggr) me.ground_kick(other, { high: me.rng.random() < 0.6 });
        }
        const kip = nextOf(me.plan.slice(0, 2), (m) => m.kip);
        if (kip && !kip.tried && !this.is_player(me) && !this.passive(me)) {
          kip.tried = true;
          if (Math.abs(other.x - me.x) < 0.55 && me.rng.random() < 0.3 + 0.3 * me.style.temper.acro) me.get_up_kick(other);
        }
        let pace = me.tempo;
        if (me.look && typeof me.look === "object" && me.look.sway) pace *= 0.75 + 0.5 * me.rng.random();
        const reached = me.tick({ dt: dt * pace });
        if (!reached) continue;
        const down = (reached.pose === LANDING || reached.pose === FALLEN) && reached.at === "ground";
        if (down) {
          this.fx.dust(me.x);
          if (me.flying) this.hear(reached.pose === FALLEN ? "thud" : "land", { u: me.x });
          if (reached.pose === LANDING) me.vx = reached.face * 0.03;
        }
        me.flying = reached.at === "air" || reached.arc > 0.05;
        if (reached.wallrun && me.plan.length && me.plan[0].dive) {
          const kind = nextOf(me.plan, (m) => m.wall_attack).wall_attack;
          me.plan = me.wall_dive(kind, reached, other);
        }
        if (reached.launch) {
          this.fx.dust(me.x, { n: 5 });
          this.hear("jump", { u: me.x });
        }
        if (reached.wall) {
          const [side, speed] = reached.wall;
          this.splat(me, side, speed);
        }
        if ("slide" in reached) me.vx = reached.slide;
        if (reached.say) this._caption(me, reached.say, 16);
        if (reached.hit) this.strike(me, other, reached.hit, reached.power);
        if (reached.throw) {
          const [u, v] = me.points().ba2;
          this.stars.push([u, v, 0.09 * (other.x > me.x ? 1 : -1), me, 16]);
          this.hear("whistle", { u });
        }
        if (reached.vanish) this.vanish(me, other);
        if (reached.grab) this.grab(me, other);
        if (reached.slam) {
          this.shake = Math.max(this.shake, 1.5);
          this.fx.ring(me.x, GROUND, "white", { growth: 0.1, life: 3 });
          this.fx.dust(me.x, { n: 14 });
          this.impact(HIT_STOP.slam, { u: me.x, punch: 0.7 });
        }
      }
      this.physics(dt);
      for (const [me, other] of [[a, b], [b, a]]) this.steer(me, other, dt);
      for (const f of this.fighters) {
        const gone = this.over ? this.gone(f) : 0.0;
        if (0 < gone && gone < 1) {
          const pts = ofs(f.points()).filter(([n]) => !has(CLOSE, n)).map(([, p]) => p);
          const n = Math.trunc(3 * dt * 2 + f.rng.random());
          for (let i = 0; i < n; i++) {
            const [u, v] = f.rng.choice(pts);
            this.fx.mote(u, v, team(this, f));
          }
        }
      }
      this.follow(dt);
      this.fly_stars({ dt });
      this.flashes = this.flashes.filter(([, , , n]) => n > dt).map(([u, v, size, n]) => [u, v, size, n - dt]);
      this.captions = this.captions.filter(([, , n]) => n > dt).map(([text, who, n]) => [text, who, n - dt]);
      this.ghosts = this.ghosts.filter(([, , n]) => n > dt).map(([parts, who, n]) => [parts, who, n - dt]).slice(-12);
      this.dust = this.dust.filter(([, age]) => age < 4).map(([u, age]) => [u, age + dt]);
    }

    // Slides, wall splats and bodies pushing each other apart.
    physics(dt) {
      for (const f of this.fighters) {
        if (Math.abs(f.vx) < 0.002) { f.vx = 0.0; continue; }
        const m = f.plan.length ? f.plan[0] : f.cur;
        if (m.at === "wall" || f.cur.at === "wall") { f.vx = 0.0; continue; }
        const grounded = m.at === "ground" && m.arc <= 0.05;
        const stopped = f.shove(f.vx * dt);
        if (stopped && Math.abs(f.vx) >= SPLAT && f.doing !== "down") {
          this.splat(f, f.vx > 0 ? 1 : -1, Math.abs(f.vx));
          f.vx = -f.vx * BOUNCE;
        } else if (stopped) {
          f.vx = 0.0;
        } else {
          f.vx *= (grounded ? FRICTION : 0.95) ** dt;
        }
      }
      const [a, b] = this.fighters;
      const ma = a.plan.length ? a.plan[0] : a.cur, mb = b.plan.length ? b.plan[0] : b.cur;
      if (ma.at === "ground" && mb.at === "ground" && Math.max(ma.arc, mb.arc) <= 0.05 &&
          a.doing !== "down" && b.doing !== "down" && !this.unseen(b)) {
        const gap = b.x - a.x;
        if (Math.abs(gap) < BODY_GAP) {
          const push = (BODY_GAP - Math.abs(gap)) / 2 * (gap >= 0 ? 1 : -1) * Math.min(1.0, dt * 2);
          const a_left = a.shove(-push);
          const b_left = b.shove(push + a_left);
          if (b_left) a.shove(-b_left);
        }
      }
    }

    // A jumping kick homes in on the opponent a little (air control).
    steer(me, other, dt) {
      if (!me.plan.length || !("homing" in me.plan[0])) return;
      const kick = nextOf(me.plan, (m) => m.kick);
      if (kick == null) return;
      const want = _clamp(other.x - kick.face * kick.homing);
      const delta = Math.max(-AIR_CONTROL * dt, Math.min(AIR_CONTROL * dt, want - kick.x));
      for (const m of me.plan) if ("homing" in m) m.x = _clamp(m.x + delta);
      me._now = [null];
    }

    // f slams into the wall on side d.
    splat(f, d, speed) {
      const wall = d * WALL;
      const hip = f.points().hip;
      this.fx.ring(wall, hip[1], "white", { growth: 0.07, life: 3 });
      this.fx.sparks(wall - d * 0.02, hip[1], 8, 0.05, "box");
      this.fx.dust(_clamp(wall), { n: 6 });
      this.shake = Math.max(this.shake, 1.2);
      this.impact(HIT_STOP.power, { u: wall, punch: 0.4 });
      this.hear("splat", { u: wall });
      if (f.hp > 1) f.hp = Math.max(1, f.hp - 3);
      if (speed > 0.03) this._caption(f, "Wall!", 8);
    }

    // Keep the trails of strikes and the speed of each fighter up to date.
    follow(dt) {
      for (const f of this.fighters) {
        if (!this.trails.has(f)) this.trails.set(f, []);
        const trail = this.trails.get(f);
        const m = f.plan.length ? f.plan[0] : null;
        if (m && m.hit && this.swung.get(f) !== m) {
          this.swung.set(f, m);
          this.hear(m.hit === "foot" || m.hit === "knee" ? "swish_kick" : "swish_punch", { u: f.x });
        }
        if (f.focus >= 1 && !this.focused.has(f)) {
          this.focused.add(f);
          this.hear("chime", { u: f.x });
        } else if (f.focus < 1) {
          this.focused.delete(f);
        }
        const striking = m ? (m.hit || m.swing) : null;
        if (m && striking && striking in STRIKE_POINT) {
          const pts = f.points();
          const point = STRIKE_POINT[striking];
          if (point in pts) {
            trail.push(pts[point]);
            if (trail.length > 7) trail.splice(0, trail.length - 7);
          }
        } else if (trail.length) {
          trail.shift();
        }
        const hx = f.now()[1][0];
        if (this.last_hip.has(f) && dt > 0) this.speed_x.set(f, (hx - this.last_hip.get(f)) / dt);
        this.last_hip.set(f, hx);
      }
    }

    // Is this fighter in a fast move: a strike, a flip, a leap or a run?
    static fast(f) {
      const m = f.plan.length ? f.plan[0] : null;
      return Boolean(m) && Boolean(m.hit || m.flip || m.arc > 0.12 || m.pose === RUN_1 || m.pose === RUN_2);
    }

    // --- the camera ---------------------------------------------------------------

    aim({ at_once = false } = {}) {
      const span = V_BOTTOM - V_TOP;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity;
      for (const f of this.fighters) {
        for (const [u, v] of Object.values(f.points())) {
          if (u < x0) x0 = u;
          if (u > x1) x1 = u;
          if (v < y0) y0 = v;
        }
      }
      const zoom_w = span * this.width / (x1 - x0 + 0.6);
      const zoom_h = (span - 0.1) / (GROUND + FLOOR_VIEW - (y0 - 0.12));
      let zoom = Math.max(1.0, Math.min(2.4, zoom_w, zoom_h));
      if (this.cinema > 0.01) zoom = Math.min(zoom * (1 + 0.3 * this.cinema), Math.max(zoom, zoom_h));
      const half = span * this.width / 2 / zoom;
      const u = half >= WALL ? 0.0 : Math.max(-WALL - 0.04 + half, Math.min(WALL + 0.04 - half, (x0 + x1) / 2));
      const v = GROUND + FLOOR_VIEW - (V_BOTTOM - (V_TOP + V_BOTTOM) / 2) / zoom;
      if (at_once || this.cam == null) {
        this.cam = [u, v, zoom];
      } else {
        const [cu, cv, cz] = this.cam;
        this.cam = [cu + (u - cu) * 0.12, cv + (v - cv) * 0.12, cz + (zoom - cz) * 0.08];
      }
    }

    // The camera as drawn: eased, punched in on a big blow, plus a little shake.
    get camera() {
      if (this.cam == null) this.aim({ at_once: true });
      let [u, v, z] = this.cam;
      if (this.punch > 0) {
        const p = this.punch * this.punch;
        z *= 1 + 0.22 * p;
        const half = (V_BOTTOM - V_TOP) * this.width / 2 / z;
        u += (this.punch_at - u) * 0.5 * p;
        u = half >= WALL ? 0.0 : Math.max(-WALL - 0.04 + half, Math.min(WALL + 0.04 - half, u));
        v = GROUND + FLOOR_VIEW - (V_BOTTOM - (V_TOP + V_BOTTOM) / 2) / z;
      }
      if (this.shake > 0) {
        u += R.uniform(-0.025, 0.025) / z;
        v += R.uniform(-0.02, 0.02) / z;
      }
      return [u, v, z];
    }

    strike(me, other, end, power) {
      const pts = me.points();
      const target = ofs(other.points()).filter(([n]) => !has(CLOSE, n)).map(([, p]) => p);
      let gap, u, v;
      if (end === "weapon") {
        const [ax, ay] = pts.w0, [bx, by] = pts.w1;
        let best = null;
        for (const [px, py_] of target) {
          const dx = bx - ax, dy = by - ay;
          const t = Math.max(0.0, Math.min(1.0, ((px - ax) * dx + (py_ - ay) * dy) / ((dx * dx + dy * dy) || 1e-9)));
          const qx = ax + t * dx, qy = ay + t * dy;
          const g = hypot(px - qx, py_ - qy);
          if (best == null || g < best[0]) best = [g, qx, qy];
        }
        [gap, u, v] = best;
      } else {
        const key = STRIKE_POINT[end];
        [u, v] = pts[key];
        gap = Math.min(...target.map(([px, py_]) => hypot(u - px, v - py_)));
      }
      if (this.is_player(me) && this.training != null) {
        if (this.unseen(other)) {
          this.record(LiveFight.label(me, me.cur), "done");
          return;
        }
        if (gap > REACH) this.record(LiveFight.label(me, me.cur), "miss");
      }
      if (gap > REACH) return;
      this.land(me, other, u, v, power, { end });
    }

    land(me, other, u, v, power, { end = "hand" } = {}) {
      if (this.over) return;
      const move = LiveFight.label(me, me.cur);
      const blocked = ["block", "dodge", "evade", "down"];
      if (blocked.includes(other.doing)) {
        this.flashes.push([u, v, 0.08, 2]);
        if (this.is_player(me)) {
          if (other.doing === "block") this.record(move, "blocked", { damage: DAMAGE.blocked });
          else this.record(move, "miss");
        }
        if (other.doing === "block") {
          other.hp = Math.max(1, other.hp - DAMAGE.blocked);
          const clash = me.weapon && other.weapon;
          this.hear(clash ? "clash" : "block", { u });
          this.fx.sparks(u, v, clash ? 10 : 4, clash ? 0.06 : 0.04, clash ? "spec1" : "white");
          this.fx.ring(u, v, "white", { growth: 0.03, life: 2 });
          this.impact(HIT_STOP.blocked);
          other.focus = Math.min(1.0, other.focus + FOCUS.block);
          if (me.cur.wall_attack) {
            const dd = other.x > me.x ? 1 : -1;
            me.fly(-dd, 0.035, 0.035, { feet: true });
            other.vx = dd * 0.05 / other.weight;
            this.impact(HIT_STOP.power, { u, punch: 0.4 });
            this._caption(other, "Blocked!", 10);
          }
          if (me.rush) {
            me.rush = 0;
            this._caption(other, "Broken!", 8);
          }
          this.counter(other, me);
        }
        return;
      }
      this.flashes.push([u, v, 0.15, 3]);
      this.impact(HIT_STOP[power ? "power" : "hit"], { u, punch: power ? 0.6 : 0.0 });
      this.shake = Math.max(this.shake, 0.6);
      this.fx.sparks(u, v, power ? 14 : 8, power ? 0.08 : 0.06, "white");
      this.fx.ring(u, v, "white", { growth: power ? 0.08 : 0.05 });
      if (power) {
        this.fx.sparks(u, v, 10, 0.07, team(this, me));
        const [cx, cy] = me.points().shoulder;
        this.fx.ring(cx, cy, team(this, me), { growth: 0.12, life: 3.5 });
      }
      let [count, last] = this.combo.get(me) || [0, -9];
      count = this.steps - last < 4 ? count + 1 : 1;
      this.combo.set(me, [count, this.steps]);
      if (count >= 2) this._caption(me, `${count} HIT COMBO!`, 10);
      if (me.rushing || power) this.slow = Math.max(this.slow, me.rushing ? 0.7 : 0.8);
      if (!me.rushing) me.focus = Math.min(1.0, me.focus + FOCUS.hit);
      other.focus = Math.min(1.0, other.focus + FOCUS.hurt);
      const finisher = Boolean(me.rushing && end !== "star" && me.cur.finisher);
      const d = other.x > me.x ? 1 : -1;
      if (me.cur.wall_attack) {
        this.slow = Math.max(this.slow, 2.0);
        me.fly(-d, 0.025, 0.03, { feet: true });
      }
      const share = me.rushing && !finisher ? RUSH_DAMAGE : 1.0;
      const damage = py.round(DAMAGE[power ? "power" : "hit"] * STRIKER[end] * (ART_POWER[me.style.name] ?? 1.0) * share);
      other.hp -= damage;
      if (this.training != null) {
        if (this.is_player(me)) {
          this.record(move, "hit", { damage });
          this._caption(other, `-${damage}`, 10);
        }
        other.hp = HEALTH;
      }
      if (finisher) {
        this.slow = Math.max(this.slow, 2.0);
        this.impact(HIT_STOP.knockout - 2, { u, punch: 0.9 });
        this.fx.sparks(u, v, 24, 0.1, "white");
        this.fx.ring(u, v, "white", { growth: 0.14, life: 4 });
        this.fx.ring(u, v, team(this, me), { growth: 0.09, life: 5 });
        this._caption(me, `${count} HITS - FINISH!`, 14);
      }
      const upper = Boolean(me.cur.lift);
      const trip = Boolean(me.cur.trip);
      this.hear(finisher ? "finisher" : upper ? "uppercut" : power ? "power" : "hit", { u });
      const named = me.cur.lift || me.cur.named;
      if (upper) this.slow = Math.max(this.slow, 1.6);
      if (named && !finisher) this._caption(me, named, 10);
      const tp = other.points();
      const part = py.min_by(Object.keys(tp).filter((n) => !has(CLOSE, n)), (n) => hypot(u - tp[n][0], v - tp[n][1]));
      const region = (part === "head" || part === "shoulder") && v < tp.shoulder[1] + 0.05 ? "head"
        : ["fl1", "fl2", "bl1", "bl2"].includes(part) ? "legs" : "body";
      const flight = upper ? "uppercut" : region;
      const carry = me.rushing && !finisher ? 0.0 : Math.max(0.0, (this.speed_x.get(me) ?? 0.0) * d) * 0.4;
      const moving = other.plan.length ? other.plan[0] : other.cur;
      const airborne = moving.at === "air" || moving.arc > 0.05;
      if (other.hp <= 0) {
        other.hp = 0;
        this.slow = 4.0; this.shake = 2.5;
        this.whiteout = 0.9;
        this.hear("ko", { u });
        this.impact(HIT_STOP.knockout, { u, punch: 1.0 });
        this.fx.sparks(u, v, 30, 0.1, "white");
        this.fx.ring(u, v, "white", { growth: 0.16, life: 4 });
        let [speed, lift] = FLIGHT.knockout;
        if (upper) lift = Math.max(lift, FLIGHT.uppercut[1] * 1.2);
        other.knocked_down(d, { out: true, speed: speed + carry, lift });
        this.end_round(me, "K.O.");
        return;
      }
      if (power && other.rng.random() < (finisher ? 0.8 : me.rushing ? 0.0 : 0.5)) {
        other.hp = Math.max(1, other.hp - DAMAGE.knockdown);
        this.slow = 1.8; this.shake = 2.0;
        const [speed, lift] = FLIGHT[flight];
        other.knocked_down(d, { speed: speed * (finisher ? 1.3 : 1.0) + carry, lift });
        this.fx.dust(other.x, { n: 10 });
        if (me.rng.random() < 0.5 && !this.is_player(me) && !this.passive(me)) {
          const x = _clamp(me.x);
          me.plan = me.plan.slice(0, 1).concat(flow(me.move_beckon(x, d, Math.abs(other.x - x), other)));
        }
        return;
      }
      const react = { head: HIT_HEAD, legs: HIT_LEGS, body: HIT_BODY }[region];
      if (other.rushing) { other.rush = 0; other.rushing = false; }
      if (trip && region === "legs" && !airborne && other.rng.random() < (power ? 0.9 : 0.55)) {
        other.hp = Math.max(1, other.hp - Math.floor(DAMAGE.knockdown / 2));
        const [speed, lift] = FLIGHT.legs;
        other.knocked_down(d, { speed, lift: lift * 1.4 });
        this.slow = Math.max(this.slow, 1.5);
        this._caption(me, "Sweep!", 10);
        return;
      }
      if (upper && !me.rushing) {
        const [speed, lift] = FLIGHT.uppercut;
        other.fly(d, speed + carry, lift * 0.6, { feet: true });
        return;
      }
      if (airborne) {
        const [speed, lift] = FLIGHT.air;
        other.fly(d, speed + carry, lift, { feet: true });
        return;
      }
      const x = _clamp(other.x);
      const guard = other.style.guard;
      other.interrupt([M(react, { x, face: -d, steps: 2, curve: "out" }),
                       M(guard, { x, face: -d, steps: me.rushing ? 6 : 4 })]);
      other.vx = d * (KNOCK[me.rushing ? "rush" : power ? "power" : "hit"] + carry) / other.weight;
      if (me.cur.push) other.vx *= 2.2;
    }

    // Having blocked, me may strike straight back (no wind-up) as soon as the block is done.
    counter(me, other) {
      const st = me.style;
      if (this.over || this.is_player(me) || this.passive(me) || me.rng.random() > COUNTER * st.temper.react) return;
      const quick = st.moves.filter(([where, , seq]) => (where === "close" || where === "any") &&
        seq.some((s) => s.hit) && seq.every((s) => (s.kw.at ?? "ground") === "ground")).map(([, , seq]) => seq);
      if (!quick.length) return;
      const x = _clamp(me.x);
      const d = other.x > x ? 1 : -1;
      const seq = me.rng.choice(quick);
      me.plan = me.plan.slice(0, 1).concat(flow(me.from_art(seq, x, d, Math.abs(other.x - x), { other, quick: true })));
      this._caption(me, "Counter!", 8);
      const [sx, sy] = me.points().shoulder;
      this.fx.ring(sx, sy, team(this, me), { growth: 0.06, life: 2 });
    }

    // me reaches for a hold: if the opponent is within arm's length, on its feet and
    // not getting away, the throw goes on. Otherwise the hands close on air.
    grab(me, other) {
      if (this.over) return;
      if (this.unseen(other)) {
        this.record("Throw", "done");
        return;
      }
      const gap = Math.abs(other.x - me.x);
      const moving = other.plan.length ? other.plan[0] : other.cur;
      const airborne = moving.at !== "ground" || moving.arc > 0.05 || moving.flip;
      const x = _clamp(me.x);
      const d = other.x > x ? 1 : -1;
      const room = Math.abs(_clamp(x - d * 0.42) - x) > 0.3;
      if (gap > 0.3 || airborne || !room || ["dodge", "evade", "down"].includes(other.doing)) return;
      me.plan = flow([M(HEAVE, { x, face: d, steps: 3, tag: "attack", say: me.rng.choice(THROW_LINES) }),
                      M(HEAVE, { x: x - d * 0.02, face: d, steps: 2, tag: "attack" }),
                      M(me.style.guard, { x, face: -d, steps: 4 })]);
      me.s = 0;
      const damage = py.round(DAMAGE.power * 1.2 * (ART_POWER[me.style.name] ?? 1.0));
      other.hp -= damage;
      if (this.training != null) {
        if (this.is_player(me)) this.record("Throw", "hit", { damage });
        other.hp = HEALTH;
      }
      const [sx, sy] = other.points().shoulder;
      this.fx.sparks(sx, sy, 6, 0.04, "white");
      this.impact(HIT_STOP.hit);
      this.slow = Math.max(this.slow, 2.0);
      if (other.hp <= 0) {
        other.hp = 0;
        other.thrown(x, d, { out: true });
        this.end_round(me, "K.O.");
        return;
      }
      other.thrown(x, d);
    }

    // 0..1: how far f has faded away (the loser), or still has to come in (a new round).
    gone(f) {
      if (this.unseen(f)) return 1.0;
      if (this.over && f === this.loser) {
        return Math.max(0.0, Math.min(1.0, (PAUSE_STEPS - this.over - FADE_AFTER) / FADE_TAKES));
      }
      if (this.intro > 0) {
        return Math.max(0.0, Math.min(1.0, (this.intro - (INTRO_STEPS - APPEAR_TAKES)) / APPEAR_TAKES));
      }
      return 0.0;
    }

    // part, breaking up into the code: cell by cell it goes dark, the rest dimming and
    // drifting up a little.
    static dissolve(part, gone) {
      const rise = 0.05 * gone;
      const fading = (u, v) => {
        const t = part(u, v + rise);
        if (t == null) return null;
        const n = Math.sin(u * 912.7 + v * 451.3) * 43758.5453;
        if (n - Math.floor(n) < gone * 1.2 - 0.1) return null;
        return t * (1 - 0.65 * gone);
      };
      if ("box" in part) {
        const [u0, u1, v0, v1] = part.box;
        fading.box = [u0, u1, v0 - rise, v1 - rise];
      }
      copyAttrs(part, fading, ["tint", "accent"]);
      return fading;
    }

    // Something made a sound (name, see sound.js) at u.
    hear(name, { u = 0.0 } = {}) {
      this.noises.push([name, u]);
      if (this.noises.length > 24) this.noises.splice(0, this.noises.length - 24);
    }

    announce(me) {
      me.rush_new = false;
      this.title = [RUSH_NAMES[me.style.name] || "Combo", me];
      const [cx, cy] = me.points().shoulder;
      const hue = team(this, me);
      this.fx.ring(cx, cy, hue, { growth: 0.1, life: 4 });
      this.fx.ring(cx, cy, "white", { growth: 0.05, life: 2 });
      this.flashes.push([cx, cy, 0.22, 3]);
      this.impact(2);
      this.hear("slowdown", { u: cx });
      this._caption(me, this.title[0] + "!", 14);
    }

    // The round is over: a banner, the winner's salute, the score.
    end_round(winner, how) {
      this.over = PAUSE_STEPS;
      for (const f of this.fighters) { f.rush = 0; f.rushing = false; }
      if (winner == null) {
        this.banner = [how, "Draw"];
      } else {
        this.wins[this.fighters.indexOf(winner)] += 1;
        this.banner = [how, `${winner.style.name} wins`];
        this.loser = this.fighters.find((f) => f !== winner);
        const x = _clamp(winner.x), d = winner.cur.face;
        const line = winner.rng.choice(WIN_LINES);
        winner.plan = winner.plan.slice(0, 1).concat([
          M(VICTORY, { x, face: d, steps: 6, say: line }), M(VICTORY, { x, face: d, steps: 10 }),
          M(BOW, { x, face: d, steps: 6 }), M(BOW, { x, face: d, steps: 30 })]);
      }
    }

    fly_stars({ dt = 1.0 } = {}) {
      const keep = [];
      for (const star of this.stars) {
        star[0] += star[2] * dt;
        star[4] -= dt;
        const [u, v, , thrower, life] = star;
        const target = thrower === this.fighters[0] ? this.fighters[1] : this.fighters[0];
        const hit = Math.min(...ofs(target.points()).filter(([n]) => !has(CLOSE, n))
          .map(([, [px, py_]]) => hypot(u - px, v - py_)));
        if (hit < 0.08) this.land(thrower, target, u, v, false, { end: "star" });
        else if (life > 0 && Math.abs(u) < WALL) keep.push(star);
      }
      this.stars = keep;
    }

    // A puff of smoke, and the fighter is behind the opponent.
    vanish(me, other) {
      const [u0, v0] = me.points().hip;
      this.hear("hiss", { u: u0 });
      const d = other.x > me.x ? 1 : -1;
      const to = _clamp(other.x + d * 0.3);
      this.flashes.push([u0, v0, 0.2, 3], [to, v0, 0.2, 3]);
      me.cur = M(me.style.guard, { x: to, face: -d });
      me.plan = [M(N_SLASH, { x: to, face: -d, steps: 2, hit: "weapon", tag: "attack" }), me.g(to, -d)];
      me.s = 0;
    }

    // --- how the fighters look: light, aura, glint, reflection -----------------------

    // part of fighter f, lit by the moon: the side facing it bright, the far side in
    // shadow. lamps [u, v, strength], the flashes of blows, light up what is near them.
    static lit(part, f, lamps, { light = MOON } = {}) {
      let [hu, hv] = f.points().hip;
      hv -= 0.14 * f.size / S;
      const lu = 0.9 * Math.max(-1.0, Math.min(1.0, (light[0] - hu) / 0.3)), lv = -0.3;
      const reach = 0.2 * f.size / S;
      const shaded = (u, v) => {
        const t = part(u, v);
        if (t == null) return null;
        const side = ((u - hu) * lu + (v - hv) * lv) / reach;
        let k = 1.28 + LIGHT * Math.max(-1.0, Math.min(1.0, side));
        for (const [fu, fv, power] of lamps) {
          const d2 = (u - fu) ** 2 + (v - fv) ** 2;
          if (d2 < 0.12) k += power * Math.exp(-d2 / 0.02);
        }
        return t * k;
      };
      copyAttrs(part, shaded, ["box", "tint", "accent"]);
      return shaded;
    }

    // A flickering chi aura around a fighter winding up a power blow or striking with it.
    aura(f) {
      const plan = f.plan;
      const winding = plan.length > 1 && plan[0].tag === "attack" && !plan[0].hit && plan[1].power;
      if (!plan.length || !(plan[0].power || winding) || f.doing === "down") return [];
      const [pts, hip, pose] = f.now();
      const t = this.steps;
      let glow;
      if (f.wire && f.sticks) glow = draw_sticks(pts, hip, 0.5, { weapon: null, size: f.size, look: f.look, cell: f.wire, thick: 1.7 });
      else if (f.wire) glow = draw_wire(pts, hip, 0.5, { weapon: null, size: f.size, look: f.look, cell: f.wire, thick: 1.9 });
      else glow = draw_fighter(pts, hip, pose, 0.5, { weapon: null, gloves: false, size: f.size, look: f.look, thick: 2.4 });
      const out = [];
      for (const p of glow) {
        const flame = (u, v) => {
          const k = p(u, v + 0.02);
          if (k == null) return null;
          const n = Math.sin(u * 61 + t * 2.1) * Math.sin(v * 47 - t * 3.3 + u * 13);
          return n < -0.25 ? null : 0.3 + 0.35 * (n + 1) / 2;
        };
        if ("box" in p) {
          const [u0, u1, v0, v1] = p.box;
          flame.box = [u0, u1, v0 - 0.02, v1 - 0.02];
        }
        out.push(tint(flame, team(this, f)));
      }
      return out;
    }

    // Now and then a gleam of light runs along a blade or a staff.
    glint(f) {
      if (!f.weapon || !["katana", "tanto", "staff"].includes(f.weapon)) return [];
      const pts = f.points();
      const run = py.mod(this.steps * 0.09 + (f === this.fighters[0] ? 0.0 : 0.8), 2.2);
      if (run > 1 || !("w1" in pts)) return [];
      const [au, av] = pts.w0, [bu, bv] = pts.w1;
      const u = au + (bu - au) * run, v = av + (bv - av) * run;
      return [tint(ellipse(u, v, 0.022, 0.022, { k: 1.6 }), "white"),
              tint(limb([[u - 0.05, v], [u + 0.05, v]], 0.006, 0.006, { k: 1.3 }), "white")];
    }

    // A fighter mirrored in the polished floor: fainter the deeper it goes, rippling.
    reflection(body) {
      const boxes = body.filter((p) => "box" in p).map((p) => p.box);
      const t = this.steps;
      const mirrored = (u, v) => {
        const depth = v - MIRROR;
        if (depth <= 0 || depth > FLOOR_VIEW) return null;
        const mv = MIRROR - depth;
        const mu = u + 0.006 * Math.sin(v * 160 + t * 0.9);
        for (const p of body) {
          const box = p.box;
          if (box && !(box[0] <= mu && mu <= box[1] && box[2] <= mv && mv <= box[3])) continue;
          const k = p(mu, mv);
          if (k != null) return k * 0.5 * (1 - depth / FLOOR_VIEW);
        }
        return null;
      };
      if (boxes.length) {
        const top = Math.min(...boxes.map((b) => b[2]));
        mirrored.box = [Math.min(...boxes.map((b) => b[0])) - 0.01, Math.max(...boxes.map((b) => b[1])) + 0.01,
                        MIRROR, Math.min(MIRROR + FLOOR_VIEW, MIRROR + (MIRROR - top))];
      }
      return mirrored;
    }

    // [width, height] of one screen cell in world units, at the camera's zoom, when the
    // fighters are line drawings; else null.
    cell() {
      if (!this.wire) return null;
      const [rows, cols] = this.wire;
      const h = Math.trunc(rows * 2 * this.width) <= cols ? rows : Math.trunc(cols / (2 * this.width));
      const z = this.cam ? this.cam[2] : 1.0;
      const cv = (V_BOTTOM - V_TOP) / Math.max(1, h) / z;
      return [cv / 2, cv];
    }

    // The fight as it is now, as a Figure.
    frame() {
      const cell = this.cell();
      const show = cell ? (this.detail || {}) : {};
      const on = (what) => (what in show ? show[what] : true);
      for (const f of this.fighters) { f.wire = cell; f.detail = show; f.sticks = this.sticks; }
      const colour = (who, part) => tint(part, team(this, who));
      const dressed = (who, part) => {
        const own = part.tint;
        if (this.costume_colours && own && own !== "team") return tint(part, own.split("@")[0] + "@" + team(this, who));
        return tint(part, team(this, who));
      };
      let parts = [];
      for (const [u, v, size] of this.flashes) {
        for (const p of [ellipse(u, v, 0.025, 0.025, { k: 1.5 }),
                         ...rays(u, v, 0.04, 0.04 + size * 0.6, py.range(0, 360, 30), 0.012, 0.004, { k: 1.3 })]) {
          parts.push(tint(p, "white"));
        }
      }
      for (const [u, v, , thrower, life] of this.stars) {
        const spin = Math.trunc(life * 25);
        for (const p of [ellipse(u, v, 0.012, 0.012, { k: 1.4 }),
                         ...rays(u, v, 0.0, 0.035, py.range(spin, spin + 360, 90), 0.01, 0.003, { k: 1.3 })]) {
          parts.push(colour(thrower, p));
        }
      }
      for (const f of this.fighters) {
        const trail = on("trails") ? (this.trails.get(f) || []) : [];
        const hue = f.weapon ? "white" : team(this, f);
        for (let i = 0; i + 1 < trail.length; i++) {
          parts.push(tint(limb([trail[i], trail[i + 1]], 0.014, 0.01, { k: 0.5 + 0.9 * (i + 1) / trail.length }), hue));
        }
      }
      parts = parts.concat(this.fx.parts());
      const lamps = this.flashes.map(([u, v, , n]) => [u, v, 1.6 * n / 3]);
      const bodies = new Map();
      for (const f of this.fighters) {
        const gone = this.gone(f);
        if (gone >= 1) { bodies.set(f, []); continue; }
        let body = f.parts().map((p) => LiveFight.lit(p, f, lamps, { light: this.stage.light }));
        if (gone > 0) body = body.map((p) => LiveFight.dissolve(p, gone));
        bodies.set(f, body.map((p) => dressed(f, p)));
        if (!gone) parts = parts.concat(this.glint(f));
        parts = parts.concat(bodies.get(f));
      }
      for (const f of this.fighters) {
        if (on("aura") && !this.unseen(f)) parts = parts.concat(this.aura(f));
      }
      for (const f of this.fighters) {
        const vx = on("speed") && !this.unseen(f) ? (this.speed_x.get(f) ?? 0.0) : 0.0;
        if (Math.abs(vx) > 0.075) {
          const pts = f.points();
          const d = vx > 0 ? 1 : -1;
          const reach = 0.12 + 0.25 * Math.min(1.0, Math.abs(vx) / 0.15);
          for (const name of ["head", "hip", "fl1"]) {
            const [x, y] = pts[name];
            parts.push(colour(f, limb([[x - d * 0.07, y], [x - d * (0.07 + reach), y]], 0.008, 0.003, { k: 0.6 })));
          }
        }
      }
      const ghosts = on("ghosts") ? this.ghosts : [];
      for (let i = ghosts.length - 1; i >= 0; i--) {
        const [ghost, who] = ghosts[i];
        for (const p of ghost) parts.push(colour(who, p));
      }
      for (const [u, v, size, n] of this.flashes) {
        const near = Math.max(0.0, 1 - (GROUND - v) / 0.6);
        if (near > 0) {
          parts.push(tint(haze(ellipse(u, GROUND + 0.01, 0.12 + size, 0.022, { k: 0.5 * near * n / 3 })), "white"));
        }
      }
      const lx = this.stage.light[0];
      for (const f of this.fighters) {
        const pts = f.points();
        const lift = Math.max(0.0, GROUND - Math.max(pts.fl2[1], pts.bl2[1]));
        const grow = Math.max(0.25, 1 - lift * 1.4);
        const k = 0.45 * grow * (1 - this.gone(f));
        if (k > 0.05) {
          const hx = pts.hip[0];
          const away = Math.max(-0.09, Math.min(0.09, (hx - lx) * 0.06));
          const width = 0.12 * grow * f.size / S;
          parts.push(tint(ellipse(hx + away * 0.4, GROUND + 0.012, width, 0.016, { k }), "box"));
          parts.push(tint(ellipse(hx + away, GROUND + 0.012, width * 1.5 + Math.abs(away), 0.022, { k: k * 0.45 }), "box"));
        }
      }
      for (const f of this.fighters) {
        if (bodies.get(f).length && on("reflection") && this.stage.reflect) parts.push(colour(f, this.reflection(bodies.get(f))));
      }
      let scenery = on("scenery") ? this.fx.scenery(this.cam ? this.cam[0] : 0.0) : [];
      let backdrop;
      if (cell && !on("boards")) backdrop = this.stage.outline().map((line) => stroke(line, cell, { k: 0.5 }));
      else backdrop = this.backdrop;
      if (cell) {
        backdrop = backdrop.filter((p) => !p.haze);
        scenery = scenery.filter((p) => !p.haze);
      }
      const all = parts.concat(backdrop.concat(scenery).map((p) => ("tint" in p ? p : tint(p, "box"))));
      const fig = new Figure(this.name, this.width, all, this.theme, { hem: false, glow: false });
      fig.camera = this.camera;
      fig.bodies = this.fighters.flatMap((f) => bodies.get(f));
      return fig;
    }
  }
  LiveFight.prototype.animated = true;
  LiveFight.prototype.live = true;

  Object.assign(MR.fight, { dim, LiveFight });
})();

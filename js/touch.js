"use strict";
// Playing the chase on a phone: two arrows under the left thumb (or drag a thumb on the road, or tilt)
// to steer, buttons for the rest under the right one, and a request to turn
// the phone on its side. Nothing here shows or runs until there is a touch screen to use.
(function () {
  // A finger on the road, turned into steering: every SIDE pixels across is one nudge (half a lane),
  // every UP pixels up or down a step of speed. The anchor follows, so a drag can go on and back.
  const SIDE = 26, UP = 46, TAP = 12, TAP_TIME = 350;
  const HOLD = 0.16, GOES = 5.2;      // an arrow held longer than this (seconds) keeps going, so many lanes a second
  class Drag {
    constructor(x, y, t = 0) { this.x = this.x0 = x; this.y = this.y0 = y; this.t = t; this.used = false; }
    // The finger is at (x, y): the commands that makes.
    move(x, y) {
      const out = [];
      while (Math.abs(x - this.x) >= SIDE) { const d = Math.sign(x - this.x); out.push(d < 0 ? "left" : "right"); this.x += d * SIDE; this.y = y; }
      while (Math.abs(y - this.y) >= UP) { const d = Math.sign(y - this.y); out.push(d < 0 ? "faster" : "slower"); this.y += d * UP; this.x = x; }
      if (out.length) this.used = true;
      return out;
    }
    // Lifted at (x, y): was it only a tap?
    tap(x, y, t = 0) { return !this.used && t - this.t < TAP_TIME && Math.hypot(x - this.x0, y - this.y0) < TAP; }
  }

  // Tilting: how far the phone leans to the right (degrees), however far back it is held. beta and
  // gamma are the sensor's, angle is how the picture is turned on the phone (90 or 270 sideways).
  function lean(beta, gamma, angle) {
    const d = Math.PI / 180, b = beta * d, c = gamma * d, a = angle * d;
    const ux = -Math.cos(b) * Math.sin(c), uy = Math.sin(b);              // which way is up, on the phone
    const right = ux * Math.cos(a) - uy * Math.sin(a);                      // and how much of that is to the picture's right
    return Math.asin(Math.max(-1, Math.min(1, -right))) / d;
  }
  // The steering a lean gives, in lanes a second: none for a few degrees, then more and more.
  const LEVEL = 3, FULL = 22, SWIFT = 7;
  function swerve(deg) {
    const s = Math.max(0, Math.min(1, (Math.abs(deg) - LEVEL) / (FULL - LEVEL)));
    return Math.sign(deg) * s ** 1.3 * SWIFT;
  }
  const kept = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const keep = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* (private mode) */ } };

  // What the messages say where they name a key.
  const WORDS = [["↑ TO RIDE OFF THE CARRIER", "TAP TO RIDE OFF THE CARRIER"], [": z / x TO KICK!", ": KICK IT OFF!"], [" (SPACE)", ""]];
  const words = (text) => WORDS.reduce((s, [a, b]) => s.replace(a, b), text);

  // Browsers inside other apps: many stay upright however the phone is held.
  const INSIDE = /Instagram|FBAN|FBAV|FB_IAB|musical_ly|Bytedance|TikTok|Snapchat|Pinterest|LinkedInApp|\bLine\//i;

  const CSS = `
    html.sideways body { position: fixed; left: 0; top: 0; width: var(--long); height: var(--short); transform-origin: 0 0; transform: translateX(var(--short)) rotate(90deg); }
    html.sideways #scores .list { touch-action: pan-x pan-y; }
    #touch { position: fixed; inset: 0; pointer-events: none; font: bold 11px Menlo, Consolas, monospace; -webkit-user-select: none; user-select: none; }
    #touch button { pointer-events: auto; touch-action: none; margin: 0; padding: 0; font: inherit; color: #d6ffe6; background: rgba(5,20,16,.45);
      border: 1.5px solid rgba(125,255,178,.55); border-radius: 12px; -webkit-tap-highlight-color: transparent; -webkit-touch-callout: none; }
    #touch button.down { background: rgba(125,255,178,.5); color: #001a0e; }
    #touch button.out { opacity: .35; }
    #touch button.hot { border-color: #ffd35c; color: #ffd35c; box-shadow: 0 0 14px rgba(255,211,92,.8); }
    #touch button[hidden] { display: none; }
    #touch .play { position: absolute; right: 10px; bottom: 10px; display: grid; grid-template-columns: repeat(4, 56px); grid-auto-rows: 52px; gap: 7px; }
    #touch .arrows { position: absolute; left: 10px; bottom: 10px; display: flex; gap: 8px; pointer-events: auto; touch-action: none; padding: 14px 14px 0 0; }
    #touch .arrows b { width: 80px; height: 88px; display: flex; align-items: center; justify-content: center; box-sizing: border-box; border: 1.5px solid rgba(125,255,178,.55); border-radius: 16px;
      background: rgba(5,20,16,.4); color: #d6ffe6; }
    #touch .arrows b::before { content: ""; border: 15px solid transparent; border-right: 23px solid currentColor; margin-left: -23px; }
    #touch .arrows b + b::before { border-right-color: transparent; border-right-width: 15px; border-left: 23px solid currentColor; margin: 0 -23px 0 0; }
    #touch .arrows b.down { background: rgba(125,255,178,.5); color: #001a0e; }
    #touch .menu { position: absolute; left: 12px; top: 54px; display: flex; gap: 6px; }
    #touch .menu button { width: 50px; height: 34px; font-size: 10px; border-radius: 9px; }
    #turn { position: fixed; inset: 0; z-index: 9; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 26px; text-align: center;
      padding: 24px; background: #020806; color: #7dffb2; font: bold 20px/1.5 Menlo, Consolas, monospace; text-shadow: 0 0 14px #3dff9a; touch-action: none; }
    #turn[hidden] { display: none; }
    #turn i { width: 64px; height: 112px; border: 4px solid #7dffb2; border-radius: 14px; box-shadow: 0 0 24px #3dff9a, inset 0 0 18px rgba(61,255,154,.35); animation: turn 2.4s ease-in-out infinite; }
    #turn small { font-size: 13px; font-weight: normal; color: #b9ffd6; max-width: 22em; }
    @keyframes turn { 0%, 25% { transform: rotate(0); } 60%, 100% { transform: rotate(-90deg); } }`;

  // [name, the key it presses, its label]; in the order of the grid, four across
  const PLAY = [["turn", "u", "U-TURN"], ["bomb", "b", "BOMB"], ["oil", "o", "OIL"], ["emp", "e", "EMP"],
                ["kick_left", "z", "⇠ KICK"], ["kick_right", "x", "KICK ⇢"], ["fire", "f", "FIRE"], ["slow", " ", "SLOW"]];
  const MENU = [["pause", "p", "PAUSE"], ["view", "v", "VIEW"], ["sound", "n", "SOUND"], ["music", "m", "MUSIC"], ["level", "l", "LEVEL"]];

  class Touch {
    constructor(app) {
      this.app = app;
      this.on = false;                       // a touch screen is in use
      this.drags = new Map();
      this.ended = 0;
      this.itself = INSIDE.test(navigator.userAgent);      // held upright, the game turns its own picture
      this.sideways = false;                 // and it is doing so now
      this.tilt = false;                     // steering by tilting
      this.tilted = null; this.level = 0;    // how far it leans now, and what counts as level
      if (window.matchMedia && matchMedia("(pointer: coarse)").matches) this.start();
      else window.addEventListener("touchstart", () => this.start(), { once: true, passive: true });   // (a laptop with a touch screen)
    }

    start() {
      if (this.on) return;
      this.on = true;
      const style = document.createElement("style");
      style.textContent = CSS;
      document.head.append(style);
      this.root = document.createElement("div");
      this.root.id = "touch";
      this.buttons = {};
      for (const [cls, list] of [["menu", MENU], ["play", PLAY]]) {
        const box = document.createElement("div");
        box.className = cls;
        for (const [name, key, label] of list) box.append(this.button(name, key, label));
        this.root.append(box);
      }
      if (typeof DeviceOrientationEvent !== "undefined") {
        // (a click and not a touch: an iPhone only asks its owner for the sensor then)
        const t = document.createElement("button");
        t.type = "button"; t.tabIndex = -1; t.textContent = "TILT"; t.dataset.name = "tilt";
        t.addEventListener("click", () => (this.tilt ? this.level_out() : this.lean_in()));
        this.buttons.tilt = t;
        this.root.querySelector(".menu").append(t);
        if (kept("mlo.tilt") === "on") window.addEventListener("click", () => { if (!this.tilt) this.lean_in(true); }, { once: true });
      }
      this.arrows = kept("mlo.arrows") !== "off"; this.held = null;      // held: { id, side, time, y } while a thumb is on the arrows
      const a = document.createElement("button");
      a.type = "button"; a.tabIndex = -1; a.textContent = "ARROWS"; a.dataset.name = "arrows";
      a.addEventListener("pointerdown", (e) => { e.preventDefault(); this.arrows = !this.arrows; keep("mlo.arrows", this.arrows ? "on" : "off"); this.app.game.say(this.arrows ? "ARROWS TO STEER" : "DRAG TO STEER", { seconds: 1.5 }); });
      this.buttons.arrows = a;
      this.root.querySelector(".menu").append(a);
      this.root.append(this.make_arrows());
      this.play = this.root.querySelector(".play");
      this.turn = document.createElement("div");
      this.turn.id = "turn";
      this.turn.hidden = true;
      this.turn.innerHTML = "<i></i><div>TURN YOUR PHONE SIDEWAYS</div><small>" +
        "or tap here, and the game turns itself</small>";
      // (Android can turn the whole screen; where that is not possible, the game turns its picture)
      this.turn.addEventListener("click", () => {
        this.wide();
        setTimeout(() => { if (this.app.held) { this.itself = true; this.look(); } }, document.documentElement.requestFullscreen ? 700 : 0);
      });
      document.body.append(this.root, this.turn);

      const road = this.app.overlay;
      road.style.touchAction = "none";
      road.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "mouse") return;
        this.drags.set(e.pointerId, new Drag(...this.at(e), e.timeStamp));
        try { road.setPointerCapture(e.pointerId); } catch (err) { /* (already lifted) */ }
      });
      road.addEventListener("pointermove", (e) => {
        const d = this.drags.get(e.pointerId);
        if (!d) return;
        for (const c of d.move(...this.at(e))) {
          if (c === "faster" && this.app.game.carried) continue;      // (that takes a tap)
          if (!this.app.paused) this.app.game.command(c);
        }
      });
      road.addEventListener("pointerup", (e) => {
        const d = this.drags.get(e.pointerId);
        this.drags.delete(e.pointerId);
        if (d && d.tap(...this.at(e), e.timeStamp)) this.tapped();
      });
      road.addEventListener("pointercancel", (e) => this.drags.delete(e.pointerId));
      // (a browser lets the sound start when a finger lifts, not when it lands)
      window.addEventListener("pointerup", () => { if (!this.app.paused && !this.app.held) this.app.sounds.wake(); });
      for (const name of ["contextmenu", "gesturestart", "dblclick"]) document.addEventListener(name, (e) => e.preventDefault());
      document.addEventListener("touchmove", (e) => { if (!(e.target.closest && e.target.closest("#scores .list"))) e.preventDefault(); }, { passive: false });      // (the scores scroll)
      const look = () => this.look();
      window.addEventListener("resize", look);
      window.addEventListener("orientationchange", look);
      this.look();
    }

    // Start steering by tilting (quiet: as it was left last time, so say nothing if it cannot).
    async lean_in(quiet = false) {
      const say = (text, seconds = 2.0) => { if (!quiet) this.app.game.say(text, { seconds }); };
      // (an iPhone remembers a no and does not ask again until its browser is closed; inside another app it may never ask)
      const refused = (why) => {
        const inside = INSIDE.test(navigator.userAgent);
        say(inside ? "NO TILT IN THIS APP: OPEN IN SAFARI" : "TILT BLOCKED: CLOSE BROWSER, TRY AGAIN", 6.0);
        if (!quiet) window.dispatchEvent(new CustomEvent("mlo-trouble", { detail: { what: "tilt refused", why, inside } }));
      };
      try {
        const D = DeviceOrientationEvent;
        if (D.requestPermission && (await D.requestPermission()) !== "granted") { refused("denied"); return; }
      } catch (e) { refused(String(e && e.name)); return; }
      this.tilted = null;
      this.sense = this.sense || ((e) => {
        if (e.beta == null || e.gamma == null) return;
        const angle = ((screen.orientation && screen.orientation.angle) ?? window.orientation ?? 90) + (this.sideways ? 90 : 0);
        const now = lean(e.beta, e.gamma, angle);
        this.sensed = now;                        // (it only tells when that changes: steer evens it out)
        if (this.tilted == null) { this.tilted = now; this.set_level(); }
      });
      window.addEventListener("deviceorientation", this.sense);
      this.tilt = true;
      keep("mlo.tilt", "on");
      say("TILT TO STEER");
      setTimeout(() => { if (this.tilt && this.tilted == null) { this.level_out(false); say("NO TILT SENSOR HERE"); } }, 1500);
    }
    level_out(told = true) {
      this.tilt = false; this.tilted = null;
      window.removeEventListener("deviceorientation", this.sense);
      keep("mlo.tilt", "off");
      if (told) this.app.game.say(this.arrows ? "ARROWS TO STEER" : "DRAG TO STEER", { seconds: 1.5 });
    }
    // However it is held now is straight on (within reason).
    set_level() { if (this.tilted != null) this.level = Math.max(-12, Math.min(12, this.sensed)); }

    // Each frame: lean the bike as the phone leans.
    steer(dt) {
      const { app } = this, g = app.game;
      if (this.tilt && this.tilted != null) this.tilted += (this.sensed - this.tilted) * (1 - Math.exp(-dt * 18));
      if (!this.tilt || this.tilted == null || app.paused || g.state !== "ride" || g.carried || g.turning > 0 || g.cross || g.lifting) return;
      const v = swerve(this.tilted - this.level) * (g.dir < 0 ? -1 : 1);
      if (!v) return;
      const to = Math.max(g.x - 0.8, Math.min(g.x + 0.8, g.to_x + v * dt));       // (never far ahead of the bike: level it and it stops)
      g.to_x = Math.max(g.half_w(), Math.min(MR.chase.LANES - g.half_w(), to));
    }

    // The two arrows are one thing to the thumb: it may slide from one to the other without lifting, and
    // up or down for the speed. A tap goes half a lane across; held, the bike keeps going.
    make_arrows() {
      const box = document.createElement("div"), two = [document.createElement("b"), document.createElement("b")];
      box.className = "arrows"; box.append(...two); this.pad = box; this.pads = two;
      const side_of = (e) => { const r = box.getBoundingClientRect(), [x] = this.at(e), [m] = this.at({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }); return x < m ? -1 : 1; };
      const take = (side) => { this.held.side = side; this.held.time = 0; this.app.game.command(side < 0 ? "left" : "right"); this.show_arrows(); };
      box.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        if (this.app.paused) return;
        this.held = { id: e.pointerId, side: 0, time: 0, y: this.at(e)[1] };
        try { box.setPointerCapture(e.pointerId); } catch (err) { /* (already lifted) */ }
        take(side_of(e));
      });
      box.addEventListener("pointermove", (e) => {
        const h = this.held;
        if (!h || h.id !== e.pointerId || this.app.paused) return;
        const side = side_of(e), [, y] = this.at(e);
        while (Math.abs(y - h.y) >= UP) { const d = Math.sign(y - h.y); this.app.game.command(d < 0 ? "faster" : "slower"); h.y += d * UP; }
        if (side !== h.side) take(side);
      });
      for (const up of ["pointerup", "pointercancel"]) box.addEventListener(up, (e) => { if (this.held && this.held.id === e.pointerId) this.let_go(); });
      return box;
    }
    show_arrows() { this.pads.forEach((b, i) => b.classList.toggle("down", !!this.held && this.held.side === (i ? 1 : -1))); }
    let_go() {
      const h = this.held, g = this.app.game;
      this.held = null; this.show_arrows();
      if (h && h.time > HOLD && g.state === "ride") g.to_x = Math.max(g.x - 0.3, Math.min(g.x + 0.3, g.to_x));      // (it stops where it is let go)
    }
    // Where a held arrow takes the bike, each frame.
    hold(dt) {
      const h = this.held, { app } = this, g = app.game;
      if (!h) return;
      if (this.pad.style.display === "none") { this.let_go(); return; }
      if (app.paused || g.state !== "ride" || g.carried || g.turning > 0 || g.cross || g.lifting) return;
      h.time += dt;
      if (h.time <= HOLD) return;
      const to = Math.max(g.x - 0.8, Math.min(g.x + 0.8, g.to_x + h.side * (g.dir < 0 ? -1 : 1) * GOES * dt));
      g.to_x = Math.max(g.half_w(), Math.min(MR.chase.LANES - g.half_w(), to));
    }

    press(key) { this.app.key({ key, preventDefault() {} }); }

    button(name, key, label) {
      const b = document.createElement("button");
      b.type = "button"; b.tabIndex = -1; b.textContent = label; b.dataset.name = name;
      b.addEventListener("pointerdown", (e) => { e.preventDefault(); b.classList.add("down"); this.press(key); });
      for (const up of ["pointerup", "pointercancel", "pointerleave"]) b.addEventListener(up, () => b.classList.remove("down"));
      this.buttons[name] = b;
      return b;
    }

    // A tap on the road: ride off, go on, ride again.
    tapped() {
      const { app } = this, g = app.game;
      this.wide();
      this.set_level();
      if (app.paused) this.press("p");
      else if (["wipeout", "delivered"].includes(g.state)) { if (performance.now() - this.ended > 900) app.restart(); }
      else if (g.carried) this.press("ArrowUp");
    }

    // The whole screen, sideways, where the browser allows it.
    wide() {
      const el = document.documentElement;
      if (document.fullscreenElement || !el.requestFullscreen) return;
      Promise.resolve(el.requestFullscreen({ navigationUI: "hide" })).then(() => screen.orientation.lock("landscape")).catch(() => {});
    }

    // Where a finger is on the picture, which may be turned.
    at(e) { return this.sideways ? [e.clientY, window.innerWidth - e.clientX] : [e.clientX, e.clientY]; }

    // Upright? Then turn the picture, or ask for the phone to be turned and hold the game meanwhile.
    look() {
      const { app } = this, W = window.innerWidth, H = window.innerHeight, page = document.documentElement;
      const side = H > W && this.itself, up = H > W && !side;
      if (side !== this.sideways) { this.sideways = side; this.drags.clear(); this.tilted = null; page.classList.toggle("sideways", side); }
      for (const [k, v] of [["--long", H], ["--short", W], ["--high", W / 100]]) { if (side) page.style.setProperty(k, v + "px"); else page.style.removeProperty(k); }
      if (up === !!app.held) return;
      app.held = up;
      this.turn.hidden = !up;
      this.root.hidden = up;
      this.drags.clear();
      if (up) app.sounds.rest();
      else {
        app.last = null;
        const g = app.game;
        if (g.state === "ride" && !g.carried) app.paused = true;       // (in mid-ride: go on with a tap)
        else if (!app.paused && app.sounds.ctx) app.sounds.wake();
      }
    }

    // Each frame: what the buttons show.
    update(dt = 0) {
      if (!this.on) return;
      this.steer(dt);
      this.hold(dt);
      const { app, buttons: b } = this, g = app.game;
      const over = ["wipeout", "delivered"].includes(g.state);
      if (!over) this.ended = performance.now();
      const set = (name, { label, out = false, hot = false, hidden = false }) => {
        const el = b[name], now = `${label}|${out}|${hot}|${hidden}`;
        if (el.shows === now) return;
        el.shows = now;
        if (label) el.textContent = label;
        el.classList.toggle("out", out); el.classList.toggle("hot", hot); el.hidden = hidden;
      };
      this.pad.style.display = this.arrows && !this.tilt && g.state === "ride" && !g.carried && !app.paused ? "" : "none";
      this.play.style.display = g.state === "ride" && !g.carried && !app.paused ? "" : "none";
      for (const k of ["bomb", "oil", "emp"]) set(k, { label: `${k.toUpperCase()} ${g.ammo[k]}`, out: !g.ammo[k] });
      const boarded = g.jumpers.some((j) => j.state === "board");
      set("kick_left", { hot: boarded }); set("kick_right", { hot: boarded });
      set("fire", { out: !g.slowing, hot: !!g.slowing });
      set("slow", { hot: !!g.slowing, out: g.focus <= 0.03 });
      set("pause", { label: app.paused ? "GO ON" : "PAUSE", hot: app.paused });
      set("sound", { out: !app.sounds.on }); set("music", { out: !app.sounds.music });
      if (b.tilt) set("tilt", { hot: this.tilt, hidden: !(over || g.carried || g.state === "intro" || app.paused) });
      set("arrows", { hot: this.arrows && !this.tilt, hidden: this.tilt || !(over || g.carried || g.state === "intro" || app.paused) });
      set("level", { hidden: !(over || g.carried || g.state === "intro") });
    }
  }

  MR.touch = { Drag, Touch, words, lean, swerve, SIDE, UP };
})();

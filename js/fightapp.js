"use strict";
// The fight's program: the menu, the keys (the same as the fight's own), the picture over the picture
// (health, names, what is called out) and the buttons for a phone.
(function () {
  const { py, R } = MR;
  const { ARTS, ART_NAMES, HEALTH, WALL, INTRO_STEPS, ROUND_STEPS, SLOWMO_NAMES, TRAINING_MOVES } = MR.fight;
  const { ARENA_NAMES } = MR.arenas;
  const { OUTFITS } = MR.costumes;
  const { SmoothFight, FightRenderer, RATE } = MR.fight3d;
  const { FightSounds } = MR.fightsound;
  const { Ladder, Board } = MR.fightladder;
  const COLOUR = ["#58e6ff", "#ff5aa5"], GREEN = "#7dffb2", FONT = "Menlo, Monaco, Consolas, monospace";
  const kept = (name) => { try { return localStorage.getItem(name); } catch (e) { return null; } };
  const keep = (name, value) => { try { localStorage.setItem(name, value); } catch (e) { /* (private mode) */ } };

  const PLAY_KEYS = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "hop", ArrowDown: "duck",
    a: "high_punch", A: "high_punch_power", z: "low_punch", Z: "low_punch_power", s: "high_kick", S: "high_kick_power",
    x: "low_kick", X: "low_kick_power", w: "round_kick", W: "round_kick_power", e: "wallrun", E: "wallrun",
    d: "block", D: "block", v: "throw", V: "throw", " ": "rush" };
  const HELD = ["left", "right", "duck", "block"];         // these go on while the key is down
  const ARROW_WINDOW = 400;                                // an arrow and then a blow within this many ms: a special move

  // --- the picture over the picture ---------------------------------------------------------
  function hud(ctx, app, w, h) {
    const fight = app.fight, touch = app.touch, S = Math.max(10, Math.min(18, Math.round(Math.min(w / 80, h / 38)))), pad = S * 1.2;
    ctx.clearRect(0, 0, w, h);
    const glow = (text, x, y, col, { align = "left", size = 1, blur = 10, bold = true, alpha = 1 } = {}) => {
      ctx.globalAlpha = alpha;
      ctx.font = `${bold ? "bold " : ""}${Math.round(S * size)}px ${FONT}`;
      ctx.textAlign = align; ctx.textBaseline = "top"; ctx.lineJoin = "round";
      ctx.strokeStyle = "rgba(0,6,10,0.8)"; ctx.lineWidth = Math.max(2.5, Math.min(6, S * size * 0.18));
      ctx.strokeText(text, x, y);
      ctx.shadowColor = col; ctx.shadowBlur = touch ? 0 : blur;
      ctx.fillStyle = col; ctx.fillText(text, x, y);
      ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    };
    if (app.menu) return;

    // a wide-screen frame while a combo runs
    const bars = fight.cinema * h * 0.07;
    if (bars > 1) { ctx.fillStyle = "#000"; ctx.fillRect(0, 0, w, bars); ctx.fillRect(0, h - bars, w, bars); }

    // --- health, focus, names
    const mid = S * 3.4, long = Math.min(w / 2 - mid - pad, S * 34), tall = S * 1.15, y = pad + bars;
    fight.fighters.forEach((f, i) => {
      const dir = i ? 1 : -1, x0 = w / 2 + dir * mid, tilt = tall * 0.6;
      const bar = (from, to, yy, hh, fill) => {
        if (to <= from) return;
        const a = x0 + dir * from * long, b = x0 + dir * to * long, k = dir * tilt * hh / tall;
        ctx.beginPath(); ctx.moveTo(a, yy); ctx.lineTo(b, yy); ctx.lineTo(b - k, yy + hh); ctx.lineTo(a - k, yy + hh); ctx.closePath();
        ctx.fillStyle = fill; ctx.fill();
      };
      const hp = fight.unseen(f) ? 0 : Math.max(0, f.hp / HEALTH), low = hp < 0.28, hue = low && Math.sin(app.t * 12) > 0 ? "#ff3b3b" : COLOUR[i];
      bar(-0.004, 1.004, y - 2, tall + 4, "rgba(0,8,14,0.72)");
      bar(hp, Math.max(hp, app.lag[i]), y, tall, "rgba(255,255,255,0.85)");
      ctx.shadowColor = hue; ctx.shadowBlur = touch ? 0 : 16;
      bar(0, hp, y, tall, hue);
      ctx.shadowBlur = 0;
      bar(0, hp, y + tall * 0.1, tall * 0.28, "rgba(255,255,255,0.38)");
      // focus: full, it can start the combo
      const fy = y + tall * 1.45, fh = tall * 0.38, full = f.focus >= 1;
      bar(0, 0.6, fy, fh, "rgba(0,8,14,0.72)");
      ctx.shadowColor = "#ffd35c"; ctx.shadowBlur = full && !touch ? 18 : 0;
      bar(0, 0.6 * Math.min(1, f.rushing ? 1 : f.focus), fy, fh, full || f.rushing ? (Math.sin(app.t * 10) > 0 ? "#fff3c4" : "#ffd35c") : "#b98a2a");
      ctx.shadowBlur = 0;
      const tx = x0 + dir * long, ty = y + tall * 2.1;
      const who = `${f.style.name.toUpperCase()}${fight.is_player(f) ? "  ·  YOU" : ""}`;
      glow(who, tx, ty, COLOUR[i], { align: i ? "right" : "left", size: 1.05 });
      for (let k = 0; k < Math.min(8, fight.wins[i]); k++) {
        const cx = x0 + dir * (S * 0.8 + k * S * 1.2), cy = ty + S * 0.65;
        ctx.beginPath(); for (let q = 0; q < 4; q++) ctx.lineTo(cx + Math.cos(q * Math.PI / 2) * S * 0.42, cy + Math.sin(q * Math.PI / 2) * S * 0.42);
        ctx.closePath(); ctx.fillStyle = "#ffd35c"; ctx.shadowColor = "#ffd35c"; ctx.shadowBlur = touch ? 0 : 10; ctx.fill(); ctx.shadowBlur = 0;
      }
      if (full && !f.rushing) glow(fight.is_player(f) && !touch ? "COMBO: SPACE" : "COMBO READY", x0 + dir * 0.62 * long, fy - fh * 0.5, "#ffd35c", { align: i ? "left" : "right", size: 0.72 });
    });
    const left = Math.ceil(45 * Math.max(0, 1 - Math.max(0, fight.steps) / ROUND_STEPS));
    glow(fight.training ? "∞" : String(left), w / 2, y - S * 0.25, left <= 10 && !fight.training ? "#ff5a4a" : "#ffffff", { align: "center", size: 2.3, blur: 16 });
    const ladder = app.ladder, round = ladder ? `LEVEL ${ladder.level - (ladder.settled && !ladder.lost && ladder.move ? 1 : 0)}` : `ROUND ${fight.round}`;
    glow(fight.training ? "TRAINING" : round, w / 2, y + S * 2.15, GREEN, { align: "center", size: 0.72 });
    if (ladder) glow(ladder.total.toLocaleString("en"), w / 2, y + S * 3.05, "#ffd35c", { align: "center", size: 1.15 });

    // --- what is said and called out, over their heads
    for (const [text, who, n] of fight.captions) {
      const p = app.renderer.poses.get(who);
      if (!p || !p.J) continue;
      const at = app.renderer.to_screen([p.J.head[0], p.J.head[1] + 0.34, p.J.head[2]]);
      if (!at) continue;
      const big = /!$/.test(text) ? 1.45 : 1.1;
      ctx.font = `bold ${Math.round(S * big)}px ${FONT}`;
      const half = ctx.measureText(text).width / 2 + pad;
      glow(text, Math.max(half, Math.min(w - half, at[0] * w)), Math.max(y + S * 5, at[1] * h - S * big), /COMBO|FINISH|Counter|Wall/.test(text) ? "#ffd35c" : who === fight.fighters[0] ? "#c9f7ff" : "#ffd0e4", { align: "center", size: big, blur: 14, alpha: Math.min(1, n / 2) });
    }
    if (fight.cinema > 0.05 && fight.title) glow(fight.title[0].toUpperCase(), w / 2, h - bars - S * 4.4, COLOUR[Math.max(0, fight.fighters.indexOf(fight.title[1]))], { align: "center", size: 2.4, blur: 26, alpha: Math.min(1, fight.cinema * 1.6) });

    // --- in the middle
    const call = (text, sub, col, k = 1) => {
      let size = Math.min(6.4 * k, (w * 0.8) / (S * 0.62 * text.length));
      glow(text, w / 2, h * 0.3, col, { align: "center", size, blur: 40 });
      if (sub) glow(sub, w / 2, h * 0.3 + S * size * 1.15, "#ffffff", { align: "center", size: 1.6, blur: 18 });
    };
    if (fight.over && fight.banner) call(fight.banner[0], fight.banner[1], fight.banner[0] === "K.O." ? "#ff4d5a" : "#ffd35c");
    else if (!fight.training && fight.intro > INTRO_STEPS / 2) call(round, ARENA_NAMES[fight.arena].toLowerCase(), "#ffffff", 0.8);
    else if (!fight.training && (fight.intro > 0 || fight.steps < 5)) call("FIGHT!", null, "#ffd35c", 1.05);
    if (app.note && app.t < app.note[1]) glow(app.note[0], w / 2, y + S * (ladder ? 4.9 : 4.2), GREEN, { align: "center", size: 1.15 });

    // --- training: every move, and the ones landed
    if (fight.training) {
      const done = fight.training.done;
      let yy = y + S * 5.2;
      glow(`G  opponent: ${fight.training.dummy}     K  start again`, pad, yy, "#ffffff", { size: 0.8 }); yy += S * 1.5;
      for (const [group, moves] of TRAINING_MOVES) {
        if (touch && group !== "basic") continue;
        glow(group.toUpperCase(), pad, yy, GREEN, { size: 0.66 }); yy += S * 0.95;
        for (const [key, name] of moves) {
          const r = done[name], col = r === "hit" || r === "done" ? "#7dffb2" : r === "blocked" ? "#ffd35c" : r === "miss" ? "#ff8a7a" : "rgba(214,240,255,0.75)";
          if (yy > h - S * 3.5) break;
          glow(`${r === "hit" || r === "done" ? "✓" : " "} ${key.padEnd(6)} ${name}`, pad, yy, col, { size: 0.72, bold: false, blur: 0 }); yy += S * 0.93;
        }
        yy += S * 0.3;
      }
      const last = fight.training.last;
      if (last) glow(`${last[0]}: ${last[1]}${last[2] ? " -" + last[2] : ""}`, w - pad, y + S * 5.2, "#ffffff", { align: "right", size: 1.1 });
    }

    // --- the keys
    if (!touch) {
      const keys = fight.player != null
        ? (ladder ? "beat as many as you can   " : "") + "← → move   ↑ jump   ↓ duck   d block   a z punch   s x kick   w roundhouse   e wall run   v throw   shift power   space combo   h all the moves   esc menu"
        : "you are watching:  j join in   r new fighters   b arena   o slow motion (" + fight.slowmo + ")   n sound   m music   p pause   esc menu";
      ctx.font = `${Math.round(S * 0.78)}px ${FONT}`;
      const wide = ctx.measureText(keys).width, fit = Math.min(1, (w - pad * 2) / wide);
      glow(keys, w / 2, h - S * 1.7, "rgba(170,235,255,0.75)", { align: "center", size: 0.78 * fit, bold: false, blur: 4, alpha: 1 - Math.min(1, fight.cinema * 2) });
    }
    if (app.paused && !app.help && !app.scores.open) call("PAUSED", touch ? "tap to go on" : "p: go on     esc: menu", "#ffffff", 0.8);
  }

  // --- the page around it: the menu, the moves, the buttons --------------------------------------
  const CSS = `
    #menu, #help { position: fixed; inset: 0; font: bold 15px ${FONT}; color: #d6f6ff; -webkit-user-select: none; user-select: none; }
    #menu[hidden], #help[hidden], #pad[hidden] { display: none; }
    #menu { display: flex; flex-direction: column; justify-content: space-between; align-items: center; pointer-events: none; padding: 3.2vh 2vw; box-sizing: border-box; background: linear-gradient(rgba(0,0,0,.62), transparent 30%, transparent 62%, rgba(0,0,0,.72)); }
    #menu h1 { margin: 0; font: bold clamp(26px, 7.4vh, 68px)/1 ${FONT}; letter-spacing: .16em; margin-right: -.16em; color: #fff; text-shadow: 0 0 12px #ff5aa5, 0 0 42px #ff2a8a, 0 0 90px #b0106a; text-align: center; }
    #menu h2 { margin: .7em 0 0; font-size: clamp(10px, 2vh, 15px); letter-spacing: .42em; margin-right: -.42em; color: #58e6ff; text-shadow: 0 0 12px #18b8e6; text-align: center; }
    #menu .who { display: flex; width: min(1150px, 96vw); justify-content: space-between; align-items: flex-end; }
    #menu .side { pointer-events: auto; width: min(340px, 38vw); text-align: center; }
    #menu .side small, #menu .place small { display: block; font-size: 11px; letter-spacing: .25em; opacity: .75; margin-bottom: .5em; }
    #menu .pick { display: flex; align-items: center; justify-content: space-between; border: 1.5px solid currentColor; border-radius: 10px; background: rgba(2,10,18,.7); box-shadow: 0 0 20px -4px currentColor, inset 0 0 18px -8px currentColor; }
    #menu .pick b { font-size: clamp(13px, 2.8vh, 21px); color: #fff; padding: .35em 0; white-space: nowrap; }
    #menu .pick b i { display: block; font: 11px ${FONT}; opacity: .75; margin-top: .25em; }
    #menu .a { color: #58e6ff; } #menu .b { color: #ff5aa5; } #menu .place { color: #7dffb2; pointer-events: auto; width: min(320px, 34vw); text-align: center; }
    #menu .place .pick b { font-size: clamp(11px, 2.1vh, 15px); }
    #menu button { pointer-events: auto; font: inherit; color: inherit; background: none; border: 0; padding: .7em .9em; cursor: pointer; touch-action: manipulation; }
    #menu button:hover { color: #fff; text-shadow: 0 0 10px currentColor; }
    #menu .go { display: flex; flex-wrap: wrap; align-items: center; gap: 14px; justify-content: center; margin-top: 2vh; }
    #menu .go button { border: 1.5px solid #7dffb2; color: #7dffb2; border-radius: 10px; background: rgba(2,14,10,.75); padding: .75em 1.5em; letter-spacing: .12em; }
    #menu .go button.main { background: #ffd35c; border-color: #ffd35c; color: #1a1000; box-shadow: 0 0 34px rgba(255,200,70,.65); font-size: 1.2em; }
    #menu .go button.main:hover { color: #000; text-shadow: none; background: #ffe9a8; }
    #menu .go button.climb { border-color: #ff5aa5; color: #ffd0e4; box-shadow: 0 0 24px -4px #ff5aa5; font-size: 1.2em; }
    #menu button:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
    #menu p { margin: 1.6vh 0 0; font-size: 11px; font-weight: normal; opacity: .72; text-align: center; }
    #help { background: rgba(0,6,12,.88); overflow: auto; display: flex; padding: 3vh 3vw; box-sizing: border-box; }
    #help > div { margin: auto; display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 1.6em 3em; width: min(1050px, 100%); }
    #help h3 { color: #ffd35c; margin: 0 0 .6em; font-size: 13px; letter-spacing: .18em; } #help dl { margin: 0; display: grid; grid-template-columns: 5.5em 1fr; gap: .3em 0; font-size: 13px; } #help dt { color: #58e6ff; } #help dd { margin: 0; font-weight: normal; }
    #pad { position: fixed; inset: 0; pointer-events: none; font: bold 11px ${FONT}; -webkit-user-select: none; user-select: none; }
    #pad button { pointer-events: auto; touch-action: none; position: absolute; width: 56px; height: 52px; padding: 0; font: inherit; color: #e6fbff; background: rgba(4,16,26,.5); border: 1.5px solid rgba(120,225,255,.55); border-radius: 13px; -webkit-tap-highlight-color: transparent; -webkit-touch-callout: none; }
    #pad button.down { background: rgba(120,225,255,.5); color: #001018; }
    #pad button.hot { border-color: #ffd35c; color: #ffd35c; box-shadow: 0 0 16px rgba(255,211,92,.8); }
    @media (max-height: 420px) { #menu p { display: none; } #menu .go { margin-top: 1vh; } #menu .go button { padding: .55em 1.1em; } }
    @media (max-width: 620px) { #menu .who { flex-wrap: wrap; justify-content: space-around; gap: 14px; } #menu .side { width: 44vw; } #menu .side .pick b { font-size: clamp(9px, 2.9vw, 16px); } #menu .side .pick button { padding: .7em .5em; } #menu .place { width: 92vw; order: 3; } #menu .go button { padding: .7em .9em; } }`;

  // [label, key, right, bottom] (px), on a phone
  const BUTTONS = [["PUNCH", "a", 134, 72], ["LOW P", "z", 134, 12], ["KICK", "s", 72, 72], ["LOW K", "x", 72, 12], ["ROUND", "w", 10, 72], ["THROW", "v", 10, 12],
    ["BLOCK", "d", 196, 12], ["WALL", "e", 196, 72], ["COMBO", " ", 10, 132]];
  const ARROWS = [["◀", "ArrowLeft", 12, 40], ["▶", "ArrowRight", 136, 40], ["▲", "ArrowUp", 74, 72], ["▼", "ArrowDown", 74, 12]];

  class FightApp {
    constructor(canvas, overlay, { sound = null, music = null, volume = 70 } = {}) {
      this.renderer = new FightRenderer(canvas);
      this.overlay = overlay; this.ctx = overlay.getContext("2d");
      const fight = this.fight = new SmoothFight(1.6, "fight");
      let was = {};
      try { was = JSON.parse(kept("mlo.fight")) || {}; } catch (e) { /* (nothing kept) */ }
      const art = (name) => ARTS[ART_NAMES.indexOf(name)];
      if (ARENA_NAMES.includes(was.arena) && was.arena !== "Training hall") fight.change_arena({ to: ARENA_NAMES.indexOf(was.arena) });
      if (SLOWMO_NAMES.includes(was.slowmo)) fight.slowmo = was.slowmo;
      fight.reset({ arts: [art(was.you) || art("Kung Fu"), art(was.them) || art("Samurai")] });
      this.sounds = new FightSounds({ on: sound ?? kept("mlo.sound") !== "off", music: music ?? kept("mlo.music") !== "off", volume });
      this.menu = true; this.paused = false; this.help = false; this.touch = false;
      this.held = new Map(); this.arrow = null; this.lag = [1, 1]; this.hurt = 0; this.t = 0; this.note = null; this.last = null;
      this.page();
      canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.sounds.rest(); setTimeout(() => location.reload(), 1500); });
    }

    say(text, seconds = 1.6) { this.note = [text, this.t + seconds]; }
    save() { const f = this.fight; if (!f.training) keep("mlo.fight", JSON.stringify({ you: f.arts[0].name, them: f.arts[1].name, arena: ARENA_NAMES[f.arena], slowmo: f.slowmo })); }

    // --- the menu
    page() {
      const style = document.createElement("style");
      style.textContent = CSS;
      document.head.append(style);
      const menu = this.menu_el = document.createElement("div");
      menu.id = "menu";
      const pick = (what, cls, title) => `<div class="${cls}"><small>${title}</small><div class="pick"><button data-do="${what}-" aria-label="previous">◀</button><b data-show="${what}"></b><button data-do="${what}+" aria-label="next">▶</button></div></div>`;
      menu.innerHTML = `<div><h1>THE FIGHT</h1><h2>MONA LISA OVERDRIVE</h2></div>
        <div><div class="who">${pick("you", "side a", "YOU")}${pick("arena", "place", "ARENA")}${pick("them", "side b", "AGAINST")}</div>
        <div class="go"><button data-do="train">TRAIN</button><button data-do="watch">WATCH</button><button class="main" data-do="fight">FIGHT</button><button class="climb" data-do="ladder">LADDER</button><button data-do="scores">SCORES</button></div>
        <p>← → you &nbsp; ↑ ↓ against &nbsp; b arena &nbsp; u U outfits &nbsp; enter fight &nbsp; l ladder &nbsp; c scores &nbsp; t train &nbsp; w watch &nbsp; h the moves &nbsp; n sound &nbsp; m music</p></div>`;
      menu.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { this.sounds.wake(); b.blur(); this.choose(b.dataset.do); } });
      const help = this.help_el = document.createElement("div");
      help.id = "help"; help.hidden = true;
      const list = (title, rows) => `<section><h3>${title}</h3><dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl></section>`;
      const NOTES = { basic: "ON YOUR FEET", arrows: "ARROW, THEN A BLOW", down: "CROUCHING", air: "IN THE AIR", floor: "KNOCKED DOWN", wall: "OFF THE WALL" };
      help.innerHTML = "<div>" + TRAINING_MOVES.map(([g, moves]) => list(NOTES[g] || g.toUpperCase(), moves.map(([k, v]) => [k.replace("spc", "space"), v]).concat(g === "basic" ? [["shift +", "Power blow"]] : g === "arrows" ? [["→ ←", "toward, away from them"]] : []))).join("") +
        list("THE REST", [["j", "Join in / only watch"], ["r", "New fighters"], ["1 2", "Next art, left / right"], ["u U", "Outfits"], ["b", "Arena"], ["o", "Slow motion"], ["n m", "Sound, music"], ["p", "Pause"], ["esc", "Menu"]]) + "</div>";
      help.addEventListener("click", () => this.show_help(false));
      const pad = this.pad = document.createElement("div");
      pad.id = "pad"; pad.hidden = true;
      const button = (label, key, css) => {
        const b = document.createElement("button");
        b.type = "button"; b.tabIndex = -1; b.textContent = label; Object.assign(b.style, css);
        b.addEventListener("pointerdown", (e) => { e.preventDefault(); b.classList.add("down"); this.sounds.wake(); this.down(key); });
        for (const up of ["pointerup", "pointercancel", "pointerleave"]) b.addEventListener(up, () => { b.classList.remove("down"); this.held.delete(key); });
        pad.append(b);
        return b;
      };
      for (const [l, k, r, b] of BUTTONS) { const el = button(l, k, { right: r + "px", bottom: b + "px" }); if (k === " ") this.combo = el; }
      for (const [l, k, x, b] of ARROWS) button(l, k, { left: x + "px", bottom: b + "px" });
      button("MENU", "Escape", { left: "12px", top: "76px", height: "32px" });
      document.body.append(menu, help, pad);
      const start = () => { this.touch = true; };
      if (window.matchMedia && matchMedia("(pointer: coarse)").matches) start();
      else window.addEventListener("touchstart", start, { once: true, passive: true });
      this.overlay.addEventListener("pointerdown", () => { this.sounds.wake(); if (this.paused) this.paused = false; });
      this.scores = new Board(this);
      this.show();
    }
    show() {
      const f = this.fight, set = (k, html) => { this.menu_el.querySelector(`[data-show="${k}"]`).innerHTML = html; };
      const name = (i) => `${f.arts[i].name.toUpperCase()}<i>${OUTFITS[f.arts[i].name][f.fighters[i].outfit].name}</i>`;
      set("you", name(0)); set("them", name(1)); set("arena", ARENA_NAMES[f.arena].toUpperCase());
      this.menu_el.hidden = !this.menu;
    }
    choose(what) {
      const f = this.fight, step = what.endsWith("-") ? -1 : 1;
      this.sounds.cue(/[-+]$/.test(what) ? "move" : "start");
      if (what.startsWith("you")) f.change_art(0, step);
      else if (what.startsWith("them")) f.change_art(1, step);
      else if (what.startsWith("arena")) f.change_arena({ step });
      else if (what === "scores") { this.scores.board(); return; }
      else { this.begin(what); return; }
      this.lag = [1, 1];
      this.save(); this.show();
    }
    begin(how) {
      const f = this.fight;
      this.menu = false; this.paused = false; this.held.clear();
      f.player = how === "watch" ? null : 0;
      f.chosen = true; f.wins = [0, 0]; f.round = 0;
      this.before = f.arena;
      if (how === "ladder") {
        this.ladder = f.ladder = new Ladder(f);
        this.scores.begin(this.ladder);
        f.start_round();
      } else if (how === "train") f.train({ on: true });
      else f.start_round();
      f.time_scale = 1; this.lag = [1, 1];
      this.show();
    }
    leave(sure = false) {
      const f = this.fight, l = this.ladder;
      if (l) {
        if (!sure && l.total > 0) { this.held.clear(); if (!this.scores.open) this.scores.end(l); return; }     // (what you have counts)
        this.ladder = f.ladder = null;
        f.arts = l.before.arts; f.outfits = l.before.outfits; f.change_arena({ to: l.before.arena });
      }
      if (f.training) { f.training = null; f.change_arena({ to: this.before }); }
      f.player = null; f.wins = [0, 0]; f.round = 0;
      f.start_round(); f.time_scale = 1;
      this.menu = true; this.paused = false; this.held.clear(); this.lag = [1, 1];
      this.show();
    }
    show_help(on) { this.help = on; this.help_el.hidden = !on; this.menu_el.style.visibility = on ? "hidden" : ""; if (!this.menu) this.paused = on; }

    // --- the keys
    key(e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key, f = this.fight;
      if (k === "Tab" || k === "Shift" || /^F\d/.test(k)) return;
      this.sounds.wake();
      if (this.menu && e.target.tagName === "BUTTON" && (k === "Enter" || k === " ")) return;
      e.preventDefault();
      if (k in PLAY_KEYS && e.repeat) return;
      this.down(k, f);
    }
    down(k) {
      const f = this.fight, low = k.length === 1 ? k.toLowerCase() : k;
      if (low === "n") { keep("mlo.sound", this.sounds.toggle() ? "on" : "off"); this.say("SOUND " + (this.sounds.on ? "ON" : "OFF")); return; }
      if (low === "m") { keep("mlo.music", this.sounds.toggle_music() ? "on" : "off"); this.say("MUSIC " + (this.sounds.music ? "ON" : "OFF")); return; }
      if (this.help) { if (k === "Escape" || low === "h") this.show_help(false); return; }
      if (low === "h" || k === "?") { this.show_help(true); return; }
      if (this.menu) {
        const what = { ArrowLeft: "you-", ArrowRight: "you+", ArrowUp: "them-", ArrowDown: "them+", b: "arena+", B: "arena-", Enter: "fight", " ": "fight", w: "watch", t: "train", l: "ladder", L: "ladder", c: "scores", C: "scores" }[k];
        if (what) this.choose(what);
        else if (low === "u") { f.dress_up(k === "u" ? 0 : 1); f.captions = []; this.show(); }
        return;
      }
      if (k === "Escape") { this.leave(); return; }
      if (low === "p") { this.paused = !this.paused; this.held.clear(); if (this.paused) this.sounds.rest(); return; }
      if (this.paused) return;
      if (f.player != null && k in PLAY_KEYS) {
        const name = PLAY_KEYS[k], now = performance.now();
        if (HELD.includes(name)) this.held.set(k, name);
        let arrow = null;
        if (name === "left" || name === "right") this.arrow = [name, now];
        else if ((name.includes("punch") || name.includes("kick") || name === "wallrun") && this.arrow && now - this.arrow[1] < ARROW_WINDOW) { arrow = this.arrow[0]; this.arrow = null; }
        f.command(name, { arrow });
        return;
      }
      if (this.ladder && !["o", "u"].includes(low)) return;          // (the ladder chooses)
      if (low === "j" && !f.training) { f.join(); this.held.clear(); }
      else if (low === "r" && !f.training) { f.reset(); f.chosen = true; this.lag = [1, 1]; this.save(); }
      else if (low === "t") { if (f.training) this.leave(); else this.begin("train"); }
      else if (low === "g" && f.training) f.next_dummy({ step: k === "G" ? -1 : 1 });
      else if (low === "k" && f.training) f.restart();
      else if (low === "b" && !f.training) { f.change_arena({ step: k === "B" ? -1 : 1 }); this.say(ARENA_NAMES[f.arena].toUpperCase()); this.save(); }
      else if (low === "o") { f.slowmo = SLOWMO_NAMES[py.mod(SLOWMO_NAMES.indexOf(f.slowmo) + (k === "O" ? -1 : 1), SLOWMO_NAMES.length)]; this.say("SLOW MOTION: " + f.slowmo.toUpperCase()); this.save(); }
      else if (low === "u") f.dress_up(k === "u" ? 0 : 1);
      else if (k === "1" || k === "!") f.change_art(0, k === "1" ? 1 : -1);
      else if (k === "2" || k === "@") f.change_art(1, k === "2" ? 1 : -1);
    }
    // A key held down goes on working: step after step, the guard kept up.
    hold() {
      const f = this.fight;
      if (f.player == null || !this.held.size) return;
      const me = f.fighters[f.player];
      if (me.orders.length || me.plan.length > 1) return;
      const names = [...this.held.values()], name = names[names.length - 1];
      if (name === "left" || name === "right") this.arrow = [name, performance.now()];
      f.command(name);
    }

    // --- one picture
    step(dt) {
      const f = this.fight;
      f.width = Math.max(1.25, Math.min(2.0, this.overlay.clientWidth / Math.max(1, this.overlay.clientHeight)));
      if (this.menu) f.intro = 3;                              // (they wait for you)
      else this.hold();
      const hp = f.fighters.map((m) => m.hp);
      for (let h = dt * RATE; h > 1e-6; h -= 0.5) f.advance(Math.min(0.5, h));
      const l = this.ladder;
      if (l) {
        l.step(dt);
        if (l.said) { this.say(l.said, 3); l.said = null; }
        if (l.lost && f.over < 14 && !this.scores.open) this.scores.end(l);
      }
      if (f.player != null && f.fighters[0].hp < hp[0] && f.round === (this.round ?? f.round)) this.hurt = Math.min(1, this.hurt + (hp[0] - f.fighters[0].hp) / 14);
      this.round = f.round;
      this.hurt = Math.max(0, this.hurt - dt * 2.2);
      f.fighters.forEach((m, i) => { const now = m.hp / HEALTH; this.lag[i] = now > this.lag[i] ? now : f.freeze > 0 || f.slow > 0 ? this.lag[i] : Math.max(now, this.lag[i] - dt * 0.45); });
    }
    frame(now) {
      const dt = this.last == null ? 0 : Math.min(0.1, (now - this.last) / 1000), f = this.fight;
      this.last = now; this.t += dt;
      if (this.scores.open && !this.menu) this.sounds.hear([], { quiet: true, fight: f });        // (the fight waits)
      else if (!this.paused && dt > 0) {
        this.step(dt);
        const noises = f.noises.splice(0);
        if (noises.some(([n]) => n === "thunder")) this.renderer.strike();
        this.sounds.hear(noises, { slow: Math.min(1, (1 - f.time_scale) * 0.9), fighting: !this.menu, quiet: this.menu || f.over > 0, fight: f, hot: f.fighters.some((m) => m.rushing || m.hp < 30) });
      }
      this.picture(dt);
    }
    picture(dt) {
      this.pace(dt);
      this.renderer.draw(this.fight, { dt, menu: this.menu, hurt: this.hurt * 0.5, paused: this.paused });
      const r = Math.min(2, window.devicePixelRatio || 1), o = this.overlay, w = o.clientWidth, h = o.clientHeight;
      if (o.width !== Math.round(w * r) || o.height !== Math.round(h * r)) { o.width = Math.round(w * r); o.height = Math.round(h * r); }
      this.ctx.setTransform(r, 0, 0, r, 0, 0);
      hud(this.ctx, this, w, h);
      this.pad.hidden = !this.touch || this.menu || this.scores.open;
      if (this.combo) this.combo.classList.toggle("hot", this.fight.fighters[0].focus >= 1);
    }
    // Less sharp, where it cannot keep up.
    pace(dt) {
      const r = this.renderer;
      if (r.sharpness == null) {
        r.sharpness = this.touch ? 1.5 : 2;
        if (this.touch) { r.post.samples = 2; r.post.w = 0; }
        this.sum = this.n = 0;
      }
      if (!(dt > 0)) return;
      this.sum += dt; this.n++;
      if (this.n < 45) return;
      if (this.sum / this.n > 0.027 && r.sharpness > 0.75) r.sharpness = Math.max(0.75, Math.min(r.sharpness, window.devicePixelRatio || 1) * 0.8);
      this.sum = this.n = 0;
    }

    run() {
      window.addEventListener("keydown", (e) => this.key(e));
      window.addEventListener("keyup", (e) => { for (const k of [e.key, e.key.toLowerCase(), e.key.toUpperCase()]) this.held.delete(k); });
      window.addEventListener("blur", () => { this.held.clear(); if (!this.menu && this.fight.player != null) this.paused = true; });
      document.addEventListener("visibilitychange", () => { if (document.hidden) this.sounds.rest(); else if (!this.paused && this.sounds.ctx) this.sounds.wake(); });
      window.addEventListener("dragover", (e) => e.preventDefault());
      window.addEventListener("drop", (e) => { e.preventDefault(); const file = e.dataTransfer.files[0]; if (file) this.sounds.find_track([URL.createObjectURL(file)], () => this.say("YOUR MUSIC")); });
      const loop = (t) => { requestAnimationFrame(loop); try { this.frame(t); } catch (err) { console.error(err); } };
      requestAnimationFrame(loop);
    }
  }

  MR.fightapp = { FightApp, FightSounds, hud };
})();

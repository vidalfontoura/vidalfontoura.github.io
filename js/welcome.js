"use strict";
// For those who come by a friend's link (?beat=12400&by=LUC&on=hard): the score to beat. And for
// anybody's first ride: three short hints, each when it is of use.
(function () {
  const app = window.app;
  if (!app) return;
  const kept = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const keep = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* (private mode) */ } };
  const stat = (name, data) => { try { if (window.umami) window.umami.track(name, data); } catch (e) { /* (only stats) */ } };
  const touch = () => !!(app.touch && app.touch.on);
  const el = (id) => { const e = document.createElement("div"); e.id = id; e.hidden = true; document.body.append(e); return e; };
  const style = document.createElement("style");
  style.textContent = `
    #rival, #hint { position: fixed; pointer-events: none; font: bold 13px Menlo, Consolas, monospace; white-space: pre-line; }
    #rival[hidden], #hint[hidden] { display: none; }
    #rival { left: 50%; top: 38px; transform: translateX(-50%); color: #ffd35c; text-shadow: 0 0 10px rgba(255,170,40,.7); text-align: center; }
    #rival.won { color: #7dffb2; }
    #hint { left: 50%; bottom: 64px; transform: translateX(-50%); padding: .7em 1.2em; border: 2px solid #ffd35c; border-radius: 12px; background: rgba(10,8,0,.78); color: #fff; font-size: 17px; line-height: 1.4; text-align: center; }
    .by-touch #rival { top: 8px; font-size: 11px; }
    .by-touch #hint { left: 14px; bottom: 126px; transform: none; font-size: 14px; max-width: 42%; text-align: left; }`;
  document.head.append(style);

  // --- a friend's score -------------------------------------------------------------
  const q = new URLSearchParams(location.search), beat = Number(q.get("beat"));
  const rival = Number.isInteger(beat) && beat > 0 && beat <= 1e6 ? { score: beat, by: /^[A-Z0-9]{3}$/.test(q.get("by") || "") ? q.get("by") : "YOUR FRIEND" } : null;
  const board = el("rival");
  if (rival) {
    const on = q.get("on");
    if (MR.chase.DIFFICULTIES.includes(on) && on !== app.difficulty) { app.difficulty = on; app.restart(); }      // (the same ride as theirs; not kept as a setting)
    rival.on = app.difficulty;
    setTimeout(() => stat("came by a friend's link", { beat: rival.score, difficulty: rival.on }), 3000);
  }

  // --- the first ride ----------------------------------------------------------------
  let steered = 0, flown = false, slowed = false;
  const command = MR.chase.Chase.prototype.command;
  MR.chase.Chase.prototype.command = function (name) {
    if (name === "left" || name === "right") steered++;
    return command.call(this, name);
  };
  const key = (id, own) => (MR.controls ? MR.controls.name(id) : own);
  const near = (g, f, d) => g.vehicles.some((v) => f(v) && !v.passed && !v.wrecked && v.y - v.h / 2 - g.y > 2 && v.y - v.h / 2 - g.y < d);
  const HINTS = [
    { name: "steer", when: () => true, done: () => steered >= 3 || (app.touch && app.touch.held) || (app.touch && app.touch.tilt),
      text: () => (touch() ? (app.touch.arrows ? "HOLD ◀ OR ▶ TO STEER,\nSLIDE UP OR DOWN FOR SPEED" : "DRAG YOUR THUMB SIDEWAYS TO STEER") : `${key("left", "←")}  ${key("right", "→")}  TO STEER`) },
    { name: "ramp", when: (g) => g.dir > 0 && near(g, (v) => v.ramp || ["lift", "leap", "ramp"].includes(v.kind), 34), done: () => flown,
      text: () => "A GLOWING RAMP AHEAD:\nRIDE STRAIGHT UP IT!" },
    { name: "slow", when: (g) => g.focus > 0.15 && g.vehicles.some((v) => MR.chase.HUNTERS.includes(v.kind) && !v.wrecked && Math.abs(v.y - g.y) < 12), done: () => slowed,
      text: () => (touch() ? "CHASED? TAP FIRE!\nTAP SLOW FIRST TO FIRE FASTER" : `CHASED? ${key("fire", "F")} TO FIRE!\n${key("focus", "SPACE")} FIRST TO FIRE FASTER`) },
  ];
  const LONG = 6;                           // seconds a hint stays, at most
  const left = kept("mlo.helped") || kept("mlo.initials") || app.rides >= 3 ? [] : HINTS.slice();
  const hint = el("hint");
  let now = null, shown = 0, rest = 1.2, last = performance.now(), beaten = null;

  setInterval(() => {
    const t = performance.now(), dt = Math.min(0.5, (t - last) / 1000), g = app.game;
    last = t;
    document.documentElement.classList.toggle("by-touch", touch());
    const covered = app.held || app.lost || !(document.getElementById("scores") || { hidden: true }).hidden;
    if (rival) {
      const won = g.score > rival.score && g.difficulty === rival.on;
      board.hidden = !!covered || g.difficulty !== rival.on;
      board.classList.toggle("won", won);
      const text = won ? `YOU BEAT ${rival.by}!` : `BEAT ${rival.by}: ${rival.score.toLocaleString("en")}` + (g.score > 0 ? `  (${(rival.score - g.score).toLocaleString("en")} to go)` : "");
      if (board.textContent !== text) board.textContent = text;
      if (won && beaten !== g) { beaten = g; g.say(`YOU BEAT ${rival.by}!`, { seconds: 2.5 }); stat("friend beaten", { score: rival.score, difficulty: rival.on }); }
    }
    if (!left.length && !now) return;
    const riding = g.state === "ride" && !g.carried && !app.paused && !covered;
    if (g.state === "ride" && !g.carried) { if (g.air > 0 && g.off_at != null && g.t - g.off_at > 1.5) flown = true; if (g.slowing || g.shots.length) slowed = true; }
    if (!riding) { hint.hidden = true; return; }
    if (now) {
      shown += dt;
      hint.hidden = false;
      if (shown > LONG || (shown > 1 && now.done())) { hint.hidden = true; now = null; rest = 1.5; if (!left.length) keep("mlo.helped", "yes"); }
      return;
    }
    rest -= dt;
    if (rest > 0) return;
    const i = left.findIndex((h) => h.done() || h.when(g));
    if (i < 0) return;
    const [h] = left.splice(i, 1);
    if (h.done()) { if (!left.length) keep("mlo.helped", "yes"); return; }        // (found out already)
    now = h; shown = 0; hint.textContent = h.text(); hint.hidden = false;
    stat("hint shown", { hint: h.name });
  }, 100);
})();
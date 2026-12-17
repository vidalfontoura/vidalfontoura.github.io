"use strict";
// Which key does what, as the player likes it: a page of all the commands, each with room for two keys.
// The game itself only knows its own keys (the first ones below); translate() turns what was pressed into those.
(function () {
  // [name, what the page calls it, the game's own key for it, the keys it starts with]
  const ACTIONS = [
    ["left", "STEER LEFT", "ArrowLeft", ["ArrowLeft", "a"]], ["right", "STEER RIGHT", "ArrowRight", ["ArrowRight", "d"]],
    ["faster", "FASTER", "ArrowUp", ["ArrowUp", "w"]], ["slower", "SLOWER", "ArrowDown", ["ArrowDown", "s"]],
    ["focus", "SLOW MOTION", " ", [" "]], ["fire", "FIRE", "f", ["f"]],
    ["kick_left", "KICK LEFT", "z", ["z"]], ["kick_right", "KICK RIGHT", "x", ["x"]],
    ["bomb", "BOMB", "b", ["b"]], ["oil", "OIL", "o", ["o"]], ["emp", "EMP", "e", ["e"]], ["turn", "U-TURN", "u", ["u"]],
    ["pause", "PAUSE", "p", ["p"]], ["view", "VIEW", "v", ["v"]], ["restart", "RIDE AGAIN", "r", ["r"]],
    ["level", "DIFFICULTY", "l", ["l"]], ["sound", "SOUND", "n", ["n"]], ["music", "MUSIC", "m", ["m"]],
  ];
  const SLOTS = 2, STORE = "mlo.keys";
  // (these two open pages between rides, so they cannot be given to anything else)
  const TAKEN = { c: "C OPENS THIS PAGE", t: "T OPENS THE SCORES" };
  const norm = (k) => (typeof k === "string" && k.length === 1 ? k.toLowerCase() : k);
  const refused = (k) => TAKEN[k] || (typeof k !== "string" || !k || /^(F\d+|Control|Alt|AltGraph|Meta|OS|CapsLock|Dead|Process|Unidentified|ContextMenu)$/.test(k) ? "NOT THAT KEY" : null);

  class Keys {
    constructor(kept = null) { this.reset(); if (kept) this.load(kept); }
    reset() { this.of = Object.fromEntries(ACTIONS.map(([id, , , keys]) => [id, Array.from({ length: SLOTS }, (_, i) => keys[i] || null)])); }
    // (from text written down earlier; whatever makes no sense is left out)
    load(text) {
      let was;
      try { was = JSON.parse(text); } catch (e) { return; }
      if (!was || typeof was !== "object") return;
      const seen = new Set();
      for (const [id] of ACTIONS) {
        if (!Array.isArray(was[id])) continue;
        this.of[id] = Array.from({ length: SLOTS }, (_, i) => { const k = norm(was[id][i]); if (k == null || refused(k) || seen.has(k)) return null; seen.add(k); return k; });
      }
      // (an action it did not mention keeps its first keys, unless they are in use)
      for (const [id] of ACTIONS) if (!Array.isArray(was[id])) this.of[id] = this.of[id].map((k) => (k && seen.has(k) ? null : k));
    }
    save() { return JSON.stringify(this.of); }
    action(key) { const k = norm(key); return (ACTIONS.find(([id]) => this.of[id].includes(k)) || [null])[0]; }
    // The game's own key for the one pressed; null if that key now does nothing.
    translate(key) {
      const id = this.action(key);
      if (id) return ACTIONS.find(([a]) => a === id)[2];
      const k = norm(key);
      return ACTIONS.some(([, , own, keys]) => own === k || keys.includes(k)) ? null : key;
    }
    // Give an action a key (null: take the one it has away). Whatever had that key loses it: returns its name.
    set(id, slot, key) {
      const k = norm(key), lost = k == null ? null : this.action(k);
      if (lost) this.of[lost] = this.of[lost].map((o) => (o === k ? null : o));
      this.of[id][slot] = k ?? null;
      return lost && lost !== id ? lost : null;
    }
    name(id) { return pretty(this.of[id].find(Boolean)); }
  }
  const SIGNS = { ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓", " ": "SPACE", Escape: "ESC", Backspace: "BKSP", Delete: "DEL", PageUp: "PGUP", PageDown: "PGDN" };
  const pretty = (k) => (k == null ? "—" : SIGNS[k] || k.toUpperCase());

  const kept = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const keep = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* (private mode) */ } };
  const keys = new Keys(typeof localStorage === "undefined" ? null : kept(STORE));
  const name = (id) => keys.name(id);
  // The messages name the keys the game starts with: put in the player's own.
  const words = (text) => [["↑ TO RIDE OFF", () => `${name("faster")} TO RIDE OFF`], [": z / x TO KICK!", () => `: ${name("kick_left")} / ${name("kick_right")} TO KICK!`], ["(SPACE)", () => `(${name("focus")})`]]
    .reduce((s, [a, b]) => s.replace(a, b), text);
  // The line of keys along the bottom of the picture.
  const line = ({ sound, alone }) => {
    const n = (id) => name(id).toLowerCase();
    return `${n("left")} ${n("right")} lanes   ${n("faster")} ${n("slower")} speed   ramps: hit them straight   ${n("kick_left")} ${n("kick_right")} kick   ${n("focus")} slow motion   ${n("fire")} fire (in slow motion)   ` +
      `${n("bomb")} bomb   ${n("oil")} oil   ${n("emp")} EMP   ${n("turn")} turn round   ${n("view")} view   ${n("level")} difficulty   ${n("sound")} sound${sound ? " (on)" : ""}   ${n("music")} music   ${n("pause")} pause${alone ? "" : "   q the fight"}`;
  };

  // --- the page ---------------------------------------------------------------------------------------
  const CSS = `
    #controls { position: fixed; inset: 0; z-index: 6; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: .8em; background: rgba(0,6,4,.92); color: #d6ffe6;
      font: bold clamp(11px, 2.1vh, 17px)/1.35 Menlo, Consolas, monospace; -webkit-user-select: none; user-select: none; }
    #controls[hidden], #controls-open[hidden] { display: none; }
    #controls h2 { margin: 0; font-size: 1.5em; color: #fff; text-shadow: 0 0 14px #3dff9a; }
    #controls .all { display: grid; grid-template-rows: repeat(9, auto); grid-auto-flow: column; gap: .4em 3em; }
    #controls .one { display: grid; grid-template-columns: 9em 5.6em 5.6em; gap: .5em; align-items: center; }
    #controls button, #controls-open { font: inherit; color: #d6ffe6; background: rgba(5,20,16,.7); border: 1.5px solid rgba(125,255,178,.55); border-radius: .5em; padding: .35em .6em; cursor: pointer; }
    #controls button:hover { border-color: #fff; }
    #controls .none button { border-color: #ff7d8d; color: #ff7d8d; }
    #controls button.wait { background: #ffd35c; border-color: #ffd35c; color: #1a1200; }
    #controls button.go { border-color: #ffd35c; color: #ffd35c; padding: .5em 1.2em; }
    #controls .say { min-height: 1.4em; color: #ffd35c; }
    #controls .row { display: flex; gap: .8em; }
    #controls-open { position: fixed; right: 12px; top: 250px; font: bold 12px Menlo, Consolas, monospace; padding: .7em 1em; }`;

  function page(app) {
    const el = (tag, cls, ...inside) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...inside); return e; };
    const button = (label, cls, f) => { const b = el("button", cls, label); b.type = "button"; b.tabIndex = -1; b.addEventListener("click", () => { b.blur(); f(b); }); return b; };
    document.head.append(el("style", "", CSS));
    const panel = el("div"), opener = button("CONTROLS (C)", "", () => open()), say = el("div", "say");
    panel.id = "controls"; panel.hidden = true; opener.id = "controls-open"; opener.hidden = true;
    let waiting = null, was_paused = false, changed = false;      // waiting: [action, slot] for its new key
    const label = (id) => ACTIONS.find(([a]) => a === id)[1];
    const tell = (text = "CLICK A KEY TO CHANGE IT") => { say.textContent = text; };
    function draw() {
      const all = el("div", "all", ...ACTIONS.map(([id, text]) => el("div", keys.of[id].some(Boolean) ? "one" : "one none", el("span", "", text), ...keys.of[id].map((k, i) => {
        const on = waiting && waiting[0] === id && waiting[1] === i;
        return button(on ? "PRESS ..." : pretty(k), on ? "wait" : "", () => { waiting = on ? null : [id, i]; tell(on ? undefined : `PRESS THE KEY FOR ${text}   (DEL: NONE, ESC: LEAVE IT)`); draw(); });
      }))));
      panel.replaceChildren(el("h2", "", "CONTROLS"), all, say, el("div", "row", button("AS THEY WERE", "", () => { keys.reset(); keep(STORE, null); waiting = null; tell("ALL KEYS ARE AS THEY WERE AT FIRST"); draw(); }), button("DONE", "go", close)));
    }
    function open() {
      if (!panel.hidden) return;
      was_paused = app.paused; app.paused = true; app.sounds.rest();
      waiting = null; changed = false; tell(); draw(); panel.hidden = false; opener.hidden = true;
    }
    function close() {
      panel.hidden = true; waiting = null;
      app.paused = was_paused; app.last = null;
      if (!app.paused) app.sounds.wake();
      if (changed) try { if (window.umami) window.umami.track("keys changed"); } catch (e) { /* (only stats) */ }
    }
    const scores_up = () => { const s = document.getElementById("scores"); return !!s && !s.hidden; };
    // (when there is time for it: before a ride, after one, or paused; a phone has no keys to change)
    const idle = () => { const g = app.game; return !(app.touch && app.touch.on) && !app.held && !scores_up() && (app.paused || g.carried || g.state !== "ride"); };
    window.addEventListener("keydown", (e) => {
      if (panel.hidden) {
        if (norm(e.key) === "c" && !e.ctrlKey && !e.metaKey && !e.altKey && idle()) { e.preventDefault(); e.stopImmediatePropagation(); open(); }
        return;
      }
      e.stopImmediatePropagation();
      if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.key)) return;
      e.preventDefault();
      if (e.repeat) return;
      const k = norm(e.key);
      if (!waiting) { if (k === "Escape" || k === "c" || k === "Enter") close(); return; }
      if (k === "Escape") { waiting = null; tell(); draw(); return; }
      const no = k === "Delete" ? null : refused(k);
      if (no) { tell(no); return; }
      const [id, slot] = waiting, lost = keys.set(id, slot, k === "Delete" ? null : k);
      waiting = null; changed = true; keep(STORE, keys.save());
      tell(lost ? `${pretty(k)} NOW DOES ${label(id)}, NOT ${label(lost)}` + (keys.of[lost].some(Boolean) ? "" : ": GIVE THAT ANOTHER KEY") : k === "Delete" ? `ONE KEY LESS FOR ${label(id)}` : `${pretty(k)} NOW DOES ${label(id)}`);
      draw();
    }, true);
    setInterval(() => { const hide = !panel.hidden || !idle(); if (opener.hidden !== hide) opener.hidden = hide; }, 200);
    document.body.append(opener, panel);
    return { open, close, panel };
  }

  MR.controls = { ACTIONS, Keys, keys, name, words, line, pretty, page };
})();

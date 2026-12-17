"use strict";
// The leaderboard: three initials after a ride, and the best twenty. It watches the game from outside;
// where the scores live is in <html data-scores="...">, and without that, or if it does not answer,
// the game is as it was.
(function () {
  const API = document.documentElement.dataset.scores;
  if (!API) return;
  const VERSION = "1", LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  const PERIODS = [["day", "TODAY"], ["week", "WEEK"], ["all", "ALL TIME"]], LEVELS = [["easy", "EASY"], ["normal", "NORMAL"], ["hard", "HARD"]];
  const kept = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const keep = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* (private mode) */ } };
  const uuid = () => {
    if (crypto.randomUUID) return crypto.randomUUID();
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    return [...b].map((v, i) => ([4, 6, 8, 10].includes(i) ? "-" : "") + v.toString(16).padStart(2, "0")).join("");
  };
  let player = kept("mlo.player");
  if (!player) keep("mlo.player", (player = uuid()));
  const stat = (name, data) => { try { if (window.umami) window.umami.track(name, data); } catch (e) { /* (only stats) */ } };

  async function ask(path, data) {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 8000);
    try {
      const r = await fetch(API + path, data ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ player, ...data }), signal: stop.signal } : { signal: stop.signal });
      const b = await r.json();
      if (!r.ok) throw Object.assign(new Error(b.error || "refused"), { status: r.status });
      return b;
    } finally { clearTimeout(timer); }
  }

  const CSS = `
    #scores { position: fixed; inset: 0; z-index: 5; display: flex; align-items: center; justify-content: center; background: rgba(0,6,4,.88); touch-action: none;
      font: bold clamp(11px, calc(var(--high, 1vh) * 3.9), 18px)/1.5 Menlo, Consolas, monospace; color: #d6ffe6; -webkit-user-select: none; user-select: none; }
    #scores[hidden], #scores-open[hidden], #to-fight[hidden] { display: none; }
    #scores button, #scores-open { font: inherit; color: #d6ffe6; background: rgba(5,20,16,.6); border: 1.5px solid rgba(125,255,178,.55); border-radius: .6em; padding: .35em .8em;
      cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
    #scores button.on { background: #7dffb2; color: #00180c; }
    #scores button.go { border-color: #ffd35c; color: #ffd35c; }
    #scores h2 { margin: 0; font-size: 1.35em; color: #fff; text-shadow: 0 0 14px #3dff9a; }
    #scores small { font-weight: normal; font-size: .78em; color: #9fdcb9; }
    #scores .row { display: flex; gap: .5em; flex-wrap: wrap; }
    #scores .enter { text-align: center; display: flex; flex-direction: column; align-items: center; gap: .7em; padding: 1em; }
    #scores .enter .row { justify-content: center; }
    #scores .slot { display: flex; flex-direction: column; align-items: center; gap: .1em; }
    #scores .slot b { font-size: 3em; line-height: 1.15; width: 1.3em; border-bottom: 3px solid rgba(125,255,178,.4); color: #fff; }
    #scores .slot.on b { border-color: #ffd35c; color: #ffd35c; text-shadow: 0 0 16px rgba(255,211,92,.8); }
    #scores .slot button { width: 4em; }
    #scores .bad { color: #ff7d8d; min-height: 1.5em; }
    #scores .board { display: flex; gap: 2.2em; align-items: center; padding: 1em; }
    #scores .side { display: flex; flex-direction: column; gap: .8em; max-width: 17em; }
    #scores .list { max-height: calc(var(--high, 1vh) * 88); overflow-y: auto; touch-action: pan-y; overscroll-behavior: contain; scrollbar-color: #2c8a5c transparent; }
    #scores table { border-collapse: collapse; min-width: 19em; }
    #scores td { padding: 0 .6em; white-space: pre; }
    #scores td:nth-child(1), #scores td:nth-child(4) { text-align: right; }
    #scores tr.me { color: #ffd35c; background: rgba(255,211,92,.12); }
    #today { position: fixed; left: 12px; top: 158px; font: bold 12px/1.55 Menlo, Consolas, monospace; color: #d6ffe6; background: rgba(5,20,16,.6); border: 1.5px solid rgba(125,255,178,.55); border-radius: .6em; padding: .5em .9em; text-align: left; cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
    #today[hidden] { display: none; }
    #today b { display: block; color: #ffd35c; }
    #today td { padding: 0 .7em 0 0; white-space: pre; } #today td:last-child { padding: 0; text-align: right; } #today table { border-collapse: collapse; } #today tr.me { color: #ffd35c; }
    #scores-open { position: fixed; right: 12px; top: 158px; font: bold 12px Menlo, Consolas, monospace; padding: .7em 1em; }
    #to-fight { position: fixed; right: 12px; top: 204px; font: bold 12px Menlo, Consolas, monospace; padding: .7em 1em; text-decoration: none; color: #ffd0e4; background: rgba(24,4,16,.6); border: 1.5px solid rgba(255,90,165,.75); border-radius: .6em; }
    #to-fight:hover, #to-fight:focus-visible { color: #fff; box-shadow: 0 0 16px rgba(255,90,165,.7); }`;
  const el = (tag, cls, ...inside) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...inside); return e; };
  const button = (label, cls, f) => { const b = el("button", cls, label); b.type = "button"; b.tabIndex = -1; b.addEventListener("click", f); return b; };
  const flag = (c) => (c ? String.fromCodePoint(...[...c].map((l) => 0x1f1a5 + l.charCodeAt(0))) : "  ");

  document.head.append(el("style", "", CSS));
  const panel = el("div"), opener = button("SCORES", "", () => open_board());
  panel.id = "scores"; panel.hidden = true;
  opener.id = "scores-open"; opener.hidden = true;
  const fight = document.createElement("a");                     // (the other game: fight.html)
  fight.id = "to-fight"; fight.href = "fight.html"; fight.textContent = "THE FIGHT"; fight.hidden = true;
  fight.addEventListener("click", () => { try { if (window.umami) window.umami.track("to the fight"); } catch (e) { /* (only stats) */ } });
  const today = button("", "", () => open_board(window.app.difficulty, "day"));      // (the best of the day, there to see before a ride)
  today.id = "today"; today.hidden = true;
  document.body.append(opener, fight, today, panel);
  let today_of = null, today_at = -1e9;
  function tell_today() {
    const d = window.app.difficulty, now = performance.now();
    if (today_of === d && now - today_at < 120e3) return;
    if (today_of !== d) today.replaceChildren();
    today_of = d; today_at = now;
    ask(`/board?difficulty=${d}&period=day&player=${player}`).then(({ rows }) => {
      if (today_of !== d) return;
      const table = el("table"); table.append(...rows.slice(0, 5).map((r) => el("tr", r.me ? "me" : "", ...[`${r.rank}`, r.initials, r.score.toLocaleString("en")].map((x) => el("td", "", x)))));
      today.replaceChildren(el("b", "", `TODAY'S BEST (${d.toUpperCase()})`), rows.length ? table : "Nobody yet. Be the first!");
    }).catch(() => { /* (no answer: nothing to show) */ });
  }

  let keys = null, opened = 0, was_paused = null;
  const over = () => ["wipeout", "delivered"].includes(window.app.game.state);
  function show(inside, on_key) {
    if (panel.hidden) {
      opened = performance.now();
      const app = window.app;
      was_paused = app.paused;
      if (!over()) { app.paused = true; app.sounds.rest(); }            // (the carrier waits)
    }
    panel.replaceChildren(inside);
    panel.hidden = false; keys = on_key;
  }
  function close() {
    if (panel.hidden) return;
    panel.hidden = true; keys = null;
    const app = window.app;
    if (over()) { app.restart(); return; }
    app.paused = was_paused;
    app.last = null;
    if (!app.paused) app.sounds.wake();
  }
  // (before the game hears them; and not the keys still being hit as a ride ends)
  window.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!panel.hidden) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (!e.repeat && performance.now() - opened > 700 && keys) keys(e.key);
    } else if (e.key.toLowerCase() === "t" && !opener.hidden) { e.preventDefault(); e.stopImmediatePropagation(); open_board(); }
  }, true);

  // --- telling friends ----------------------------------------------------------------
  let result = null;                         // the ride just ended: { score, difficulty, by }
  async function share(b) {
    const { score, difficulty, by } = result;
    const url = `${location.origin}${location.pathname}?beat=${score}${by ? `&by=${by}` : ""}&on=${difficulty}`;
    const text = `I made ${score.toLocaleString("en")} points in Mona Lisa Overdrive (${difficulty}). Beat me!`;
    const said = (t) => { b.textContent = t; setTimeout(() => { b.textContent = "SHARE"; }, 1800); };
    try {
      if (navigator.share && window.matchMedia("(pointer: coarse)").matches) { await navigator.share({ title: document.title, text, url }); stat("shared", { how: "phone", score, difficulty }); }
      else { await navigator.clipboard.writeText(`${text} ${url}`); said("LINK COPIED"); stat("shared", { how: "copied", score, difficulty }); }
    } catch (e) { if (e.name !== "AbortError") said("NOT POSSIBLE HERE"); }       // (AbortError: they thought better of it)
  }

  // --- three initials ---------------------------------------------------------------
  function enter(ride, score, ranks, difficulty) {
    const name = [...(/^[A-Z0-9]{3}$/.test(kept("mlo.initials") || "") ? kept("mlo.initials") : "AAA")];
    let at = 0, busy = false;
    const slots = name.map((_, i) => {
      const b = el("b");
      b.addEventListener("click", () => { at = i; draw(); });
      return el("div", "slot", button("▲", "", () => turn(i, 1)), b, button("▼", "", () => turn(i, -1)));
    });
    const bad = el("div", "bad");
    const draw = () => slots.forEach((s, i) => { s.children[1].textContent = name[i]; s.classList.toggle("on", i === at); });
    const turn = (i, d) => { at = i; name[i] = LETTERS[(LETTERS.indexOf(name[i]) + d + LETTERS.length) % LETTERS.length]; draw(); };
    const save = async () => {
      if (busy) return;
      busy = true; bad.textContent = "saving ...";
      try {
        await ask(`/rides/${ride}/name`, { initials: name.join("") });
        keep("mlo.initials", name.join("")); saved_one();
        if (result) result.by = name.join("");
        stat("score saved", { score, difficulty, rank_today: ranks.day, rank_all_time: ranks.all });
        open_board(difficulty, ranks.day <= 20 ? "day" : "all");
      } catch (e) { bad.textContent = e.status ? e.message.toUpperCase() : "NO ANSWER: TRY AGAIN"; }
      busy = false;
    };
    const skip = () => open_board(difficulty);
    draw();
    show(el("div", "enter", el("h2", "", `${score.toLocaleString("en")} POINTS`),
            el("div", "", `#${ranks.day} TODAY   #${ranks.week} THIS WEEK   #${ranks.all} ALL TIME   (${difficulty.toUpperCase()})`),
            el("div", "row", ...slots), bad, el("div", "row", button("SAVE", "go", save), button("SKIP", "", skip)),
            el("small", "", "Your initials, score and country will be public.")),
      (k) => {
        const u = k.toUpperCase();
        if (k === "Enter") save();
        else if (k === "Escape") skip();
        else if (k === "ArrowLeft" || k === "Backspace") { at = Math.max(0, at - 1); draw(); }
        else if (k === "ArrowRight") { at = Math.min(2, at + 1); draw(); }
        else if (k === "ArrowUp" || k === "ArrowDown") turn(at, k === "ArrowUp" ? 1 : -1);
        else if (u.length === 1 && LETTERS.includes(u)) { name[at] = u; at = Math.min(2, at + 1); draw(); }
      });
  }

  // --- the best twenty ------------------------------------------------------------------
  let asked = 0;
  function open_board(difficulty = window.app.difficulty, period = "day") {
    const table = el("table"), note = el("div", "", "loading ...");
    const again = button(over() ? "RIDE AGAIN" : "BACK", "go", close);
    const send_on = button("SHARE", "go", () => share(send_on));
    const tabs = (list, now, f) => el("div", "row", ...list.map(([k, label]) => button(label, k === now ? "on" : "", () => f(k))));
    show(el("div", "board",
            el("div", "side", el("h2", "", "BEST RIDERS"), tabs(PERIODS, period, (p) => open_board(difficulty, p)), tabs(LEVELS, difficulty, (d) => open_board(d, period)), el("div", "row", again, ...(over() && result ? [send_on] : []))),
            el("div", "list", table, note)),
      (k) => {
        const i = PERIODS.findIndex(([p]) => p === period), j = LEVELS.findIndex(([d]) => d === difficulty);
        if (["Enter", "Escape", "r", "R", "t", "T"].includes(k)) close();
        else if ((k === "s" || k === "S") && over() && result) share(send_on);
        else if (k === "ArrowLeft" || k === "ArrowRight") open_board(difficulty, PERIODS[(i + (k === "ArrowRight" ? 1 : 2)) % 3][0]);
        else if (k === "ArrowUp" || k === "ArrowDown") open_board(LEVELS[(j + (k === "ArrowDown" ? 1 : 2)) % 3][0], period);
      });
    const mine = ++asked;
    ask(`/board?difficulty=${difficulty}&period=${period}&player=${player}`).then(({ rows, me }) => {
      if (mine !== asked) return;
      const line = (r) => el("tr", r.me ? "me" : "", ...[`${r.rank}`, r.initials, flag(r.country), r.score.toLocaleString("en"), r.won ? "DELIVERED" : `stage ${r.stage}`].map((t) => el("td", "", t)));
      table.append(...rows.map(line), ...(me ? [el("tr", "", el("td", "", "···")), line(me)] : []));
      note.textContent = rows.length ? "" : "Nobody yet. Be the first!";
    }).catch(() => { if (mine === asked) note.textContent = "The scores are not available right now."; });
  }

  // --- watching the rides ---------------------------------------------------------------
  let ride = null, last = performance.now();
  const saved_one = () => { today_at = -1e9; };
  setInterval(() => {
    const now = performance.now(), dt = Math.min(1, (now - last) / 1000), app = window.app;
    last = now;
    if (!app || !app.game) return;
    const g = app.game;
    const hide = !(panel.hidden && !app.held && (over() || g.carried));
    if (opener.hidden !== hide) fight.hidden = opener.hidden = hide;
    if (!hide && !over()) tell_today();
    const none = hide || over() || !today.childNodes.length;
    if (today.hidden !== none) today.hidden = none;
    if (ride && ride.game !== g) ride = null;
    if (!ride && g.state === "ride" && !g.carried && !app.from) {        // (practice from a later stage does not count)
      ride = { game: g, seconds: 0, id: ask("/rides", { difficulty: g.difficulty, device: app.touch && app.touch.on ? "touch" : "keyboard", version: VERSION }).then((b) => b.ride).catch(() => null) };
    }
    if (!ride || ride.ended) return;
    if (!over()) { if (!app.paused && !app.held && !document.hidden) ride.seconds += dt; return; }
    ride.ended = true;
    result = { score: g.score, difficulty: g.difficulty };
    const r = ride, ended = { score: g.score, stage: g.stage + 1, seconds: Math.floor(r.seconds), distance: Math.floor(g.furthest), won: g.state === "delivered",
                               extra: { near_misses: g.near_misses, takedowns: g.takedowns } };
    r.id.then(async (id) => {
      if (!id) return;                                           // (no answer at the start: no board this time)
      const [{ ranks }] = await Promise.all([ask(`/rides/${id}/finish`, ended), new Promise((ok) => setTimeout(ok, 1400))]);     // (a moment to see the wipeout)
      if (window.app.game === g && panel.hidden) enter(id, ended.score, ranks, g.difficulty);
    }).catch((e) => console.warn("score not sent:", e.message));
  }, 200);
})();
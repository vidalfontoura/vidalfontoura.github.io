"use strict";
// The ladder: one opponent after another, each harder, until you lose a round; and its leaderboard.
// Where the scores live is in <html data-scores="...">, the same place as the chase's (scores.js), under
// /fights. Without that, or if it does not answer, the ladder works and keeps your own best here.
(function () {
  const { R } = MR;
  const { ARTS, ART_POWER, HEALTH, ROUND_STEPS } = MR.fight;
  const { ARENA_NAMES } = MR.arenas;
  const { OUTFITS } = MR.costumes;
  const { SmoothFight } = MR.fight3d;
  const VERSION = "1", LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  const kept = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const keep = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* (private mode) */ } };
  const stat = (name, data) => { try { if (window.umami) window.umami.track(name, data); } catch (e) { /* (only stats) */ } };
  const number = (n) => n.toLocaleString("en");

  // --- what it is worth --------------------------------------------------------------------
  // (the server knows ROUND_MOST and HARDER too, to refuse what cannot be: leaderboard/src/fights.js)
  const HARDER = 0.1, ROUND_MOST = 12000;
  const POINTS = { damage: 10, combo: 20, win: 1000, health: 10, second: 20, perfect: 1000 };
  const times = (level) => 1 + HARDER * (level - 1);
  // How the opponent of a level is: how hard it hits, how well it sees blows coming, how much it attacks.
  const tough = (level) => ({ hits: Math.min(2, 0.6 + 0.08 * (level - 1)), react: Math.min(1.5, 0.45 + 0.08 * (level - 1)), aggr: Math.min(1.4, 0.6 + 0.07 * (level - 1)) });

  // A fighter's edge multiplies what its blows and throws take.
  for (const name of ["land", "grab"]) {
    const was = SmoothFight.prototype[name];
    SmoothFight.prototype[name] = function (me, ...a) {
      const art = me.style.name, power = ART_POWER[art];
      ART_POWER[art] = power * (me.edge ?? 1);
      try { return was.call(this, me, ...a); } finally { ART_POWER[art] = power; }
    };
  }

  // --- one climb ------------------------------------------------------------------------------
  class Ladder {
    constructor(fight, { random = new R.Random() } = {}) {
      this.fight = fight; this.random = random;
      this.art = fight.arts[0]; this.level = 1; this.score = 0; this.wins = 0; this.seconds = 0; this.best_combo = 0; this.perfect = 0;
      this.before = { arts: fight.arts.slice(), outfits: fight.fighters.map((f) => f.outfit), arena: fight.arena };
      this.next = []; this.said = null; this.lost = false;
      this.opponent();
    }
    // Who is next: every other art once, in any order, then your own; and round again.
    opponent() {
      if (!this.next.length) this.next = this.random.sample(ARTS.filter((a) => a !== this.art), ARTS.length - 1).concat([this.art]);
      const f = this.fight, art = this.next.shift(), n = OUTFITS[art.name].length;
      let outfit = this.random.randrange(n);
      if (art === this.art && outfit === this.before.outfits[0]) outfit = (outfit + 1) % n;
      f.arts = [this.art, art]; f.outfits = [f.fighters[0].outfit, outfit];
      const places = ARENA_NAMES.map((_, i) => i).filter((i) => ARENA_NAMES[i] !== "Training hall" && i !== f.arena);
      this.arena = this.random.choice(places);
    }
    add(points) { const p = Math.min(points * times(this.level), ROUND_MOST * times(this.level) - this.round); this.round += Math.max(0, p); }

    // Once a picture, after the fight has moved on by dt seconds.
    step(dt) {
      const f = this.fight, [me, other] = f.fighters;
      if (this.men !== f.fighters) {                            // a new round: set this opponent up
        this.men = f.fighters; this.round = 0; this.settled = false; this.hp = [HEALTH, HEALTH]; this.combo = 0;
        const t = tough(this.level), temper = other.style.temper;
        other.style = { ...other.style, temper: { ...temper, react: Math.min(0.97, temper.react * t.react), aggr: temper.aggr * t.aggr } };
        other.edge = t.hits;
      }
      if (this.lost) return;
      if (!f.over && f.intro <= 0) this.seconds += dt;
      if (!this.settled) {
        this.add(POINTS.damage * Math.max(0, this.hp[1] - other.hp));
        const count = (f.combo.get(me) || [0])[0];
        if (count > this.combo && count >= 2) { this.add(POINTS.combo * Math.min(5, count - 1)); this.best_combo = Math.max(this.best_combo, count); }
        this.combo = count; this.hp = [me.hp, other.hp];
      }
      if (!f.over || this.settled) return;
      this.settled = true;
      const won = f.loser === other, draw = !f.loser;
      if (won) {
        const left = 45 * Math.max(0, 1 - f.steps / ROUND_STEPS);
        this.add(POINTS.win + POINTS.health * Math.max(0, me.hp) + POINTS.second * Math.floor(left) + (me.hp >= HEALTH ? POINTS.perfect : 0));
        if (me.hp >= HEALTH) this.perfect++;
      }
      const got = Math.round(this.round);
      this.score += got; this.round = 0;
      if (won) { this.wins++; this.level++; this.said = `${me.hp >= HEALTH ? "PERFECT!  " : ""}+${number(got)}`; this.opponent(); this.move = true; }
      else if (draw) this.said = "A DRAW: ONCE MORE";
      else this.lost = true;
    }
    get total() { return this.score + Math.round(this.round || 0); }
  }
  // (the next arena, as the next round starts)
  const start_round = SmoothFight.prototype.start_round;
  SmoothFight.prototype.start_round = function () {
    const l = this.ladder;
    if (l && l.move) { l.move = false; this.change_arena({ to: l.arena }); }
    return start_round.call(this);
  };

  // --- the scores, where they live -----------------------------------------------------------------
  const API = document.documentElement.dataset.scores;
  let player = kept("mlo.player");
  if (!player) {
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    player = [...b].map((v, i) => ([4, 6, 8, 10].includes(i) ? "-" : "") + v.toString(16).padStart(2, "0")).join("");
    keep("mlo.player", player);
  }
  async function ask(path, data) {
    if (!API) throw new Error("no scores here");
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 8000);
    try {
      const r = await fetch(API + path, data ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ player, ...data }), signal: stop.signal } : { signal: stop.signal });
      const b = await r.json();
      if (!r.ok) throw Object.assign(new Error(b.error || "refused"), { status: r.status });
      return b;
    } finally { clearTimeout(timer); }
  }

  const CSS = `
    #ladder { position: fixed; inset: 0; z-index: 5; display: flex; overflow: auto; background: rgba(2,4,14,.94); font: bold clamp(11px, 2.5vh, 17px)/1.5 Menlo, Monaco, Consolas, monospace; color: #d6f6ff; -webkit-user-select: none; user-select: none; }
    #ladder[hidden] { display: none; }
    #ladder > div { margin: auto; padding: 1em; box-sizing: border-box; max-width: 100%; }
    #ladder button { font: inherit; color: #d6f6ff; background: rgba(4,16,30,.7); border: 1.5px solid rgba(88,230,255,.5); border-radius: .6em; padding: .35em .8em; cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
    #ladder button.on { background: #58e6ff; color: #001620; }
    #ladder button.go { border-color: #ffd35c; color: #ffd35c; }
    #ladder h2 { margin: 0; font-size: 1.9em; line-height: 1.2; color: #fff; text-shadow: 0 0 12px #ff5aa5, 0 0 34px #ff2a8a; }
    #ladder small { font-weight: normal; font-size: .78em; color: #9fc8dc; }
    #ladder .row { display: flex; gap: .5em; flex-wrap: wrap; }
    #ladder .end { text-align: center; display: flex; flex-direction: column; align-items: center; gap: .7em; }
    #ladder .end .row { justify-content: center; }
    #ladder .slot { display: flex; flex-direction: column; align-items: center; gap: .1em; }
    #ladder .slot b { font-size: 3em; line-height: 1.15; width: 1.3em; border-bottom: 3px solid rgba(88,230,255,.4); color: #fff; }
    #ladder .slot.on b { border-color: #ffd35c; color: #ffd35c; text-shadow: 0 0 16px rgba(255,211,92,.8); }
    #ladder .slot button { width: 4em; }
    #ladder .bad { color: #ff7d8d; min-height: 1.5em; }
    #ladder .board { display: flex; flex-wrap: wrap; gap: 1.2em 2.4em; align-items: center; justify-content: center; }
    #ladder .side { display: flex; flex-direction: column; gap: .8em; max-width: 19em; }
    #ladder .side .art { align-items: center; justify-content: space-between; } #ladder .side .art b { min-width: 9em; text-align: center; color: #ffd0e4; }
    #ladder .list { max-height: 86vh; max-width: 100%; overflow: auto; touch-action: pan-x pan-y; overscroll-behavior: contain; scrollbar-color: #2a7f9c transparent; }
    #ladder table { border-collapse: collapse; min-width: 25em; }
    #ladder td { padding: 0 .55em; white-space: pre; } #ladder td:nth-child(1), #ladder td:nth-child(4), #ladder td:nth-child(6) { text-align: right; } #ladder td:nth-child(5) { color: #ffd0e4; font-weight: normal; }
    #ladder tr.me { color: #ffd35c; background: rgba(255,211,92,.12); }
    @media (max-width: 620px) { #ladder .list { max-height: none; } #ladder table { min-width: 0; } #ladder td { padding: 0 .35em; } }`;
  const el = (tag, cls, ...inside) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...inside); return e; };
  const button = (label, cls, f) => { const b = el("button", cls, label); b.type = "button"; b.tabIndex = -1; b.addEventListener("click", f); return b; };
  const flag = (c) => (c ? String.fromCodePoint(...[...c].map((l) => 0x1f1a5 + l.charCodeAt(0))) : "  ");
  const PERIODS = [["day", "TODAY"], ["week", "WEEK"], ["all", "ALL TIME"]], NAMES = ["any", ...ARTS.map((a) => a.name)];

  // The panel over the fight: how a climb ended, the three initials, the best twenty.
  class Board {
    constructor(app) {
      this.app = app; this.keys = null; this.opened = 0; this.asked = 0; this.ticket = null;
      document.head.append(el("style", "", CSS));
      this.panel = el("div"); this.panel.id = "ladder"; this.panel.hidden = true;
      document.body.append(this.panel);
      window.addEventListener("keydown", (e) => {               // (before the fight hears them; and not the keys still being hit)
        if (this.panel.hidden || e.ctrlKey || e.metaKey || e.altKey) return;
        e.preventDefault(); e.stopImmediatePropagation();
        if (!e.repeat && performance.now() - this.opened > 700 && this.keys) this.keys(e.key);
      }, true);
    }
    get open() { return !this.panel.hidden; }
    show(inside, keys) {
      if (this.panel.hidden) this.opened = performance.now();
      this.panel.replaceChildren(inside); this.panel.hidden = false; this.keys = keys;
    }
    close() { this.panel.hidden = true; this.keys = null; this.asked++; if (this.app.ladder) this.app.leave(true); }
    again() { const art = this.app.ladder; this.close(); if (art) this.app.begin("ladder"); }

    // A climb starts: a ticket for it, good for one score.
    begin(ladder) {
      const t = this.ticket = { ladder, id: ask("/fights", { art: ladder.art.name, device: this.app.touch ? "touch" : "keyboard", version: VERSION }).then((b) => b.fight).catch(() => null) };
      stat("ladder started", { art: ladder.art.name });
      return t;
    }
    // ... and ends.
    async end(ladder) {
      const t = this.ticket, score = ladder.total, wins = ladder.wins, art = ladder.art.name;
      let best = null;
      try { best = JSON.parse(kept("mlo.ladder")); } catch (e) { /* (nothing kept) */ }
      const record = !best || !(best.score >= score);
      if (record) keep("mlo.ladder", JSON.stringify({ score, wins, art }));
      stat("ladder ended", { art, score, wins, seconds: Math.floor(ladder.seconds) });
      const told = { score, wins, art, note: record ? (best ? "YOUR BEST YET!" : "") : `YOUR BEST: ${number(best.score)}` };
      this.result(told, el("div", "", "..."));
      const shown = this.asked;
      try {
        const id = t && t.ladder === ladder ? await t.id : null;
        if (!id) throw new Error("no ticket");
        const { ranks } = await ask(`/fights/${id}/finish`, { score, wins, seconds: Math.floor(ladder.seconds), extra: { best_combo: ladder.best_combo, perfect: ladder.perfect } });
        if (this.open && this.asked === shown) this.enter(id, told, ranks);
      } catch (e) {
        if (this.open && this.asked === shown) this.result(told, el("div", "bad", "The scores are not available right now."));
      }
    }
    result(told, more) {
      this.show(el("div", "end", ...this.heading(told), more, el("div", "row", button("CLIMB AGAIN", "go", () => this.again()), button("SCORES", "", () => this.board(told.art)), button("MENU", "", () => this.close()))),
        (k) => { if (k === "Enter") this.again(); else if (k === "Escape") this.close(); });
    }
    heading({ score, wins, art, note }) {
      return [el("h2", "", `${number(score)} POINTS`), el("div", "", `${art.toUpperCase()}  ·  ${wins === 1 ? "1 OPPONENT" : wins + " OPPONENTS"} BEATEN${note ? "  ·  " + note : ""}`)];
    }

    // Three initials.
    enter(id, told, ranks) {
      const was = kept("mlo.initials") || "", name = [...(/^[A-Z0-9]{3}$/.test(was) ? was : "AAA")];
      let at = 0, busy = false;
      const slots = name.map((_, i) => {
        const b = el("b");
        b.addEventListener("click", () => { at = i; draw(); });
        return el("div", "slot", button("▲", "", () => turn(i, 1)), b, button("▼", "", () => turn(i, -1)));
      });
      const bad = el("div", "bad");
      const draw = () => slots.forEach((s, i) => { s.children[1].textContent = name[i]; s.classList.toggle("on", i === at); });
      const turn = (i, d) => { at = i; name[i] = LETTERS[(LETTERS.indexOf(name[i]) + d + LETTERS.length) % LETTERS.length]; this.app.sounds.cue("move"); draw(); };
      const save = async () => {
        if (busy) return;
        busy = true; bad.textContent = "saving ...";
        try {
          await ask(`/fights/${id}/name`, { initials: name.join("") });
          keep("mlo.initials", name.join(""));
          stat("ladder score saved", { score: told.score, art: told.art, rank_today: ranks.day, rank_all_time: ranks.all });
          this.board("any", ranks.day <= 20 ? "day" : "all");
        } catch (e) { bad.textContent = e.status ? e.message.toUpperCase() : "NO ANSWER: TRY AGAIN"; }
        busy = false;
      };
      const skip = () => this.board("any");
      draw();
      this.show(el("div", "end", ...this.heading(told), el("div", "", `#${ranks.day} TODAY   #${ranks.week} THIS WEEK   #${ranks.all} ALL TIME`),
                   el("div", "row", ...slots), bad, el("div", "row", button("SAVE", "go", save), button("SKIP", "", skip)),
                   el("small", "", "Your initials, score, martial art and country will be public.")),
        (k) => {
          const u = k.toUpperCase();
          if (k === "Enter") save();
          else if (k === "Escape") skip();
          else if (k === "ArrowLeft" || k === "Backspace") { at = Math.max(0, at - 1); draw(); }
          else if (k === "ArrowRight") { at = Math.min(2, at + 1); draw(); }
          else if (k === "ArrowUp" || k === "ArrowDown") turn(at, k === "ArrowUp" ? 1 : -1);
          else if (u.length === 1 && LETTERS.includes(u)) { name[at] = u; at = Math.min(2, at + 1); this.app.sounds.cue("move"); draw(); }
        });
    }

    // The best twenty: of every art, or of one.
    board(art = "any", period = "day") {
      const table = el("table"), note = el("div", "", "loading ..."), climbed = this.app.ladder;
      const turn = (d) => this.board(NAMES[(NAMES.indexOf(art) + d + NAMES.length) % NAMES.length], period);
      this.show(el("div", "board",
          el("div", "side", el("h2", "", "BEST FIGHTERS"),
            el("div", "row", ...PERIODS.map(([k, label]) => button(label, k === period ? "on" : "", () => this.board(art, k)))),
            el("div", "row art", button("◀", "", () => turn(-1)), el("b", "", art === "any" ? "ANY ART" : art.toUpperCase()), button("▶", "", () => turn(1))),
            el("div", "row", ...(climbed ? [button("CLIMB AGAIN", "go", () => this.again()), button("MENU", "", () => this.close())] : [button("BACK", "go", () => this.close())])),
            el("small", "", "Choose LADDER in the menu: one opponent after another, each harder, until you lose.")),
          el("div", "list", table, note)),
        (k) => {
          const i = PERIODS.findIndex(([p]) => p === period);
          if (k === "Enter" && climbed) this.again();
          else if (["Enter", "Escape", "c", "C"].includes(k)) this.close();
          else if (k === "ArrowLeft" || k === "ArrowRight") this.board(art, PERIODS[(i + (k === "ArrowRight" ? 1 : 2)) % 3][0]);
          else if (k === "ArrowUp" || k === "ArrowDown") turn(k === "ArrowDown" ? 1 : -1);
        });
      const mine = ++this.asked;
      ask(`/fights/board?art=${encodeURIComponent(art)}&period=${period}&player=${player}`).then(({ rows, me }) => {
        if (mine !== this.asked) return;
        const line = (r) => el("tr", r.me ? "me" : "", ...[`${r.rank}`, r.initials, flag(r.country), number(r.score), r.art, `${r.wins} beaten`].map((t) => el("td", "", t)));
        table.append(...rows.map(line), ...(me ? [el("tr", "", el("td", "", "···")), line(me)] : []));
        note.textContent = rows.length ? "" : "Nobody yet. Be the first!";
      }).catch(() => { if (mine === this.asked) note.textContent = "The scores are not available right now."; });
    }
  }

  MR.fightladder = { Ladder, Board, POINTS, ROUND_MOST, HARDER, times, tough };
})();

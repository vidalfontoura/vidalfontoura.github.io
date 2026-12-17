"use strict";
// Anonymous statistics (Umami, no cookies): the rides, what is done in them, the settings, and how
// smoothly it all runs; and a sign every half minute of play, from which the length of a visit is
// worked out. Nothing says who is playing. It only watches the game: if Umami is blocked or down,
// the game never notices.
(function () {
  const EVERY = 30;                    // seconds of play between signs
  const send = (name, data) => { try { if (window.umami) window.umami.track(name, data); } catch (e) { /* (only stats) */ } };
  let ride = null, played = 0, unsaid = 0, rides = 0, last = performance.now();
  let frames = 0, slowest = 0, shown = 0, done = {}, ended_by = "", stage = 0, road = "";

  // Count what is done in a ride (sent as totals, not one by one).
  const count = (what) => { done[what] = (done[what] || 0) + 1; };
  const P = window.MR && MR.chase && MR.chase.Chase.prototype;
  const watch = (name, see) => {
    const f = P && P[name];
    if (f) P[name] = function (...a) { try { see(this, ...a); } catch (e) { /* (only stats) */ } return f.apply(this, a); };
  };
  watch("jump", () => count("jumps"));
  watch("mount", () => count("ramp_trucks"));
  watch("lift_off", () => count("overpasses"));
  watch("leap_across", () => count("bridge_leaps"));
  watch("throw_off", () => count("jumpers_thrown"));
  watch("turn", () => count("u_turns"));
  watch("fire", (g) => { if (g.can_fire()) count("shots"); });
  watch("use", (g, weapon) => { if (g.ammo[weapon] > 0) count(weapon + "_used"); });
  watch("command", (g, name) => {
    if (g.state !== "ride" || g.carried) return;
    if (name === "focus" && !g.slowing && g.focus > 0.03) count("slow_motions");
    if (name === "kick_left" || name === "kick_right") count("kicks");
  });
  watch("crash", (g, v, how) => { count("hits"); ended_by = how && how.harm != null && v ? "shot by " + v.kind : v ? v.kind : "blast"; });

  const touch = (app) => !!(app.touch && app.touch.on);
  const about = (app, g) => ({ seconds: Math.round(played), stage: g.stage + 1, score: g.score, difficulty: g.difficulty, device: touch(app) ? "touch" : "keyboard" });
  const whole = (app, g) => ({ ...about(app, g), progress_percent: Math.round(100 * g.progress()), distance: Math.trunc(g.y), health: Math.max(0, g.health),
    near_misses: g.near_misses, takedowns: g.takedowns, ...done, view: app.view, tilt: !!(app.touch && app.touch.tilt), sound: app.sounds.on, music: app.sounds.music,
    frames_a_second: shown > 0 ? Math.round(frames / shown) : 0, slowest_frame_ms: Math.round(slowest), ride_number: rides });

  let settings = null;
  function look() {
    const now = performance.now(), dt = Math.min(2, (now - last) / 1000), app = window.app;
    last = now;
    if (!app || !app.game) return;
    const g = app.game;
    // the settings, when one changes
    const set = { view: app.view, tilt: !!(app.touch && app.touch.tilt), sound: app.sounds.on, music: app.sounds.music, difficulty: app.difficulty, paused: app.paused, own_track: !!app.sounds.track, tilt: !!(app.touch && app.touch.tilt) };
    if (settings) for (const k in set) if (set[k] !== settings[k]) send("setting: " + k, { to: String(set[k]) });
    settings = set;
    if (ride && ride !== g) ride = null;                       // (a new ride was begun)
    if (!ride && g.state === "ride" && !g.carried) {
      ride = g; ride.told = false;
      played = unsaid = frames = slowest = shown = 0; ended_by = ""; stage = g.stage; road = "highway"; done = {}; rides++;
      send("ride started", { difficulty: g.difficulty, device: about(app, g).device, ride_number: rides, seconds_before: rides === 1 ? Math.round(now / 1000) : undefined });
    }
    if (!ride || ride.told) return;
    if (g.stage !== stage) { stage = g.stage; send("stage reached", about(app, g)); }
    const on = g.road ? "bridge" : "highway";
    if (on !== road) { road = on; count("road_changes"); }
    if (g.state === "wipeout" || g.state === "delivered") {
      ride.told = true;
      if (g.state === "delivered") send("ride won", whole(app, g));
      else send("ride crashed", { ...whole(app, g), ended_by });
    } else if (!document.hidden && !app.paused && !app.held) {
      played += dt; unsaid += dt;
      if (unsaid >= EVERY) { unsaid = 0; send("still playing", about(app, g)); }
    }
  }
  setInterval(look, 1000);

  // How smoothly it runs, while riding.
  let before = 0;
  (function tick(t) {
    requestAnimationFrame(tick);
    const app = window.app, ms = t - before;
    before = t;
    if (ride && !ride.told && app && !app.paused && !app.held && ms > 0 && ms < 1000) { frames++; shown += ms / 1000; slowest = Math.max(slowest, ms); }
  })(performance.now());

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) return;
    if (ride && !ride.told) { if (unsaid >= 3) { unsaid = 0; send("left mid-ride", whole(window.app, ride)); } }      // leaving in the middle of a ride
    else if (!rides) send("left without riding", { seconds: Math.round(performance.now() / 1000), upright: !!(window.app && window.app.held) });
  });
  // Something went wrong with the picture: what, and on what sort of machine.
  window.addEventListener("mlo-trouble", (e) => send("trouble", { ...e.detail, view: window.app && window.app.view, slow_motion: !!(window.app && window.app.game.slowing), device: window.app && touch(window.app) ? "touch" : "keyboard" }));
  window.addEventListener("orientationchange", () => send("phone turned", { to: window.matchMedia("(orientation: portrait)").matches ? "upright" : "sideways" }));

  // What the visitor's machine can do, once; and whether the game could not start at all.
  window.addEventListener("load", () => setTimeout(() => {
    if (!window.app) { send("could not start", { why: (document.getElementById("oops").textContent || "").split("\n")[1] || "unknown" }); return; }
    send("game loaded", { seconds: Math.round(performance.now() / 100) / 10, device: touch(window.app) ? "touch" : "keyboard", upright: !!window.app.held, turned_itself: !!(window.app.touch && window.app.touch.sideways), inside: (/Instagram|FBAN|FBAV|TikTok|musical_ly|Snapchat/i.exec(navigator.userAgent) || ["-"])[0],
                          cores: navigator.hardwareConcurrency || 0, pixel_ratio: window.devicePixelRatio || 1, window: innerWidth + "x" + innerHeight });
  }, 1500));
})();

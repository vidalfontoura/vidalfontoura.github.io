"use strict";
// The fight in 3D (WebGL2): the fight's own engine (fight.js and livefight.js, unchanged) drawn in the
// neon world of the chase (chase3d.js) — its glow, its city, its code rain — with solid fighters
// (fightbody.js), floors that mirror them, walls of light and a camera that swings round in slow motion.
(function () {
  const { Renderer, Builder, add, sub, scale, norm, crossv, ZERO } = MR.chase3d;
  const { m4, shader, Batch } = MR.gl;
  const { LiveFight, GROUND, WALL, PACE, HIT_SLOW, RUSH_HIT_SLOW, RUSH_SLOW, APEX_SLOW, INTO_SLOW, OUT_OF_SLOW, HEALTH } = MR.fight;
  const { ARENA_NAMES } = MR.arenas;
  const { K, TEAM, LAYOUT, Mesh, Pose, mix, mix3, clamp01 } = MR.fightbody;

  const SAME = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const SIDE = WALL * K;                  // the walls stand this far out, in metres
  const RATE = 20;                        // the frames a second the engine's numbers were made for
  const BRISK = 0.93;                     // (its moves end on whole frames: shorter frames would quicken them by this much)

  // --- the engine at the screen's own pace ----------------------------------------------
  // LiveFight.advance moves the fight on by one frame of 20 a second. This is the same, for any part h
  // of such a frame, so the fight runs as smoothly as the screen can show it.
  class SmoothFight extends LiveFight {
    advance(h = 1) {
      const part = (rate) => 1 - Math.pow(1 - rate, h);
      if (this.freeze > 0) {
        this.freeze = Math.max(0, this.freeze - h);
        this.shake = Math.max(0, this.shake - 0.1 * h);
        this.follow_cam(h);
        this.fx.step(0.2 * h, this.view());
        return;
      }
      const rushing = this.fighters.some((f) => f.rushing);
      let target = 1;
      if (this.slow > 0) target = rushing ? RUSH_HIT_SLOW : HIT_SLOW;
      else if (rushing) target = RUSH_SLOW;
      else if (this.fighters.some((f) => f.plan.length && f.plan[0].slowmo)) target = APEX_SLOW;
      target = this.slowed(target);
      this.time_scale += (target - this.time_scale) * part(target < this.time_scale ? INTO_SLOW : OUT_OF_SLOW);
      this.cinema += ((rushing ? 1 : 0) - this.cinema) * part(0.2);
      const dt = PACE * BRISK * this.time_scale * h;
      this.slow = Math.max(0, this.slow - dt);
      this.shake = Math.max(0, this.shake - dt);
      this.whiteout = Math.max(0, this.whiteout - dt);
      this.punch = Math.max(0, this.punch - 0.12 * h);
      this.step(dt);
      this.place_stand_in();
      for (const f of this.fighters) {
        f.settle(dt);
        if (this.training != null) f.hp = HEALTH;
      }
      this.follow_cam(h);
      this.fx.step(dt, this.view());
    }
    // The camera, eased as aim does it.
    follow_cam(h) {
      const was = this.cam;
      this.aim({ at_once: true });
      if (was == null) return;
      const [u, v, z] = this.cam, a = 1 - Math.pow(0.88, h), b = 1 - Math.pow(0.92, h);
      this.cam = [was[0] + (u - was[0]) * a, was[1] + (v - was[1]) * a, was[2] + (z - was[2]) * b];
    }
  }

  // --- shaders --------------------------------------------------------------------------
  const BODY_VS = `
    uniform mat4 u_vp; uniform mat4 u_part; uniform vec4 u_glow; uniform vec4 u_eyes; uniform vec3 u_rim;      // (a part that was sculpted before: where it is, and its light)
    in vec3 a_pos; in vec3 a_nrm; in vec3 a_col; in vec3 a_emit; in vec3 a_rim; in float a_mat; in float a_fade; in vec3 a_tex;
    out vec3 v_tex; out vec3 v_pos; out vec3 v_nrm; out vec3 v_col; out vec3 v_emit; out vec3 v_rim; out float v_mat; out float v_fade;
    void main() { v_pos = a_pos; v_nrm = a_nrm; v_col = a_col; v_emit = a_emit; v_rim = a_rim; v_mat = a_mat; v_fade = a_fade; v_tex = a_tex;
      if (u_glow.w > 0.5) { v_pos = (u_part * vec4(a_pos, 1.0)).xyz; v_nrm = mat3(u_part) * a_nrm; v_emit = u_glow.rgb * a_emit.x + u_eyes.rgb * a_emit.y; v_rim = u_rim; v_fade = u_eyes.w; }
      gl_Position = u_vp * vec4(v_pos, 1.0); }`;
  const BODY_FS = `
    uniform vec3 u_eye; uniform vec3 u_key; uniform vec3 u_keyc; uniform vec3 u_sky; uniform vec3 u_gnd; uniform vec3 u_back; uniform vec4 u_lamp; uniform float u_dim;
    in vec3 v_pos; in vec3 v_nrm; in vec3 v_col; in vec3 v_emit; in vec3 v_rim; in float v_mat; in float v_fade; in vec3 v_tex; out vec4 o;
    float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
    float noise(vec3 p) {
      vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
                 mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
    }
    // What it is made of (v_tex.z): 1 cloth, 2 cloth in pleats, 4 hair, 5 skin, 6 straw, 7 a tiger's coat.
    // How high the surface stands, in metres: folds in cloth, the strands of hair.
    float relief(vec3 t) {
      vec2 d = vec2(cos(t.x), sin(t.x));
      if (t.z > 4.5 && t.z < 5.5) return 0.0;
      if (t.z > 5.5 && t.z < 6.5) return 0.0016 * abs(sin(t.x * 34.0) * cos(t.y * 260.0));
      if (t.z > 6.5) return 0.003 * noise(vec3(d * 5.0, t.y * 22.0));
      if (t.z > 3.5) return 0.0022 * noise(vec3(d * 9.0, t.y * 5.0));
      if (t.z > 1.5) return 0.008 * abs(sin(t.x * 5.0)) + 0.004 * noise(vec3(d * 1.5, t.y * 5.0));
      float s = t.y * 7.5 + d.x * 1.3 + d.y * 0.8, n = noise(vec3(d * 1.2, s)), m = noise(vec3(d * 2.2 + 7.0, s * 1.8));
      return 0.0095 * abs(n - 0.5) * 2.0 + 0.0022 * abs(m - 0.5) * 2.0;
    }
    void main() {
      float edge = 0.0;
      if (v_fade > 0.0) {                                  // breaking up into squares of light
        float h = hash(floor(v_pos * vec3(26.0, 34.0, 26.0))) * 0.8 + 0.2 * clamp(v_pos.y / 1.9, 0.0, 1.0);
        if (h < v_fade * 1.1) discard;
        edge = 1.0 - smoothstep(0.0, 0.14, h - v_fade * 1.1);
      }
      vec3 n = dot(v_nrm, v_nrm) > 1e-8 ? normalize(v_nrm) : vec3(0.0, 1.0, 0.0);
      vec3 V = normalize(u_eye - v_pos);
      float nv = dot(n, V);
      if (nv < 0.0) { n = -n; nv = -nv; }
      float crease = 0.0;
      if (v_tex.z > 0.5 && (v_tex.z < 4.5 || v_tex.z > 5.5)) {
        float b = relief(v_tex) * (1.0 - smoothstep(0.12, 0.45, min(fwidth(v_tex.x), 1.0)));
        vec3 px = dFdx(v_pos), py = dFdy(v_pos), r1 = cross(py, n), r2 = cross(n, px);
        float det = dot(px, r1);
        vec3 g = sign(det) * (dFdx(b) * r1 + dFdy(b) * r2);
        float most = v_tex.z > 3.5 && v_tex.z < 4.5 ? 0.45 : 1.3;
        n = normalize(n - clamp(g / max(abs(det), 1e-12), -most, most));
        crease = v_tex.z > 2.5 ? 0.0 : 1.0 - smoothstep(0.0, 0.003, b);
        nv = max(dot(n, V), 0.0);
      }
      vec3 col = v_col;
      float skin = step(4.5, v_tex.z) * step(v_tex.z, 5.5), hairy = step(3.5, v_tex.z) * step(v_tex.z, 4.5), streak = 0.5;
      if (hairy > 0.5) { streak = noise(vec3(cos(v_tex.x) * 13.0, sin(v_tex.x) * 13.0, v_tex.y * 7.0)); col *= 0.55 + 0.9 * streak; }
      if (v_tex.z > 6.5) { vec2 d = vec2(cos(v_tex.x), sin(v_tex.x)); float s = sin(v_tex.y * 62.0 + noise(vec3(d * 3.0, v_tex.y * 9.0)) * 7.0); col = mix(col, vec3(0.02, 0.012, 0.01), smoothstep(0.35, 0.62, s)); }
      if (v_tex.z > 0.5 && v_tex.z < 2.5) {                   // the weave, while it is near enough to see
        vec2 q = vec2(v_tex.x * 55.0, v_tex.y * 700.0); float far = max(fwidth(q.x), fwidth(q.y));
        col *= 1.0 - 0.16 * (0.5 + 0.5 * sin(q.x) * sin(q.y)) * (1.0 - smoothstep(0.8, 2.2, far));
      }
      float key = dot(n, u_key), diff = clamp(key * 0.8 + 0.2, 0.0, 1.0);          // (soft round the edge, as on skin and cloth)
      vec3 amb = mix(u_gnd, u_sky, n.y * 0.5 + 0.5);
      vec3 c = col * (amb + u_keyc * diff * diff * 1.12) * (1.0 - 0.32 * crease);
      c += col * vec3(0.16, 0.035, 0.02) * smoothstep(0.0, 0.3, diff) * (1.0 - smoothstep(0.3, 0.65, diff)) * skin;      // skin: warm where the light ends, and lit from behind at its edges
      c += col * u_back * vec3(0.6, 0.3, 0.24) * pow(1.0 - clamp(nv, 0.0, 1.0), 2.0) * 0.5 * skin;
      float fr = 1.0 - clamp(nv, 0.0, 1.0);
      float rim = fr * fr * fr;
      float behind = clamp(dot(n, normalize(vec3(0.0, 0.5, -1.0))) + 0.35, 0.0, 1.0);
      c += u_back * rim * behind * 1.5 * (0.35 + v_col);
      c += v_rim * rim * (hairy > 0.5 ? 0.3 : 0.75);
      vec3 h = normalize(u_key + V);
      c += (u_keyc * 0.6 + 0.1) * pow(max(dot(n, h), 0.0), 12.0 + 130.0 * v_mat) * (0.06 + 1.5 * v_mat);
      if (skin > 0.5) c += (u_keyc * 0.5 + 0.06) * pow(max(dot(n, h), 0.0), 34.0) * 0.085;      // a little sweat
      if (hairy > 0.5) { float lit = dot(normalize(n + (streak - 0.5) * 0.5), h); c += (col * 0.7 + 0.10) * (u_keyc + 0.15) * pow(max(lit, 0.0), 22.0) * 0.8; c += u_back * pow(1.0 - clamp(nv, 0.0, 1.0), 2.5) * 0.35 * streak; }
      c += (u_sky + u_back * 0.6) * v_mat * rim;
      vec3 l = u_lamp.xyz - v_pos;                            // the flash of a blow lights up what is near it
      float d2 = dot(l, l);
      c += (v_col * 0.7 + 0.3) * vec3(1.0, 0.9, 0.7) * u_lamp.w * max(dot(n, normalize(l)), 0.0) / (0.15 + d2 * 4.0);
      c += v_emit;
      c = mix(c, v_rim * 4.0 + 0.4, edge);
      o = vec4(c * u_dim, 1.0);
    }`;
  const WIRE_FS = `
    uniform vec3 u_eye; uniform float u_fogd; uniform float u_dim;
    in vec3 v_pos; in vec3 v_emit; in vec3 v_box; out vec4 o;
    void main() {
      vec3 d = min(v_box, 1.0 - v_box);
      float s = max(min(d.x, d.y), min(max(d.x, d.y), d.z)), fw = max(fwidth(s), 1e-5);
      o = vec4(v_emit * (1.0 - smoothstep(fw * 0.7, fw * 2.0, s)) * exp(-length(u_eye - v_pos) * u_fogd) * u_dim, 1.0);
    }`;
  const WIRE_VS = `
    uniform mat4 u_vp; in vec3 a_pos; in vec3 a_nrm; in vec3 a_col; in vec3 a_emit; in vec3 a_box; in float a_mat;
    out vec3 v_pos; out vec3 v_emit; out vec3 v_box;
    void main() { v_pos = a_pos; v_emit = a_emit; v_box = a_box; gl_Position = u_vp * vec4(a_pos + (a_nrm + a_col) * a_mat * 0.0, 1.0); }`;
  const GHOST_VS = `
    uniform mat4 u_vp; uniform mat4 u_part; uniform vec4 u_glow;
    in vec3 a_pos; in vec3 a_nrm; in vec3 a_rim;
    out vec3 v_pos; out vec3 v_nrm; out vec3 v_rim;
    void main() {
      v_pos = (u_part * vec4(a_pos, 1.0)).xyz; v_nrm = mat3(u_part) * a_nrm; v_rim = u_glow.w > 0.5 ? u_glow.rgb : a_rim;
      gl_Position = u_vp * vec4(v_pos, 1.0); }`;
  const GHOST_FS = `
    uniform vec3 u_eye; uniform float u_dim;
    in vec3 v_pos; in vec3 v_nrm; in vec3 v_rim; out vec4 o;
    void main() {
      vec3 n = dot(v_nrm, v_nrm) > 1e-8 ? normalize(v_nrm) : vec3(0.0, 1.0, 0.0);
      float fr = 1.0 - clamp(abs(dot(n, normalize(u_eye - v_pos))), 0.0, 1.0);
      o = vec4(v_rim * (0.04 + 0.6 * fr * fr) * u_dim, 1.0);
    }`;

  const PLANE_VS = `
    uniform mat4 u_vp; in vec3 a_pos; out vec3 v_pos;
    void main() { v_pos = a_pos; gl_Position = u_vp * vec4(a_pos, 1.0); }`;
  const LINES = `
    float line(float c, float period, float px) {
      float w = max(fwidth(c), 1e-5);
      float f = abs(fract(c / period + 0.5) - 0.5) * period;
      return (1.0 - smoothstep(w * px * 0.5, w * (px * 0.5 + 1.2), f)) * clamp(1.6 - w * 2.2 / period, 0.0, 1.0);
    }
    float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
    float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }`;
  const FLOOR_FS = LINES + `
    uniform vec3 u_eye; uniform vec3 u_fog; uniform vec3 u_base; uniform vec3 u_line; uniform vec2 u_tile; uniform float u_gloss; uniform float u_kind;
    uniform float u_side; uniform float u_time; uniform vec4 u_men; uniform vec3 u_ca; uniform vec3 u_cb; uniform vec4 u_shock; uniform vec4 u_lamp;
    in vec3 v_pos; out vec4 o;
    void main() {
      vec2 p = v_pos.xz;
      vec3 V = u_eye - v_pos; float dist = length(V); V /= dist;
      vec2 q = p / u_tile;
      float row = floor(q.y);
      if (u_kind > 0.5 && u_kind < 1.5) q.x += row * 0.37;                           // planks, laid in steps
      float fine = max(line(q.x * u_tile.x, u_tile.x, 1.2), line(q.y * u_tile.y, u_tile.y, 1.2));
      vec2 cell = floor(vec2(q.x, q.y));
      float grain = hash(cell);
      vec3 c = u_base * (0.65 + 0.7 * grain);
      if (u_kind > 0.5 && u_kind < 1.5) c *= 0.75 + 0.5 * noise(vec2(p.x * 2.0 + grain * 50.0, p.y * 45.0));
      if (u_kind > 2.5) c *= 0.8 + 0.45 * noise(p * 5.0);
      float in_ring = 1.0 - smoothstep(u_side, u_side + 0.05, abs(p.x));
      c += u_line * fine * (0.1 + 0.22 * in_ring) * exp(-dist * 0.05);
      // the ring: its ends, and circles in its middle
      float r = length(p * vec2(1.0, 1.0)), w = max(fwidth(r), 1e-4);
      float rings = (1.0 - smoothstep(w, w * 2.5, abs(r - 1.7))) + 0.6 * (1.0 - smoothstep(w * 0.7, w * 2.0, abs(r - 1.55)));
      float a = atan(p.y, p.x);
      rings += 0.7 * (1.0 - smoothstep(0.0, w * 1.5, abs(r - 1.63) - 0.035)) * step(0.5, fract(a * 9.0 / 6.28318 + u_time * 0.03));
      c += u_line * rings * 0.4;
      float ew = max(fwidth(p.x), 1e-4);
      c += u_line * (1.0 - smoothstep(ew, ew * 3.0, abs(abs(p.x) - u_side))) * 1.6;
      // the fighters' own light, and the shock of a heavy fall running out over the floor
      vec2 da = p - vec2(u_men.x, 0.0), db = p - vec2(u_men.z, 0.0);
      c += u_ca * exp(-dot(da, da) * 2.2) * (0.05 + 0.5 * fine) * u_men.y + u_cb * exp(-dot(db, db) * 2.2) * (0.05 + 0.5 * fine) * u_men.w;
      float sh = length(p - vec2(u_shock.x, 0.0)), wave = exp(-pow((sh - u_shock.y * 7.0) * 3.0, 2.0)) * u_shock.z;
      c += (u_line * 0.7 + 0.35) * wave * (0.15 + 1.6 * fine);
      vec2 dl = p - u_lamp.xz;
      c += vec3(1.0, 0.85, 0.6) * u_lamp.w * 0.12 / (0.3 + dot(dl, dl) * 2.0 + u_lamp.y * u_lamp.y);
      float wet = u_gloss;
      if (u_kind > 1.5 && u_kind < 2.5) wet = mix(0.15, 0.95, smoothstep(0.35, 0.6, noise(p * 1.3)));        // puddles
      float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 2.5);
      float mirror = wet * (0.28 + 0.6 * fres);
      float f = 1.0 - exp(-max(0.0, dist - 6.0) * 0.045);
      c = mix(c, u_fog, f * 0.8);
      o = vec4(c, 1.0 - mirror);
    }`;
  const LAND_FS = LINES + `
    uniform vec3 u_eye; uniform vec3 u_fog; uniform vec3 u_base; uniform vec3 u_line; uniform float u_kind; uniform float u_time; uniform vec3 u_sun; uniform vec3 u_sunc; uniform vec3 u_deck;
    in vec3 v_pos; out vec4 o;
    void main() {
      if (v_pos.y < 0.0) {                                   // not where the floor is in front of it (that mirrors the world instead)
        vec2 q = mix(u_eye.xz, v_pos.xz, u_eye.y / (u_eye.y - v_pos.y));
        if (abs(q.x) < u_deck.x && q.y > u_deck.y && q.y < u_deck.z) discard;
      }
      float dist = length(u_eye - v_pos);
      vec3 c;
      if (u_kind > 0.5) {                                    // the sea, the sun's road lying on it
        float w = sin(v_pos.z * 1.7 + v_pos.x * 0.6 - u_time * 1.8) * 0.5 + sin(v_pos.z * 0.6 - v_pos.x * 1.1 + u_time * 1.3) * 0.5;
        c = u_base * (0.8 + 0.5 * w);
        float across = v_pos.x - u_sun.x / max(0.1, -u_sun.z) * -v_pos.z * 1.0;
        float road = exp(-pow(across / (1.5 - v_pos.z * 0.07), 2.0));
        c += u_sunc * road * smoothstep(0.25, 0.9, sin(v_pos.z * 3.1 + sin(v_pos.x * 0.9 + u_time) * 1.4 - u_time * 2.0) * 0.6 + w * 0.5) * 0.9;
        c += u_line * line(v_pos.z + sin(v_pos.x * 0.5 + u_time) * 0.4, 3.0, 1.0) * 0.16;
      } else {
        float l = max(line(v_pos.x, 3.0, 1.3), line(v_pos.z, 3.0, 1.3));
        c = u_base * (0.6 + 0.15 * v_pos.y) + u_line * l * (0.45 + 0.06 * v_pos.y);
      }
      float f = 1.0 - exp(-dist * 0.011);
      o = vec4(mix(c, u_fog, f), 1.0);
    }`;
  const SKY_VS = `
    in vec2 a_pos; out vec2 v_ndc;
    void main() { v_ndc = a_pos; gl_Position = vec4(a_pos, 0.9999, 1.0); }`;
  const SKY_FS = `
    uniform mat4 u_inv; uniform vec3 u_sun; uniform vec3 u_fog; uniform vec3 u_mid; uniform vec3 u_top; uniform vec3 u_suna; uniform vec3 u_sunb; uniform vec4 u_what;
    uniform vec3 u_ridge; uniform float u_time; uniform float u_bolt;
    in vec2 v_ndc; out vec4 o;
    float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
    void main() {       // u_what: how big the sun or moon is, its bands, stars, aurora
      vec4 a = u_inv * vec4(v_ndc, -1.0, 1.0), b = u_inv * vec4(v_ndc, 1.0, 1.0);
      vec3 dir = normalize(b.xyz / b.w - a.xyz / a.w);
      float e = dir.y;
      vec3 c = mix(u_fog, u_mid, smoothstep(0.0, 0.2, e));
      c = mix(c, u_top, smoothstep(0.15, 0.65, e));
      float s = hash(floor(dir * 240.0));
      c += vec3(0.7, 0.9, 1.0) * step(0.9972, s) * smoothstep(0.02, 0.25, e) * (0.6 + 0.4 * sin(u_time * 2.0 + s * 50.0)) * u_what.z;
      float az = atan(dir.x, -dir.z);
      if (u_what.w > 0.0) {
        float band = sin(az * 3.0 + u_time * 0.15) * 0.05 + 0.27 + 0.03 * sin(az * 11.0 - u_time * 0.3);
        float off = (e - band) / 0.07;
        c += mix(vec3(0.1, 1.0, 0.6), vec3(0.5, 0.25, 1.0), smoothstep(0.2, 0.38, e)) * exp(-off * off) * (0.6 + 0.4 * sin(az * 23.0 + u_time * 0.7)) * 0.4 * u_what.w;
      }
      vec3 sd = normalize(u_sun), right = normalize(cross(sd, vec3(0.0, 1.0, 0.0))), up = cross(right, sd);
      if (u_what.x > 0.0 && dot(dir, sd) > 0.0) {
        vec2 p = vec2(dot(dir, right), dot(dir, up)) / u_what.x;
        float r = length(p), bands = 1.0;
        if (u_what.y > 0.0 && p.y < 0.25) bands = step(0.28 + 0.4 * (0.25 - p.y), fract(p.y * 5.5 + u_time * 0.12));
        vec3 disc = mix(u_suna, u_sunb, smoothstep(-0.9, 0.8, p.y));
        if (u_what.y <= 0.0) disc *= 0.8 + 0.2 * smoothstep(0.3, 0.6, sin(p.x * 5.0 + 1.0) * sin(p.y * 4.0 + p.x * 2.0) + 0.5);      // a moon, with its seas
        c = mix(c, disc, (1.0 - smoothstep(0.985, 1.0, r)) * bands);
        c += u_suna * exp(-r * r * 0.7) * 0.22;
      }
      if (u_ridge.x + u_ridge.y + u_ridge.z > 0.0) {                  // wireframe mountains
        float ridge = 0.07 + 0.045 * sin(az * 7.0 + 0.6) + 0.03 * sin(az * 13.0 + 1.0) + 0.013 * sin(az * 31.0 + 2.0);
        if (e < ridge) {
          float fa = max(fwidth(az * 45.0), 1e-5), fe = max(fwidth(e * 60.0), 1e-5);
          float g = max(1.0 - smoothstep(0.0, fa * 1.5, abs(fract(az * 45.0) - 0.5) - 0.45), 1.0 - smoothstep(0.0, fe * 1.5, abs(fract((ridge - e) * 60.0) - 0.5) - 0.45));
          c = u_fog * 0.35 + u_ridge * g * 0.35 + u_ridge * (1.0 - smoothstep(0.0, 0.012, ridge - e)) * 0.9;
        }
      }
      c += u_fog * exp(-abs(e) * 22.0) * 1.6;
      c += vec3(0.28, 0.3, 0.5) * u_bolt * (0.5 + 0.5 * smoothstep(0.0, 0.5, e));
      o = vec4(c, 1.0);
    }`;

  // --- the arenas -----------------------------------------------------------------------
  // In the engine's order and by its names: each with its sky, its light, its floor and what stands there.
  const W0 = { o: [0, 0, 0], r: [1, 0, 0], u: [0, 1, 0], f: [0, 0, 1] };
  const SUNK = -0.6;
  const seeded = (seed) => { const r = new MR.R.Random(seed); return (a, b) => r.uniform(a, b); };
  const ARENAS = {
    "Temple courtyard": {
      fog: [0.15, 0.035, 0.18], mid: [0.06, 0.015, 0.13], top: [0.004, 0.002, 0.02], sun: [0.42, 0.3, -1], suna: [1.0, 0.75, 1.0], sunb: [1.25, 1.15, 1.35], what: [0.12, 0, 1, 0],
      ridge: [0.75, 0.25, 0.9], key: [0.5, 0.75, 0.62], keyc: [1.0, 0.88, 1.1], amb: [0.2, 0.16, 0.34], gnd: [0.13, 0.07, 0.14], back: [1.1, 0.45, 1.0],
      floor: { base: [0.03, 0.022, 0.045], line: [1.2, 0.35, 0.95], tile: [0.9, 0.9], gloss: 0.8, kind: 0 }, land: { base: [0.014, 0.003, 0.02], line: [0.5, 0.15, 0.6], hills: 5 }, weather: "petal", code: 60,
      build(B, N, rnd) {
        const red = [0.35, 0.03, 0.03], hot = [0.9, 0.08, 0.06], post = (x, z, h, r) => B.tube(W0, [x, 0, z], [x, h, z], r, r * 0.92, red, { emit: scale(hot, 0.22), n: 14, ends: false });
        const torii = (z, w, h, r) => {                     // a gate
          for (const s of [1, -1]) { post(s * w, z, h, r); B.box(W0, s * w, 0.16, z, r * 3.2, 0.32, r * 3.2, [0.04, 0.04, 0.05]); B.box(W0, s * w, 0.34, z, r * 3.3, 0.03, r * 3.3, ZERO, scale(hot, 2)); }
          B.box(W0, 0, h * 0.8, z, w * 2.35, r * 1.5, r * 1.1, red, scale(hot, 0.25));
          B.box(W0, 0, h * 0.9, z, r * 2.2, h * 0.16, r * 0.9, [0.05, 0.03, 0.02], [0.9, 0.5, 0.08]);
          B.box(W0, 0, h + r * 0.8, z, w * 2.65, r * 1.7, r * 1.7, red, scale(hot, 0.25));
          for (let i = -6; i <= 6; i++) B.box(W0, i / 6 * w * 1.42, h + r * 2 + Math.pow(Math.abs(i) / 6, 3) * 0.3, z, w * 0.25, r * 0.9, r * 2.5, [0.02, 0.02, 0.03], i % 6 ? ZERO : scale(hot, 0.6));
          B.box(W0, 0, h + r * 1.4, z + r * 1.4, w * 2.7, 0.03, 0.03, ZERO, scale(hot, 2.6));
        };
        torii(-6.5, 2.5, 3.9, 0.19); torii(-13, 2.3, 4.0, 0.17); torii(-20, 2.2, 4.1, 0.16);
        for (const s of [1, -1]) for (let i = 0; i < 4; i++) {          // stone lanterns
          const x = s * (4.4 + i * 0.5), z = -3 - i * 3.6, g = [0.07, 0.065, 0.085];
          B.box(W0, x, 0.1, z, 0.6, 0.2, 0.6, g); B.tube(W0, [x, 0.2, z], [x, 0.95, z], 0.12, 0.1, g, { n: 8, ends: false });
          B.box(W0, x, 1.0, z, 0.5, 0.1, 0.5, g); B.box(W0, x, 1.2, z, 0.3, 0.3, 0.3, [0.2, 0.1, 0.03], [2.6, 1.3, 0.35]);
          B.box(W0, x, 1.42, z, 0.66, 0.09, 0.66, g); B.box(W0, x, 1.51, z, 0.36, 0.1, 0.36, g);
        }
        const pagoda = (x, z, w, n) => { for (let i = 0; i < n; i++) { const k = 1 - i * 0.14; N.box(W0, x, i * 3 + 1.2, z, w * k, 2.4, w * k, ZERO, [0.9, 0.35, 0.9], true); N.box(W0, x, i * 3 + 2.7, z, w * k * 1.5, 0.45, w * k * 1.5, ZERO, [1.5, 0.5, 0.25], true); } N.box(W0, x, n * 3 + 2, z, 0.2, 4, 0.2, ZERO, [2, 1.2, 0.3], true); };
        pagoda(-13, -34, 6, 5); pagoda(17, -46, 7, 4);
        for (const [x, z, sc] of [[-6.8, -8, 1.1], [7.4, -9.5, 1.25], [-9.5, -16, 1.4], [10.5, -18, 1.5]]) {          // cherry trees
          const wood = [0.06, 0.035, 0.05];
          B.tube(W0, [x, 0, z], [x + 0.2 * sc, 1.7 * sc, z], 0.2 * sc, 0.12 * sc, wood, { n: 8 });
          for (let i = 0; i < 6; i++) B.tube(W0, [x + 0.2 * sc, 1.6 * sc, z], [x + rnd(-1.4, 1.5) * sc, rnd(2.3, 3.1) * sc, z + rnd(-0.8, 0.8) * sc], 0.08 * sc, 0.03 * sc, wood, { n: 6 });
          for (let i = 0; i < 34; i++) B.ball(W0, x + rnd(-1.8, 1.9) * sc, rnd(2.2, 3.6) * sc, z + rnd(-1, 1) * sc, rnd(0.2, 0.42) * sc, scale([0.5, 0.13, 0.3], rnd(0.5, 1.2)), [0.2, 0.03, 0.11], 0.75, { N: 7, Mr: 5 });
        }
      },
    },
    "Bamboo grove": {
      fog: [0.03, 0.14, 0.1], mid: [0.015, 0.09, 0.08], top: [0.0, 0.015, 0.02], sun: [-0.2, 0.2, -1], suna: [1.0, 0.75, 0.25], sunb: [1.1, 1.0, 0.5], what: [0.17, 1, 0, 0],
      ridge: [0, 0, 0], key: [-0.5, 0.75, 0.6], keyc: [1.1, 1.0, 0.72], amb: [0.14, 0.26, 0.2], gnd: [0.07, 0.11, 0.06], back: [1.2, 0.95, 0.35],
      floor: { base: [0.022, 0.034, 0.024], line: [0.35, 1.2, 0.5], tile: [0.7, 0.7], gloss: 0.55, kind: 3 }, land: { base: [0.004, 0.014, 0.008], line: [0.12, 0.55, 0.25], hills: 3 }, weather: "leaf", code: 30,
      build(B, N, rnd) {
        for (let i = 0; i < 120; i++) {
          const z = -3.4 - Math.pow(rnd(0, 1), 1.3) * 17, x = rnd(-1, 1) * (6.5 - z * 0.75), r = rnd(0.05, 0.095), lean = rnd(-0.35, 0.35);
          if (Math.abs(x + 0.2 * z * -0.2) < 0.9 && z > -12) continue;                    // (the sun shows through)
          const deep = clamp01(-z / 22), col = mix3([0.07, 0.3, 0.1], [0.03, 0.16, 0.09], deep);
          let p = [x, -0.1, z];
          for (let k = 0; k < 8; k++) {
            const q = [x + lean * Math.pow((k + 1) / 8, 2), (k + 1) * 0.95, z];
            B.tube(W0, p, q, r, r * 0.98, scale(col, 0.8 + 0.3 * (k % 2)), { gloss: 0.25, n: 7, ends: false });
            B.tube(W0, add(q, [0, -0.025, 0]), add(q, [0, 0.025, 0]), r * 1.2, r * 1.2, col, { emit: scale([0.25, 1.3, 0.45], 1 - 0.6 * deep), n: 7, ends: false });
            if (k > 2) for (let j = 0; j < 3; j++) {
              const a = rnd(0, 6.28), d = [Math.cos(a), rnd(-0.5, 0.2), Math.sin(a)], tip = add(q, scale(d, rnd(0.35, 0.7))), w = [-d[2] * 0.045, 0.02, d[0] * 0.045], half = mix3(q, tip, 0.45);
              B.tri(add(q, [0, 0, 0]), add(half, w), tip, scale(col, 1.2), [0.01, 0.07, 0.02]); B.tri(q, tip, sub(half, w), scale(col, 1.2), [0.01, 0.07, 0.02]);
            }
            p = q;
          }
        }
        for (const [x, z] of [[-4.7, -2.6], [4.8, -2.8], [-5.4, -6], [5.6, -6.4]]) {             // paper lanterns on poles
          B.tube(W0, [x, 0, z], [x, 2.3, z], 0.04, 0.035, [0.08, 0.06, 0.03], { n: 6 });
          B.ball(W0, x, 2.05, z + 0.22, 0.2, [0.4, 0.25, 0.08], [1.9, 1.1, 0.3], 1.25, { N: 12, Mr: 8 });
        }
        for (let i = 0; i < 16; i++) B.ball(W0, rnd(-9, 9), 0, rnd(-3.2, -9), rnd(0.2, 0.6), [0.035, 0.045, 0.04], ZERO, 0.65, { N: 7, Mr: 5 });
      },
    },
    "Rooftops in the rain": {
      fog: [0.1, 0.03, 0.16], mid: [0.03, 0.015, 0.09], top: [0.005, 0.005, 0.025], sun: [0, 0.2, -1], suna: ZERO, sunb: ZERO, what: [0, 0, 0, 0],
      ridge: [0, 0, 0], key: [0.4, 0.8, 0.6], keyc: [0.75, 0.85, 1.15], amb: [0.17, 0.14, 0.32], gnd: [0.12, 0.05, 0.13], back: [1.3, 0.25, 0.9],
      floor: { base: [0.018, 0.02, 0.03], line: [0.15, 0.75, 1.1], tile: [1.4, 1.4], gloss: 1, kind: 2 }, land: { base: [0.004, 0.002, 0.01], line: [0.25, 0.1, 0.5], hills: 0, sunk: -30 }, weather: "rain", code: 0, deck: [9, -5.3], city: true, storm: true,
      build(B, N, rnd, A, T) {
        const grey = [0.05, 0.055, 0.075];
        B.box(W0, 0, 0.25, -5.2, 16, 0.5, 0.35, grey); B.box(W0, 0, 0.52, -5.2, 16, 0.04, 0.4, ZERO, [0.2, 1.3, 1.8]);
        A.signs = [];
        const neon = [[2.4, 0.2, 1.1], [0.2, 1.6, 2.4], [2.4, 1.4, 0.2], [0.3, 2.2, 0.9], [1.4, 0.4, 2.6]];
        for (let i = 0; i < 34; i++) {                       // the towers all round
          const z = -11 - rnd(0, 60), x = rnd(-1, 1) * (9 - z * 0.75), w = rnd(3, 7), h = rnd(1, 9) + -z * rnd(0.02, 0.24), top = h;
          B.box(W0, x, top / 2 - 15, z, w, top + 30, w, [0.012, 0.012, 0.022]);
          T.box(W0, x, top / 2 - 15, z, w * 1.003, top + 30, w * 1.003, ZERO, scale(neon[i % 5], 0.28), true);
          const pane = w / 9, lit = scale(i % 3 ? [1.5, 0.95, 0.4] : [0.4, 1.0, 1.4], 0.55);
          for (let a = -3; a <= 3; a++) for (let b = 1; b < 16; b++) if (rnd(0, 1) < 0.2 && top - b * 0.9 > -4) B.box(W0, x + a * pane * 1.25, top - b * 0.9, z + w / 2 + 0.01, pane * 0.7, 0.42, 0.02, ZERO, scale(lit, rnd(0.4, 1.1)));
          if (i % 2 === 0 && h > 2) A.signs.push({ x: x + rnd(-0.3, 0.3) * w, y: top - 0.7, z: z + w / 2 + 0.15, n: 2 + i % 4, s: rnd(0.7, 1.3), col: neon[(i * 3) % 5], g: Math.floor(rnd(0, 40)), flick: i % 5 === 0 });
          if (i % 3 === 0) N.box(W0, x, top + 2, z, 0.08, 4, 0.08, ZERO, [2, 0.3, 0.3], true);
        }
        // on this roof: a water tower, machines, pipes, a sign's back
        for (const [a, b] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) B.tube(W0, [-5.2 + a, 0, -3.6 + b], [-5.2 + a * 0.8, 1.9, -3.6 + b * 0.8], 0.05, 0.05, grey, { n: 6 });
        B.tube(W0, [-5.2, 1.9, -3.6], [-5.2, 3.5, -3.6], 0.85, 0.85, [0.09, 0.05, 0.04], { n: 18, ends: false }); B.tube(W0, [-5.2, 3.5, -3.6], [-5.2, 4.1, -3.6], 0.92, 0.02, [0.06, 0.05, 0.07], { n: 18, ends: false });
        for (const y of [2.2, 3.2]) B.tube(W0, [-5.2, y, -3.6], [-5.2, y + 0.05, -3.6], 0.87, 0.87, ZERO, { emit: [0.2, 1.1, 1.6], n: 18, ends: false });
        for (const [x, z, w, h] of [[4.9, -3.6, 1.5, 1.1], [3.1, -4.3, 0.9, 0.7], [-2.6, -4.4, 1.1, 0.8]]) { B.box(W0, x, h / 2, z, w, h, 0.9, grey); for (let i = 0; i < 5; i++) B.box(W0, x, h * (0.2 + i * 0.15), z + 0.46, w * 0.8, 0.025, 0.02, ZERO, [0.9, 0.25, 0.5]); }
        A.signs.push({ x: 4.9, y: 3.4, z: -3.9, n: 4, s: 0.62, col: neon[0], g: 12, flick: true });
        B.box(W0, 4.9, 2.45, -4.0, 0.75, 2.7, 0.1, [0.02, 0.01, 0.03]); N.box(W0, 4.9, 2.45, -4.0, 0.78, 2.74, 0.12, ZERO, neon[1], true);
      },
    },
    "Snowy pass": {
      fog: [0.08, 0.13, 0.24], mid: [0.025, 0.05, 0.14], top: [0.002, 0.005, 0.03], sun: [-0.45, 0.33, -1], suna: [0.75, 0.9, 1.2], sunb: [1.15, 1.25, 1.4], what: [0.1, 0, 1, 1],
      ridge: [0.55, 0.85, 1.3], key: [-0.5, 0.78, 0.6], keyc: [0.95, 1.05, 1.25], amb: [0.22, 0.28, 0.42], gnd: [0.2, 0.24, 0.32], back: [0.6, 0.95, 1.4],
      floor: { base: [0.15, 0.19, 0.27], line: [0.35, 0.85, 1.3], tile: [1.2, 1.2], gloss: 0.6, kind: 3 }, land: { base: [0.07, 0.1, 0.17], line: [0.25, 0.45, 0.8], hills: 9 }, weather: "snow", code: 0,
      build(B, N, rnd) {
        for (let i = 0; i < 46; i++) {
          const z = -4.2 - Math.pow(rnd(0, 1), 1.4) * 34, side = rnd(0, 1) < 0.5 ? -1 : 1, x = side * (2.2 + rnd(0, 1) * (6 - z * 0.7)), h = rnd(2.2, 4.8);
          B.tube(W0, [x, -0.3, z], [x, h * 0.3, z], 0.1, 0.08, [0.05, 0.04, 0.05], { n: 6 });
          for (let k = 0; k < 4; k++) {
            const y = h * (0.18 + k * 0.2), r = h * 0.25 * (1 - k * 0.21);
            B.tube(W0, [x, y, z], [x, y + h * 0.3, z], r, 0.02, [0.03, 0.1, 0.11], { n: 9, ends: false });
            B.tube(W0, [x, y + h * 0.1, z], [x, y + h * 0.305, z], r * 0.69, 0.02, [0.5, 0.6, 0.78], { n: 9, ends: false });
            B.tube(W0, [x, y - 0.01, z], [x, y + 0.02, z], r * 1.01, r * 0.98, ZERO, { emit: [0.06, 0.3, 0.45], n: 9, ends: false });
          }
        }
        for (let i = 0; i < 20; i++) B.ball(W0, rnd(-9, 9), -0.08, rnd(-3.4, -10), rnd(0.3, 0.8), [0.4, 0.48, 0.62], ZERO, 0.5, { N: 10, Mr: 6 });
        for (const s of [1, -1]) { B.tube(W0, [s * 4.3, 0, -2.6], [s * 4.3, 1.7, -2.6], 0.05, 0.05, [0.06, 0.05, 0.06], { n: 6 }); B.box(W0, s * 4.3, 1.75, -2.6, 0.26, 0.34, 0.26, [0.2, 0.1, 0.04], [2.4, 1.3, 0.45]); B.box(W0, s * 4.3, 1.97, -2.6, 0.4, 0.08, 0.4, [0.5, 0.6, 0.75]); }
      },
    },
    "Dojo": {
      fog: [0.1, 0.05, 0.03], mid: [0.05, 0.02, 0.02], top: [0.01, 0.005, 0.01], sun: [0, 0.3, -1], suna: ZERO, sunb: ZERO, what: [0, 0, 0, 0],
      ridge: [0, 0, 0], key: [-0.5, 0.75, 0.65], keyc: [1.25, 1.02, 0.78], amb: [0.26, 0.18, 0.16], gnd: [0.15, 0.08, 0.05], back: [1.4, 0.75, 0.3],
      floor: { base: [0.085, 0.04, 0.02], line: [1.3, 0.6, 0.2], tile: [2.6, 0.22], gloss: 0.95, kind: 1 }, land: null, veil: 0.5, weather: "fleck", code: 0,
      build(B, N, rnd, A) {
        const wood = [0.07, 0.035, 0.02], z = -4.6;
        B.box(W0, 0, 2.6, z - 0.3, 20, 5.6, 0.1, [0.03, 0.018, 0.014]);
        for (let i = -4; i <= 4; i++) {                     // paper screens, lit from behind
          if (i === 0) continue;
          const x = i * 1.72, warm = scale([1.15, 0.62, 0.24], 0.5 + 0.14 * Math.abs(Math.sin(i * 2.3)));
          B.box(W0, x, 1.45, z - 0.12, 1.5, 2.5, 0.03, [0.3, 0.2, 0.1], warm);
          for (let k = -2; k <= 2; k++) B.box(W0, x + k * 0.37, 1.45, z - 0.08, 0.03, 2.5, 0.04, wood);
          for (let k = 0; k < 6; k++) B.box(W0, x, 0.25 + k * 0.48, z - 0.08, 1.5, 0.03, 0.04, wood);
        }
        for (let i = -5; i <= 5; i++) B.box(W0, (i - Math.sign(i) * 0.5) * 1.72 || 0.86, 1.9, z, 0.15, 3.9, 0.2, wood);
        for (const y of [0.1, 2.85, 3.85]) B.box(W0, 0, y, z + 0.02, 20, 0.2, 0.24, wood);
        B.box(W0, 0, 2.73, z + 0.15, 20, 0.02, 0.02, ZERO, [2.2, 1.0, 0.3]);
        for (let i = -4; i <= 4; i++) B.box(W0, i * 2.2, 4.2, -1, 0.2, 0.26, 9, wood);
        B.box(W0, 0, 1.55, z - 0.1, 1.5, 2.5, 0.05, [0.05, 0.012, 0.012], [0.12, 0.01, 0.012]);          // the alcove: a scroll
        B.box(W0, 0, 1.6, z - 0.05, 0.85, 2.1, 0.02, [0.5, 0.42, 0.32], [0.3, 0.22, 0.14]);
        A.signs = [{ x: 0, y: 2.35, z: z + 0.02, n: 3, s: 0.62, col: [2.6, 0.35, 0.18], g: 21 }];
        for (const s of [1, -1]) {
          for (let k = 0; k < 4; k++) {                       // swords on their rack
            const y = 0.75 + k * 0.28;
            B.tube(W0, [s * 5.1 - 0.75, y, z + 0.5], [s * 5.1 + 0.75, y + 0.05, z + 0.5], 0.026, 0.02, [0.02, 0.02, 0.035], { gloss: 0.7, n: 8 });
            B.tube(W0, [s * 5.1 - 0.42, y + 0.005, z + 0.5], [s * 5.1 - 0.37, y + 0.005, z + 0.5], 0.05, 0.05, [0.5, 0.35, 0.08], { gloss: 0.6, n: 8 });
          }
          for (const dx of [-0.5, 0.5]) B.box(W0, s * 5.1 + dx, 0.95, z + 0.45, 0.07, 1.7, 0.12, wood);
          for (const [x, zz] of [[2.6, -2.4], [5.2, -1.2]]) { B.tube(W0, [s * x, 4.2, zz], [s * x, 3.5, zz], 0.012, 0.012, wood, { n: 5 }); B.ball(W0, s * x, 3.2, zz, 0.25, [0.4, 0.12, 0.06], [1.9, 0.55, 0.2], 1.25, { N: 14, Mr: 9 }); }
        }
      },
    },
    "Harbour at sunset": {
      fog: [0.28, 0.06, 0.16], mid: [0.16, 0.025, 0.2], top: [0.01, 0.003, 0.05], sun: [0.16, 0.13, -1], suna: [1.0, 0.12, 0.28], sunb: [1.1, 0.7, 0.14], what: [0.24, 1, 0.8, 0],
      ridge: [0, 0, 0], key: [0.5, 0.65, 0.7], keyc: [1.25, 0.82, 0.66], amb: [0.24, 0.13, 0.28], gnd: [0.16, 0.06, 0.09], back: [1.7, 0.6, 0.3],
      floor: { base: [0.06, 0.028, 0.03], line: [1.5, 0.45, 0.3], tile: [3.2, 0.3], gloss: 0.75, kind: 1 }, land: { base: [0.03, 0.01, 0.045], line: [0.3, 0.9, 0.9], sea: true, hills: 0 }, weather: null, code: 0, city: true, deck: [9.5, -5.4],
      build(B, N, rnd) {
        const wood = [0.05, 0.03, 0.035];
        for (let i = -4; i <= 4; i++) { B.tube(W0, [i * 1.9, -1.5, -5.2], [i * 1.9, 1.0, -5.2], 0.13, 0.12, wood, { n: 10 }); B.tube(W0, [i * 1.9, 0.86, -5.2], [i * 1.9, 0.92, -5.2], 0.14, 0.14, ZERO, { emit: [1.8, 0.5, 0.3], n: 10, ends: false });
          if (i < 4) for (let k = 0; k < 6; k++) { const y = (t) => 0.8 - 0.32 * Math.sin(Math.PI * t); B.tube(W0, [(i + k / 6) * 1.9, y(k / 6), -5.2], [(i + (k + 1) / 6) * 1.9, y((k + 1) / 6), -5.2], 0.03, 0.03, [0.12, 0.08, 0.06], { n: 5, ends: false }); } }
        for (const s of [1, -1]) { B.tube(W0, [s * 4.9, 0, -4.2], [s * 4.9, 3.2, -4.2], 0.07, 0.05, [0.03, 0.03, 0.045], { n: 8 }); B.ball(W0, s * 4.9, 3.35, -4.2, 0.19, [0.4, 0.3, 0.15], [2.6, 1.6, 0.7], 1, { N: 12, Mr: 8 }); }
        const boat = (x, z, L, sail) => {                   // junks at anchor, lanterns at the mast
          N.box(W0, x, 0.1, z, L, 1.1, L * 0.3, ZERO, [1.1, 0.5, 0.4], true); B.box(W0, x, 0.1, z, L * 0.99, 1.08, L * 0.29, [0.015, 0.008, 0.02]);
          B.tube(W0, [x, 0.5, z], [x, L * 1.25, z], 0.09, 0.05, [0.03, 0.02, 0.03], { n: 6 }); B.ball(W0, x, L * 1.28, z, 0.16, ZERO, [2.5, 1.4, 0.4]);
          for (let k = 0; k < 6; k++) { const y0 = 1 + k * L * 0.17, w0 = L * (0.62 - k * 0.06), w1 = L * (0.56 - k * 0.06), q = [[x - w0 * 0.35, y0, z], [x + w0 * 0.65, y0 + 0.2, z], [x + w1 * 0.65, y0 + L * 0.155, z], [x - w1 * 0.35, y0 + L * 0.15, z]]; B.tri(q[0], q[1], q[2], sail, scale(sail, 0.35)); B.tri(q[0], q[2], q[3], sail, scale(sail, 0.35)); }
        };
        boat(-11, -24, 6.5, [0.4, 0.06, 0.08]); boat(13.5, -36, 8, [0.32, 0.08, 0.2]); boat(-24, -55, 9, [0.3, 0.1, 0.1]);
        for (const [x, zz, w] of [[-4.6, -3.6, 0.8], [-5.5, -3.2, 0.65], [4.2, -3.3, 0.7]]) { B.box(W0, x, w / 2, zz, w, w, w, [0.09, 0.05, 0.035]); N.box(W0, x, w / 2, zz, w * 1.01, w * 1.01, w * 1.01, ZERO, [1.0, 0.35, 0.2], true); }
      },
    },
    "Training hall": {
      fog: [0.02, 0.07, 0.06], mid: [0.005, 0.035, 0.035], top: [0.0, 0.01, 0.015], sun: [0, 0.3, -1], suna: ZERO, sunb: ZERO, what: [0, 0, 0, 0],
      ridge: [0, 0, 0], key: [0.2, 0.85, 0.6], keyc: [1.1, 1.15, 1.1], amb: [0.2, 0.28, 0.27], gnd: [0.08, 0.16, 0.13], back: [0.4, 1.2, 0.85],
      floor: { base: [0.012, 0.025, 0.024], line: [0.2, 1.5, 0.85], tile: [0.5, 0.5], gloss: 0.8, kind: 0 }, land: null, weather: null, code: 110,
      build(B, N) {
        for (let i = 0; i < 9; i++) N.box(W0, 0, 3, -6 - i * 6, 22, 11, 0.02, ZERO, scale([0.15, 1.1, 0.65], Math.pow(0.8, i)), true);
        for (const s of [1, -1]) for (let i = 0; i < 12; i++) { N.box(W0, s * 11, 3, -3 - i * 4, 0.6, 11, 0.6, ZERO, scale([0.15, 1.2, 1.0], Math.pow(0.86, i)), true); }
        for (let i = -5; i <= 5; i++) for (const y of [-2.5, 8.5]) N.box(W0, i * 2.2, y, -27, 0.03, 0.03, 46, ZERO, [0.06, 0.45, 0.28], true);
      },
    },
  };

  const CODE = [0.15, 1.3, 0.45], TIP = [1.2, 2.0, 1.5], WATER = [0.5, 0.75, 1.1];

  // --- the renderer -----------------------------------------------------------------------
  class FightRenderer extends Renderer {
    constructor(canvas) {
      super(canvas);
      const gl = this.gl;
      this.body = shader(gl, BODY_VS, BODY_FS);
      this.ghost = shader(gl, GHOST_VS, GHOST_FS);
      this.wire = shader(gl, WIRE_VS, WIRE_FS);
      this.floor = shader(gl, PLANE_VS, FLOOR_FS);
      this.field = shader(gl, PLANE_VS, LAND_FS);
      this.heaven = shader(gl, SKY_VS, SKY_FS);
      this.bodies = [0, 1].map(() => new Batch(gl, this.body, LAYOUT));
      this.meshes = this.bodies.map((b) => new Mesh(b));
      this.parts = new Map();                                                  // the parts that keep their shape (fightparts.js), by name
      this.things = new Batch(gl, this.body, LAYOUT);                         // what flies about: throwing stars
      this.ghosts = [];
      for (let i = 0; i < 8; i++) this.ghosts.push({ batch: new Batch(gl, this.ghost, LAYOUT), life: 0, parts: [] });
      const lit = [["a_pos", 3], ["a_nrm", 3], ["a_col", 3], ["a_emit", 3], ["a_box", 3], ["a_mat", 1]];
      this.scene = new Batch(gl, this.lit, lit);
      this.wires = new Batch(gl, this.wire, lit);
      this.windows = new Batch(gl, this.lit, lit);                            // wires with windows lit in them: towers
      this.veil = new Batch(gl, this.shade, [["a_pos", 3], ["a_col", 4]]);
      this.deck = new Batch(gl, this.floor, [["a_pos", 3]]);
      this.ground_mesh = new Batch(gl, this.field, [["a_pos", 3]]);
      this.poses = new Map();
      this.weather = []; this.code = [];
      this.walls = { "-1": 0, 1: 0 };                                          // how brightly each wall is lit by a blow
      this.shock = [0, 9, 0, 0];
      this.swing = 0; this.bolt = 0; this.lamp = [0, 0, 0, 0];
      this.seen = new WeakSet();
    }

    set_arena(name) {
      if (this.arena_name === name) return;
      this.arena_name = name;
      const A = this.arena = ARENAS[name], rnd = seeded(name);
      A.signs = [];
      for (const b of [this.scene, this.wires, this.windows, this.ground_mesh, this.deck]) { b.clear(); b.kept = false; }
      A.build(new Builder(this.scene), new Builder(this.wires), rnd, A, new Builder(this.windows));
      const [X, Z0] = A.deck || [16, -16], Z1 = 14;
      this.edge = [X, Z0, Z1];
      for (const [x, z] of [[-X, Z0], [X, Z0], [X, Z1], [-X, Z0], [X, Z1], [-X, Z1]]) this.deck.vertex(x, 0, z);
      if (A.land) {
        const y0 = A.land.sunk || SUNK, step = 4;
        const h = (x, z) => {
          if (!A.land.hills) return y0;
          const out = clamp01((Math.max(Math.abs(x) - 6, -z - 12)) / 26);
          return y0 + A.land.hills * out * out * Math.max(0, 0.6 + 0.4 * Math.sin(x * 0.13 + z * 0.07) + 0.35 * Math.sin(z * 0.19 - x * 0.05));
        };
        for (let z = -260; z < 20; z += step) for (let x = -160; x < 160; x += step)
          for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { const a = x + i * step, b = z + j * step; this.ground_mesh.vertex(a, h(a, b), b); }
      }
      const many = { petal: 70, leaf: 50, snow: 260, rain: 320, fleck: 70 }[A.weather] || 0;
      this.weather = [];
      for (let i = 0; i < many; i++) this.weather.push({ x: rnd(-8, 8), y: rnd(0, 5.5), z: rnd(-7, 1.6), a: rnd(0, 6.28), s: rnd(0.7, 1.3) });
      this.code = [];
      for (let i = 0; i < A.code; i++) this.code.push({ x: rnd(-30, 30), y: rnd(0, 22), z: rnd(-50, -15), v: rnd(3, 8), g: Math.floor(rnd(0, 64)), n: Math.floor(rnd(4, 10)) });
      for (const g of this.ghosts) g.life = 0;
    }

    pose_of(f, i) {
      let p = this.poses.get(f);
      if (!p) { p = new Pose(f, i); this.poses.set(f, p); }
      return p;
    }

    // One corner of light. (Written straight into the buffer: there are many thousands a picture.)
    light(x, y, z, c, a) {
      const i = this.glows.room(1), d = this.glows.data;
      d[i] = x; d[i + 1] = y; d[i + 2] = z; d[i + 3] = c[0]; d[i + 4] = c[1]; d[i + 5] = c[2]; d[i + 6] = a;
    }
    glow_tri(a, b, c, col, aa, ab, ac) { this.light(a[0], a[1], a[2], col, aa); this.light(b[0], b[1], b[2], col, ab); this.light(c[0], c[1], c[2], col, ac); }
    point(x, y, z, c, a, size, glyph) {
      const i = this.points.room(1), d = this.points.data;
      d[i] = x; d[i + 1] = y; d[i + 2] = z; d[i + 3] = c[0]; d[i + 4] = c[1]; d[i + 5] = c[2]; d[i + 6] = a; d[i + 7] = size; d[i + 8] = glyph;
    }
    dot(p, col, size, alpha) { if (alpha > 0) this.point(p[0], p[1], p[2], col, Math.min(1.5, alpha), size, -1); }
    // A thin strip of light from a to b, turned to the camera.
    strip(a, b, w, col, aa, ab) { this.beam(a[0], a[1], a[2], b[0], b[1], b[2], w, col, aa, ab); }
    beam(ax, ay, az, bx, by, bz, w, col, aa, ab) {
      const e = this.eye, dx = bx - ax, dy = by - ay, dz = bz - az, ex = e[0] - ax, ey = e[1] - ay, ez = e[2] - az;
      let x = dy * ez - dz * ey, y = dz * ex - dx * ez, z = dx * ey - dy * ex;
      const k = w / 2 / (Math.sqrt(x * x + y * y + z * z) || 1);
      x *= k; y *= k; z *= k;
      this.light(ax, ay, az, col, aa); this.light(ax - x, ay - y, az - z, col, 0); this.light(bx - x, by - y, bz - z, col, 0);
      this.light(ax, ay, az, col, aa); this.light(bx - x, by - y, bz - z, col, 0); this.light(bx, by, bz, col, ab);
      this.light(ax, ay, az, col, aa); this.light(bx, by, bz, col, ab); this.light(bx + x, by + y, bz + z, col, 0);
      this.light(ax, ay, az, col, aa); this.light(bx + x, by + y, bz + z, col, 0); this.light(ax + x, ay + y, az + z, col, 0);
    }

    // fight: a SmoothFight; dt: seconds since the last picture; view: { menu, hurt }
    draw(fight, { dt = 0, menu = false, hurt = 0, paused = false } = {}) {
      const gl = this.gl, canvas = this.canvas;
      const ratio = Math.min(this.sharpness ?? 2, window.devicePixelRatio || 1);
      const W = Math.max(8, Math.round(canvas.clientWidth * ratio)), H = Math.max(8, Math.round(canvas.clientHeight * ratio));
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      this.post.resize(W, H);
      if (paused) dt = 0;
      this.time += dt;
      const t = this.time, speed = fight.freeze > 0 ? 0.08 : fight.time_scale, gdt = dt * speed;
      this.set_arena(ARENA_NAMES[fight.arena]);
      const A = this.arena;

      const men = fight.fighters;
      for (const f of this.poses.keys()) if (!men.includes(f)) this.poses.delete(f);
      const poses = men.map((f, i) => this.pose_of(f, i).solve(gdt, t));

      this.look(fight, dt, t, W / H, menu);
      const { eye, vp } = this;

      // --- this frame's shapes
      this.shades.clear(); this.glows.clear(); this.points.clear(); this.things.clear();
      for (const b of [this.glows, this.points, this.things, ...this.bodies]) b.kept = false;
      this.lamp[3] = Math.max(0, this.lamp[3] - gdt * 9 - dt * 1.5);
      for (const fl of fight.flashes) if (!this.seen.has(fl) && fl[3] >= 1.8) this.lamp = [fl[0] * K, (GROUND - fl[1]) * K, 0.3, Math.max(this.lamp[3], fl[2] * 9)];
      men.forEach((f, i) => {
        const b = this.bodies[i], p = poses[i], gone = fight.gone(f);
        b.clear();
        const next = f.plan[0], power = !!(next && (next.power || (next.tag === "attack" && !next.hit && f.plan[1] && f.plan[1].power))) && f.doing !== "down";
        p.heat = mix(p.heat || 0, f.rushing ? 1 : power ? 0.8 : f.focus >= 1 ? 0.35 + 0.15 * Math.sin(t * 6) : 0, 1 - Math.exp(-dt * 12));
        if (gone < 1) p.build(this.meshes[i], gone, p.heat);
        this.feet(p, gone);
        this.trails(fight, p, gdt);
        this.afterimages(b, p, f, dt, gone);
        if (p.heat > 0.3 && gone === 0 && !paused) this.aura(p, t);
      });
      this.flying(fight, t);
      this.effects(fight, gdt);
      this.light_walls(fight, dt, t);
      this.air(A, gdt, dt, t);
      for (const s of A.signs) for (let i = 0; i < s.n; i++) {
        const on = s.flick && Math.sin(t * 31 + i) * Math.sin(t * 7.3) > 0.72 ? 0.15 : 1;
        this.points.vertex(s.x, s.y - i * s.s * 1.02, s.z, s.col[0], s.col[1], s.col[2], 0.8 * on, s.s, (s.g + i * 13) % 45);
      }
      this.bolt = Math.max(0, this.bolt - dt * 2.4);

      // --- the picture: the sky; the world upside down under the floor; the floor; the world
      this.post.begin();
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND);
      gl.useProgram(this.heaven.p);
      const set = (P, values) => { for (const [k, v] of Object.entries(values)) { const at = P.u[k]; if (at == null) continue; if (typeof v === "number") gl.uniform1f(at, v); else if (v.length === 2) gl.uniform2fv(at, v); else if (v.length === 3) gl.uniform3fv(at, v); else if (v.length === 4) gl.uniform4fv(at, v); else gl.uniformMatrix4fv(at, false, v); } };
      const bolt = this.bolt * (0.6 + 0.4 * Math.sin(t * 70));
      set(this.heaven, { u_inv: m4.invert(vp), u_sun: A.sun, u_fog: A.fog, u_mid: A.mid, u_top: A.top, u_suna: A.suna, u_sunb: A.sunb, u_what: A.what, u_ridge: A.ridge, u_time: t, u_bolt: bolt });
      gl.depthMask(false);
      gl.bindVertexArray(this.skyquad);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.depthMask(true);

      const under = m4.mul(vp, new Float32Array([1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
      gl.enable(gl.SCISSOR_TEST);                           // (only where the floor can be)
      gl.scissor(0, 0, W, this.horizon_of_floor(H));
      this.world(set, under, [eye[0], -eye[1], eye[2]], H, t, 0.8, bolt);
      gl.disable(gl.SCISSOR_TEST);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      if (A.land) {
        gl.useProgram(this.field.p);
        set(this.field, { u_vp: vp, u_eye: eye, u_fog: A.fog, u_base: A.land.base, u_line: A.land.line, u_kind: A.land.sea ? 1 : 0, u_time: t, u_sun: norm(A.sun), u_sunc: A.sunb, u_deck: this.edge });
        this.ground_mesh.draw(); this.ground_mesh.kept = true;
      }
      gl.enable(gl.BLEND);
      gl.useProgram(this.floor.p);
      const lift = (p) => Math.exp(-Math.max(0, Math.min(p.J.fl2[1], p.J.bl2[1])) * 1.6);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      set(this.floor, { u_vp: vp, u_eye: eye, u_fog: A.fog, u_base: add(A.floor.base, scale([0.1, 0.1, 0.14], bolt)), u_line: A.floor.line, u_tile: A.floor.tile, u_gloss: A.floor.gloss, u_kind: A.floor.kind, u_side: SIDE, u_time: t,
        u_men: [poses[0].H[0], lift(poses[0]) * (1 - fight.gone(men[0])), poses[1].H[0], lift(poses[1]) * (1 - fight.gone(men[1]))], u_ca: TEAM[0], u_cb: TEAM[1], u_shock: this.shock, u_lamp: this.lamp });
      this.deck.draw(); this.deck.kept = true;
      gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.useProgram(this.shade.p);
      gl.uniformMatrix4fv(this.shade.u.u_vp, false, vp);
      this.shades.draw();
      gl.depthMask(true);
      this.world(set, vp, eye, H, t, 1, bolt);

      const slow = clamp01((1 - fight.time_scale) * 0.9) * (0.35 + 0.65 * Math.max(fight.cinema, fight.over && fight.banner && fight.banner[0] === "K.O." ? 0.8 : 0));
      this.post.end({ slow, time: t, flash: Math.min(0.5, fight.whiteout * 0.4) + bolt * 0.05, hurt });
      fight.flashes.forEach((f) => this.seen.add(f));
    }

    // A part sculpted before, or sculpted now. Those not seen for longest make room.
    part({ key, make }) {
      let part = this.parts.get(key);
      if (part) { this.parts.delete(key); this.parts.set(key, part); return part; }
      const gl = this.gl, b = new Batch(gl, this.body, LAYOUT), g = new Batch(gl, this.ghost, LAYOUT);
      make(new Mesh(b));
      g.data = b.data; g.n = b.n;
      g.upload(); b.upload();
      part = { body: b, ghost: g };
      this.parts.set(key, part);
      if (this.parts.size > 48) { const [old, { body, ghost }] = this.parts.entries().next().value; this.parts.delete(old); for (const x of [body, ghost]) { gl.deleteBuffer(x.buf); gl.deleteVertexArray(x.vao); } }
      return part;
    }

    // Everything above the floor, seen through vp (the right way up, or mirrored in the floor).
    world(set, vp, eye, H, t, dim, bolt) {
      const gl = this.gl, A = this.arena, key = norm(A.key), keyc = add(A.keyc, scale([0.8, 0.9, 1.3], bolt));
      const added = () => {                                  // the wires and towers far off
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
      gl.useProgram(this.wire.p);
      set(this.wire, { u_vp: vp, u_eye: eye, u_fogd: 0.014, u_dim: dim * 0.62 });
      this.wires.draw(); this.wires.kept = true;
      gl.useProgram(this.lit.p);
      gl.uniform1f(this.lit.u.u_fogd, 0.03);
      this.windows.draw(); this.windows.kept = true;
      if (A.city) {
        if (!this.city.kept) { this.build_city([0, 0, 0]); }
        gl.uniform1f(this.lit.u.u_fogd, 0.0016);
        this.city.draw(); this.city.kept = true;
      }
      gl.disable(gl.BLEND); gl.depthMask(true);
      };
      gl.disable(gl.BLEND); gl.depthMask(true);
      gl.useProgram(this.lit.p);
      set(this.lit, { u_vp: vp, u_eye: eye, u_fog: A.fog, u_light: key, u_fogd: 0.012, u_sun: norm(A.sun) });
      this.scene.draw(); this.scene.kept = true;
      added();
      // a veil just behind the two of them: what is further off is darker, so they stand out
      const V = this.veil, k = A.veil ?? 0.42;
      if (!V.n) for (const [y0, y1, a0, a1] of [[0, 0.5, 0, 1], [0.5, 30, 1, 1]]) for (const [x, y, a] of [[-60, y0, a0], [60, y0, a0], [60, y1, a1], [-60, y0, a0], [60, y1, a1], [-60, y1, a1]]) V.vertex(x, y, -2.62, 0, 0, 0, a);
      for (let i = 0; i < V.n; i++) V.data[i * 7 + 6] = V.data[i * 7 + 1] > 0.1 ? k : 0;
      gl.enable(gl.BLEND); gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      gl.useProgram(this.shade.p);
      gl.uniformMatrix4fv(this.shade.u.u_vp, false, vp);
      V.draw();
      gl.disable(gl.BLEND); gl.depthMask(true);
      gl.useProgram(this.body.p);
      set(this.body, { u_vp: vp, u_eye: eye, u_key: key, u_keyc: keyc, u_sky: A.amb, u_gnd: A.gnd, u_back: A.back, u_lamp: this.lamp, u_dim: dim, u_glow: [0, 0, 0, 0], u_eyes: [0, 0, 0, 0] });
      for (const b of this.bodies) { b.draw(); b.kept = true; }          // (drawn twice, sent once)
      this.things.draw(); this.things.kept = true;
      for (const p of this.poses.values()) if (p.rigid && p.gone < 1) {
        set(this.body, { u_glow: [...p.glow, 1], u_eyes: [...p.eyes, p.gone], u_rim: p.rim });
        for (const q of p.rigid) { gl.uniformMatrix4fv(this.body.u.u_part, false, q.m); this.part(q).body.redraw(); }
      }
      // added light
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
      gl.useProgram(this.ghost.p);
      for (const g of this.ghosts) if (g.life > 0) { set(this.ghost, { u_vp: vp, u_eye: eye, u_dim: dim * g.life * g.life, u_part: SAME, u_glow: [0, 0, 0, 0] }); g.batch.draw(); g.batch.kept = true;
        gl.uniform4f(this.ghost.u.u_glow, g.rim[0], g.rim[1], g.rim[2], 1);
        for (const q of g.parts) { gl.uniformMatrix4fv(this.ghost.u.u_part, false, q.m); this.part(q).ghost.redraw(); } }
      gl.useProgram(this.glow.p);
      gl.uniformMatrix4fv(this.glow.u.u_vp, false, vp);
      this.glows.draw(); this.glows.kept = true;
      gl.useProgram(this.dots.p);
      gl.uniformMatrix4fv(this.dots.u.u_vp, false, vp);
      gl.uniform1f(this.dots.u.u_scale, (H * this.proj5) / 2);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.glyphs);
      gl.uniform1i(this.dots.u.u_glyphs, 0);
      this.points.draw(); this.points.kept = true;
      gl.depthMask(true); gl.disable(gl.BLEND);
    }

    // How high up the picture the floor's far edge comes.
    horizon_of_floor(H) {
      let y = 0;
      for (const x of [-1, 1]) { const p = this.to_screen([x * this.edge[0], 0, this.edge[1]]); if (!p) return H; y = Math.max(y, (1 - p[1]) * H); }
      return Math.max(0, Math.min(H, Math.ceil(y) + 1));
    }

    // Where a point of the world is on the screen, as shares of its width and height (from the top).
    to_screen(p) {
      const m = this.vp;
      if (!m) return null;
      const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
      if (w <= 0) return null;
      return [(m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w * 0.5 + 0.5, 0.5 - (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w * 0.5];
    }

    // The camera: what the engine's own camera frames, from a little above; in the slow motion of a
    // combo or a knockout it swings round the two of them.
    look(fight, dt, t, aspect, menu) {
      const FOV = 36, tan = Math.tan(FOV * Math.PI / 360);
      const [u, v, z] = fight.camera;
      const high = 2.06 / z * K;
      let d = high / 2 / tan;
      if (aspect < fight.width) d *= fight.width / aspect;                        // (a narrow screen: from further off)
      const out = fight.over > 0 && fight.banner && fight.banner[0] === "K.O.";
      const me = fight.fighters.findIndex((f) => f.rushing);
      let want = Math.sin(t * 0.21) * 0.07, rise = 0.075 + 0.015 * Math.sin(t * 0.17);
      if (menu) { want = Math.sin(t * 0.3) * 0.3; rise = 0.09; }
      else if (me >= 0) want = (me ? 1 : -1) * 0.5;
      else if (out) { want = (fight.loser === fight.fighters[0] ? -1 : 1) * 0.62; rise = 0.05; d *= 0.92; }
      this.swing += (want - this.swing) * (1 - Math.exp(-dt * (Math.abs(want) > 0.4 ? 2.1 : 2.8)));
      this.rise = this.rise == null ? rise : this.rise + (rise - this.rise) * (1 - Math.exp(-dt * 2));
      const T = [u * K, (GROUND - v) * K, 0];
      // Nobody leaves the picture: further off if the two need more room, then across and up to hold them.
      let x0 = 1e9, x1 = -1e9, y1 = 0;
      for (const p of this.poses.values()) for (const n of ["head", "hip", "shoulder", "fl2", "bl2"]) {
        const j = p.J && p.J[n];
        if (j && Number.isFinite(j[0])) { x0 = Math.min(x0, j[0]); x1 = Math.max(x1, j[0]); y1 = Math.max(y1, j[1]); }
      }
      const fit = [0, 0, 1];
      if (x1 >= x0 && !menu) {
        x0 -= 0.35; x1 += 0.35; y1 += 0.6;                                        // (room above for the bars)
        const need = Math.max(1, (x1 - x0) / (2 * d * tan * aspect), (y1 + 0.2) / (2 * d * tan));
        const hh = d * need * tan, hw = hh * aspect;
        fit[2] = need;
        fit[0] = Math.max(x1 - hw, Math.min(x0 + hw, T[0])) - T[0];
        fit[1] = Math.max(0, y1 - hh - T[1]);
      }
      if (!this.fit || dt <= 0) this.fit = fit;
      else for (let i = 0; i < 3; i++) this.fit[i] += (fit[i] - this.fit[i]) * (1 - Math.exp(-dt * (Math.abs(fit[i] - (i === 2 ? 1 : 0)) > Math.abs(this.fit[i] - (i === 2 ? 1 : 0)) ? 11 : 3)));
      T[0] += this.fit[0]; T[1] += this.fit[1]; d *= this.fit[2];
      const a = this.swing, p = this.rise;
      let eye = add(T, scale([Math.sin(a) * Math.cos(p), Math.sin(p), Math.cos(a) * Math.cos(p)], d));
      eye[1] = Math.max(0.25, eye[1]);
      const proj = m4.perspective(FOV * Math.PI / 180, aspect, 0.1, 900);
      this.eye = eye; this.proj5 = proj[5];
      this.vp = m4.mul(proj, m4.look_at(eye, T, [0, 1, 0]));
    }

    // Soft shadows where the feet, the hips and the hands are near the floor.
    feet(p, gone) {
      const F = { r: [1, 0, 0], f: [0, 0, 1] };
      for (const [n, w, k] of [["fl2", 0.5, 0.7], ["bl2", 0.5, 0.7], ["hip", 1.1, 0.55], ["head", 0.6, 0.35], ["fa2", 0.35, 0.3], ["ba2", 0.35, 0.3]]) {
        const j = p.J[n], near = Math.exp(-Math.max(0, j[1]) * (n === "hip" ? 0.7 : 2.4));
        this.shadow([j[0], 0.004, j[2]], F, w * (1.4 - 0.4 * near), w * 0.7 * (1.4 - 0.4 * near), k * near * (1 - gone));
      }
    }

    // The sweep of a striking hand, foot or blade.
    trails(fight, p, dt) {
      const f = p.f, m = f.plan[0], kind = m ? m.hit || m.swing : null, now = kind ? p.striking(kind) : null;
      for (const s of p.trail) s.age += dt;
      p.trail = p.trail.filter((s) => s.age < 0.2);
      if (now && dt > 0) {
        const last = p.trail[p.trail.length - 1];
        p.trail.push({ at: now, age: 0, cut: !last || last.kind !== kind || last.move !== m, kind, move: m });
      }
      const tc = TEAM[p.team], white = [1.2, 1.2, 1.3];
      for (let i = 1; i < p.trail.length; i++) {
        const A = p.trail[i - 1], B = p.trail[i];
        if (B.cut) continue;
        const ka = 1 - A.age / 0.2, kb = 1 - B.age / 0.2;
        if (A.at.length === 2) {
          const v = (q, c, k) => this.glows.vertex(q[0], q[1], q[2], c[0], c[1], c[2], k);
          const [a0, a1] = A.at, [b0, b1] = B.at, c = scale(tc, 1.6);
          v(a0, c, 0); v(a1, c, ka * 0.75); v(b1, c, kb * 0.75); v(a0, c, 0); v(b1, c, kb * 0.75); v(b0, c, 0);
          this.strip(a1, b1, 0.04, white, ka, kb);
        } else {
          this.strip(A.at[0], B.at[0], 0.3 * kb, tc, ka * 0.8, kb * 0.8);
          this.strip(A.at[0], B.at[0], 0.07 * kb, white, ka * 0.8, kb * 0.8);
        }
      }
    }

    // Afterimages, left behind in combos, leaps and runs.
    afterimages(b, p, f, dt, gone) {
      const fast = f.rushing || (f.plan[0] && (f.plan[0].flip || f.plan[0].arc > 0.2 || f.plan[0].wallrun));
      p.since = (p.since || 0) + dt;
      if (fast && !gone && dt > 0 && p.since > 0.07) {
        p.since = 0;
        const g = this.ghosts.reduce((a, c) => (c.life < a.life ? c : a)), G = g.batch, size = b.n * b.stride;
        if (G.data.length < size) G.data = new Float32Array(Math.ceil(size * 1.3));
        G.data.set(b.data.subarray(0, size)); G.n = b.n; G.kept = false;
        g.life = f.rushing ? 0.9 : 0.6; g.team = p.team; g.parts = p.rigid; g.rim = p.rim;
      }
      for (const g of this.ghosts) if (g.team === p.team) g.life = Math.max(0, g.life - dt * 2.1);
    }

    // Motes of light streaming up off a fighter gathering its power.
    aura(p, t) {
      const tc = TEAM[p.team];
      for (let i = 0; i < 26; i++) {
        const q = (t * 1.3 + i * 0.6180339) % 1, a = i * 2.39996 + t * 1.5, r = 0.34 + 0.12 * Math.sin(i * 5 + t * 3);
        this.dot([p.H[0] + Math.cos(a) * r, q * 2.1, p.H[2] + Math.sin(a) * r], tc, 0.05 + 0.05 * (1 - q), Math.sin(q * Math.PI) * p.heat);
      }
      this.dot([p.H[0], p.H[1] + 0.2, p.H[2] - 0.3], tc, 2.6, 0.12 * p.heat);
    }

    // Throwing stars.
    flying(fight, t) {
      const mesh = new Mesh(this.things);
      for (const [u, v, , thrower] of fight.stars) {
        const c = [u * K, (GROUND - v) * K, 0.05], tc = TEAM[fight.fighters.indexOf(thrower)] || TEAM[0];
        mesh.rim = tc; mesh.fade = 0;
        for (let i = 0; i < 4; i++) { const a = t * 25 + i * Math.PI / 2; mesh.strand([c, add(c, [Math.cos(a) * 0.1, Math.sin(a) * 0.1, 0])], [0, 0, 1], 0.026, 0.003, [0.7, 0.75, 0.85], { e: scale(tc, 0.8), flat: 0.25, g: 0.7, M: 5 }); }
        this.dot(c, tc, 0.5, 0.6);
      }
    }

    // The engine's sparks, dust, motes and rings, and the flash of each blow.
    effects(fight, dt) {
      const hue = { white: [1.3, 1.2, 1.0], fighterA: TEAM[0], fighterB: TEAM[1], spec1: [1.6, 0.9, 0.25], box: [0.45, 0.42, 0.5] };
      const at = (u, v, z = 0) => [u * K, (GROUND - v) * K, z];
      for (const [u, v, du, dv, life, full, kind, colour] of fight.fx.particles) {
        const k = clamp01(life / full), z = (((full * 7919.7) % 1) - 0.5) * (kind === "dust" ? 0.9 : 0.7), c = hue[colour] || hue.white, p = at(u, v, z);
        if (kind === "spark") { this.strip(p, at(u - du * 1.5, v - dv * 1.5, z * 0.8), 0.035, scale(c, 1.5), 0.3 + k, 0); this.dot(p, c, 0.07, k); }
        else if (kind === "mote") this.dot(p, scale(c, 1.4), 0.1, k);
        else if (kind === "dust") this.dot([p[0], p[1] + 0.05 + 0.1 * (1 - k), z], this.arena.floor.line.map((x) => x * 0.35 + 0.15), 0.35 + 0.5 * (1 - k), 0.22 * k);
      }
      for (const [u, v, age, life, colour, growth] of fight.fx.rings) {
        const k = clamp01(1 - age / life), r = (0.03 + growth * age) * K, c = hue[colour] || hue.white, o = at(u, v, 0.05), N = 36;
        for (let i = 0; i < N; i++) {
          const a0 = i / N * Math.PI * 2, a1 = (i + 1) / N * Math.PI * 2, q = (a) => add(o, [Math.cos(a) * r, Math.sin(a) * r, 0]);
          if (o[1] < 0.1 && Math.sin(a0) < 0) continue;
          this.strip(q(a0), q(a1), 0.06 + 0.06 * k, c, k * 0.9, k * 0.9);
        }
        if (!this.ring_seen) this.ring_seen = new WeakSet();
      }
      for (const r of fight.fx.rings) if (!this.ring_seen.has(r)) {
        this.ring_seen.add(r);
        if (Math.abs(Math.abs(r[0]) - WALL) < 0.02) this.walls[Math.sign(r[0])] = 1;                  // into the wall
        if (r[1] >= GROUND - 0.02 || r[5] >= 0.14) this.shock = [r[0] * K, 0, 1.2, 0];                // down on the floor
      }
      this.shock[1] += dt; this.shock[2] = Math.max(0, this.shock[2] - dt * 2.2);
      for (const [u, v, size, n] of fight.flashes) {
        const k = clamp01(n / 3), o = at(u, v, 0.25);
        this.dot(o, [1.5, 1.35, 1.1], 0.5 + size * 4, k); this.dot(o, [1.0, 0.7, 0.4], 1.6 + size * 7, 0.3 * k);
        for (let i = 0; i < 10; i++) { const a = i * 0.6283 + (u * 37) % 1, r = (0.15 + size * 2.2 * (i % 2 ? 0.65 : 1)) * (1.4 - 0.4 * k); this.strip(add(o, [Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0]), add(o, [Math.cos(a) * r, Math.sin(a) * r, 0]), 0.05, [1.5, 1.35, 1.1], k, 0); }
      }
    }

    // The two walls: sheets of light, brighter where somebody is near, blazing when one is hit.
    light_walls(fight, dt, t) {
      const col = this.arena.floor.line;
      for (const s of [-1, 1]) {
        this.walls[s] = Math.max(0, this.walls[s] - dt * 1.3);
        let near = 0, y0 = 1;
        for (const f of fight.fighters) { const n = Math.exp(-Math.pow((s * SIDE - f.x * K) * 1.3, 2)); if (n > near) { near = n; y0 = (GROUND - f.now()[1][1]) * K; } }
        const x = s * SIDE, hit = this.walls[s], G = 0.42, Z0 = -2.5, Y = 3.4;
        const c = mix3(col, [1.6, 1.6, 1.7], hit * 0.6), ny = 8, nz = 8, k = this.wall_k = this.wall_k || new Float32Array((ny + 1) * (nz + 1));
        for (let i = 0; i <= ny; i++) for (let j = 0; j <= nz; j++) {
          const y = 0.01 + i * G, z = Z0 + j * G, d2 = (y - y0) ** 2 + z * z;
          k[i * (nz + 1) + j] = (0.035 + 0.2 * near * Math.exp(-d2 * 0.9) + hit * 1.1 * Math.exp(-d2 * 0.45)) * (1 - 0.7 * y / Y) + 0.02 * Math.max(0, Math.sin(y * 3 - t * 2.5));
        }
        for (let i = 0; i < ny; i++) for (let j = 0; j < nz; j++) {
          const y = 0.01 + i * G, z = Z0 + j * G, y1 = y + G, z1 = z + G, q = i * (nz + 1) + j, a = k[q], b = k[q + 1], e = k[q + nz + 1], d = k[q + nz + 2];
          this.beam(x, y, z, x, y, z1, 0.035, c, a * 2, b * 2); this.beam(x, y, z, x, y1, z, 0.035, c, a * 2, e * 2);
          this.light(x, y, z, c, a * 0.16); this.light(x, y, z1, c, b * 0.16); this.light(x, y1, z1, c, d * 0.16);
          this.light(x, y, z, c, a * 0.16); this.light(x, y1, z1, c, d * 0.16); this.light(x, y1, z, c, e * 0.16);
        }
        this.strip([x, 0, Z0], [x, Y + 0.3, Z0], 0.14, scale(c, 1.4), 1, 0.25); this.strip([x, 0, Z0], [x, Y + 0.3, Z0], 0.035, [1.5, 1.5, 1.5], 0.9, 0.3);
      }
    }

    // What drifts or falls through the air, lightning, and far off the falling code.
    air(A, dt, real, t) {
      const kind = A.weather;
      for (const d of this.weather) {
        if (kind === "rain") {
          d.y -= 10 * d.s * dt; d.x += 0.9 * dt;
          if (d.y < 0) { if (d.z > -6) this.dot([d.x, 0.02, d.z], [0.5, 0.8, 1.1], 0.16, 0.5); d.y = 5.5; d.x = ((d.x + 8 + d.a * 3) % 16) - 8; }
          this.beam(d.x, d.y, d.z, d.x - 0.04, d.y + 0.42 * d.s, d.z, 0.014, WATER, 0.42, 0);
        } else if (kind === "snow") {
          d.y -= 0.5 * d.s * dt; d.x += (0.25 + 0.25 * Math.sin(t * 0.7 + d.a)) * dt;
          if (d.y < 0) d.y = 5.5;
          if (d.x > 8) d.x -= 16;
          this.dot([d.x, d.y, d.z], [0.8, 0.95, 1.2], 0.055 * d.s, 0.75);
        } else if (kind === "fleck") {
          d.y += 0.05 * Math.sin(t * 0.4 + d.a) * dt; d.x += 0.06 * Math.cos(t * 0.3 + d.a * 2) * dt;
          this.dot([d.x, d.y, d.z], [1.2, 0.7, 0.3], 0.035 * d.s, 0.35 + 0.3 * Math.sin(t + d.a * 5));
        } else {                                           // petals and leaves, turning as they come down
          d.y -= 0.42 * d.s * dt; d.x += (0.35 + 0.3 * Math.sin(t * 1.1 + d.a)) * dt;
          if (d.y < 0.01) d.y = 5;
          if (d.x > 8) d.x -= 16;
          const a = t * 1.7 * d.s + d.a, w = (kind === "leaf" ? 0.09 : 0.055) * d.s, n = [Math.cos(a) * w, Math.sin(a * 1.3) * w * 0.6, Math.sin(a) * w], m = [Math.sin(a * 0.7) * w * 0.4, Math.cos(a * 0.9) * w * 0.5, w * 0.3], o = [d.x, d.y, d.z];
          const c = kind === "leaf" ? [0.25, 1.0, 0.3] : [1.3, 0.4, 0.75];
          this.glow_tri(sub(o, n), add(o, m), add(o, n), c, 0.75, 0.75, 0.75); this.glow_tri(sub(o, n), add(o, n), sub(o, m), c, 0.5, 0.5, 0.5);
        }
      }
      for (const d of this.code) {
        d.y -= d.v * dt;
        if (d.y < -5) d.y = 22;
        if (Math.random() < real * 4) d.g = Math.floor(Math.random() * 64);
        const far = clamp01((60 + d.z) / 45);
        for (let k = 0; k < d.n; k++) this.point(d.x, d.y + k * 0.55, d.z, k ? CODE : TIP, (k ? 0.5 * (1 - k / d.n) : 0.8) * far, 0.5, (d.g + k * 7) % 64);
      }
      if (A.storm && this.bolt > 0.05 && this.forks) for (let i = 1; i < this.forks.length; i++) { this.strip(this.forks[i - 1], this.forks[i], 0.9, [0.8, 0.9, 1.6], this.bolt, this.bolt); this.strip(this.forks[i - 1], this.forks[i], 0.2, [2, 2, 2.4], this.bolt, this.bolt); }
    }

    // Lightning (when the engine says so).
    strike() {
      this.bolt = 1;
      let p = [(Math.random() - 0.5) * 50, 42, -60];
      this.forks = [p];
      while (p[1] > 2) { p = [p[0] + (Math.random() - 0.5) * 6, p[1] - 2 - Math.random() * 3, p[2]]; this.forks.push(p); }
    }
  }

  MR.fight3d = { SmoothFight, FightRenderer, ARENAS, SIDE, RATE };
})();

"use strict";
// Mona Lisa Overdrive in 3D (WebGL2): the chase's game (chase.js, ported from chase.py)
// drawn as a neon world — a glowing grid road winding through wireframe hills toward a
// striped sun and a wireframe city — with bloom, light trails, fireballs and code rain.
(function () {
  const C = MR.chase;
  const { Chase, HEALTH, KMH, STAGES, HUNTERS, EMP_REACH } = C;
  const { m4, shader, Batch, Post } = MR.gl;
  const COSTUME = MR.colours.COSTUME_COLOURS;

  const LANE_W = 1.4;    // world units across a lane (MR.chase.ROAD: the road is wider than in the terminal)
  const UNIT = 0.9;       // world units in a road unit (a lane is one world unit across)
  const CURVE = 2.2;      // bends drawn this much stronger than the game has them
  const HILLS = 2.8;      // the hills, this much taller than behind.py drew them
  const FAR = 130;        // road units of world drawn ahead
  const BEHIND = 14;      // ... and behind
  const LAND = 16;        // lanes of land either side of the road
  const DECK = 0.62;
  const HOP = 6.2;       // an overpass: this high over the highway
  const BRIDGE_H = 3.4;   // the second road, the bridge: this high up (world units), GAP lanes to the highway's right
  let LANES = C.LANES;    // lanes of the road now: the game's own count (set before each picture; others ask with WIDE)
  const WIDE = () => LANES;
  const SPAN = () => LANES + MR.chase.GAP;     // lanes from one road's left edge to the other's
  // Where the far side of the highway is the open ocean (the ocean drive): stretches of road.
  const ocean = (y) => Math.sin(y / 70 + 1.3) + 0.4 * Math.sin(y / 23 + 0.5) > 0.3;      // the car carrier's deck, world units up

  // The letters over the way underground, five dots by five.
  const LETTERS = { S: [" ####", "#", " ###", "    #", "####"], U: ["#   #", "#   #", "#   #", "#   #", " ###"], B: ["####", "#   #", "####", "#   #", "####"],
    W: ["#   #", "#   #", "# # #", "## ##", "#   #"], A: [" ###", "#   #", "#####", "#   #", "#   #"], Y: ["#   #", " # #", "  #", "  #", "  #"],
    E: ["#####", "#", "####", "#", "#####"], X: ["#   #", " # #", "  #", " # #", "#   #"], I: [" ###", "  #", "  #", "  #", " ###"], L: ["#", "#", "#", "#", "#####"], N: ["#   #", "##  #", "# # #", "#  ##", "#   #"], C: [" ####", "#", "#", "#", " ####"], M: ["#   #", "## ##", "# # #", "#   #", "#   #"], R: ["####", "#   #", "####", "#  #", "#   #"], T: ["#####", "  #", "  #", "  #", "  #"], P: ["####", "#   #", "####", "#", "#"], O: [" ###", "#   #", "#   #", "#   #", " ###"], D: ["####", "#   #", "#   #", "#   #", "####"] };
  const rgb = (name, k = 1) => (COSTUME[name] || [800, 800, 800]).map((c) => (c / 1000) * k);
  const GREEN = [0.25, 1.0, 0.55];
  const TAIL = [3.2, 0.12, 0.08], HEAD = [3.0, 2.9, 2.5];

  // The cars' shapes: body and cabin rings [where along (0 rear .. 1 nose), height, share of the width],
  // the roof's stretch, how square the cross-sections are.
  const CAR_SHAPES = {
    sedan: { n: 4, roof: [0.29, 0.57],
             body: [[0, 0.2, 0.86], [0.05, 0.27, 0.96], [0.18, 0.3, 1], [0.5, 0.29, 1], [0.8, 0.25, 1], [0.94, 0.2, 0.94], [1, 0.13, 0.8]],
             cabin: [[0.17, 0.015, 0.84], [0.3, 0.2, 0.88], [0.56, 0.21, 0.88], [0.74, 0.015, 0.84]] },
    hatch: { n: 4, roof: [0.07, 0.53],
             body: [[0, 0.24, 0.9], [0.06, 0.28, 0.97], [0.5, 0.28, 1], [0.8, 0.24, 1], [0.95, 0.18, 0.94], [1, 0.12, 0.8]],
             cabin: [[0.03, 0.02, 0.84], [0.08, 0.2, 0.86], [0.52, 0.22, 0.88], [0.72, 0.015, 0.84]] },
    coupe: { n: 3.5, roof: [0.34, 0.56],
             body: [[0, 0.18, 0.9], [0.06, 0.24, 0.98], [0.5, 0.24, 1], [0.85, 0.2, 1], [1, 0.11, 0.85]],
             cabin: [[0.12, 0.01, 0.82], [0.36, 0.17, 0.86], [0.55, 0.17, 0.86], [0.72, 0.01, 0.82]] },
    suv: { n: 6, roof: [0.06, 0.67],
           body: [[0, 0.3, 0.94], [0.04, 0.34, 0.98], [0.5, 0.34, 1], [0.85, 0.31, 1], [0.97, 0.26, 0.96], [1, 0.2, 0.9]],
           cabin: [[0.03, 0.02, 0.9], [0.07, 0.25, 0.92], [0.66, 0.25, 0.92], [0.78, 0.02, 0.9]] },
    wedge: { n: 3, roof: [0.3, 0.5],
             body: [[0, 0.2, 0.92], [0.05, 0.22, 1], [0.5, 0.2, 1], [0.85, 0.13, 0.98], [1, 0.06, 0.85]],
             cabin: [[0.1, 0.01, 0.8], [0.32, 0.15, 0.84], [0.52, 0.14, 0.84], [0.75, 0.01, 0.8]] },
  };

  // --- shaders -----------------------------------------------------------------------
  const LIT_VS = `
    uniform mat4 u_vp; uniform mat4 u_m;                           // (u_m: where a kept model stands)
    in vec3 a_pos; in vec3 a_nrm; in vec3 a_col; in vec3 a_emit; in vec3 a_box; in float a_mat;
    out vec3 v_pos; out vec3 v_nrm; out vec3 v_col; out vec3 v_emit; out vec3 v_box; out float v_mat;
    void main() { v_pos = (u_m * vec4(a_pos, 1.0)).xyz; v_nrm = mat3(u_m) * a_nrm; v_col = a_col; v_emit = a_emit; v_box = a_box; v_mat = a_mat; gl_Position = u_vp * vec4(v_pos, 1.0); }`;
  const LIT_FS = `
    uniform vec3 u_eye; uniform vec3 u_fog; uniform vec3 u_light; uniform float u_fogd; uniform vec3 u_sun;
    uniform vec3 u_paint; uniform float u_on; uniform float u_floor; uniform vec3 u_lamp; uniform vec3 u_lampd; uniform float u_deep; uniform float u_day;
    in vec3 v_pos; in vec3 v_nrm; in vec3 v_col; in vec3 v_emit; in vec3 v_box; in float v_mat; out vec4 o;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
    // By day: the blue sky, the sun, and the meadow below.
    vec3 daylight(vec3 r, float rough) {
      float e = r.y, soft = 0.04 + 0.4 * rough;
      vec3 sky = mix(vec3(0.5, 0.74, 1.0), vec3(0.06, 0.28, 0.92), smoothstep(0.0, 0.7, e));
      sky += vec3(2.6, 2.4, 2.0) * pow(max(dot(r, u_light), 0.0), mix(220.0, 9.0, rough)) * mix(1.0, 0.25, rough);
      return mix(vec3(0.16, 0.3, 0.1), sky, smoothstep(-soft, soft, e));
    }
    // What a shiny surface reflects: the sunset sky above, the glowing grid below.
    vec3 env(vec3 r) {
      if (u_day > 0.99) return daylight(r, 0.15);
      float e = r.y;
      vec3 sky = mix(u_fog * 1.5, vec3(0.03, 0.0, 0.07), smoothstep(0.0, 0.45, e));
      sky += vec3(0.9, 0.22, 0.55) * exp(-abs(e) * 12.0) * 0.55;
      sky += vec3(1.6, 0.8, 0.35) * pow(max(dot(r, u_sun), 0.0), 40.0) * 1.6;
      vec2 q = r.xz / max(-e, 0.06) * 0.7;
      vec2 f = abs(fract(q) - 0.5);
      float l = smoothstep(0.43, 0.49, max(f.x, f.y));
      vec3 ground = vec3(0.005, 0.02, 0.012) + vec3(0.1, 0.9, 0.45) * l * 0.35 * exp(e * 2.0);
      ground = mix(ground, sky, smoothstep(-0.04, 0.04, e));
      return u_day > 0.01 ? mix(ground, daylight(r, 0.15), u_day) : ground;
    }
    // What the detailed models reflect: the glow along the horizon, the dark road, and lamps over the
    // road whose light slides along the bodywork as they go by. rough: how blurred.
    vec3 around(vec3 r, float rough) {
      if (u_day > 0.99) return daylight(r, rough);
      float e = r.y;
      vec3 band = mix(vec3(0.62, 0.2, 0.5), vec3(0.16, 0.3, 0.34), u_deep);
      vec3 sky = mix(band * 0.55, mix(vec3(0.035, 0.025, 0.1), vec3(0.02, 0.03, 0.035), u_deep), smoothstep(0.0, 0.55 + 0.4 * rough, e));
      sky += band * exp(-abs(e) * mix(16.0, 4.0, rough)) * mix(0.9, 0.35, rough);
      sky += vec3(2.2, 1.1, 0.5) * pow(max(dot(r, u_sun), 0.0), mix(70.0, 7.0, rough)) * mix(1.0, 0.35, rough) * (1.0 - u_deep);
      if (e > 0.04) {
        vec2 q = v_pos.xz + r.xz * (3.4 - v_pos.y) / e;
        float z = abs(fract(q.y / 6.5) - 0.5) * 6.5, w = 0.35 + 2.0 * rough;
        sky += vec3(0.8, 0.95, 1.1) * smoothstep(w, w * 0.35, z) * smoothstep(0.04, 0.3, e) * mix(1.5, 0.25, rough);
      }
      vec3 road = mix(vec3(0.012, 0.02, 0.022), vec3(0.05, 0.05, 0.06), rough) + band * exp(e * 9.0) * 0.16;
      float soft = 0.03 + 0.4 * rough;
      road = mix(road, sky, smoothstep(-soft, soft, e));
      return u_day > 0.01 ? mix(road, daylight(r, rough), u_day) : road;
    }
    // Paint under lacquer, metal, glass, and plain stuff (rubber, leather, plastic).
    vec3 made_of(vec3 n, vec3 V) {
      float kind = floor(v_mat), rough = fract(v_mat);
      bool metal = kind == 3.0, glass = kind == 4.0, plain = kind == 5.0;
      vec3 c = v_col.x < 0.0 ? u_paint * v_col.y : v_col;
      float nv = clamp(dot(n, V), 0.0, 1.0);
      // a cool light above, the sunset low ahead, the sky and the road all round
      vec3 cool = vec3(0.85, 0.95, 1.1) * mix(0.95, 0.75, u_deep);
      vec3 warm = vec3(1.0, 0.42, 0.45) * 0.55 * (1.0 - u_deep);
      vec3 light = cool * max(dot(n, u_light), 0.0) + warm * max(dot(n, u_sun), 0.0)
                 + mix(vec3(0.05, 0.09, 0.08), mix(vec3(0.24, 0.18, 0.3), vec3(0.2, 0.24, 0.25), u_deep), n.y * 0.5 + 0.5);
      light = mix(light, vec3(0.95, 0.86, 0.7) * max(dot(n, u_light), 0.0) + mix(vec3(0.2, 0.27, 0.13), vec3(0.34, 0.46, 0.62), n.y * 0.5 + 0.5), u_day);
      // the lamp of the bike, on what is ahead of it
      vec3 d = v_pos - u_lamp; float far = length(d); d /= max(far, 1e-3);
      float beam = smoothstep(0.86, 0.985, dot(d, u_lampd)) * 1.5 * (1.0 - u_day) / (1.0 + 0.05 * far * far) * smoothstep(0.1, 0.6, far);
      light += vec3(1.0, 0.95, 0.82) * beam * max(dot(n, -d), 0.0);
      float p = 2.0 / max(rough * rough * rough * rough, 2e-4);
      vec3 glint = cool * pow(max(dot(n, normalize(u_light + V)), 0.0), p) + vec3(1.0, 0.95, 0.82) * beam * pow(max(dot(n, normalize(V - d)), 0.0), p);
      vec3 f0 = metal ? c : vec3(plain ? 0.03 : glass ? 0.08 : 0.07);
      vec3 F = f0 + (max(vec3(1.0 - rough), f0) - f0) * pow(1.0 - nv, 5.0) * (plain ? 0.6 : 1.0);
      float low = mix(0.35, 1.0, smoothstep(0.02, 0.3, v_pos.y - u_floor + max(n.y, 0.0) * 0.2));   // (darker down by the road)
      vec3 o = c * light * (metal ? 0.18 : 1.45) + around(reflect(-V, n), rough) * F * (plain ? 0.8 : 1.5) + glint * F * min(p * 0.04 + 0.3, 6.0);
      return o * low;
    }
    void main() {
      vec3 n = dot(v_nrm, v_nrm) > 1e-8 ? normalize(v_nrm) : vec3(0.0, 1.0, 0.0);
      vec3 V = normalize(u_eye - v_pos);
      if (dot(n, V) < 0.0) n = -n;
      float dist = length(u_eye - v_pos);
      vec3 c;
      if (v_box.x >= 0.0) {
        // Wireframe: only the edges of the box, glowing (and now and then a lit window).
        vec3 d = min(v_box, 1.0 - v_box);
        float s = max(min(d.x, d.y), min(max(d.x, d.y), d.z));
        float fw = max(fwidth(s), 1e-5);
        float edge = 1.0 - smoothstep(fw * 0.7, fw * 2.0, s);
        vec2 cell = floor(vec2((v_pos.x + v_pos.z) * 0.45, v_pos.y * 0.7));
        vec2 inner = fract(vec2((v_pos.x + v_pos.z) * 0.45, v_pos.y * 0.7));
        float win = step(0.955, hash(cell)) * step(0.25, inner.x) * step(inner.x, 0.75) * step(0.3, inner.y) * step(inner.y, 0.7);
        float a = max(edge, win);
        if (a < 0.02) discard;
        c = v_emit * edge + vec3(1.6, 1.1, 0.35) * win * 0.8;
        c *= exp(-dist * u_fogd * 0.35);
        o = vec4(c, 1.0);
        return;
      }
      float diff = max(dot(n, u_light), 0.0);
      float facing = clamp(1.0 - dot(n, V), 0.0, 1.0);              // (never below nothing: a power of that is no number)
      float rim = facing * facing * facing;
      vec3 h = normalize(u_light + V);
      float spec = pow(max(dot(n, h), 0.0), 48.0 + 200.0 * v_mat);
      c = v_col * (0.16 + 0.75 * diff) + (v_col + mix(vec3(0.1, 0.35, 0.2), vec3(0.08, 0.16, 0.3), u_deep)) * rim * 0.55 * (1.0 - v_mat * 0.6)
          + vec3(0.6, 0.8, 1.0) * spec * (0.5 + 2.5 * v_mat);
      c += v_col * max(-n.y, 0.0) * mix(vec3(0.05, 0.25, 0.12), vec3(0.06, 0.11, 0.2), u_deep);        // the grid's green glow from below
      c = mix(c, v_col * (vec3(1.25, 1.13, 0.92) * diff + mix(vec3(0.26, 0.35, 0.17), vec3(0.45, 0.6, 0.82), n.y * 0.5 + 0.5)), u_day);
      if (v_mat > 0.0) {                                           // gloss: paint, chrome, glass
        float fres = 0.04 + 0.96 * pow(facing, 5.0);
        c = mix(c, env(reflect(-V, n)) * (0.6 + 0.6 * v_mat), clamp(v_mat * (0.3 + 0.9 * fres), 0.0, 0.95));
      }
      if (v_mat >= 2.0) c = made_of(n, V);
      c += v_emit * u_on;
      float f = 1.0 - exp(-dist * u_fogd);
      f *= 1.0 - 0.2 * u_day;
      o = vec4(mix(c, u_fog, f * (length(v_emit) > 0.5 ? 0.45 : 1.0)), 1.0);
    }`;

  // The moon's ground (moon3d.js draws the far of it with the same): craters, dust, a low sun and the
  // light of the Earth. p: where, in world units across and ahead; slope: how the land tilts there.
  const REGOLITH = `
    float mh(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    float mnoise(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mh(i), mh(i + vec2(1.0, 0.0)), f.x), mix(mh(i + vec2(0.0, 1.0)), mh(i + vec2(1.0, 1.0)), f.x), f.y);
    }
    vec2 crater(vec2 p, float size, float few) {
      vec2 cell = floor(p / size), d = fract(p / size) - 0.5;
      if (mh(cell + 5.7) < few) return vec2(0.0);
      d -= (vec2(mh(cell + 7.1), mh(cell + 3.7)) - 0.5) * 0.36;
      float big = 0.12 + 0.17 * mh(cell + 1.3), l = max(length(d), 1e-4), r = l / big;
      float tilt = r < 1.0 ? 1.1 * r * r : -0.75 * smoothstep(1.7, 1.0, r);
      return d / l * tilt;
    }
    vec3 regolith(vec2 p, vec2 slope, float dist) {
      slope += crater(p, 9.0, 0.35) + crater(p + 31.0, 3.1, 0.4) * exp(-dist * 0.025) + crater(p + 77.0, 1.05, 0.45) * 0.7 * exp(-dist * 0.07);
      vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
      float dust = 0.75 + 0.3 * mnoise(p * 0.35) + 0.22 * (mnoise(p * 4.0) - 0.5) * exp(-dist * 0.05);
      float sun = max(dot(n, normalize(vec3(0.9, 0.2, -0.28))), 0.0), earth = max(dot(n, normalize(vec3(0.12, 0.6, 0.8))), 0.0);
      return dust * (vec3(0.17, 0.155, 0.135) * sun + vec3(0.016, 0.03, 0.062) * earth + vec3(0.004, 0.005, 0.009));
    }
    // Mars's: rust, rippled by the wind, under a low pale sun ahead.
    vec3 martian(vec2 p, vec2 slope, float dist) {
      float wind = p.y * 1.9 + p.x * 0.5 + mnoise(p * 0.45) * 7.0, near = exp(-dist * 0.05);
      slope += vec2(0.06, 0.3) * cos(wind) * near * (0.4 + mnoise(p * 0.13)) + crater(p, 17.0, 0.6) * 0.8 + crater(p + 77.0, 1.3, 0.8) * 0.5 * near;
      vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
      vec3 rust = mix(vec3(0.3, 0.085, 0.03), vec3(0.46, 0.2, 0.09), mnoise(p * 0.22) * 0.7 + mnoise(p * 2.7) * 0.3 * near);
      float sun = max(dot(n, normalize(vec3(0.25, 0.3, 0.9))), 0.0);
      return rust * (vec3(0.85, 0.75, 0.68) * sun + vec3(0.1, 0.07, 0.07));
    }
    // The ponies' meadow: grass in the sun, flowers, the shadows of the clouds going over it.
    vec3 meadow(vec2 p, vec2 slope, float dist, float t) {
      float near = exp(-dist * 0.035);
      slope += (vec2(mnoise(p * 3.1), mnoise(p * 3.1 + 40.0)) - 0.5) * 0.5 * near;
      vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
      vec3 grass = mix(vec3(0.06, 0.27, 0.02), vec3(0.2, 0.43, 0.04), mnoise(p * 0.17) * 0.75 + 0.25 * mnoise(p * 1.3));
      grass *= 0.86 + 0.28 * mnoise(p * vec2(19.0, 9.0)) * near + 0.14 * (1.0 - near);
      vec2 cell = floor(p * 2.4), d = fract(p * 2.4) - 0.5 - (vec2(mh(cell + 3.0), mh(cell + 8.0)) - 0.5) * 0.6;
      float kind = mh(cell + 21.0), many = smoothstep(0.45, 0.75, mnoise(p * 0.21 + 9.0));
      vec3 petal = kind < 0.3 ? vec3(1.0, 0.95, 0.9) : kind < 0.55 ? vec3(1.0, 0.8, 0.08) : kind < 0.8 ? vec3(1.0, 0.32, 0.6) : vec3(0.6, 0.35, 1.0);
      float bloom_ = step(0.94 - 0.5 * many, mh(cell)) * exp(-dist * 0.03);
      grass = mix(grass, petal, bloom_ * smoothstep(0.2, 0.13, length(d)));
      float sun = max(dot(n, normalize(vec3(-0.4, 0.8, 0.45))), 0.0);
      float cloud = mix(0.62, 1.0, smoothstep(0.62, 0.42, mnoise(p * 0.035 + vec2(t * 0.03, t * 0.02))));
      return grass * (vec3(1.15, 1.05, 0.82) * sun * cloud + vec3(0.2, 0.28, 0.36));
    }`;

  const GROUND_VS = `
    uniform mat4 u_vp;
    in vec3 a_pos; in vec2 a_grid; in float a_kind;
    out vec3 v_pos; out vec2 v_grid; out float v_kind;
    void main() { v_pos = a_pos; v_grid = a_grid; v_kind = a_kind; gl_Position = u_vp * vec4(a_pos, 1.0); }`;
  const GROUND_FS = REGOLITH + `
    uniform float u_time;
    #define u_time_ u_time
    uniform float u_moon; uniform float u_span; uniform vec2 u_panels;
    // The colour that, after the picture's last pass by day (gl.js), comes out as c: a painting's own colours stay its own.
    vec3 unpaint(vec3 c) { c = clamp(c, 0.0, 0.93); vec3 a = 2.43 * c - 2.51, b = 0.59 * c - 0.03; return (-b - sqrt(b * b - 0.56 * a * c)) / (2.0 * a) / 1.5; }
    // Hell's: cracked black rock with fire down in the cracks.
    vec3 scorched(vec2 p, vec2 slope, float dist) {
      slope += (vec2(mnoise(p * 1.7), mnoise(p * 1.7 + 40.0)) - 0.5) * 1.2;
      vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
      vec3 c = vec3(0.05, 0.03, 0.026) * (0.5 + 0.8 * mnoise(p * 2.3)) * (0.35 + 0.9 * max(dot(n, normalize(vec3(0.1, 0.35, 0.9))), 0.0)) + vec3(0.02, 0.005, 0.002);
      float crack = abs(mnoise(p * 0.55 + 3.0) - 0.5) + 0.35 * abs(mnoise(p * 1.9) - 0.5), w = 0.035 + dist * 0.0006;
      return c + vec3(1.7, 0.38, 0.05) * smoothstep(w, 0.0, crack) * (0.5 + 0.5 * sin(u_time_ * 0.8 + p.x * 0.4 + p.y * 0.3)) * exp(-dist * 0.012);
    }
    uniform vec3 u_eye; uniform vec3 u_fog; uniform float u_fogd; uniform float u_lanes; uniform float u_oncoming;
    uniform float u_bike; uniform float u_oncoming_b; uniform float u_oncoming_c;
    in vec3 v_pos; in vec2 v_grid; in float v_kind; out vec4 o;
    float line(float c, float period, float px) {
      float w = max(fwidth(c), 1e-5);
      float f = abs(fract(c / period + 0.5) - 0.5) * period;
      return (1.0 - smoothstep(w * px * 0.5, w * (px * 0.5 + 1.2), f)) * clamp(1.6 - w * 2.2 / period, 0.0, 1.0);
    }
    float at(float c, float x, float px) {
      float w = max(fwidth(c), 1e-5);
      return 1.0 - smoothstep(w * px * 0.5, w * (px * 0.5 + 1.2), abs(c - x));
    }
    // (the same hills as moon_hill)
    float moonh(vec2 g) {
      float x = g.x > u_span + u_lanes * 0.5 ? g.x - u_span : g.x, y = g.y, far = x < 0.0 ? -x : x - u_lanes;
      if (far <= 0.4 || (g.x > 0.0 && g.x < u_span + u_lanes)) return 0.0;
      float w = 0.1 + 0.5 * sin(y * 0.061 + x * 0.23) + 0.35 * sin(y * 0.027 - x * 0.31 + 2.0) + 0.12 * sin(y * 0.21 + x * 0.5);
      return 2.6 * smoothstep(0.0, 1.0, (far - 0.4) / 5.0) * 0.5 * (w + sqrt(w * w + 0.05)) * (0.5 + far * 0.09);
    }
    void main() {
      float dist = length(u_eye - v_pos);
      float across = v_grid.x, along = v_grid.y;
      vec3 c;
      if (u_moon > 0.5 && v_kind > 0.5) {
        float e = 0.3, h = moonh(v_grid);
        vec2 slope = vec2((moonh(v_grid + vec2(e, 0.0)) - h) / (e * 1.4), (moonh(v_grid + vec2(0.0, e)) - h) / (e * 0.9));
        bool mars = u_moon > 1.5;
        if (u_moon > 3.5) {                                        // Bosch's three panels, each with its own land
          vec2 q = v_grid * vec2(1.4, 0.9);
          float mid = smoothstep(-22.0, 22.0, along - u_panels.x), hot = smoothstep(-22.0, 22.0, along - u_panels.y + 8.0 * (mnoise(q * 0.3) - 0.5)), near = exp(-dist * 0.03);
          float broad = mnoise(q * 0.16) * 0.6 + mnoise(q * 0.5 + 9.0) * 0.4, dab = mnoise(q * vec2(5.0, 2.2)) - 0.5 + 0.7 * (mnoise(q * vec2(13.0, 5.0)) - 0.5);
          float sun = 0.78 + 0.32 * clamp(dot(normalize(vec3(-slope.x, 1.0, -slope.y)), normalize(vec3(-0.5, 0.75, 0.4))), 0.0, 1.0);
          vec3 grass = mix(vec3(0.25, 0.27, 0.075), mix(vec3(0.53, 0.5, 0.2), vec3(0.58, 0.55, 0.26), mid), smoothstep(0.22, 0.62, broad)) * sun * (1.0 + 0.34 * dab * near);
          vec2 cell = floor(q * 1.6), at_ = fract(q * 1.6) - 0.5 - 0.6 * (vec2(mh(cell), mh(cell + 7.0)) - 0.5);
          float bloom = mh(cell + 3.0), dot_ = smoothstep(0.07, 0.045, length(at_)) * step(0.84, bloom) * exp(-dist * 0.06);
          grass = mix(grass, bloom > 0.96 ? vec3(0.75, 0.3, 0.22) : bloom > 0.9 ? vec3(0.85, 0.82, 0.7) : vec3(0.22, 0.36, 0.55), dot_);
          vec3 burnt = mix(vec3(0.085, 0.06, 0.045), vec3(0.4, 0.2, 0.085), smoothstep(0.3, 0.75, broad) * (0.25 + 0.75 * near)) * sun * (1.0 + 0.5 * dab * near);
          c = unpaint(mix(grass, burnt, hot));
        } else if (u_moon > 2.5) c = meadow(v_grid * vec2(1.4, 0.9), slope, dist, u_time);
        else c = mars ? martian(v_grid * vec2(1.4, 0.9), slope, dist) : regolith(v_grid * vec2(1.4, 0.9), slope, dist);
        // the road's light on the dust beside it
        float side = across < 0.0 ? -across : across < u_span ? across - u_lanes : 99.0;
        if (u_moon < 2.5) c += c * (mars ? vec3(1.6, 0.9, 0.5) : vec3(1.3, 3.0, 5.1)) * exp(-side * 0.8);
      } else if (u_moon > 3.5 && v_kind < 0.36) {
        // Their road: a pale earth path through the first two panels, then hell's frozen lake, scratched by skates.
        float mid = smoothstep(-22.0, 22.0, along - u_panels.x), hot = smoothstep(-22.0, 22.0, along - u_panels.y), near = exp(-dist * 0.045);
        float worn = mnoise(vec2(across * 2.2, along * 0.22)), dab = mnoise(v_grid * vec2(8.0, 3.0)) - 0.5 + 0.6 * (mnoise(v_grid * vec2(21.0, 9.0)) - 0.5);
        c = mix(vec3(0.6, 0.5, 0.33), vec3(0.66, 0.5, 0.4), mid) * (0.82 + 0.28 * worn) * (1.0 + 0.3 * dab * near);
        c = mix(c, c * vec3(0.62, 0.55, 0.45), smoothstep(0.03, 0.0, abs(mnoise(v_grid * vec2(1.3, 0.8)) - 0.5)) * 0.5 * near);
        float skate = smoothstep(0.016, 0.0, abs(mnoise(v_grid * vec2(0.9, 0.16) + 4.0) - 0.5)) + smoothstep(0.012, 0.0, abs(mnoise(v_grid * vec2(1.4, 0.22) + 31.0) - 0.47));
        vec3 ice = vec3(0.15, 0.165, 0.175) * (0.75 + 0.5 * mnoise(v_grid * vec2(0.8, 0.4))) * (1.0 + 0.25 * dab * near) + vec3(0.2, 0.21, 0.21) * min(skate, 1.0) * near;
        c = mix(c, ice, hot);
        float in_ = across < u_lanes * 0.5 ? across + 0.3 : u_lanes + 0.3 - across, dash = step(0.5, fract(along / 2.6)), rough_ = 0.3 + 0.09 * (mnoise(v_grid * vec2(2.0, 1.7)) - 0.5);
        if (in_ < rough_) c = mix(mix(vec3(0.3, 0.31, 0.1), vec3(0.62, 0.3, 0.3), mid) * (0.9 + 0.4 * dab), vec3(0.62, 0.27, 0.07) * (0.85 + 0.5 * dab), hot);
        for (int i = 1; i < 8; i++) {
          float x = float(i);
          if (x >= u_lanes) break;
          float l = smoothstep(0.045, 0.028, abs(across - x + 0.02 * (mnoise(vec2(along * 1.5, x)) - 0.5))) * (0.8 + 0.5 * dab);
          bool two = abs(x - (v_kind > 0.15 ? u_oncoming_b : v_kind > 0.05 ? u_oncoming_c : u_oncoming)) < 0.01;
          c = mix(c, two ? vec3(0.72, 0.2, 0.12) : vec3(0.93, 0.9, 0.8), clamp(l, 0.0, 1.0) * (two ? 1.0 : dash * 0.9));
        }
        c = unpaint(c);
      } else if (u_moon > 2.5 && v_kind < 0.36) {
        // The ponies' road: smooth and pale in the sun, a rainbow along each edge.
        c = vec3(0.3, 0.29, 0.34) * (0.9 + 0.16 * mnoise(v_grid * vec2(9.0, 6.0)) * exp(-dist * 0.05) + 0.08 * mnoise(v_grid * 0.4));
        float in_ = across < u_lanes * 0.5 ? across + 0.3 : u_lanes + 0.3 - across, band = in_ / 0.36 * 6.0;
        if (band < 6.0) c = band < 1.0 ? vec3(0.95, 0.12, 0.14) : band < 2.0 ? vec3(1.0, 0.48, 0.06) : band < 3.0 ? vec3(1.0, 0.86, 0.12) : band < 4.0 ? vec3(0.18, 0.76, 0.22) : band < 5.0 ? vec3(0.12, 0.42, 0.98) : vec3(0.56, 0.22, 0.86);
        float dash = step(0.5, fract(along / 2.6));
        for (int i = 1; i < 8; i++) {
          float x = float(i);
          if (x >= u_lanes) break;
          float l = smoothstep(0.045, 0.03, abs(across - x));
          if (abs(x - (v_kind > 0.15 ? u_oncoming_b : v_kind > 0.05 ? u_oncoming_c : u_oncoming)) < 0.01) c = mix(c, vec3(1.0, 0.72, 0.05), l);
          else c = mix(c, vec3(1.0), l * dash * 0.9);
        }
      } else if (u_moon > 0.5 && v_kind < 0.36) {
        // The moon's highway: pale plates laid on the dust, ice-blue edges (on Mars, hot orange, and sand blown over it).
        bool mars = u_moon > 1.5;
        c = vec3(0.016, 0.018, 0.024) * (0.75 + 0.5 * mnoise(v_grid * vec2(3.0, 2.0)));
        c += vec3(0.1, 0.14, 0.2) * (line(along, 6.0, 1.2) * 0.5);
        if (mars) c += vec3(0.11, 0.04, 0.016) * smoothstep(0.45, 0.8, mnoise(vec2(across * 0.9 + sin(along * 0.3), along * 0.5 - u_time * 1.5)));
        c += (mars ? vec3(2.6, 0.75, 0.16) : vec3(0.35, 1.25, 2.5)) * (at(across, 0.0, 3.5) + at(across, u_lanes, 3.5));
        float dash = step(0.5, fract(along / 2.6));
        for (int i = 1; i < 8; i++) {
          float x = float(i);
          if (x >= u_lanes) break;
          float l = at(across, x, 2.0);
          if (abs(x - (v_kind > 0.15 ? u_oncoming_b : v_kind > 0.05 ? u_oncoming_c : u_oncoming)) < 0.01) c += vec3(2.0, 1.1, 0.2) * l;
          else c += vec3(0.85, 1.0, 1.15) * l * dash;
        }
        float away = fract((along - u_time * 18.0) / 60.0) * 60.0 - 30.0;
        c += (mars ? vec3(0.4, 0.15, 0.05) : vec3(0.05, 0.2, 0.45)) * exp(-away * away * 0.02) * (at(across, 0.0, 6.0) + at(across, u_lanes, 6.0));
      } else
      if (v_kind > 0.36 && v_kind < 0.5) {
        // Underground: five tracks, rails shining over dark sleepers.
        c = vec3(0.012, 0.013, 0.017);
        if (across > 0.0 && across < u_lanes) {
          float t = fract(across) - 0.5;
          c += vec3(0.035, 0.03, 0.028) * step(0.5, fract(along / 0.9)) * step(abs(t), 0.36) * exp(-dist * 0.035);
          float rail = at(across, floor(across) + 0.23, 1.8) + at(across, floor(across) + 0.77, 1.8);
          float away = fract((along - u_time * 26.0) / 70.0) * 70.0 - 35.0;
          c += vec3(0.5, 0.62, 0.72) * rail * (0.75 + 1.3 * exp(-away * away * 0.015));
        }
      } else if (v_kind < 0.5) {
        // The road: dark and wet, glowing edges, dashed lanes, a faint grid; a pulse runs down it.
        c = vec3(0.012, 0.02, 0.03);
        float grid = line(along, 2.0, 1.0) * 0.22 + line(across, 1.0, 1.0) * 0.06;
        c += vec3(0.1, 0.6, 0.35) * grid;
        float edges = at(across, 0.0, 3.5) + at(across, u_lanes, 3.5);
        c += vec3(0.3, 2.2, 1.1) * edges;
        float dash = step(0.5, fract(along / 2.6));
        for (int i = 1; i < 8; i++) {
          float x = float(i);
          if (x >= u_lanes) break;
          float l = at(across, x, 2.0);
          if (abs(x - (v_kind > 0.15 ? u_oncoming_b : v_kind > 0.05 ? u_oncoming_c : u_oncoming)) < 0.01) c += vec3(2.0, 1.4, 0.2) * l;
          else c += vec3(0.9, 1.1, 1.0) * l * dash;
        }
        float away = fract((along - u_time * 18.0) / 60.0) * 60.0 - 30.0;
        float pulse = exp(-away * away * 0.02);
        c += vec3(0.05, 0.4, 0.2) * pulse * (edges + grid);
      } else if (v_kind > 1.5) {
        // Water: the river, and the ocean; dark, moving, the sunset glittering on it.
        vec3 V = normalize(u_eye - v_pos);
        float w = sin(along * 1.7 + across * 0.9 - u_time * 2.4) * 0.5 + sin(along * 0.6 - across * 1.9 + u_time * 1.6) * 0.5;
        c = mix(vec3(0.0, 0.02, 0.05), vec3(0.0, 0.05, 0.09), 0.5 + 0.5 * w);
        float glint = pow(max(0.0, w), 6.0) * smoothstep(0.0, 0.6, 1.0 - abs(V.x));
        c += vec3(1.0, 0.35, 0.45) * glint * 0.5 * (v_kind > 2.5 ? 1.0 : 0.6);
        c += vec3(0.05, 0.6, 0.5) * line(along + sin(across * 0.5 + u_time) * 0.4, 3.0, 1.0) * 0.12;
      } else {
        // The land: wireframe hills, the Thirteenth Floor's edge of the world.
        float h = v_pos.y;
        c = vec3(0.0, 0.012, 0.008) + vec3(0.0, 0.03, 0.02) * h;
        float l = max(line(across, 1.0, 1.4), line(along, 2.0, 1.4));
        c += vec3(0.15, 1.25, 0.6) * l * (0.55 + 0.18 * h);
      }
      float f = 1.0 - exp(-dist * u_fogd);
      o = vec4(mix(c, u_fog, f), 1.0);
    }`;

  const SKY_VS = `
    in vec2 a_pos; out vec2 v_ndc;
    void main() { v_ndc = a_pos; gl_Position = vec4(a_pos, 0.9999, 1.0); }`;
  const SKY_FS = `
    uniform mat4 u_inv; uniform vec3 u_sun; uniform float u_time; uniform vec3 u_fog;
    in vec2 v_ndc; out vec4 o;
    float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
    void main() {
      vec4 a = u_inv * vec4(v_ndc, -1.0, 1.0), b = u_inv * vec4(v_ndc, 1.0, 1.0);
      vec3 dir = normalize(b.xyz / b.w - a.xyz / a.w);
      float e = dir.y;
      vec3 c = mix(u_fog, vec3(0.05, 0.01, 0.09), smoothstep(0.0, 0.18, e));
      c = mix(c, vec3(0.0, 0.0, 0.012), smoothstep(0.15, 0.6, e));
      // Stars.
      vec3 cell = floor(dir * 260.0);
      float s = hash(cell);
      c += vec3(0.7, 0.9, 1.0) * step(0.9975, s) * smoothstep(0.02, 0.25, e) * (0.6 + 0.4 * sin(u_time * 2.0 + s * 50.0));
      // The sun: gold above, red below, cut by bands that widen toward the horizon.
      vec3 sd = normalize(u_sun);
      vec3 right = normalize(cross(sd, vec3(0.0, 1.0, 0.0)));
      vec3 up = cross(right, sd);
      vec2 p = vec2(dot(dir, right), dot(dir, up)) / 0.19;
      float r = length(p);
      if (dot(dir, sd) > 0.0) {
        float band = p.y < 0.15 ? step(0.32 + 0.45 * (0.15 - p.y), fract(p.y * 5.5 + u_time * 0.15)) : 1.0;
        vec3 sun = mix(vec3(0.8, 0.07, 0.2), vec3(0.85, 0.52, 0.1), smoothstep(-0.9, 0.8, p.y));
        c = mix(c, sun, (1.0 - smoothstep(0.985, 1.0, r)) * band);
        c += vec3(1.0, 0.25, 0.45) * exp(-r * r * 0.9) * 0.16;      // its glow
      }
      // Behind (south): a crescent moon, the aurora, wireframe mountains along the horizon.
      float south = smoothstep(0.1, 0.6, dir.z);
      if (south > 0.0) {
        float az = atan(dir.x, dir.z);
        float band = sin(az * 3.0 + u_time * 0.15) * 0.04 + 0.16 + 0.03 * sin(az * 11.0 - u_time * 0.3);
        float off = (e - band) / 0.05;
        float au = exp(-off * off) * (0.6 + 0.4 * sin(az * 23.0 + u_time * 0.7));
        c += mix(vec3(0.1, 1.0, 0.5), vec3(0.6, 0.2, 1.0), smoothstep(0.1, 0.25, e)) * au * 0.5 * south;
        vec3 md = normalize(vec3(0.35, 0.22, 1.0));
        float m = dot(dir, md);
        if (m > 0.0) {
          vec3 mr = normalize(cross(md, vec3(0.0, 1.0, 0.0)));
          vec2 q = vec2(dot(dir, mr), dot(dir, cross(mr, md))) / 0.07;
          float disc = 1.0 - smoothstep(0.97, 1.0, length(q));
          float lit = 1.0 - smoothstep(0.95, 1.0, length(q - vec2(0.45, 0.15)));
          c = mix(c, vec3(1.3, 1.35, 1.5), disc * (1.0 - lit) );
          c += vec3(0.3, 0.35, 0.5) * exp(-dot(q, q) * 0.08) * 0.25;
        }
        float ridge = 0.05 + 0.035 * sin(az * 7.0) + 0.025 * sin(az * 13.0 + 1.0) + 0.012 * sin(az * 31.0 + 2.0);
        ridge *= south;
        if (e < ridge && e > -0.02) {
          float gl = 0.0;
          float fa = max(fwidth(az * 40.0), 1e-5), fe = max(fwidth(e * 60.0), 1e-5);
          gl = max(1.0 - smoothstep(0.0, fa * 1.5, abs(fract(az * 40.0) - 0.5) - 0.45),
                   1.0 - smoothstep(0.0, fe * 1.5, abs(fract((ridge - e) * 60.0) - 0.5) - 0.45));
          float cap = 1.0 - smoothstep(0.0, 0.012, ridge - e);
          c = vec3(0.01, 0.0, 0.03) + vec3(0.5, 0.3, 1.0) * gl * 0.55 + vec3(0.9, 0.9, 1.2) * cap * 0.6;
        }
      }
      // To the east: a ringed planet rising.
      vec3 pd = normalize(vec3(1.0, 0.2, -0.15));
      float pm = dot(dir, pd);
      if (pm > 0.0) {
        vec3 pr = normalize(cross(pd, vec3(0.0, 1.0, 0.0)));
        vec3 pu = cross(pr, pd);
        vec2 q = vec2(dot(dir, pr), dot(dir, pu)) / 0.2;
        float r = length(q);
        vec2 rq = vec2(q.x * 0.95 + q.y * 0.3, (q.y - q.x * 0.3) * 3.2);
        float ring = smoothstep(1.35, 1.4, length(rq)) * (1.0 - smoothstep(1.9, 1.95, length(rq)));
        float front = step(0.0, q.y - q.x * 0.3) + step(1.0, r);
        if (r < 1.0) {
          float bands = 0.5 + 0.5 * sin(q.y * 9.0 + sin(q.x * 3.0) * 0.6);
          c = mix(vec3(0.05, 0.25, 0.35), vec3(0.35, 0.15, 0.5), bands) * (0.55 + 0.45 * (q.x + 1.0) * 0.5);
        }
        c += vec3(0.6, 0.75, 1.0) * ring * 0.55 * min(1.0, front);
        c += vec3(0.1, 0.3, 0.5) * exp(-r * r * 0.6) * 0.18;
      }
      // To the west: searchlight beams sweeping up from the spires.
      float west = smoothstep(0.2, 0.7, -dir.x);
      if (west > 0.0) {
        float az = atan(dir.z, -dir.x);
        for (int i = 0; i < 5; i++) {
          float a0 = -0.6 + float(i) * 0.3 + 0.12 * sin(u_time * 0.4 + float(i) * 1.7);
          float lean = 0.25 * sin(u_time * 0.3 + float(i));
          float d = abs(az - a0 - lean * e);
          c += vec3(0.4, 0.9, 1.0) * exp(-d * d * 900.0) * smoothstep(0.0, 0.05, e) * (1.0 - smoothstep(0.2, 0.8, e)) * 0.35 * west;
        }
      }
      // A glow along the horizon.
      c += vec3(0.6, 0.12, 0.5) * exp(-abs(e) * 28.0) * 0.6;
      o = vec4(c, 1.0);
    }`;

  const GLOW_VS = `
    uniform mat4 u_vp; in vec3 a_pos; in vec4 a_col; out vec4 v_col;
    void main() { v_col = a_col; gl_Position = u_vp * vec4(a_pos, 1.0); }`;
  const GLOW_FS = `in vec4 v_col; out vec4 o; void main() { o = vec4(v_col.rgb * v_col.a, 1.0); }`;
  const SHADE_FS = `in vec4 v_col; out vec4 o; void main() { o = vec4(0.0, 0.0, 0.0, v_col.a); }`;   // darkens what is under it

  const DOT_VS = `
    uniform mat4 u_vp; uniform float u_scale;
    in vec3 a_pos; in vec4 a_col; in float a_size; in float a_glyph;
    out vec4 v_col; out float v_glyph;
    void main() {
      v_col = a_col; v_glyph = a_glyph;
      gl_Position = u_vp * vec4(a_pos, 1.0);
      gl_PointSize = clamp(a_size * u_scale / gl_Position.w, 1.5, 256.0);
    }`;
  const DOT_FS = `
    uniform sampler2D u_glyphs; in vec4 v_col; in float v_glyph; out vec4 o;
    void main() {
      float a;
      if (v_glyph < 0.0) {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        a = (exp(-r * r * 7.0) * 0.85 + exp(-r * r * 2.2) * 0.15) * (1.0 - smoothstep(0.85, 1.0, r));
      } else {
        vec2 cell = vec2(mod(v_glyph, 8.0), floor(v_glyph / 8.0));
        a = texture(u_glyphs, (cell + gl_PointCoord) / 8.0).r;
      }
      o = vec4(v_col.rgb * v_col.a * a, 1.0);
    }`;

  // --- geometry helpers -----------------------------------------------------------
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

  // A frame: where something is and which way it faces (r right, u up, f forward).
  function frame(o, fwd, { roll = 0, pitch = 0, yaw = 0 } = {}) {
    let f = norm([fwd[0], 0, fwd[2]]);
    if (yaw) { const c = Math.cos(yaw), s = Math.sin(yaw); f = [f[0] * c + f[2] * s, 0, -f[0] * s + f[2] * c]; }
    let r = [-f[2], 0, f[0]], u = [0, 1, 0];
    if (pitch) {
      const c = Math.cos(pitch), s = Math.sin(pitch);
      [f, u] = [add(scale(f, c), scale(u, s)), add(scale(u, c), scale(f, -s))];
    }
    if (roll) {
      const c = Math.cos(roll), s = Math.sin(roll);
      [r, u] = [add(scale(r, c), scale(u, -s)), add(scale(u, c), scale(r, s))];
    }
    return { o, r, u, f };
  }
  const at = (F, x, y, z) => add(F.o, add(scale(F.r, x), add(scale(F.u, y), scale(F.f, z))));

  const ZERO = [0, 0, 0];
  const NOBOX = [-1, -1, -1];
  const BOX_CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];

  class Builder {
    constructor(batch) { this.b = batch; this.gloss = 0; }
    vert(p, n, col, emit, box, mat) {
      const d = this.b.data, i = this.b.room(1);
      const dd = this.b.data;
      dd[i] = p[0]; dd[i + 1] = p[1]; dd[i + 2] = p[2];
      dd[i + 3] = n[0]; dd[i + 4] = n[1]; dd[i + 5] = n[2];
      dd[i + 6] = col[0]; dd[i + 7] = col[1]; dd[i + 8] = col[2];
      dd[i + 9] = emit[0]; dd[i + 10] = emit[1]; dd[i + 11] = emit[2];
      dd[i + 12] = box[0]; dd[i + 13] = box[1]; dd[i + 14] = box[2];
      dd[i + 15] = mat ?? this.gloss;
      return d;
    }
    // A smooth shell round the local z axis: rings [{z, w, h, y, n, tumble}] (y its bottom, n how
    // square its cross-section is, tumble how much it narrows toward its top), rear to front.
    // paint(ring, k, x, yrel) -> [colour, emission, gloss] for each point (yrel: -1 bottom .. 1 top).
    shell(F, rings, paint, { M = 18, caps = true } = {}) {
      const pts = rings.map((r) => {
        const row = [];
        for (let k = 0; k <= M; k++) {
          const t = (k / M) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), e = 2 / (r.n || 4);
          const yr = Math.sign(s) * Math.pow(Math.abs(s), e);
          let x = Math.sign(c) * Math.pow(Math.abs(c), e) * r.w / 2;
          x *= 1 - (r.tumble || 0) * Math.max(0, yr);
          row.push([x, r.y + r.h / 2 + yr * r.h / 2, r.z, yr]);
        }
        return row;
      });
      const world = pts.map((row) => row.map(([x, y, z]) => at(F, x, y, z)));
      const I = rings.length;
      const nrm = (i, k) => {
        const a = world[Math.min(I - 1, i + 1)][k], b = world[Math.max(0, i - 1)][k];
        const c = world[i][(k + 1) % M], d = world[i][(k + M - 1) % M];
        let n = norm(crossv(sub(c, d), sub(a, b)));
        const out = sub(world[i][k], at(F, 0, rings[i].y + rings[i].h / 2, rings[i].z));
        if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) n = scale(n, -1);
        return n;
      };
      const mats = pts.map((row, i) => row.map(([x, , , yr], k) => paint(i, k, x, yr)));
      const put = (i, k) => { const [col, emit, gl] = mats[i][k]; this.vert(world[i][k], nrm(i, k % M), col, emit, NOBOX, gl); };
      for (let i = 0; i + 1 < I; i++) for (let k = 0; k < M; k++) {
        put(i, k); put(i + 1, k); put(i + 1, k + 1); put(i, k); put(i + 1, k + 1); put(i, k + 1);
      }
      if (caps) for (const i of [0, I - 1]) {
        const r = rings[i], mid = at(F, 0, r.y + r.h / 2, r.z), n = scale(F.f, i ? 1 : -1);
        for (let k = 0; k < M; k++) {
          const [col, emit, gl] = mats[i][k];
          this.vert(mid, n, col, emit, NOBOX, gl); this.vert(world[i][k], n, col, emit, NOBOX, gl); this.vert(world[i][k + 1], n, col, emit, NOBOX, gl);
        }
      }
    }
    // A tapered tube between local points a and b (a limb).
    tube(F, a, b, r0, r1, col, { emit = ZERO, gloss = 0, n = 8, ends = true } = {}) {
      const A = at(F, ...a), Bp = at(F, ...b), ax = norm(sub(Bp, A));
      const up = Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      const u = norm(crossv(ax, up)), v = crossv(ax, u);
      const ring = (P, r, k) => { const t = (k / n) * Math.PI * 2, d = add(scale(u, Math.cos(t)), scale(v, Math.sin(t))); return [add(P, scale(d, r)), d]; };
      for (let k = 0; k < n; k++) {
        const q = [ring(A, r0, k), ring(Bp, r1, k), ring(Bp, r1, k + 1), ring(A, r0, k), ring(Bp, r1, k + 1), ring(A, r0, k + 1)];
        for (const [p, d] of q) this.vert(p, d, col, emit, NOBOX, gloss);
      }
      if (ends) {
        const W = { o: [0, 0, 0], r: u, u: v, f: ax };
        this.ball({ ...W, o: A }, 0, 0, 0, r0, col, emit, 1, { gloss, N: 6, Mr: 4 });
        this.ball({ ...W, o: Bp }, 0, 0, 0, r1, col, emit, 1, { gloss, N: 6, Mr: 4 });
      }
    }
    // A round wheel turning on an axle across the frame: tread, sidewalls, a chrome rim, and
    // (if glow) a neon ring.
    round_wheel(F, x, y, z, r, wdt, { tyre = [0.03, 0.03, 0.035], rim = [0.7, 0.72, 0.78], glow = null, spin = 0, N = 14 } = {}) {
      const c = at(F, x, y, z);
      const P = (a, rr, side) => add(c, add(scale(F.r, side * wdt / 2), add(scale(F.u, Math.cos(a) * rr), scale(F.f, Math.sin(a) * rr))));
      const radial = (a) => add(scale(F.u, Math.cos(a)), scale(F.f, Math.sin(a)));
      for (let k = 0; k < N; k++) {
        const a0 = (k / N) * Math.PI * 2 + spin, a1 = ((k + 1) / N) * Math.PI * 2 + spin;
        const q = [[P(a0, r, -1), a0], [P(a0, r, 1), a0], [P(a1, r, 1), a1], [P(a0, r, -1), a0], [P(a1, r, 1), a1], [P(a1, r, -1), a1]];
        for (const [p, a] of q) this.vert(p, radial(a), tyre, ZERO, NOBOX, 0.1);
        for (const side of [-1, 1]) {
          const n = scale(F.r, side), sw = side * 1.02;
          // sidewall, rim, the neon ring
          const band = (r0, r1, col, emit, gl) => {
            const v = [P(a0, r0, sw), P(a0, r1, sw), P(a1, r1, sw), P(a0, r0, sw), P(a1, r1, sw), P(a1, r0, sw)];
            for (const p of v) this.vert(p, n, col, emit, NOBOX, gl);
          };
          band(r * 0.72, r, tyre, ZERO, 0.1);
          band(r * 0.18, r * 0.72, (k % 3 === 0) ? scale(rim, 0.35) : rim, ZERO, 0.9);   // a spoke now and then
          if (glow) band(r * 0.7, r * 0.8, ZERO, glow, 0);
          const hub = [c, P(a0, r * 0.18, sw), P(a1, r * 0.18, sw)];
          for (const p of hub) this.vert(add(p, scale(F.r, p === c ? side * wdt * 0.55 : 0)), n, rim, ZERO, NOBOX, 0.9);
        }
      }
    }
    // A box centred at local (x, y, z), size (sx, sy, sz).
    box(F, x, y, z, sx, sy, sz, col, emit = ZERO, wire = false) {
      const c = at(F, x, y, z), ax = [F.r, F.u, F.f], s = [sx, sy, sz];
      for (let a = 0; a < 3; a++) for (const sg of [1, -1]) {
        const b = (a + 1) % 3, d = (a + 2) % 3;
        const n = scale(ax[a], sg);
        const face = add(c, scale(ax[a], sg * s[a] / 2));
        for (const [i, j] of BOX_CORNERS) {
          const p = add(face, add(scale(ax[b], i * s[b] / 2), scale(ax[d], j * s[d] / 2)));
          let bx = NOBOX;
          if (wire) { bx = [0, 0, 0]; bx[a] = sg > 0 ? 1 : 0; bx[b] = (i + 1) / 2; bx[d] = (j + 1) / 2; }
          this.vert(p, n, col, emit, bx);
        }
      }
    }
    tri(p0, p1, p2, col, emit = ZERO) {
      const n = norm(crossv(sub(p1, p0), sub(p2, p0)));
      this.vert(p0, n, col, emit, NOBOX); this.vert(p1, n, col, emit, NOBOX); this.vert(p2, n, col, emit, NOBOX);
    }
    // A low-poly ball.
    ball(F, x, y, z, r, col, emit = ZERO, sy = 1, { gloss = null, N = 8, Mr = 5, paint = null } = {}) {
      const c = at(F, x, y, z), M = Mr;
      const pt = (i, j) => {
        const th = (i / N) * Math.PI * 2, ph = (j / M) * Math.PI - Math.PI / 2;
        const d = add(scale(F.r, Math.cos(ph) * Math.cos(th)), add(scale(F.f, Math.cos(ph) * Math.sin(th)), scale(F.u, Math.sin(ph) * sy)));
        return [add(c, scale(d, r)), d];
      };
      for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
        const q = [pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j), pt(i + 1, j + 1), pt(i, j + 1)];
        for (const [p, n] of q) {
          if (paint) { const [cc, ee, gg] = paint(n); this.vert(p, n, cc, ee, NOBOX, gg); }
          else this.vert(p, n, col, emit, NOBOX, gloss);
        }
      }
    }
    // A flat disc lying on the road (an oil slick).
    disc(F, x, z, rx, rz, y, col, emit, wobble = 0) {
      const N = 18, c = at(F, x, y, z);
      for (let i = 0; i < N; i++) {
        const p = (k) => {
          const a = (k / N) * Math.PI * 2, w = 1 + wobble * Math.sin(a * 3 + x * 7);
          return add(c, add(scale(F.r, Math.cos(a) * rx * w), scale(F.f, Math.sin(a) * rz * w)));
        };
        this.vert(c, [0, 1, 0], col, emit, NOBOX); this.vert(p(i), [0, 1, 0], col, emit, NOBOX); this.vert(p(i + 1), [0, 1, 0], col, emit, NOBOX);
      }
    }
    // A wheel: a ring of short blocks round its axle, its rim glowing.
    wheel(F, x, y, z, r, width, col, rim) {
      const N = 12;
      for (let i = 0; i < N; i++) {
        const a = ((i + 0.5) / N) * Math.PI * 2;
        const W = frame(at(F, x, y + Math.cos(a) * r, z + Math.sin(a) * r), F.f, {});
        W.r = F.r; W.f = add(scale(F.f, Math.cos(a)), scale(F.u, -Math.sin(a))); W.u = add(scale(F.u, Math.cos(a)), scale(F.f, Math.sin(a)));
        this.box(W, 0, 0, 0, width, r * 0.36, (2 * Math.PI * r) / N * 1.05, col, rim);
      }
    }
  }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const crossv = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

  // The hills beside the road (behind.py's hill, taller).
  function hill(x, y) {
    const out = x < 0 ? -x : x - LANES;
    if (out <= 0.4) return 0.0;
    let rise = Math.min(1.0, (out - 0.4) / 3.0);
    rise = rise * rise * (3 - 2 * rise);
    const wave = 0.55 + 0.3 * Math.sin(y * 0.19 + x * 0.8) + 0.25 * Math.sin(y * 0.071 - x * 0.45) + 0.2 * Math.sin(x * 1.7 + y * 0.4);
    return HILLS * rise * Math.max(0.0, wave) * (0.5 + out * 0.08);
  }

  // The moon's: long dunes (as the ground's shader has them, to light them).
  function moon_hill(x, y) {
    const out = x < 0 ? -x : x - LANES;
    if (out <= 0.4) return 0.0;
    let rise = Math.min(1.0, (out - 0.4) / 5.0);
    rise = rise * rise * (3 - 2 * rise);
    const w = 0.1 + 0.5 * Math.sin(y * 0.061 + x * 0.23) + 0.35 * Math.sin(y * 0.027 - x * 0.31 + 2) + 0.12 * Math.sin(y * 0.21 + x * 0.5);
    return 2.6 * rise * 0.5 * (w + Math.sqrt(w * w + 0.05)) * (0.5 + out * 0.09);
  }

  // A texture of katakana for the code rain.
  function glyph_texture(gl) {
    const cv = document.createElement("canvas");
    cv.width = cv.height = 512;
    const g = cv.getContext("2d");
    g.fillStyle = "#000"; g.fillRect(0, 0, 512, 512);
    g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle";
    g.font = "bold 52px Menlo, monospace";
    const chars = [..."ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ0123456789Z:=*+<>"];
    for (let i = 0; i < 64; i++) g.fillText(chars[i % chars.length], (i % 8) * 64 + 32, Math.floor(i / 8) * 64 + 34);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    return tex;
  }

  // --- the renderer -------------------------------------------------------------------
  class Renderer {
    constructor(canvas) {
      const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" });
      if (!gl) throw new Error("This browser has no WebGL2.");
      this.gl = gl; this.canvas = canvas;
      this.lit = shader(gl, LIT_VS, LIT_FS);
      this.ground = shader(gl, GROUND_VS, GROUND_FS);
      this.sky = shader(gl, SKY_VS, SKY_FS);
      this.glow = shader(gl, GLOW_VS, GLOW_FS);
      this.shade = shader(gl, GLOW_VS, SHADE_FS);
      this.dots = shader(gl, DOT_VS, DOT_FS);
      this.solid = new Batch(gl, this.lit, [["a_pos", 3], ["a_nrm", 3], ["a_col", 3], ["a_emit", 3], ["a_box", 3], ["a_mat", 1]]);
      this.city = new Batch(gl, this.lit, [["a_pos", 3], ["a_nrm", 3], ["a_col", 3], ["a_emit", 3], ["a_box", 3], ["a_mat", 1]]);
      this.wires = new Batch(gl, this.lit, this.city.layout);      // (wire things that move: the ghosts)
      this.land = new Batch(gl, this.ground, [["a_pos", 3], ["a_grid", 2], ["a_kind", 1]]);
      this.glows = new Batch(gl, this.glow, [["a_pos", 3], ["a_col", 4]]);
      this.shades = new Batch(gl, this.shade, [["a_pos", 3], ["a_col", 4]]);
      this.points = new Batch(gl, this.dots, [["a_pos", 3], ["a_col", 4], ["a_size", 1], ["a_glyph", 1]], gl.POINTS);
      this.B = new Builder(this.solid);
      this.post = new Post(gl);
      this.glyphs = glyph_texture(gl);
      this.skyquad = gl.createVertexArray();
      gl.bindVertexArray(this.skyquad);
      const sb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, sb);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(this.sky.p, "a_pos");
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);
      this.towers = this.make_city();
      this.rain = [];
      for (let i = 0; i < 260; i++) this.rain.push(this.raindrop(true));
      this.trail = [];
      this.jtrails = new WeakMap();
      this.cam = null;
      this.flash = 0;
      this.time = 0;
      this.seen_blasts = new WeakSet();
      this.standing = [];                                      // (the kept models in this frame: real3d.js)
      if (this.make_models) this.make_models();
      // (the fight draws with this too, and has no kept models: everything stands where it is, lit)
      gl.useProgram(this.lit.p);
      gl.uniformMatrix4fv(this.lit.u.u_m, false, new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
      gl.uniform1f(this.lit.u.u_on, 1);
    }

    make_city() {
      const out = [];
      let seed = 12345;
      const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
      for (let i = 0; i < 140; i++) {
        const a = (rnd() - 0.5) * 2.4;                     // the city: to the north, under the sunset
        const d = 300 + rnd() * 160;
        const w = 8 + rnd() * 22, h = 12 + Math.pow(rnd(), 1.6) * 95;
        out.push([Math.sin(a) * d, -Math.cos(a) * d, w, h, 6 + rnd() * 16, a]);
      }
      // to the east, under the planet: great glowing pyramids; to the west: thin spires
      for (let i = 0; i < 9; i++) {
        const a = Math.PI / 2 + (rnd() - 0.5) * 1.3, d = 320 + rnd() * 150, sz = 30 + rnd() * 50;
        out.push([Math.sin(a) * d, -Math.cos(a) * d, sz, sz * 0.75, sz, a, "pyramid"]);
      }
      for (let i = 0; i < 26; i++) {
        const a = -Math.PI / 2 + (rnd() - 0.5) * 1.4, d = 300 + rnd() * 160;
        out.push([Math.sin(a) * d, -Math.cos(a) * d, 3 + rnd() * 3, 60 + rnd() * 110, 3 + rnd() * 3, a, "spire"]);
      }
      return out;
    }

    raindrop(anywhere) {
      return { x: (Math.random() - 0.5) * 70, y: anywhere ? Math.random() * 30 : 30 + Math.random() * 5,
               z: -Math.random() * 90 + 5, v: 3 + Math.random() * 5, g: Math.floor(Math.random() * 64), len: 3 + Math.floor(Math.random() * 6) };
    }

    // The roads ridden: each a leg of the journey, starting at game y (leg.y) at world point leg.o,
    // running along leg.f (with leg.r to its right). Leg 0 runs north; an overpass turns 90 degrees.
    sync_legs(g) {
      if (this.legs_of !== g || !this.legs || this.legs.length > g.legs.length) {
        this.legs_of = g;
        this.legs = [{ y: 0, o: [0, 0, 0], r: [1, 0, 0], f: [0, 0, -1], b0: 0, lift: false }];
        this.leg = this.legs[0]; this.prev = null;
      }
      while (this.legs.length < g.legs.length) {
        const n = g.legs[this.legs.length], old = this.leg;
        const leg = this.leg_for(g, old, n.y, n.side);
        this.prev = { leg: old, y: n.y, side: n.side, oncoming: this.on_a };
        this.legs.push(leg);
        this.leg = leg;
        this.check_at = this.time + 1.0;            // (the heaviest moment: see soon after that there is a picture)
      }
    }
    // The road an overpass at y turns onto (side -1 left, 1 right) from road leg `old`.
    leg_for(g, old, y, side) {
      const keep = [this.legz, this.nolift];
      this.legz = old; this.nolift = true;
      const c = this.P(g, LANES / 2, y, 0, 0);
      [this.legz, this.nolift] = keep;
      const fo = this.forward_on(old, g, y), ro = [-fo[2], 0, fo[0]];
      const f = side > 0 ? ro : scale(ro, -1), r = [-f[2], 0, f[0]];
      return { y, o: [c[0], 0, c[2]], r, f, r0: ro, b0: g.bend(y), lift: true,
               // where it is past the old road's land (its hills, or on the right its river, bridge and hills)
               edge: side > 0 ? 42 : 28 };
    }
    // The road of overpass o, as it will be ridden.
    leg_at(g, o) {
      if (!o.leg || o.leg.of !== this.leg) o.leg = { ...this.leg_for(g, this.leg, o.y, o.side), of: this.leg };
      return o.leg;
    }
    lift(L, y) {
      if (!L.lift || this.nolift) return 0;
      const down = L.y + L.edge + 4;            // (it stays up until it is past the old road's land)
      if (y <= down) return HOP;
      const t = Math.min(1, (y - down) / 44);
      return HOP * (1 - t * t * (3 - 2 * t));
    }
    // Game coordinates to the road's own: x in lanes from the road's left edge, y in road units.
    X(g, x, y) {
      const L = this.legz || this.leg;
      if (L && L.lift && y < L.y) {                       // (behind where it began, an overpass runs dead straight)
        const d = g.bend(L.y + 0.5) - g.bend(L.y - 0.5);
        return (x - LANES / 2) * LANE_W + CURVE * d * (y - L.y);
      }
      return (x - LANES / 2) * LANE_W + CURVE * (g.bend(y) - (L ? L.b0 : 0));
    }
    // A point x lanes across road r (this.r, or the bike's road), y along, h up: in the world.
    P(g, x, y, h = 0, road = null) {
      const L = this.legz || this.leg || { y: 0, o: [0, 0, 0], r: [1, 0, 0], f: [0, 0, -1], b0: 0 };
      const r = road ?? this.r ?? g.road ?? 0;
      const lane = x + r * SPAN();
      const lx = this.X(g, lane, y), ly = (y - L.y) * UNIT;
      const up = lane < LANES + 1.5 ? this.lift(L, y) : 0;      // (only the road that began on the overpass rises onto it)
      return [L.o[0] + L.r[0] * lx + L.f[0] * ly, h + r * BRIDGE_H + up, L.o[2] + L.r[2] * lx + L.f[2] * ly];
    }
    forward_on(L, g, y) {
      if (L.lift && y < L.y) y = L.y;
      const d = CURVE * (g.bend(y + 0.5) - g.bend(y - 0.5));
      return norm([L.r[0] * d + L.f[0] * UNIT, 0, L.r[2] * d + L.f[2] * UNIT]);
    }
    // The bike's place across the world (lanes from the highway's left edge) and the height of the
    // road under it: in a leap across, between the two roads.
    bike_at(g) {
      const c = g.cross;
      if (!c) return [g.x + (g.road || 0) * SPAN(), (g.road || 0) * BRIDGE_H, 0];
      const s = g.air_full > 0 ? 1 - g.air / g.air_full : 1;
      const e = s * s * (3 - 2 * s);
      const x0 = c.x0 + c.from * SPAN(), x1 = c.x1 + c.to * SPAN();
      return [x0 + (x1 - x0) * e, (c.from + (c.to - c.from) * e) * BRIDGE_H, s];
    }
    // Which way the road runs at y (forward, in the world).
    forward(g, y) { return this.forward_on(this.legz || this.leg || { r: [1, 0, 0], f: [0, 0, -1] }, g, y); }
    // Up onto an overpass: where the bike is and which way it heads, on a curve that leaves along the
    // old road and comes down along the new one, at the speed it rides (so neither end shows).
    lifting_at(g) {
      const l = g.lifting, s = g.air_full > 0 ? 1 - g.air / g.air_full : 1, e = s * s * (3 - 2 * s);
      const leg = this.leg_at(g, l.over || (l.over = { y: l.y1 - C.OVERPASS.onto, side: l.side, cars: [] }));
      const a = this.P(g, l.x0, l.y0, 0, 0), fa = this.forward(g, l.y0);
      this.legz = leg;
      const b = this.P(g, LANES / 2, l.y1, 0, 0), fb = this.forward(g, l.y1);
      this.legz = null;
      const k = Math.hypot(b[0] - a[0], b[2] - a[2]) * 1.12, s2 = s * s, s3 = s2 * s;
      const on = (i) => (2 * s3 - 3 * s2 + 1) * a[i] + (s3 - 2 * s2 + s) * k * fa[i] + (3 * s2 - 2 * s3) * b[i] + (s3 - s2) * k * fb[i];
      const way = (i) => (6 * s2 - 6 * s) * (a[i] - b[i]) + (3 * s2 - 4 * s + 1) * k * fa[i] + (3 * s2 - 2 * s) * k * fb[i];
      return { p: [on(0), a[1] + (b[1] - a[1]) * e + Math.sin(Math.PI * s) * 1.6, on(2)], fwd: norm([way(0), 0, way(2)]),
               roll: l.side * 0.38 * Math.sin(Math.PI * s), s };
    }

    draw(g, { behind = true, view = null, slow = 0, dt = 0, paused = false } = {}) {
      LANES = g.lanes || C.LANES;
      view = view || (behind ? "behind" : "above");
      this.view = view;
      behind = view !== "above";
      const gl = this.gl, canvas = this.canvas;
      const ratio = Math.min(this.sharpness ?? 2, window.devicePixelRatio || 1);
      const W = Math.max(8, Math.round(canvas.clientWidth * ratio)), H = Math.max(8, Math.round(canvas.clientHeight * ratio));
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      this.post.resize(W, H);
      if (!paused) this.time += dt;
      const t = this.time;

      // (on the moon everything is drawn as the moon has it; in or out of it, a flash)
      const was = this.world;
      this.world = g.world_at ? g.world_at(g.y) : "earth";
      const moon = this.world !== "earth", mars = this.world === "mars", ponies = this.world === "ponies", bosch = this.world === "bosch", part = bosch ? g.bosch_part(g.y) : 0, day = ponies ? 1 : bosch ? 1 - Math.max(0, part - 1) : 0, storm = mars ? g.storm || 0 : 0;      // (moon: not on Earth)
      if (was != null && was !== this.world && this.moon_of === g) this.flash = Math.max(this.flash, 0.4);
      this.moon = moon; this.moon_of = g; this.day = day;

      // The camera, eased after the bike.
      this.sync_legs(g);
      const bike_y = g.y, bike_x = g.x;
      const lifting = g.lifting ? this.lifting_at(g) : null;
      const face = g.facing ? g.facing() : 0;                 // 0 along the road .. 1 facing back down it
      const fy = Math.cos(Math.PI * face);
      const road = this.forward(g, bike_y + 3 * fy), ca = Math.cos(Math.PI * face), sa = Math.sin(Math.PI * face);
      let fwd = [road[0] * ca + road[2] * sa, 0, -road[0] * sa + road[2] * ca];
      if (lifting) fwd = lifting.fwd;
      // what to draw: ahead of the way it faces (both ways, in a U-turn)
      this.range = [g.y - (face > 0.02 ? FAR : view === "first" ? 46 : BEHIND), g.y + (face < 0.98 ? FAR : view === "first" ? 46 : BEHIND)];      // (first person has mirrors)
      if (this.leg && this.leg.lift && g.y - this.leg.y < 140) this.range[0] = Math.min(this.range[0], this.leg.y - 75);
      if (g.lifting) this.range[0] = Math.min(this.range[0], g.lifting.y1 - C.OVERPASS.onto - 75);   // (the turn shows the road behind)
      const [blane, bh] = this.bike_at(g);
      this.r = 0;
      const bike = lifting ? lifting.p : this.P(g, blane, bike_y, bh + (g.top ? g.top_h() * 0.8 : 0));
      this.r = null;
      let eye, look, fov, up = [0, 1, 0];
      const kmh = g.speed;
      const first = view === "first" && g.state !== "wipeout";
      const mode = first ? "first" : behind ? "behind" : "above";
      // The camera follows a heading, eased round toward the way the bike faces (so in a turn, a
      // U-turn or onto an overpass it swings round the bike instead of cutting across it).
      const want = Math.atan2(fwd[0], -fwd[2]);
      if (!this.cam || this.cam.mode !== mode || !(dt > 0) && this.cam.yaw == null) this.cam = { mode, yaw: want, by: bike[1], fov: null, up: [0, 1, 0] };
      if (dt > 0) {
        let d = want - this.cam.yaw;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        const rate = first ? 7 : mode === "above" ? 3 : 3.6;
        this.cam.yaw += d * (1 - Math.exp(-dt * rate));
        this.cam.by += (bike[1] - this.cam.by) * (1 - Math.exp(-dt * 5));
      }
      const cf = [Math.sin(this.cam.yaw), 0, -Math.cos(this.cam.yaw)];
      const pivot = [bike[0], first ? bike[1] : this.cam.by, bike[2]];
      if (first) {
        // From the rider's helmet, tucked in behind the screen. The head leans only half as far as
        // the bike, and turns smoothly.
        const bf = this.bike_frame(g);
        eye = at(bf.F, 0, 1.17, -0.2);
        const pitch = bf.F.f[1];
        look = add(eye, add(scale(cf, 10), [0, -2.3 + pitch * 10, 0]));
        const lean = norm(add([0, 1, 0], bf.F.u));
        if (dt > 0) this.cam.up = norm(add(this.cam.up, scale(sub(lean, this.cam.up), 1 - Math.exp(-dt * 6))));
        up = this.cam.up;
        fov = 74 + Math.min(14, kmh * 0.3);
      } else if (behind) {
        // (it goes after the bike a little late, and tips a little with it)
        const tip = this.lean_of === g ? this.lean * fy : 0, side = [-cf[2], 0, cf[0]];
        if (!g.lifting && !g.carried) { for (const i of [0, 2]) pivot[i] -= side[i] * tip * 0.55; up = norm(add([0, 1, 0], scale(side, tip * 0.09))); }
        eye = add(add(pivot, scale(cf, -4.9)), [0, 2.0, 0]);
        look = add(add(pivot, scale(cf, 8)), [0, 0.55, 0]);
        fov = 54 + Math.min(16, kmh * 0.3);
      } else {
        eye = add(add(pivot, scale(cf, -10.5)), [0, 16.5, 0]);
        const mid = this.P(g, LANES / 2, bike_y, 0, g.road || 0);
        const off = [(mid[0] - bike[0]) * 0.4, 0, (mid[2] - bike[2]) * 0.4];
        this.cam.off = this.cam.off && dt > 0 ? add(this.cam.off, scale(sub(off, this.cam.off), 1 - Math.exp(-dt * 3))) : off;
        eye = add(eye, this.cam.off);
        look = add(pivot, scale(cf, 5.5));
        fov = 55;
      }
      if (!Number.isFinite(this.cam.yaw + this.cam.by + eye[0] + eye[1] + eye[2])) {      // (never: but then start the camera again)
        this.trouble("camera lost");
        this.cam = null;
        return;
      }
      this.cam.fov = this.cam.fov == null || !(dt > 0) ? fov : this.cam.fov + (fov - this.cam.fov) * (1 - Math.exp(-dt * 4));
      if (g.shake > 0) {
        const s = g.shake * 0.22;
        eye = add(eye, [(Math.random() - 0.5) * s, (Math.random() - 0.5) * s, 0]);
        look = add(look, [(Math.random() - 0.5) * s, (Math.random() - 0.5) * s, 0]);
      }
      const proj = m4.perspective((this.cam.fov * Math.PI) / 180, W / H, 0.1, 900);
      const viewm = m4.look_at(eye, look, up);
      const vp = m4.mul(proj, viewm);
      this.eye = eye;
      this.vp = vp;

      // Build this frame's geometry.
      this.standing.length = 0;
      this.solid.clear(); this.shades.clear(); this.land.clear(); this.glows.clear(); this.points.clear(); this.wires.clear();
      this.indoors = !!(g.under_at && view !== "above" && (g.road || 0) === 0 && g.under_at(g.y));      // (walls all round: no need of the land)
      this.build_ground(g);
      if (!this.city.kept && !moon) this.build_city([0, 0, 0]);      // (the moon has none, and does not draw it)
      for (const v of g.vehicles) this.build_thing(g, v);
      this.r = 1 - (g.road || 0);
      for (const v of g.others || []) this.build_thing(g, v);
      this.r = null;
      if (g.below && this.prev) {
        this.legz = this.prev.leg;
        const keep = this.range;
        this.range = [this.prev.y - 80, this.prev.y + FAR];
        for (const [v, road] of g.below) { this.r = road; this.build_thing(g, v); }
        this.range = keep; this.r = null; this.legz = null;
      }
      this.build_bike(g, dt, paused);
      for (const j of g.jumpers || []) this.build_jumper(g, j, paused);
      this.build_effects(g);
      if (this.build_moon) this.build_moon(g);
      if (!this.indoors && !moon) this.build_rain(eye, dt * (g.time_scale ?? 1), paused);

      // Draw: sky, ground, solids, city wire, then the glows and dots on top (added light).
      const down = this.indoors ? 1 : 0;
      this.deep = this.deep == null || !(dt > 0) ? this.deep ?? down : this.deep + (down - this.deep) * (1 - Math.exp(-dt * 2.5));
      const dusk = (a, b) => a + (b - a) * Math.max(0, part - 1);
      const fog = bosch ? this.unpaint(part < 1 ? [0.444 - 0.06 * part, 0.421 + 0.02 * part, 0.184 + 0.12 * part] : [dusk(0.384, 0.111), dusk(0.441, 0.08), dusk(0.304, 0.051)]) : ponies ? [0.28, 0.52, 0.82] : mars ? [0.15 + 0.07 * storm, 0.06 + 0.035 * storm, 0.032 + 0.014 * storm] : moon ? [0.003, 0.005, 0.011] : [0.16, 0.03, 0.17].map((c, i) => c + ([0.01, 0.035, 0.05][i] - c) * this.deep);
      const fogd = bosch ? dusk(0.0042, 0.0075) : ponies ? 0.0042 : mars ? 0.0075 + 0.042 * storm : moon ? 0.0065 : 0.0055 + 0.006 * this.deep;
      this.post.begin();
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.disable(gl.BLEND);
      gl.depthMask(true);

      const sun = [0, 0.13, -1];                               // (fixed in the world: the north is the sunset)
      const draw_sky = (vp, eye) => {
      this.vp_now = vp;
      if (bosch && this.draw_bosch_sky) this.draw_bosch_sky(vp, eye, fog, fogd, t, part);
      else if (ponies && this.draw_pony_sky) this.draw_pony_sky(vp, eye, fog, fogd, t);
      else if (mars && this.draw_mars_sky) this.draw_mars_sky(vp, eye, fog, fogd, t, storm);
      else if (moon && this.draw_moon_sky) this.draw_moon_sky(vp, eye, fog, fogd, t);
      else {
      gl.useProgram(this.sky.p);
      gl.uniformMatrix4fv(this.sky.u.u_inv, false, m4.invert(vp));
      gl.uniform3fv(this.sky.u.u_sun, sun);
      gl.uniform1f(this.sky.u.u_time, t);
      gl.uniform3fv(this.sky.u.u_fog, fog);
      gl.depthMask(false);
      gl.bindVertexArray(this.skyquad);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.depthMask(true);
      }
      };
      draw_sky(vp, eye);

      gl.useProgram(this.ground.p);
      gl.uniform1f(this.ground.u.u_moon, bosch ? 4 : ponies ? 3 : mars ? 2 : moon ? 1 : 0); gl.uniform1f(this.ground.u.u_span, SPAN());
      gl.uniform2fv(this.ground.u.u_panels, bosch ? g.bosch_ends() : [0, 0]);
      gl.uniformMatrix4fv(this.ground.u.u_vp, false, vp);
      gl.uniform3fv(this.ground.u.u_eye, eye);
      gl.uniform3fv(this.ground.u.u_fog, fog);
      gl.uniform1f(this.ground.u.u_fogd, fogd);
      gl.uniform1f(this.ground.u.u_lanes, LANES);
      const on_a = (g.road || 0) === 0 ? g.spec.oncoming : g.base_oncoming, on_b = g.road === 1 ? g.spec.oncoming : (g.bridge_flow < 0 ? LANES : 0);
      const next = (g.overpasses || []).find((o) => o.y - g.y < FAR && o.y - g.y > -60);
      const on_c = this.prev && g.y - this.prev.y < 140 ? this.prev.oncoming : next ? next.oncoming : 0;
      this.on_a = on_a;
      gl.uniform1f(this.ground.u.u_oncoming, on_a || -10);
      gl.uniform1f(this.ground.u.u_oncoming_c, on_c || -10);
      gl.uniform1f(this.ground.u.u_oncoming_b, on_b || -10);
      gl.uniform1f(this.ground.u.u_time, t);
      const skip = typeof location !== 'undefined' ? (new URLSearchParams(location.search).get('skip') || '') : '';   // (for debugging)
      if (!skip.includes('land')) this.land.draw();
      // soft shadows under everything on the road
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.useProgram(this.shade.p);
      gl.uniformMatrix4fv(this.shade.u.u_vp, false, vp);
      this.shades.draw();
      gl.depthMask(true);
      gl.disable(gl.BLEND);

      gl.useProgram(this.lit.p);
      gl.uniformMatrix4fv(this.lit.u.u_vp, false, vp);
      gl.uniform3fv(this.lit.u.u_eye, eye);
      gl.uniform3fv(this.lit.u.u_fog, fog);
      gl.uniform3fv(this.lit.u.u_light, norm([-0.4, 0.8, 0.45]));
      gl.uniform1f(this.lit.u.u_fogd, fogd);
      gl.uniform3fv(this.lit.u.u_sun, norm(sun));
      const bf = this.bike_frame(g), same = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
      gl.uniform3fv(this.lit.u.u_lamp, at(bf.F, 0, 0.5, 0.5)); gl.uniform3fv(this.lit.u.u_lampd, bf.F.f); gl.uniform1f(this.lit.u.u_deep, bosch ? 1 - day : mars ? 0.4 : moon ? 1 : this.deep);
      gl.uniform1f(this.lit.u.u_day, day);
      const plain = () => { gl.uniformMatrix4fv(this.lit.u.u_m, false, same); gl.uniform1f(this.lit.u.u_on, 1); gl.uniform1f(this.lit.u.u_floor, -1e4); };
      plain();
      if (!skip.includes('solid')) { this.solid.draw(); this.draw_models(); plain(); }
      if (this.draw_portal) this.draw_portal(g, vp, t);
      if (first && this.draw_mirrors) this.draw_mirrors(vp);
      gl.useProgram(this.lit.p);
      gl.uniform1f(this.lit.u.u_fogd, 0.0016);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthMask(false);
      gl.uniform1f(this.lit.u.u_day, 0);
      this.wires.draw();
      // (built once, round the origin: it goes along with the camera, across but not up)
      const far = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, eye[0], 0, eye[2], 1]);
      gl.uniformMatrix4fv(this.lit.u.u_vp, false, m4.mul(vp, far));
      gl.uniform3fv(this.lit.u.u_eye, [0, eye[1], 0]);
      if (!moon) { this.city.draw(); this.city.kept = true; }

      gl.useProgram(this.glow.p);
      gl.uniformMatrix4fv(this.glow.u.u_vp, false, vp);
      this.glows.draw();
      gl.useProgram(this.dots.p);
      gl.uniformMatrix4fv(this.dots.u.u_vp, false, vp);
      gl.uniform1f(this.dots.u.u_scale, (H * proj[5]) / 2);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.glyphs);
      gl.uniform1i(this.dots.u.u_glyphs, 0);
      this.points.draw();
      gl.depthMask(true);
      if (first && this.look_back) this.look_back(bf.F, draw_sky, { fogd, day, deep: bosch ? 1 - day : mars ? 0.4 : moon ? 1 : this.deep });

      // A flash for each new big explosion.
      for (const b of g.blasts) if (!this.seen_blasts.has(b)) { this.seen_blasts.add(b); this.flash = Math.max(this.flash, 0.12 * b[3]); }
      if (!paused) this.flash = Math.max(0, this.flash - dt * 0.6);
      this.post.end({ slow, day: bosch ? 1 : day, time: t, flash: this.flash, hurt: g.hurt > 0 && g.state === "ride" ? Math.min(1, g.hurt) * 0.35 : 0 });
      if (this.check_at && t > this.check_at) {
        this.check_at = null;
        const most = this.post.glowing();
        if (most != null && !(most > 0.01)) this.trouble("black picture", { glow: String(most), view, road: g.road, legs: g.legs.length });
      }
    }

    // Something that should not happen: tell whoever listens (the published page counts these).
    trouble(what, about = {}) {
      this.told = this.told || {};
      if (this.told[what]) return;
      this.told[what] = true;
      console.warn("trouble:", what, about);
      if (typeof window !== "undefined" && window.dispatchEvent) window.dispatchEvent(new CustomEvent("mlo-trouble", { detail: { what, ...about } }));
    }

    // The world, from just behind the bike to the far distance: this road and its land, the roads of
    // the overpasses ahead with theirs, and the road just left. Where two meet, the older one keeps
    // its land (its corridor) and the newer crosses over it on its deck, its own land beginning
    // beyond; so nothing changes when the bike goes from one to the other.
    build_ground(g) {
      const [lo, hi] = this.range || [g.y - BEHIND, g.y + FAR];
      const y0 = Math.max(Math.floor(lo), -20), y1 = hi;
      const ahead = (g.overpasses || []).filter((o) => o.y - g.y < FAR && o.y - g.y > -60);
      this.build_world(g, this.leg, y0, y1, { crossings: ahead });
      for (const o of ahead) {
        const leg = this.leg_at(g, o), d = Math.max(0, o.y - g.y);
        const reach = o.y + Math.sqrt(Math.max(0, FAR * FAR - d * d)) + Math.max(0, g.y - o.y);
        this.build_world(g, leg, o.y - 75, reach, { other: true });
        const range = this.range;
        this.legz = leg; this.r = 0;
        this.range = [o.y - 85, reach];
        for (const v of o.cars || []) this.build_thing(g, v);
        this.range = range; this.legz = null; this.r = null;
      }
      const p = this.moon ? null : this.prev, past = p ? g.y - p.y : 999;
      if (p && Math.abs(past) < 140) {
        const full = past < 70;                  // (after that it is all behind the camera: only the roads)
        this.build_world(g, p.leg, p.y - 75, p.y + (full ? Math.max(75, FAR + 24 - past) : 75), { other: true, crossings: [p], bare: !full });
      }
    }

    // One leg's roads and land from y0 to y1. crossings: the overpasses over it ({ y, side });
    // other: not the road being ridden; bare: no land, only the roads.
    build_world(g, leg, y0, y1, { crossings = [], other = false, bare = false } = {}) {
      const L = this.land;
      const span = SPAN(), t = this.time, main = other ? 0.1 : 0;
      this.legz = leg; this.r = 0;
      const from = leg.lift ? leg.y + leg.edge : -Infinity;      // (its own land starts here)
      const wave = (x, yy) => -0.35 + 0.06 * Math.sin(yy * 0.9 + x * 0.7 + t * 2.1) + 0.04 * Math.sin(yy * 0.37 - x * 1.3 + t * 1.3);
      y0 = Math.floor(y0);
      // Everything at one y is on one straight line across the world: where it starts (lane 0), and
      // how high the road is there (only the roads rise onto an overpass, not the land).
      const line = (yy) => {
        this.nolift = true;
        const p = this.P(g, 0, yy, 0);
        this.nolift = false;
        return { y: yy, x: p[0], z: p[2], up: this.lift(leg, yy) };
      };
      const rx = leg.r[0] * LANE_W, rz = leg.r[2] * LANE_W;
      let A, B;                                                 // the lines at this y and the next
      // A strip of n squares, each `wide` lanes across, from lane x0; its heights are kept from one y
      // to the next, as each line is drawn twice. grid: what x0 is on the shader's grid.
      const strips = {};
      const strip = (name, x0, wide, n, height, kind, grid = x0, roads = false) => {
        const row = (l) => {
          const hs = new Float32Array(n + 1);
          for (let i = 0; i <= n; i++) hs[i] = height(x0 + i * wide, l.y);
          return hs;
        };
        const was = strips[name];
        const ha = was && was.y === A.y && was.hs.length === n + 1 ? was.hs : row(A), hb = row(B);
        strips[name] = { y: B.y, hs: hb };
        let o = L.room(n * 6);
        const d = L.data, ua = roads ? A.up : 0, ub = roads ? B.up : 0;
        const put = (l, i, h) => {
          const x = x0 + i * wide;
          d[o++] = l.x + rx * x; d[o++] = h; d[o++] = l.z + rz * x; d[o++] = grid + i * wide; d[o++] = l.y; d[o++] = kind;
        };
        for (let i = 0; i < n; i++) {
          const a = ha[i] + ua, b = ha[i + 1] + ua, c = hb[i + 1] + ub, e = hb[i] + ub;
          put(A, i, a); put(A, i + 1, b); put(B, i + 1, c); put(A, i, a); put(B, i + 1, c); put(B, i, e);
        }
      };
      const flat = () => 0, high = () => BRIDGE_H, low = () => -0.35;
      const moon = this.moon, dunes = moon ? moon_hill : hill, land = (x, yy) => dunes(x, yy), bank = (x, yy) => dunes(x - span, yy), dust = () => -0.03;
      B = line(y0);
      for (let y = y0; y < y1; y += 1) {
        A = B; B = line(y + 1);
        // the highway, and the bridge up above the river beside it
        const under = g.under_at && g.under_at(y + 0.5);
        strip("road", -0.3, LANES + 0.6, 1, flat, under ? 0.42 : main, -0.3, true);
        if (under) {
          strip("left", -1.1, 0.8, 1, flat, 0.42, -1.1, true);
          strip("right", LANES + 0.3, 0.8, 1, flat, 0.42, LANES + 0.3, true);
          if (this.indoors) continue;
        }
        if (y < from) continue;
        strip("bridge", span - 0.3, LANES + 0.6, 1, high, 0.3, -0.3);
        if (bare) continue;
        // the river: from the highway's edge, under the bridge, to the far bank
        strip("river", LANES + 0.3, 1, span, moon ? dust : wave, moon ? 1 : 2);
        // beyond the bridge, the hills
        strip("bank", span + LANES + 0.3, 1, LAND, bank, 1);
        // the far side of the highway: hills, or the open ocean all the way to the horizon
        if (ocean(y) && !moon) {
          strip("shore", -0.3, -0.9, 1, (x) => (x > -1 ? -0.05 : -0.3), 1);
          // (a road turning off this way has land of its own there: the ocean stops short of it)
          const off = crossings.some((o) => o.side < 0 && Math.abs(y - o.y) < 50);
          strip("ocean", -1.2, -2, off ? LAND / 2 : LAND, wave, 3);
          const xa = -1.2 - LAND * 2;
          if (!off) strip("far", xa, -260 - xa, 1, low, 3);
        } else strip("land", -0.3, -1, LAND, land, 1);
      }      this.build_bridge(g, Math.max(y0, from), y1);
      this.build_raised(g, y0, y1, leg);
      if (!bare) this.build_tunnels(g, Math.max(y0, from), y1);
      this.build_subway(g, Math.max(y0, from), y1);
      this.legz = null; this.r = null;
    }
    // Where the road is up on its overpass (just after turning onto one): a deck under it, glowing
    // railings either side, pillars down to the ground: the overpass carries on as this road.
    build_raised(g, y0, y1, L = this.leg) {
      if (!L || !L.lift) return;
      const B = this.B, Wd = LANES * LANE_W;
      this.r = 0;
      const keep = this.legz;
      this.legz = L;
      for (let y = Math.floor(Math.max(y0, L.y - 80) / 2) * 2; y < Math.min(y1, L.y + L.edge + 50); y += 2) {
        const hgt = this.lift(L, y + 1);
        if (hgt < 0.5) continue;
        const slope = Math.atan2(this.lift(L, y + 2) - this.lift(L, y), 2 * UNIT);     // (it follows the road down)
        const F = frame(this.P(g, LANES / 2, y + 1, 0), this.forward(g, y + 1), { pitch: slope });
        const len = 2.05 * UNIT;
        B.box(F, 0, -0.5, 0, Wd - 0.5, 0.5, len, [0.07, 0.08, 0.1]);
        for (const sd of [-1, 1]) {
          B.box(F, sd * (Wd / 2 + 0.3), 0.25, 0, 0.07, 0.07, len, ZERO, [1.6, 0.3, 2.0]);
          B.box(F, sd * (Wd / 2 + 0.3), 0.08, 0, 0.12, 0.3, len, [0.1, 0.1, 0.13]);
        }
        const over = (y + 1 - L.y) * (L.f[0] * L.r0[0] + L.f[2] * L.r0[2]);      // (how far to the right of the old road)
        if (y % 12 === 0 && Math.abs(over) > 6 && !(over > 8 && over < 20)) {          // (no pillar stands in a road)
          const base = this.P(g, LANES / 2, y + 1, 0);
          B.box(frame([base[0], base[1] - hgt / 2 - 0.4, base[2]], this.forward(g, y + 1)), 0, 0, 0, 0.7, hgt + 0.2, 0.7, [0.13, 0.14, 0.17]);
        }
      }
      this.legz = keep;
      this.r = null;
    }

    // Underground: a hall over the tracks, tiled walls, stations, lamps; signals over each track (green:
    // empty) and a light between its rails; where it begins and ends, a wide front with its name.
    build_subway(g, y0, y1) {
      const B = this.B, low = this.view === "above";
      const free = g.unders && g.unders.length ? g.free_tracks() : [];
      this.r = 0;
      for (const u of g.unders || []) {
        const a0 = Math.max(u.a, y0), a1 = Math.min(u.b, y1);
        if (a1 <= a0) continue;
        const late = STAGES[u.s].name !== "The subway";
        const neon = late ? [2.4, 0.75, 0.12] : [0.2, 1.9, 2.3], tile = late ? [0.15, 0.09, 0.075] : [0.07, 0.12, 0.14];
        const L0 = -1.1, L1 = LANES + 1.1;
        const at_w = (lane, h, y) => this.P(g, lane, y, h, 0);
        for (let y = Math.floor(a0 / 2) * 2; y < a1; y += 2) {
          const ya = Math.max(y, u.a), yb = Math.min(y + 2, u.b);
          if (yb <= ya) continue;
          const station = ((y - u.a) % 130 + 130) % 130 > 92 && y > u.a + 30;
          const k = (Math.floor(y / 2) % 2) ? 1 : 0.86;
          const wall = (l0, h0, l1, h1, col, emit = ZERO) => {
            const p0 = at_w(l0, h0, ya), p1 = at_w(l0, h0, yb), q0 = at_w(l1, h1, ya), q1 = at_w(l1, h1, yb);
            B.tri(p0, p1, q1, col, emit); B.tri(p0, q1, q0, col, emit);
          };
          const tiles = scale(station ? [0.5, 0.52, 0.5] : tile, k), dark = scale([0.045, 0.05, 0.058], k);
          B.gloss = station ? 0.5 : 0.3;
          for (const l of [L0, L1]) {
            const sd = l < 0 ? 1 : -1;
            wall(l, 0, l, 0.6, dark);
            if (low) { wall(l, 0.6, l, 0.68, ZERO, scale(neon, 0.6)); continue; }
            wall(l, 0.6, l, 2.5, tiles, station ? [0.07, 0.075, 0.07] : ZERO);
            wall(l, 2.5, l, 4.4, dark);
            wall(l, 4.4, l + sd * 1.1, 5.5, dark);
            wall(l + sd * 0.012, 2.5, l + sd * 0.012, station ? 2.85 : 2.58, ZERO, scale(neon, station ? 0.85 : 0.6));
            wall(l + sd * 0.012, 0.6, l + sd * 0.012, 0.66, ZERO, scale(neon, 0.45));
          }
          if (!low) wall(0, 5.5, LANES, 5.5, scale(dark, 0.8));
          B.gloss = 0;
          const F = frame(this.P(g, LANES / 2, y + 1, 0, 0), this.forward(g, y + 1)), half = (L1 - L0) * LANE_W / 2;
          if (!low && y % 8 === 0) {                                // ribs, and lamps between them
            for (const sd of [-1, 1]) B.box(F, sd * (half - 0.08), 2.3, 0, 0.22, 4.4, 0.4, [0.06, 0.065, 0.075]);
            B.box(F, 0, 5.4, 0, LANES * LANE_W, 0.2, 0.35, [0.06, 0.065, 0.075]);
          } else if (!low && y % 8 === 4) for (const x of [-2.1, 2.1]) {
            B.box(F, x, 5.36, 0, 0.14, 0.06, 1.7, ZERO, station ? [1.9, 1.9, 1.7] : [1.1, 1.25, 1.2]);
          }
          if (station && y % 10 === 0) for (const sd of [-1, 1]) {        // lit posters
            const c = [[1.1, 0.25, 0.7], [0.2, 0.8, 1.1], [1.0, 0.7, 0.15]][Math.floor(y / 10) % 3];
            B.box(F, sd * (half - 0.03), 1.55, 0, 0.04, 1.2, 1.1, [0.02, 0.02, 0.02], scale(c, 0.55));
          }
          if (y % 8 === 2) for (let l = 0; l < LANES; l++) {        // a light between the rails
            const open = free.includes(l);
            B.box(F, (l + 0.5 - LANES / 2) * LANE_W, 0.012, 0, 0.16, 0.014, open ? 0.75 : 0.3, ZERO, open ? [0.08, 1.7, 0.5] : [1.6, 0.1, 0.06]);
          }
          if (!low && y % 24 === 0) {                               // the signals
            B.box(F, 0, 4.5, 0, LANES * LANE_W + 1.2, 0.09, 0.12, [0.12, 0.13, 0.15]);
            for (let l = 0; l < LANES; l++) {
              const x = (l + 0.5 - LANES / 2) * LANE_W, open = free.includes(l), c = open ? [0.15, 2.6, 0.8] : [2.9, 0.16, 0.1];
              B.box(F, x, 4.2, 0, 0.36, 0.5, 0.12, [0.02, 0.02, 0.025]);
              B.box(F, x, 4.2, -0.07, 0.24, 0.24, 0.03, ZERO, c);
              this.dot(at(F, x, 4.2, -0.12), c, 0.6, 0.35);
            }
          }
        }
        for (const yy of [u.a, u.b]) {                              // the way in, and the way out
          if (yy < y0 || yy > y1 || low) continue;
          const way = yy === u.a ? 1 : -1;
          const F = frame(this.P(g, LANES / 2, yy, 0, 0), scale(this.forward(g, yy), way)), half = (L1 - L0) * LANE_W / 2, stone = [0.075, 0.08, 0.095];
          for (const sd of [-1, 1]) {
            const far = sd * way > 0 ? 2.9 : 6;                     // (the bridge is on the right of the road)
            B.box(F, sd * (half + far / 2), 3.9, 0.2, far, 8.2, 0.5, stone);
            B.box(F, sd * (half + 0.04), 2.75, -0.08, 0.09, 5.5, 0.06, ZERO, neon);
          }
          B.box(F, 0, 6.8, 0.2, half * 2, 2.6, 0.5, stone);
          B.box(F, 0, 5.5, -0.08, half * 2, 0.09, 0.06, ZERO, neon);
          const text = way > 0 ? "SUBWAY" : "EXIT", px = 0.17, wide = text.length * 6 - 1;
          [...text].forEach((ch, i) => LETTERS[ch].forEach((row, j) => [...row].forEach((bit, m) => {
            if (bit === "#") B.box(F, (i * 6 + m - wide / 2 + 0.5) * px, 7.2 - j * px, -0.09, px * 0.86, px * 0.86, 0.05, ZERO, [2.2, 2.1, 1.5]);
          })));
        }
      }
      this.r = null;
    }

    // A train: its carriages one by one along the bend, lit windows, a band in its line's colour;
    // with a ramp down at its back, if it has one, and lights along the roof.
    build_train(g, v) {
      const B = this.B, W = v.w * LANE_W, n = v.cars || 3, ramp = v.ramp ? C.BIG.ramp : 0, top = C.BIG.roof;
      const line = [[0.15, 1.5, 1.9], [1.9, 0.35, 0.15], [1.7, 1.2, 0.1], [1.4, 0.2, 1.6], [0.25, 1.7, 0.45]][(v.line || 0) % 5];
      const car = (v.h - ramp) / n, start = v.y - v.h / 2 + ramp, long = car * UNIT - 0.1;
      const steel = [0.34, 0.36, 0.4], head = v.oncoming ? 0 : n - 1;
      for (let i = 0; i < n; i++) {
        const yc = start + (i + 0.5) * car;
        if (this.range && (yc < this.range[0] - 4 || yc > this.range[1])) continue;
        const base = this.P(g, v.x, yc), F = frame(base, this.forward(g, yc)), near = Math.abs(yc - g.y) < 60;
        this.shadow(add(base, [0, 0.008, 0]), F, W * 1.25, long * 1.1, 0.8);
        if (v.ramp && i === 0) this.truck_ramp(frame(at(F, 0, 0, -ramp * UNIT / 2), F.f), W, long + ramp * UNIT, false);
        else if (v.ramp) for (const sd of [-1, 1]) B.box(F, sd * W * 0.5, top + 0.02, 0, 0.03, 0.04, long, ZERO, [0.3, 2.4, 2.8]);
        B.box(F, 0, 0.13, 0, W * 0.8, 0.2, long * 0.94, [0.03, 0.03, 0.035]);                   // what is under the floor
        B.gloss = 0.6;
        B.box(F, 0, 0.75, 0, W, 1.08, long, steel);
        B.box(F, 0, top - 0.045, 0, W * 0.94, 0.09, long * 0.99, scale(steel, 0.8));
        B.gloss = 0;
        B.box(F, 0, 0.45, 0, W * 1.012, 0.08, long, ZERO, scale(line, 0.75));
        const lit = v.speed === 0 ? [0.3, 0.32, 0.3] : [0.95, 0.85, 0.55];
        B.box(F, 0, 0.88, 0, W * 1.012, 0.34, long * 0.94, [0.02, 0.02, 0.02], scale(lit, 0.55));      // the windows
        if (near) {
          for (let p = 0; p <= 6; p++) B.box(F, 0, 0.88, (p / 6 - 0.5) * long * 0.94, W * 1.02, 0.36, p % 2 ? 0.1 : 0.2, steel);
          for (const z of [-0.25, 0.25]) B.box(F, 0, 0.68, z * long, W * 1.022, 0.86, 0.03, [0.03, 0.03, 0.035]);                 // the doors
        }
        for (const [end, side] of [[0, -1], [n - 1, 1]]) {
          if (i !== end) { B.box(F, 0, 0.7, side * long / 2, W * 0.7, 0.95, 0.14, [0.025, 0.025, 0.03]); continue; }
          const z = side * (long / 2 + 0.012), front = i === head && (v.oncoming ? side < 0 : side > 0);
          B.box(F, 0, 0.92, z, W * 0.82, 0.4, 0.03, [0.02, 0.03, 0.045], front ? [0.05, 0.07, 0.08] : scale(lit, 0.2));
          B.box(F, 0, 1.2, z, W * 0.6, 0.09, 0.035, ZERO, scale(line, 1.1));                     // where it is going
          for (const sd of [-1, 1]) {
            B.box(F, sd * W * 0.34, 0.36, z, W * 0.18, 0.09, 0.035, ZERO, front ? HEAD : TAIL);
            this.dot(at(F, sd * W * 0.34, 0.36, z + side * 0.06), front ? [1.6, 1.55, 1.35] : [2, 0.1, 0.05], front && v.oncoming ? 0.8 : 0.32, 0.55);
          }
          if (front) this.glow_quad(at(F, 0, 0.012, z + side * 4), F, W * 1.3, v.oncoming ? 9 : 5, [0.9, 0.9, 0.75], v.oncoming ? 0.3 : 0.12);
        }
      }
    }

    // Tunnels: a long tube over the highway, dark ribbed panels, neon rings and lines, lights going
    // by overhead, a glowing portal at each end.
    build_tunnels(g, y0, y1) {
      const B = this.B;
      const N = 12, rx = (LANES + 1.6) * LANE_W / 2, ry = 3.3;
      const at_arch = (a, y, grow = 0) => this.P(g, LANES / 2 + Math.cos(a) * (rx + grow) / LANE_W, y, Math.sin(a) * (ry + grow), 0);
      this.r = 0;
      for (const [ys, ye] of g.tunnels || []) {
        const a0 = Math.max(ys, y0), a1 = Math.min(ye, y1);
        if (a1 <= a0) continue;
        for (let y = Math.floor(a0 / 2) * 2; y < a1; y += 2) {
          const yb = Math.min(y + 2, ye), ya = Math.max(y, ys);
          if (yb <= ya) continue;
          const shade = (Math.floor(y / 2) % 2) ? [0.05, 0.055, 0.07] : [0.065, 0.07, 0.09];
          B.gloss = 0.25;
          for (let k = 0; k < N; k++) {
            if (this.moon && k > 0 && k < N - 1 && y % 6) continue;      // (on the moon: glass, between ribs)
            const a = (k / N) * Math.PI, b = ((k + 1) / N) * Math.PI;
            const p00 = at_arch(a, ya), p01 = at_arch(b, ya), p10 = at_arch(a, yb), p11 = at_arch(b, yb);
            B.tri(p00, p10, p11, shade); B.tri(p00, p11, p01, shade);
          }
          B.gloss = 0;
          for (const a of [0.22 * Math.PI, 0.78 * Math.PI]) {         // neon lines along the walls
            const p0 = at_arch(a, ya, -0.02), p1 = at_arch(a, yb, -0.02), q0 = at_arch(a + 0.03, ya, -0.02), q1 = at_arch(a + 0.03, yb, -0.02);
            B.tri(p0, p1, q1, ZERO, [0.3, 2.2, 2.6]); B.tri(p0, q1, q0, ZERO, [0.3, 2.2, 2.6]);
          }
          if (y % 6 === 0) {                                        // a ring of light
            for (let k = 0; k < N; k++) {
              const a = (k / N) * Math.PI, b = ((k + 1) / N) * Math.PI;
              const p0 = at_arch(a, y, -0.03), p1 = at_arch(b, y, -0.03), q0 = at_arch(a, y + 0.25, -0.03), q1 = at_arch(b, y + 0.25, -0.03);
              const ring = this.world === "bosch" ? (g.bosch_part(y) > 1.5 ? [2.4, 0.6, 0.1] : y % 12 ? [1.2, 0.4, 0.45] : [0.2, 0.5, 1.2]) : this.world === "ponies" ? [[1.3, 0.1, 0.12], [1.4, 0.6, 0.05], [1.3, 1.1, 0.1], [0.15, 1.0, 0.25], [0.1, 0.5, 1.4], [0.7, 0.2, 1.2]][((y / 6) % 6 + 6) % 6] : this.world === "mars" ? [2.2, 0.8, 0.25] : this.moon ? [0.5, 1.3, 2.2] : [1.6, 0.3, 2.2];
              B.tri(p0, p1, q1, ZERO, ring); B.tri(p0, q1, q0, ZERO, ring);
            }
          }
          if (y % 4 === 0) {                                        // the lights overhead
            const c = this.P(g, LANES / 2, y + 1, ry - 0.08, 0);
            B.box(frame(c, this.forward(g, y + 1)), 0, 0, 0, 0.7, 0.05, 0.9, ZERO, [2.6, 2.4, 1.9]);
            this.dot(add(c, [0, -0.1, 0]), [1.6, 1.5, 1.2], 1.2, 0.25);
          }
        }
        for (const yy of [ys, ye]) {                                // the portals
          if (yy < y0 || yy > y1) continue;
          for (let k = 0; k < N; k++) {
            const a = (k / N) * Math.PI, b = ((k + 1) / N) * Math.PI;
            const p0 = at_arch(a, yy, 0.05), p1 = at_arch(b, yy, 0.05), q0 = at_arch(a, yy, 0.7), q1 = at_arch(b, yy, 0.7);
            B.tri(p0, p1, q1, [0.08, 0.08, 0.1]); B.tri(p0, q1, q0, [0.08, 0.08, 0.1]);
            const e0 = at_arch(a, yy, 0.7), e1 = at_arch(b, yy, 0.7), f0 = at_arch(a, yy, 0.82), f1 = at_arch(b, yy, 0.82);
            B.tri(e0, e1, f1, ZERO, [3, 0.5, 2.6]); B.tri(e0, f1, f0, ZERO, [3, 0.5, 2.6]);
          }
        }
      }
      this.r = null;
    }

    // The bridge's structure: a deck, glowing railings, pillars down into the river; and a low
    // railing along the highway's river side.
    build_bridge(g, y0, y1) {
      const B = this.B, span = SPAN();
      this.r = 0;
      // (through the painting: pink stone and dull gold, like its towers; in hell burnt black)
      const bosch = this.world === "bosch", hell = bosch && g.bosch_part((y0 + y1) / 2) > 1.4;
      const rail = hell ? [0.5, 0.16, 0.03] : bosch ? [0.34, 0.2, 0.04] : [0.2, 1.6, 2.0], deck = hell ? [0.035, 0.008, 0.004] : bosch ? [0.42, 0.24, 0.22] : [0.07, 0.08, 0.1], post = hell ? [0.07, 0.045, 0.035] : bosch ? [0.5, 0.29, 0.27] : [0.14, 0.15, 0.18];
      for (let y = Math.floor(y0 / 2) * 2; y < y1; y += 2) {
        if (this.indoors && g.under_at(y)) continue;
        const Lg = this.legz || this.leg, slope = Lg ? Math.atan2(this.lift(Lg, y + 2) - this.lift(Lg, y), 2 * UNIT) : 0;
        const F = frame(this.P(g, span + LANES / 2, y + 1), this.forward(g, y + 1));
        const len = 2.05 * UNIT;
        B.box(F, 0, BRIDGE_H - 0.22, 0, LANES * LANE_W + 0.9, 0.42, len, deck);
        for (const sd of [-1, 1]) {
          B.box(F, sd * (LANES * LANE_W / 2 + 0.42), BRIDGE_H + 0.22, 0, 0.06, 0.06, len, ZERO, rail);
          B.box(F, sd * (LANES * LANE_W / 2 + 0.42), BRIDGE_H + 0.05, 0, 0.12, 0.3, len, bosch ? deck : [0.1, 0.12, 0.14]);
        }
        const H = frame(this.P(g, LANES + 0.15, y + 1), this.forward(g, y + 1), { pitch: slope });
        B.box(H, 0, 0.18, 0, 0.05, 0.05, len, ZERO, scale(rail, 0.7));
        if (y % 12 === 0) {                                    // pillars, standing in the river
          for (const sd of [-1, 1]) {
            B.gloss = 0.3;
            B.box(F, sd * LANES * LANE_W * 0.32, BRIDGE_H / 2 - 0.4, 0, 0.55, BRIDGE_H + 0.4, 0.55, post);
            B.gloss = 0;
            B.box(F, sd * LANES * LANE_W * 0.32, BRIDGE_H * 0.55, 0, 0.57, 0.04, 0.57, ZERO, scale(rail, 0.8));
          }
        }
      }
      this.r = null;
    }

    // The wireframe city on the horizon, carried along with the camera like the sky.
    build_city(eye) {
      const B = new Builder(this.city);
      for (const [x, z, w, h, d, a, kind] of this.towers) {
        const F = frame([eye[0] + x, -3, eye[2] + z], [Math.sin(a), 0, -Math.cos(a)]);
        if (kind === "pyramid") {                            // stacked, shrinking boxes: a stepped pyramid
          for (let k = 0; k < 6; k++) B.box(F, 0, (k + 0.5) * h / 6, 0, w * (1 - k / 6), h / 6, d * (1 - k / 6), ZERO, scale([0.9, 0.5, 1.6], 0.7 + k * 0.06), true);
          B.box(F, 0, h + 4, 0, 1.5, 8, 1.5, ZERO, [2.4, 1.6, 0.4], true);
          continue;
        }
        if (kind === "spire") {
          B.box(F, 0, h / 2, 0, w, h, d, ZERO, [0.4, 1.4, 1.8], true);
          B.box(F, 0, h + 3, 0, w * 0.3, 6, d * 0.3, ZERO, [2.5, 0.6, 0.5], true);
          continue;
        }
        const tone = 0.45 + 0.55 * Math.min(1, h / 60);
        B.box(F, 0, h / 2, 0, w, h, d, ZERO, scale([0.2, 1.0, 0.55], tone), true);
        if (h > 70) B.box(F, 0, h + 6, 0, 0.4, 12, 0.4, ZERO, [1.4, 0.3, 0.3], true);   // an antenna
      }
    }

    // A vehicle or something on the road.
    build_thing(g, v) {
      if (this.range && (v.y < this.range[0] || v.y > this.range[1])) return;
      if (v.y < -1e8) return;
      const on = this.legz || this.leg;
      if (this.r === 1 && on.lift && v.y < on.y + on.edge) return;      // (its bridge begins further on)
      if (v.kind === "train") return this.build_train(g, v);
      if (v.kind === "predator") return this.build_predator && this.build_predator(g, v);
      const B = this.B;
      let L = v.h * UNIT;
      const Wd = v.w * LANE_W;
      const fwd = this.forward(g, v.y);
      const base = this.P(g, v.x, v.y);
      const flash = Math.floor(g.t * 8) % 2;
      if (v.obstacle) return this.build_obstacle(g, v, base, fwd, flash);
      if (v.kind === "ghost") return this.build_ghost(g, v, base, fwd);
      let lean = 0;
      if (!v.wrecked) {
        const across = HUNTERS.includes(v.kind) ? v.vx : Math.max(-1.2, Math.min(1.2, (v.to_x - v.x) * 4));
        lean = Math.max(-0.25, Math.min(0.25, across * 0.06));
      }
      const yaw = v.wrecked ? Math.sin(v.x * 13 + v.y) * 0.6 : (v.kind === "carrier" ? 0 : -lean * 0.8);
      let F = frame(base, v.oncoming ? scale(fwd, -1) : fwd, { roll: lean * 0.6, yaw });
      const kind = v.kind;
      if (v.ramp) { F = this.truck_ramp(F, Wd, L, v.wrecked); L -= C.BIG.ramp * UNIT; }
      this.shadow(add(base, [0, 0.008, 0]), F, Wd * 1.3, L * 1.12, v.wrecked ? 0.5 : 0.78);
      let body;
      if (kind === "police") body = "blue";
      else if (kind === "federal") body = "black";
      else if (kind === "rogue") body = "white";
      else if (kind === "truck") body = ["steel", "red", "green"][Math.trunc(Math.abs(v.x * 5 + v.speed)) % 3];
      else if (kind === "carrier") body = "red";
      else body = ["steel", "gold", "green", "purple", "brown", "indigo", "red"][Math.trunc(Math.abs(v.x * 7 + v.speed * 3)) % 7];
      let paint = rgb(body, kind === "federal" ? 0.35 : kind === "rogue" ? 1.05 : 0.8);
      const glass = [0.05, 0.08, 0.13], tyre = [0.05, 0.05, 0.06];
      if (v.wrecked) {
        const ember = (Math.floor(g.t * 8 + v.x * 3) % 3 === 0) ? [1.6, 0.5, 0.05] : [0.5, 0.12, 0.02];
        const burnt = [0.06, 0.05, 0.05];
        const hgt = kind === "truck" ? 0.9 : 0.4;
        if (["car", "police", "federal", "rogue"].includes(kind)) {          // the same car, burnt out, still glowing inside
          this.car_model(g, v, F, Wd, L, null, kind, 0, true);
          this.dot(at(F, 0, 0.3, 0), ember, 0.9, 0.5);
        } else {
          B.box(F, 0, hgt / 2 + 0.05, 0, Wd, hgt, L, burnt, scale(ember, 0.25));
          B.box(F, 0, hgt + 0.08, -L * 0.05, Wd * 0.75, 0.14, L * 0.45, burnt, ember);
        }
        for (let i = 0; i < 3; i++) {
          const p = at(F, (Math.sin(i * 7 + g.t * 3) * 0.2) * Wd, hgt + 0.2 + ((g.t * 1.5 + i * 0.33) % 1) * 0.9, (i - 1) * L * 0.25);
          this.dot(p, [2.2, 0.7 - i * 0.15, 0.1], 0.6 + 0.3 * Math.sin(g.t * 9 + i), 0.45);
        }
        return;
      }
      if (kind === "truck") {
        const cab = L * 0.22;
        this.cab(F, Wd, L / 2 - cab, L / 2, 1.0, paint);
        const cargo = body !== "steel" ? rgb("steel", 0.75) : rgb("white", 0.75);
        const cl = L - cab - 0.06, cz = -cab / 2 - 0.02;
        B.gloss = 0.35;
        B.box(F, 0, 0.75, cz, Wd * 1.02, 1.22, cl, cargo);
        B.gloss = 0;
        B.box(F, 0, 0.75, cz, Wd * 1.03, 0.04, cl, [0.02, 0.02, 0.02], scale(GREEN, 0.45));      // a neon band round it
        for (const sd of [-1, 1]) for (let i = 0; i < 6; i++)                                       // amber marker lights
          B.box(F, sd * Wd * 0.515, 1.32, cz - cl / 2 + (i + 0.5) * cl / 6, 0.01, 0.03, 0.05, ZERO, [3, 1.4, 0.1]);
        for (const z of [L / 2 - 0.25, -L / 2 + 0.3, -L / 2 + 0.62]) for (const sd of [-1, 1])
          this.lorry_wheel(F, sd * (Wd / 2 - 0.05), 0.15, z, 0.15, (v.y * UNIT) / 0.15);
        this.lights(F, Wd, L, 0.42, v, { ry: 0.3 });
        return;
      }
      if (kind === "carrier") return this.build_carrier(g, v, F, Wd, L, paint);
      this.car_model(g, v, F, Wd, L, paint, kind, flash);
      this.hunter_signs(g, v, F, Wd, L);
    }

    // A chaser's signs: its muzzle taking aim, side lights before it swerves, the EMP's crackle.
    hunter_signs(g, v, F, Wd, L) {
      const B = this.B, kind = v.kind;
      if (HUNTERS.includes(kind)) {
        if (v.aiming > 0 && Math.floor(g.t * 14) % 2) this.dot(at(F, 0, 0.8, 0), [3, 1.2, 0.3], 0.45, 0.9);   // its muzzle, taking aim
        const prey = v.prey || g;
        if (v.state === "warn" && Math.floor(g.t * 12) % 2) {     // about to swerve: its side lights blaze
          const s = v.x > prey.x ? -1 : 1;
          const side = v.oncoming ? -s : s;
          B.box(F, side * Wd / 2, 0.35, 0, 0.04, 0.1, L * 0.8, ZERO, [4, 0.3, 0.2]);
          this.dot(at(F, side * Wd / 2, 0.35, 0), [3, 0.3, 0.2], 0.6, 0.6);
        }
        if (v.stunned > 0) {                                     // knocked out by the EMP: blue crackle
          for (let i = 0; i < 4; i++) {
            const a = g.t * 17 + i * 1.7;
            this.dot(at(F, Math.cos(a) * Wd * 0.5, 0.5 + Math.sin(a * 1.3) * 0.25, Math.sin(a) * L * 0.4), [0.6, 0.9, 3], 0.35, 0.9);
          }
        }
      }
    }

    // A car near enough to see well: a smooth glossy body, a glass cabin, round wheels, LED lights.
    car_model(g, v, F, W, L, paint, kind, flash) {
      const B = this.B;
      const style = kind === "car" ? ["sedan", "hatch", "coupe"][Math.trunc(Math.abs(v.x * 3 + v.speed * 7)) % 3]
                                   : { police: "sedan", federal: "suv", rogue: "wedge" }[kind] || "sedan";
      const S = CAR_SHAPES[style];
      const y0 = kind === "rogue" ? 0.08 : 0.1;
      const z = (s) => (s - 0.5) * L;
      const top = (s) => {                                // the body's top at s, from its rings
        const b = S.body;
        for (let i = 0; i + 1 < b.length; i++) if (s <= b[i + 1][0]) {
          const t = (s - b[i][0]) / (b[i + 1][0] - b[i][0]);
          return y0 + b[i][1] + (b[i + 1][1] - b[i][1]) * t;
        }
        return y0 + b[b.length - 1][1];
      };
      const gloss = kind === "federal" ? 0.85 : kind === "rogue" ? 0.8 : 0.6;
      B.shell(F, S.body.map(([s, h, w]) => ({ z: z(s), w: w * W, h, y: y0, n: S.n })), () => [paint, ZERO, gloss]);
      const glass = [0.025, 0.04, 0.07];
      const cab = S.cabin.map(([s, h, w]) => ({ z: z(s), w: w * W, h, y: top(s) - 0.012, n: S.cn || S.n, tumble: 0.3 }));
      B.shell(F, cab, () => [glass, [0.0, 0.015, 0.025], 0.97]);
      const roof = kind === "police" ? rgb("white", 0.9) : scale(paint, 1.05);
      const lid = cab.filter((r) => r.z >= z(S.roof[0]) && r.z <= z(S.roof[1]));
      if (lid.length >= 2) B.shell(F, lid.map((r) => ({ z: r.z, w: r.w * 0.72, h: 0.035, y: r.y + r.h - 0.022, n: 4 })), () => [roof, ZERO, gloss]);
      // wheels, turning
      const spin = -(v.y * UNIT) / 0.13;
      const ring = { police: [0.2, 0.5, 3], federal: [1.2, 0.2, 2.6], rogue: [2.4, 2.6, 3] }[kind] || null;
      for (const zz of [L * 0.31, -L * 0.31]) for (const sd of [-1, 1])
        B.round_wheel(F, sd * (W / 2 - 0.04), 0.13, zz, 0.13, 0.085, { glow: ring, spin, N: 12 });
      // a neon line along each side (the chasers), chrome along the sills (the rest)
      const line = { police: [0.3, 0.8, 4], federal: [1.6, 0.25, 3.2], rogue: [2.5, 2.7, 3.2] }[kind];
      for (const sd of [-1, 1]) {
        if (line) B.box(F, sd * (W / 2 + 0.004), y0 + 0.09, 0, 0.008, 0.018, L * 0.78, ZERO, line);
        else B.box(F, sd * (W / 2 + 0.002), y0 + 0.05, 0, 0.006, 0.02, L * 0.6, rgb("steel", 0.9), ZERO);
      }
      const fy = y0 + S.body[S.body.length - 2][1] * 0.62, ry = y0 + S.body[1][1] * 0.72;
      this.lights(F, W, L, fy, v, { ry });
      if (kind === "police") {                            // the light bar, and POLICE in light along its doors
        const [a, b] = flash ? [[4, 0.2, 0.15], [0.2, 0.4, 4]] : [[0.2, 0.4, 4], [4, 0.2, 0.15]];
        const r = lid[Math.floor(lid.length / 2)] || cab[1];
        const y = r.y + r.h + 0.03;
        B.box(F, 0, y - 0.01, r.z, W * 0.66, 0.025, 0.1, [0.05, 0.05, 0.06], ZERO, false);
        B.box(F, -W * 0.17, y + 0.015, r.z, W * 0.3, 0.05, 0.09, ZERO, a);
        B.box(F, W * 0.17, y + 0.015, r.z, W * 0.3, 0.05, 0.09, ZERO, b);
        this.dot(at(F, -W * 0.17, y + 0.05, r.z), a, 0.7, 0.45);
        this.dot(at(F, W * 0.17, y + 0.05, r.z), b, 0.7, 0.45);
      }
      const under = { federal: [0.5, 0.1, 0.9], rogue: [0.8, 0.9, 1.2], police: [0.1, 0.3, 1.0] }[kind];
      if (under) this.glow_quad(at(F, 0, 0.02, 0), F, W * 1.5, L * 1.2, under, 0.22);
      if (kind === "rogue") {
        for (let k = 1; k < 12; k++) for (const sd of [-1, 1])
          this.dot(at(F, sd * W * 0.32, 0.25, -L / 2 - k * 0.25), [1.4, 1.5, 1.8], 0.22, 0.6 * (1 - k / 12));
      }
    }

    // One of the white car's ghosts: the car again as a flickering wireframe of white light (drawn
    // with the city's glowing edges), shimmering, fading as its time runs out, streaming light behind.
    build_ghost(g, v, base, fwd) {
      const W = Math.max(0.3, v.w * LANE_W), L = v.h * UNIT;
      const lean = Math.max(-0.25, Math.min(0.25, (v.vx || 0) * 0.06));
      const F = frame(add(base, [0, Math.sin(g.t * 7 + v.x * 3) * 0.04, 0]), fwd, { roll: lean * 0.6, yaw: -lean * 0.8 });
      const fade = Math.min(1, (v.life ?? 1) / 1.5) * (0.75 + 0.25 * Math.sin(g.t * 23 + v.y));
      const warn = (v.state === "warn" || v.state === "ram") && Math.floor(g.t * 12) % 2;
      const col = scale(warn ? [3.0, 1.2, 1.2] : [1.5, 2.2, 3.0], fade);
      const C2 = new Builder(this.wires);
      C2.box(F, 0, 0.24, 0, W, 0.26, L, ZERO, col, true);
      C2.box(F, 0, 0.45, -L * 0.05, W * 0.8, 0.16, L * 0.45, ZERO, col, true);
      for (const zz of [L * 0.31, -L * 0.31]) for (const sd of [-1, 1]) C2.box(F, sd * (W / 2 - 0.04), 0.13, zz, 0.06, 0.24, 0.24, ZERO, scale(col, 0.7), true);
      for (const sd of [-1, 1]) {
        this.dot(at(F, sd * W * 0.33, 0.25, L / 2 + 0.05), [1.6, 2.0, 2.6], 0.3, 0.5 * fade);
        for (let k = 1; k < 9; k++) this.dot(at(F, sd * W * 0.3, 0.25, -L / 2 - k * 0.3), [1.0, 1.5, 2.2], 0.25, 0.5 * fade * (1 - k / 9));
      }
      this.glow_quad(at(F, 0, 0.02, 0), F, W * 1.4, L * 1.1, [0.4, 0.7, 1.2], 0.18 * fade);
      this.hunter_signs(g, v, F, W, L);
    }

    // Head and tail lights (LED strips across the front and back), an indicator, the beams on the road.
    lights(F, Wd, L, y, v, { ry = y, led = true } = {}) {
      const B = this.B;
      if (led) {
        B.box(F, 0, y + 0.03, L / 2 - 0.01, Wd * 0.8, 0.014, 0.03, ZERO, [1.5, 1.9, 2.6]);
        B.box(F, 0, ry + 0.035, -L / 2 + 0.01, Wd * 0.9, 0.02, 0.03, ZERO, [2.2, 0.06, 0.05]);
      }
      for (const s of [-1, 1]) {
        B.box(F, s * Wd * 0.33, y, L / 2 + 0.005, Wd * 0.2, 0.045, 0.02, ZERO, HEAD);
        B.box(F, s * Wd * 0.36, ry, -L / 2 - 0.005, Wd * 0.22, 0.05, 0.02, ZERO, TAIL);
        this.dot(at(F, s * Wd * 0.33, y, L / 2 + 0.05), [1.5, 1.45, 1.3], 0.3, 0.5);
        this.dot(at(F, s * Wd * 0.36, ry, -L / 2 - 0.05), [2, 0.1, 0.05], 0.28, 0.6);
        // reflections in the wet road
        this.glow_quad(at(F, s * Wd * 0.34, 0.012, -L / 2 - 0.5), F, 0.16, 1.0, [1, 0.05, 0.03], 0.35);
      }
      this.glow_quad(at(F, 0, 0.01, L / 2 + 1.7), F, Wd * 1.1, 3.0, [0.9, 0.9, 0.7], 0.08);   // the beams ahead
      if (v.blink > 0 && Math.floor(v.blink * 4) % 2) {
        const right = v.next_lane + 0.5 > v.x;
        const s = (right ? 1 : -1) * (v.oncoming ? -1 : 1);
        B.box(F, s * Wd * 0.5, y, -L / 2 + 0.1, 0.05, 0.07, 0.12, ZERO, [3.2, 1.6, 0.1]);
        this.dot(at(F, s * Wd * 0.5, y, -L / 2 + 0.1), [2.5, 1.2, 0.1], 0.35, 0.7);
      }
    }

    build_carrier(g, v, F, Wd, L, paint) {
      const B = this.B, cab = L * 0.17;
      const deck = [0.18, 0.2, 0.24], rib = [0.32, 0.36, 0.42];
      this.cab(F, Wd, L / 2 - cab, L / 2, 1.1, paint);
      const dl = L - cab - 0.1, dz = -cab / 2 - 0.05;
      B.box(F, 0, DECK - 0.05, dz, Wd, 0.1, dl, deck);
      for (let i = 0; i < 14; i++) B.box(F, 0, DECK + 0.005, dz - dl / 2 + (i + 0.5) * (dl / 14), Wd * 0.9, 0.012, 0.05, rib, scale(GREEN, 0.12));
      for (const s of [-1, 1]) B.box(F, s * Wd * 0.47, DECK + 0.12, dz, 0.05, 0.08, dl, rgb("steel", 0.7), scale(GREEN, 0.3));
      // the ramp at its back, down to the road, with glowing chevrons
      const R = frame(at(F, 0, DECK * 0.5, -L / 2 - 0.45), F.f, { pitch: Math.atan2(DECK, 1.0) });
      R.r = F.r;
      B.box(R, 0, 0, 0, Wd * 0.8, 0.05, 1.15, deck);
      for (let i = 0; i < 3; i++) B.box(R, 0, 0.03, -0.35 + i * 0.35, Wd * 0.5, 0.01, 0.08, ZERO, [2.4, 1.6, 0.2]);
      for (const z of [L / 2 - 0.3, -L / 2 + 0.4, -L / 2 + 0.8, 0]) for (const s of [-1, 1])
        this.lorry_wheel(F, s * (Wd / 2 - 0.05), 0.15, z, 0.15, (v.y * UNIT) / 0.15);
      this.lights(F, Wd, L, 0.4, v, { ry: 0.32 });
    }

    // The ramp down at the back of a ramp truck (L long in all) and the lights along its roof.
    // Returns the frame of the lorry itself, which is the rest of it.
    truck_ramp(F, W, L, wrecked) {
      const B = this.B, long = C.BIG.ramp * UNIT, top = C.BIG.roof, gold = [3, 2.1, 0.3], cyan = [0.3, 2.4, 2.8];
      const body = frame(at(F, 0, 0, long / 2), F.f);
      body.r = F.r; body.u = F.u;
      if (wrecked) return body;
      const R = frame(at(F, 0, top / 2, -L / 2 + long / 2), F.f, { pitch: Math.atan2(top, long) });
      const run = Math.hypot(long, top);
      B.gloss = 0.4;
      B.box(R, 0, -0.03, 0, W * 1.08, 0.06, run, rgb("steel", 0.35));
      B.gloss = 0;
      const beat = Math.floor(this.time * 8) % 7;                        // chevrons, running up it
      for (let i = 0; i < 7; i++) for (const sd of [-1, 1])
        B.tri(at(R, 0, 0.012, -run / 2 + (i + 0.72) * run / 7), at(R, sd * W * 0.42, 0.012, -run / 2 + (i + 0.3) * run / 7),
              at(R, 0, 0.012, -run / 2 + (i + 0.42) * run / 7), ZERO, scale(gold, i === beat ? 1.5 : 0.65));
      for (const sd of [-1, 1]) {
        B.box(R, sd * W * 0.54, 0.03, 0, 0.035, 0.06, run, ZERO, gold);
        B.box(F, sd * W * 0.45, top * 0.4, -L / 2 + long * 0.9, 0.05, top * 0.8, 0.05, rgb("steel", 0.3));      // what holds it up
        B.box(F, sd * W * 0.5, top + 0.02, long / 2 - 0.35, 0.03, 0.04, L - long - 1.0, ZERO, cyan);               // the roof's edges
      }
      for (let i = 0; i < 5; i++) B.box(F, 0, top + 0.006, -L / 2 + long + (i + 0.5) * (L - long - 1.0) / 5, W * 0.5, 0.008, 0.06, ZERO, scale(cyan, 0.6));
      this.dot(at(F, 0, 0.25, -L / 2), [2.5, 1.7, 0.2], 0.8, 0.3);
      return body;
    }

    // A lorry's cab from z0 to z1: rounded, glossy, a wide windscreen, a sun visor of light.
    cab(F, W, z0, z1, h, paint) {
      const B = this.B, d = z1 - z0;
      B.shell(F, [{ z: z0, w: W, h, y: 0.1, n: 8 }, { z: z0 + d * 0.7, w: W, h, y: 0.1, n: 8 },
                  { z: z0 + d * 0.92, w: W * 0.98, h: h * 0.92, y: 0.1, n: 6 }, { z: z1, w: W * 0.94, h: h * 0.72, y: 0.12, n: 5 }],
              () => [paint, ZERO, 0.55]);
      B.shell(F, [{ z: z0 + d * 0.86, w: W * 0.9, h: 0.3, y: 0.1 + h * 0.52, n: 6 }, { z: z0 + d * 0.95, w: W * 0.88, h: 0.27, y: 0.1 + h * 0.52, n: 6 }],
              () => [[0.025, 0.04, 0.07], [0, 0.015, 0.025], 0.97], { M: 14 });
      B.box(F, 0, 0.1 + h * 0.97, z0 + d * 0.8, W * 0.8, 0.02, 0.04, ZERO, [2.6, 1.6, 0.3]);   // the lights over its windscreen
    }

    build_obstacle(g, v, base, fwd, flash) {
      const B = this.B, L = v.h * UNIT, Wd = v.w * LANE_W;
      const F = frame(base, fwd);
      const k = v.kind, t = g.t;
      if (k === "barrier" || k === "barrel" || k === "crate") this.shadow(add(base, [0, 0.008, 0]), F, Wd * 1.3, Math.max(L, 0.4) * 1.3, 0.6);
      if (k === "lift") {
        // The ramp up to an overpass: steep, magenta, an arrow of light pointing up and the way it turns.
        const side = v.over ? v.over.side : 1;
        const R = frame(at(F, 0, 0.45, 0), F.f, { pitch: Math.atan2(0.9, L) });
        B.gloss = 0.4;
        B.box(R, 0, 0, 0, Wd, 0.07, Math.hypot(L, 0.9), [0.3, 0.06, 0.3]);
        B.gloss = 0;
        for (let i = 0; i < 6; i++) B.box(R, 0, 0.04, -L / 2 + (i + 0.5) * (L / 6), Wd * 0.75, 0.01, 0.07, ZERO, [3, 0.4, 2.8]);
        for (const s2 of [-1, 1]) B.box(F, s2 * Wd * 0.47, 0.45, L * 0.2, 0.06, 0.9, L * 0.6, [0.3, 0.08, 0.3], [0.5, 0.05, 0.45]);
        const S = frame(at(F, 0, 2.2, L / 2 + 0.3), F.f);
        B.box(S, 0, 0, 0, 0.06, 0.8, 0.04, ZERO, [3, 0.4, 2.8]);
        B.box(S, side * 0.25, 0.4, 0, 0.55, 0.06, 0.04, ZERO, [3, 0.4, 2.8]);
        B.box(S, side * 0.48, 0.3, 0, 0.06, 0.25, 0.04, ZERO, [3, 0.4, 2.8]);
        this.dot(at(F, 0, 1.0, L / 2), [2.6, 0.3, 2.4], 1.0, 0.35);
        return;
      }
      if (k === "leap") {
        // A jump ramp to the other road: tall, banked toward it, cyan chevrons, a sign pointing across.
        const side = (g.road || 0) === (this.r ?? g.road) ? ((g.road || 0) === 0 ? 1 : -1) : 0;
        const R = frame(at(F, 0, 0.32, 0), F.f, { pitch: Math.atan2(0.65, L), roll: -side * 0.18 });
        B.gloss = 0.4;
        B.box(R, 0, 0, 0, Wd, 0.07, Math.hypot(L, 0.65), [0.08, 0.3, 0.35]);
        B.gloss = 0;
        for (let i = 0; i < 5; i++) B.box(R, 0, 0.04, -L / 2 + (i + 0.5) * (L / 5), Wd * 0.75, 0.01, 0.07, ZERO, [0.3, 2.6, 3.0]);
        for (const s2 of [-1, 1]) B.box(F, s2 * Wd * 0.47, 0.32, L * 0.2, 0.06, 0.65, L * 0.6, [0.1, 0.35, 0.4], [0.05, 0.4, 0.5]);
        if (side) {                                            // the sign: an arrow of light toward the other road
          const S = frame(at(F, side * Wd * 0.9, 1.6, L / 2), F.f);
          B.box(S, 0, 0, 0, 0.9, 0.06, 0.04, ZERO, [0.4, 3, 3.2]);
          for (const d of [-1, 1]) B.box(frame(at(S, side * 0.4, d * 0.12, 0), F.f, {}), 0, 0, 0, 0.35, 0.06, 0.04, ZERO, [0.4, 3, 3.2]);
          B.box(S, -side * 0.2, -0.85, 0, 0.06, 1.7, 0.06, [0.2, 0.22, 0.25]);
          this.dot(at(S, 0, 0, 0), [0.3, 2, 2.4], 1.4, 0.3);
        }
        this.dot(at(F, 0, 0.7, L / 2), [0.3, 2.2, 2.6], 0.8, 0.35);
        return;
      }
      if (k === "ramp") {
        const R = frame(at(F, 0, 0.22, 0), F.f, { pitch: Math.atan2(0.45, L) });
        R.r = F.r;
        B.box(R, 0, 0, 0, Wd, 0.06, Math.hypot(L, 0.45), rgb("gold", 0.5));
        for (let i = 0; i < 4; i++) B.box(R, 0, 0.035, -L / 2 + (i + 0.5) * (L / 4), Wd * 0.7, 0.01, 0.07, ZERO, [3, 2.1, 0.3]);
        for (const s of [-1, 1]) B.box(F, s * Wd * 0.45, 0.22, L * 0.25, 0.05, 0.45, L * 0.5, rgb("gold", 0.3));
        this.dot(at(F, 0, 0.5, L / 2), [2.5, 1.7, 0.2], 0.6, 0.35);
      } else if (k === "barrier") {
        const n = 5;
        for (let i = 0; i < n; i++) B.box(F, -Wd / 2 + (i + 0.5) * (Wd / n), 0.28, 0, Wd / n, 0.4, L * 0.6, i % 2 ? rgb("white", 0.85) : rgb("red", 0.85));
        for (const s of [-1, 1]) {
          const on = (Math.floor(t * 3) + (s > 0 ? 1 : 0)) % 2;
          B.box(F, s * Wd * 0.42, 0.53, 0, 0.07, 0.07, 0.07, ZERO, on ? [3.5, 1.8, 0.1] : [0.3, 0.15, 0]);
          if (on) this.dot(at(F, s * Wd * 0.42, 0.55, 0), [2.5, 1.3, 0.1], 0.45, 0.7);
        }
      } else if (k === "barrel") {
        for (const a of [0, Math.PI / 4]) {
          const Fb = frame(F.o, F.f, { yaw: a });
          B.box(Fb, 0, 0.24, 0, Wd * 0.75, 0.46, Wd * 0.75, rgb("saffron", 0.8));
        }
        B.box(F, 0, 0.48, 0, Wd * 0.7, 0.03, Wd * 0.7, rgb("red", 0.9), [1.6, 0.6, 0.05]);
        this.dot(at(F, 0, 0.55, 0), [2.2, 0.9, 0.1], 0.45, 0.4 + 0.2 * Math.sin(t * 6 + v.x));
      } else if (k === "shard" || k === "repair") {
        const spin = t * 2.2 + v.y, bob = 0.45 + Math.sin(t * 3 + v.y) * 0.08;
        const S = frame(at(F, 0, bob, 0), F.f, { yaw: spin });
        if (k === "shard") {                                   // a turning diamond of light: refills the bar
          const col = [0.3, 1.0, 1.1], emit = [0.6, 2.4, 2.6];
          const top = at(S, 0, 0.22, 0), bot = at(S, 0, -0.22, 0);
          const ring = [[0.15, 0], [0, 0.15], [-0.15, 0], [0, -0.15]].map(([x, z]) => at(S, x, 0, z));
          for (let i = 0; i < 4; i++) { B.tri(top, ring[i], ring[(i + 1) % 4], col, emit); B.tri(bot, ring[i], ring[(i + 1) % 4], col, scale(emit, 0.7)); }
          this.dot(at(S, 0, 0, 0), [0.4, 1.8, 2], 0.9, 0.45);
        } else {                                               // a green cross: repairs the bike
          B.box(S, 0, 0, 0, 0.36, 0.11, 0.11, ZERO, [0.3, 3, 0.6]);
          B.box(S, 0, 0, 0, 0.11, 0.36, 0.11, ZERO, [0.3, 3, 0.6]);
          this.dot(at(S, 0, 0, 0), [0.3, 2, 0.5], 0.8, 0.45);
        }
        this.glow_quad(at(F, 0, 0.012, 0), F, 0.6, 0.6, k === "shard" ? [0.2, 1, 1] : [0.2, 1, 0.3], 0.35);
      } else if (k === "crate") {
        const s = Math.max(Wd, 0.4);
        B.box(F, 0, s / 2, 0, s, s * 0.9, s, rgb("brown", 0.7));
        for (const y of [0.1, 0.8]) B.box(F, 0, s * y, 0, s * 1.02, 0.04, s * 1.02, rgb("gold", 0.8), [0.8, 0.6, 0.1]);
        B.box(F, 0, s * 0.45, 0, 0.05, s * 0.92, s * 1.02, rgb("gold", 0.8), [0.8, 0.6, 0.1]);
        this.dot(at(F, 0, s, 0), [1.6, 1.2, 0.2], 0.45, 0.3 + 0.2 * Math.sin(t * 4 + v.y));
      } else if (k === "bomb") {
        B.ball(F, 0, 0.17, 0, 0.17, [0.05, 0.05, 0.06]);
        B.box(F, 0, 0.36, 0, 0.05, 0.06, 0.05, rgb("steel", 0.8));
        const blink = Math.floor(t * (v.fuse > 0.6 ? 5 : 14)) % 2 === 0;
        if (blink) {
          B.box(F, 0, 0.4, 0, 0.06, 0.04, 0.06, ZERO, [5, 0.3, 0.2]);
          this.dot(at(F, 0, 0.42, 0), [3, 0.2, 0.1], 0.55, 0.9);
          this.glow_quad(at(F, 0, 0.012, 0), F, 0.7, 0.7, [1, 0.05, 0.05], 0.3);
        }
      } else if (k === "oil") {
        const age = Math.max(0, Math.min(1, v.fuse / 2));
        B.disc(F, 0, 0, Wd * 0.5, L * 0.5, 0.012, [0.02, 0.01, 0.04], [0.06 * age, 0.02, 0.12 * age], 0.18);
        B.disc(F, Wd * 0.1, -L * 0.08, Wd * 0.22, L * 0.18, 0.016, [0.1, 0.05, 0.2], [0.25, 0.08, 0.45], 0.3);
      }
    }

    // The bike, its rider and passenger, its light trail.
    // Where the bike is and how it sits: its frame (leaning, pitching, turning), its height off the road.
    bike_frame(g) {
      let h = 0, pitch = 0;
      if (g.carried && g.carrier) h = DECK;
      else if (g.air > 0 && g.air_full > 0) {
        const s = 1 - g.air / g.air_full;
        h = (g.air_base || 0) * (1 - s * s) + Math.sin(Math.PI * s) * (g.air_hop ?? 0.9 + g.air_full * 0.7);
        pitch = (0.5 - s) * (g.air_hop != null ? 0.15 : 0.5);
      } else if (g.top) {
        h = g.top_h();
        if (h > 0 && h < C.BIG.roof) pitch = Math.atan2(C.BIG.roof, C.BIG.ramp * UNIT);
      }
      // (the nose comes up and down over a moment, not at once)
      if (this.pitch_at !== g.t) { this.pitch = (this.pitch ?? pitch) + (pitch - (this.pitch ?? pitch)) * Math.min(1, 9 * Math.max(0, g.t - (this.pitch_at ?? g.t))); this.pitch_at = g.t; }
      pitch = this.pitch;
      const face = g.facing ? g.facing() : 0, way = Math.cos(Math.PI * face);
      const lift = g.lifting ? this.lifting_at(g) : null;
      // (it leans into where it steers and into the bends, going over and coming up smoothly)
      if (this.lean_at !== g.t || this.lean_of !== g) {
        const dt = this.lean_of === g ? Math.max(0, Math.min(0.1, g.t - this.lean_at)) : 0, down = g.air > 0 || g.carried || g.top || !g.curvature ? 0.5 : 1;
        const want = Math.max(-0.78, Math.min(0.78, (g.vx || 0) * 0.125 * way + (g.curvature && !g.lifting && !g.carried ? g.curvature(g.y) * g.speed ** 2 * 0.045 * way : 0))) * down;
        if (this.lean_of !== g) { this.lean = this.lean_v = 0; }
        for (let k = 0; k < 4; k++) { const s = dt / 4; this.lean_v += ((want - this.lean) * 130 - this.lean_v * 20) * s; this.lean += this.lean_v * s; }
        this.lean_at = g.t; this.lean_of = g;
      }
      const roll = (lift ? lift.roll : 0) + this.lean * (this.view === "first" ? 0.55 : 1) + Math.sin(Math.PI * face) * 0.45 * (g.turn_from || 1);
      const fwd = lift ? lift.fwd : this.forward(g, g.y);
      const [blane, bh] = this.bike_at(g);
      this.r = 0;
      let base = this.P(g, blane, g.y, bh + h);
      this.r = null;
      if (lift) base = lift.p;
      const F = frame(base, fwd, { roll, pitch, yaw: -roll * 0.22 * way + Math.PI * face });
      return { F, base, h, roll, fwd, lift };
    }

    build_bike(g, dt, paused) {
      const B = this.B;
      const { F, base, h, roll, fwd } = this.bike_frame(g);
      const L = C.SIZES.bike[1] * UNIT;
      if (g.state !== "wipeout" && !(g.carried && g.carrier) && !g.cross && !g.lifting) {
        const spread = 1 + h * 0.35;
        const on = g.top ? h : 0, up = h - on;
        this.shadow(this.P(g, g.x + roll * 0.3, g.y, 0.009 + on), frame(base, fwd), 0.5 * spread, 1.05 * spread, 0.75 * Math.max(0.15, 1 - up / 2.5));
      }
      const blink = g.hurt > 0 && Math.floor(g.t * 14) % 2 === 0;
      const hide = blink && g.state === "ride";
      if (this.view === "first") { if (g.state !== "wipeout") this.cockpit(g, F, L, h); }
      else if (!hide && g.state !== "wipeout") this.bike_model(g, F, L, h);
      // The light trail: where the tail light has been, a ribbon fading away.
      if (!paused && dt > 0) {
        // (points in the world, so it carries on from road to road)
        this.trail.push(base);
        const far = (p) => Math.hypot(p[0] - base[0], p[1] - base[1], p[2] - base[2]);
        while (this.trail.length && (far(this.trail[0]) > 8 || this.trail.length > 90)) this.trail.shift();
        if (g.state === "wipeout" || g.carried) this.trail = [];
      }
      for (let i = 1; i < this.trail.length; i++) {
        const ta = this.trail[i - 1], tb = this.trail[i];
        const a = i / this.trail.length;
        const pa = add(ta, [0, 0.42, 0]), pb = add(tb, [0, 0.42, 0]);
        const qa = add(ta, [0, 0.34, 0]), qb = add(tb, [0, 0.34, 0]);
        const col = [1.6, 0.08, 0.35], al = a * a * 0.7, bl = ((i + 1) / this.trail.length) ** 2 * 0.7;
        this.glow_tri(pa, qa, pb, col, al, al, bl);
        this.glow_tri(qa, qb, pb, col, al, bl, bl);
      }
    }

    // First person: what the rider sees over the front of an Italian-red sport bike: the tank, the
    // clip-on bars and gloved hands, gold fork caps, the dashboard with its rev bar, the screen, mirrors.
    cockpit(g, F, L, h) {
      const B = this.B;
      const red = [0.7, 0.02, 0.03], carbon = [0.03, 0.03, 0.035], chrome = [0.82, 0.84, 0.9], gold = [0.95, 0.66, 0.18];
      const rubber = [0.035, 0.035, 0.04], leather = [0.03, 0.03, 0.035], white = [0.9, 0.9, 0.92], neon = [0.3, 3.0, 1.3];
      const sub_frame = (x, y, z) => ({ o: at(F, x, y, z), r: F.r, u: F.u, f: F.f });
      // The tank: deep red clearcoat, a white pinstripe either side of its spine, a black filler cap.
      B.shell(F, [{ z: -0.14, y: 0.48, h: 0.1, w: 0.2, n: 2.4 }, { z: -0.02, y: 0.49, h: 0.15, w: 0.28, n: 2.4 },
                  { z: 0.1, y: 0.5, h: 0.17, w: 0.32, n: 2.4 }, { z: 0.21, y: 0.52, h: 0.14, w: 0.28, n: 2.4 }, { z: 0.27, y: 0.55, h: 0.08, w: 0.2, n: 2.4 }],
              (i, k, x, yr) => [Math.abs(Math.abs(x) - 0.055) < 0.007 && yr > 0.35 ? white : red, ZERO, 0.95], { M: 22 });
      B.ball(F, 0, 0.675, 0.09, 0.034, carbon, ZERO, 0.22, { gloss: 0.9, N: 12, Mr: 4 });
      B.ball(F, 0, 0.682, 0.09, 0.02, chrome, ZERO, 0.2, { gloss: 1, N: 10, Mr: 3 });
      // The top clamp, slim and dark, a chrome stem nut; gold fork caps either side.
      B.gloss = 0.85;
      B.box(F, 0, 0.737, 0.31, 0.17, 0.012, 0.058, [0.13, 0.13, 0.15]);
      B.gloss = 0;
      B.ball(F, 0, 0.746, 0.31, 0.016, chrome, ZERO, 0.6, { gloss: 1, N: 8, Mr: 4 });
      for (const sd of [-1, 1]) {
        B.tube(F, [sd * 0.085, 0.7, 0.31], [sd * 0.085, 0.752, 0.31], 0.015, 0.015, gold, { gloss: 0.95, n: 10 });
        B.ball(F, sd * 0.085, 0.754, 0.31, 0.009, gold, ZERO, 0.5, { gloss: 1, N: 8, Mr: 3 });
      }
      // The clip-on bars: switch housings with lit buttons, rubber grips, chrome bar-end weights,
      // levers; the brake fluid reservoir on the right.
      for (const sd of [-1, 1]) {
        B.tube(F, [sd * 0.085, 0.732, 0.31], [sd * 0.235, 0.708, 0.275], 0.011, 0.011, carbon, { gloss: 0.6, n: 8 });
        B.gloss = 0.55;
        B.box(sub_frame(sd * 0.237, 0.715, 0.274), 0, 0, 0, 0.034, 0.032, 0.036, carbon);
        B.gloss = 0;
        B.box(sub_frame(sd * 0.237, 0.733, 0.272), 0, 0, 0, 0.008, 0.004, 0.008, ZERO, sd < 0 ? [2.6, 1.4, 0.2] : [2.6, 0.3, 0.2]);
        B.tube(F, [sd * 0.255, 0.706, 0.272], [sd * 0.345, 0.701, 0.262], 0.017, 0.017, rubber, { gloss: 0.15, n: 10 });
        B.tube(F, [sd * 0.345, 0.701, 0.262], [sd * 0.37, 0.7, 0.26], 0.015, 0.013, chrome, { gloss: 1, n: 10 });
        B.tube(F, [sd * 0.24, 0.712, 0.29], [sd * 0.34, 0.712, 0.335], 0.005, 0.004, chrome, { gloss: 1, n: 5 });
      }
      B.gloss = 0.95;
      B.box(sub_frame(0.19, 0.768, 0.292), 0, 0, 0, 0.04, 0.03, 0.03, [0.18, 0.18, 0.2], [0.02, 0.01, 0.0]);
      B.gloss = 0;
      // Gloves with knuckle armour, gripping the bars; forearms in black leather, a white stripe on each.
      for (const sd of [-1, 1]) {
        B.ball(F, sd * 0.3, 0.712, 0.258, 0.037, leather, ZERO, 0.85, { gloss: 0.45, N: 10, Mr: 6 });
        B.ball(F, sd * 0.3, 0.737, 0.27, 0.022, [0.08, 0.08, 0.09], ZERO, 0.6, { gloss: 0.9, N: 8, Mr: 4 });
        B.tube(F, [sd * 0.275, 0.705, 0.285], [sd * 0.33, 0.705, 0.285], 0.012, 0.012, leather, { gloss: 0.45, n: 6 });   // the fingers
        B.tube(F, [sd * 0.3, 0.728, 0.236], [sd * 0.275, 0.84, -0.16], 0.032, 0.046, leather, { gloss: 0.45, n: 10 });
        B.tube(F, [sd * 0.302, 0.762, 0.236], [sd * 0.278, 0.886, -0.16], 0.004, 0.005, ZERO, { emit: [1.6, 1.7, 1.8], ends: false, n: 4 });
      }
      // The nose fairing round the dashboard: red outside, carbon inside, a line of neon where it
      // meets the screen.
      B.shell(F, [{ z: 0.34, y: 0.62, h: 0.2, w: 0.44, n: 2.6 }, { z: 0.46, y: 0.64, h: 0.21, w: 0.38, n: 2.6 }, { z: 0.56, y: 0.66, h: 0.16, w: 0.28, n: 2.6 },
                  { z: 0.63, y: 0.68, h: 0.08, w: 0.16, n: 2.6 }], () => [red, ZERO, 0.95], { M: 18 });
      B.shell(F, [{ z: 0.355, y: 0.79, h: 0.035, w: 0.36, n: 3 }, { z: 0.46, y: 0.81, h: 0.04, w: 0.33, n: 3 }], () => [carbon, ZERO, 0.6], { M: 14 });
      B.tube(F, [-0.16, 0.85, 0.47], [0, 0.875, 0.5], 0.004, 0.004, ZERO, { emit: neon, ends: false, n: 4 });
      B.tube(F, [0, 0.875, 0.5], [0.16, 0.85, 0.47], 0.004, 0.004, ZERO, { emit: neon, ends: false, n: 4 });
      // The screen: smoked, its top edge catching the light.
      B.shell(F, [{ z: 0.47, y: 0.84, h: 0.02, w: 0.3, n: 3 }, { z: 0.55, y: 0.86, h: 0.09, w: 0.27, n: 3 }, { z: 0.62, y: 0.84, h: 0.05, w: 0.18, n: 3 }],
              () => [[0.03, 0.05, 0.07], [0.01, 0.035, 0.045], 0.98], { M: 14 });
      B.tube(F, [-0.12, 0.95, 0.56], [0.12, 0.95, 0.56], 0.003, 0.003, ZERO, { emit: [0.8, 1.6, 1.8], ends: false, n: 4 });
      // The dashboard: a rounded bezel, a curved rev gauge that climbs with the speed, a speed bar,
      // the slow motion and damage lights.
      const D = frame(at(F, 0, 0.888, 0.395), F.f, { pitch: 1.1 }); D.r = F.r;
      B.gloss = 0.7;
      B.box(D, 0, -0.004, 0, 0.21, 0.01, 0.11, carbon);
      B.gloss = 0;
      B.box(D, 0, 0.002, 0, 0.19, 0.004, 0.094, [0.005, 0.008, 0.015], [0.0, 0.02, 0.05]);
      const rev = Math.max(0, Math.min(1, (g.speed - C.SPEED_MIN) / (C.SPEED_MAX - C.SPEED_MIN))) * (0.85 + 0.15 * Math.sin(g.t * 40));
      for (let i = 0; i < 22; i++) {
        const a = Math.PI * (1.1 - (i / 21) * 1.2), lit = i / 22 < rev;
        const col = i < 13 ? [0.3, 2.6, 0.9] : i < 18 ? [2.6, 2.0, 0.2] : [3, 0.25, 0.2];
        B.box(D, Math.cos(a) * 0.07, 0.006, -Math.sin(a) * 0.04 + 0.018, 0.008, 0.003, 0.008, ZERO, lit ? col : scale(col, 0.05));
      }
      for (let i = 0; i < 10; i++) {
        const lit = i / 10 < g.speed / C.SPEED_MAX;
        B.box(D, -0.04 + i * 0.009, 0.006, -0.03, 0.006, 0.003, 0.01, ZERO, lit ? [0.5, 1.8, 2.6] : [0.02, 0.06, 0.08]);
      }
      B.box(D, 0.075, 0.006, -0.034, 0.012, 0.003, 0.012, ZERO, g.slowing ? [0.4, 2.2, 3] : [0.02, 0.06, 0.08]);
      B.box(D, -0.075, 0.006, -0.034, 0.012, 0.003, 0.012, ZERO, g.hurt > 0 && Math.floor(g.t * 8) % 2 ? [3, 0.3, 0.2] : [0.06, 0.01, 0.01]);
      // The mirrors: teardrop housings in red on slim stalks, their glass catching the sky behind.
      for (const sd of [-1, 1]) {
        B.tube(F, [sd * 0.16, 0.79, 0.5], [sd * 0.245, 0.815, 0.49], 0.006, 0.004, carbon, { gloss: 0.6, n: 6 });
        const M = sub_frame(sd * 0.29, 0, 0);
        B.shell(M, [{ z: 0.505, y: 0.805, h: 0.012, w: 0.02, n: 2.2 }, { z: 0.49, y: 0.79, h: 0.048, w: 0.1, n: 2.6 }, { z: 0.475, y: 0.792, h: 0.044, w: 0.094, n: 2.6 }],
                () => [red, ZERO, 0.95], { M: 12, caps: false });
        B.box(M, 0, 0.814, 0.474, 0.088, 0.038, 0.003, [0.04, 0.05, 0.07], [0.15, 0.2, 0.35]);
      }
      this.glow_quad(at(F, 0, 0.01 - h, L / 2 + 3.5), F, 1.6, 6.0, [0.8, 0.85, 0.7], 0.09);   // the lamp's beam
    }

    // The bike: a sport fairing in gloss black with neon piping, round neon wheels, the rider in
    // black with a white helmet, the passenger in gold, the package on its back.
    bike_model(g, F, L, h) {
      const B = this.B;
      const neon = [0.3, 3.0, 1.3], chrome = [0.75, 0.78, 0.85], black = [0.025, 0.025, 0.03];
      const spin = -(g.y * UNIT) / 0.2;
      B.round_wheel(F, 0, 0.2, L * 0.36, 0.2, 0.075, { glow: neon, spin });
      B.round_wheel(F, 0, 0.21, -L * 0.34, 0.21, 0.1, { glow: neon, spin });
      for (const sd of [-1, 1]) {
        B.tube(F, [sd * 0.05, 0.2, L * 0.36], [sd * 0.05, 0.56, L * 0.25], 0.014, 0.018, chrome, { gloss: 0.9, ends: false, n: 6 });   // the forks
        B.tube(F, [sd * 0.06, 0.21, -L * 0.34], [sd * 0.05, 0.3, -L * 0.02], 0.016, 0.022, black, { gloss: 0.5, ends: false, n: 6 });  // the swingarm
      }
      B.box(F, 0, 0.27, L * 0.02, 0.15, 0.15, 0.26, [0.04, 0.04, 0.05]);                      // the engine,
      B.box(F, 0, 0.27, L * 0.02, 0.156, 0.025, 0.2, ZERO, [0.3, 2.2, 2.6]);                  // its glowing core
      // the fairing: [where along, bottom, height, width]
      const fair = [[0, 0.5, 0.03, 0.04], [0.1, 0.45, 0.09, 0.11], [0.3, 0.38, 0.12, 0.17], [0.5, 0.33, 0.21, 0.24],
                    [0.72, 0.29, 0.27, 0.26], [0.88, 0.3, 0.2, 0.21], [1, 0.35, 0.07, 0.09]];
      const rings = fair.map(([sv, y, hh, w]) => ({ z: (sv - 0.47) * L, y, h: hh, w, n: 2.6 }));
      B.shell(F, rings, () => [black, ZERO, 0.8], { M: 16 });
      for (const sd of [-1, 1]) for (let i = 1; i + 2 < rings.length; i++) {       // neon piping along its sides
        const a = rings[i], b = rings[i + 1];
        B.tube(F, [sd * (a.w / 2 + 0.002), a.y + a.h * 0.42, a.z], [sd * (b.w / 2 + 0.002), b.y + b.h * 0.42, b.z], 0.006, 0.006, ZERO,
               { emit: neon, ends: false, n: 4 });
      }
      B.shell(F, [{ z: L * 0.24, y: 0.52, h: 0.02, w: 0.15, n: 3 }, { z: L * 0.34, y: 0.54, h: 0.1, w: 0.17, n: 3 }, { z: L * 0.42, y: 0.5, h: 0.05, w: 0.15, n: 3 }],
              () => [[0.03, 0.06, 0.08], [0.02, 0.1, 0.1], 0.97], { M: 12 });                // the windscreen
      B.shell(F, [{ z: -L * 0.3, y: 0.5, h: 0.035, w: 0.11 }, { z: -L * 0.02, y: 0.47, h: 0.05, w: 0.17 }], () => [[0.02, 0.02, 0.02], ZERO, 0.25], { M: 10 });
      for (const sd of [-1, 1]) B.box(F, sd * 0.035, 0.42, L * 0.47, 0.05, 0.025, 0.02, ZERO, HEAD);   // twin lamps
      B.box(F, 0, 0.53, -L * 0.45, 0.07, 0.014, 0.02, ZERO, TAIL);                                       // the tail light
      for (const sd of [-1, 1]) B.box(F, sd * 0.07, 0.5, -L * 0.43, 0.025, 0.012, 0.015, ZERO, [3, 1.5, 0.1]);   // indicators
      B.tube(F, [0.09, 0.22, -L * 0.05], [0.1, 0.33, -L * 0.42], 0.025, 0.03, chrome, { gloss: 0.9, ends: false, n: 8 });   // the exhaust
      this.dot(at(F, 0.1, 0.33, -L * 0.45), [0.4, 0.9, 2.4], 0.11, 0.5 + 0.3 * Math.sin(g.t * 30));
      const visor = (col, gloss) => (n) => {
        const fwd = n[0] * F.f[0] + n[1] * F.f[1] + n[2] * F.f[2], up = n[0] * F.u[0] + n[1] * F.u[1] + n[2] * F.u[2];
        return fwd > 0.3 && Math.abs(up) < 0.45 ? [[0.02, 0.04, 0.06], [0.08, 0.6, 0.7], 1] : [col, ZERO, gloss];
      };
      // the rider, leaning into the bike
      const leather = [0.03, 0.03, 0.035];
      B.tube(F, [0, 0.55, -L * 0.02], [0, 0.84, L * 0.13], 0.1, 0.12, leather, { gloss: 0.35, ends: false });
      B.ball(F, 0, 0.98, L * 0.18, 0.1, null, ZERO, 1, { paint: visor(rgb("white", 0.95), 0.9) });
      B.box(F, 0, 1.075, L * 0.17, 0.012, 0.012, 0.17, ZERO, neon);                              // a neon stripe over the helmet
      for (const sd of [-1, 1]) {
        B.tube(F, [sd * 0.12, 0.77, L * 0.14], [sd * 0.15, 0.66, L * 0.23], 0.035, 0.03, leather, { gloss: 0.35 });
        B.tube(F, [sd * 0.15, 0.66, L * 0.23], [sd * 0.2, 0.6, L * 0.29], 0.03, 0.028, leather, { gloss: 0.35 });
        B.tube(F, [sd * 0.09, 0.55, -L * 0.02], [sd * 0.14, 0.5, L * 0.16], 0.05, 0.04, leather, { gloss: 0.35 });
        B.tube(F, [sd * 0.14, 0.5, L * 0.16], [sd * 0.12, 0.3, L * 0.03], 0.04, 0.03, leather, { gloss: 0.35 });
      }
      // the passenger, in gold, holding on
      const gold = [0.36, 0.25, 0.05], piping = [2.4, 1.7, 0.3];
      B.tube(F, [0, 0.56, -L * 0.24], [0, 0.79, -L * 0.15], 0.1, 0.115, gold, { gloss: 0.55, ends: false });
      B.ball(F, 0, 0.9, -L * 0.12, 0.096, null, ZERO, 1, { paint: visor(rgb("gold", 1.0), 0.95) });
      // glowing piping down its back and over its shoulders
      B.tube(F, [0, 0.6, -L * 0.24 - 0.105], [0, 0.78, -L * 0.15 - 0.118], 0.006, 0.006, ZERO, { emit: piping, ends: false, n: 4 });
      B.tube(F, [-0.12, 0.79, -L * 0.15 - 0.06], [0.12, 0.79, -L * 0.15 - 0.06], 0.006, 0.006, ZERO, { emit: piping, ends: false, n: 4 });
      for (const sd of [-1, 1]) {
        B.tube(F, [sd * 0.12, 0.8, -L * 0.13], [sd * 0.15, 0.68, -L * 0.02], 0.033, 0.03, gold, { gloss: 0.55 });
        B.tube(F, [sd * 0.15, 0.68, -L * 0.02], [sd * 0.07, 0.62, L * 0.05], 0.03, 0.026, gold, { gloss: 0.55 });
        const kicking = g.kick && (g.kick[0] === "left" ? -1 : 1) === sd;
        if (kicking) B.tube(F, [sd * 0.09, 0.57, -L * 0.24], [sd * 0.62, 0.46, -L * 0.2], 0.05, 0.035, gold, { gloss: 0.55 });
        else {
          B.tube(F, [sd * 0.09, 0.57, -L * 0.24], [sd * 0.15, 0.5, -L * 0.1], 0.05, 0.04, gold, { gloss: 0.55 });
          B.tube(F, [sd * 0.15, 0.5, -L * 0.1], [sd * 0.13, 0.31, -L * 0.21], 0.04, 0.03, gold, { gloss: 0.55 });
        }
      }
      // the package on its back, its seams glowing
      B.gloss = 0.85;
      B.box(F, 0.0, 0.66, -L * 0.33, 0.15, 0.11, 0.06, [0.08, 0.07, 0.06]);
      B.gloss = 0;
      for (const yy of [0.607, 0.713]) B.box(F, 0, yy, -L * 0.33 - 0.031, 0.15, 0.006, 0.004, ZERO, [2.2, 1.6, 0.25]);
      B.box(F, 0, 0.66, -L * 0.33 - 0.031, 0.006, 0.11, 0.004, ZERO, [2.2, 1.6, 0.25]);
      if (g.kick) this.dot(at(F, (g.kick[0] === "left" ? -1 : 1) * 0.62, 0.46, -L * 0.2), [1.5, 1.2, 0.3], 0.5, 0.5);
      this.dot(at(F, 0, 0.42, L * 0.5), [1.6, 1.6, 1.4], 0.42, 0.6);
      this.dot(at(F, 0, 0.53, -L * 0.47), [2.2, 0.1, 0.05], 0.2, 0.6);
      this.glow_quad(at(F, 0, 0.01 - h, L / 2 + 2.8), F, 1.2, 5.0, [0.8, 0.85, 0.7], 0.07);   // the lamp's beam
    }

    // A black car's jumper: a slim figure in a dark suit with an orange visor and glowing stripes,
    // crouched on a roof, flung out in a leap, tumbling when thrown off.
    build_jumper(g, j, paused) {
      const B = this.B;
      const fwd = scale(this.forward(g, j.y), g.dir || 1);
      const base = this.P(g, j.x, j.y, j.h);
      const tumble = j.state === "fall" ? j.t : 0;
      const F = frame(base, fwd, { pitch: tumble * 8, roll: tumble * 5 });
      const suit = [0.05, 0.06, 0.08], orange = [3.2, 1.2, 0.2];
      const crouch = j.state === "ride" || j.state === "board" ? 1 : 0, leap = j.state === "leap";
      const hipY = 0.4 - crouch * 0.14, neck = [0, 0.76 - crouch * 0.18, 0.04 + crouch * 0.1];
      const T = (a, b, r0, r1) => B.tube(F, a, b, r0 * 1.2, r1 * 1.2, suit, { gloss: 0.15, n: 6 });
      T([0, hipY, 0], neck, 0.075, 0.085);
      B.tube(F, [0.0, hipY + 0.02, -0.075], [0, neck[1] - 0.02, neck[2] - 0.085], 0.006, 0.006, ZERO, { emit: orange, ends: false, n: 4 });
      const visor = (n) => {
        const f = n[0] * F.f[0] + n[1] * F.f[1] + n[2] * F.f[2], u = n[0] * F.u[0] + n[1] * F.u[1] + n[2] * F.u[2];
        return f > 0.25 && Math.abs(u) < 0.4 ? [[0.1, 0.03, 0], orange, 1] : [[0.04, 0.045, 0.06], ZERO, 0.3];
      };
      B.ball(F, 0, neck[1] + 0.13, neck[2] + 0.03, 0.088, null, ZERO, 1.1, { paint: visor, N: 8, Mr: 5 });
      for (const sd of [-1, 1]) {
        const sh = [sd * 0.09, neck[1] - 0.03, neck[2]];
        if (leap) { T(sh, [sd * 0.24, neck[1] + 0.05, 0.12], 0.028, 0.025); T([sd * 0.24, neck[1] + 0.05, 0.12], [sd * 0.36, neck[1] + 0.16, 0.2], 0.025, 0.022); }
        else if (crouch) { T(sh, [sd * 0.16, neck[1] - 0.2, 0.2], 0.028, 0.025); T([sd * 0.16, neck[1] - 0.2, 0.2], [sd * 0.15, 0.03, 0.16], 0.025, 0.022); }
        else { T(sh, [sd * 0.15, neck[1] - 0.25, 0.02], 0.028, 0.025); T([sd * 0.15, neck[1] - 0.25, 0.02], [sd * 0.2, neck[1] - 0.45, 0.1], 0.025, 0.022); }
        const hip = [sd * 0.065, hipY, 0];
        if (leap) { T(hip, [sd * 0.08, hipY - 0.02, 0.22], 0.04, 0.034); T([sd * 0.08, hipY - 0.02, 0.22], [sd * 0.08, hipY - 0.3, 0.1], 0.034, 0.028); }
        else if (crouch) { T(hip, [sd * 0.11, hipY + 0.06, 0.2], 0.04, 0.034); T([sd * 0.11, hipY + 0.06, 0.2], [sd * 0.1, 0.02, 0.05], 0.034, 0.028); }
        else { T(hip, [sd * 0.09, hipY - 0.2, 0.06], 0.04, 0.034); T([sd * 0.09, hipY - 0.2, 0.06], [sd * 0.1, 0.0, -0.05], 0.034, 0.028); }
        B.tube(F, [sd * 0.08, neck[1] - 0.05, neck[2] + 0.06], [sd * 0.072, hipY + 0.05, 0.075], 0.005, 0.005, ZERO, { emit: orange, ends: false, n: 4 });
      }
      let tr = this.jtrails.get(j);
      if (!tr) this.jtrails.set(j, (tr = []));
      if (!paused) { tr.push(add(base, [0, 0.5, 0])); if (tr.length > 14) tr.shift(); }
      if (leap) tr.forEach((p, i) => this.dot(p, [2.6, 0.9, 0.15], 0.22, (i / tr.length) * 0.6));
      if (j.h > 0.05) this.shadow(this.P(g, j.x, j.y, 0.01), frame(this.P(g, j.x, j.y), this.forward(g, j.y)), 0.35, 0.45, 0.5);
    }

    build_effects(g) {
      const t = g.t;
      for (const b of g.blasts) {                          // fireballs: [x, y, age, size]
        const [x, y, age, size] = b;
        const s = age / 0.9;
        const p = this.P(g, x, y, 0.4 + s * 1.2);
        this.dot(p, [3, 2.2, 1.2], size * (1.2 + s * 3.2), (1 - s) * 1.0);
        this.dot(p, [3, 0.9, 0.15], size * (2.2 + s * 4.5), (1 - s) * 0.7);
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2 + x;
          const r = s * size * 2.2;
          this.dot(this.P(g, x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r, 0.15 + s * 0.5), [2.5, 0.8, 0.1], 0.9 * size, (1 - s) * 0.6);
        }
        this.glow_quad(this.P(g, x, y, 0.02), frame(this.P(g, x, y), this.forward(g, y)), size * (2 + 4 * s), size * (2 + 4 * s), [1.4, 0.45, 0.1], (1 - s) * 0.8);
      }
      for (const sp of g.sparks) {                          // [x, y, dx, dy, life, kind]
        const [x, y, , , life, kind] = sp;
        const seed = Math.abs(Math.sin(x * 91.7 + y * 13.1)) ;
        const h = 0.1 + Math.max(0, Math.sin(Math.min(1, life) * Math.PI)) * (0.4 + seed * 1.3);
        if (kind === "fire") this.dot(this.P(g, x, y, h), [3, 0.8 + seed, 0.1], 0.7, Math.min(1, life * 2));
        else if (kind === "debris") this.dot(this.P(g, x, y, h * 0.6), [0.5, 0.35, 0.3], 0.3, Math.min(1, life * 2));
        else if (kind === "ghost") this.dot(this.P(g, x, y, h), [1.2, 1.8, 2.8], 0.3, Math.min(1, life * 2));
        else this.dot(this.P(g, x, y, h), [3, 2.4, 1.2], 0.28, Math.min(1, life * 3));
      }
      for (const bl of g.bullets) {                         // [x, y, dx, dy, life, kind, who]
        const [x, y, dx, dy, , kind] = bl;
        if (kind === "round") {
          this.dot(this.P(g, x, y, 0.5), [3.5, 0.8, 0.3], 1.2, 1);
          for (let k = 1; k < 6; k++) this.dot(this.P(g, x - dx * k * 0.02, y - dy * k * 0.02, 0.5), [2.5, 0.4, 0.1], 0.8, 0.6 - k * 0.1);
        } else {
          for (let k = 0; k < 7; k++) this.dot(this.P(g, x - dx * k * 0.008, y - dy * k * 0.008, 0.5), [3, 2.3, 0.6], 0.32, 1 - k * 0.13);
        }
      }
      for (const s of g.shots) {                            // the passenger's: [x, y, target, life]
        const [x, y] = s;
        this.dot(this.P(g, x, y, 0.75), [0.5, 2.5, 3.2], 0.9, 1);
        for (let k = 1; k < 5; k++) this.dot(this.P(g, x, y - k * 0.12, 0.75), [0.4, 2, 2.6], 0.5, 0.7 - k * 0.15);
      }
      for (const [x, y, age] of g.pulses) {                 // the EMP, spreading: [x, y, age]
        const s = age / 0.8, r = s * EMP_REACH;
        for (let i = 0; i < 110; i++) {
          const a = (i / 110) * Math.PI * 2;
          this.dot(this.P(g, x + Math.cos(a) * r / 2.4, y + Math.sin(a) * r, 0.25 + 0.15 * Math.sin(a * 6 + t * 20)), [0.6, 1.2, 3.5], 0.55, (1 - s) * 0.9);
        }
        this.glow_quad(this.P(g, x, y, 0.03), frame(this.P(g, x, y), this.forward(g, y)), (r / 2.4) * 2 * LANE_W, r * 2 * UNIT, [0.2, 0.4, 1.4], (1 - s) * 0.35);
      }
    }

    // Code rain: a few streams of glyphs falling through the air, ahead of the camera.
    build_rain(eye, dt, paused) {
      for (const d of this.rain) {
        if (!paused) {
          d.y -= d.v * dt;
          if (Math.random() < dt * 4) d.g = Math.floor(Math.random() * 64);
        }
        if (d.y < -2) Object.assign(d, this.raindrop(false));
        const fw = this.forward_cache || [0, 0, -1];
        const p = [eye[0] + d.x, d.y, eye[2] + d.z];
        for (let k = 0; k < d.len; k++) {
          const a = k === 0 ? 1.0 : 0.55 * (1 - k / d.len);
          const col = k === 0 ? [1.4, 2.2, 1.6] : [0.15, 1.3, 0.45];
          this.points.vertex(p[0], p[1] + k * 0.55, p[2], col[0], col[1], col[2], a * 0.8, 0.5, (d.g + k * 7) % 64);
        }
        void fw;
      }
    }

    // A soft dark patch on the road under something: a solid middle fading out to its edge.
    shadow(c, F, w, l, alpha) {
      if (alpha <= 0) return;
      const N = 14, S = this.shades;
      const ring = (k, f) => {
        const a = (k / N) * Math.PI * 2;
        return add(c, add(scale(F.r, Math.cos(a) * w / 2 * f), scale(F.f, Math.sin(a) * l / 2 * f)));
      };
      const v = (p, a) => S.vertex(p[0], p[1], p[2], 0, 0, 0, a);
      for (let k = 0; k < N; k++) {
        const a0 = ring(k, 0.62), a1 = ring(k + 1, 0.62), b0 = ring(k, 1), b1 = ring(k + 1, 1);
        v(c, alpha); v(a0, alpha); v(a1, alpha);
        v(a0, alpha); v(b0, 0); v(b1, 0);
        v(a0, alpha); v(b1, 0); v(a1, alpha);
      }
    }

    // Where on the screen (CSS pixels across) lane x is, level with the bike.
    project(g, x) {
      if (!this.vp) return null;
      const p = this.P(g, x, g.y + 1.5, 0.3), m = this.vp;
      const cx = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], cw = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
      if (cw <= 0) return null;
      return (cx / cw * 0.5 + 0.5) * this.canvas.clientWidth;
    }

    dot(p, col, size, alpha) {
      if (alpha <= 0) return;
      this.points.vertex(p[0], p[1], p[2], col[0], col[1], col[2], Math.min(1.5, alpha), size, -1);
    }
    glow_tri(a, b, c, col, aa, ab, ac) {
      this.glows.vertex(...a, ...col, aa);
      this.glows.vertex(...b, ...col, ab);
      this.glows.vertex(...c, ...col, ac);
    }
    // A soft rectangle of light lying on the road (beams, reflections, glows), brightest in its middle.
    glow_quad(c, F, w, l, col, alpha) {
      if (alpha <= 0) return;
      const r = scale(F.r, w / 2), f = scale(F.f, l / 2);
      const p = (i, j) => add(c, add(scale(r, i), scale(f, j)));
      const mid = c;
      const ring = [p(-1, -1), p(1, -1), p(1, 1), p(-1, 1)];
      for (let i = 0; i < 4; i++) this.glow_tri(mid, ring[i], ring[(i + 1) % 4], col, alpha, 0, 0);
    }
  }

  // --- the HUD (drawn on a 2D canvas over the 3D one) -----------------------------------
  const HUNTER_COLOURS = { police: ["#5a8cff", "#ff4d5a"], federal: ["#b06bff", "#b06bff"], rogue: ["#ffffff", "#e8f4ff"],
                           ghost: ["#9fd4ff", "rgba(159,212,255,0.4)"] };
  const LOOK_BACK = 30;     // road units behind the bike that a chaser shows up at the screen's bottom edge

  function hud(ctx, g, { paused, w, h, sound, project, touch = false }) {
    ctx.clearRect(0, 0, w, h);
    const S = Math.max(11, Math.min(18, Math.round(w / 95)));
    ctx.font = `bold ${S}px Menlo, Monaco, Consolas, monospace`;
    ctx.textBaseline = "top";
    const glow = (text, x, y, col, align = "left", blur = 10) => {
      ctx.textAlign = align;
      ctx.shadowColor = col; ctx.shadowBlur = touch ? 0 : blur;         // (the blur is slow on a phone)
      ctx.fillStyle = col;
      ctx.fillText(text, x, y);
      ctx.shadowBlur = 0;
      // (a dark edge, to be read in front of the sun)
      ctx.strokeStyle = "rgba(0,8,6,0.8)"; ctx.lineWidth = Math.max(2.5, S * 0.24); ctx.lineJoin = "round";
      ctx.strokeText(text, x, y);
      ctx.fillText(text, x, y);
    };
    const panel = g.world_at && g.world_at(g.y) === "bosch" ? C.BOSCH.parts[Math.round(g.bosch_part(g.y))].toLowerCase() : "";
    const pad = S, key_of = (id, own) => (MR.controls ? MR.controls.name(id).toLowerCase() : own);
    // Top left: the stage and how far to the exit.
    if (touch) glow(`${g.spec.name.toUpperCase()}  ${g.stage + 1}/${STAGES.length}  ${g.road ? "bridge" : g.under_at(g.y) ? "subway" : { moon: "moon", mars: "mars", ponies: "meadow", bosch: panel }[g.world_at(g.y)] || "highway"}`, pad, pad, "#7dffb2");
    else glow(`MONA LISA OVERDRIVE · ${g.spec.name.toUpperCase()}   stage ${g.stage + 1}/${STAGES.length}   ${g.difficulty} (${key_of("level", "l")})   ${g.road ? "on the bridge" : g.under_at(g.y) ? "underground" : { moon: "lunar highway", mars: "red highway", ponies: "rainbow road", bosch: panel }[g.world_at(g.y)] || "highway"}`, pad, pad, "#7dffb2");
    const leap = (g.vehicles || []).find((v) => v.kind === "leap" && !v.passed && (v.y - g.y) * (g.dir || 1) > 0 && (v.y - g.y) * (g.dir || 1) < 45);
    const liftr = (g.vehicles || []).find((v) => v.kind === "lift" && !v.passed && (v.y - g.y) * (g.dir || 1) > 0 && (v.y - g.y) * (g.dir || 1) < 50);
    if (liftr && g.state === "ride" && !g.lifting) {
      ctx.font = `bold ${Math.round(S * 1.15)}px Menlo, Monaco, Consolas, monospace`;
      if (touch) glow(`RAMP IN THE MIDDLE LANE ${liftr.over && liftr.over.side < 0 ? "⇡⇠" : "⇡⇢"}`, w / 2, pad + S * 4.2, "#ff7df2", "center", 16);
      else glow(`OVERPASS: TAKE THE RAMP IN THE MIDDLE LANE ${liftr.over && liftr.over.side < 0 ? "⇡⇠ (it turns left)" : "⇡⇢ (it turns right)"}`, w / 2, h - S * 7.6, "#ff7df2", "center", 16);
    }
    if (leap && g.state === "ride" && !g.cross) {
      ctx.font = `bold ${Math.round(S * 1.15)}px Menlo, Monaco, Consolas, monospace`;
      if (touch) glow(g.road ? "⇠ HIGHWAY RAMP: FAR LEFT" : "BRIDGE RAMP: FAR RIGHT ⇢", w / 2, pad + S * (liftr ? 5.8 : 4.2), "#7ff6ff", "center", 16);
      else glow(g.road ? "⇠ JUMP DOWN TO THE HIGHWAY  (ramp, far left lane)" : "JUMP UP ONTO THE BRIDGE ⇢  (ramp, far right lane)",
           w / 2, h - S * 6.2, "#7ff6ff", "center", 16);
    }
    const big = (g.vehicles || []).find((v) => v.ramp && !v.passed && !v.wrecked && v.y - v.h / 2 - g.y > 0 && v.y - v.h / 2 - g.y < 30);
    if (big && !leap && !liftr && g.state === "ride" && g.dir > 0 && !g.top && !g.carried) {
      ctx.font = `bold ${Math.round(S * 1.15)}px Menlo, Monaco, Consolas, monospace`;
      const way = big.x - g.x < -0.35 ? "⇠ " : big.x - g.x > 0.35 ? "⇢ " : "⇡ ";
      glow(`${way}${big.kind === "train" ? "RAMP: RIDE ON ITS ROOF" : "RAMP TRUCK: RIDE UP OVER IT"}`, w / 2, touch ? pad + S * 4.2 : h - S * 6.2, "#ffd35c", "center", 16);
    }
    const bw = Math.min(w * 0.3, 360), by = pad + S * 1.6;
    ctx.strokeStyle = "rgba(125,255,178,0.6)"; ctx.lineWidth = 1;
    ctx.strokeRect(pad + 0.5, by + 0.5, bw, S * 0.7);
    ctx.shadowColor = "#3dff9a"; ctx.shadowBlur = touch ? 0 : 12;
    ctx.fillStyle = "#3dff9a";
    ctx.fillRect(pad + 2, by + 2, Math.max(0, (bw - 3) * g.progress()), S * 0.7 - 3);
    ctx.shadowBlur = 0;
    glow(STAGES[g.stage + 1] && C.world_of(g.stage + 1) !== C.world_of(g.stage) ? "PORTAL" : "EXIT", pad + bw + S * 0.6, by - 2, "#7dffb2");
    // Top right: speed, health, slow motion, ammo, score.
    const right = w - pad;
    glow(`${Math.trunc(g.speed * KMH)} km/h`, right, pad, "#ffffff", "right", 14);
    glow("♥".repeat(Math.max(0, g.health)) + "♡".repeat(Math.max(0, (g.max_health || HEALTH) - Math.max(0, g.health))), right, pad + S * 1.5, "#ff4d6d", "right");
    const full = Math.round(g.focus * 12);
    glow((g.slowing ? "ON " : "") + "slow motion " + "▰".repeat(full) + "▱".repeat(12 - full), right, pad + S * 3, g.slowing ? "#9ff7ff" : "#5fd8ff", "right");
    glow(`●${g.ammo.bomb}  ≋${g.ammo.oil}  ↯${g.ammo.emp}`, right, pad + S * 4.5, "#ffd35c", "right");
    glow(`score ${g.score}`, right, pad + S * 6, "#ffffff", "right");
    // The chasers coming up behind: an arrow at the bottom edge, under their lane, growing as
    // they close in, blazing red when one is about to swerve into you.
    if (project && (g.state === "ride" || g.state === "clear")) {
      for (const v of g.vehicles) {
        if (!(HUNTERS.includes(v.kind) || v.kind === "ghost") || v.wrecked) continue;
        const back = (g.y - v.y) * (g.dir || 1);
        if (back < -0.5 || back > LOOK_BACK) continue;
        const sx = project(g, v.x);
        if (sx == null) continue;
        const x = Math.max(S * 2, Math.min(w - S * 2, sx));
        const near = 1 - Math.max(0, back) / LOOK_BACK;
        const warn = v.state === "warn" || v.state === "ram";
        const [c0, c1] = v.kind === "police" && g.world_at(g.y) === "mars" ? ["#7dff5a", "#d2ffb8"] : HUNTER_COLOURS[v.kind];
        const col = warn ? (Math.floor(g.t * 10) % 2 ? "#ff2a2a" : "#ffd0d0") : (Math.floor(g.t * 4) % 2 ? c0 : c1);
        const size = S * (0.9 + 1.6 * near);
        const y = h - S * 3.4 - size;
        ctx.save();
        ctx.globalAlpha = 0.35 + 0.65 * near;
        ctx.shadowColor = col; ctx.shadowBlur = touch ? 0 : 14 + 16 * near;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(x, y); ctx.lineTo(x + size * 0.7, y + size); ctx.lineTo(x, y + size * 0.72); ctx.lineTo(x - size * 0.7, y + size);
        ctx.closePath(); ctx.fill();
        ctx.font = `bold ${Math.round(S * 0.75)}px Menlo, Monaco, Consolas, monospace`;
        ctx.textAlign = "center";
        ctx.fillText(warn ? "!" : `${Math.max(0, Math.round(back * 3))}m`, x, y + size + S * 0.15);
        ctx.restore();
      }
    }
    if (g.dir < 0 && g.state === "ride" && Math.floor(g.t * 3) % 2 === 0) {
      ctx.font = `bold ${Math.round(S * 2)}px Menlo, Monaco, Consolas, monospace`;
      glow("⚠ WRONG WAY  ×2 ⚠", w / 2, pad + S * 2.6, "#ff3b3b", "center", 22);
    }
    // The keys, along the bottom.
    const keys = MR.controls ? MR.controls.line({ sound, alone: ALONE }) : ("← → lanes   ↑ ↓ speed   ramps: hit them straight   z x kick   space slow motion   f fire (in slow motion)   " +
         "b bomb   o oil   e EMP   u turn round   v view   l difficulty   n sound" + (sound ? " (on)" : "") + "   m music   p pause" + (ALONE ? "" : "   q the fight"));
    ctx.font = `${Math.round(S * 0.8)}px Menlo, Monaco, Consolas, monospace`;
    const wide = ctx.measureText(keys).width, room = w - S * 2;
    if (wide > room) ctx.font = `${Math.floor(S * 0.8 * 10 * room / wide) / 10}px Menlo, Monaco, Consolas, monospace`;
    if (!touch) glow(keys, w / 2, h - S * 1.8, "rgba(160,255,200,0.75)", "center", 6);
    // In the middle: the stage's title, messages, the end.
    const lines = [];
    if (g.state === "intro" || g.stage_banner > 0) {
      if (g.stage === 0) lines.push(["M O N A   L I S A   O V E R D R I V E", 1.9]);
      lines.push([`STAGE ${g.stage + 1}: ${g.spec.name.toUpperCase()}`, 1.3]);
      lines.push([g.spec.blurb, 1]);
      if (g.stage === 0) lines.push([`difficulty: ${g.difficulty.toUpperCase()}` + (touch ? "" : `   (${key_of("level", "l")} changes it)`), 0.9]);
      if (touch && g.stage === 0) lines.push([(touch === "tilt" ? "tilt: steer" : touch === "arrows" ? "⇠ ⇢: steer" : "drag sideways: steer") + "    drag up, down: speed", 1]);
    }
    for (const [text] of g.messages) lines.push([touch ? MR.touch.words(text) : MR.controls ? MR.controls.words(text) : text, 1.15]);
    const again = touch ? "tap: ride again" : `${key_of("restart", "r")}: ride again` + (ALONE ? "" : "    q: the fight");
    if (g.state === "wipeout") lines.push([`distance ${Math.trunc(g.y - (g.y0 || 0))} of ${g.spec.length}   score ${g.score}`, 1], [again, 1]);
    if (g.state === "delivered") lines.push([`score ${g.score}   near misses ${g.near_misses}   takedowns ${g.takedowns}`, 1], [again, 1]);
    if (paused) lines.push([touch ? "PAUSED: TAP TO GO ON" : `PAUSED (${key_of("pause", "p")})`, 1.2]);
    let y = h * 0.26;
    for (const [text, k] of lines.slice(-6)) {
      ctx.font = `bold ${Math.round(S * 1.3 * k)}px Menlo, Monaco, Consolas, monospace`;
      glow(text, w / 2, y, k > 1.5 ? "#ffffff" : "#d6ffe6", "center", 18);
      y += S * 2.2 * k;
    }
  }

  // --- the program ------------------------------------------------------------------
  // Published by itself (<html data-alone>): there is no fight to go back to, and no music folder.
  const ALONE = typeof document !== "undefined" && document.documentElement.hasAttribute("data-alone");
  const kept = (name) => { try { return localStorage.getItem(name); } catch (e) { return null; } };
  const keep = (name, value) => { try { localStorage.setItem(name, value); } catch (e) { /* (private mode) */ } };

  const kept_lost = () => { try { return Number(sessionStorage.getItem("mlo.lost") || 0) > 0; } catch (e) { return false; } };

  class ChaseApp {
    constructor(canvas, overlay, { behind = true, view = null, sound = null, music = null, volume, difficulty = null } = {}) {
      this.renderer = new Renderer(canvas);
      this.overlay = overlay;
      this.ctx = overlay.getContext("2d");
      this.difficulty = difficulty || (typeof localStorage !== "undefined" && localStorage.getItem("mlo.difficulty")) || "normal";
      this.rides = Number(kept("mlo.rides")) || 0;
      this.game = this.new_game();
      this.behind = behind;
      this.view = view || (behind ? "behind" : "above");
      this.paused = false;
      // (on unless switched off before; it starts with the first key, as browsers want)
      this.sounds = new MR.chasesound.ChaseSounds({ on: sound ?? kept("mlo.sound") !== "off", music: music ?? kept("mlo.music") !== "off",
                                                    volume: volume ?? MR.chasesound.DEFAULT_VOLUME });
      this.last = null;
      this.touch = MR.touch ? new MR.touch.Touch(this) : null;
      // A phone may take the 3D away (short of memory, or another app): the page starts again, less
      // sharp, as soon as it is given back, or soon anyway if it is not.
      this.lost = false;
      canvas.addEventListener("webglcontextlost", (e) => {
        e.preventDefault();
        this.lost = true;
        this.sounds.rest();
        this.renderer.trouble("graphics lost", { jumping: this.game.air > 0, legs: this.game.legs.length, sharpness: this.renderer.sharpness || 2 });
        let times = 0;
        try { times = Number(sessionStorage.getItem("mlo.lost") || 0) + 1; sessionStorage.setItem("mlo.lost", times); } catch (err) { /* (private mode) */ }
        if (times > 3) return;                         // (it will not stay: no use going round and round)
        canvas.addEventListener("webglcontextrestored", () => location.reload());
        setTimeout(() => location.reload(), 2500);
      });
    }

    // On a phone: less sharp to begin with, and less again whenever it cannot keep up.
    pace(dt) {
      const R = this.renderer;
      if (R.sharpness == null) { R.sharpness = kept_lost() ? 0.8 : 1.5; R.post.samples = kept_lost() ? 0 : 2; R.post.w = 0; this.slow_for = 0; this.frames = 0; }
      if (!(dt > 0)) return;
      this.slow_for += dt; this.frames++;
      if (this.frames < 45) return;
      const each = this.slow_for / this.frames;
      this.slow_for = this.frames = 0;
      if (each > 0.027 && R.sharpness > 0.75) R.sharpness = Math.max(0.75, Math.min(R.sharpness, window.devicePixelRatio || 1) * 0.8);
    }

    key(e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key;
      const lower = k.length === 1 ? k.toLowerCase() : k;
      if (lower === "q" || k === "Escape") { if (!ALONE) location.href = "index.html"; return; }
      e.preventDefault();
      if (lower === "p") this.paused = !this.paused;
      if (!this.paused) this.sounds.wake();
      if (lower === "p") { if (this.paused) this.sounds.rest(); }
      else if (lower === "v") {                        // behind, first person, from above
        const views = ["behind", "first", "above"];
        this.view = views[(views.indexOf(this.view) + 1) % views.length];
        this.game.say({ behind: "VIEW: FROM BEHIND", first: "VIEW: FIRST PERSON", above: "VIEW: FROM ABOVE" }[this.view], { seconds: 1.0 });
      }
      else if (lower === "n") {
        keep("mlo.sound", this.sounds.toggle() ? "on" : "off");
        if (this.paused) this.sounds.rest();
      }
      else if (lower === "m") {
        keep("mlo.music", this.sounds.toggle_music() ? "on" : "off");
        this.game.say(this.sounds.music ? "MUSIC ON" : "MUSIC OFF", { seconds: 1.0 });
      }
      else if (lower === "r" && ["wipeout", "delivered"].includes(this.game.state)) this.restart();
      else if (lower === "l") {
        const all = C.DIFFICULTIES;
        this.difficulty = all[(all.indexOf(this.difficulty) + 1) % all.length];
        try { localStorage.setItem("mlo.difficulty", this.difficulty); } catch (err) { /* (private mode) */ }
        const g = this.game;
        if (g.state === "intro" || g.state === "wipeout" || g.state === "delivered" || (g.stage === 0 && g.carried)) this.restart();
        else g.say(`${this.difficulty.toUpperCase()} FROM THE NEXT RIDE`, { seconds: 2.0 });
      }
      else if (C.KEYS[k] || C.KEYS[lower]) this.game.command(C.KEYS[k] || C.KEYS[lower]);
    }

    // (somebody's first three rides begin more gently)
    new_game() { return new Chase({ stage: this.from || 0, difficulty: this.difficulty, gentle: this.rides < 3 }); }

    restart() {
      this.game = this.new_game();
      this.renderer.trail = [];
    }

    frame(now) {
      const touch = !!(this.touch && this.touch.on);
      if (this.lost) {                                     // (no 3D to draw with just now)
        this.last = now;
        const w = this.overlay.clientWidth, h = this.overlay.clientHeight, x = this.ctx;
        x.clearRect(0, 0, w, h);
        x.font = "bold 15px Menlo, Consolas, monospace"; x.textAlign = "center"; x.fillStyle = "#7dffb2"; x.shadowBlur = 0;
        x.fillText("The graphics stopped: starting again ...", w / 2, h / 2);
        return;
      }
      if (this.held) { this.last = now; return; }          // (waiting for the phone to be turned)
      const dt = this.last == null ? 0 : Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      const g = this.game;
      if (!this.paused && dt > 0) {
        const pressed = g.events;              // (what the keys did since the last step, which clears the list)
        g.step(dt);
        if (this.counted !== g && g.state === "ride" && !g.carried) { this.counted = g; keep("mlo.rides", ++this.rides); }
        this.sounds.update(g, pressed.concat(g.events));
        g.events = [];
      }
      if (touch) { this.pace(dt); this.touch.update(dt); }
      const slow = Math.max(0, Math.min(1, (1 - (g.time_scale ?? 1)) / (1 - C.SLOW)));
      this.renderer.draw(g, { view: this.view, slow, dt, paused: this.paused });
      const r = Math.min(2, window.devicePixelRatio || 1);
      const w = this.overlay.clientWidth, h = this.overlay.clientHeight;
      if (this.overlay.width !== Math.round(w * r) || this.overlay.height !== Math.round(h * r)) { this.overlay.width = Math.round(w * r); this.overlay.height = Math.round(h * r); }
      this.ctx.setTransform(r, 0, 0, r, 0, 0);
      hud(this.ctx, g, { touch: touch && this.touch.tilt ? "tilt" : touch && this.touch.arrows ? "arrows" : touch, paused: this.paused, w, h, sound: this.sounds.on, project: (gg, x) => this.renderer.project(gg, x) });
    }

    run() {
      // (the player's own keys, where the page has them: controls.js)
      if (MR.controls) this.controls = MR.controls.page(this);
      window.addEventListener("keydown", (e) => {
        if (!MR.controls) return this.key(e);
        const key = MR.controls.keys.translate(e.key);
        if (key == null) { if (!e.ctrlKey && !e.metaKey && !e.altKey) e.preventDefault(); return; }
        this.key({ key, metaKey: e.metaKey, ctrlKey: e.ctrlKey, altKey: e.altKey, preventDefault: () => e.preventDefault() });
      });
      if (!ALONE) this.sounds.find_track();
      window.addEventListener("dragover", (e) => e.preventDefault());
      window.addEventListener("drop", (e) => {                   // a music file dropped on the game
        e.preventDefault();
        const file = e.dataTransfer.files[0];
        if (file) this.sounds.find_track([URL.createObjectURL(file)], () => this.game.say("YOUR MUSIC", { seconds: 1.5 }));
      });
      document.addEventListener("visibilitychange", () => {      // (no engine droning on in a hidden tab)
        if (document.hidden) {
          this.sounds.rest();
          if (this.touch && this.touch.on && this.game.state === "ride" && !this.game.carried) this.paused = true;   // (a call, another app)
        } else if (!this.paused && !this.held && this.sounds.ctx) this.sounds.wake();
      });
      const loop = (t) => { requestAnimationFrame(loop); try { this.frame(t); } catch (err) { console.error(err); this.renderer.trouble("error", { why: String(err && err.stack || err).slice(0, 300) }); } };
      requestAnimationFrame(loop);
    }
  }

  MR.chase3d = { UNIT, CURVE, HILLS, FAR, LANE_W, DECK, Renderer, ChaseApp, hill, hud, Builder, frame, at, add, sub, scale, norm, crossv, rgb, ZERO, NOBOX,
                  CAR_SHAPES, HEAD, TAIL, GREEN, LETTERS, REGOLITH, SPAN, WIDE, moon_hill };
})();

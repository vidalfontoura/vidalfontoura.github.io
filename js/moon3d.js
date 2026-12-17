"use strict";
// The moon of the 3D chase: the portal that leads there, its black sky with the Earth in it, the
// colony beside the road (domes, habitats, towers, dishes, rockets), rovers, and falling meteors.
// Loaded after real3d.js; chase3d.js calls these where they are there.
(function () {
  const X = MR.chase3d;
  if (!X || !X.kit) return;
  const { at, add, sub, scale, norm, frame, ZERO, UNIT, LANE_W, LETTERS, REGOLITH, SPAN, WIDE, moon_hill } = X;
  const { coat, metal, glass, plain, lamp, sheet, hull, box, rod, egg, car_wheel } = X.kit;
  const { shader, m4 } = MR.gl, { LANES, MOON } = MR.chase;      // (mars3d.js adds its own to all this)
  const R = X.Renderer.prototype;

  // --- shaders --------------------------------------------------------------------------------------
  const QUAD_VS = `
    in vec2 a_pos; out vec2 v_ndc;
    void main() { v_ndc = a_pos; gl_Position = vec4(a_pos, 0.9999, 1.0); }`;
  // The Earth, seen on a disc: q from its middle, 1 at its edge. Day on one side, city lights on the other.
  const EARTH = `
    float h3(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
    float n3(vec3 p) {
      vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y),
                 mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
    }
    float fbm(vec3 p) { return n3(p) * 0.5 + n3(p * 2.03 + 7.1) * 0.27 + n3(p * 4.1 + 3.3) * 0.15 + n3(p * 8.3) * 0.08; }
    vec3 earth(vec2 q, float time) {
      float z = sqrt(max(0.0, 1.0 - dot(q, q)));
      vec3 n = vec3(q, z), light = normalize(vec3(0.72, 0.42, 0.42));
      float tilt = 0.4, a = time * 0.012 + 2.2;
      vec3 m = vec3(n.x * cos(tilt) - n.y * sin(tilt), n.x * sin(tilt) + n.y * cos(tilt), n.z);
      m = vec3(m.x * cos(a) + m.z * sin(a), m.y, -m.x * sin(a) + m.z * cos(a));
      float land = smoothstep(0.5, 0.54, fbm(m * 2.1 + 4.0)), high = fbm(m * 5.0 + 9.0);
      vec3 sea = mix(vec3(0.008, 0.05, 0.2), vec3(0.015, 0.13, 0.32), smoothstep(0.38, 0.5, fbm(m * 2.1 + 4.0)));
      vec3 c = mix(sea, mix(vec3(0.05, 0.17, 0.045), vec3(0.36, 0.26, 0.13), smoothstep(0.42, 0.6, high)), land);
      c = mix(c, vec3(0.8, 0.86, 0.92), smoothstep(0.8, 0.88, abs(m.y) + 0.1 * high));
      float cloud = smoothstep(0.5, 0.72, fbm(vec3(m.x * 2.2, m.y * 4.6, m.z * 2.2) + vec3(time * 0.01, 0.0, 2.0) + 0.6 * n3(m * 3.0)));
      c = mix(c, vec3(0.85, 0.88, 0.92), cloud * 0.85);
      float lit = dot(n, light), day = smoothstep(-0.08, 0.4, lit);
      vec3 o = c * day * 1.25;
      o += vec3(1.3, 0.75, 0.28) * land * (1.0 - cloud) * smoothstep(0.66, 0.9, n3(m * 60.0)) * smoothstep(0.35, 0.65, n3(m * 9.0)) * smoothstep(0.02, -0.2, lit) * 0.55;   // the cities at night
      float rim = pow(1.0 - z, 3.0);
      return o + vec3(0.12, 0.42, 1.0) * rim * (0.12 + 1.1 * day);
    }`;
  const SKY_FS = REGOLITH + EARTH + `
    uniform mat4 u_inv; uniform vec3 u_eye; uniform vec3 u_ahead; uniform float u_time; uniform vec3 u_fog; uniform float u_fogd;
    in vec2 v_ndc; out vec4 o;
    void main() {
      vec4 a = u_inv * vec4(v_ndc, -1.0, 1.0), b = u_inv * vec4(v_ndc, 1.0, 1.0);
      vec3 dir = normalize(b.xyz / b.w - a.xyz / a.w), right = vec3(-u_ahead.z, 0.0, u_ahead.x);
      float e = dir.y;
      vec3 c = vec3(0.002, 0.003, 0.008);
      if (e < 0.0) {
        // the plain, all the way to the horizon
        float far = (u_eye.y + 0.3) / max(-e, 1e-4);
        vec2 p = u_eye.xz + dir.xz * far;
        c = regolith(vec2(dot(p, right.xz), dot(p, u_ahead.xz)), vec2(0.0), far);
        c = mix(u_fog * 1.5, c, exp(-far * u_fogd));
      } else {
        // stars, steady (there is no air to make them twinkle), and the milky way
        float milky = exp(-pow(dot(dir, normalize(vec3(0.45, 0.62, 0.35))) * 3.2, 2.0));
        c += vec3(0.02, 0.022, 0.04) * milky * (0.3 + 1.4 * n3(dir * 9.0));
        vec3 cell = floor(dir * 230.0); float s = h3(cell + 400.0);
        vec3 mid = fract(dir * 230.0) - 0.5;
        c += mix(vec3(1.0, 0.8, 0.6), vec3(0.7, 0.85, 1.2), fract(s * 913.0)) * step(0.9955 - 0.004 * milky, s) * (0.25 + 1.3 * pow(fract(s * 5171.0), 4.0)) * smoothstep(0.5, 0.1, length(mid)) * 1.6;
        // the Earth, ahead and high over the road
        vec3 ed = normalize(u_ahead + vec3(0.0, 0.25, 0.0) - right * 0.15), er = normalize(cross(ed, vec3(0.0, 1.0, 0.0))), eu = cross(er, ed);
        if (dot(dir, ed) > 0.0) {
          vec2 q = vec2(dot(dir, er), dot(dir, eu)) / 0.135;
          float r = length(q), w = fwidth(r);
          float halo = exp(-max(r - 1.0, 0.0) * 9.0) * smoothstep(-0.9, 0.9, dot(q / max(r, 1e-3), normalize(vec2(0.72, 0.42))));
          c = mix(c, vec3(0.0), smoothstep(1.02, 0.98, r));
          if (r > 0.98) c += vec3(0.1, 0.32, 0.85) * halo * 0.5;
          if (r < 1.0 + w) c = mix(c, earth(q / max(1.0, r), u_time), 1.0 - smoothstep(1.0 - w, 1.0 + w, r));
        }
        // the sun: small and low, off to the right, hardly lighting anything
        float sun = dot(dir, normalize(right * 0.9 + vec3(0.0, 0.2, 0.0) - u_ahead * 0.28));
        c += vec3(3.0, 2.8, 2.4) * smoothstep(0.99985, 0.9999, sun) + vec3(0.5, 0.45, 0.35) * pow(max(sun, 0.0), 900.0) * 0.6;
        // the mountains, and the far lights of the colony along the horizon
        vec3 flat_ = normalize(vec3(dir.x, 0.0, dir.z));
        float ridge = 0.012 + 0.075 * pow(n3(flat_ * 5.0 + 20.0), 2.0) + 0.018 * n3(flat_ * 23.0) + 0.006 * n3(flat_ * 70.0);
        if (e < ridge) {
          float side = 0.5 + 0.5 * dot(flat_, right);
          c = mix(vec3(0.012, 0.014, 0.022), vec3(0.06, 0.054, 0.046), side * n3(flat_ * 40.0 + vec3(0.0, e * 90.0, 0.0)));
          c += vec3(0.05, 0.055, 0.07) * smoothstep(0.006, 0.0, ridge - e);
        }
        float az = atan(dot(dir, right), dot(dir, u_ahead)) * 11.0, k = floor(az);
        float big = mh(vec2(k, 3.0)), x = (fract(az) - 0.5) / 11.0, wide = 0.014 + 0.022 * big;
        if (big > 0.42) {
          float d = length(vec2(x, e)) / wide;
          if (d < 1.0) {                                     // a dome: lit panes between its ribs
            vec2 g = vec2(x, e) / wide * 5.0;
            float pane = smoothstep(0.08, 0.2, min(abs(fract(g.x) - 0.5), abs(fract(g.y + 0.5) - 0.5)));
            c = vec3(0.01, 0.02, 0.03) + mix(vec3(0.5, 0.33, 0.12), vec3(0.08, 0.4, 0.32), step(0.72, big)) * pane * (0.4 + 0.8 * mh(floor(g + 0.5) + k)) * 0.8;
          }
          c += vec3(0.15, 0.55, 0.9) * smoothstep(0.0022, 0.0, abs(d - 1.0) * wide) * 0.7;
          c += vec3(1.6, 0.2, 0.15) * smoothstep(0.003, 0.0008, length(vec2(x, e - wide * 1.35))) * step(0.5, fract(u_time * 0.5 + big * 7.0));
        }
      }
      o = vec4(c, 1.0);
    }`;

  // The portal: a whirl of light with the other side showing in its middle.
  const PORTAL_VS = `
    uniform mat4 u_vp; uniform vec3 u_mid; uniform vec3 u_r; uniform float u_size;
    in vec2 a_pos; out vec2 v_p;
    void main() { v_p = a_pos * 1.12; gl_Position = u_vp * vec4(u_mid + u_r * v_p.x * u_size + vec3(0.0, v_p.y * u_size, 0.0), 1.0); }`;
  const PORTAL_FS = REGOLITH + EARTH + `
    uniform float u_time; uniform float u_to; in vec2 v_p; out vec4 o;
    void main() {
      float r = length(v_p), a = atan(v_p.y, v_p.x);
      if (r > 1.02) discard;
      float turn = a + 3.5 * (1.0 - r) * (1.0 - r) - u_time * 0.9;
      vec3 w = vec3(cos(turn), sin(turn), 0.0);
      float whirl = fbm(w * 2.2 + vec3(0.0, 0.0, r * 5.0 + u_time * 1.3));
      vec2 p = v_p + w.xy * (whirl - 0.5) * 0.16 * smoothstep(0.15, 0.9, r);
      vec3 view;
      if (u_to > 3.5) {                                        // Bosch: his three panels, side by side
        float mx = p.x + 0.04 * sin(p.y * 6.0);
        view = mix(vec3(0.66, 0.78, 0.72), vec3(0.14, 0.38, 0.68), smoothstep(-0.1, 0.8, p.y));
        if (p.y < -0.12 + 0.05 * sin(p.x * 7.0)) view = mix(vec3(0.18, 0.4, 0.1), vec3(0.4, 0.5, 0.14), step(-0.3, mx)) * (0.7 + 0.6 * mnoise(p * 9.0));
        float q = mx < -0.3 ? p.x + 0.55 : p.x;
        float tower = min(max(abs(q) - 0.05 - 0.1 * max(0.0, 0.1 - p.y), abs(p.y - 0.1) - 0.3), length(vec2(q, p.y - 0.12)) - 0.13);
        if (tower < 0.0) view = (mx < -0.3 ? vec3(0.9, 0.36, 0.42) : vec3(0.16, 0.36, 0.68)) * (0.8 + 2.0 * q);
        if (mx > 0.3) {
          float fire = mnoise(vec2(p.x * 7.0, p.y * 5.0 - u_time * 1.4));
          view = vec3(0.02, 0.006, 0.006) + vec3(1.9, 0.5, 0.07) * fire * fire * smoothstep(0.65, -0.3, p.y);
          if (p.y < -0.1 + 0.22 * mh(vec2(floor(p.x * 16.0), 3.0))) view = vec3(0.012, 0.006, 0.006) + vec3(2.0, 0.6, 0.1) * step(0.75, mh(floor(p * 34.0)));
        }
        view = mix(view, vec3(0.45, 0.28, 0.08), smoothstep(0.018, 0.01, abs(abs(p.x) - 0.3)));
      } else if (u_to > 2.5) {                                 // the ponies: a blue sky, green hills, a rainbow
        view = mix(vec3(0.42, 0.7, 1.0), vec3(0.04, 0.24, 0.9), smoothstep(-0.2, 0.7, p.y));
        view = mix(view, vec3(1.0), smoothstep(0.55, 0.7, mnoise(p * vec2(4.0, 8.0) + u_time * 0.1)) * 0.8);
        float b = (length(p - vec2(0.0, -0.35)) - 0.62) / 0.035;
        if (b > 0.0 && b < 6.0) view = mix(view, b < 1.0 ? vec3(0.55, 0.2, 0.9) : b < 2.0 ? vec3(0.1, 0.4, 1.0) : b < 3.0 ? vec3(0.15, 0.8, 0.2) : b < 4.0 ? vec3(1.0, 0.9, 0.1) : b < 5.0 ? vec3(1.0, 0.5, 0.05) : vec3(1.0, 0.1, 0.1), 0.85);
        if (p.y < -0.16 + 0.08 * sin(p.x * 5.0 + 1.0)) view = vec3(0.2, 0.55, 0.07) * (0.7 + 0.5 * mnoise(p * 9.0));
      } else if (u_to > 1.5) {                                        // Mars: a dusty evening, a blue glow round the sun, its two moons
        float s = length(p - vec2(0.12, -0.02));
        view = mix(vec3(0.5, 0.22, 0.1), vec3(0.07, 0.025, 0.02), smoothstep(-0.15, 0.75, p.y)) + vec3(0.2, 0.45, 0.9) * exp(-s * s * 14.0) * 0.8 + vec3(2.0) * smoothstep(0.06, 0.045, s);
        view = mix(view, vec3(0.5, 0.42, 0.36), smoothstep(0.075, 0.065, length((p - vec2(-0.3, 0.42)) * vec2(0.8, 1.0))));
        view = mix(view, vec3(0.5, 0.45, 0.4), smoothstep(0.03, 0.022, length(p - vec2(0.2, 0.6))));
        float mesa = -0.16 + 0.2 * smoothstep(0.03, 0.0, abs(p.x + 0.35) - 0.13) + 0.1 * smoothstep(0.04, 0.0, abs(p.x - 0.42) - 0.1);
        if (p.y < mesa) view = vec3(0.17, 0.05, 0.022) * (0.7 + 0.5 * step(0.5, fract(p.y * 14.0)));
        if (p.y < -0.16) view = vec3(0.42, 0.14, 0.05) * (0.45 + 0.8 * mnoise(vec2(p.x * 7.0 / (0.3 - p.y), 5.0 / (0.3 - p.y))));
      } else if (u_to > 0.5) {
        vec2 q = (p - vec2(-0.16, 0.36)) / 0.27;
        view = vec3(0.004, 0.006, 0.016) + vec3(1.0, 1.1, 1.3) * step(0.986, mh(floor(p * 46.0))) * 0.9;
        if (dot(q, q) < 1.0) view = earth(q, u_time) * 1.2;
        else view += vec3(0.1, 0.3, 0.8) * exp(-(length(q) - 1.0) * 5.0) * 0.4;
        float land = -0.2 + 0.09 * sin(p.x * 5.0 + 1.0) + 0.05 * sin(p.x * 13.0);
        if (p.y < land) view = vec3(0.16, 0.16, 0.18) * (0.35 + 0.9 * mnoise(vec2(p.x * 7.0 / (0.35 - p.y), 5.0 / (0.35 - p.y)))) ;
      } else {
        float s = length(p - vec2(0.0, 0.1)) / 0.42;
        view = mix(vec3(0.5, 0.08, 0.34), vec3(0.04, 0.01, 0.1), smoothstep(-0.1, 0.8, p.y));
        if (s < 1.0) view = mix(vec3(0.8, 0.07, 0.2), vec3(0.9, 0.55, 0.1), p.y + 0.5);
        if (p.y < -0.08) view = vec3(0.0, 0.02, 0.012) + vec3(0.1, 0.9, 0.45) * step(0.9, fract(1.0 / (0.12 - p.y))) * 0.6;
      }
      vec3 light = mix(vec3(0.12, 0.5, 1.5), vec3(0.75, 0.25, 1.6), whirl) * (0.35 + 2.2 * smoothstep(0.42, 0.75, whirl));
      vec3 c = mix(view, light, smoothstep(0.42, 0.98, r + (whirl - 0.5) * 0.35) * 0.95);
      c += vec3(0.5, 1.1, 2.6) * exp(-abs(r - 0.97) * 26.0) * 1.2;
      o = vec4(c, 1.0);
    }`;

  // --- the colony's models: built once, standing on the origin, looking along z ----------------------------
  const HULL = coat([0.5, 0.52, 0.56], 0.4), HULL2 = coat([0.3, 0.32, 0.36], 0.45), FRAME = metal([0.45, 0.47, 0.52], 0.35), DARK = plain([0.03, 0.032, 0.04], 0.6);
  const FOIL = metal([0.8, 0.55, 0.2], 0.3), CELL = glass([0.01, 0.025, 0.09], 0.1), PANE = glass([0.015, 0.03, 0.045], 0.08), TYRE = plain([0.04, 0.04, 0.045], 0.8);
  const WARM = [1.25, 0.8, 0.34], COOL = [0.35, 0.95, 1.5], LEAF = [0.16, 0.85, 0.28], RED = lamp([3.0, 0.25, 0.15]), ICE = lamp([0.35, 1.5, 2.6]);
  const lit = (c, k) => ({ ...PANE, e: scale(c, k) });
  const chance = (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  // Turned about the upright axis: profile [[height, radius], ...].
  function turned(B, c, prof, m, N = 20) {
    const P = [];
    for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI * 2; P.push(prof.map(([y, r]) => [c[0] + Math.cos(a) * r, c[1] + y, c[2] + Math.sin(a) * r])); }
    sheet(B, P, typeof m === "function" ? (i, j) => m(j, i) : m);
  }
  // A dome of radius 1: panes between ribs, some of them lit (a greenhouse: green all over).
  function dome(B, garden) {
    const N = 32, rows = 10, prof = [];
    for (let k = 0; k <= rows; k++) { const a = (k / rows) * Math.PI / 2; prof.push([0.1 + Math.sin(a) * 0.8, Math.max(0.001, Math.cos(a))]); }
    turned(B, [0, 0, 0], prof, (j, i) => {
      const n = chance(i + 0.3, j + (garden ? 9 : 2));
      if (garden) return lit(LEAF, (0.1 + 0.16 * n) * (1.25 - j * 0.09));
      if (j === 0 || j === 3) return lit(WARM, n > 0.2 ? 0.45 + 0.35 * n : 0.04);      // (two floors with their lights on)
      return lit(COOL, n > 0.93 ? 0.3 : 0.018 + 0.02 * n);
    }, N);
    for (let i = 0; i < N; i += 2) for (let k = 0; k < rows; k++) {
      const a = (i / N) * Math.PI * 2, p = ([y, r]) => [Math.cos(a) * r * 1.008, y * 1.005, Math.sin(a) * r * 1.008];
      if (i % 4 === 0 || k < rows - 3) rod(B, p(prof[k]), p(prof[k + 1]), i % 4 ? 0.006 : 0.012, FRAME, 4);
    }
    for (const k of [1, 3, 4, 6, 8]) { const [y, r] = prof[k]; turned(B, [0, 0, 0], [[y - 0.008, r * 1.006], [y, r * 1.016], [y + 0.008, r * 1.004]], FRAME, N); }
    turned(B, [0, 0, 0], [[-0.6, 1.07], [0.06, 1.07], [0.1, 1.03], [0.1, 0.98]], HULL2, 24);
    turned(B, [0, 0, 0], [[0.02, 1.075], [0.045, 1.075]], ICE, 24);
    hull(B, [{ z: 0.9, y: 0.06, h: 0.34, w: 0.36, n: 4 }, { z: 1.32, y: 0.06, h: 0.34, w: 0.36, n: 4 }], HULL, { N: 4, M: 14 });      // the airlock
    box(B, 0, 0.1, 1.325, 0.17, 0.2, 0.02, lamp(scale(WARM, 1.1)));
    rod(B, [0, 0.89, 0], [0, 1.12, 0], 0.008, FRAME, 4); egg(B, 0, 1.13, 0, 0.02, RED, 1, 6);
  }
  // A habitat: a long round module on legs with a row of windows, a smaller one joined on.
  function habitat(B) {
    const ends = (z0, z1, w) => [{ z: z0, y: 0.75, h: w * 0.6, w: w * 0.6 }, { z: z0 + 0.18, y: 0.75, h: w, w }, { z: z1 - 0.18, y: 0.75, h: w, w }, { z: z1, y: 0.75, h: w * 0.6, w: w * 0.6 }];
    hull(B, ends(-1.7, 1.7, 1.15), HULL, { N: 14, M: 20 });
    for (const z of [-1.1, 0, 1.1]) lathe_z(B, z, 0.585, FRAME);
    for (let k = 0; k < 8; k++) for (const s of [-1, 1]) box(B, s * 0.56, 0.86, -1.3 + k * 0.37, 0.06, 0.16, 0.2, chance(k, s) > 0.25 ? lamp(scale(WARM, 0.9)) : DARK);
    for (const z of [-1.2, 1.2]) for (const s of [-1, 1]) rod(B, [s * 0.3, 0.45, z], [s * 0.5, -0.6, z], 0.045, FRAME, 6);
    hull(B, [{ z: -0.4, y: 0.7, h: 0.7, w: 0.7 }, { z: 0.4, y: 0.7, h: 0.7, w: 0.7 }], HULL2, { N: 6, M: 16, x: 0.95 });
    box(B, 0.95, 0.75, 0.41, 0.24, 0.34, 0.02, lamp(scale(COOL, 0.8)));
    box(B, 0, 1.4, -0.5, 0.5, 0.1, 0.7, DARK); rod(B, [0, 1.3, 0.9], [0, 1.95, 0.9], 0.014, FRAME, 5); egg(B, 0, 1.96, 0.9, 0.04, RED, 1, 6);
  }
  function lathe_z(B, z, r, m) {
    const N = 22, P = [];
    for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI * 2; P.push([[Math.cos(a) * r, 0.75 + Math.sin(a) * r, z - 0.04], [Math.cos(a) * (r + 0.02), 0.75 + Math.sin(a) * (r + 0.02), z], [Math.cos(a) * r, 0.75 + Math.sin(a) * r, z + 0.04]]); }
    sheet(B, P, m);
  }
  // The port's tower: a mast, a glass ring of a control room, lights.
  function tower(B) {
    turned(B, [0, 0, 0], [[-0.6, 0.8], [0.3, 0.75], [0.5, 0.34], [5.4, 0.22], [5.7, 0.8], [5.85, 0.95]], HULL, 18);
    turned(B, [0, 0, 0], [[5.85, 0.95], [6.5, 1.08]], (j, i) => (chance(i, 4) > 0.3 ? lit(COOL, 0.75) : lit(WARM, 0.6)), 18);
    turned(B, [0, 0, 0], [[6.5, 1.12], [6.62, 1.0], [6.85, 0.3], [6.9, 0.01]], HULL2, 18);
    for (const y of [1.6, 2.9, 4.2]) turned(B, [0, 0, 0], [[y, 0.34], [y + 0.07, 0.34]], ICE, 14);
    rod(B, [0, 6.8, 0], [0, 8.6, 0], 0.03, FRAME, 5); egg(B, 0, 8.65, 0, 0.09, RED, 1, 7);
  }
  // A dish that listens to the Earth.
  function dish(B) {
    turned(B, [0, 0, 0], [[-0.6, 0.5], [0.9, 0.3], [1.1, 0.16]], HULL2, 12);
    const P = [], c = [0, 1.75, 0.1], d = norm([0.25, 0.75, 0.75]), u = norm([1, 0, -0.33]), v = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
    const on = (r, a, h) => add(c, add(scale(d, h), add(scale(u, Math.cos(a) * r), scale(v, Math.sin(a) * r))));
    for (let i = 0; i <= 22; i++) { const a = (i / 22) * Math.PI * 2; P.push([0.001, 0.4, 0.8, 1.15, 1.4].map((r) => on(r, a, r * r * 0.32 - 0.2))); }
    sheet(B, P, HULL);
    for (let k = 0; k < 3; k++) rod(B, on(1.1, k * 2.1, 0.2), on(0.01, 0, 1.0), 0.02, FRAME, 4);
    const tip = on(0, 0, 1.02); egg(B, ...tip, 0.09, RED, 1, 7);
    rod(B, [0, 1, 0], c, 0.14, FRAME, 8);
  }
  // Solar panels, turned to the low sun.
  function solar(B) {
    for (let k = 0; k < 3; k++) {
      const z = (k - 1) * 1.5;
      rod(B, [0, -0.6, z], [0, 0.85, z], 0.05, FRAME, 6);
      const P = (t, dx = 0) => [[-0.42, 0.25 + dx], [0.12, 1.62 + dx]].map(([x, y]) => [x, y, z + t * 0.66]);
      sheet(B, [P(-1), P(1)], CELL);
      for (let i = 0; i <= 4; i++) { const [a, b] = P(-1 + i / 2); rod(B, a, b, 0.012, FRAME, 4); }
      for (let i = 0; i <= 2; i++) { const [a, b] = P(-1), [c, d] = P(1), m = (p, q) => add(p, scale(sub(q, p), i / 2)); rod(B, m(a, b), m(c, d), 0.012, FRAME, 4); }
    }
  }
  // A rocket on its pad.
  function rocket(B) {
    turned(B, [0, 0, 0], [[-0.6, 2.1], [0.05, 2.1], [0.12, 2.0], [0.12, 0.01]], DARK, 26);
    turned(B, [0, 0, 0], [[0.13, 1.85], [0.13, 1.75]], ICE, 26);
    turned(B, [0, 0, 0], [[0.55, 0.36], [0.75, 0.2], [0.95, 0.6], [1.3, 0.7], [3.6, 0.7], [4.5, 0.52], [5.2, 0.2], [5.45, 0.01]], (j) => (j < 2 ? FRAME : j === 3 ? HULL : j > 4 ? coat([0.6, 0.08, 0.05], 0.3) : HULL2), 20);
    turned(B, [0, 0, 0], [[2.4, 0.705], [2.6, 0.705]], lamp(scale(COOL, 0.9)), 20);
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + 0.6, p = (r, y) => [Math.cos(a) * r, y, Math.sin(a) * r];
      rod(B, p(0.62, 1.4), p(1.25, 0.14), 0.05, FRAME, 6); egg(B, ...p(1.25, 0.16), 0.11, DARK, 0.5, 8);
      egg(B, ...p(1.95, 0.2), 0.05, RED, 1, 6);
    }
    for (const y of [1.2, 2.2, 3.2]) box(B, 1.55, y, 0, 0.5, 0.05, 0.5, FRAME);
    for (const [x, z] of [[1.35, -0.22], [1.35, 0.22], [1.75, -0.22], [1.75, 0.22]]) rod(B, [x, 0, z], [x, 4.0, z], 0.03, FRAME, 4);
    box(B, 1.55, 4.0, 0, 0.5, 0.06, 0.5, lamp(scale(WARM, 1.2)));
  }
  function rock(B) {
    const P = [];
    for (let i = 0; i <= 10; i++) P.push(Array.from({ length: 7 }, (_, j) => {
      const a = ((i % 10) / 10) * Math.PI * 2, b = (j / 6) * Math.PI - Math.PI / 2, r = j === 0 || j === 6 ? 0.85 : 0.75 + 0.45 * chance(i % 10, j);
      return [Math.cos(a) * Math.cos(b) * r, Math.sin(b) * r * 0.7, Math.sin(a) * Math.cos(b) * r];
    }));
    sheet(B, P, plain([0.2, 0.19, 0.18], 0.9));
  }
  // A lamp beside the road.
  function post(B) {
    rod(B, [0, -0.4, 0], [0, 3.1, 0], 0.05, FRAME, 6, 0.035); rod(B, [0, 3.1, 0], [0.9, 3.4, 0], 0.035, FRAME, 6);
    box(B, 0.85, 3.36, 0, 0.5, 0.05, 0.16, HULL2); box(B, 0.85, 3.33, 0, 0.44, 0.02, 0.12, lamp([2.0, 2.3, 2.6]));
    box(B, 0, 0.5, 0, 0.12, 0.3, 0.12, HULL2);
  }
  // The moon's cars: a round glass cabin on a frame, six wheels (those stand apart, to turn).
  const ROVER = { axle: [0.17, 0.5, 0.83], r: 0.155 };
  function rover(B, W, L) {
    const paint = coat([-1, 1, 0], 0.25), y = 0.3;
    hull(B, [{ z: -L * 0.46, y, h: 0.1, w: W * 0.5, n: 4 }, { z: -L * 0.42, y, h: 0.15, w: W * 0.62, n: 4 }, { z: L * 0.42, y, h: 0.15, w: W * 0.62, n: 4 }, { z: L * 0.47, y, h: 0.1, w: W * 0.5, n: 4 }], DARK, { N: 8, M: 14 });
    hull(B, [{ z: -L * 0.4, y: 0.45, h: 0.16, w: W * 0.6, n: 4 }, { z: -L * 0.32, y: 0.49, h: 0.26, w: W * 0.78, n: 4 }, { z: L * 0.02, y: 0.49, h: 0.26, w: W * 0.8, n: 4 }, { z: L * 0.1, y: 0.47, h: 0.2, w: W * 0.7, n: 4 }], paint, { N: 10, M: 18 });
    hull(B, [{ z: -L * 0.08, y: 0.5, h: 0.24, w: W * 0.6 }, { z: L * 0.04, y: 0.52, h: 0.36, w: W * 0.8 }, { z: L * 0.24, y: 0.5, h: 0.34, w: W * 0.8 }, { z: L * 0.38, y: 0.42, h: 0.14, w: W * 0.46 }], (p) => (p[1] < 0.43 ? paint : lit([0.25, 0.5, 0.7], 0.16)), { N: 12, M: 20 });
    for (const s of [-1, 1]) {
      limb_arc(B, s * W * 0.385, L);
      box(B, s * W * 0.2, 0.33, L * 0.465, 0.12, 0.06, 0.05, lamp([3.2, 3.3, 3.4]));
      box(B, s * W * 0.24, 0.5, -L * 0.4, 0.1, 0.05, 0.03, lamp([3.0, 0.12, 0.08]));
      for (const a of ROVER.axle) rod(B, [s * W * 0.28, 0.28, (a - 0.5) * L], [s * W * 0.42, ROVER.r, (a - 0.5) * L], 0.022, FRAME, 5);
    }
    box(B, 0, 0.66, -L * 0.2, W * 0.5, 0.07, L * 0.22, FOIL);
    rod(B, [W * 0.22, 0.6, -L * 0.34], [W * 0.22, 1.0, -L * 0.36], 0.007, FRAME, 4); egg(B, W * 0.22, 1.0, -L * 0.36, 0.02, RED, 1, 6);
  }
  function limb_arc(B, x, L) {                          // the rib over the cabin
    const p = [[0.4, -0.02], [0.63, 0.06], [0.67, 0.14], [0.6, 0.27], [0.44, 0.37]].map(([y, z]) => [x * 0.6, y, z * L]);
    for (let i = 0; i + 1 < p.length; i++) rod(B, p[i], p[i + 1], 0.012, FRAME, 5);
  }

  // --- where they stand ----------------------------------------------------------------------------------
  const EVERY = 11;                       // road units from one plot of land to the next
  const KINDS = [["dome", 0, (B) => dome(B, false), 3.0, 5.2], ["garden", 0, (B) => dome(B, true), 2.4, 4.2], ["habitat", 1, habitat, 1.25, 1.7], ["dish", 2, dish, 1.3, 2.2],
                 ["solar", 1, solar, 1.1, 1.5], ["tower", 2, tower, 0.95, 1.3], ["rocket", 2, rocket, 1.0, 1.35]];
  const FOOT = { dome: 1.1, garden: 1.1, habitat: 1.8, dish: 1.3, solar: 2.3, tower: 1, rocket: 2.1 };        // (how wide each is, at size 1)
  const PLANS = { moon: ["dome", "habitat", "solar", "dome", "dish", "garden", "habitat", "tower", "dome", "rocket", "garden", "solar", "habitat"] };
  const SIGNS = { moon: ["LUNA CITY", [0.35, 1.4, 2.5], [1.7, 2.0, 2.3]] }, LAMPS = { moon: [0.5, 0.65, 0.8] };
  X.colony = { KINDS, FOOT, PLANS, SIGNS, LAMPS, turned, chance, lit, shader, QUAD_VS, HULL, HULL2, FRAME, DARK, RED, WARM };

  const before = R.make_models;
  R.make_models = function () {
    before.call(this);
    const gl = this.gl;
    this.moon_sky = shader(gl, QUAD_VS, SKY_FS);
    this.gate = shader(gl, PORTAL_VS, PORTAL_FS);
    for (const [name, , make] of KINDS) this.model(name, make);
    this.model("rock", rock); this.model("post", post); this.rover_parts(...this.car_size());
    this.standing = [];
  };
  R.car_size = function () { const v = new MR.chase.Vehicle("car", 1.5, 0, 9); return [v.w * LANE_W, v.h * UNIT]; };
  R.rover_parts = function (W, L) {
    return [this.model(`rover ${W.toFixed(3)} ${L.toFixed(3)}`, (B) => rover(B, W, L)),
            this.model("rover wheel", (B) => car_wheel(B, false, { rim: metal([0.6, 0.6, 0.63], 0.3), dark: FRAME, spokes: 6, wide: 0.42 }))];
  };
  const car_model = R.car_model;
  R.car_model = function (g, v, F, W, L, paint_, kind, flash, burnt = false) {
    if (!this.moon || kind !== "car") return car_model.call(this, g, v, F, W, L, paint_, kind, flash, burnt);
    const [body, wheel] = this.rover_parts(W, L), floor = F.o[1], on = burnt ? 0 : 1;
    const paint = burnt ? [0.02, 0.017, 0.015] : scale(add(this.look_of(v).paint, [0.12, 0.12, 0.12]), 0.9);
    this.stand(body, F, { paint, on });
    for (const a of ROVER.axle) for (const sd of [-1, 1])
      this.stand(wheel, { ...F, o: at(F, sd * W * 0.43, ROVER.r, (a - 0.5) * L) }, { k: ROVER.r, side: sd, turn: -(v.y * UNIT) / ROVER.r * 0.3, on, floor });
    if (burnt) return;
    for (const s of [-1, 1]) {
      this.dot(at(F, s * W * 0.2, 0.33, L * 0.5), [1.5, 1.5, 1.45], 0.3, 0.5);
      this.dot(at(F, s * W * 0.24, 0.5, -L * 0.42), [2, 0.1, 0.05], 0.26, 0.55);
      this.glow_quad(at(F, s * W * 0.3, 0.012, -L / 2 - 0.5), F, 0.16, 1.0, [1, 0.05, 0.03], 0.3);
    }
    this.glow_quad(at(F, 0, 0.01, L / 2 + 1.7), F, W * 1.2, 3.4, [0.85, 0.95, 1.0], 0.16);
    if (v.blink > 0 && Math.floor(v.blink * 4) % 2) {
      const s = (v.next_lane + 0.5 > v.x ? 1 : -1) * (v.oncoming ? -1 : 1);
      this.dot(at(F, s * W * 0.42, 0.5, -L * 0.4), [2.5, 1.2, 0.1], 0.4, 0.8);
    }
  };

  // --- each frame ---------------------------------------------------------------------------------------
  R.draw_moon_sky = function (vp, eye, fog, fogd, t) {
    const gl = this.gl, u = this.moon_sky.u, f = (this.leg && this.leg.f) || [0, 0, -1];
    gl.useProgram(this.moon_sky.p);
    gl.uniformMatrix4fv(u.u_inv, false, m4.invert(vp));
    gl.uniform3fv(u.u_eye, eye); gl.uniform3fv(u.u_ahead, f); gl.uniform3fv(u.u_fog, fog);
    gl.uniform1f(u.u_fogd, fogd); gl.uniform1f(u.u_time, t);
    gl.depthMask(false);
    gl.bindVertexArray(this.skyquad);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.depthMask(true);
  };

  R.build_moon = function (g) {
    if (!g.portals) return;
    this.build_portal(g);
    if (!this.moon) return;
    const start = g.world_from(g.y), PLAN_ = PLANS[this.world], bosch = this.world === "bosch", mars = this.world === "mars", ponies = this.world === "ponies";
    const [lo, hi] = this.range, B = this.B, road = g.road || 0, high = this.view === "above";
    this.r = 0;
    // the colony: plots of land either side (on the right, beyond the bridge)
    for (let k = Math.floor(lo / EVERY); k * EVERY < hi; k++) for (const side of [-1, 1]) {
      const y = (k + (side > 0 ? 0.5 : 0)) * EVERY, PLAN = typeof PLAN_ === "function" ? PLAN_(g, y) : PLAN_, n = (((k * 5 + (side > 0 ? 6 : 0)) % PLAN.length) + PLAN.length) % PLAN.length, name = PLAN[n];
      if (!name) continue;
      if (g.portals.some((p) => Math.abs(y - p.y) < 14)) continue;
      const [, , , small, large] = KINDS.find((d) => d[0] === name), c = chance(k, side), size = small + (large - small) * c;
      const out = 1.2 + FOOT[name] * size / LANE_W + 4.5 * chance(k + 40, side) * (name === "tower" || name === "rocket" ? 1.4 : 1);
      const x = side < 0 ? -out : SPAN() + WIDE() + out, h = moon_hill(side < 0 ? x : x - SPAN(), y);
      const p = this.P(g, x, y, h * 0.9, 0), f = this.forward(g, y);
      this.stand(this.model(name), frame(p, side < 0 ? [-f[2], 0, f[0]] : [f[2], 0, -f[0]], { yaw: name === "solar" ? (side < 0 ? 0 : Math.PI) : (c - 0.5) * 0.9 }), { k: size, floor: p[1] - 2 });
    }
    for (let k = Math.floor(lo / 4); k * 4 < Math.min(hi, g.y + 70); k++) {                     // rocks, by the road and in the dip under the bridge
      const a = chance(k, 5), x = a < 0.5 ? -0.9 - a * 7 : WIDE() + 0.9 + (a - 0.5) * 5.5, s = 0.1 + 0.34 * chance(k, 8) ** 2;
      const p = this.P(g, x, k * 4 + a * 3, x < 0 ? moon_hill(x, k * 4 + a * 3) : -0.03, 0);
      this.stand(this.model("rock"), frame(p, [Math.sin(k), 0, Math.cos(k)]), { k: s, floor: p[1] - 1 });
    }
    for (let y = Math.floor(lo / 18) * 18; y < hi; y += 18) {                                      // lamps along the road, and their light on it
      if (ponies || bosch || g.in_tunnel(y, 2)) continue;
      const f = this.forward(g, y), p = this.P(g, -0.55, y, 0, 0), F = frame(p, f);
      if (!high) this.stand(this.model("post"), F, { floor: p[1] - 1 });
      this.dot(at(F, 0.85, 3.28, 0), [1.0, 1.25, 1.5], 1.3, 0.45);
      this.glow_quad(this.P(g, 0.9, y, 0.015, 0), F, 5.5, 8, LAMPS[this.world], 0.2);
    }
    // a sign over the road, a little way in
    const sign = Math.max(0, start, bosch ? g.y0 : 0) + 100;
    if (!high && sign > lo && sign < hi) {
      const F = frame(this.P(g, WIDE() / 2, sign, 0, 0), this.forward(g, sign)), half = WIDE() * LANE_W / 2 + 0.75, [text, edge, letters] = typeof SIGNS[this.world] === "function" ? SIGNS[this.world](g, sign) : SIGNS[this.world], px = 0.15, wide = text.length * 6 - 1;
      for (const sd of [-1, 1]) B.box(F, sd * half, 2.6, 0, 0.22, 5.2, 0.3, [0.16, 0.17, 0.2]);
      B.box(F, 0, 5.0, 0, half * 2, 1.25, 0.18, [0.02, 0.025, 0.035]);
      for (const y of [4.36, 5.64]) B.box(F, 0, y, -0.02, half * 2, 0.06, 0.2, ZERO, edge);
      [...text].forEach((ch, i) => (LETTERS[ch] || []).forEach((row, j) => [...row].forEach((bit, m) => {
        if (bit === "#") B.box(F, (i * 6 + m - wide / 2 + 0.5) * px, 5.3 - j * px, -0.1, px * 0.86, px * 0.86, 0.05, ZERO, letters);
      })));
    }
    this.r = road;
    for (const m of g.meteors) this.build_meteor(g, m);
    // dust thrown up behind the wheel, falling slowly
    if (g.air <= 0 && !g.top && g.state === "ride") for (let i = 0; i < 12; i++) {
      const a = (g.t * 1.3 + i / 12) % 1, w = chance(i, Math.floor(g.t * 1.3 + i / 12)) - 0.5;
      this.dot(this.P(g, g.x + w * (0.15 + a * 0.5), g.y - g.dir * (0.5 + a * 3.4), 0.05 + Math.sin(a * Math.PI) * (0.25 + 0.3 * Math.abs(w))), ponies || bosch ? [0.2, 0.18, 0.14] : mars ? [0.75, 0.32, 0.12] : [0.5, 0.52, 0.58], 0.28 + a * 0.5, 0.16 * (1 - a));
    }
    if (mars && this.build_mars) this.build_mars(g);
    if (ponies && this.build_ponies) this.build_ponies(g);
    if (bosch && this.build_bosch) this.build_bosch(g);
    this.r = null;
  };

  // A meteor on its way down: a burning rock with a tail, and where it will land a ring closing in.
  R.build_meteor = function (g, m) {
    const s = 1 - Math.max(0, m.t) / MOON.fall, up = 1 - s;
    const p = this.P(g, m.x + up * 5, m.y + up * 16, 0.2 + up * 24), q = this.P(g, m.x + (up + 0.22) * 5, m.y + (up + 0.22) * 16, 0.2 + (up + 0.22) * 24);
    const on = this.P(g, m.x, m.y, 0.03), F = frame(on, this.forward(g, m.y));
    this.stand(this.model("rock"), frame(p, [Math.sin(g.t * 5), 0, Math.cos(g.t * 5)], { pitch: g.t * 6 }), { k: 0.42, floor: -99 });
    for (let i = 0; i < 12; i++) { const k = i / 12, at_ = add(p, scale(sub(q, p), k)); this.dot(at_, [3, 1.5 - k, 0.35 * (1 - k)], 1.5 * (1 - k * 0.7), 0.8 * (1 - k)); }
    const blink = 0.6 + 0.4 * Math.sin(g.t * 22);
    this.glow_quad(on, F, 2.6, 2.6, [2.6, 0.25, 0.08], (0.25 + 0.5 * s) * blink);
    for (const r of [0.85, 0.85 + up * 2.2]) for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      this.dot(at(F, Math.cos(a) * r, 0.03, Math.sin(a) * r), [3, 0.35, 0.12], 0.3, 0.75);
    }
  };

  // How wide open the portal is (it opens as the bike comes near).
  const opened = (g, p) => { const t = Math.max(0, Math.min(1, (MOON.opens - Math.abs(p.y - g.y)) / 40)); return t * t * (3 - 2 * t); };
  const RADIUS = 5.5, MID = 2.7;
  R.build_portal = function (g) {
    this.gate_open = 0;
    const [lo, hi] = this.range;
    const gate = g.portals.find((p) => p.y >= lo && p.y <= hi);
    if (!gate) return;
    const k = opened(g, gate);
    if (k <= 0.01) return;
    this.gate_open = k;
    this.r = 0;
    const base = this.P(g, WIDE() / 2, gate.y, 0, 0), F = frame(base, this.forward(g, gate.y)), B = this.B, t = this.time, N = 40, size = RADIUS * k;
    this.r = null;
    this.gate_at = { mid: at(F, 0, MID, 0), r: F.r, f: F.f, size, gate };
    const on = (a, r, z) => at(F, Math.cos(a) * r, MID + Math.sin(a) * r, z);
    for (let i = 0; i < N; i++) {                                   // the ring: dark metal, lights running round it
      const a = (i / N) * Math.PI * 2, b = ((i + 1) / N) * Math.PI * 2;
      if (MID + Math.sin(a) * size < -0.6 && MID + Math.sin(b) * size < -0.6) continue;
      const run = 0.5 + 0.5 * Math.sin(a * 5 - t * 6), e = [0.4 + 1.1 * run, 0.9 + 0.5 * run, 2.6 + 0.6 * run];
      B.gloss = 0.7;
      for (const z of [-0.3, 0.3]) { B.tri(on(a, size, z), on(b, size, z), on(b, size + 0.75, z), [0.1, 0.11, 0.15]); B.tri(on(a, size, z), on(b, size + 0.75, z), on(a, size + 0.75, z), [0.1, 0.11, 0.15]); }
      B.tri(on(a, size + 0.75, -0.3), on(b, size + 0.75, -0.3), on(b, size + 0.75, 0.3), [0.12, 0.13, 0.17]); B.tri(on(a, size + 0.75, -0.3), on(b, size + 0.75, 0.3), on(a, size + 0.75, 0.3), [0.12, 0.13, 0.17]);
      B.gloss = 0;
      for (const z of [-0.32, 0.32]) { B.tri(on(a, size + 0.28, z), on(b, size + 0.28, z), on(b, size + 0.46, z), ZERO, e); B.tri(on(a, size + 0.28, z), on(b, size + 0.46, z), on(a, size + 0.46, z), ZERO, e); }
      if (i % 2 === 0) {                                            // sparks drawn into it
        const s = (t * 0.7 + chance(i, 1)) % 1, r = size * (1.75 - 0.75 * s);
        this.dot(on(a + s * 1.2, r, 0), [0.6, 1.2, 3], 0.5, s * 0.8 * k);
      }
    }
    for (const z of [-3, 3]) this.glow_quad(at(F, 0, 0.02, z), F, 11 * k, 10, [0.25, 0.6, 1.8], 0.45 * k);
  };
  R.draw_portal = function (g, vp, t) {
    if (!this.gate_open) return;
    // (not while the camera is still on the other side of it from the bike: it would hide the bike)
    const { mid, r, f, size, gate } = this.gate_at, side = (p) => (p[0] - mid[0]) * f[0] + (p[2] - mid[2]) * f[2];
    if (side(this.eye) > 0 !== g.y >= gate.y) return;
    const gl = this.gl, u = this.gate.u;
    gl.useProgram(this.gate.p);
    gl.uniformMatrix4fv(u.u_vp, false, vp);
    gl.uniform3fv(u.u_mid, mid); gl.uniform3fv(u.u_r, r); gl.uniform1f(u.u_size, size);
    gl.uniform1f(u.u_time, t); gl.uniform1f(u.u_to, { earth: 0, moon: 1, mars: 2, ponies: 3, bosch: 4 }[g.y >= gate.y ? gate.from : gate.to]);
    gl.bindVertexArray(this.skyquad);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  };
})();

"use strict";
// Colour themes and the colour "pairs" (colours.py). In the browser a pair is just a
// colour; an attribute is a number: the pair, plus A_BOLD / A_DIM / A_REVERSE.
(function () {
  const { py } = MR;

  const A_BOLD = 1 << 10, A_DIM = 1 << 11, A_REVERSE = 1 << 12;
  const A_FLAT = 1 << 13;      // drawn over the glow, not part of it (A_REVERSE text is too)
  const PAIR_MASK = (1 << 10) - 1;
  const color_pair = (n) => n;

  // PALETTE[pair] = [r, g, b] (0..255). Pair 0 is the terminal's default text colour.
  const PALETTE = [];
  PALETTE[0] = [204, 204, 204];
  const css = [];          // the same as CSS strings (filled by _pair)
  let stamp = 0;           // goes up when any colour changes, so the screen redraws its glyphs
  const colour_stamp = () => stamp;

  function _pair(n, rgb) {
    const c = rgb.map((v) => Math.max(0, Math.min(255, Math.round(v * 255 / 1000))));
    PALETTE[1 + n] = c;
    const text = `rgb(${c[0]},${c[1]},${c[2]})`;
    if (css[1 + n] !== text) { css[1 + n] = text; stamp += 1; }
  }
  css[0] = "rgb(204,204,204)";

  function rgb_to_hsv(r, g, b) {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const v = mx;
    if (mn === mx) return [0.0, 0.0, v];
    const s = (mx - mn) / mx;
    const rc = (mx - r) / (mx - mn), gc = (mx - g) / (mx - mn), bc = (mx - b) / (mx - mn);
    let h;
    if (r === mx) h = bc - gc;
    else if (g === mx) h = 2.0 + rc - bc;
    else h = 4.0 + gc - rc;
    return [py.mod(h / 6.0, 1.0), s, v];
  }

  function hsv_to_rgb(h, s, v) {
    if (s === 0.0) return [v, v, v];
    let i = Math.trunc(h * 6.0);
    const f = h * 6.0 - i;
    const p = v * (1.0 - s), q = v * (1.0 - s * f), t = v * (1.0 - s * (1.0 - f));
    i = i % 6;
    return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i];
  }

  const SPECTRUM_HUES = [0.0, 0.07, 0.15, 0.33, 0.52, 0.66, 0.78];

  const THEMES = {
    green: [[700, 1000, 700], [0, 1000, 250], [0, 650, 150], [0, 350, 80]],
    gold: [[1000, 950, 700], [1000, 780, 100], [750, 500, 0], [380, 240, 0]],
    rose: [[1000, 820, 920], [1000, 320, 580], [700, 110, 340], [350, 40, 160]],
    cyan: [[780, 1000, 1000], [100, 900, 1000], [0, 550, 700], [0, 260, 380]],
    violet: [[920, 820, 1000], [650, 380, 1000], [400, 160, 700], [200, 60, 380]],
    ice: [[1000, 1000, 1000], [700, 880, 1000], [380, 560, 820], [160, 260, 420]],
    fire: [[1000, 900, 600], [1000, 450, 80], [780, 160, 30], [380, 50, 10]],
    teal: [[800, 1000, 900], [80, 1000, 700], [0, 650, 470], [0, 320, 230]],
    saffron: [[1000, 870, 620], [1000, 580, 60], [730, 340, 0], [360, 150, 0]],
    indigo: [[880, 880, 1000], [380, 450, 1000], [160, 200, 720], [60, 80, 360]],
    silver: [[1000, 1000, 1000], [820, 820, 860], [520, 520, 560], [260, 260, 290]],
    rainbow: null,
  };
  const THEME_NAMES = Object.keys(THEMES);

  function rainbow_shades(hue) {
    return [[0.3, 1.0], [1.0, 1.0], [1.0, 0.68], [1.0, 0.36]].map(([s, v]) =>
      hsv_to_rgb(py.mod(hue, 1.0), s, v).map((c) => Math.trunc(c * 1000)));
  }

  function contrast_shades(shades) {
    const [r, g, b] = shades[1].map((c) => c / 1000);
    const [h, sat] = rgb_to_hsv(r, g, b);
    return rainbow_shades(sat < 0.25 ? 0.92 : h + 0.5);
  }

  function fight_shades(shades) {
    const [r, g, b] = shades[1].map((c) => c / 1000);
    const [h, sat] = rgb_to_hsv(r, g, b);
    const a = rainbow_shades(h + 1 / 3), bb = rainbow_shades(h + 2 / 3);
    let box;
    if (sat < 0.35) box = rainbow_shades(h + 0.5).map(([r_, g_, b_]) => [Math.trunc(r_ * 0.75), Math.trunc(g_ * 0.75), Math.trunc(b_ * 0.75)]);
    else box = [[820, 820, 840], [700, 700, 720], [520, 520, 540], [330, 330, 350]];
    return [a, bb, box];
  }

  const FIGHT_GROUPS = { fighterA: 10, fighterB: 11, box: 12 };

  const COSTUME_COLOURS = {
    skin_light: [980, 800, 650], skin_tan: [900, 640, 440], skin_brown: [660, 430, 270],
    hair_black: [330, 330, 400], hair_brown: [560, 350, 190], hair_grey: [820, 820, 840],
    hair_red: [850, 380, 150],
    white: [1000, 1000, 980], black: [360, 370, 440], red: [950, 210, 170], blue: [300, 450, 1000],
    saffron: [1000, 580, 90], straw: [930, 800, 470], steel: [700, 730, 800], brown: [650, 410, 220],
    green: [330, 760, 380], gold: [1000, 840, 220], purple: [650, 330, 850], indigo: [330, 330, 720],
  };
  const COSTUME_NAMES = Object.keys(COSTUME_COLOURS);
  const COSTUME_BASE = 13;

  function costume_group(tag) {
    if (tag && tag.startsWith("c:")) {
      const name = tag.slice(2).split("@")[0];
      const i = COSTUME_NAMES.indexOf(name);
      if (i >= 0) return COSTUME_BASE + i;
    }
    return null;
  }

  function fighter_of(tag) {
    if (tag === "fighterA" || tag === "fighterB") return tag;
    if (tag && tag.startsWith("c:") && tag.includes("@")) return tag.split("@")[1];
    return null;
  }

  function costume_shades(rgb) {
    return [1.0, 0.82, 0.6, 0.38].map((f) => rgb.map((c) => Math.min(1000, Math.trunc(c * f))));
  }

  let spectrum = false, costumes = false;

  // (Re)define the rain colours for a theme.
  function setup_colors(theme = "green", hue = 0.0) {
    let shades = THEMES[theme];
    if (shades == null) shades = rainbow_shades(hue);
    const whites = [[1000, 1000, 1000], [930, 930, 930], [760, 760, 760], [520, 520, 520]];
    const all = [...shades, ...contrast_shades(shades), ...whites];
    all.forEach((rgb, n) => _pair(n, rgb));
    fight_shades(shades).forEach((group, g) => group.forEach((rgb, j) => _pair(40 + 4 * g + j, rgb)));
    if (!spectrum) {
      spectrum = true;
      SPECTRUM_HUES.forEach((h, i) => rainbow_shades(h).forEach((rgb, j) => _pair(12 + 4 * i + j, rgb)));
    }
    if (!costumes) {
      costumes = true;
      COSTUME_NAMES.forEach((name, i) =>
        costume_shades(COSTUME_COLOURS[name]).forEach((rgb, j) => _pair(4 * (COSTUME_BASE + i) + j, rgb)));
    }
  }

  function shade(dist, length) {
    if (dist === 0) return color_pair(1) | A_BOLD;
    const frac = dist / length;
    if (frac < 0.3) return color_pair(2) | A_BOLD;
    if (frac < 0.7) return color_pair(3);
    return color_pair(4) | A_DIM;
  }

  // The attribute for brightness b (0..1) in colour group `accent`, or null if too dark.
  function level_attr(b, accent = 0) {
    const o = 4 * Math.trunc(Number(accent) || 0);
    if (b > 0.75) return color_pair(1 + o) | A_BOLD;
    if (b > 0.5) return color_pair(2 + o) | A_BOLD;
    if (b > 0.3) return color_pair(3 + o);
    if (b > 0.12) return color_pair(4 + o);
    return null;
  }

  MR.colours = { A_BOLD, A_DIM, A_REVERSE, A_FLAT, PAIR_MASK, color_pair, PALETTE, css, colour_stamp, _pair, rgb_to_hsv, hsv_to_rgb,
                 SPECTRUM_HUES, THEMES, THEME_NAMES, rainbow_shades, contrast_shades, fight_shades, FIGHT_GROUPS,
                 COSTUME_COLOURS, COSTUME_NAMES, COSTUME_BASE, costume_group, fighter_of, costume_shades,
                 setup_colors, shade, level_attr };
})();

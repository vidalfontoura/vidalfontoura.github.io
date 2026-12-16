"use strict";
// Turning a figure into screen cells: scaling, the camera, outlines and colours (render.py).
// Cells are py.cell(y, x) numbers; a figure is a Map cell -> tone.
(function () {
  const { py, R } = MR;
  const { V_TOP, V_BOTTOM } = MR.shapes;
  const C = py.cell, CY = py.cy, CX = py.cx;

  const RELIEF = 0.9;
  const HALO = [4, 2];
  const HALO_TONE = [0.1, 0.2];

  class Figure {
    constructor(name, width, parts, theme, { hem = true, glow = true } = {}) {
      this.name = name; this.width = width; this.parts = parts; this.theme = theme;
      this.hem = hem; this.glow = glow;
    }
    // [brightness, part index] at (u, v), or [null, null].
    tone(u, v) {
      for (let i = 0; i < this.parts.length; i++) {
        const t = this.parts[i](u, v);
        if (t != null) return [Math.max(0.05, Math.min(1.0, t)), i];
      }
      return [null, null];
    }
  }
  Figure.prototype.animated = false;

  // Where a figure goes on the screen: [top, left, rows, columns].
  function screen_box(height, width, fig) {
    let h = height;
    let w = Math.trunc(h * 2 * fig.width);
    if (w > width) { w = width; h = Math.trunc(w / (2 * fig.width)); }
    return [height - h, Math.floor((width - w) / 2), h, w];
  }

  // The screen cell [y, x] of a point (u, v) of a figure.
  function to_screen(height, width, fig, u, v) {
    const [top, left, h, w] = screen_box(height, width, fig);
    const span = V_BOTTOM - V_TOP;
    const cam = fig.camera;
    if (cam) {
      const [cu, cv, z] = cam;
      [u, v] = [(u - cu) * z, (V_TOP + V_BOTTOM) / 2 + (v - cv) * z];
    }
    return [top + Math.trunc((v - V_TOP) / span * h), left + Math.trunc((u / (span * fig.width) + 0.5) * w)];
  }

  // Scale the figure to the screen: [figure, edge, accents] — Map cell -> tone, the Set of
  // cells on its outline, Map cell -> colour tag for the cells in a colour of their own.
  function build_figure(height, width, fig) {
    const span = V_BOTTOM - V_TOP;
    const [top, left, h, w] = screen_box(height, width, fig);
    if (h < 10) return [new Map(), new Set(), new Map()];

    const rng = new R.Random(7);
    const streak = [];
    for (let x = 0; x < w; x++) streak.push(0.55 + 0.45 * rng.random());

    const figure = new Map(), owner = new Map();
    let us = [], vs = [];
    for (let x = 0; x < w; x++) us.push(span * fig.width * ((x + 0.5) / w - 0.5));
    for (let y = 0; y < h; y++) vs.push(V_TOP + span * (y + 0.5) / h);
    let col = (u) => (u / (span * fig.width) + 0.5) * w - 0.5;
    let row = (v) => (v - V_TOP) / span * h - 0.5;
    const cam = fig.camera;
    if (cam) {
      const [cu, cv, z] = cam;
      const mid = (V_TOP + V_BOTTOM) / 2;
      us = us.map((u) => cu + u / z);
      vs = vs.map((v) => cv + (v - mid) / z);
      const scol = col, srow = row;
      col = (u) => scol((u - cu) * z);
      row = (v) => srow(mid + (v - cv) * z);
    }
    const parts = fig.parts;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const box = part.box;
      let x0, x1, y0, y1;
      if (box) {
        x0 = Math.max(0, Math.trunc(col(box[0])) - 1); x1 = Math.min(w - 1, Math.trunc(col(box[1])) + 1);
        y0 = Math.max(0, Math.trunc(row(box[2])) - 1); y1 = Math.min(h - 1, Math.trunc(row(box[3])) + 1);
      } else {
        x0 = 0; x1 = w - 1; y0 = 0; y1 = h - 1;
      }
      for (let y = y0; y <= y1; y++) {
        const v = vs[y];
        for (let x = x0; x <= x1; x++) {
          const cell = C(top + y, left + x);
          if (owner.has(cell)) continue;
          const t = part(us[x], v);
          if (t != null) {
            figure.set(cell, Math.max(0.0, Math.min(1.0, Math.max(0.05, Math.min(1.0, t)) * streak[x])));
            owner.set(cell, i);
          }
        }
      }
    }
    const accents = new Map();
    for (const [cell, i] of owner) {
      const p = parts[i];
      const tag = p.tint || (p.accent ? "accent" : null);
      if (tag) accents.set(cell, tag);
    }

    // A thin dark line where a part lies in front of another, on the part behind.
    for (const [cell, part] of owner) {
      const y = CY(cell), x = CX(cell);
      for (const n of [C(y - 1, x), C(y + 1, x), C(y, x - 1), C(y, x + 1)]) {
        const o = owner.get(n);
        if ((o === undefined ? part : o) < part) { figure.set(cell, figure.get(cell) * 0.15); break; }
      }
    }

    // Ragged hem.
    const bottoms = new Map();
    for (const cell of Array.from(figure.keys()).sort((a, b) => a - b)) {
      const x = CX(cell), y = CY(cell);
      bottoms.set(x, Math.max(bottoms.has(x) ? bottoms.get(x) : y, y));
    }
    for (const [x, yb] of bottoms) {
      if (!fig.hem || yb < top + h * 0.8) continue;
      const cut = rng.choice([0, 0, 1, 1, 2]);
      for (let y = yb - cut + 1; y <= yb; y++) figure.delete(C(y, x));
      if (rng.random() < 0.35) {
        const n = rng.randint(2, 5);
        for (let k = 1; k < n; k++) if (yb - cut + k < height) figure.set(C(yb - cut + k, x), 0.5 / k);
      }
    }

    const edge = new Set();
    for (const cell of figure.keys()) {
      const y = CY(cell), x = CX(cell);
      if (y < height - 1 && (!figure.has(C(y - 1, x)) || !figure.has(C(y, x - 1)) || !figure.has(C(y, x + 1))))
        edge.add(cell);
    }
    if (fig.glow) {
      relief(figure);
      halo(figure, accents, height, width);
    }
    return [figure, edge, accents];
  }

  const STROKES = [[0.0, "─"], [63.4, "╲"], [90.0, "│"], [116.6, "╱"], [180.0, "─"]];
  const STRAIGHT = 0.35;

  // For each outline cell, the line character that follows the outline there, or a dot.
  function strokes(figure, edge) {
    const out = new Map();
    for (const cell of edge) {
      const y = CY(cell), x = CX(cell);
      let sxx = 0, syy = 0, sxy = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (edge.has(C(y + dy, x + dx))) {
            const pY = 2.0 * dy;
            sxx += dx * dx; syy += pY * pY; sxy += dx * pY; n++;
          }
        }
      }
      const spread = sxx + syy;
      const t = figure.get(cell);
      if (n < 3 || spread === 0) { out.set(cell, t > 0.6 ? "•" : "·"); continue; }
      const straight = py.hypot(sxx - syy, 2 * sxy) / spread;
      if (straight < STRAIGHT) { out.set(cell, t > 0.6 ? "•" : "∙"); continue; }
      const a = py.mod(py.degrees(0.5 * Math.atan2(2 * sxy, sxx - syy)), 180);
      out.set(cell, py.min_by(STROKES, (s) => Math.abs(s[0] - a))[1]);
    }
    return out;
  }

  // Which quarters of each cell along a figure's outline the figure covers: Map cell -> mask
  // (1 top left, 2 top right, 4 bottom left, 8 bottom right) for the cells on the outline
  // and just outside it; dark cells inside a shape count as full (15).
  function quadrants(height, width, fig, figure) {
    const span = V_BOTTOM - V_TOP;
    const [top, left, h, w] = screen_box(height, width, fig);
    if (h < 10 || !figure.size) return new Map();
    const [cu, cv, z] = fig.camera || [0.0, (V_TOP + V_BOTTOM) / 2, 1.0];
    const mid = (V_TOP + V_BOTTOM) / 2;
    const du = span * fig.width / w / z, dv = span / h / z;
    const wu = (x) => cu + span * fig.width * ((x + 0.5) / w - 0.5) / z;
    const wv = (y) => cv + (V_TOP + span * (y + 0.5) / h - mid) / z;
    const col = (u) => (((u - cu) * z) / (span * fig.width) + 0.5) * w;
    const row = (v) => ((mid + (v - cv) * z) - V_TOP) / span * h;
    const bw = 8, bh = 4;
    const buckets = new Map();
    for (const p of fig.parts) {
      const box = p.box;
      let x0, x1, y0, y1;
      if (box) {
        x0 = Math.floor(Math.max(0, Math.trunc(col(box[0]))) / bw); x1 = Math.floor(Math.min(w - 1, Math.trunc(col(box[1]))) / bw);
        y0 = Math.floor(Math.max(0, Math.trunc(row(box[2]))) / bh); y1 = Math.floor(Math.min(h - 1, Math.trunc(row(box[3]))) / bh);
      } else {
        x0 = 0; x1 = Math.floor((w - 1) / bw); y0 = 0; y1 = Math.floor((h - 1) / bh);
      }
      for (let by = y0; by <= y1; by++) {
        for (let bx = x0; bx <= x1; bx++) {
          const k = by * 4096 + bx;
          let list = buckets.get(k);
          if (!list) buckets.set(k, (list = []));
          list.push(p);
        }
      }
    }
    const bucket = (y, x) => buckets.get(Math.floor((y - top) / bh) * 4096 + Math.floor((x - left) / bw)) || [];
    const rim = new Set();
    for (const cell of figure.keys()) {
      const y = CY(cell), x = CX(cell);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dy && !dx) continue;
        const n = C(y + dy, x + dx);
        if (!figure.has(n)) { rim.add(cell); rim.add(n); }
      }
    }
    const out = new Map();
    const subs = [[-0.25, -0.25, 1], [0.25, -0.25, 2], [-0.25, 0.25, 4], [0.25, 0.25, 8]];
    for (const cell of rim) {
      const y = CY(cell), x = CX(cell);
      if (!(top <= y && y < top + h && left <= x && x < left + w)) continue;
      const u = wu(x - left), v = wv(y - top);
      let mask = 0;
      const here = bucket(y, x);
      for (const [fx, fy, bit] of subs) {
        const su = u + fx * du, sv = v + fy * dv;
        for (const p of here) {
          const box = p.box;
          if (box && !(box[0] <= su && su <= box[1] && box[2] <= sv && sv <= box[3])) continue;
          if (p(su, sv) != null) { mask |= bit; break; }
        }
      }
      if (mask) out.set(cell, mask);
    }
    for (const [cell, t] of figure) {
      const y = CY(cell), x = CX(cell);
      if (t < 0.22 && !out.has(cell) && top <= y && y < top + h && left <= x && x < left + w) {
        const u = wu(x - left), v = wv(y - top);
        if (bucket(y, x).some((p) => (!p.box || (p.box[0] <= u && u <= p.box[1] && p.box[2] <= v && v <= p.box[3]))
                                      && p(u, v) != null)) out.set(cell, 15);
      }
    }
    return out;
  }

  // Cells inside a figure where its tone changes sharply to a neighbour.
  function contours(figure, sharp) {
    const out = new Set();
    for (const [cell, t] of figure) {
      const y = CY(cell), x = CX(cell);
      for (const n of [C(y, x + 1), C(y + 1, x)]) {
        const u = figure.get(n);
        if (u !== undefined && Math.abs(u - t) > sharp) out.add(t > u ? cell : n);
      }
    }
    return out;
  }

  function relief(figure) {
    const tone = new Map(figure);
    const g = (k) => tone.get(k) || 0.0;
    for (const [cell, t] of tone) {
      if (t < 0.16) continue;
      const y = CY(cell), x = CX(cell);
      const rise = g(C(y, x + 1)) - g(C(y, x - 1)) + g(C(y + 1, x)) - g(C(y - 1, x));
      figure.set(cell, Math.max(0.0, Math.min(1.0, t * (1 + RELIEF * Math.max(-0.45, Math.min(0.45, rise / 2))))));
    }
  }

  function halo(figure, accents, height, width) {
    const [rx, ry] = HALO;
    const near = HALO_TONE[1], far = HALO_TONE[0];
    const rim = [];
    for (const c of figure.keys()) {
      const y = CY(c), x = CX(c);
      if (!figure.has(C(y - 1, x)) || !figure.has(C(y + 1, x)) || !figure.has(C(y, x - 1)) || !figure.has(C(y, x + 1)))
        rim.push(c);
    }
    const offsets = [];
    for (let dy = -ry; dy <= ry; dy++) for (let dx = -rx; dx <= rx; dx++) {
      const d = py.hypot(dx / rx, dy / ry);
      if (0 < d && d <= 1) offsets.push([dy, dx, d]);
    }
    const glow = new Map(), tag = new Map();
    for (const c of rim) {
      const y = CY(c), x = CX(c);
      for (const [dy, dx, d] of offsets) {
        const ny = y + dy, nx = x + dx;
        const cell = C(ny, nx);
        if (figure.has(cell) || !(0 <= ny && ny < height && 0 <= nx && nx < width)) continue;
        const t = near + (far - near) * d;
        if (t > (glow.get(cell) || 0.0)) { glow.set(cell, t); tag.set(cell, accents.get(c)); }
      }
    }
    for (const [c, t] of glow) figure.set(c, t);
    for (const [c, t] of tag) if (t) accents.set(c, t);
  }

  MR.render = { RELIEF, HALO, HALO_TONE, Figure, screen_box, to_screen, build_figure, STROKES, STRAIGHT,
                strokes, quadrants, contours, relief, halo };
})();

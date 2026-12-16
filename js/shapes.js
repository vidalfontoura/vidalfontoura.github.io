"use strict";
// Drawing primitives (shapes.py). A part is a function (u, v) -> brightness or null, in
// figure units (v runs -1 at the top to 1.06 at the floor); figures are lists of parts,
// front to back. A part may carry .box [u0, u1, v0, v1], .accent and .tint.
(function () {
  const { py } = MR;
  const hypot = py.hypot;

  const V_TOP = -1.0, V_BOTTOM = 1.06;

  function accent(part) { part.accent = true; return part; }

  function _lerp(a, b, s) { return a + (b - a) * Math.max(0.0, Math.min(1.0, s)); }

  // Brightness of a rounded surface: r2 the squared distance from its middle (0..1),
  // c the signed horizontal offset (-1 left .. 1 right).
  function _lit(c, r2) { return 0.25 + 0.6 * Math.sqrt(Math.max(0.0, 1 - r2)) - 0.2 * c; }

  function boxed(part, u0, u1, v0, v1) { part.box = [u0, u1, v0, v1]; return part; }

  function ellipse(cx, cy, rx, ry, { k = 1.0 } = {}) {
    const part = (u, v) => {
      const nx = (u - cx) / rx, ny = (v - cy) / ry;
      const r2 = nx * nx + ny * ny;
      return r2 < 1 ? k * _lit(nx, r2) : null;
    };
    return boxed(part, cx - rx, cx + rx, cy - ry, cy + ry);
  }

  // A tapered tube along a polyline: radius r0 at the first point, r1 at the last.
  function limb(points, r0, r1, { k = 1.0 } = {}) {
    const segs = [];
    let total = 0.0;
    for (let i = 0; i + 1 < points.length; i++) {
      const [ax, ay] = points[i], [bx, by] = points[i + 1];
      const n = hypot(bx - ax, by - ay);
      segs.push([ax, ay, bx - ax, by - ay, n, total]);
      total += n;
    }
    const part = (u, v) => {
      let best = null;
      for (const [ax, ay, dx, dy, n, start] of segs) {
        const s = Math.max(0.0, Math.min(1.0, ((u - ax) * dx + (v - ay) * dy) / (n * n)));
        const px = ax + s * dx, py_ = ay + s * dy;
        const d = hypot(u - px, v - py_);
        const r = _lerp(r0, r1, (start + s * n) / total);
        if (d < r) {
          const t = k * _lit((u - px) / r, (d / r) ** 2);
          best = best === null ? t : Math.max(best, t);
        }
      }
      return best;
    };
    const rmax = Math.max(r0, r1);
    const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
    return boxed(part, Math.min(...xs) - rmax, Math.max(...xs) + rmax, Math.min(...ys) - rmax, Math.max(...ys) + rmax);
  }

  // A shape symmetric around u=cx between heights v0 and v1. knots are [s, halfwidth]
  // pairs, s running 0 at v0 to 1 at v1. stripes adds folds.
  function profile(v0, v1, knots, { cx = 0.0, k = 1.0, stripes = 0 } = {}) {
    const part = (u, v) => {
      if (!(v0 <= v && v < v1)) return null;
      const s = (v - v0) / (v1 - v0);
      let hw = knots[knots.length - 1][1];
      for (let i = 0; i + 1 < knots.length; i++) {
        const [s0, w0] = knots[i], [s1, w1] = knots[i + 1];
        if (s <= s1) { hw = _lerp(w0, w1, s1 > s0 ? (s - s0) / (s1 - s0) : 1); break; }
      }
      if (hw <= 0 || Math.abs(u - cx) >= hw) return null;
      const c = (u - cx) / hw;
      let t = _lit(c, c * c);
      if (stripes) t *= 0.72 + 0.28 * Math.cos(c * stripes * Math.PI);
      return k * t;
    };
    const widest = Math.max(...knots.map((kn) => kn[1]));
    return boxed(part, cx - widest, cx + widest, v0, v1);
  }

  // An elliptical band (halo, necklace, trail). thick is a fraction of the radius;
  // where(nx, ny) can keep only part of it.
  function ring(cx, cy, rx, ry, thick, { k = 0.45, where = null } = {}) {
    const part = (u, v) => {
      const nx = (u - cx) / rx, ny = (v - cy) / ry;
      const r = hypot(nx, ny);
      if (!(1 - thick < r && r < 1) || (where && !where(nx, ny))) return null;
      return k * (0.85 - 0.25 * nx);
    };
    return boxed(part, cx - rx, cx + rx, cy - ry, cy + ry);
  }

  const LINE = 0.024;   // half-thickness of a drawn line, in figure units (about one row)

  // Several parts drawn as one (no dark seams where they cross).
  function union(...parts) {
    const part = (u, v) => {
      let best = null;
      for (const p of parts) {
        const t = p(u, v);
        if (t !== null && t !== undefined && (best === null || t > best)) best = t;
      }
      return best;
    };
    const boxes = parts.map((p) => p.box);
    if (parts.length && boxes.every((b) => b)) {
      boxed(part, Math.min(...boxes.map((b) => b[0])), Math.max(...boxes.map((b) => b[1])),
            Math.min(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3])));
    }
    return part;
  }

  // Straight lines [[x0, y0], [x1, y1]], with a bounding-box test first.
  function segments(segs, { w = LINE, k = 1.0 } = {}) {
    const prepared = [];
    for (const [[ax, ay], [bx, by]] of segs) {
      prepared.push([Math.min(ax, bx) - w, Math.max(ax, bx) + w, Math.min(ay, by) - w, Math.max(ay, by) + w,
                     ax, ay, bx - ax, by - ay, ((bx - ax) ** 2 + (by - ay) ** 2) || 1e-9]);
    }
    const part = (u, v) => {
      for (const [x0, x1, y0, y1, ax, ay, dx, dy, n2] of prepared) {
        if (x0 <= u && u <= x1 && y0 <= v && v <= y1) {
          const s = Math.max(0.0, Math.min(1.0, ((u - ax) * dx + (v - ay) * dy) / n2));
          if (hypot(u - ax - s * dx, v - ay - s * dy) < w) return k;
        }
      }
      return null;
    };
    if (prepared.length) {
      boxed(part, Math.min(...prepared.map((p) => p[0])), Math.max(...prepared.map((p) => p[1])),
            Math.min(...prepared.map((p) => p[2])), Math.max(...prepared.map((p) => p[3])));
    }
    return part;
  }

  // The outline of a circle; where(u, v) can keep only part of it.
  function circle(cx, cy, r, { w = LINE, k = 1.0, where = null } = {}) {
    const part = (u, v) => (Math.abs(hypot(u - cx, v - cy) - r) < w && (where === null || where(u, v)) ? k : null);
    return boxed(part, cx - r - w, cx + r + w, cy - r - w, cy + r + w);
  }

  // A faint filled disc behind a drawing: the rain dims as it passes through.
  function disk(cx, cy, r, { k = 0.12 } = {}) {
    return boxed((u, v) => (hypot(u - cx, v - cy) < r ? k : null), cx - r, cx + r, cy - r, cy + r);
  }

  function polygon(points, { w = LINE, k = 1.0 } = {}) {
    const segs = points.map((p, i) => [p, points[(i + 1) % points.length]]);
    return segments(segs, { w, k });
  }

  // Vertices of a regular n-gon; phase in degrees, -90 points straight up.
  function regular(n, r, phase, { cx = 0.0, cy = 0.0 } = {}) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const a = py.radians(phase + 360 * i / n);
      out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
    return out;
  }

  const GEO_CY = 0.03;

  // A pointed petal or leaf from its base (bx, by) to its tip (tx, ty).
  function petal(bx, by, tx, ty, width, { k = 1.0 } = {}) {
    const dx = tx - bx, dy = ty - by;
    const n = hypot(dx, dy);
    const ax = dx / n, ay = dy / n;
    const part = (u, v) => {
      const px = u - bx, py_ = v - by;
      const s = (px * ax + py_ * ay) / n;
      if (!(0 < s && s < 1)) return null;
      const d = py_ * ax - px * ay;
      const hw = width * Math.sin(Math.PI * s) ** 0.7 * (1.1 - 0.4 * s);
      if (Math.abs(d) >= hw) return null;
      const c = d / hw;
      let t = k * _lit(0.8 * c, c * c);
      if (Math.abs(c) < 0.12 && s < 0.85) t *= 0.7;
      return t;
    };
    return boxed(part, Math.min(bx, tx) - width * 1.2, Math.max(bx, tx) + width * 1.2,
                 Math.min(by, ty) - width * 1.2, Math.max(by, ty) + width * 1.2);
  }

  // Tapered rays from radius r0 out to r1; angles in degrees clockwise from up.
  function rays(cx, cy, r0, r1, angles, w0, w1, { k = 0.5 } = {}) {
    return angles.map((a) => {
      const sa = Math.sin(py.radians(a)), ca = Math.cos(py.radians(a));
      return limb([[cx + r0 * sa, cy - r0 * ca], [cx + r1 * sa, cy - r1 * ca]], w0, w1, { k });
    });
  }

  function bloom(cx, cy, size, { k = 1.0 } = {}) {
    return [0, -22, 22, -48, 48].map((a) =>
      petal(cx, cy, cx + size * Math.sin(py.radians(a)), cy - size * Math.cos(py.radians(a)),
            size * 0.3, { k: k * (1.0 - Math.abs(a) / 150) }));
  }

  // The inside of a polygon (even-odd rule).
  function filled(points, { k = 0.15 } = {}) {
    const n = points.length;
    const part = (u, v) => {
      let inside = false;
      for (let i = 0; i < n; i++) {
        const [x0, y0] = points[i], [x1, y1] = points[(i + 1) % n];
        if ((y0 > v) !== (y1 > v) && u < x0 + (v - y0) * (x1 - x0) / (y1 - y0)) inside = !inside;
      }
      return inside ? k : null;
    };
    const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
    return boxed(part, Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys));
  }

  // Draw a part in a colour of its own: "white", "spec0".."spec6", "c:<name>", a fighter ...
  function tint(part, colour) { part.tint = colour; return part; }

  MR.shapes = {
    V_TOP, V_BOTTOM, LINE, GEO_CY,
    accent, _lerp, _lit, boxed, ellipse, limb, profile, ring, union, segments, circle, disk,
    polygon, regular, petal, rays, bloom, filled, tint,
  };
})();

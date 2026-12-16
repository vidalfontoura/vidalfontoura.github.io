"use strict";
// Costumes (costumes.py): the fighters' hair, hats and clothes, three outfits for each art.
// add_points puts the costume's points on a body as it is posed (see fight.body); solid,
// wire and sticks draw them in each of the fight's looks. Every part is tinted with its
// role's colour, "c:<name>", or "team" (the fighter's own colour).
(function () {
  const { py } = MR;
  const { ellipse, filled, limb, tint } = MR.shapes;

  const O = (name, hair, hat, wear) => ({ name, hair, hat, wear });

  // For each art, its outfits: the first is the classic one.
  const OUTFITS = {
    "Kung Fu": [
      O("Temple", "topknot", null, ["sash"]),
      O("Wanderer", "braid", null, ["sleeves", "sash", "wraps"]),
      O("Master", "bun", null, ["sleeves", "sash", "scarf"]),
    ],
    "Karate": [
      O("Dojo", "short", null, ["headband", "belt", "gi"]),
      O("Black belt", "ponytail", null, ["belt", "gi"]),
      O("Street", "mohawk", null, ["headband", "belt", "vest", "wraps"]),
    ],
    "Taekwondo": [
      O("Dobok", "short", null, ["belt", "gi"]),
      O("Champion", "ponytail", null, ["headband", "belt", "gi"]),
      O("Demo team", "long", null, ["belt", "gi"]),
    ],
    "Muay Thai": [
      O("Stadium", "short", null, ["headband", "armbands", "trunks"]),
      O("Camp", "mohawk", null, ["armbands", "trunks", "wraps", "shin"]),
      O("Old school", "bald", null, ["headband", "trunks", "wraps", "shin"]),
    ],
    "Capoeira": [
      O("Roda", "wild", null, ["cord", "flare"]),
      O("Mestre", "long", null, ["cord", "flare", "vest"]),
      O("Beach", "bun", null, ["cord", "flare", "beads"]),
    ],
    "Boxing": [
      O("Ring", "short", null, ["trunks"]),
      O("Brawler", "mohawk", null, ["trunks", "wraps"]),
      O("Veteran", "bald", null, ["trunks", "vest"]),
    ],
    "Drunken Fist": [
      O("Tavern", "wild", null, ["gourd", "sash"]),
      O("Straw hat", "short", "kasa", ["gourd", "sash", "sleeves"]),
      O("Beggar", "long", null, ["gourd", "sash", "vest", "wraps"]),
    ],
    "Samurai": [
      O("Ronin", "topknot", null, ["hakama"]),
      O("General", "short", "kabuto", ["hakama", "sleeves"]),
      O("Wanderer", "ponytail", "kasa", ["hakama", "scarf"]),
    ],
    "Shaolin Staff": [
      O("Monk", "bald", null, ["robe"]),
      O("Pilgrim", "bald", "kasa", ["robe", "beads"]),
      O("Warrior monk", "bald", null, ["sleeves", "sash", "beads", "wraps"]),
    ],
    "Ninjutsu": [
      O("Shadow", "hood", null, ["belt"]),
      O("Masked", "hood", "mask", ["belt", "scarf"]),
      O("Night", "hood", "mask", ["belt", "wraps", "shin"]),
    ],
  };

  // Each outfit's colours, in order: skin, hair, top (null: a bare chest), sleeves (are the
  // arms covered by the top?), bottom (null: bare legs), hat, extra.
  const PALETTES = {
    "Kung Fu": [["skin_tan", "hair_black", null, false, "black", null, "white"],
                ["skin_light", "hair_brown", "white", true, "indigo", null, "white"],
                ["skin_tan", "hair_grey", "gold", true, "black", null, "red"]],
    "Karate": [["skin_light", "hair_black", "white", true, "white", null, "white"],
               ["skin_tan", "hair_brown", "white", true, "white", null, "white"],
               ["skin_brown", "hair_black", "black", false, "indigo", null, "white"]],
    "Taekwondo": [["skin_light", "hair_black", "white", true, "white", null, "white"],
                  ["skin_tan", "hair_brown", "white", true, "white", null, "white"],
                  ["skin_light", "hair_red", "black", true, "black", null, "white"]],
    "Muay Thai": [["skin_tan", "hair_black", null, false, null, null, "white"],
                  ["skin_brown", "hair_black", null, false, null, null, "white"],
                  ["skin_tan", "hair_black", null, false, null, null, "straw"]],
    "Capoeira": [["skin_brown", "hair_black", null, false, "white", null, "white"],
                 ["skin_tan", "hair_grey", "green", false, "white", null, "white"],
                 ["skin_light", "hair_red", null, false, "white", null, "brown"]],
    "Boxing": [["skin_light", "hair_brown", null, false, null, null, "white"],
               ["skin_tan", "hair_black", null, false, null, null, "white"],
               ["skin_brown", "hair_grey", "gold", false, null, null, "white"]],
    "Drunken Fist": [["skin_tan", "hair_black", "straw", false, "brown", null, "brown"],
                     ["skin_light", "hair_black", "indigo", true, "black", "straw", "brown"],
                     ["skin_tan", "hair_grey", "brown", false, "brown", null, "white"]],
    "Samurai": [["skin_light", "hair_black", "indigo", true, "black", null, "white"],
                ["skin_tan", "hair_black", "red", true, "black", "steel", "gold"],
                ["skin_light", "hair_brown", "brown", true, "indigo", "straw", "red"]],
    "Shaolin Staff": [["skin_tan", null, "saffron", false, "saffron", null, "brown"],
                      ["skin_light", null, "saffron", false, "saffron", "straw", "brown"],
                      ["skin_tan", null, "gold", true, "saffron", null, "brown"]],
    "Ninjutsu": [["skin_light", "black", "black", true, "black", null, "steel"],
                 ["skin_tan", "black", "black", true, "black", null, "red"],
                 ["skin_light", "indigo", "indigo", true, "indigo", null, "steel"]],
  };
  const ROLES = ["skin", "hair", "top", "sleeves", "bottom", "hat", "extra"];
  for (const art of Object.keys(OUTFITS)) {
    OUTFITS[art].forEach((outfit, i) => {
      const colours = PALETTES[art][i];
      if (!colours) return;
      outfit.colours = {};
      ROLES.forEach((role, j) => { outfit.colours[role] = colours[j]; });
    });
  }

  const isLook = (look) => look !== null && look !== undefined && typeof look === "object";

  // A function that tints a part with a role's colour in this outfit: skin, hair, top, arms
  // (the top's colour if it has sleeves, else skin), bottom (bare legs are skin), hat, extra,
  // or team (the fighter's own colour). "=name" is a fixed colour.
  function paint(look) {
    const c = isLook(look) ? (look.colours ?? null) : null;
    return function P(part, role) {
      if (c === null) return part;
      if (role === "team") return tint(part, "team");
      if (role.startsWith("=")) return tint(part, "c:" + role.slice(1));
      let name;
      if (role === "arms") name = c.sleeves && c.top ? c.top : c.skin;
      else if (role === "top" || role === "bottom") name = c[role] || c.skin;
      else if (role === "hat") name = c.hat || c.hair || c.skin;
      else if (role === "hair") name = c.hair || c.skin;
      else name = c[role];
      return tint(part, "c:" + name);
    };
  }

  // Hair and cloth that trail behind the body (tip, what it hangs from), on top of the
  // ones every fighter has (see fight.TAILS).
  const TAILS = [["pony", "hair"], ["lock1", "head"], ["lock2", "lock1"], ["scarf1", "neck"], ["scarf2", "scarf1"]];

  // The costume's points: none of them stands on the floor or can be hit.
  const POINTS = ["pony", "lock1", "lock2", "bun", "mo1", "mo2", "mo3", "neck", "scarf1", "scarf2",
                  "brim_f", "brim_b", "peak", "crest", "crest_l", "crest_r", "neckguard", "eye1", "eye2",
                  "hem_f", "hem_b"];

  // Put the hair, hat and clothes on a body: pts are its joints (relative to the hips),
  // up(p, angle, length) steps from p at angle degrees (0 down, 90 toward where the
  // fighter faces, 180 up), lean is how far it leans forward.
  function add_points(pts, up, look, lean) {
    const head = pts.head, hip = pts.hip, shoulder = pts.shoulder;
    const top = 180 - lean;
    const hair = look.hair, hat = look.hat ?? null, wear = look.wear;
    if (hair === "topknot") {
      pts.hair = up(head, top + 22, 0.12);
    } else if (hair === "braid") {
      pts.hair = up(head, top + 70, 0.085);
      pts.braid = up(head, -30, 0.3);
    } else if (["short", "long", "bun", "wild"].includes(hair)) {
      pts.hair = up(head, top + 35, 0.035);
    } else if (hair === "ponytail") {
      pts.hair = up(head, top + 62, 0.095);
      pts.pony = up(pts.hair, -60, 0.24);
    } else if (hair === "mohawk") {
      [[-28, 0.14], [8, 0.16], [42, 0.14]].forEach(([ang, length], i) => { pts[`mo${i + 1}`] = up(head, top + ang, length); });
    } else if (hair === "hood") {
      pts.hood1 = up(head, -62, 0.18);
      pts.hood2 = up(head, -42, 0.4);
    }
    if (hair === "wild") {
      [[15, 0.16], [50, 0.17], [80, 0.15]].forEach(([ang, length], i) => { pts[`spike${i + 1}`] = up(head, top + ang, length); });
    }
    if (hair === "long") {
      pts.lock1 = up(head, -55, 0.16);
      pts.lock2 = up(pts.lock1, -15, 0.15);
    }
    if (hair === "bun") pts.bun = up(head, top + 45, 0.115);
    if (hat === "kasa") {
      pts.peak = up(head, top, 0.15);
      pts.brim_f = up(head, top - 78, 0.24);
      pts.brim_b = up(head, top + 78, 0.24);
    } else if (hat === "kabuto") {
      pts.crest = up(head, top - 35, 0.09);
      pts.crest_l = up(pts.crest, top - 55, 0.12);
      pts.crest_r = up(pts.crest, top + 5, 0.13);
      pts.neckguard = up(head, top + 120, 0.11);
    } else if (hat === "mask") {
      pts.eye1 = up(head, top - 70, 0.035);
      pts.eye2 = up(head, top - 80, 0.09);
    }
    if (wear.includes("headband")) {
      pts.band = up(head, top + 75, 0.08);
      pts.band_t = up(pts.band, -45, 0.2);
    }
    if (wear.includes("belt") || wear.includes("cord")) {
      pts.knot = up(hip, 80, 0.05);
      pts.knot_t = up(pts.knot, 8, 0.13);
    }
    if (wear.includes("gourd")) pts.gourd = up(hip, -80, 0.08);
    if (wear.includes("scarf")) {
      pts.neck = [shoulder[0] + (head[0] - shoulder[0]) * 0.35, shoulder[1] + (head[1] - shoulder[1]) * 0.35];
      pts.scarf1 = up(pts.neck, -70, 0.2);
      pts.scarf2 = up(pts.scarf1, -55, 0.22);
    }
    if (wear.includes("gi")) {
      pts.hem_f = up(hip, 28, 0.17);
      pts.hem_b = up(hip, -28, 0.17);
    }
  }

  function _along(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }

  // The costume in the solid look, in groups by where they go in the fighter's parts,
  // front to back (see fight.draw_fighter).
  function solid(p, r, k, look) {
    const hair = look.hair, hat = look.hat ?? null, wear = look.wear;
    const P = paint(look);
    const c = {};
    for (const g of ["front_arm", "hat", "hair", "chest", "front_leg", "hem", "legs", "back_body", "back_arm"]) c[g] = [];
    const [hx, hy] = p.head;
    if (hat === "kasa") {
      c.hat.push(P(filled([p.brim_f, p.peak, p.brim_b], { k: 0.95 * k }), "hat"),
                 P(limb([p.brim_f, p.brim_b], 0.008 * r, 0.008 * r, { k: 1.25 * k }), "hat"));
    } else if (hat === "kabuto") {
      c.hat.push(P(limb([p.crest, p.crest_l], 0.012 * r, 0.004 * r, { k: 1.35 * k }), "extra"),
                 P(limb([p.crest, p.crest_r], 0.012 * r, 0.004 * r, { k: 1.35 * k }), "extra"),
                 P(ellipse(hx, hy - 0.012 * r, 0.058 * r, 0.05 * r, { k: 0.75 * k }), "hat"),
                 P(limb([p.head, p.neckguard], 0.05 * r, 0.035 * r, { k: 0.6 * k }), "hat"));
    } else if (hat === "mask") {
      c.hat.push(P(limb([p.eye1, p.eye2], 0.009 * r, 0.009 * r, { k: 1.4 * k }), "skin"));
    }
    if (!hat && ["short", "long", "bun", "wild", "braid", "ponytail", "topknot"].includes(hair)) {
      const [cx, cy] = ["short", "long", "bun", "wild"].includes(hair) ? p.hair : _along(p.head, p.hair, 0.3);
      c.hat.push(P(ellipse(cx, cy, 0.05 * r, 0.04 * r, { k: 0.62 * k }), "hair"));
    }
    if (hair === "topknot") {
      c.hair.push(P(ellipse(p.hair[0], p.hair[1], 0.025 * r, 0.025 * r, { k: 0.7 * k }), "hair"));
    } else if (hair === "braid") {
      c.hair.push(P(limb([p.hair, p.braid], 0.016 * r, 0.008 * r, { k: 0.65 * k }), "hair"));
    } else if (hair === "ponytail") {
      c.hair.push(P(ellipse(p.hair[0], p.hair[1], 0.02 * r, 0.02 * r, { k: 0.7 * k }), "hair"),
                  P(limb([p.hair, p.pony], 0.02 * r, 0.007 * r, { k: 0.65 * k }), "hair"));
    } else if (hair === "bun") {
      c.hair.push(P(ellipse(p.bun[0], p.bun[1], 0.032 * r, 0.03 * r, { k: 0.7 * k }), "hair"));
    } else if (hair === "mohawk") {
      for (const i of [1, 2, 3]) c.hair.push(P(limb([p.head, p[`mo${i}`]], 0.016 * r, 0.006 * r, { k: 0.7 * k }), "hair"));
    } else if (hair === "wild") {
      for (const i of [1, 2, 3]) c.hair.push(P(limb([p.head, p[`spike${i}`]], 0.02 * r, 0.006 * r, { k: 0.65 * k }), "hair"));
    } else if (hair === "hood") {
      c.hair.push(P(ellipse(hx, hy, 0.06 * r, 0.072 * r, { k: 0.7 * k }), "hair"),
                  P(limb([p.head, p.hood1, p.hood2], 0.022 * r, 0.007 * r, { k: 0.75 * k }), "hair"));
    }
    if (hair === "long") {
      c.back_body.push(P(limb([p.head, p.lock1, p.lock2], 0.04 * r, 0.014 * r, { k: 0.62 * k }), "hair"));
    }
    // The arms.
    for (const [arm, group, kk] of [["fa", "front_arm", 1.0], ["ba", "back_arm", 0.6]]) {
      if (wear.includes("wraps")) {
        const [ax, ay] = _along(p[arm + "1"], p[arm + "2"], 0.82);
        c[group].push(P(ellipse(ax, ay, 0.03 * r, 0.03 * r, { k: 1.3 * kk * k }), "extra"));
      }
      if (wear.includes("sleeves")) {
        c[group].push(P(limb([p[arm + "1"], _along(p[arm + "1"], p[arm + "2"], 0.65)],
                             0.034 * r, 0.052 * r, { k: 0.85 * kk * k }), "top"));
      }
    }
    // The body.
    if (wear.includes("beads")) {
      const [sx, sy] = p.shoulder, [bx, by] = p.hip;
      const n = py.hypot(sx - bx, sy - by) || 1e-9;
      const ax = -(sy - by) / n, ay = (sx - bx) / n;
      for (const [, side] of [[0.0, -1], [0.25, -0.6], [0.5, 0.0], [0.75, 0.6], [1.0, 1]]) {
        const down = 0.06 * r * (1 - Math.abs(side)) + 0.01 * r;
        const mx = sx + (bx - sx) * down / n * 4, my = sy + (by - sy) * down / n * 4;
        c.chest.push(P(ellipse(mx + ax * side * 0.045 * r, my + ay * side * 0.045 * r,
                               0.011 * r, 0.011 * r, { k: 1.35 * k }), "extra"));
      }
    }
    if (wear.includes("gi")) {
      c.chest.push(P(limb([_along(p.shoulder, p.head, 0.2), _along(p.hip, p.shoulder, 0.15)],
                          0.012 * r, 0.01 * r, { k: 1.25 * k }), "top"));
      c.hem.push(P(limb([p.hip, p.hem_f], 0.058 * r, 0.05 * r, { k: 0.95 * k }), "top"));
      c.back_body.push(P(limb([p.hip, p.shoulder], 0.066 * r, 0.074 * r, { k: 0.95 * k }), "top"),
                       P(limb([p.hip, p.hem_b], 0.056 * r, 0.048 * r, { k: 0.7 * k }), "top"));
    }
    if (wear.includes("vest")) {
      c.back_body.push(P(limb([p.hip, p.shoulder], 0.068 * r, 0.078 * r, { k: 0.6 * k }), "top"));
    }
    if (wear.includes("scarf")) {
      c.back_body.push(P(limb([p.neck, p.scarf1, p.scarf2], 0.03 * r, 0.012 * r, { k: 1.15 * k }), "extra"));
    }
    // The legs.
    if (wear.includes("shin")) {
      c.front_leg.push(P(limb([_along(p.fl1, p.fl2, 0.12), _along(p.fl1, p.fl2, 0.85)],
                              0.042 * r, 0.036 * r, { k: 1.1 * k }), "extra"));
      c.legs.push(P(limb([_along(p.bl1, p.bl2, 0.12), _along(p.bl1, p.bl2, 0.85)],
                         0.04 * r, 0.034 * r, { k: 0.7 * k }), "extra"));
    }
    if (wear.includes("wraps") && !wear.includes("shin")) {
      const [ax, ay] = _along(p.fl1, p.fl2, 0.85);
      c.front_leg.push(P(ellipse(ax, ay, 0.032 * r, 0.03 * r, { k: 1.25 * k }), "extra"));
    }
    return c;
  }

  // How wide the legs are at the hips and at the feet ([front, back]).
  function legs(wear, r) {
    if (wear.includes("hakama")) return [[0.055 * r, 0.058 * r], [0.053 * r, 0.056 * r]];
    if (wear.includes("flare")) return [[0.05 * r, 0.05 * r], [0.048 * r, 0.048 * r]];
    return [[0.05 * r, 0.032 * r], [0.048 * r, 0.032 * r]];
  }

  // The costume in the lines-and-dots look: line(names, k), dot(name, k, { r }) and
  // stroke(points, cell, { k, r }) draw (the closures of fight.draw_wire, in the calling
  // convention); s is the fighter's size.
  function wire(p, line, dot, stroke, cell, s, k, look) {
    const hair = look.hair, hat = look.hat ?? null, wear = look.wear;
    const P = paint(look);
    const out = [];
    if (hat === "kasa") {
      out.push(P(line(["brim_f", "peak", "brim_b"], 1.05 * k), "hat"), P(line(["brim_f", "brim_b"], 1.2 * k), "hat"));
    } else if (hat === "kabuto") {
      out.push(P(line(["crest", "crest_l"], 1.3 * k), "extra"), P(line(["crest", "crest_r"], 1.3 * k), "extra"),
               P(line(["head", "neckguard"], 0.8 * k), "hat"));
    } else if (hat === "mask") {
      out.push(P(line(["eye1", "eye2"], 1.35 * k), "skin"));
    }
    if (!hat && ["short", "long", "bun", "wild"].includes(hair)) {
      out.push(P(dot("hair", 0.75 * k, { r: 1.6 }), "hair"));
    }
    if (hair === "braid") {
      out.push(P(line(["hair", "braid"], 0.8 * k), "hair"));
    } else if (hair === "topknot") {
      out.push(P(dot("hair", 0.95 * k, { r: 1.1 }), "hair"));
    } else if (hair === "ponytail") {
      out.push(P(dot("hair", 0.9 * k, { r: 0.8 }), "hair"), P(line(["hair", "pony"], 0.8 * k), "hair"));
    } else if (hair === "bun") {
      out.push(P(dot("bun", 0.9 * k, { r: 1.4 }), "hair"));
    } else if (hair === "mohawk") {
      for (const i of [1, 2, 3]) out.push(P(line(["head", `mo${i}`], 0.85 * k), "hair"));
    } else if (hair === "wild") {
      for (const i of [1, 2, 3]) out.push(P(line(["head", `spike${i}`], 0.8 * k), "hair"));
    } else if (hair === "hood") {
      out.push(P(line(["head", "hood1", "hood2"], 0.8 * k), "hair"));
    }
    if (hair === "long") out.push(P(line(["head", "lock1", "lock2"], 0.8 * k), "hair"));
    if (wear.includes("scarf")) out.push(P(line(["neck", "scarf1", "scarf2"], 1.05 * k), "extra"));
    if (wear.includes("gi")) {
      out.push(P(line(["hip", "hem_f"], 0.9 * k), "top"), P(line(["hip", "hem_b"], 0.7 * k), "top"),
               P(stroke([_along(p.shoulder, p.head, 0.2), _along(p.hip, p.shoulder, 0.15)], cell, { k: 1.0 * k }),
                 "top"));
    }
    if (wear.includes("vest")) {
      const [sx, sy] = p.shoulder, [bx, by] = p.hip;
      const n = py.hypot(sx - bx, sy - by) || 1e-9;
      const ax = -(sy - by) / n * 0.04 * s, ay = (sx - bx) / n * 0.04 * s;
      for (const side of [-1, 1]) {
        out.push(P(stroke([[bx + ax * side, by + ay * side], [sx + ax * side * 1.3, sy + ay * side * 1.3]], cell,
                          { k: 0.7 * k }), "top"));
      }
    }
    if (wear.includes("beads")) {
      const [sx, sy] = p.shoulder;
      for (const [dx, dy] of [[-0.03, 0.01], [0.0, 0.035], [0.03, 0.01]]) {
        out.push(P(stroke([[sx + dx * s, sy + dy * s]], cell, { k: 1.2 * k, r: 0.6 }), "extra"));
      }
    }
    for (const [arm, kk] of [["fa", 1.0], ["ba", 0.65]]) {
      if (wear.includes("wraps") || wear.includes("sleeves")) {
        out.push(P(stroke([_along(p[arm + "1"], p[arm + "2"], wear.includes("wraps") ? 0.82 : 0.6)],
                          cell, { k: 1.2 * kk * k, r: 1.3 }), wear.includes("wraps") ? "extra" : "top"));
      }
    }
    if (wear.includes("shin") || wear.includes("flare")) {
      for (const [leg, kk] of [["fl", 1.0], ["bl", 0.65]]) {
        out.push(P(stroke([_along(p[leg + "1"], p[leg + "2"], 0.75)], cell, { k: 1.05 * kk * k, r: 1.4 }),
                   wear.includes("shin") ? "extra" : "bottom"));
      }
    }
    return out;
  }

  // The costume in the sticks look: only what changes the outline. line(names, k, { ww })
  // is the closure of fight.draw_sticks, in the calling convention.
  function sticks(p, line, w, k, look) {
    const hair = look.hair, hat = look.hat ?? null, wear = look.wear;
    const P = paint(look);
    const out = [];
    if (hat === "kasa") {
      out.push(P(filled([p.brim_f, p.peak, p.brim_b], { k: 1.0 * k }), "hat"));
    } else if (hat === "kabuto") {
      out.push(P(line(["crest", "crest_l"], 1.25 * k, { ww: w * 0.5 }), "extra"),
               P(line(["crest", "crest_r"], 1.25 * k, { ww: w * 0.5 }), "extra"));
    }
    if (hair === "ponytail") {
      out.push(P(line(["hair", "pony"], 0.8 * k, { ww: w * 0.6 }), "hair"));
    } else if (hair === "bun") {
      out.push(P(ellipse(p.bun[0], p.bun[1], w * 1.5, w * 1.5, { k: 0.8 * k }), "hair"));
    } else if (hair === "topknot") {
      out.push(P(ellipse(p.hair[0], p.hair[1], w * 1.3, w * 1.3, { k: 0.8 * k }), "hair"));
    } else if (hair === "mohawk" || hair === "wild") {
      const name = hair === "mohawk" ? "mo" : "spike";
      for (const i of [1, 2, 3]) out.push(P(line(["head", `${name}${i}`], 0.8 * k, { ww: w * 0.5 }), "hair"));
    }
    if (hair === "long") out.push(P(line(["head", "lock1", "lock2"], 0.8 * k, { ww: w * 0.7 }), "hair"));
    if (wear.includes("scarf")) out.push(P(line(["neck", "scarf1", "scarf2"], 1.05 * k, { ww: w * 0.6 }), "extra"));
    return out;
  }

  MR.costumes = { OUTFITS, PALETTES, ROLES, paint, TAILS, POINTS, add_points, _along, solid, legs, wire, sticks };
})();

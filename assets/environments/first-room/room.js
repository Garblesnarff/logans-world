// The first room as numbers: where each piece stands, where feet can go, and how the door and a falling pillar move.
// Pure math. No Three.js, no clock, no browser.
import layout from "./layout.js";
export { layout };

const TAU = Math.PI * 2, H = layout.walls.courseHeight;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (a, b, x) => ((x = clamp((x - a) / (b - a))), x * x * (3 - 2 * x));

/** Small seeded generator (mulberry32). */
export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One entry for each wall piece: middle, yaw toward the room, width and height in courses. */
export const segments = [];
layout.walls.path.slice(1).forEach(([bx, bz], s) => {
  const [ax, az] = layout.walls.path[s], dx = bx - ax, dz = bz - az, n = Math.max(Math.abs(dx), Math.abs(dz)), width = Math.hypot(dx, dz) / n;
  for (let i = 0; i < n; i++) segments.push({ x: ax + dx * (i + 0.5) / n, z: az + dz * (i + 0.5) / n, yaw: Math.atan2(dz, -dx), width, slope: width > 1.1, courses: layout.walls.courses[segments.length], side: s });
});

/** Shortest distance from a point on the floor to the walls. Negative outside. The open edge at z 0 does not count. */
export function wallDistance(x, z) {
  let best = 9, inside = true;
  const p = layout.walls.path;
  for (let i = 0; i + 1 < p.length; i++) {
    const [ax, az] = p[i], dx = p[i + 1][0] - ax, dz = p[i + 1][1] - az, l = dx * dx + dz * dz, t = clamp(((x - ax) * dx + (z - az) * dz) / l);
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  inside = (Math.abs(x) <= 5 && z >= -10 && z <= -1 && Math.abs(x) - z <= 13 && Math.abs(x) - 1 <= -z) || (Math.abs(x) <= 2 && z >= -1 && z <= 0);
  return inside ? best : -best;
}

/** Keeps the centre of a hero on the floor: inside the walls, outside standing pillars, rubble, the frames of the portals and the ore. A helper for previews. The game has its own rules. */
export function constrain(p, states = []) {
  let { x, z } = p;
  const m = layout.walk.margin, d = Math.SQRT1_2;
  for (let pass = 0; pass < 40; pass++) {
    layout.pillars.forEach((o, i) => {
      const r = states[i] === "collapsed" ? o.rubbleStop : o.stop, dx = x - o.x, dz = z - o.z, l = Math.hypot(dx, dz);
      if (l < r) { const k = r / (l || 1); x = o.x + (l ? dx * k : r); z = o.z + dz * k; }
    });
    for (const g of layout.portals.list) for (const o of g.solid) { const dx = x - o.x, dz = z - o.z, l = Math.hypot(dx, dz); if (l < o.stop) { const k = o.stop / (l || 1); x = o.x + dx * k; z = o.z + dz * k; } }
    const s = layout.seam;
    if (Math.abs(x - s.x) < 1 && z < s.z + s.stop) z = s.z + s.stop;
    z = clamp(z, -10 + m, -m * 0);
    if (z > -1 - m * 0.414) x = clamp(x, -2 + m, 2 - m);
    else {
      x = clamp(x, -5 + m, 5 - m);
      const front = Math.abs(x) - 1 + z + m / d; // walls that open from the landing: |x| - 1 = -z
      if (front > 0) { x -= Math.sign(x) * front / 2; z -= front / 2; }
      const back = Math.abs(x) - z - 13 + m / d;
      if (back > 0) { x -= Math.sign(x) * back / 2; z += back / 2; }
    }
  }
  return { x, z };
}

/** Points along the pale road and its curl, 0.6 m apart: { x, z, yaw, dash }. */
export function roadStones() {
  const out = [], walk = (pts, scale = 1) => {
    const run = [0];
    for (let i = 1; i < pts.length; i++) run.push(run[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const n = Math.round(run.at(-1) / 0.605 / scale), at = (s) => { let i = 1; while (i < pts.length - 1 && run[i] < s) i++; const t = (s - run[i - 1]) / (run[i] - run[i - 1]); return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]; };
    for (let i = 0; i < n; i++) { const s = (i + 0.5) / n * run.at(-1), a = at(Math.max(0, s - 0.1)), b = at(Math.min(run.at(-1), s + 0.1)), c = at(s); out.push({ x: c[0], z: c[1], yaw: Math.atan2(-(b[1] - a[1]), b[0] - a[0]), dash: i % 2 === 0, scale }); }
  };
  const p = layout.road, fine = [];
  for (let i = 0; i + 1 < p.length; i++) for (let k = 0; k < 12; k++) {
    const t = k / 12, q = [-1, 0, 1, 2].map((d) => p[clamp(i + d, 0, p.length - 1)]);
    fine.push([0, 1].map((a) => 0.5 * (2 * q[1][a] + (q[2][a] - q[0][a]) * t + (2 * q[0][a] - 5 * q[1][a] + 4 * q[2][a] - q[3][a]) * t * t + (3 * q[1][a] - q[0][a] - 3 * q[2][a] + q[3][a]) * t ** 3)));
  }
  fine.push(p.at(-1));
  const c = layout.curl, spiral = [];
  for (let i = 0; i <= 160; i++) { const f = i / 160, a = c.start - f * c.turns * TAU, r = c.r * (1 - 0.74 * f); spiral.push([c.x + Math.cos(a) * r, c.z + Math.sin(a) * r]); }
  walk(spiral, c.scale);
  walk(fine);
  return out;
}

/** Every fixed piece of the room for one seed: { mesh, x, y, z, yaw, tone }. The seed picks the variants. The shape of the room never changes. */
export function plan(seed = 1, stairs = true) {
  const r = random(Math.imul(seed, 0x9e3779b1) ^ 0x3c6ef372), decks = {}, out = [];
  /** Draws from a shuffled deck, so every variant shows before one comes again. */
  const pick = (s, use = s) => { const d = (decks[use] ??= []); if (!d.length) d.push(...[...s].map((c) => [r(), c]).sort((a, b) => a[0] - b[0]).map((x) => x[1])); return d.pop(); };
  const put = (mesh, x, y, z, yaw = 0, tone = 1) => out.push({ mesh, x, y, z, yaw, tone });
  for (const [x, z, half] of layout.floor.cells) {
    const tone = (0.9 + 0.14 * r()) * (0.66 + 0.34 * ease(0, 1.5, wallDistance(x, z))); // darker at the foot of the walls
    if (half === null) put("floor-" + pick("abcd"), x, 0, z, Math.floor(r() * 4) * TAU / 4, tone);
    else put("floor-half-" + pick("abc", "half"), x, 0, z, -half * TAU / 4, tone);
  }
  roadStones().forEach((s, i) => put("road-" + (s.dash ? "d" : pick("abc")), s.x, 0.0015 * (i % 4), s.z, s.yaw, 0.96 + 0.06 * r()) && (out.at(-1).scale = s.scale));
  const D = layout.door, S = layout.seam;
  segments.forEach((w, i) => {
    const kind = w.slope ? "slope-" : "", sin = Math.sin(w.yaw), cos = Math.cos(w.yaw);
    const special = Math.hypot(w.x - D.x, w.z - D.z) < 1 || w.z === S.z && Math.abs(w.x - S.x) < 1;
    let k = 0;
    if (special) k = 5;
    else if (w.courses >= 3) { put(`wall-${kind}${pick("abc", "wall" + kind)}`, w.x, 0, w.z, w.yaw, 0.94 + 0.08 * r()); k = 3; }
    for (; k < w.courses; k++) put(`course-${kind}${Math.min(3, Math.floor((k + 1) / 2.6))}${pick("abc", "course")}`, w.x, k * H, w.z, w.yaw, 0.94 + 0.08 * r());
    put(w.courses >= 8 ? `crest-${kind}${pick("ab")}` : `cap-${kind}${w.courses < 3 ? "a" : pick("bc")}`, w.x, w.courses * H, w.z, w.yaw, 0.95 + 0.07 * r());
    const m = w.courses > 6 ? "c" : w.courses > 2 ? "b" : "a", high = { a: 1.25, b: 2.4, c: 3.9 }[m];
    for (const [o, down] of [[w.z === S.z ? 1.5 : 1.3, 0.3], [2.7, 0.75]]) if (Math.hypot(w.x - sin * o - D.x + Math.sin(D.yaw) * 1.2, w.z - cos * o - D.z + Math.cos(D.yaw) * 1.2) > 2.3) put("mass-" + m, w.x - sin * o, w.courses * H - high - down + 0.2 * r(), w.z - cos * o, w.yaw, 0.85 + 0.15 * r());
  });
  layout.walls.path.forEach(([x, z], s) => {
    if (s === 0 || s === layout.walls.path.length - 1) return;
    const before = segments.filter((w) => w.side === s - 1).at(-1), after = segments.find((w) => w.side === s), n = Math.max(before.courses, after.courses) + 1;
    for (let k = 0; k < n; k++) put("pier-" + Math.min(3, Math.floor((k + 1) / 2.6)), x, k * H, z, Math.floor(r() * 4) * TAU / 8, 0.95 + 0.06 * r());
    put("pier-cap", x, n * H, z, r());
  });
  put("seam", S.x, 0, S.z);
  put("gate", D.x, 0, D.z, D.yaw);
  const spots = [[-2.45, -9.93, 0], [2.93, -9.75, -0.4], [4.93, -5.1, -TAU / 4], [-4.93, -7.6, TAU / 4], [4.93, -7.3, -TAU / 4], [3.45, -2.53, -2.35]];
  for (const [x, z, yaw] of spots) put("tuft-" + pick("ab"), x, 0, z, yaw, 1);
  layout.lanterns.forEach(([x, y, z, yaw, s], i) => put("snail", x, y, z, yaw, 1) && (out.at(-1).scale = s, out.at(-1).lantern = i));
  if (stairs) for (let j = 0; j < layout.stairs.count; j++) {
    const y = layout.stairs.rise * (j + 0.5), z = layout.stairs.depth * (j + 0.5);
    put("step-" + (j % 2 ? "b" : "a"), 0, y, z, 0, 0.92 - 0.02 * j);
    for (const s of [-1, 1]) if (j % 3 === 0) for (let k = 0; k < 2; k++) {
      put("course-slope-" + (k ? "2" : "1") + pick("abc", "course"), s * 1.68, y + (k - 1) * H + 0.25, z + 0.7, -s * TAU / 4, 0.62);
      if (k) put("cap-slope-a", s * 1.68, y + 0.75, z + 0.7, -s * TAU / 4, 0.6);
    }
  }
  return out;
}

/** The secret door at an age in ticks after it was told to open or close. sink goes back into the wall, drop goes down into the floor. */
export const doorTime = Object.freeze({ found: layout.door.ticks.found, back: 40, open: layout.door.ticks.open });
export function doorAt(state, age, reduced = false) {
  const out = { sink: 0, drop: 0, glow: 0, ghost: 0, shake: 0 };
  if (state === "hidden") return out; // plain wall: no light at all
  if (state === "found") { out.glow = reduced ? 1 : ease(0, doorTime.found, age); return out; }
  if (reduced) { out.glow = 1; out.ghost = clamp(age / 45); return out; } // the slab fades. Nothing moves
  out.sink = 0.34 * ease(0, doorTime.back, age);
  out.drop = layout.door.height * ease(doorTime.back - 4, doorTime.open, age);
  out.shake = age > 0 && age < doorTime.open ? 0.006 * Math.sin(age * 2.1) : 0;
  out.glow = 1 - 0.75 * ease(doorTime.back, doorTime.open, age);
  return out;
}

/** What a pillar does at an age in ticks after its core is gone: the foot sinks and leans, the broken shaft rises out of the floor. foot is null when it is under the ground. */
export const fall = Object.freeze({ land: 20 });
export function collapseAt(age, reduced = false) {
  const t = reduced ? 1 : clamp(age / fall.land);
  return { foot: t < 1 ? { drop: 0.6 * t * t, tilt: 0.3 * t * t } : null, cover: { drop: 1.06 * (1 - ease(0.2, 1, t)) } };
}

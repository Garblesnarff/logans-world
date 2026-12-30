// What is in the picture at each tick, as pure functions: no Three, no clock, no random number that is not seeded.
// Everything goes through emit(part, space, x, y, z, turnX, turnY, turnZ, size, colour). space: "body" moves with the trunk, "world" does not.
import facts from "./defeat.json" with { type: "json" };
export { facts };

export const TAU = Math.PI * 2;
export const LEAVES = 90, GOLD = 0xffd23e, PALE = 0xfff3c4, WHITE = 0xffffff;
const AUTUMN = [0xd8452c, 0xf2b63c, 0x5aa83a, 0xf08a2c, 0x3f8f3a, 0xf6cf52];
const clamp = (x) => Math.min(1, Math.max(0, x)), step = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Grows from 0 to 1 with one overshoot. */
export const pop = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2);
export { step };

/** Small seeded generator (mulberry32). */
export function random(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const DRAG = 0.055, SINK = 0.052; // a leaf slows down in the air and then sails to the ground
const air = (t) => (1 - Math.exp(-DRAG * t)) / DRAG;
const heightAt = (l, t) => l.y + l.vy * air(t) - SINK * (t - air(t));
/** The leaves of the sneeze. foot and yaw: the tree in the world. ground(x, z) gives the floor. */
export function planLeaves(seed, foot, yaw, ground) {
  const r = random(seed), out = [], c = Math.cos(yaw), s = Math.sin(yaw);
  for (let i = 0; i < LEAVES; i++) {
    const a = (i / LEAVES) * TAU * 7 + r(), far = 0.5 + 0.9 * r(), speed = 0.05 + 0.09 * r();
    const lx = Math.cos(a) * far, lz = Math.sin(a) * far, lvx = Math.cos(a) * speed, lvz = Math.sin(a) * speed - 0.03; // the sneeze blows forward
    const l = { x: foot.x + lx * c + lz * s, z: foot.z + lz * c - lx * s, y: foot.y + 2.9 + 0.9 * r(), vx: lvx * c + lvz * s, vz: lvz * c - lvx * s, vy: 0.03 + 0.09 * r(), turn: r() * TAU, spin: (r() - 0.5) * 0.5, size: 0.42 + 0.28 * r(), color: AUTUMN[i % AUTUMN.length] };
    const end = 1 / DRAG; l.floor = ground(l.x + l.vx * end, l.z + l.vz * end) + 0.05 + 0.0006 * i;
    let lo = 0, hi = 400; for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (heightAt(l, m) > l.floor) lo = m; else hi = m; }
    l.land = hi; out.push(l);
  }
  return out;
}
/** age: ticks after the sneeze. gather: 0 to 1 while the tree drills into the ground and pulls the leaves in. */
export function drawLeaves(emit, plan, foot, age, gather = 0, reduced = false) {
  if (age < 0 || gather >= 1) return;
  for (const l of plan) {
    const t = reduced ? l.land : Math.min(age, l.land), k = air(t), lying = t >= l.land;
    let x = l.x + l.vx * k, z = l.z + l.vz * k, y = lying ? l.floor : heightAt(l, t), size = l.size * (reduced ? step(0, 24, age) : 1);
    if (gather > 0 && !reduced) { const dx = x - foot.x, dz = z - foot.z, a = gather * gather * 5, in_ = 1 - gather ** 1.6; x = foot.x + (dx * Math.cos(a) - dz * Math.sin(a)) * in_; z = foot.z + (dx * Math.sin(a) + dz * Math.cos(a)) * in_; y += 0.9 * Math.sin(Math.PI * gather) * (0.4 + (l.turn % 1)); }
    size *= 1 - step(0.8, 1, gather);
    const wild = lying && gather === 0 ? 0 : 1;
    emit("Leaf", "world", x, y, z, wild * Math.sin(t * 0.13 + l.turn) * 0.9, l.turn + l.spin * t + gather * 6, wild * Math.cos(t * 0.11 + l.turn) * 0.8, size, l.color);
  }
}

/** Earth that flies up from a ring round the trunk. */
export function drawEarth(emit, foot, age, seed, count = 22, strong = 1) {
  if (age < 0 || age > 60) return;
  const r = random(seed);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + r() * 0.3, late = r() * 26, speed = 0.018 + 0.03 * r(), up = (0.06 + 0.07 * r()) * strong, size = 0.6 + 0.8 * r(), t = age - late;
    if (t < 0) continue;
    const y = up * t - 0.0027 * t * t; if (y < -0.05) continue;
    emit("Clod", "world", foot.x + Math.cos(a) * (0.95 + speed * t), foot.y + 0.08 + y, foot.z + Math.sin(a) * (0.95 + speed * t), t * 0.2, a + t * 0.1, 0, size, WHITE);
  }
}
/** A ring of soft clouds on the ground. */
export function drawPuffs(emit, foot, age, count = 9, wide = 1.1) {
  if (age < 0 || age >= 24) return;
  for (let i = 0; i < count; i++) { const odd = ((i * 7) % 5) / 4, a = ((i + odd * 0.6) / count) * TAU, f = wide + (0.6 + 0.7 * odd) * (1 - (1 - age / 24) ** 2); emit("Puff", "world", foot.x + Math.cos(a) * f, foot.y + 0.15 + age * (0.004 + 0.014 * odd), foot.z + Math.sin(a) * f, odd, a * 3, 0, (1.3 + 1.3 * ((i * 3) % 4) / 3) * (1 - age / 24) + 0.15, WHITE); }
}

// Face, in the space of the trunk. The face looks along -Z.
export const EYE = { x: 0.27, y: 2.21, z: -0.8, size: 0.78 }, HEAD = 3.09;
export function drawFace(emit, { eyes, mouth = 0, blush = 0, size = 1 }) {
  if (eyes) for (const s of [1, -1]) emit(eyes, "body", s * EYE.x, EYE.y, EYE.z, 0, 0, 0, EYE.size * size, WHITE, eyes === "EyeSqueeze" && s > 0);
  if (mouth) emit("MouthO", "body", 0, 1.78, -0.97, 0, 0, 0, mouth, WHITE);
  if (blush) for (const s of [1, -1]) emit("Blush", "body", s * 0.52, 1.99, -0.72, 0, -s * 0.5, 0, blush, WHITE);
}
/** The white flag in the right hand: "I give up!" It reads from behind and from far away. */
const drawFlag = (emit, w, size, lean = 0) => size > 0 && emit("Flag", "hand", 5 / 16, 4 / 16, 0, 0, w.yaw, lean, size, WHITE);
export const drawSprout = (emit, space, x, y, z, size, lean = 0, yaw = 0) => size > 0 && emit("Sprout", space, x, y + 0.34 * size, z, 0, yaw, lean, size, WHITE);

const at = (list, t) => { let now = list[0][1]; for (const [from, v] of list) if (t >= from) now = v; return now; };
const DEFEAT_EYES = [[0, "EyeSqueeze"], [14, "EyeSwirl"], [40, "EyeWide"], [84, "EyeSqueeze"], [118, "EyeWide"], [194, "EyeSqueeze"], [204, "EyeShut"]];
const { defeat: D, leave: L, return: R } = facts.acts;

/** The defeat and the rest after it. t: ticks after the hit. */
export function drawDefeat(emit, w, t, reduced) {
  const sneeze = t - D.cues.sneeze;
  drawLeaves(emit, w.leaves, w.foot, sneeze, 0, reduced);
  if (reduced) {
    const shy = t >= D.cues.rewardLanded + 25;
    drawFace(emit, { eyes: shy ? "EyeShut" : "EyeWide", blush: shy ? step(170, 195, t) * 0.9 : 0 });
    drawSprout(emit, "body", 0, HEAD, 0, 1.15 * step(180, 208, t)); drawFlag(emit, w, 1.5 * step(180, 208, t));
    return;
  }
  const rest = t - D.ticks, peek = rest >= 0 && rest % 120 >= 74 && rest % 120 < 96;
  const mouth = t >= 52 && t < 66 ? 0.6 : t >= 74 && t < 97 ? 0.5 + 0.5 * step(74, 90, t) : t >= 97 && t < 108 ? 1.15 : t >= 182 && t < 194 ? 0.75 : 0;
  drawFace(emit, { eyes: peek ? "EyeWide" : at(DEFEAT_EYES, t), mouth, blush: pop((t - 200) / 8) * 0.95, size: t >= 118 && t < 194 ? 1.15 : 1 });
  if (t >= 12 && t < 97) { // one leaf comes down and sits on the nose
    const x = step(12, 38, t), itch = t > 40 ? Math.sin(t * 0.9) * 0.25 : 0;
    emit("Leaf", "body", 0.9 * (1 - x) * Math.cos(t * 0.2), 3.5 - 1.38 * x, -1.12, 0.5 + itch, 0.3 + (1 - x) * 5, itch, 0.75, AUTUMN[0]);
  }
  if (sneeze >= 0 && sneeze < 22) for (let i = 0; i < 9; i++) { // the sneeze itself
    const f = 1 - (1 - sneeze / 22) ** 2, a = i * 2.4, o = 0.16 * Math.sqrt(i);
    emit("Puff", "body", Math.cos(a) * o * (1 + 3 * f), 1.8 + Math.sin(a) * o * (1 + 2 * f) + 0.7 * f, -1.1 - f * (1.4 + 0.22 * i), a, a, 0, (2.3 - 0.12 * i) * (1 - sneeze / 22) + 0.1, WHITE);
  }
  if (t < 9) for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, f = 0.7 + t * 0.12; emit("Spark", "body", Math.cos(a) * f, 1.9 + Math.sin(a) * f, -1.1, 0, 0, a, 0.8 * (1 - t / 9), PALE); }
  drawPuffs(emit, w.foot, t - 194);
  drawSprout(emit, "body", 0, HEAD, 0, 1.15 * pop((t - 200) / 12), Math.sin(t * 0.1) * 0.16 * step(204, 230, t));
  drawFlag(emit, w, 1.5 * pop((t - 196) / 10), Math.sin(t * 0.14) * 0.2);
}

/** The exit. since: ticks after the defeat, so that the leaves still know where they are. */
export function drawLeave(emit, w, t, reduced) {
  const gather = reduced ? step(0, 60, t) : clamp((t - 84) / 40);
  if (w.leaves) drawLeaves(emit, w.leaves, w.foot, w.since + t, gather, reduced);
  if (reduced) { drawFace(emit, { eyes: "EyeShut", blush: 0.9 * (1 - step(0, 30, t)) }); drawSprout(emit, "body", 0, HEAD, 0, 1.15); drawFlag(emit, w, 1.5); return; }
  if (t < L.cues.gone) { drawFace(emit, { eyes: t < 14 ? "EyeWide" : t < 66 ? "EyeShut" : t < 88 ? "EyeWide" : "EyeShut", blush: 0.95 }); drawFlag(emit, w, 1.5, t < 66 ? Math.sin(t * 0.42 + 0.6) * 0.45 : 0); drawSprout(emit, "body", 0, HEAD, 0, 1.15, Math.sin(t * 0.3) * 0.2); }
  drawEarth(emit, w.foot, t - 92, 5); drawPuffs(emit, w.foot, t - 92);
  const s = t - L.cues.gone - 6; // the sprout looks round once more
  if (s >= 0 && s < 46) drawSprout(emit, "world", w.foot.x, w.foot.y - 1.1 * step(38, 46, s) - 0.9 * (1 - pop(s / 9)), w.foot.z, 1.15, s > 30 && s < 38 ? Math.sin(s * 2.4) * 0.25 : 0.1, w.yaw + (s < 12 ? 0 : s < 21 ? 0.9 : s < 30 ? -0.9 : 0));
  drawPuffs(emit, w.foot, t - L.cues.sproutGone + 4, 5, 0.15);
}

/** The return. The sprout comes first, so both players know the place. */
export function drawReturn(emit, w, t, reduced) {
  const out = R.cues.out;
  if (reduced) { if (t >= out) { drawFace(emit, { eyes: t < R.cues.leaves + 20 ? "EyeWide" : null }); drawSprout(emit, "body", 0, HEAD, 0, 1.15 * (1 - step(20, 50, t - out))); } else drawSprout(emit, "world", w.foot.x, w.foot.y, w.foot.z, 1.15 * step(0, 24, t), 0, w.yaw); return; }
  if (t < out) drawSprout(emit, "world", w.foot.x, w.foot.y - 0.9 * (1 - pop(t / 10)), w.foot.z, 1.15, t > 32 ? Math.sin(t * 2.2) * 0.3 : 0, w.yaw + (t < 14 ? 0 : t < 23 ? 0.9 : t < 32 ? -0.9 : 0));
  else if (t < R.cues.leaves + 4) drawSprout(emit, "body", 0, HEAD, 0, 1.15);
  if (t >= out && t < R.cues.landed + 24) drawFace(emit, { eyes: t < R.cues.leaves ? "EyeSqueeze" : t < R.cues.landed ? "EyeWide" : "EyeShut", mouth: t < R.cues.landed ? 0.75 : 0 });
  drawEarth(emit, w.foot, t - 34, 9, 14, 0.5); drawEarth(emit, w.foot, t - out - 2, 11, 28, 1.25); drawPuffs(emit, w.foot, t - out - 2); drawPuffs(emit, w.foot, t - R.cues.landed);
  const s = t - R.cues.leaves; if (s >= 0 && s < 16) for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU, f = 1.3 + s * 0.07; emit("Leaf", "body", Math.cos(a) * f, 3.2 + 0.4 * Math.sin(i * 2.4) - s * 0.01, Math.sin(a) * f, s * 0.2, a, 0, 1 - s / 16, AUTUMN[i % 6]); }
}

/** How big the crown of leaves is: 1 as built, 0 bare. */
export function crownAt(act, t, reduced) {
  if (act === "defeat") return reduced ? 1 - step(0, 24, t - D.cues.sneeze) : t < D.cues.sneeze ? 1 : 0;
  if (act === "leave") return 0;
  const s = t - R.cues.leaves; return reduced ? step(0, 40, s) : pop(s / 12);
}

/** The reward. a: age, from: where it comes out, to: where it lands, by: the hero who takes it, p: ticks after the pickup or -1. Returns its place and the light. */
export function rewardAt(a, from, to, p, by, reduced) {
  const F = facts.reward.flight, out = { x: to.x, y: to.y + 0.9, z: to.z, turn: 0, tip: -0.45, size: 0, light: 0, still: reduced };
  if (a < 0) return out;
  out.turn = reduced ? 0.6 : a * 0.035;
  if (reduced) { out.size = 1.7 * step(F - 24, F, a); out.light = step(F, F + 24, a); }
  else if (a < F) { const x = a / F; out.x = from.x + (to.x - from.x) * x; out.z = from.z + (to.z - from.z) * x; out.y = from.y + (to.y + 0.67 - from.y) * x + 4 * 1.5 * x * (1 - x); out.turn = a * 0.16; out.tip = a * 0.34; out.size = 0.5 + 1.2 * Math.min(1, a / 14); }
  else { const h = a - F; out.size = 1.7; out.light = pop(h / 14); out.y += h < 16 ? 0.7 * Math.sin((h / 16) * Math.PI) - 0.23 * (1 - h / 16) : 0.07 * Math.sin((h - 16) * 0.07); }
  if (p >= 0) {
    const B = facts.reward.pickup.burst, x = step(0, 14, p); out.light *= 1 - step(0, 10, p);
    out.x += (by.x - out.x) * x; out.z += (by.z - out.z) * x; out.y += (by.y + 2.35 - out.y) * x; out.size *= reduced ? 1 - step(B, B + 16, p) : p < B ? 1 + 0.25 * step(14, B, p) : 1.25 * (1 - step(B, B + 5, p)); if (!reduced) out.turn += p * 0.12;
  }
  return out;
}
export function drawReward(emit, r, a, p, by, reduced) {
  const F = facts.reward.flight, B = facts.reward.pickup.burst, h = a - F;
  if (!reduced && a >= 0 && a < F && p < 0) for (let k = 1; k < 5; k++) emit("Spark", "eye", r.x - (r.x - by.fx) * 0.05 * k, r.y - 0.02 * k, r.z - (r.z - by.fz) * 0.05 * k, 0, 0, a * 0.2 + k, 0.5 - 0.09 * k, GOLD);
  if (!reduced && h >= 0 && h < 18 && p < 0) for (let i = 0; i < 10; i++) { const n = (i / 10) * TAU, f = 0.4 + 1.3 * (1 - (1 - h / 18) ** 2); emit("Spark", "eye", by.tx + Math.cos(n) * f, by.ty + 0.25 + 0.5 * Math.sin((h / 18) * Math.PI), by.tz + Math.sin(n) * f, 0, 0, n + h * 0.1, 0.75 * (1 - h / 18), i % 2 ? GOLD : PALE); }
  if (r.light > 0.5) for (let i = 0; i < 9; i++) { const u = reduced ? (i + 0.5) / 9 : ((h * 0.006 + i / 9) % 1), n = i * 2.4 + (reduced ? 0 : h * 0.012); emit("Mote", "world", by.tx + Math.cos(n) * 0.62, by.ty + 0.2 + u * 4.6, by.tz + Math.sin(n) * 0.62, 0, n, 0, 0.95 * (1 - u) + 0.15, i % 3 ? GOLD : WHITE); }
  const b = p - B; if (p >= 0 && b >= 0 && b < facts.reward.pickup.ticks - B) { const n = facts.reward.pickup.ticks - B, k = reduced ? 0.5 : b / n, fade = 1 - step(reduced ? 0 : 0.35, 1, b / n);
    for (let i = 0; i < 14; i++) { const q = (i / 14) * TAU, f = 0.35 + (i % 2 ? 1.5 : 1.05) * (1 - (1 - k) ** 2); emit(i % 2 ? "Spark" : "Mote", "eye", by.x, by.y + 2.35, by.z, Math.cos(q) * f, Math.sin(q) * f, q, (i % 2 ? 0.95 : 1.5) * fade, i % 4 === 1 ? WHITE : GOLD); }
  }
}

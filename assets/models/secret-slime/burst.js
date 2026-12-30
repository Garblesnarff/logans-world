// The small things that fly: the win explosion, the pieces of the stone and the sparks of a bounce. Only drawing: the same tick gives the same picture.
import facts from "./slime.json" with { type: "json" };
export { facts };
const TAU = Math.PI * 2, G = 9.8 / 3600, B = facts.burst;
const GREEN = [0x5fd052, 0x8fe063, 0x4fbf4a], RED = [0xf0323c, 0xff5a48], GOLD = [0xffd23c, 0xfff0a8, 0xffb52e], PARTY = [0xffd23c, 0xff6f91, 0x6fd8ff, 0xffffff, 0xb58cff, 0x8fe063];
const pick = (list, r) => list[Math.floor(r * list.length)], step = (a, b, t) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
/** A number from 0 to 1 that depends only on its arguments. */
const rand = (seed, i, k) => { let h = Math.imul(seed + 1, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b) ^ Math.imul(k + 1, 0xc2b2ae35); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };

/** The drops of one explosion: where each one starts, lands and which colour it has. Red ones go to the red side. */
export function planBurst(seed, at, yaw, ground) {
  return Array.from({ length: 24 }, (_, i) => {
    const r = (k) => rand(seed, i, k), a = ((i + r(0) * 0.8) / 24) * TAU, far = 0.45 + 1.75 * Math.sqrt(r(1)), ticks = 24 + Math.round(r(2) * (B.dropsLand - 24)), x = at.x + Math.sin(a) * far, z = at.z + Math.cos(a) * far;
    const side = Math.cos(a - yaw); // 1: the red side, because the face looks along -Z
    return { x, z, y: ground(x, z) ?? at.y, ticks, size: 0.42 + 0.5 * r(3), color: pick(side > 0.26 ? RED : GREEN, r(4)), turn: r(5) * TAU, go: B.dropsFade + r(6) * 30 };
  });
}

export function drawBurst(emit, { at, drops, seed }, t, calm) {
  if (t < 0 || t >= B.ticks) return;
  const y0 = at.y + 0.75;
  for (const [i, d] of drops.entries()) {
    const gone = 1 - step(d.go, d.go + 30, t);
    if (calm) { emit("Goo", "world", d.x, d.y + 0.05, d.z, 0, d.turn, 0, d.size * 1.5 * step(2 + i % 6, 18 + i % 6, t) * gone, d.color, 0.24); continue; }
    if (t < d.ticks) { const f = t / d.ticks, v = (d.y - y0 + 0.5 * G * d.ticks ** 2) / d.ticks; emit("Goo", "world", at.x + (d.x - at.x) * f, y0 + v * t - 0.5 * G * t * t, at.z + (d.z - at.z) * f, t * 0.2, d.turn, 0, d.size * (0.7 + 0.5 * (1 - f)), d.color); }
    else { const k = t - d.ticks, w = Math.exp(-k / 7) * Math.cos(k * 0.75); emit("Goo", "world", d.x, d.y + 0.05, d.z, 0, d.turn, 0, d.size * (1.5 + 0.35 * w) * gone, d.color, 0.24 - 0.12 * w); }
  }
  for (let i = 0; i < B.stars; i++) {
    const r = (k) => rand(seed + 50, i, k), a = ((i + r(0)) / B.stars) * TAU, up = 0.1 + r(1) * 1.2;
    if (calm) { if (i % 3) continue; const s = 0.3 * step(0, 14, t) * (1 - step(50, 80, t)); emit("Star", "eye", at.x + Math.sin(a) * 1.1, y0 + up * 0.8, at.z + Math.cos(a) * 1.1, 0, 0, 0, s, pick(GOLD, r(2))); continue; }
    const f = 1 - Math.exp(-t / 9), out = 0.35 + (0.7 + 1.6 * r(3)) * f, s = (0.2 + 0.26 * r(4)) * (1 - step(28 + 20 * r(5), 62, t)) * Math.min(1, t / 7);
    emit("Star", "eye", at.x + Math.sin(a) * out, Math.max(at.y + 0.15, y0 + up * 1.5 * f - 0.0004 * t * t), at.z + Math.cos(a) * out, 0, 0, (r(6) - 0.5) * t * 0.12, s, pick(GOLD, r(2)));
  }
  if (calm) return;
  if (t < 9) { emit("Flash", "eye", at.x, y0 + 0.2, at.z, 0, 0, t * 0.05, (1.2 + t * 0.32) * (1 - t / 9), 0xffe680); emit("Flash", "eye", at.x, y0 + 0.2, at.z, 0, 0, Math.PI / 4 + t * 0.05, (0.9 + t * 0.26) * (1 - t / 9), 0xffffff); }
  for (let i = 0; i < B.paper; i++) { // paper falls slowly and swings
    const r = (k) => rand(seed + 99, i, k), a = r(0) * TAU, f = 1 - Math.exp(-t / 12), out = 2.3 * Math.sqrt(r(1)) * f, top = y0 + (0.8 + 1.7 * r(2)) * f, x = at.x + Math.sin(a) * out + Math.sin(t * 0.09 + i) * 0.12 * f, z = at.z + Math.cos(a) * out, y = Math.max(at.y + 0.03, top - Math.max(0, t - 10) * (0.014 + 0.012 * r(3))), down = y <= at.y + 0.031, k = down ? 0 : t;
    emit("Paper", "world", x, y, z, k * 0.17 * (0.5 + r(4)), r(5) * TAU + k * 0.05, k * 0.11, 0.55 * Math.min(1, t / 4) * (1 - step(170, 200, t + 20 * r(6))), pick(PARTY, r(7)));
  }
}

/** The stone breaks on tick stoneBreaks of Wake. t counts from there. */
export function drawChips(emit, at, yaw, t) {
  if (t < 0 || t >= 34) return;
  const cx = at.x + Math.cos(yaw) * 1.25, cz = at.z - Math.sin(yaw) * 1.25;
  for (let i = 0; i < 16; i++) { const r = (k) => rand(3, i, k), a = (i / 16) * TAU, v = 0.02 + 0.03 * r(0), y = 0.15 + (0.05 + 0.05 * r(1)) * t - 0.5 * G * t * t; emit("Chip", "world", cx + Math.sin(a) * (0.25 + v * t), at.y + Math.max(0.05, y), cz + Math.cos(a) * (0.25 + v * t), t * 0.2, a, t * 0.13, (0.9 + 0.8 * r(2)) * (1 - step(20, 34, t)), 0xffffff); }
}

/** "!" over the head on a red hit: that was the right side. */
export function drawBang(emit, at, t, calm) {
  if (t < 0 || t >= 30) return;
  const f = calm ? 1 : 1 + 0.5 * Math.exp(-t / 3) * Math.cos(t * 0.9);
  emit("Bang", "eye", at.x, at.y + 1.75 + (calm ? 0 : 0.02 * t), at.z, 0, 0, 0, 0.8 * Math.min(1, (t + 1) / 3) * f, 0xffd23c);
}

/** A hit that does nothing: a few small pale sparks jump off the face and are gone at once. Gold and many stars belong to the win. */
export function drawBounce(emit, at, t, calm) {
  if (t < 0 || t >= 11) return;
  const f = calm ? 0.6 : 1 - Math.exp(-t / 4), fx = -Math.sin(at.yaw), fz = -Math.cos(at.yaw);
  for (const [i, s] of [-1, 0, 1].entries()) { const out = 0.75 + 0.45 * f, side = s * (0.15 + 0.5 * f); emit("Star", "eye", at.x + fx * out - fz * side, at.y + 0.5 + (0.35 - 0.12 * Math.abs(s)) * f, at.z + fz * out + fx * side, 0, 0, i, 0.17 * (1 - step(5, 11, t)), i % 2 ? 0xffffff : 0x9fd8ff); }
}

/** The hit on the red side: one large flash on the shell. */
export function drawStrike(emit, at, t, calm) {
  if (t < 0 || t >= 10) return;
  const x = at.x + Math.sin(at.yaw) * 0.85, z = at.z + Math.cos(at.yaw) * 0.85, k = calm ? 0.8 : 1.1 + 0.5 * Math.min(1, t / 3);
  emit("Flash", "eye", x, at.y + 0.55, z, 0, 0, 0.3, k * (1 - step(4, 10, t)), 0xffd23c); emit("Flash", "eye", x + Math.sin(at.yaw) * 0.05, at.y + 0.55, z + Math.cos(at.yaw) * 0.05, 0, 0, 0.3, 0.55 * k * (1 - step(4, 10, t)), 0xffffff);
}

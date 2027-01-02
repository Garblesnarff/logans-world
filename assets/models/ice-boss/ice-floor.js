// Ice that spreads over any flat floor, stays, and melts. The shape is data: the rules ask the same functions as the picture.
//
//   const floor = await createIceFloor(T, GLTFLoader, { reducedMotion });
//   scene.add(floor.root);
//   floor.freeze({ tick, x, z });                       // on the cue "slam" of Freeze
//   floor.holes(grotto.holes());                        // lava and the mixture: no ice there, and an edge that glows and steams
//   floor.view(camera); floor.sample(tick);
//   onIce(floor.read(), x, z, tick, holes);             // for the rules. They need no picture and no Three.js
//
// It reads no clock. The game decides where a hero slides.
import facts from "./ice-boss.json" with { type: "json" };
import { createFx, mix, rand, step, TAU } from "./fx.js";
const I = facts.ice, E = I.cell, OUT = E * 1.25, TOP = 0.012;

/** One patch on one tick: { radius, state } with state "spread", "stay" or "melt", or null. */
export function iceAt({ tick: from, radius = I.radius, stay = I.stay }, tick) {
  const t = tick - from, end = I.spread + stay; if (t < 0 || t >= end + I.melt) return null;
  if (t < I.spread) return { radius: radius * (1 - (1 - (t + 1) / (I.spread + 1)) ** 2), state: "spread" };
  return t < end ? { radius, state: "stay" } : { radius: radius * (1 - ((t - end) / I.melt) ** 2), state: "melt" };
}
/** Less than 1: the place is in the hole, or nearer to it than `gap`. */
const inHole = (h, x, z, gap) => { const c = Math.cos(h.turn ?? 0), s = Math.sin(h.turn ?? 0), a = x - h.x, b = z - h.z; return Math.hypot((a * c - b * s) / (h.long + gap), (a * s + b * c) / (h.wide + gap)); };
/** Is this place ice? patches: what read() gives, or your own list of { tick, x, z, radius, stay }. */
export function onIce(patches, x, z, tick, holes = []) {
  return patches.some((p) => { const now = iceAt(p, tick); return now && Math.hypot(x - p.x, z - p.z) < now.radius; }) && !holes.some((h) => inHole(h, x, z, I.gap) < 1);
}

export async function createIceFloor(T, GLTFLoader, { reducedMotion = false, height = 0 } = {}) {
  const root = new T.Group(); root.name = "ice-floor";
  const fx = await createFx(T, GLTFLoader, root, { Puff: 14 * I.most + 8, Flake: 4 * I.most + 4 }), most = Math.ceil(I.most * Math.PI * (I.radius / E + 3) ** 2);
  const quad = new T.PlaneGeometry(E, E).rotateX(-Math.PI / 2), cube = new T.BoxGeometry(E, 1, E).translate(0, 0.5, 0), lit = new T.MeshLambertMaterial({ emissive: 0x1f5fd0, emissiveIntensity: 0.35 }), bright = new T.MeshLambertMaterial({ emissive: 0xffffff, emissiveIntensity: 0.25 }), hot = new T.MeshBasicMaterial();
  const make = (name, geometry, material, n) => { const m = new T.InstancedMesh(geometry, material, n); m.name = name; m.count = 0; m.visible = m.frustumCulled = false; m.receiveShadow = material !== hot; m.setColorAt(0, new T.Color()); root.add(m); return m; };
  const sheet = make("Sheet", quad, lit, most), edge = make("Edge", cube, bright, 800), glow = make("Glow", quad, hot, 400), all = [sheet, edge, glow], o = new T.Matrix4(), c = new T.Color(), wet = new T.Color(0x3f86d8);
  const put = (m, x, y, z, high, color, f = 0) => { if (m.count >= m.instanceMatrix.count) return; o.makeScale(1, high, 1).setPosition(x, y, z); m.setMatrixAt(m.count, o); c.setHex(color); if (f) c.lerp(wet, f); m.setColorAt(m.count++, c); };
  let patches = [], holes = [], drawn = "", hotCells = [];
  const num = (n, what) => { if (!Number.isFinite(n)) throw new TypeError(what + " must be a number"); return n; };

  function draw(live) { // one grid for all patches, so two that meet become one
    for (const m of all) m.count = 0; hotCells = []; const seen = new Map();
    for (const { p, now } of live) {
      const far = now.radius + OUT + E * 1.1, n = Math.ceil(far / E), i0 = Math.round(p.x / E), k0 = Math.round(p.z / E), f = now.state === "melt" ? 1 - now.radius / (p.radius ?? I.radius) : 0;
      for (let i = i0 - n; i <= i0 + n; i++) for (let k = k0 - n; k <= k0 + n; k++) {
        const x = (i + 0.5) * E, z = (k + 0.5) * E, d = Math.hypot(x - p.x, z - p.z); if (d >= far) continue;
        const kind = d < now.radius ? 0 : d < now.radius + OUT ? 1 : 2, key = i * 65536 + k, old = seen.get(key); // 0 the sheet, 1 the white edge, 2 a dark line round it
        if (!old || kind < old.kind) seen.set(key, { x, y: p.y, z, i, k, kind, f, state: now.state });
      }
    }
    for (const q of seen.values()) {
      const { x, y, z, i, k, kind, f, state } = q, r = rand(11, i + 4000, k + 4000); let near = 9, by = null; for (const h of holes) { const a = inHole(h, x, z, I.gap); if (a < 1) { near = Math.min(near, inHole(h, x, z, 0)); by = h; } }
      if (by) { if (kind === 0 && near >= 1 && !holes.some((h) => inHole(h, x, z, I.rim) < 1)) { put(glow, x, y + TOP + 0.02, z, 1, by.mixed ? [0xc79aff, 0x8f58e8][r > 0.5 ? 1 : 0] : [0xffd23c, 0xff7a1e][r > 0.5 ? 1 : 0]); hotCells.push([x, z, y]); } continue; }
      if (kind === 0) { const line = (((i - k) % 13) + 13) % 13, streak = (line === 0 || line === 2) && rand(5, Math.floor((i + k) / 7) + 999, Math.floor((i - k) / 13) + 999) > 0.45; put(sheet, x, y + TOP, z, 1, streak ? 0xffffff : r > 0.86 ? 0x7cc0ff : (i + k) % 2 ? 0x4b9af0 : 0x57a5f5, f * 0.8); }
      else if (kind === 1) put(edge, x, y, z, state === "spread" ? 0.16 + 0.5 * r ** 2 : (r > 0.8 ? 0.26 : r > 0.4 ? 0.17 : 0.12) * (1 - f * 0.7), r > 0.5 ? 0xffffff : 0xe2f6ff, f * 0.4);
      else put(sheet, x, y + TOP * 0.6, z, 1, 0x243a9c);
    }
    for (const m of all) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; }
  }
  const kit = {
    root,
    freeze({ tick, x, z, y = height, radius = I.radius, stay = I.stay }) { for (const [k, v] of Object.entries({ tick, x, y, z, radius, stay })) num(v, k); if (!(radius > 0 && radius <= I.radius)) throw new RangeError("radius must be more than 0 and at most " + I.radius); if (patches.length >= I.most) { const gone = patches.findIndex((p) => p.tick < tick && !iceAt(p, tick)); patches.splice(Math.max(0, gone), 1); } patches.push({ tick, x, y, z, radius, stay }); },
    /** The places without ice: { x, z, turn, long, wide, mixed }. Call it again when one of them changes. */
    holes(list) { holes = list.map((h) => ({ ...h })); drawn = ""; },
    /** All ice that is there starts to melt now, also ice that still spreads. */
    melt(tick) { num(tick, "tick"); patches = patches.map((p) => { const now = iceAt(p, tick); return now?.state === "spread" ? { ...p, tick: tick - I.spread, radius: now.radius, stay: 0 } : now ? { ...p, stay: Math.min(p.stay, tick - p.tick - I.spread) } : p; }); },
    view(camera) { fx.view(camera); },
    sample(tick) {
      const live = patches.map((p) => ({ p, now: iceAt(p, tick) })).filter((q) => q.now), key = live.map(({ p, now }) => [p.x, p.y, p.z, p.tick, now.state, now.radius].join()).join("|") || "none";
      if (key !== drawn) { draw(live); drawn = key; }
      fx.begin();
      const n = hotCells.length; for (let i = 0; i < Math.min(8, n); i++) { const long = 50, k = tick + (i * long) / 8, [x, z, y] = hotCells[Math.floor(rand(3, i, Math.floor(k / long) % 997) * n)], f = (k % long) / long, up = reducedMotion ? 0.3 : 1; fx.emit("Puff", x, y + 0.2 + 1.1 * f * up, z, 0.5 * (0.4 + step(0, 0.5, f)) * (1 - step(0.5, 1, f)), 0xffffff, { turn: i }); }
      for (const { p, now } of live) { // the front of the ice throws snow. Later a few flakes twinkle over it
        const t = tick - p.tick; if (now.state === "spread") for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; fx.emit("Puff", p.x + Math.sin(a) * now.radius, p.y + 0.25, p.z + Math.cos(a) * now.radius, 0.75 * (1 - step(0.7, 1, t / I.spread)), 0xffffff, { turn: i }); }
        else if (now.state === "stay") for (let i = 0; i < 4; i++) { const long = 90, k = t + i * 23, c = Math.floor(k / long), f = (k % long) / long, a = rand(7, i, c) * TAU, r = Math.sqrt(rand(8, i, c)) * now.radius * 0.85, x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r; if (onIce([p], x, z, tick, holes)) fx.emit("Flake", x, p.y + 0.25, z, 0.5 * Math.sin(Math.PI * f) * (reducedMotion ? 0.7 : 1), 0xffffff, { face: true, turn: reducedMotion ? 0 : f * 2 }); }
      }
      fx.end();
    },
    /** The patches as data, for iceAt and onIce. */
    read() { return patches.map((p) => ({ ...p })); },
    clear() { patches = []; holes = []; drawn = ""; hotCells = []; for (const m of all) { m.count = 0; m.visible = false; } fx.begin(); fx.end(); },
    dispose() { kit.clear(); root.removeFromParent(); fx.dispose(); for (const m of all) m.dispose(); for (const x of [quad, cube, lit, bright, hot]) x.dispose(); },
  };
  return kit;
}

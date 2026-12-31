// Logan's dragon on Mars: a proud rival who breathes fire, swings his tail and loses in a funny way. For Three.js.
// Pass Three and GLTFLoader in, so this folder needs no packages of its own.
//
//   const kit = await createDragon(T, GLTFLoader, { reducedMotion });
//   scene.add(kit.root);                                  // at 0, 0, 0
//   kit.place({ x, y, z, yaw });                          // the game moves him. yaw 0: he looks along -Z
//   kit.play("Breath", { tick });                         // Idle Stomp TurnL TurnR Breath Tail Hurt Healed Stuck Defeat Beaten Exit Return
//   const hit = kit.heal({ tick, from: { x, y, z } });    // green hearts fly from the tree. Play "Healed" on tick hit
//   kit.view(camera); kit.sample(tick);                   // once per drawn frame
//
// It reads no clock and decides nothing: the game says who is hit, who is healed and who wins. The same calls and the same tick give the same picture.
import facts from "./dragon.json" with { type: "json" };
import { createFx, mix, rand, step, TAU } from "./fx.js";
export { facts };
const HZ = facts.ticksPerSecond, BLEND = 8, TINY = 0.002, RAD = Math.PI / 180, { Breath: BREATH, Tail: TAIL } = facts.attacks, HEAL = facts.heal;
const HOT = [0xffffff, 0xffee80, 0xffbe2e, 0xff8420, 0xf4501e], DUST = 0xe8b088, GREEN = [0x6ff06a, 0xb6ff8a], GOO = [0x8b3fc4, 0xb068ea, 0x7030a8];

/** The place of the fire on the floor, k ticks after the start of Breath: { angle, near, far } from the dragon, or null. angle in degrees from -Z, plus is to his left. */
export function fireAt(k) {
  const t = k - BREATH.land; if (t < BREATH.strike[0] || t > BREATH.strike[1]) return null;
  return { angle: mix(...BREATH.sweep, (t - BREATH.strike[0]) / (BREATH.strike[1] - BREATH.strike[0])), near: BREATH.inner, far: BREATH.reach };
}
/** How much of a turn is done, k ticks after the start of TurnL or TurnR: 0 to 1. The game adds it to his yaw. */
export const turnAt = (k) => step(facts.turn.from, facts.turn.to, k);

function warning(T, { reach, inner, arc }) { // a flat mark: a dark field that fills up, inside a pale line
  const half = (arc / 2) * RAD, round = arc >= 360, line = 0.13, at = [], n = round ? 64 : 24, band = (r0, r1, a0, a1) => at.push(...[[r0, a0], [r1, a0], [r1, a1], [r0, a0], [r1, a1], [r0, a1]].flatMap(([r, a]) => [-Math.sin(a) * r, 0, -Math.cos(a) * r]));
  for (let i = 0; i < n; i++) { const a = mix(-half, half, i / n), b = mix(-half, half, (i + 1) / n); band(reach - line, reach, a, b); if (inner) band(inner, inner + line, a, b); }
  if (!round) for (const s of [-1, 1]) { const w = line / 2; for (let r = inner; r < reach - 1e-6; r += (reach - inner) / 8) { const r1 = r + (reach - inner) / 8, a = s * half; band(r, r1, a - w / r, a + w / r); } }
  const edge = new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(at, 3)); at.length = 0;
  for (let i = 0; i < n; i++) band(0.001, 1, mix(-half, half, i / n), mix(-half, half, (i + 1) / n));
  return [edge, new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(at.slice(), 3))];
}

/** Light that rises from the line of the fire warning, so that it shows behind him too. y is 1 at its top. */
function rising(T, { reach, inner, arc }) {
  const half = (arc / 2) * RAD, at = [], color = [], wall = ([x0, z0], [x1, z1], h0, h1) => { for (const [lo, hi] of [[0, 0.22], [0.22, 1]]) for (const [x, z, y] of [[x0, z0, lo * h0], [x1, z1, lo * h1], [x1, z1, hi * h1], [x0, z0, lo * h0], [x1, z1, hi * h1], [x0, z0, hi * h0]]) { const up = y / (x === x0 && z === z0 ? h0 : h1); at.push(x, y, z); color.push(1, mix(0.9, 0.62, up), mix(0.5, 0.16, up), up < 0.1 ? 0.95 : up < 0.5 ? 0.32 : 0); } }, on = (r, a) => [-Math.sin(a) * r, -Math.cos(a) * r];
  for (let i = 0; i < 24; i++) wall(on(reach, mix(-half, half, i / 24)), on(reach, mix(-half, half, (i + 1) / 24)), 1, 1);
  for (const a of [-half, half]) wall(on(inner, a), on(reach, a), 0.25, 1);
  return new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(at, 3)).setAttribute("color", new T.Float32BufferAttribute(color, 4));
}
/** A ring in steps of two: one from each side of the tail, until they meet in front of his face. */
function closing(T, { reach }, n = 32) {
  const at = []; for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const [a, b] = [i, i + 1].map((k) => Math.PI + (s * Math.PI * k) / n); at.push(...[[reach - 0.75, a], [reach, a], [reach, b], [reach - 0.75, a], [reach, b], [reach - 0.75, b]].flatMap(([r, q]) => [-Math.sin(q) * r, 0, -Math.cos(q) * r])); }
  return new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(at, 3));
}

export async function createDragon(T, GLTFLoader, { reducedMotion = false, ground = () => null } = {}) {
  const root = new T.Group(), geometries = new Set(), materials = new Set(); root.name = "dragon-kit";
  const [model, fx] = await Promise.all([new GLTFLoader().loadAsync(new URL("./dragon.glb", import.meta.url).href), createFx(T, GLTFLoader, root, { Blob: 150, Puff: 28, Star: 8, Heart: 14 })]);
  const holder = model.scene, joints = {}, glow = [], meshes = [];
  holder.traverse((n) => { joints[n.name] = n; if (n.isMesh) meshes.push(n); });
  const skin = meshes[0].material; materials.add(skin); skin.color.setScalar(1.3); skin.needsUpdate = true;
  for (const n of meshes) { // half the flat side of the cell, half a ball round the middle of the part. The wings stay flat
    const g = n.geometry, at = g.attributes.position, box = new T.Box3().setFromBufferAttribute(at), mid = box.getCenter(new T.Vector3()), half = box.getSize(new T.Vector3()).multiplyScalar(0.5).addScalar(0.01), a = new T.Vector3(), p = new T.Vector3(), c = new T.Vector3(), out = new Float32Array(at.count * 3), face = n.name.startsWith("Eyes"), wing = /^(Wing|Sail)/.test(n.name);
    for (let i = 0; i < at.count; i += 4) { // four corners make one side
      a.fromBufferAttribute(at, i); p.fromBufferAttribute(at, i + 1).sub(a); c.fromBufferAttribute(at, i + 2).sub(a); p.cross(c).normalize();
      for (let k = i; k < i + 4; k++) { c.fromBufferAttribute(at, k).sub(mid).divide(half); if (face) c.set(0, 0.4, -1); c.normalize().multiplyScalar(wing ? 0 : face ? 3 : 1.2).add(p).normalize().toArray(out, k * 3); }
    }
    g.setAttribute("normal", new T.BufferAttribute(out, 3)); geometries.add(g); n.castShadow = true; n.frustumCulled = false;
    if (/^(Belly|Throat|Sail)/.test(n.name)) { n.material = skin.clone(); n.material.emissive = new T.Color(0xff6a10); n.material.emissiveIntensity = 0; materials.add(n.material); glow.push([n.name, n.material]); }
  }
  skin.flatShading = false;
  holder.visible = false; root.add(holder);
  const clips = Object.fromEntries(model.animations.map((c) => [c.name, c.tracks.map((t) => { const cut = t.name.lastIndexOf("."); return { node: t.name.slice(0, cut), prop: t.name.slice(cut + 1), read: t.createInterpolant() }; })]));
  const flat = (color, opacity) => { const m = new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); materials.add(m); return m; }, edgeColor = flat(0xfff3c4, 1), fillColor = flat(0x4a0a3c, 0.5), marks = {};
  for (const [name, a] of [["Breath", BREATH], ["Tail", TAIL]]) { const [edge, fill] = warning(T, a); marks[name] = [new T.Mesh(edge, edgeColor), new T.Mesh(fill, fillColor), a]; geometries.add(edge); geometries.add(fill); marks[name].slice(0, 2).forEach((m, i) => { m.renderOrder = 2 - i; m.visible = false; m.name = "Warning" + name + (i ? "Fill" : "Line"); root.add(m); }); }

  const glowing = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide }), rays = new T.Mesh(rising(T, BREATH), glowing), ring = new T.Mesh(closing(T, TAIL), flat(0xffd76a, 1)), extra = [rays, ring];
  materials.add(glowing); rays.name = "WarningLight"; ring.name = "SweepRing"; for (const m of extra) { m.visible = false; m.renderOrder = 3; geometries.add(m.geometry); root.add(m); }

  let at = { x: 0, y: 0, z: 0, yaw: 0 }, act = null, last = null, links = [];
  const q = new T.Quaternion(), v = new T.Vector3(), num = (n, what) => { if (!Number.isFinite(n)) throw new TypeError(what + " must be a number"); return n; };
  const world = (x, y, z) => { const c = Math.cos(at.yaw), s = Math.sin(at.yaw); return [at.x + x * c + z * s, at.y + y, at.z - x * s + z * c]; }, round = (a, r, y) => world(-Math.sin(a) * r, y, -Math.cos(a) * r); // a: from his face, plus is to his left

  /** Which clip plays, and how far it is. */
  function now(act, tick) {
    let { name } = act, t = Math.max(0, tick - act.tick) * act.rate, c = facts.clips[name];
    if (!c.loop && t >= c.ticks) { if (!act.then) return { name, k: c.ticks, over: true }; t -= c.ticks; name = act.then; const from = act.then === facts.clips[act.name].next ? null : act.name; c = facts.clips[name]; return { name, k: t % c.ticks, turns: Math.floor(t / c.ticks), from, into: t }; }
    return { name, k: c.loop ? t % c.ticks : t, turns: c.loop ? Math.floor(t / c.ticks) : 0 };
  }
  const HELD = ["Stuck", "Hurt", "Healed", "Defeat", "Beaten"], held = (act, n) => !!act.goo && (HELD.includes(n.name) || (n.name === "Exit" && n.k <= 25)), low = (act, n) => (held(act, n) && ["Hurt", "Healed"].includes(n.name) ? facts.stuck.depth : 0); // Hurt and Healed are made for the floor: in the goo he stays as deep as in Stuck
  function pose({ name, k }, share) {
    for (const t of clips[name + (reducedMotion ? "Calm" : "")]) {
      const to = t.read.evaluate(k / HZ), p = joints[t.node][t.prop];
      if (share >= 1 || t.node.startsWith("Eyes")) p.fromArray(to); else if (t.prop === "quaternion") p.slerp(q.fromArray(to), share); else p.lerp(v.fromArray(to), share);
    }
  }
  const smoke = (seed, x, y, z, t, long, size, color, up = 0.9, wide = 0.3) => { if (t < 0 || t >= long) return; const f = t / long, a = rand(seed, 1, 1) * TAU, r = reducedMotion ? 0.4 : 1; fx.emit("Puff", x + Math.sin(a) * wide * f * r, y + up * f * r, z + Math.cos(a) * wide * f * r, size * (0.4 + 0.9 * step(0, 0.5, f)) * (1 - step(0.55, 1, f)), color, { turn: a }); };
  const dust = (n, r0, r1, t, seed, size = 0.9) => { for (let i = 0; i < n; i++) { const a = ((i + rand(seed, i, 0) * 0.6) / n) * TAU, f = 1 - (1 - Math.min(1, Math.max(0, t / 26))) ** 2, [x, y, z] = round(a, mix(r0, r1, f), 0.12); smoke(seed + i, x, y, z, t, 26, size, DUST, 0.35, 0.1); } };
  const dizzy = (t) => { joints.Head.localToWorld(v.set(0, 1.15, 0)); for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + (reducedMotion ? 0 : t * 0.11); fx.emit("Star", v.x + Math.sin(a) * 0.85, v.y + 0.12 * Math.sin(a * 2), v.z + Math.cos(a) * 0.85, 0.5, [0xffe05a, 0xffffff, 0xffb52e][i], { face: true, turn: 0.2 }); } };

  /** The mixture holds him: a thick band round his belly, and strings from the pool that become long and thin when he pulls. */
  const goo = () => {
    const pull = Math.min(1, Math.max(0, (joints.Body.position.y - 0.06) / 0.5)), pool = at.y + facts.mars.pool.surface, body = (a, r, y) => { joints.Body.localToWorld(v.set(-Math.sin(a) * 0.8 * r, y, -Math.cos(a) * 0.74 * r)); return [v.x, Math.max(v.y, pool), v.z]; };
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, p = body(a, 1, 0.16 + 0.1 * (i % 2)), q = body(a + TAU / 12, 1, 0.16 + 0.1 * ((i + 1) % 2)); fx.string("Blob", p, q, 1.25, GOO[0]); }
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + 0.3, foot = round(a, 1.45 + 0.35 * (i % 2), facts.mars.pool.surface), top = body(a, 1.04, 0.2), on = (f) => [mix(foot[0], top[0], f), mix(foot[1], top[1], f ** 1.5), mix(foot[2], top[2], f)], thin = mix(0.95, 0.42, pull);
      fx.emit("Blob", foot[0], foot[1], foot[2], 1.5, GOO[0], { flat: 0.45, turn: 0 }); fx.string("Blob", on(0), on(0.35), mix(1.1, 0.75, pull), GOO[0]); fx.string("Blob", on(0.3), on(0.75), thin, GOO[1]); fx.string("Blob", on(0.7), on(1), mix(1.05, 0.65, pull), GOO[0]);
    }
  };
  const effects = {
    Idle(k) { for (const s of [-1, 1]) if (k >= facts.cues.Idle.puff) { joints.Head.localToWorld(v.set(s * (0.34 + 0.012 * (k - facts.cues.Idle.puff)), 0.2, -1.42 - 0.012 * (k - facts.cues.Idle.puff))); smoke(s + 5, v.x, v.y, v.z, k - facts.cues.Idle.puff, 34, 0.4, 0xffffff, 0.15, 0.05); } },
    Stomp(k, turns) { for (const [t, s] of [[k, -1], [k - 28, 1]]) if (t >= 0 && t < 24 && (turns || s > 0)) for (const i of [0, 1, 2]) { const a = i * 2.1 + s, [x, y, z] = world(s * 0.55 + Math.sin(a) * 0.45, 0.1, -0.3 + Math.cos(a) * 0.45); smoke(i, x, y, z, t, 24, 0.6, DUST, 0.3, 0.2); } },
    Breath(k) {
      if (k >= 14 && k < 60) for (let i = 0; i < 6; i++) { const t0 = 14 + i * 7, s = i % 2 ? 1 : -1; if (k < t0) continue; joints.Head.localToWorld(v.set(s * 0.24, 0.4, -1.32)); smoke(i, v.x, v.y, v.z, k - t0, 24, 0.75, i > 3 ? 0xffd9a0 : 0xffffff, 1.1, 0.3); } // smoke, faster than the head: the kettle boils
      const crown = step(0, 30, k) * (1 - step(60, 72, k)); // a flame grows between his horns: the tell that all sides see
      if (crown > 0.02) { joints.Head.localToWorld(v.set(0, 1.0, 0.1)); for (let i = 0; i < 12; i++) { const f = reducedMotion ? i / 12 : (i / 12 + k / 26) % 1, a = i * 2.4; fx.emit("Blob", v.x + Math.sin(a) * 0.42 * crown * (1 - f), v.y + 1.5 * f * crown, v.z + Math.cos(a) * 0.42 * crown * (1 - f), 1.35 * crown * (1 - 0.75 * f), HOT[1 + Math.min(3, Math.floor(f * 4))], { turn: a }); } }
      const [s0, s1] = BREATH.strike, mouth = BREATH.mouth;
      for (let i = 0; i < (s1 - s0) * 2; i++) {
        const t = k - s0 - i / 2, r = (n) => rand(7, i, n); if (t < 0) break; if (t > BREATH.land + 20) continue;
        const a = (mix(...BREATH.sweep, i / 2 / (s1 - s0)) + (r(0) - 0.5) * 14) * RAD, far = mix(BREATH.inner + 0.5, BREATH.reach - 0.25, Math.sqrt(r(1))), f = Math.min(1, t / BREATH.land), lie = Math.max(0, t - BREATH.land), size = 0.55 + 0.75 * r(2), start = Math.hypot(mouth[0], mouth[2]) - 0.1;
        if (reducedMotion) { const [x, y, z] = round(a, far, 0.2); fx.emit("Blob", x, y, z, size * 1.3 * step(0, BREATH.land, t) * (1 - step(0, 20, lie)), HOT[2 + (i % 3)], { turn: r(3) * TAU }); continue; }
        const [x, y, z] = round(a, mix(start, far, f), mix(mouth[1], 0.18, f * f) + 0.25 * Math.sin(f * Math.PI) * (r(4) - 0.2)), hot = Math.min(4, Math.floor(f * 3.1 + r(5) * 1.2 + lie / 14));
        fx.emit("Blob", x, y + 0.14 * Math.abs(Math.sin(lie * 0.4 + i)) * (lie > 0), z, size * mix(0.55, 1.45, f) * (1 - step(4, 20, lie)), HOT[hot], { turn: r(3) * TAU + t * 0.2 });
      }
      const b = k - facts.cues.Breath.burp; if (b >= 0) { joints.Jaw.localToWorld(v.set(0, 0.18, -1.05)); smoke(3, v.x, v.y, v.z, b, 19, 1.1, 0xffffff, 0.5, 0.5); }
    },
    Tail(k) {
      const [a, b] = TAIL.strike;
      if (!reducedMotion) for (let i = 0; i < 12; i++) { const t0 = mix(a, b, i / 12), t = k - t0, [x, y, z] = round(Math.PI + ((t0 - a) / (b - a)) * TAU, TAIL.reach - 0.75, 0.2); smoke(i, x, y, z, t, 20, 1.15, DUST, 0.45, 0.35); }
      else if (k >= a && k < b + 10) { // the tail only swings to one side here. The ring and the dust show the whole circle of the hit
        ring.visible = true; ring.position.set(at.x, at.y + 0.03, at.z); ring.rotation.y = at.yaw; ring.geometry.setDrawRange(0, 12 * Math.min(32, Math.ceil(((k - a + 1) / (b - a)) * 32)));
        for (let i = 0; i < 18; i++) { const far = Math.abs(i - 8.5) / 9, t = k - mix(a, b, 1 - far), [x, y, z] = round((i - 8.5) / 9 * Math.PI, TAIL.reach - 0.4, 0.2); smoke(i, x, y, z, t, 24, 1.1, DUST, 0.45, 0.35); }
      }
      if (k >= facts.cues.Tail.dizzy && k < 100) dizzy(k);
    },
    Hurt(k) { if (k < 10) { joints.Body.localToWorld(v.set(0, 0.8, -1.1)); fx.emit("Star", v.x, v.y, v.z, 1.2 * (1 - k / 11), 0xffffff, { face: true, turn: 0.4 }); fx.emit("Star", v.x, v.y, v.z, 1.7 * (1 - k / 11), 0xffd23c, { face: true }); } },
    Healed(k) { for (let i = 0; i < 9; i++) { const t = k - 12 - i * 4; if (t < 0 || t > 40) continue; const a = i * 2.4, f = t / 40, [x, y, z] = round(a, 1.5, 0.4 + (reducedMotion ? 1.2 : 3.4 * f)); fx.emit("Heart", x, y, z, 0.62 * Math.min(1, t / 6) * (1 - step(0.65, 1, f)), GREEN[i % 2], { face: true, turn: Math.sin(t * 0.2 + i) * 0.2 }); } },
    Stuck(k, turns) { // steam, and drops of the mixture when it pulls him back
      goo();
      for (let i = 0; i < 4; i++) { const t = (k + turns * 100 + i * 25) % 100, a = i * 1.7 + 2, [x, y, z] = round(a, 2.0, 0.2); smoke(i, x, y, z, t / 2.2, 45, 0.6, i % 3 ? 0xffffff : 0xd8c8f4, 1.9, 0.4); }
      if (!reducedMotion) for (const t0 of [facts.cues.Stuck.splash, facts.cues.Stuck.splash2]) { const t = (k - t0 + 100) % 100; if (t < 26 && (turns || k >= t0)) for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU + t0, f = t / 26, [x, y, z] = round(a, 1.0 + 1.1 * f * (0.6 + rand(2, i, t0)), 0.15 + 5 * f * (1 - f) * (0.5 + 0.5 * rand(3, i, t0))); fx.emit("Blob", x, y, z, 0.62 * (1 - f * 0.5), GOO[i % 3], { turn: i }); } }
    },
    Defeat(k) { if (k < 30) dizzy(k); const t = k - facts.cues.Defeat.puff; if (t >= 0) { joints.Jaw.localToWorld(v.set(0, 0.22, -1.25 - t * 0.011)); if (t < 6) smoke(9, v.x, v.y, v.z, t * 3, 20, 0.7, 0xffffff, 0, 0); else if (t < 46) fx.emit("Puff", v.x, v.y + t * 0.012, v.z, 0.75 * (1 - step(34, 46, t)), 0xf2f2ff); } if (k >= 110 && !act.goo) dust(9, 1.2, 1.9, k - 110, 30, 1); },
    Exit(k) { if (k >= 20) dust(12, 0.9, 2.8, k - 20, 40, 1.2); },
    Return(k) { if (k >= 36) dust(14, 1.0, 3.2, k - 36, 60, 1.4); },
  };

  const kit = {
    root, facts,
    place(p) { at = { x: num(p?.x, "x"), z: num(p?.z, "z"), y: num(p.y ?? ground(p.x, p.z) ?? 0, "y"), yaw: num(p.yaw ?? 0, "yaw") }; },
    /** Starts a clip. The old pose goes over into it in 8 ticks. then: the loop after it. Without it: the one in dragon.json. */
    play(name, { tick, rate = 1, then } = {}) {
      num(tick, "tick"); const c = facts.clips[name], inGoo = !!act && held(act, now(act, tick)), next = then ?? (inGoo && ["Hurt", "Healed"].includes(name) ? "Stuck" : c?.next ?? null);
      if (!c || (next && !facts.clips[next]?.loop)) throw new Error(`no clip ${name}, or ${next} is not a loop`);
      if (!(rate > 0)) throw new RangeError("rate must be more than 0");
      if (name === act?.name && c.loop) { act = { ...act, tick: tick - Math.max(0, tick - act.tick) * act.rate / rate, rate }; return; } // the same loop at another speed: the feet go on from where they are
      last = act; act = { name, tick, rate, then: next, start: tick, goo: name === "Stuck" || (inGoo && (HELD.includes(name) || name === "Exit")) }; // hit, healed or beaten in the pool: the mixture still holds him, until he jumps out or the game plays a clip in which he is free
    },
    /** Hearts fly from the tree to his chest. Returns the tick on which the first one arrives. */
    heal({ tick, from, hearts = 4 }) { num(tick, "tick"); for (const k of ["x", "y", "z"]) num(from?.[k], k); if (links.length > 2) links.shift(); links.push({ tick, from: { x: from.x, y: from.y, z: from.z }, hearts: Math.min(6, Math.max(1, hearts)) }); return tick + HEAL.travel; },
    /** The place of a socket or of the mouth now, in the world. Call it after sample. */
    socket(name) { const p = { chest: ["Body", 0, 0.75, -0.8], head: ["Head", 0, 1.0, -0.16], nose: ["Head", 0, 0.36, -1.3], mouth: ["Jaw", 0, 0.08, -0.96] }[name]; if (!p) throw new Error("no socket " + name); holder.updateMatrixWorld(true); joints[p[0]].localToWorld(v.set(p[1], p[2], p[3])); return { x: v.x, y: v.y, z: v.z }; },
    view(camera) { fx.view(camera); },
    sample(tick) {
      fx.begin(); for (const m of [...Object.values(marks).flatMap((m) => m.slice(0, 2)), ...extra]) m.visible = false;
      const n = act && now(act, tick); holder.visible = !!act && !n.over;
      if (holder.visible) {
        holder.position.set(at.x, at.y, at.z); holder.rotation.y = at.yaw;
        const age = tick - act.start, share = (age + 1) / BLEND;
        let deep = low(act, n);
        if (last && share < 1) { const was = now(last, act.start); if (!was.over) { pose(was, 1); deep = mix(low(last, was), deep, share); } pose(n, was.over ? 1 : share); }
        else if (n.from && (n.into + 1) / BLEND < 1) { const f = (n.into + 1) / BLEND, was = { name: n.from, k: facts.clips[n.from].ticks }; pose(was, 1); pose(n, f); deep = mix(low(act, was), deep, f); } // not the usual loop after this clip: go over into it
        else pose(n, 1);
        holder.position.y -= deep;
        for (const m of meshes) if (m.name.startsWith("Eyes")) m.visible = m.scale.x > TINY;
        const light = joints.Fire.scale; for (const [name, m] of glow) m.emissiveIntensity = name === "Throat" ? light.z : name === "Belly" ? light.x * 1.1 : light.x * 0.32;
        root.updateMatrixWorld(true);
        const mark = marks[n.name];
        if (mark) { const [edge, fill, a] = mark, [t0, t1] = a.tell, end = n.name === "Breath" ? a.strike[1] + a.land : a.strike[1]; if (n.k >= t0 && n.k <= end + (n.name === "Breath" ? 18 : 0)) { // the fire falls for `land` ticks more. After fireAt() ends only the line stays, until the last flame is out
          const f = Math.min(1, (n.k - t0) / (t1 - t0)); for (const m of [edge, fill, ...(n.name === "Breath" ? [rays] : [])]) { m.visible = m === edge || n.k <= end; m.position.set(at.x, at.y + 0.02, at.z); m.rotation.y = at.yaw; } edge.scale.setScalar(1); fill.scale.set(a.reach * Math.max(0.02, f), 1, a.reach * Math.max(0.02, f)); rays.scale.set(1, 0.4 + 2 * f * (1 - 0.5 * step(t1, t1 + 12, n.k)), 1); glowing.opacity = 0.4 + 0.55 * f; } }
        effects[n.name]?.(n.k, n.turns); if (n.name !== "Stuck" && held(act, n)) goo();
      }
      for (const l of links) { // a dotted green line, and hearts that run along it
        const t = tick - l.tick, end = HEAL.travel + (l.hearts - 1) * HEAL.every; if (t < 0 || t > end || !holder.visible) continue;
        const to = kit.socket("chest"), high = 1.1, on = (f) => [mix(l.from.x, to.x, f), mix(l.from.y, to.y, f) + high * 4 * f * (1 - f), mix(l.from.z, to.z, f)], seen = step(0, HEAL.travel, t), gone = step(end - 14, end, t);
        for (let i = 1; i < 16; i++) { const f = i / 16; if (f > seen || f < gone) continue; fx.emit("Blob", ...on(f), 0.3, GREEN[1], { turn: i }); }
        for (let i = 0; i < l.hearts; i++) { const f = (t - i * HEAL.every) / HEAL.travel; if (f > 0 && f < 1) fx.emit("Heart", ...on(f), 0.95, GREEN[0], { face: true }); }
      }
      fx.end();
    },
    read() { return { act: act && { ...act, ...at }, links: links.length }; },
    clear() { act = last = null; links = []; at = { x: 0, y: 0, z: 0, yaw: 0 }; holder.visible = false; for (const m of [...Object.values(marks).flatMap((m) => m.slice(0, 2)), ...extra]) m.visible = false; fx.begin(); fx.end(); },
    dispose() { kit.clear(); root.removeFromParent(); fx.dispose(); for (const x of [...geometries, ...materials]) x.dispose(); },
  };
  return kit;
}

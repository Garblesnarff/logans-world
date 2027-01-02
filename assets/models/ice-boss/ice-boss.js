// The ice boss: a proud rival that spins like a top on one skate, makes the floor icy, whirls a hero round, and loses like a top does. For Three.js.
// Pass Three and GLTFLoader in, so this folder needs no packages of its own.
//
//   const kit = await createIceBoss(T, GLTFLoader, { reducedMotion });
//   scene.add(kit.root);                                  // at 0, 0, 0
//   kit.place({ x, y, z, yaw });                          // the game moves it. yaw 0: it looks along -Z
//   kit.play("Freeze", { tick });                         // Idle Glide TurnL TurnR Freeze Twirl Slide Hurt Healed Stuck Defeat Beaten Exit Return
//   const hit = kit.heal({ tick, from: { x, y, z } });    // green hearts fly from the tree. Play "Healed" on tick hit
//   kit.daze({ tick, x, z });                             // stars over a hero who was spun
//   kit.view(camera); kit.sample(tick);                   // once per drawn frame
//
// The ice on the floor is ice-floor.js. It reads no clock and decides nothing: the game says who is caught, healed and who wins. The same calls and the same tick give the same picture.
import facts from "./ice-boss.json" with { type: "json" };
import { createFx, mix, rand, step, TAU } from "./fx.js";
export { facts };
const HZ = facts.ticksPerSecond, BLEND = 8, MOST = 256, TINY = 0.002, { Freeze: FREEZE, Twirl: TWIRL, Slide: SLIDE } = facts.attacks, HEAL = facts.heal, SPIN = TWIRL.spin, HOLD = TWIRL.hold, DAZE = facts.daze.ticks;
const GREEN = [0x6ff06a, 0xb6ff8a], GOO = [0x8b3fc4, 0xb068ea, 0x7030a8], FROST = [0xffffff, 0xd6f3ff, 0xa4dcff], LINE = 0xffffff, FIELD = 0x1a1a72;

/** How much of a turn is done, k ticks after the start of TurnL or TurnR: 0 to 1. The game adds it to its yaw. */
export const turnAt = (k) => step(facts.turn.from, facts.turn.to, k);
/** How much of its way over the floor is done, k ticks after the start of Slide: 0 to 1. The whole way is attacks.Slide.length. */
export const slideAt = (k) => { const f = Math.min(1, Math.max(0, (k - SLIDE.strike[0]) / (SLIDE.strike[1] - SLIDE.strike[0]))); return 1 - (1 - f) ** 1.8; };
/** How far the Twirl has turned it, k ticks after the start, in degrees. Plus is to its left. */
export const spinAt = (k) => SPIN.degrees * step(SPIN.from, SPIN.to, k);
/**
 * Where a caught hero is, k ticks after the start of Twirl, from the boss and before its yaw: { x, y, z, yaw }, or null. angle: where the hero was caught, in degrees round -Z, plus is to its left.
 * The hero looks at the boss and comes out on the side on which it came in. reducedMotion: up and down, but not round.
 */
export function holdAt(k, { angle = 0, reducedMotion = false } = {}) {
  if (k < HOLD.from || k > HOLD.to) return null;
  const f = (k - HOLD.from) / (HOLD.to - HOLD.from), whole = spinAt(HOLD.to) - spinAt(HOLD.from), round = Math.round(whole / 360) * 360, a = ((angle + (reducedMotion ? 0 : ((spinAt(k) - spinAt(HOLD.from)) / whole) * round)) * Math.PI) / 180;
  return { x: -Math.sin(a) * HOLD.radius, y: HOLD.height * step(0, 0.2, f) * (1 - step(0.8, 1, f)), z: -Math.cos(a) * HOLD.radius, yaw: a + Math.PI };
}

/** The marks on the floor: a field that fills up, a line round it with a sign in it, and light that rises from the line. A sign for each attack: a snowflake, arrows that go round, arrows that go ahead. */
function marks(T, a) {
  const lane = a.shape === "lane", R = a.reach, flat = (list) => new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(list, 3)), line = 0.14;
  const edge = [], sign = [], fill = [], wall = [], color = [], four = (to, p, q, r, s) => to.push(...[p, q, r, p, r, s].flatMap(([x, z]) => [x, 0, z])), on = (r, b) => [-Math.sin(b) * r, -Math.cos(b) * r];
  const bar = ([x0, z0], [x1, z1], w, to = sign) => { const l = Math.hypot(x1 - x0, z1 - z0), nx = (-(z1 - z0) / l) * w / 2, nz = ((x1 - x0) / l) * w / 2; four(to, [x0 + nx, z0 + nz], [x1 + nx, z1 + nz], [x1 - nx, z1 - nz], [x0 - nx, z0 - nz]); };
  const way = lane ? [[-a.width / 2, 0], [-a.width / 2, -a.length], [a.width / 2, -a.length], [a.width / 2, 0], [-a.width / 2, 0]] : Array.from({ length: 65 }, (_, i) => on(R - line / 2, (i / 64) * TAU));
  for (let i = 0; i + 1 < way.length; i++) {
    bar(way[i], way[i + 1], line, edge); const [p, q] = [way[i], way[i + 1]];
    for (const [lo, hi] of [[0, 0.25], [0.25, 1]]) for (const [[x, z], y] of [[p, lo], [q, lo], [q, hi], [p, lo], [q, hi], [p, hi]]) { wall.push(x, y, z); color.push(mix(0.9, 0.35, y), mix(1, 0.7, y), 1, y === 0 ? 0.9 : y < 0.5 ? 0.3 : 0); }
  }
  if (lane) { four(fill, [-a.width / 2, 0], [a.width / 2, 0], [a.width / 2, -1], [-a.width / 2, -1]); for (let i = 0; i < 4; i++) { const z = -2.2 - i * 1.35; for (const s of [-1, 1]) bar([s * 0.95, z + 0.7], [s * -0.07, z - 0.1], 0.26); } }
  else {
    for (let i = 0; i < 48; i++) fill.push(0, 0, 0, ...[i, i + 1].flatMap((k) => { const [x, z] = on(1, (k / 48) * TAU); return [x, 0, z]; }));
    if (a === FREEZE) for (let k = 0; k < 6; k++) { const b = (k / 6) * TAU; bar(on(0.3, b), on(R * 0.86, b), 0.17); for (const s of [-1, 1]) for (const r of [0.5, 0.72]) { const [x, z] = on(R * r, b), [dx, dz] = on(R * 0.17, b + s * 0.95); bar([x, z], [x + dx, z + dz], 0.15); } }
    else for (let k = 0; k < 3; k++) { const b = (k / 3) * TAU, r = R * 0.74; for (let i = 0; i < 10; i++) bar(on(r, b + i * 0.13), on(r, b + (i + 1) * 0.13 + 0.01), 0.2); const tip = on(r, b + 1.62); for (const s of [-1, 1]) bar(on(r + s * 0.42, b + 1.24), tip, 0.2); }
  }
  return { edge: flat(edge), sign: flat(sign), fill: flat(fill), wall: flat(wall).setAttribute("color", new T.Float32BufferAttribute(color, 4)) };
}

export async function createIceBoss(T, GLTFLoader, { reducedMotion = false, ground = () => null } = {}) {
  const root = new T.Group(), geometries = new Set(), materials = new Set(); root.name = "ice-boss-kit";
  const [model, fx] = await Promise.all([new GLTFLoader().loadAsync(new URL("./ice-boss.glb", import.meta.url).href), createFx(T, GLTFLoader, root, { Blob: 130, Puff: 60, Star: 20, Heart: 30, Flake: 60, Crystal: 26 })]);
  const holder = model.scene, joints = {}, glow = [], meshes = [];
  holder.traverse((n) => { joints[n.name] = n; if (n.isMesh) meshes.push(n); });
  const skin = meshes[0].material; materials.add(skin); skin.color.setScalar(1.22); skin.needsUpdate = true;
  for (const n of meshes) { // half the flat side of the cell, half a ball round the middle of the part. Ice keeps its hard sides
    const g = n.geometry, at = g.attributes.position, box = new T.Box3().setFromBufferAttribute(at), mid = box.getCenter(new T.Vector3()), half = box.getSize(new T.Vector3()).multiplyScalar(0.5).addScalar(0.01), a = new T.Vector3(), p = new T.Vector3(), c = new T.Vector3(), out = new Float32Array(at.count * 3), face = n.name.startsWith("Eyes"), hard = /^(Body|Skirt|Crown|Arm|Tail)/.test(n.name);
    for (let i = 0; i < at.count; i += 4) { // four corners make one side
      a.fromBufferAttribute(at, i); p.fromBufferAttribute(at, i + 1).sub(a); c.fromBufferAttribute(at, i + 2).sub(a); p.cross(c).normalize();
      for (let k = i; k < i + 4; k++) { c.fromBufferAttribute(at, k).sub(mid).divide(half); if (face) c.set(0, 0.4, -1); c.normalize().multiplyScalar(hard ? 0 : face ? 3 : 1.2).add(p).normalize().toArray(out, k * 3); }
    }
    g.setAttribute("normal", new T.BufferAttribute(out, 3)); geometries.add(g); n.castShadow = true; n.frustumCulled = false;
    if (/^(Body|Skirt|Crown|Arm)/.test(n.name)) { n.material = skin.clone(); n.material.emissive = new T.Color(0x38a0ff); n.material.emissiveIntensity = 0; materials.add(n.material); glow.push(n.material); }
  }
  skin.flatShading = false;
  holder.visible = false; root.add(holder);
  const clips = Object.fromEntries(model.animations.map((c) => [c.name, c.tracks.map((t) => { const cut = t.name.lastIndexOf("."); return { node: t.name.slice(0, cut), prop: t.name.slice(cut + 1), read: t.createInterpolant() }; })]));
  const paint = (color, opacity, more = {}) => { const m = new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...more }); materials.add(m); return m; }, lineColor = paint(LINE, 1), signColor = paint(0xbdeaff, 0.95), fillColor = paint(FIELD, 0.55), light = paint(0xffffff, 1, { vertexColors: true }), signs = {};
  for (const [name, a] of Object.entries({ Freeze: FREEZE, Twirl: TWIRL, Slide: SLIDE })) { const g = marks(T, a), one = {}; for (const [n, m] of [["fill", fillColor], ["sign", signColor], ["edge", lineColor], ["wall", light]]) { const x = (one[n] = new T.Mesh(g[n], m)); x.name = `Warning${name}-${n}`; x.visible = false; x.renderOrder = { fill: 1, sign: 2, edge: 2, wall: 3 }[n]; geometries.add(g[n]); root.add(x); } signs[name] = { ...one, a }; }
  const hide = () => { for (const s of Object.values(signs)) for (const n of ["fill", "sign", "edge", "wall"]) s[n].visible = false; };

  let at = { x: 0, y: 0, z: 0, yaw: 0 }, acts = [], links = [], dazed = [];
  const q = new T.Quaternion(), v = new T.Vector3(), w = new T.Vector3(), num = (n, what) => { if (!Number.isFinite(n)) throw new TypeError(what + " must be a number"); return n; };
  const world = (x, y, z) => { const c = Math.cos(at.yaw), s = Math.sin(at.yaw); return [at.x + x * c + z * s, at.y + y, at.z - x * s + z * c]; }, round = (a, r, y) => world(-Math.sin(a) * r, y, -Math.cos(a) * r); // a: from its face, plus is to its left
  const shared = reducedMotion ? 0.35 : 1;

  /** The list keeps the newest MOST entries: a speed that changes on each tick adds one each time. */
  const trim = () => { while (acts.length > MOST) { acts.shift(); for (const a of acts) a.from = Math.max(-1, a.from - 1); } };
  /** Which clip plays, and how far it is. */
  function now(act, tick) {
    let { name } = act, t = Math.max(0, tick - act.tick) * act.rate, c = facts.clips[name];
    if (!c.loop && t >= c.ticks) { if (!act.then) return { name, k: c.ticks, over: true }; t -= c.ticks; name = act.then; const from = act.then === facts.clips[act.name].next ? null : act.name; c = facts.clips[name]; return { name, k: t % c.ticks, turns: Math.floor(t / c.ticks), from, into: t }; }
    return { name, k: c.loop ? t % c.ticks : t, turns: c.loop ? Math.floor(t / c.ticks) : 0 };
  }
  const HELD = ["Stuck", "Hurt", "Healed", "Defeat", "Beaten"], held = (act, n) => !!act.goo && (HELD.includes(n.name) || (n.name === "Exit" && n.k <= 40)), low = (act, n) => (held(act, n) && ["Hurt", "Healed", "Defeat", "Beaten"].includes(n.name) ? facts.stuck.depth : 0); // Hurt and Healed are made for the floor: in the goo it stays as deep as in Stuck
  function pose({ name, k }, share) {
    for (const t of clips[name + (reducedMotion ? "Calm" : "")]) {
      const to = t.read.evaluate(k / HZ), p = joints[t.node][t.prop];
      if (share >= 1 || t.node.startsWith("Eyes")) p.fromArray(to); else if (t.prop === "quaternion") p.slerp(q.fromArray(to), share); else p.lerp(v.fromArray(to), share);
    }
  }
  /** The picture of clip i of the list on a tick, and how deep it stands. A new clip starts from what was to see when it began, also in the middle of another change. */
  function show(i, tick) {
    const act = acts[i], n = now(act, tick), share = (tick - act.born + 1) / BLEND, deep = low(act, n);
    if (act.from >= 0 && share < 1 && !now(acts[act.from], act.born).over) { const was = show(act.from, act.born); pose(n, Math.max(0, share)); return mix(was, deep, Math.max(0, share)); }
    if (n.from && (n.into + 1) / BLEND < 1) { const f = (n.into + 1) / BLEND, was = { name: n.from, k: facts.clips[n.from].ticks }; pose(was, 1); pose(n, f); return mix(low(act, was), deep, f); } // not the usual loop after this clip: go over into it
    pose(n, 1); return deep;
  }
  const snow = (seed, x, y, z, t, long, size, color, up = 0.9, wide = 0.3) => { if (t < 0 || t >= long) return; const f = t / long, a = rand(seed, 1, 1) * TAU, r = reducedMotion ? 0.4 : 1; fx.emit("Puff", x + Math.sin(a) * wide * f * r, y + up * f * r, z + Math.cos(a) * wide * f * r, size * (0.4 + 0.9 * step(0, 0.5, f)) * (1 - step(0.55, 1, f)), color, { turn: a }); };
  const ring = (n, r0, r1, t, seed, size = 0.9, long = 28) => { for (let i = 0; i < n; i++) { const a = ((i + rand(seed, i, 0) * 0.6) / n) * TAU, f = 1 - (1 - Math.min(1, Math.max(0, t / long))) ** 2, [x, y, z] = round(a, mix(r0, r1, f), 0.15); snow(seed + i, x, y, z, t, long, size, FROST[i % 2], 0.5, 0.15); } };
  const stars = (x, y, z, t, wide = 0.85, size = 0.5) => { for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + (reducedMotion ? 0 : t * 0.11); fx.emit("Star", x + Math.sin(a) * wide, y + 0.12 * Math.sin(a * 2), z + Math.cos(a) * wide, size, [0xffe05a, 0xffffff, 0xffb52e][i], { face: true, turn: 0.2 }); } };
  const dizzy = (t) => { joints.Crown.localToWorld(v.set(0, 0.55, 0)); stars(v.x, v.y, v.z, t, 1.15, 0.6); };
  const splinters = (x, y, z, t, n, seed, speed = 1) => { if (t < 0 || t > 26) return; for (let i = 0; i < n; i++) { const a = (i / n) * TAU + rand(seed, i, 0), s = (1.1 + 1.6 * rand(seed, i, 1)) * speed, f = t / 26; fx.emit("Crystal", x + Math.sin(a) * s * f * 1.6, Math.max(at.y + 0.1, y + (2.6 + 2 * rand(seed, i, 2)) * speed * f - 4.4 * f * f), z + Math.cos(a) * s * f * 1.6, (0.5 + 0.4 * rand(seed, i, 3)) * (1 - step(0.7, 1, f)), FROST[i % 3], { turn: a + (reducedMotion ? 0 : t * 0.25) }); } };

  /** The mixture holds it: a thick band round its point, and strings from the pool that become long and thin when it pulls. They wind round it when it drills. */
  const goo = () => {
    const pull = Math.min(1, Math.max(0, (joints.Figure.position.y + 0.55) / 0.5)), pool = at.y + facts.grotto.crack.surface, wind = Math.min(1.1, Math.max(-1.1, 2 * Math.atan2(joints.Figure.quaternion.y, joints.Figure.quaternion.w) * 0.4)), body = (a, r, y) => { joints.Body.localToWorld(v.set(0, y, 0)); const [x, , z] = round(a, r, 0); return [v.x + x - at.x, Math.max(v.y, pool), v.z + z - at.z]; };
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; fx.string("Blob", body(a, 0.56, 0.86 + 0.08 * (i % 2)), body(a + TAU / 12, 0.56, 0.86 + 0.08 * ((i + 1) % 2)), 1.0, GOO[0]); }
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + 0.3, foot = round(a, 0.95 + 0.25 * (i % 2), facts.grotto.crack.surface), top = body(a + wind, 0.56, 0.9), on = (f) => [mix(foot[0], top[0], f), mix(foot[1], top[1], f ** 1.4), mix(foot[2], top[2], f)], thin = mix(0.85, 0.4, pull);
      fx.emit("Blob", foot[0], foot[1], foot[2], 1.25, GOO[0], { flat: 0.45, turn: 0 }); fx.string("Blob", on(0), on(0.35), mix(0.95, 0.7, pull), GOO[0]); fx.string("Blob", on(0.3), on(0.75), thin, GOO[1]); fx.string("Blob", on(0.7), on(1), mix(0.9, 0.6, pull), GOO[0]);
    }
  };
  /** The crystal between its mittens. size 1: the whole crystal. */
  const crystal = (size, t) => { joints.HandL.getWorldPosition(v); joints.HandR.getWorldPosition(w); v.add(w).multiplyScalar(0.5); fx.emit("Crystal", v.x, v.y + 0.35 + 0.25 * size, v.z, 2.5 * size, 0xffffff, { turn: reducedMotion ? 0 : t * 0.06, upright: true }); return v; };
  const effects = {
    Glide(k, turns) { if (!reducedMotion) for (let i = 0; i < 6; i++) { const t0 = i * 12, t = (k - t0 + 72) % 72; if (t < 22 && (turns || k >= t0)) { const s = t0 < 36 ? 1 : -1, [x, y, z] = world(s * (0.25 + 0.02 * t), 0.08, 0.5 + 0.04 * t); snow(i, x, y, z, t, 22, 0.55, FROST[i % 2], 0.35, 0.2); } } },
    TurnL(k) { ring(7, 0.3, 1.1, k - 27, 5, 0.6, 9); }, TurnR(k) { ring(7, 0.3, 1.1, k - 27, 5, 0.6, 9); },
    Freeze(k) {
      const C = facts.cues.Freeze;
      if (k >= C.crystal && k < C.slam) { const size = step(C.crystal, 44, k), c = crystal(size, k), [cx, cy, cz] = [c.x, c.y + 0.5, c.z]; if (k < C.jump) for (let i = 0; i < 18; i++) { const long = 24, t = reducedMotion ? 8 : (k + i * 7) % long, f = 1 - t / long, a = i * 2.4 + (reducedMotion ? 0 : f * 2), r = 0.7 + 2.3 * f; fx.emit("Flake", cx + Math.sin(a) * r, cy - 1.4 * f + 0.6 * Math.sin(i), cz + Math.cos(a) * r, 0.6 * Math.min(1, t / 5), FROST[i % 2], { face: true, turn: f * 3 }); } }
      const t = k - C.slam; if (t >= 0) { const [x, y, z] = world(0, 0.5, -0.6); splinters(x, y, z, t, 16, 3, 1.25); ring(18, 0.8, FREEZE.reach - 0.4, t, 21, 1.15, 30); }
    },
    Twirl(k) {
      const [a, b] = TWIRL.strike, C = facts.cues.Twirl, whirl = step(a, a + 8, k) * (1 - step(C.letGo, C.letGo + 14, k)), turn = (spinAt(k) * Math.PI) / 180;
      if (k < a) for (let i = 0; i < 8; i++) { const f = step(4 + i * 3, 20 + i * 3, k), e = (i / 8) * TAU - (reducedMotion ? 0 : 0.03 * k), [x, y, z] = round(e, mix(TWIRL.reach, 1.7, f), 0.3 + 1.4 * f); fx.emit("Flake", x, y, z, 0.75 * f, FROST[i % 2], { face: true, turn: k * 0.05 }); } // snow gathers round it
      if (whirl > 0) { // three arms of snow reach to the line. Reduced motion: whole rings that stand still
        if (reducedMotion) for (const [n, r, y] of [[24, TWIRL.reach - 0.2, 0.3], [18, 2.2, 1.0]]) for (let i = 0; i < n; i++) fx.emit("Flake", ...round((i / n) * TAU, r, y), 0.75 * whirl, FROST[i % 2], { face: true });
        else for (let j = 0; j < 3; j++) for (let i = 0; i < 16; i++) { const f = i / 15, e = turn + (j / 3) * TAU - f * 1.9, [x, y, z] = round(e, mix(1.3, TWIRL.reach - 0.2, f), 0.35 + 1.3 * (1 - f) + 0.15 * Math.sin(i * 2 + j)); fx.emit(i % 3 ? "Blob" : "Puff", x, y, z, mix(0.45, 0.95, f) * whirl, FROST[(i + j) % 3], { turn: e }); }
      }
      if (k >= C.dizzy && k < 182) dizzy(k);
    },
    Slide(k, turns, act) {
      const [a, b] = SLIDE.strike; if (k >= 16 && k < a) for (let i = 0; i < 5; i++) { const t = (k * 1.4 + i * 5) % 25, [x, y, z] = world((i - 2) * 0.2, 0.1, 0.4 + t * 0.05); snow(i, x, y, z, t, 25, 0.6, FROST[i % 2], 0.4, 0.2); } // it scrapes with its blade
      if (k >= a && k < b + 20) for (let i = 0; i < 14; i++) { const t0 = mix(a, b, i / 14), t = k - t0, back = act.metres * (slideAt(k) - slideAt(t0)), s = i % 2 ? 1 : -1, [x, y, z] = world(s * (0.3 + 0.03 * Math.max(0, t)) * 1.1, 0.1, back + 0.3); snow(i, x, y, z, t, 26, 1.0, FROST[i % 2], 0.6, 0.3); }
      if (k >= b) for (let i = 0; i < 16; i++) { const t = k - b - (i % 4) * 2, f = Math.max(0, t) / 26, e = (i / 15 - 0.5) * 1.9, [x, y, z] = round(e, 0.7 + 2.0 * f * shared, 0.15 + 3.4 * f * (1 - f)); snow(40 + i, x, y, z, t, 26, 1.1, FROST[i % 2], 0, 0); }
    },
    Hurt(k) { joints.Chest.localToWorld(v.set(0, 0.5, -0.6)); const { x, y, z } = v; if (k < 10) { fx.emit("Star", x, y, z, 1.2 * (1 - k / 11), 0xffffff, { face: true, turn: 0.4 }); fx.emit("Star", x, y, z, 1.7 * (1 - k / 11), 0x7fd6ff, { face: true }); } splinters(x, y, z, k, 7, 9, 0.8); },
    Healed(k) { for (let i = 0; i < 9; i++) { const t = k - 12 - i * 4; if (t < 0 || t > 40) continue; const a = 0.7 + ((i * 2.4) % TAU) * 0.77, f = t / 40, [x, y, z] = round(a, 1.9, 0.6 + (reducedMotion ? 1.2 : 3.2 * f)); fx.emit("Heart", x, y, z, 0.62 * Math.min(1, t / 6) * (1 - step(0.65, 1, f)), GREEN[i % 2], { face: true, turn: Math.sin(t * 0.2 + i) * 0.2 }); } ring(10, 0.4, 1.6, k - 54, 70, 0.8, 24); },
    Stuck(k, turns) {
      goo(); for (let i = 0; i < 4; i++) { const t = (k + turns * 100 + i * 25) % 100, a = i * 1.7 + 2, [x, y, z] = round(a, 1.3, 0.2); snow(i, x, y, z, t / 2.2, 45, 0.55, i % 3 ? 0xffffff : 0xd8c8f4, 1.9, 0.4); }
      if (!reducedMotion) for (const t0 of [facts.cues.Stuck.splash, facts.cues.Stuck.splash2]) { const t = (k - t0 + 100) % 100; if (t < 26 && (turns || k >= t0)) for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU + t0, f = t / 26, [x, y, z] = round(a, 0.8 + 1.0 * f * (0.6 + rand(2, i, t0)), 0.15 + 5 * f * (1 - f) * (0.5 + 0.5 * rand(3, i, t0))); fx.emit("Blob", x, y, z, 0.58 * (1 - f * 0.5), GOO[i % 3], { turn: i }); } }
    },
    Defeat(k, turns, act) { if (k > 24 && k < 100) dizzy(k); const t = k - facts.cues.Defeat.fall; if (t >= 0 && !act.goo) ring(14, 1.2, 2.6, t, 30, 1.1); splinters(...round(Math.PI, 1.3, 0.3), t, 8, 12, 0.7); },
    Exit(k) { for (let i = 0; i < 26; i++) { const t = k - 14 - i * 2; if (t < 0 || t > 40) continue; const f = t / 40, a = i * 2.4 + (reducedMotion ? 0 : t * 0.16), [x, y, z] = round(a, 1.5 * (1 - 0.5 * f), 0.3 + 3.2 * f * (reducedMotion ? 0.5 : 1)); fx.emit(i % 2 ? "Flake" : "Puff", x, y, z, 0.95 * Math.min(1, t / 6) * (1 - step(0.6, 1, f)), FROST[i % 3], { face: i % 2 === 1, turn: a }); } },
    Return(k) { const t = k - facts.cues.Return.land; if (t >= 0) { ring(16, 0.6, 3.0, t, 60, 1.3); splinters(...world(0, 0.2, 0), t, 12, 61); } },
  };
  const kit = {
    root, facts,
    place(p) { at = { x: num(p?.x, "x"), z: num(p?.z, "z"), y: num(p.y ?? ground(p.x, p.z) ?? 0, "y"), yaw: num(p.yaw ?? 0, "yaw") }; },
    /** Starts a clip. metres: for Slide, a shorter way, when a wall or the lava is near. The old pose goes over into it in 8 ticks. then: the loop after it. Without it: the one in ice-boss.json. */
    play(name, { tick, rate = 1, then, metres = SLIDE.length } = {}) {
      num(tick, "tick"); const act = acts.findLast((a) => a.start <= tick), c = facts.clips[name], inGoo = !!act && held(act, now(act, tick)), next = then ?? (inGoo && ["Hurt", "Healed"].includes(name) ? "Stuck" : c?.next ?? null);
      if (!c || (next && !facts.clips[next]?.loop)) throw new Error(`no clip ${name}, or ${next} is not a loop`);
      if (!(metres > 0 && metres <= SLIDE.length)) throw new RangeError("metres must be more than 0 and at most " + SLIDE.length);
      if (!(rate > 0)) throw new RangeError("rate must be more than 0");
      while (acts.length && acts.at(-1).start > tick) acts.pop(); // the newest call wins: clips that start later are gone. All others stay until clear()
      if (name === act?.name && c.loop) { if (rate !== act.rate) acts.push({ ...act, start: tick, tick: tick - Math.max(0, tick - act.tick) * act.rate / rate, rate }); trim(); return; } // the same loop at another speed: the stroke goes on from where it is
      acts.push({ name, tick, rate, metres, then: next, start: tick, born: tick, from: acts.length - 1, goo: name === "Stuck" || (inGoo && (HELD.includes(name) || name === "Exit")) }); trim(); // hit, healed or beaten in the mixture: it still holds the boss, until Exit or a clip in which it is free
    },
    /** Hearts fly from the tree to its chest. Returns the tick on which the first one arrives. */
    heal({ tick, from, hearts = 4 }) { num(tick, "tick"); for (const k of ["x", "y", "z"]) num(from?.[k], k); if (links.length > 2) links.shift(); links.push({ tick, from: { x: from.x, y: from.y, z: from.z }, hearts: Math.min(6, Math.max(1, hearts)) }); return tick + HEAL.travel; },
    /** Stars over a hero for daze.ticks. y: the floor under the hero. */
    daze({ tick, x, z, y = 0 }) { for (const [k, n] of Object.entries({ tick, x, y, z })) num(n, k); if (dazed.length > 3) dazed.shift(); dazed.push({ tick, x, y, z }); },
    /** The place of a socket now, in the world. Call it after sample. */
    socket(name) { const p = { chest: ["Chest", 0, 0.48, -0.4], head: ["Crown", 0.16, 1.36, 0], nose: ["Head", 0, 0.24, -0.56] }[name]; if (!p) throw new Error("no socket " + name); holder.updateMatrixWorld(true); joints[p[0]].localToWorld(v.set(p[1], p[2], p[3])); return { x: v.x, y: v.y, z: v.z }; },
    view(camera) { fx.view(camera); },
    sample(tick) {
      fx.begin(); hide();
      const i = acts.findLastIndex((a) => a.start <= tick), act = acts[i] ?? null, n = act && now(act, tick); holder.visible = !!act && !n.over;
      if (holder.visible) {
        holder.position.set(at.x, at.y, at.z); holder.rotation.y = at.yaw;
        holder.position.y -= show(i, tick);
        for (const m of meshes) if (m.name.startsWith("Eyes")) m.visible = m.scale.x > TINY;
        const bright = joints.Frost.scale.x; for (const m of glow) m.emissiveIntensity = 0.13 + 0.45 * bright * (n.name === "Freeze" && !reducedMotion && n.k < 60 ? 0.75 + 0.25 * Math.sin(n.k * 0.5) : 1);
        root.updateMatrixWorld(true);
        const mark = signs[n.name];
        if (mark) { const { a } = mark, [t0, t1] = a.tell, end = a.strike[1]; if (n.k >= t0 && n.k <= end) { // the whole shape stays until the strike is over
          const f = Math.min(1, (n.k - t0) / (t1 - t0)), lane = a.shape === "lane", long = act.metres / SLIDE.length, back = lane ? act.metres * slideAt(n.k) : 0, [x, , z] = world(0, 0, back); // the lane stays where it was while the boss moves over it
          for (const m of ["fill", "sign", "edge", "wall"]) { mark[m].visible = true; mark[m].position.set(x, at.y + 0.04, z); mark[m].rotation.y = at.yaw; }
          const g = Math.max(0.02, f); mark.fill.scale.set(lane ? 1 : a.reach * g, 1, lane ? act.metres * g : a.reach * g); for (const m of ["edge", "sign", "wall"]) mark[m].scale.z = lane ? long : 1; if (n.name === "Twirl" && !reducedMotion) mark.sign.rotation.y += n.k * 0.06; mark.wall.scale.y = 0.35 + 1.5 * f * (1 - 0.6 * step(t1, t1 + 10, n.k)); light.opacity = 0.35 + 0.6 * f; } }
        effects[n.name]?.(n.k, n.turns, act); if (n.name !== "Stuck" && held(act, n)) goo();
        if (!["Exit", "Return", "Freeze", "Twirl"].includes(n.name)) for (let i = 0; i < 6; i++) { const long = 110, t = tick + i * 37, f = (((t % long) + long) % long) / long, a = i * 2.4 + (reducedMotion ? 0 : f * 1.4); joints.Head.getWorldPosition(v); fx.emit("Flake", v.x + Math.sin(a) * (1.7 + 0.5 * f), v.y + 1.6 - 2.6 * (reducedMotion ? 0.5 : f), v.z + Math.cos(a) * (1.7 + 0.5 * f), 0.36 * Math.sin(Math.PI * (reducedMotion ? 0.5 : f)), 0xffffff, { face: true, turn: a }); } // a little snow falls round it at all times
      }
      for (const s of dazed) { const t = tick - s.tick; if (t >= 0 && t < DAZE) stars(s.x, s.y + 1.95, s.z, t, 0.42, 0.34 * (1 - step(DAZE - 12, DAZE, t))); }
      for (const l of links) { // a dotted green line, and hearts that run along it
        const t = tick - l.tick, end = HEAL.travel + (l.hearts - 1) * HEAL.every; if (t < 0 || t > end || !holder.visible) continue;
        const to = kit.socket("chest"), high = 1.1, on = (f) => [mix(l.from.x, to.x, f), mix(l.from.y, to.y, f) + high * 4 * f * (1 - f), mix(l.from.z, to.z, f)], seen = step(0, HEAL.travel, t), gone = step(end - 14, end, t);
        for (let i = 1; i < 16; i++) { const f = i / 16; if (f > seen || f < gone) continue; fx.emit("Blob", ...on(f), 0.3, GREEN[1], { turn: i }); }
        for (let i = 0; i < l.hearts; i++) { const f = (t - i * HEAL.every) / HEAL.travel; if (f > 0 && f < 1) fx.emit("Heart", ...on(f), 0.95, GREEN[0], { face: true }); }
      }
      fx.end();
    },
    read() { const act = acts.at(-1) ?? null; return { act: act && { ...act, ...at }, kept: acts.length, links: links.length }; },
    clear() { acts = []; links = []; dazed = []; at = { x: 0, y: 0, z: 0, yaw: 0 }; holder.visible = false; hide(); fx.begin(); fx.end(); },
    dispose() { kit.clear(); root.removeFromParent(); fx.dispose(); for (const x of [...geometries, ...materials]) x.dispose(); },
  };
  return kit;
}

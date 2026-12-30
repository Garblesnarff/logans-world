// Logan's secret slime with the red side. For Three.js.
// Pass Three and GLTFLoader in, so this folder needs no packages of its own.
//
//   const kit = await createSecretSlime(T, GLTFLoader, { slimes: 2, ground, reducedMotion });
//   scene.add(kit.root);                              // at 0, 0, 0
//   kit.place(0, { x, y, z, yaw });                   // the game moves it. yaw 0: the face looks along -Z
//   kit.play(0, "Hop", { tick });                     // Hidden Wake Idle Hop Turn SafeHit RedHit
//   kit.view(camera); kit.sample(tick);               // once per drawn frame
//   motion("Hop", t);                                 // 0 to 1: how far the game has moved or turned it, t ticks into the clip
//
// It reads no clock and decides nothing: the game says which hit was red. The same calls and the same tick give the same picture.
import { drawBang, drawBounce, drawBurst, drawChips, drawStrike, facts, planBurst } from "./burst.js";
export { facts };
const HZ = facts.ticksPerSecond, CUES = facts.cues, POOL = { Goo: 24, Star: 32, Flash: 2, Paper: 80, Chip: 16, Bang: 1 }, TINY = 0.002;

export function motion(clip, t) {
  if (clip === "Hop") return Math.min(1, Math.max(0, (t - facts.hop.leave) / (facts.hop.land - facts.hop.leave)));
  if (clip === "Turn") { const x = Math.min(1, Math.max(0, (t - facts.turn.from) / (facts.turn.to - facts.turn.from))); return x * x * (3 - 2 * x); }
  return 0;
}

export async function createSecretSlime(T, GLTFLoader, { slimes = 2, bursts = 2, ground = () => null, reducedMotion = false } = {}) {
  for (const [name, n] of Object.entries({ slimes, bursts })) if (!Number.isInteger(n) || n < 1 || n > 16) throw new RangeError(name + " must be 1 to 16");
  const loader = new GLTFLoader();
  // Literal addresses: a bundler only emits a file when it can read its name here.
  const [model, effects] = await Promise.all([new URL("./slime.glb", import.meta.url), new URL("./effects.glb", import.meta.url)].map((u) => loader.loadAsync(u.href)));
  const root = new T.Group(), pools = {}, geometries = new Set(), materials = new Set(), tint = new T.Color(); root.name = "secret-slime";
  effects.scene.traverse((n) => { if (!n.isMesh) return; const m = new T.InstancedMesh(n.geometry, n.material, POOL[n.name] * Math.max(bursts, slimes)); m.name = n.name; m.count = 0; m.visible = m.frustumCulled = false; m.setColorAt(0, tint); root.add(m); pools[n.name] = m; geometries.add(n.geometry); materials.add(n.material); });
  const clips = Object.fromEntries(model.animations.map((c) => [c.name, c.tracks.map((t) => { const cut = t.name.lastIndexOf("."); return { node: t.name.slice(0, cut), prop: t.name.slice(cut + 1), read: t.createInterpolant() }; })]));
  const disc = new T.CircleGeometry(0.68, 8).rotateX(-Math.PI / 2); geometries.add(disc);
  const all = Array.from({ length: slimes }, () => {
    const group = model.scene.clone(true), joints = {}, floor = { value: 0 }, skin = [];
    group.traverse((n) => {
      joints[n.name] = n; if (!n.isMesh) return;
      geometries.add(n.geometry); n.frustumCulled = false; n.castShadow = true;
      n.material = n.material.clone(); materials.add(n.material); skin.push(n);
      if (n.name !== "Lid") { // the slime comes out of the floor. Cut at the floor, so that it is right also in a pass that forgets the depth of the room
        n.material.customProgramCacheKey = () => "secret-slime";
        n.material.onBeforeCompile = (s) => { s.uniforms.uFloor = floor; s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying float vHigh;").replace("#include <project_vertex>", "#include <project_vertex>\nvHigh = (modelMatrix * vec4(transformed, 1.)).y;"); s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vHigh; uniform float uFloor;").replace("void main() {", "void main() {\nif (vHigh < uFloor) discard;"); };
      }
    });
    const mark = new T.Mesh(disc, new T.MeshBasicMaterial({ color: 0x080a22, transparent: true, depthWrite: false })); mark.name = "Mark"; mark.renderOrder = -1; materials.add(mark.material);
    const holder = new T.Group(); holder.add(mark, group); holder.visible = false; root.add(holder);
    return { holder, joints, floor, skin, mark, at: { x: 0, y: 0, z: 0, yaw: 0 }, act: null };
  });
  for (const m of new Set(Object.values(model.scene.children[0]?.children ?? {}).map((n) => n.material).filter(Boolean))) materials.add(m);
  const flying = Array(bursts).fill(null), eye = new T.Quaternion(), o = new T.Object3D(), euler = new T.Euler(), right = new T.Vector3(), up = new T.Vector3();
  let turn = 0;
  const point = (p) => { for (const k of ["x", "z"]) if (!Number.isFinite(p[k])) throw new TypeError(k + " must be a number"); return { x: p.x, y: p.y ?? ground(p.x, p.z) ?? 0, z: p.z, yaw: p.yaw ?? 0 }; };
  const need = (i) => { if (!all[i]) throw new RangeError("no slime " + i); return all[i]; }, time = (t) => { if (!Number.isFinite(t)) throw new TypeError("tick must be a number"); return t; };

  function emit(part, space, x, y, z, a, b, c, size, color, flat = 1) {
    const mesh = pools[part]; if (!(size > TINY) || mesh.count >= mesh.instanceMatrix.count) return;
    if (space === "eye") { right.set(1, 0, 0).applyQuaternion(eye); up.set(0, 1, 0).applyQuaternion(eye); o.position.set(x, y, z).addScaledVector(right, a).addScaledVector(up, b); o.quaternion.copy(eye); o.rotateZ(c); }
    else { o.position.set(x, y, z); o.quaternion.setFromEuler(euler.set(a, b, c)); }
    o.scale.set(size, size * flat, size); o.updateMatrix(); mesh.setMatrixAt(mesh.count, o.matrix); mesh.setColorAt(mesh.count++, tint.setHex(color));
  }
  /** Which clip plays now, and how far it is. */
  function now(act, tick) {
    let name = act.name, t = Math.max(0, tick - act.tick), c = facts.clips[name];
    if (!c.loop && t >= c.ticks && c.next) { t -= c.ticks; name = c.next; c = facts.clips[name]; }
    return { name, t, k: c.loop ? t % c.ticks : Math.min(t, c.ticks), over: !c.loop && !c.next && t >= (reducedMotion ? 16 : c.ticks) };
  }

  const kit = {
    root, facts,
    place(i, p) { need(i).at = point(p); },
    /** Starts a clip. RedHit also starts the explosion, 30 ticks later, at the place of the slime. */
    play(i, name, { tick }) {
      const s = need(i); time(tick); if (!facts.clips[name] || name === "Explode") throw new Error("no clip " + name);
      s.act = { name, tick }; if (name === "RedHit") kit.burst({ tick: tick + CUES.RedHit.pop, at: s.at, yaw: s.at.yaw, seed: i + 7 });
    },
    /** An explosion of its own. When all places are in use, the oldest one makes room. */
    burst({ tick, at, yaw = 0, seed = 7 }) { const p = point(at); flying[turn++ % bursts] = { tick: time(tick), at: p, seed, drops: planBurst(seed, p, yaw, ground) }; },
    remove(i) { need(i).act = null; },
    view(camera) { camera.getWorldQuaternion(eye); },
    sample(tick) {
      for (const p of Object.values(pools)) p.count = 0;
      for (const s of all) {
        const { holder, joints, at, act, mark } = s, n = act && now(act, tick); holder.visible = !!n && !n.over; if (!holder.visible) continue;
        holder.position.set(at.x, at.y, at.z); holder.rotation.y = at.yaw; s.floor.value = at.y + 0.004;
        for (const t of clips[n.name + (reducedMotion ? "Calm" : "")]) joints[t.node][t.prop].fromArray(t.read.evaluate(n.k / HZ));
        for (const m of s.skin) m.visible = m.scale.x > TINY; joints.Body.visible = true;
        const hole = n.name === "Hidden" || n.name === "Wake", high = Math.max(0, joints.Body.position.y), wide = hole ? (n.name === "Hidden" ? 0.9 : 0.9 * (1 - Math.max(0, n.k - 34) / 20)) : 0; // a dark hole, later a shadow
        mark.position.y = 0.014; mark.material.opacity = wide > 0.2 ? 0.92 : 0.42; mark.scale.setScalar(Math.max(wide, (joints.Body.scale.x || 0) * (joints.Body.position.y < -0.3 ? 0 : 1) * (1 - 0.35 * Math.min(1, high)), TINY)); mark.visible = mark.scale.x > TINY && !(n.name === "Hidden" && joints.Lid.position.y < 0.06);
        const since = tick - act.tick;
        if (act.name === "Wake" && !reducedMotion) drawChips(emit, at, at.yaw, since - CUES.Wake.stoneBreaks);
        if (act.name === "RedHit") { drawBang(emit, at, since, reducedMotion); drawStrike(emit, at, since, reducedMotion); }
        if (act.name === "SafeHit") drawBounce(emit, at, since, reducedMotion);
      }
      for (const b of flying) if (b) drawBurst(emit, b, tick - b.tick, reducedMotion);
      for (const p of Object.values(pools)) { p.visible = p.count > 0; if (p.visible) { p.instanceMatrix.needsUpdate = true; p.instanceColor.needsUpdate = true; } }
    },
    read() { return { slimes: all.map((s) => s.act && { ...s.act, ...s.at }), bursts: flying.filter(Boolean).length, shown: Object.fromEntries(Object.values(pools).filter((p) => p.count).map((p) => [p.name, p.count])) }; },
    clear() { turn = 0; flying.fill(null); for (const s of all) { s.act = null; s.holder.visible = false; s.at = { x: 0, y: 0, z: 0, yaw: 0 }; } for (const p of Object.values(pools)) { p.count = 0; p.visible = false; } },
    dispose() { kit.clear(); root.removeFromParent(); for (const p of Object.values(pools)) p.dispose(); for (const x of [...geometries, ...materials]) x.dispose(); },
  };
  return kit;
}

// Nubby, the friendly imp who drops coins and punches enemies. For Three.js.
// Pass Three and GLTFLoader in, so this folder needs no packages of its own.
//
//   const kit = await createNubby(T, GLTFLoader, { ground, reducedMotion });
//   scene.add(kit.root);                                  // at 0, 0, 0
//   kit.place(0, { x, y, z, yaw });                       // the game moves him. yaw 0: he looks along -Z
//   kit.play(0, "Walk", { tick, rate });                  // Idle Walk Run Punch Drop Cheer Scared Sit
//   const id = kit.play(0, "Drop", { tick, to: { x, z } }); // this one also throws a coin
//   kit.take(id, { tick, to: { x, y, z } });              // the coin flies to a hero
//   kit.view(camera); kit.sample(tick);                   // once per drawn frame
//
// It reads no clock and decides nothing: the game says what a punch hits and who gets the gold. The same calls and the same tick give the same picture.
import facts from "./nubby.json" with { type: "json" };
export { facts };
const HZ = facts.ticksPerSecond, BLEND = 6, COIN = facts.coin, TINY = 0.002, STAR = 12;

/** His own light edge: pale on the outline and on what looks up, so that a black imp reads on a dark floor from above. It is a part of his material, so it needs no light and no second draw. */
function edge(shader) {
  const from = "#include <emissivemap_fragment>";
  shader.fragmentShader = shader.fragmentShader.replace(from, `${from}
float nubbyEdge = 1. - saturate(dot(normal, normalize(vViewPosition)));
totalEmissiveRadiance += vec3(.50, .80, .58) * smoothstep(.42, .90, nubbyEdge);`);
}

/** The normals of his model, one time. */
function round(T, scene) {
  scene.traverse((n) => { // half the flat side of the cell, half a ball round the middle of the part
    if (!n.isMesh || n.geometry.attributes.normal) return;
    const g = n.geometry, at = g.attributes.position, box = new T.Box3().setFromBufferAttribute(at), mid = box.getCenter(new T.Vector3()), half = box.getSize(new T.Vector3()).multiplyScalar(0.5), a = new T.Vector3(), p = new T.Vector3(), c = new T.Vector3(), out = new Float32Array(at.count * 3), face = /^(Eyes|Mouth)/.test(n.name);
    for (let i = 0; i < at.count; i += 4) { // four corners make one side
      a.fromBufferAttribute(at, i); p.fromBufferAttribute(at, i + 1).sub(a); c.fromBufferAttribute(at, i + 2).sub(a); p.cross(c).normalize();
      for (let k = i; k < i + 4; k++) { c.fromBufferAttribute(at, k).sub(mid).divide(half); if (face) c.set(0, 0.2, -1); c.normalize().multiplyScalar(face ? 3 : 1.3).add(p).normalize().toArray(out, k * 3); }
    }
    g.setAttribute("normal", new T.BufferAttribute(out, 3));
    n.material.flatShading = false; n.material.color.setScalar(1.35);
  });
}

/** One load for every kit on the page: his model and his coin. The last kit that goes frees them. */
const loads = new WeakMap();
async function load(T, GLTFLoader) {
  let shared = loads.get(GLTFLoader);
  if (!shared) {
    const loader = new GLTFLoader();
    // Literal addresses: a bundler only emits a file when it can read its name here.
    shared = { users: 0, ready: null, files: Promise.all([new URL("./nubby.glb", import.meta.url), new URL("./coin.glb", import.meta.url)].map((u) => loader.loadAsync(u.href))).then(([model, things]) => { round(T, model.scene); return (shared.ready = { model, things }); }) };
    loads.set(GLTFLoader, shared);
  }
  shared.users++;
  const free = () => {
    if (--shared.users) return;
    if (loads.get(GLTFLoader) === shared) loads.delete(GLTFLoader);
    for (const f of Object.values(shared.ready ?? {})) f.scene.traverse((n) => { if (n.isMesh) { n.geometry.dispose(); n.material.dispose(); } });
  };
  try { return { ...(await shared.files), free }; } catch (e) { free(); throw e; }
}

/** Where a coin is, age ticks after it left the tail. Pure numbers, for tests and for the game. */
export function coinAt({ from, to }, age, reduced = false) {
  const hop = [[0, COIN.land, 0.95], [COIN.land, 48, 0.24], [48, COIN.rest, 0.07]], rest = to.y + COIN.radius + 0.04;
  const f = Math.min(1, Math.max(0, age / COIN.rest)), far = 1 - (1 - f) ** 1.8, x = from.x + (to.x - from.x) * far, z = from.z + (to.z - from.z) * far;
  if (age >= COIN.rest) return { x: to.x, y: rest, z: to.z, turn: reduced ? 0 : Math.sin((age - COIN.rest) / 24) * 0.85, flip: 0 };
  if (reduced) { const k = Math.min(1, Math.max(0, age / COIN.land)); return { x: from.x + (to.x - from.x) * k, y: from.y + (rest - from.y) * k, z: from.z + (to.z - from.z) * k, turn: 0, flip: 0 }; }
  const [a, b, high] = hop.find(([, end]) => age < end), k = Math.max(0, (age - a) / (b - a)), base = a === 0 ? from.y + (rest - from.y) * k : rest;
  return { x, y: base + high * 4 * k * (1 - k), z, turn: 0, flip: (1 - age / COIN.rest) ** 3 * Math.PI * 6 };
}

export async function createNubby(T, GLTFLoader, { nubbies = 1, coins = 24, ground = () => null, reducedMotion = false } = {}) {
  for (const [name, n, most] of [["nubbies", nubbies, 8], ["coins", coins, 128]]) if (!Number.isInteger(n) || n < 1 || n > most) throw new RangeError(`${name} must be 1 to ${most}`);
  const { model, things, free } = await load(T, GLTFLoader);
  const root = new T.Group(), geometries = new Set(), materials = new Set(), parts = {}, tint = new T.Color(); root.name = "nubby";
  things.scene.traverse((n) => { if (n.isMesh) { parts[n.name] = n.geometry; } });
  const bright = new T.MeshBasicMaterial({ vertexColors: true }), dark = new T.MeshBasicMaterial({ color: 0x0a0c26, transparent: true, opacity: 0.42, depthWrite: false }), disc = new T.CircleGeometry(1, 10).rotateX(-Math.PI / 2); // the coin is its own light: gold also in the dark
  materials.add(bright); materials.add(dark); geometries.add(disc);
  const pool = (name, geometry, material, count) => { const m = new T.InstancedMesh(geometry, material, count); m.name = name; m.count = 0; m.visible = m.frustumCulled = false; root.add(m); return m; };
  const shadows = pool("Shadow", disc, dark, coins + nubbies), coinMesh = pool("Coin", parts.Coin, bright, coins), stars = pool("Star", parts.Star, bright, nubbies * 2); shadows.renderOrder = -1; stars.setColorAt(0, tint);
  const clips = Object.fromEntries(model.animations.map((c) => [c.name, c.tracks.map((t) => { const cut = t.name.lastIndexOf("."); return { node: t.name.slice(0, cut), prop: t.name.slice(cut + 1), read: t.createInterpolant() }; })]));
  const skins = new Map(), mine = (m) => { if (!skins.has(m)) { const own = m.clone(); own.onBeforeCompile = edge; skins.set(m, own); materials.add(own); } return skins.get(m); }; // a game can change the material of one kit alone
  const all = Array.from({ length: nubbies }, () => {
    const holder = model.scene.clone(true), joints = {};
    holder.traverse((n) => { joints[n.name] = n; if (n.isMesh) { n.material = mine(n.material); n.castShadow = true; n.frustumCulled = false; } });
    holder.visible = false; root.add(holder);
    return { holder, joints, meshes: Object.values(joints).filter((n) => n.isMesh), at: { x: 0, y: 0, z: 0, yaw: 0 }, act: null, last: null };
  });
  const flying = Array(coins).fill(null), eye = new T.Quaternion(), o = new T.Object3D(), q = new T.Quaternion(), v = new T.Vector3();
  let made = 0, gone = false;
  const point = (p) => { for (const k of ["x", "z"]) if (!Number.isFinite(p?.[k])) throw new TypeError(k + " must be a number"); return { x: p.x, y: p.y ?? ground(p.x, p.z) ?? 0, z: p.z, yaw: p.yaw ?? 0 }; };
  const need = (i) => { if (!all[i]) throw new RangeError("no Nubby " + i); return all[i]; }, time = (t) => { if (!Number.isFinite(t)) throw new TypeError("tick must be a number"); return t; };
  const stamp = (mesh, x, y, z, size) => { if (size <= TINY || mesh.count >= mesh.instanceMatrix.count) return; o.position.set(x, y, z); o.scale.setScalar(size); o.updateMatrix(); mesh.setMatrixAt(mesh.count++, o.matrix); };

  /** Which clip plays, and how far it is. */
  function now(act, tick) {
    let { name } = act, t = Math.max(0, tick - act.tick) * act.rate, c = facts.clips[name];
    if (!c.loop && t >= c.ticks) { t -= c.ticks; name = act.then; c = facts.clips[name]; }
    return { name, k: c.loop ? t % c.ticks : Math.min(t, c.ticks) };
  }
  function pose(joints, { name, k }, share) { // share 1 sets the pose, less goes a part of the way to it
    for (const t of clips[name + (reducedMotion ? "Calm" : "")]) {
      const to = t.read.evaluate(k / HZ), at = joints[t.node][t.prop], face = t.prop === "scale" && /^(Eyes|Mouth)/.test(t.node);
      if (share >= 1 || face) at.fromArray(to); else if (t.prop === "quaternion") at.slerp(q.fromArray(to), share); else at.lerp(v.fromArray(to), share);
    }
  }
  const kit = {
    root, facts,
    place(i, p) { need(i).at = point(p); },
    /** Starts a clip. The old pose goes over into it in 6 ticks. then: the clip after a Punch or a Drop. Drop returns the number of its coin. */
    play(i, name, { tick, rate = 1, then = "Idle", to, seed = made + 1 } = {}) {
      const s = need(i); time(tick);
      if (!facts.clips[name] || !facts.clips[then]?.loop) throw new Error(`no clip ${name}, or ${then} is not a loop`);
      if (!(rate > 0)) throw new RangeError("rate must be more than 0");
      if (name === s.act?.name && facts.clips[name].loop) { // the same loop at another speed: the feet go on from where they are
        s.act = { ...s.act, tick: tick - Math.max(0, tick - s.act.tick) * s.act.rate / rate, rate };
        return null;
      }
      s.last = s.act; s.act = { name, tick, rate, then, start: tick };
      if (name !== "Drop") return null;
      const a = s.at, c = Math.cos(a.yaw), n = Math.sin(a.yaw), [x, y, z] = COIN.from, side = Math.sin(seed * 2.4) * 0.5;
      const from = { x: a.x + x * c + z * n, y: a.y + y, z: a.z - x * n + z * c }, goal = to ?? { x: a.x - n * 1.0 + c * side, z: a.z - c * 1.0 - n * side };
      return kit.coin({ tick: tick + facts.cues.Drop.coin / rate, from, to: goal });
    },
    /** A coin of its own, for example from the ore. Returns its number. When all places are in use, the oldest coin makes room. */
    coin({ tick, from, to }) { const id = made++; flying[id % coins] = { id, tick: time(tick), from: point(from), to: point(to), taken: null }; return id; },
    /** The coin flies to a hero and is gone after facts.coin.fly ticks. false: there is no such coin any more. */
    take(id, { tick, to }) { const c = flying[id % coins]; if (!c || c.id !== id || c.taken) return false; c.taken = { tick: time(tick), to: point(to) }; return true; },
    remove(i) { const s = need(i); s.act = s.last = null; },
    view(camera) { camera.getWorldQuaternion(eye); },
    sample(tick) {
      for (const m of [shadows, coinMesh, stars]) m.count = 0;
      for (const s of all) {
        const { holder, joints, at, act, last } = s; holder.visible = !!act; if (!act) continue;
        holder.position.set(at.x, at.y, at.z); holder.rotation.y = at.yaw;
        const age = tick - act.start, mix = (age + 1) / BLEND;
        if (last && mix < 1) pose(joints, now(last, act.start), 1);
        pose(joints, now(act, tick), last ? mix : 1);
        for (const m of s.meshes) m.visible = m.scale.x > TINY;
        o.rotation.set(0, 0, 0); stamp(shadows, at.x, at.y + 0.016, at.z, 0.36 * (1 - 0.9 * Math.max(0, joints.Body.position.y - 0.2)));
        const hit = act.name === "Punch" ? age * act.rate - facts.cues.Punch.hit : -1;
        if (hit >= 0 && hit < STAR) { // two flat stars at the fist
          const [x, y, z] = facts.punch.point, c = Math.cos(at.yaw), n = Math.sin(at.yaw), grow = reducedMotion ? 0.8 : [0.7, 1.15, 1.3, 1.2, 1, 0.8, 0.6, 0.4, 0.3, 0.2, 0.1, 0.05][Math.floor(hit)];
          for (const [size, colour, roll, near] of [[1, 0xffc72e, 0.6, 0.02], [0.62, 0xffffff, 0, 0.07]]) { v.set(0, 0, near).applyQuaternion(eye); o.quaternion.copy(eye); o.rotateZ(roll); stars.setColorAt(stars.count, tint.setHex(colour)); stamp(stars, at.x + x * c + z * n + v.x, at.y + y + v.y, at.z - x * n + z * c + v.z, size * grow * 0.72); }
        }
      }
      flying.forEach((c, i) => {
        if (!c || tick < c.tick) return;
        const p = coinAt(c, tick - c.tick, reducedMotion); let size = 1;
        if (c.taken && tick >= c.taken.tick) {
          const f = (tick - c.taken.tick) / COIN.fly; if (f >= 1) { flying[i].done = true; return; }
          const { to } = c.taken, k = f * f; p.x += (to.x - p.x) * k; p.y += (to.y - p.y) * k + (reducedMotion ? 0 : 0.5 * 4 * f * (1 - f)); p.z += (to.z - p.z) * k; size = 1 - 0.55 * k;
        }
        o.rotation.set(p.flip, p.turn, 0, "YXZ"); if (reducedMotion) o.quaternion.copy(eye); stamp(coinMesh, p.x, p.y, p.z, size);
        o.rotation.set(0, 0, 0); stamp(shadows, p.x, c.to.y + 0.014, p.z, c.taken && tick >= c.taken.tick ? 0 : 0.17);
      });
      for (const m of [shadows, coinMesh, stars]) { m.visible = m.count > 0; if (m.visible) m.instanceMatrix.needsUpdate = true; }
      if (stars.count) stars.instanceColor.needsUpdate = true;
    },
    read() { return { nubbies: all.map((s) => s.act && { ...s.act, ...s.at }), coins: flying.filter((c) => c && !c.done).map(({ id, tick, to, taken }) => ({ id, tick, x: to.x, y: to.y, z: to.z, taken: !!taken })) }; },
    clear() { made = 0; flying.fill(null); for (const s of all) { s.act = s.last = null; s.holder.visible = false; s.at = { x: 0, y: 0, z: 0, yaw: 0 }; } for (const m of [shadows, coinMesh, stars]) { m.count = 0; m.visible = false; } },
    dispose() { if (gone) return; gone = true; kit.clear(); root.removeFromParent(); for (const m of [shadows, coinMesh, stars]) m.dispose(); for (const x of [...geometries, ...materials]) x.dispose(); free(); },
  };
  return kit;
}

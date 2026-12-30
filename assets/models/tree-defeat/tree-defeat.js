// The tree loses, rests, leaves and comes back, and gives its reward. For Three.js.
// Pass Three and GLTFLoader in, so this folder needs no packages of its own.
//
//   const kit = await createTreeDefeat(T, GLTFLoader, { ground, reducedMotion });
//   scene.add(kit.root);                       // at 0, 0, 0
//   kit.bind(tree);                            // a group that holds the loaded tree.glb
//   kit.defeat({ tick, landing });             // the last hit. The reward comes out on tick 97 and lands on tick 145
//   kit.pickup({ tick, by });                  // a hero takes the reward
//   kit.leave({ tick });  kit.comeBack({ tick, role: "healer" });
//   kit.view(camera); kit.sample(tick);        // once per drawn frame, after your own tree code. false: your code has the tree again
//   kit.clear();                               // everything as it was before the first call
//
// It never reads a clock and decides nothing. The same calls and the same tick give the same picture.
import { crownAt, drawDefeat, drawLeave, drawReturn, drawReward, facts, planLeaves, rewardAt } from "./acts.js";
import poses from "../tree/poses.json" with { type: "json" };
export { facts };

const HZ = facts.ticksPerSecond, POOL = { Leaf: 96, Spark: 64, Puff: 32, Mote: 48, Clod: 64, EyeWide: 2, EyeShut: 2, EyeSqueeze: 2, EyeSwirl: 2, MouthO: 1, Blush: 2, Sprout: 2, Zed: 6, Flag: 1 };
const ACTS = facts.acts, BLEND = 4;

export async function createTreeDefeat(T, GLTFLoader, options = {}) {
  const { reducedMotion = false, ground = () => null, rewards = 4, extra = [] } = options;
  if (!Number.isInteger(rewards) || rewards < 1 || rewards > 16) throw new RangeError("rewards must be 1 to 16");
  const loader = new GLTFLoader();
  // Literal addresses: a bundler only emits a file when it can read its name here.
  const [body, propFile, pick] = await Promise.all([new URL("./defeat.glb", import.meta.url), new URL("./props.glb", import.meta.url), new URL("../golden-pickaxe/pickaxe.glb", import.meta.url)].map((u) => loader.loadAsync(u.href)));
  const root = new T.Group(), pools = {}, own = []; root.name = "tree-defeat";
  const pool = (name, geometry, material, count) => { const m = new T.InstancedMesh(geometry, material, count); m.name = name; m.count = 0; m.visible = false; m.frustumCulled = false; root.add(m); own.push(m); return (pools[name] = m); };
  const materials = new Set(), tint = new T.Color();
  propFile.scene.traverse((n) => { if (n.isMesh) { materials.add(n.material); pool(n.name, n.geometry, n.material, POOL[n.name]).setColorAt(0, tint); } });
  pick.scene.traverse((n) => { if (n.isMesh) { materials.add(n.material); if (n.name === "Pickaxe") pool("Reward", n.geometry, n.material, rewards); else n.geometry.dispose(); } });
  const light = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide, fog: false }); materials.add(light);
  pool("Light", columnGeometry(T), light, rewards);
  const wood = new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.6 }); materials.add(wood);
  pool("Pate", pateGeometry(T), wood, 1).castShadow = true;

  const clips = Object.fromEntries([...body.animations, ...extra].map((c) => [c.name, c.tracks.map((t) => { const cut = t.name.lastIndexOf("."); return { node: t.name.slice(0, cut), prop: t.name.slice(cut + 1), read: t.createInterpolant() }; })]));
  const slots = Array(rewards).fill(null);
  let turn = 0, tree = null, joints = null, crowns = null, glows = null, saved = null, act = null, fell = null, world = null;
  const eye = new T.Quaternion(), o = new T.Object3D(), m = new T.Matrix4(), v = new T.Vector3(), q = new T.Quaternion(), euler = new T.Euler(), right = new T.Vector3(), up = new T.Vector3();
  const vec = (p) => ({ x: p.x, y: p.y ?? 0, z: p.z });

  function emit(part, space, x, y, z, a, b, c, size, color, mirror) {
    const mesh = pools[part]; if (!(size > 0.002) || mesh.count >= mesh.instanceMatrix.count) return;
    if (space === "eye") { // a flat star that looks at the camera. a and b move it in the picture
      right.set(1, 0, 0).applyQuaternion(eye); up.set(0, 1, 0).applyQuaternion(eye);
      o.position.set(x, y, z).addScaledVector(right, a).addScaledVector(up, b); o.quaternion.copy(eye); o.rotateZ(c);
    } else if (space === "hand") { // in the right hand, but upright: x, y and z are along the picture
      o.position.copy(joints.ForearmR.localToWorld(v.set(0.5, 0.7, -0.55))); o.quaternion.setFromEuler(euler.set(a, b, c)); o.translateX(x * size); o.translateY(y * size); o.translateZ(z * size);
    } else { o.position.set(x, y, z); o.quaternion.setFromEuler(euler.set(a, b, c)); }
    o.scale.set(mirror ? -size : size, size, size); if (mirror) { o.scale.x = size; o.rotateZ(Math.PI); } o.updateMatrix();
    m.copy(o.matrix); if (space === "body") m.premultiply(joints.Body.matrixWorld);
    mesh.setMatrixAt(mesh.count, m); mesh.setColorAt(mesh.count++, tint.setHex(color));
  }
  const read = (name, seconds) => { for (const t of clips[name]) joints[t.node][t.prop].fromArray(t.read.evaluate(seconds)); };
  const crown = (s) => { for (const c of crowns) { c.mesh.visible = c.shown && s > 0.002; c.mesh.scale.setScalar(Math.max(s, 0.002)); c.mesh.position.copy(c.pivot).multiplyScalar(1 - s); } };
  function place() { tree.updateWorldMatrix(true, false); tree.matrixWorld.decompose(v, q, o.scale); euler.setFromQuaternion(q, "YXZ"); const yaw = euler.y; euler.order = "XYZ"; return { foot: vec(v), yaw }; }
  function begin(name, tick, more = {}) {
    if (!tree) throw new Error("bind the tree first");
    if (!Number.isFinite(tick)) throw new TypeError("tick must be a number");
    act = { name, tick, from: Object.values(joints).map((j) => [j.position.clone(), j.quaternion.clone(), j.scale.clone()]), ...more };
    world = { ...place(), leaves: null };
  }
  const floor = (x, z, y) => ground(x, z) ?? y;
  const fly = (slot, tick, from, to) => { slots[slot] = { tick, from, to, taken: null }; };

  const kit = {
    root, facts,
    /** tree: a group that holds tree.glb. The kit keeps its transforms and gives them back in clear(). */
    bind(group) {
      kit.clear(); tree = group; joints = {};
      for (const n of facts.clipOwns) if (!(joints[n] = tree.getObjectByName(n))) throw new Error("the tree has no " + n);
      crowns = []; glows = [];
      tree.traverse((n) => { if (!n.isMesh) return; if (n.material.name === "Leaves") crowns.push({ mesh: n, shown: n.visible, pivot: new T.Vector3(0, n.parent === joints.Body ? 3 : 0, 0) }); if (n.material.name === "Glow" && n.parent === joints.Body) glows.push(n); });
      saved = { visible: tree.visible, joints: Object.values(joints).map((j) => [j.position.clone(), j.quaternion.clone(), j.scale.clone()]) };
    },
    /** The last hit. landing: a point in the world for the reward. Without it: in front of the face. Returns { slot, landing }, slot is the place of the reward. */
    defeat({ tick, landing, reward = true, seed = 7 }) {
      begin("defeat", tick); fell = tick;
      world.leaves = planLeaves(seed, world.foot, world.yaw, (x, z) => floor(x, z, world.foot.y));
      if (!reward) return { slot: null, landing: null };
      if (!landing) { tree.localToWorld(v.fromArray(facts.reward.landing.position)); landing = { x: v.x, z: v.z, y: floor(v.x, v.z, world.foot.y) }; }
      return { slot: kit.reward({ tick: tick + ACTS.defeat.cues.rewardOut, from: { x: world.foot.x, y: world.foot.y + 3.1, z: world.foot.z }, to: landing }), landing: vec(landing) };
    },
    leave({ tick }) { const leaves = world?.leaves, since = fell === null ? 0 : tick - fell - ACTS.defeat.cues.sneeze; begin("leave", tick); Object.assign(world, { leaves, since }); },
    comeBack({ tick, role = "caster" }) { if (!poses[role]) throw new Error("role must be " + Object.keys(poses).join(" or ")); begin("return", tick, { role }); },
    /** A reward of its own, for another boss or a chest. from and to: points in the world. Returns its place in the pool. */
    reward({ tick, from, to }) { let slot = slots.indexOf(null); if (slot < 0) slot = turn++ % rewards; fly(slot, tick, vec(from), vec(to)); return slot; },
    pickup({ tick, by, slot = 0 }) { if (!slots[slot]) throw new Error("no reward in place " + slot); slots[slot].taken = { tick, ...vec(by) }; },
    view(camera) { camera.getWorldQuaternion(eye); },
    /** Draws one tick. Returns true while the kit has the tree. */
    sample(tick) {
      for (const p of own) p.count = 0;
      let busy = false;
      if (act) {
        const A = ACTS[act.name], t = Math.max(0, tick - act.tick), calm = reducedMotion ? "Calm" : "", back = act.name === "return";
        busy = !(back && t >= A.ticks);
        if (back && t > A.ticks) { tree.visible = true; crown(1); for (const g of glows) g.visible = true; } // the game has the tree again
        else {
        const own_ = act.extra ?? A.clip + calm;
        let clip = own_, k = t - (A.from ?? 0);
        if (act.name === "defeat" && t >= A.ticks && !act.extra) { clip = "Rest" + calm; k = (t - A.ticks) % facts.clips.Rest.ticks; }
        const length = clip.startsWith("Rest") ? facts.clips.Rest.ticks : A.ticks - (A.from ?? 0);
        read(clip, Math.min(Math.max(k, 0), length) / HZ);
        if (act.name === "defeat" && t < BLEND) Object.values(joints).forEach((j, i) => { const f = 1 - (t + 1) / BLEND, s = act.from[i]; j.position.lerp(s[0], f); j.quaternion.slerp(s[1], f); j.scale.lerp(s[2], f); });
        if (back) { const f = Math.min(1, Math.max(0, (t - A.ticks + 24) / 24)); for (const [n, j] of Object.entries(joints)) j.quaternion.slerp(q.fromArray(poses[act.role][n] ?? [0, 0, 0, 1]), f * f * (3 - 2 * f)); }
        tree.visible = act.name === "leave" ? t < A.cues.gone : back ? t >= A.cues.out : true;
        crown(act.crown ? act.crown(t) : crownAt(act.name, t, reducedMotion));
        tree.updateWorldMatrix(true, true);
        if (tree.visible && crowns.some((c) => c.mesh.scale.x < 0.9)) emit("Pate", "body", 0, 0, 0, 0, 0, 0, 1, 0xffffff); // the trunk is open at the top, under the leaves
        if (act.draw) act.draw(emit, world, t); else ({ defeat: drawDefeat, leave: drawLeave, return: drawReturn })[act.name](emit, world, t, reducedMotion);
        const face = pools.EyeWide.count + pools.EyeShut.count + pools.EyeSqueeze.count + pools.EyeSwirl.count; for (const g of glows) g.visible = !face;
        }
      }
      slots.forEach((s) => {
        if (!s) return;
        const a = tick - s.tick, p = s.taken ? tick - s.taken.tick : -1; if (a < 0 || p >= facts.reward.pickup.ticks) return;
        const by = { ...(s.taken ?? s.to), fx: s.from.x, fz: s.from.z, tx: s.to.x, ty: s.to.y, tz: s.to.z }, r = rewardAt(a, s.from, s.to, p, by, reducedMotion);
        drawReward(emit, r, a, p, by, reducedMotion);
        if (r.size > 0.01) { o.position.set(r.x, r.y, r.z); o.quaternion.setFromEuler(euler.set(0, r.turn, r.tip)); o.scale.setScalar(r.size); o.translateY(-0.24 * r.size); o.updateMatrix(); pools.Reward.setMatrixAt(pools.Reward.count++, o.matrix); }
        if (r.light > 0.01) { o.position.set(s.to.x, s.to.y + 0.03, s.to.z); o.quaternion.identity(); o.scale.set(Math.min(1.15, r.light), r.light, Math.min(1.15, r.light)); o.updateMatrix(); pools.Light.setMatrixAt(pools.Light.count++, o.matrix); }
      });
      for (const p of own) { p.visible = p.count > 0; if (p.visible) { p.instanceMatrix.needsUpdate = true; if (p.instanceColor) p.instanceColor.needsUpdate = true; } }
      return busy;
    },
    read() { return { act: act?.name ?? null, since: act?.tick ?? null, rewards: slots.filter(Boolean).length, shown: Object.fromEntries(own.filter((p) => p.count).map((p) => [p.name, p.count])) }; },
    /** For the comparison of ideas in preview/: any clip and any drawing. */
    study({ tick, clip, draw, crown: size }) { begin("defeat", tick, { extra: clip, draw, crown: size }); },
    clear() {
      act = null; fell = null; world = null; slots.fill(null); for (const p of own) { p.count = 0; p.visible = false; }
      if (!tree) return;
      Object.values(joints).forEach((j, i) => { j.position.copy(saved.joints[i][0]); j.quaternion.copy(saved.joints[i][1]); j.scale.copy(saved.joints[i][2]); });
      tree.visible = saved.visible; crown(1); for (const c of crowns) { c.mesh.position.set(0, 0, 0); c.mesh.visible = c.shown; } for (const g of glows) g.visible = true;
    },
    dispose() { kit.clear(); tree = null; root.removeFromParent(); for (const p of own) { p.geometry.dispose(); p.dispose(); } for (const x of materials) { x.map?.dispose(); x.dispose(); } },
  };
  return kit;
}

/** The light: an outer and an inner column in flat steps, and a gold star on the ground with a dark edge. */
function columnGeometry(T) {
  const { height, radius } = facts.reward.column, at = [], col = [], index = [], N = 8, c = new T.Color();
  const quad = (a, b, d, e, hex, alpha, alpha2 = alpha) => { const k = at.length / 3; at.push(...a, ...b, ...d, ...e); c.setHex(hex); for (const x of [alpha, alpha, alpha2, alpha2]) col.push(c.r, c.g, c.b, x); index.push(k, k + 1, k + 2, k, k + 2, k + 3); };
  const ring = (r, i, y) => [Math.cos((i / N) * Math.PI * 2) * r, y, Math.sin((i / N) * Math.PI * 2) * r];
  for (let i = 0; i < N; i++) { quad(ring(1.02, i, 0), ring(1.02, i + 1, 0), ring(0.92, i + 1, 0), ring(0.92, i, 0), 0x4a2a10, 0.85); quad(ring(0.92, i, 0), ring(0.92, i + 1, 0), ring(0.72, i + 1, 0), ring(0.72, i, 0), 0xffc21a, 0.95); quad(ring(0.72, i, 0), ring(0.72, i + 1, 0), ring(0, i + 1, 0), ring(0, i, 0), 0xffe680, 0.55); }
  // Almost clear up to 1.7 m, so a gold reward does not stand before a gold wall
  const bands = [[0, 0.08], [1.1, 0.15], [1.6, 0.26], [2.0, 0.4], [2.5, 0.52], [3.0, 0.6], [3.5, 0.5], [4.4, 0.36], [5.3, 0.22], [6.2, 0.1], [height, 0]];
  for (const [r, hex, strong] of [[radius, 0xffb300, 1], [radius * 0.5, 0xfff2b0, 1.2]]) for (let s = 0; s < bands.length - 1; s++) for (let i = 0; i < N; i++) { const [y0, alpha] = bands[s], y1 = bands[s + 1][0]; quad(ring(r, i, y0), ring(r, i + 1, y0), ring(r, i + 1, y1), ring(r, i, y1), hex, strong * alpha); }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(at, 3)); g.setAttribute("color", new T.Float32BufferAttribute(col, 4)); g.setIndex(index); return g;
}

/** The bald spot: a low dome of light wood with the rings of a tree. It closes the top of the trunk. */
function pateGeometry(T) {
  const rings = [[0.46, 2.93, 0xb27a48], [0.38, 3.015, 0xe0ab70], [0.28, 3.07, 0xb27a48], [0.19, 3.105, 0xe9ba80], [0.09, 3.125, 0xa86f3f], [0, 3.13, 0xe9ba80]], N = 12, at = [], col = [], c = new T.Color();
  const p = (r, y, i) => [Math.sin((i / N) * Math.PI * 2) * r, y, Math.cos((i / N) * Math.PI * 2) * r];
  for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < N; i++) { const [r0, y0, hex] = rings[k], [r1, y1] = rings[k + 1], a = p(r0, y0, i), b = p(r0, y0, i + 1), d = p(r1, y1, i + 1), e = p(r1, y1, i); c.setHex(hex); for (const v of r1 ? [a, b, d, a, d, e] : [a, b, d]) { at.push(...v); col.push(c.r, c.g, c.b); } }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(at, 3)); g.setAttribute("color", new T.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
}

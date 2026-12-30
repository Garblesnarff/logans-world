// Logan's golden pickaxe for Three.js: in the hand of both adventurers, its strike effects and the reward on the ground.
// Pass Three and GLTFLoader in, so this folder needs no packages of its own.
//
//   const kit = await createPickaxes(T, GLTFLoader, { reducedMotion });
//   scene.add(kit.root);
//   const hand = kit.equip(model, "player-1");        // model: the scene of player-1.glb
//   mixer.clipAction(hand.clips.MineSwing).play();    // your own mixer on that model
//   hand.swing(startTick);                            // draws the golden arc. null hides it
//   (the pickaxe shows only while a mining clip has a hold of it)
//   kit.strike({ tick, point, from, seed });          // spark and chips, on tick 18 of the swing
//   kit.pickup(0, { x, y, z });                       // the reward. null takes it away
//   kit.sample(tick);                                 // once per drawn frame, 60 ticks a second
//
// It never reads a clock and decides nothing. The same calls and the same tick give the same picture.
import facts from "./pickaxe.json" with { type: "json" };
import mining from "../adventurers/mining.json" with { type: "json" };
export { facts, mining };

const TAU = Math.PI * 2, GRAVITY = 9.8 / 3600, BIG = 1.4; // metres per tick squared
export const effects = Object.freeze({ chips: 14, rays: 8, spark: 9, settled: 54, end: 72, still: 40 });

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

/** The chips of one strike. Pure. They fly back toward `yaw`, the side that the blow came from. */
export function planStrike(seed, yaw) {
  const r = random(Math.imul(seed, 0x9e3779b1) ^ 0x3c6ef372), out = [];
  for (let i = 0; i < effects.chips; i++) {
    const a = yaw + (i / (effects.chips - 1) - 0.5) * 2.6 + (r() - 0.5) * 0.3, speed = 0.012 + 0.02 * r();
    out.push({ vx: Math.sin(a) * speed, vz: Math.cos(a) * speed, vy: 0.06 + 0.045 * r(), size: i % 4 ? 0.06 + 0.04 * r() : 0.12 + 0.04 * r(), spin: (r() < 0.5 ? -1 : 1) * (0.15 + 0.25 * r()), turn: r() * TAU });
  }
  return out;
}

/** One chip at an age in ticks, height is the way down to the floor. { x, y, z, turn, scale } from the strike point, or null. Pure. */
export function chipAt(chip, age, height, reduced = false) {
  if (age < 0 || age >= (reduced ? effects.still : effects.end)) return null;
  const lie = chip.size * 0.35 - height, fall = (chip.vy + Math.sqrt(Math.max(0, chip.vy ** 2 - 2 * GRAVITY * lie))) / GRAVITY;
  const t = reduced ? fall : Math.min(age, fall), hop = reduced ? 1 : Math.min(1, Math.max(0, (age - fall) / 9)); // one small hop
  const y = t < fall ? chip.vy * t - GRAVITY * t * t / 2 : lie + 0.24 * hop * (1 - hop) * (hop < 1 ? 1 : 0), far = t + hop * 4;
  const fade = reduced ? 1 : 1 - Math.max(0, age - effects.settled) / (effects.end - effects.settled);
  return { x: chip.vx * far, y, z: chip.vz * far, turn: chip.turn + chip.spin * far, scale: chip.size * fade };
}

export async function createPickaxes(T, GLTFLoader, options = {}) {
  const { strikes = 8, pickups = 4, reducedMotion = false } = options;
  for (const [n, v] of Object.entries({ strikes, pickups })) if (!Number.isInteger(v) || v < 1 || v > 64) throw new RangeError(n + " must be 1 to 64");
  const loader = new GLTFLoader();
  // Literal addresses: a bundler only emits a file when it can read its name here.
  const [pick, one, two] = await Promise.all([
    new URL("./pickaxe.glb", import.meta.url), new URL("../adventurers/player-1-mining.glb", import.meta.url), new URL("../adventurers/player-2-mining.glb", import.meta.url),
  ].map((u) => loader.loadAsync(u.href)));
  const parts = {}; let material;
  pick.scene.traverse((n) => { if (n.isMesh) { parts[n.name] = n.geometry; material = n.material; } });
  const clips = { "player-1": one.animations, "player-2": two.animations };
  // The socket has scale 0 at rest, and the mixer gives that back when an action stops. So each mining clip must say that the pickaxe is there.
  for (const c of [...one.animations, ...two.animations]) if (!c.tracks.some((t) => t.name === "PickSocket.scale")) c.tracks.push(new T.VectorKeyframeTrack("PickSocket.scale", [0, c.duration], [1, 1, 1, 1, 1, 1]));
  const flat = new T.MeshBasicMaterial({ map: material.map, side: T.DoubleSide }); // the spark is its own light
  const white = new T.MeshBasicMaterial({ side: T.DoubleSide }); // the flash of the blow: pale with a dark rim, so it reads on gold, on blue and on grass
  const trail = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide });
  const halo = new T.MeshBasicMaterial({ color: 0xffc928, transparent: true, opacity: 0.8, depthWrite: false });
  const ringGeometry = new T.RingGeometry(0.4, 0.5, 8);
  const root = new T.Group(); root.name = "golden-pickaxes";
  const pool = (geometry, mat, count) => { const m = new T.InstancedMesh(geometry, mat, count); m.frustumCulled = false; m.count = 0; root.add(m); return m; };
  const chipMesh = pool(parts.Chip, material, strikes * effects.chips), sparkMesh = pool(parts.Spark, flat, strikes * effects.rays + pickups * 3);
  const flashMesh = pool(parts.Spark, white, strikes * 2);
  const rewardMesh = pool(parts.Pickaxe, material, pickups), haloMesh = pool(ringGeometry, halo, pickups);
  const hits = Array(strikes).fill(null), rewards = Array(pickups).fill(null), hands = new Set();
  const o = new T.Object3D(), eye = new T.Quaternion();
  let turn = 0, now = 0, gone = false;

  const put = (mesh, x, y, z, scale) => { o.position.set(x, y, z); o.scale.setScalar(scale); o.updateMatrix(); mesh.setMatrixAt(mesh.count++, o.matrix); };
  const PALE = new T.Color(0xf4fcff), RIM = new T.Color(0x1b1650), near = new T.Vector3();
  const flash = (h, size, roll) => { // it stands 12 cm in front of the stone
    for (const [tint, grow, lift] of [[RIM, 1.4, 0.12], [PALE, 1, 0.14]]) {
      near.set(0, 0, lift).applyQuaternion(eye); o.quaternion.copy(eye); o.rotateZ(roll);
      flashMesh.setColorAt(flashMesh.count, tint); put(flashMesh, h.x + near.x, h.y + near.y, h.z + near.z, size * grow);
    }
    flashMesh.instanceColor.needsUpdate = true;
  };
  const star = (x, y, z, size, roll = 0) => { o.quaternion.copy(eye); o.rotateZ(roll); put(sparkMesh, x, y, z, size); };

  function equip(model, who) {
    const facing = mining.characters[who], arm = model.getObjectByName("ArmL");
    if (!facing || !arm) throw new Error("equip needs the model of player-1 or player-2 and its name");
    const socket = new T.Object3D(), pickaxe = new T.Mesh(parts.Pickaxe, material), swing = facing.clips.MineSwing, n = swing.arc.length;
    socket.name = facing.socket.name; socket.position.fromArray(facing.socket.position); socket.quaternion.fromArray(facing.socket.quaternion); socket.scale.setScalar(0);
    socket.add(pickaxe); arm.add(socket);
    // The golden arc: flat steps between the places of the head, white at the point and gold inside
    const g = new T.BufferGeometry(), color = new T.BufferAttribute(new Float32Array((n - 1) * 8 * 4), 4), at = [], index = [];
    for (let i = 0; i < n - 1; i++) for (const [outer, inner] of [[0, 0.45], [0.45, 1]]) { // two bands
      const mix = (k, f) => swing.arc[k][0].map((v, c) => v + (swing.arc[k][1][c] - v) * f), b = at.length / 3;
      at.push(...mix(i, outer), ...mix(i + 1, outer), ...mix(i + 1, inner), ...mix(i, inner)); index.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    g.setAttribute("position", new T.BufferAttribute(new Float32Array(at), 3)); g.setAttribute("color", color); g.setIndex(index);
    const arc = new T.Mesh(g, trail); arc.frustumCulled = false; arc.visible = false; model.add(arc);
    const body = model.getObjectByName("Body") ?? arm;
    for (const m of [socket, pickaxe, arc]) m.layers.mask = body.layers.mask;
    let start = null;
    const hand = {
      socket, pickaxe, arc, clips: Object.fromEntries(clips[who].map((c) => [c.name, c])),
      /** Where the point lands on tick 18, in world space, for this place of the model. */
      strikePoint(target = new T.Vector3()) { model.updateWorldMatrix(true, false); return target.fromArray(swing.strikePoint).applyMatrix4(model.matrixWorld); },
      swing(tick) { start = tick; },
      sample(tick) {
        pickaxe.visible = socket.scale.x > 0.01;
        const age = start == null || reducedMotion ? -1 : tick - start - (swing.cues.strike - 3), head = Math.min(n - 1, age * (n - 1) / 3);
        arc.visible = age > 0 && age < 9;
        if (!arc.visible) return;
        for (let i = 0; i < n - 1; i++) {
          const back = head - i, fresh = back < 0 ? 0 : Math.ceil(4 * Math.max(0, 1 - back / (n - 1) * 0.8 - Math.max(0, age - 3) / 6)) / 4; // four steps, no soft fade
          for (let v = 0; v < 8; v++) color.setXYZW(i * 8 + v, 1, v < 4 ? 0.88 : 0.62, v < 4 ? 0.36 : 0.04, fresh * (v < 4 ? 1 : 0.8));
        }
        color.needsUpdate = true;
      },
      remove() { socket.removeFromParent(); arc.removeFromParent(); g.dispose(); hands.delete(hand); },
    };
    hands.add(hand);
    return hand;
  }

  const kit = {
    root, facts, mining, equip,
    get active() { return hits.filter(Boolean).length; },
    /** point: where the pickaxe landed. from: a place on the side of the hero. floor: height on which the chips come to rest. */
    strike({ tick, point, from = { x: point.x, z: point.z + 1 }, floor = 0, seed = 1 }) {
      hits[turn++ % strikes] = { tick, x: point.x, y: point.y, z: point.z, floor, seed, plan: planStrike(seed, Math.atan2(from.x - point.x, from.z - point.z)) };
    },
    pickup(slot, at) {
      if (!Number.isInteger(slot) || slot < 0 || slot >= pickups) throw new RangeError("pickup slot must be 0 to " + (pickups - 1));
      rewards[slot] = at ? { x: at.x, y: at.y ?? 0, z: at.z } : null;
    },
    /** The stars turn to the camera. Call it before sample when the camera moves. */
    view(camera) { camera.getWorldQuaternion(eye); },
    sample(tick) {
      now = tick;
      chipMesh.count = sparkMesh.count = flashMesh.count = rewardMesh.count = haloMesh.count = 0;
      for (const h of hits) {
        if (!h) continue;
        const age = tick - h.tick;
        for (const c of h.plan) {
          const p = chipAt(c, age, h.y - h.floor, reducedMotion);
          if (p) { o.rotation.set(p.turn, p.turn * 0.7, 0); put(chipMesh, h.x + p.x, h.y + p.y, h.z + p.z, p.scale); }
        }
        if (age < 0 || age >= effects.spark) continue;
        const f = age / effects.spark;
        if (reducedMotion) { flash(h, 0.5, 0); continue; } // one quiet star that does not grow
        flash(h, [0.55, 0.85, 0.82, 0.74, 0.62, 0.5, 0.36, 0.24, 0.14][Math.floor(age)] ?? 0.1, (h.seed % 4) * 0.2);
        for (let i = 0; i < effects.rays; i++) { // small stars that fly out in a ring round the big one
          const a = i / effects.rays * TAU + h.seed, d = 0.2 + 0.7 * (1 - (1 - f) ** 2);
          o.position.set(Math.cos(a) * d, Math.sin(a) * d, 0.05).applyQuaternion(eye);
          star(h.x + o.position.x, h.y + o.position.y, h.z + o.position.z, 0.28 * (1 - f));
        }
      }
      rewards.forEach((p, i) => {
        if (!p) return;
        const t = tick + i * 40, spin = reducedMotion ? 0.7 : t / 110 * TAU, y = p.y + 0.56 + (reducedMotion ? 0 : 0.05 * Math.sin(t / 70 * TAU));
        o.rotation.set(0, spin, 0); o.rotateZ(-0.38); put(rewardMesh, p.x, y, p.z, BIG); // larger than in the hand, so the high camera sees it
        o.rotation.set(-Math.PI / 2, 0, 0); put(haloMesh, p.x, p.y + 0.03, p.z, reducedMotion ? 1 : 1 + 0.12 * Math.sin(t / 35 * TAU));
        const tips = [[0, 0.58, -0.40], [0, 0.58, 0.40], [0, 0.70, 0]]; // the glint walks from tip to tip
        tips.forEach((q, k) => {
          const beat = reducedMotion ? (k ? 0 : 0.5) : Math.max(0, 1 - Math.abs(((t + k * 30) % 90) - 9) / 9);
          if (!beat) return;
          o.rotation.set(0, spin, 0); o.rotateZ(-0.38); o.position.set(...q).multiplyScalar(BIG).applyQuaternion(o.quaternion);
          star(p.x + o.position.x, y + o.position.y, p.z + o.position.z, 0.7 * beat);
        });
      });
      for (const m of [chipMesh, sparkMesh, flashMesh, rewardMesh, haloMesh]) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; }
      for (const h of hands) h.sample(tick);
    },
    read() { return { tick: now, strikes: hits.filter((h) => h && now - h.tick < effects.end).length, pickups: rewards.map(Boolean), hands: hands.size }; },
    clear() { hits.fill(null); rewards.fill(null); turn = 0; for (const h of hands) h.swing(null); kit.sample(now); },
    dispose() {
      if (gone) return; gone = true;
      for (const h of [...hands]) h.remove();
      root.removeFromParent();
      for (const m of [chipMesh, sparkMesh, flashMesh, rewardMesh, haloMesh]) m.dispose();
      for (const g of [...Object.values(parts), ringGeometry]) g.dispose();
      for (const t of new Set([material.map, material.emissiveMap])) t?.dispose();
      for (const m of [material, flat, white, trail, halo]) m.dispose();
    },
  };
  kit.sample(0);
  return kit;
}

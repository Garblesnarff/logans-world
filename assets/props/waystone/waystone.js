// Waystone kit for Three.js: a stone base with an open socket under the editable rune cube.
// Pass Three and GLTFLoader in, so this folder needs no packages of its own.
//
//   const stones = await createWaystones(T, GLTFLoader, { capacity: 16 });
//   scene.add(stones.root);
//   const id = stones.add({ x: 2, z: 1, seed: 7 });
//   stones.coreMatrix(id, cube.matrix);     // the cube stays yours: this kit never holds, hides or cuts it
//   stones.dress(id, "broken");             // the caller decides when. The kit holds no damage state
//   stones.burst(id, { tick });             // chips fly, settle and clear
//   stones.sample(tick);                    // once per drawn frame
//   stones.dispose();
//
// It never reads a clock. The same calls and the same tick give the same picture.
import facts from "./waystone.json" with { type: "json" };
export { facts };

const TAU = Math.PI * 2;
export const chips = Object.freeze({ perBurst: 26, dust: 8, bursts: 16, settled: 62, clear: 150, end: 178, still: 72 });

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

/** What one seed looks like. Pure. The body turns by quarter turns only, so the pins always fit the cube. */
export function look(seed) {
  const r = random(Math.imul(seed, 0x9e3779b1) ^ 0x5bd1e995), pick = (n) => Math.floor(r() * n);
  return { variant: facts.variants[pick(4)], turn: pick(4), grass: facts.variants[pick(4)], grassTurn: r() * TAU / 40 - TAU / 80 + pick(4) * TAU / 4, tone: 0.93 + 0.1 * r(), warm: r() };
}

/**
 * Flight plan of one burst in the frame of its waystone. Pure: the seed decides everything.
 * point is null for chips of the base, or a place on the cube in metres from the ground under it.
 */
export function planBurst(seed, point = null) {
  const r = random(Math.imul(seed, 0x2545f491) ^ 0x1b873593), out = [];
  const aim = point ? Math.atan2(point.x, point.z) : 0, inner = point ? 0.9 : 0.8;
  const solid = chips.perBurst - chips.dust;
  for (let i = 0; i < solid; i++) {
    const a = point ? aim + (r() - 0.5) * 2.2 : (i + r() * 0.8) / solid * TAU;
    const size = (i % 5 ? 0.07 + 0.08 * r() : 0.17 + 0.05 * r()) * (point ? 0.8 : 1), far = 1.02 + 0.5 * r(), near = inner + (far - inner) * 0.6;
    const from = point ? [point.x + Math.sin(a) * 0.04, point.y, point.z + Math.cos(a) * 0.04] : [Math.sin(a) * 0.5, facts.core.seat - 0.06 + 0.06 * r(), Math.cos(a) * 0.5];
    const at = (d) => [Math.sin(a) * d, size * 0.26, Math.cos(a) * d];
    const first = 26 + Math.floor(10 * r()), second = 10 + Math.floor(4 * r()), third = 6;
    out.push({
      size, spin: (r() < 0.5 ? -1 : 1) * (5 + 6 * r()), yaw: r() * TAU, shade: 0.86 + 0.26 * r(), delay: Math.floor(3 * r()),
      path: [from, at(near), at(near + (far - near) * 0.72), at(far)], ticks: [first, second, third], rise: [0.5 + 0.5 * r(), 0.1 + 0.05 * r(), 0.03],
    });
  }
  for (let i = 0; i < chips.dust; i++) { // short puffs of stone dust. They leave long before the chips rest
    const a = point ? aim + (r() - 0.5) * 2 : (i + r()) / chips.dust * TAU, d = point ? 0.06 : 0.46;
    out.push({ dust: true, size: (0.12 + 0.09 * r()) * (point ? 0.6 : 1), yaw: r() * TAU, shade: 1.12, ticks: 16 + Math.floor(12 * r()),
      from: [(point?.x ?? 0) + Math.sin(a) * d, point?.y ?? facts.core.seat - 0.12, (point?.z ?? 0) + Math.cos(a) * d], drift: [Math.sin(a) * 0.4, 0.16 + 0.16 * r(), Math.cos(a) * 0.4] });
  }
  return out;
}

/** One chip at an age in ticks: { x, y, z, tilt, yaw, scale }, or null when it does not show. Pure. */
export function chipAt(chip, age, reduced = false) {
  if (age < 0 || age >= (reduced ? chips.still : chips.end)) return null;
  if (chip.dust) {
    if (reduced || age >= chip.ticks) return null;
    const f = age / chip.ticks, go = 1 - (1 - f) ** 2;
    return { x: chip.from[0] + chip.drift[0] * go, y: chip.from[1] + chip.drift[1] * go, z: chip.from[2] + chip.drift[2] * go, tilt: 0, yaw: chip.yaw + f, scale: chip.size * (f < 0.25 ? 0.4 + 2.4 * f : (1 - f) / 0.75) };
  }
  const rest = chip.path[3];
  if (reduced) return { x: rest[0], y: rest[1], z: rest[2], tilt: 0, yaw: chip.yaw, scale: chip.size };
  let t = Math.max(0, age - chip.delay);
  const total = chip.ticks[0] + chip.ticks[1] + chip.ticks[2], turned = Math.min(1, t / total);
  const out = { x: rest[0], y: rest[1], z: rest[2], tilt: chip.spin * (1 - turned) ** 2, yaw: chip.yaw + chip.spin * 0.3 * turned, scale: chip.size };
  for (let k = 0; k < 3; k++) {
    if (t < chip.ticks[k]) {
      const f = t / chip.ticks[k], a = chip.path[k], b = chip.path[k + 1];
      out.x = a[0] + (b[0] - a[0]) * f;
      out.y = a[1] + (b[1] - a[1]) * f + 4 * chip.rise[k] * f * (1 - f);
      out.z = a[2] + (b[2] - a[2]) * f;
      break;
    }
    t -= chip.ticks[k];
  }
  if (age > chips.clear) { // sinks and shrinks into the grass
    const k = 1 - (age - chips.clear) / (chips.end - chips.clear);
    out.scale *= k;
    out.y -= chip.size * 0.3 * (1 - k);
  }
  return out;
}

export async function createWaystones(T, GLTFLoader, options = {}) {
  const { capacity = 16, reducedMotion = false } = options;
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 256) throw new RangeError("capacity must be 1 to 256");
  const loader = new GLTFLoader(), source = {}, loose = [];
  let map = null;
  // Literal addresses: a bundler only emits a file when it can read its name here.
  const files = await Promise.all([new URL("./stone.glb", import.meta.url), new URL("./grass.glb", import.meta.url)].map((u) => loader.loadAsync(u.href)));
  for (const { scene } of files) scene.traverse((n) => {
    if (!n.isMesh) return;
    source[n.name] = n.geometry;
    map ??= n.material.map;
    loose.push(n.geometry, n.material);
  });

  const wind = { uTime: { value: 0 }, uWind: { value: reducedMotion ? 0 : 1 } };
  const stoneMaterial = new T.MeshLambertMaterial({ vertexColors: true, flatShading: true, map });
  const chipMaterial = new T.MeshLambertMaterial({ vertexColors: true, flatShading: true, map });
  const grassMaterial = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
  grassMaterial.onBeforeCompile = (shader) => { // the same gust as the meadow round it. Blades are lit from above on both sides
    Object.assign(shader.uniforms, wind);
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime, uWind;").replace("#include <begin_vertex>", `#include <begin_vertex>
{ mat3 r = mat3(batchingMatrix); vec3 at = batchingMatrix[3].xyz + r * vec3(position.x, 0., position.z);
  float gust = sin(at.x * .55 + at.z * .35 - uTime * 1.25) * .6 + sin(at.x * 1.7 - at.z * 1.1 - uTime * 2.3) * .25 + .35;
  transformed += transpose(r) * vec3(.8, 0., .35) * gust * .085 * uWind * color.a; }`);
    shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;");
  };
  grassMaterial.customProgramCacheKey = () => "waystone-grass";

  /** One draw call for every waystone, whatever its variant and dressing. */
  function batch(names, material) {
    const sum = (f) => names.reduce((n, k) => n + f(source[k]), 0);
    const mesh = new T.BatchedMesh(capacity, sum((g) => g.attributes.position.count), sum((g) => g.index.count), material);
    mesh.receiveShadow = true;
    mesh.sortObjects = false;
    mesh.frustumCulled = false; // the whole-batch sphere is stale after add(). Each stone is still culled by perObjectFrustumCulled
    const ids = Object.fromEntries(names.map((k) => [k, mesh.addGeometry(source[k])]));
    return { mesh, ids };
  }
  const bodies = batch(facts.states.flatMap((s) => facts.variants.map((v) => `${s}-${v}`)), stoneMaterial);
  const plants = batch(facts.variants.map((v) => "grass-" + v), grassMaterial);
  bodies.mesh.castShadow = true;
  const slots = chips.bursts, pool = new T.InstancedMesh(source.chip, chipMaterial, slots * chips.perBurst);
  pool.setColorAt(0, new T.Color(1, 1, 1));
  pool.instanceMatrix.setUsage(T.DynamicDrawUsage);
  pool.frustumCulled = false;
  pool.receiveShadow = true;
  pool.count = 0;
  pool.visible = false;
  for (const x of loose) if (x !== source.chip) x.dispose();

  const root = new T.Group();
  root.name = "Waystones";
  root.add(bodies.mesh, plants.mesh, pool);
  bodies.mesh.name = "WaystoneBodies"; plants.mesh.name = "WaystoneGrass"; pool.name = "WaystoneChips";

  const items = new Map(), live = [];
  const m = new T.Matrix4(), m2 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), v = new T.Vector3(), one = new T.Vector3(1, 1, 1), color = new T.Color();
  const pale = [new T.Color(0x7a6c78), new T.Color(0xe4d6bd)], blue = [new T.Color(0x3f7f8f), new T.Color(0x8fe6d4)];
  let next = 0, disposed = false;
  const need = (id) => { const item = items.get(id); if (!item) throw new RangeError("Unknown waystone " + id); return item; };
  const place = (x, y, z, yaw) => new T.Matrix4().compose(v.set(x, y, z), q.setFromEuler(e.set(0, yaw, 0)), one);

  return {
    root,
    get size() { return items.size; },
    get activeChips() { return pool.count; },
    /** Adds one waystone and returns its number. seed decides its look. */
    add({ x = 0, y = 0, z = 0, yaw = 0, seed = 0, dressing = "intact" } = {}) {
      if (disposed) throw new Error("disposed");
      if (items.size >= capacity) throw new RangeError("No room for another waystone");
      if (!facts.states.includes(dressing)) throw new RangeError("Unknown dressing " + dressing);
      const style = look(seed), id = next++;
      const body = bodies.mesh.addInstance(bodies.ids[`${dressing}-${style.variant}`]), grass = plants.mesh.addInstance(plants.ids["grass-" + style.grass]);
      bodies.mesh.setMatrixAt(body, place(x, y, z, yaw + style.turn * TAU / 4));
      plants.mesh.setMatrixAt(grass, place(x, y, z, yaw + style.grassTurn));
      bodies.mesh.setColorAt(body, color.setRGB(style.tone, style.tone * (0.985 + 0.015 * style.warm), style.tone * (1.02 - 0.06 * style.warm)));
      items.set(id, { body, grass, style, seed, dressing, matrix: place(x, y, z, yaw), bursts: 0 });
      return id;
    },
    remove(id) {
      const item = need(id);
      bodies.mesh.deleteInstance(item.body);
      plants.mesh.deleteInstance(item.grass);
      for (let i = live.length; i--;) if (live[i].id === id) live.splice(i, 1);
      items.delete(id);
    },
    /** "intact" | "empty" | "broken". Any order, any number of times. */
    dress(id, dressing) {
      const item = need(id);
      if (!facts.states.includes(dressing)) throw new RangeError("Unknown dressing " + dressing);
      item.dressing = dressing;
      bodies.mesh.setGeometryIdAt(item.body, bodies.ids[`${dressing}-${item.style.variant}`]);
    },
    read(id) { const { style, seed, dressing } = need(id); return { ...style, seed, dressing }; },
    /** Where the 512 mm cube stands, in the space of root. Writes into target and returns it. */
    coreMatrix(id, target = new T.Matrix4()) { return target.copy(need(id).matrix).multiply(m2.makeTranslation(...facts.core.centre)); },
    /**
     * Throws stone chips. pointMm is a hit on the cube in its own 0 to 511 millimetres: then the chips have its colour.
     * Without it the chips come from the rim of the base. The oldest burst ends early when all slots are in use.
     */
    burst(id, { tick, pointMm = null, seed } = {}) {
      const item = need(id);
      if (!Number.isFinite(tick)) throw new RangeError("burst needs a tick");
      const at = pointMm && { x: pointMm.x / 1000 - 0.256, y: pointMm.y / 1000 - 0.256 + facts.core.centre[1], z: pointMm.z / 1000 - 0.256 };
      if (live.length >= slots) live.shift();
      live.push({ id, tick, matrix: item.matrix, tint: at ? blue : pale, plan: planBurst(seed ?? Math.imul(item.seed + 1, 7919) + item.bursts++, at) });
    },
    /** Shows the kit at a simulation tick. A paused game sends the same tick again. */
    sample(tick) {
      wind.uTime.value = tick / 60;
      let n = 0;
      for (let i = live.length; i--;) if (tick - live[i].tick >= (reducedMotion ? chips.still : chips.end)) live.splice(i, 1);
      for (const b of live) for (const chip of b.plan) {
        const c = chipAt(chip, tick - b.tick, reducedMotion);
        if (!c) continue;
        m.compose(v.set(c.x, c.y, c.z), q.setFromEuler(e.set(c.tilt, c.yaw, c.tilt * 0.6)), one).scale(v.setScalar(c.scale)).premultiply(b.matrix);
        pool.setMatrixAt(n, m);
        pool.setColorAt(n++, color.lerpColors(b.tint[0], b.tint[1], (chip.shade - 0.86) / 0.26));
      }
      pool.count = n;
      pool.visible = n > 0;
      if (n) pool.instanceMatrix.needsUpdate = pool.instanceColor.needsUpdate = true;
    },
    /** Ends every burst now. */
    clear() { live.length = 0; pool.count = 0; pool.visible = false; },
    /** Frees everything that this kit made and leaves the scene. Safe to call twice. */
    dispose() {
      if (disposed) return;
      disposed = true;
      root.removeFromParent();
      items.clear();
      live.length = 0;
      bodies.mesh.dispose(); plants.mesh.dispose(); pool.dispose(); source.chip.dispose();
      stoneMaterial.dispose(); grassMaterial.dispose(); chipMaterial.dispose(); map.dispose();
    },
  };
}

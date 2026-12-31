// A small modular piece of Mars: floors, rocks, a lava pool and a spring of ice water. For previews and for a first arena. It decides no layout.
//
//   const mars = await createMars(T, GLTFLoader, { modules: [{ name: "FloorA", x: 0, z: 0 }, ...], pools: [{ x, z }], springs: [{ x, z, turn }] });
//   scene.add(mars.root);
//   mars.pour({ tick, from: { x, y, z }, to: { x, y, z } });   // water flies in a curve and gives steam where it lands
//   mars.mix(0, { tick });                                     // pool 0: the mixture grows over the lava
//   mars.lava(0);                                              // pool 0 is lava again
//   mars.view(camera); mars.sample(tick);
//
// The game decides when there is enough water. This kit only draws it.
import facts from "./dragon.json" with { type: "json" };
import { createFx, mix, rand, step, TAU } from "./fx.js";
const M = facts.mars, FLY = 26, POURS = 4, BUBBLES = 9, STEAM = 16; // a pour has at most one drop for each tick of its flight

export async function createMars(T, GLTFLoader, { modules = [], pools = [], springs = [], reducedMotion = false } = {}) {
  const root = new T.Group(), parts = {}, own = new Set(), old = new Set(); root.name = "mars";
  const [model, fx] = await Promise.all([new GLTFLoader().loadAsync(new URL("./mars.glb", import.meta.url).href), createFx(T, GLTFLoader, root, { Blob: POURS * (FLY + 1) + BUBBLES * pools.length, Puff: POURS * 3 + STEAM * pools.length })]);
  model.scene.traverse((n) => { if (n.isMesh) { parts[n.name] = n.geometry; own.add(n.geometry); old.add(n.material); } });
  const lit = new T.MeshLambertMaterial({ vertexColors: true, flatShading: true }), bright = new T.MeshBasicMaterial({ vertexColors: true }), o = new T.Object3D(); for (const m of [lit, bright, ...old]) own.add(m);
  const all = [...modules, ...pools.map((p) => ({ ...p, name: "Rim" })), ...springs.map((p) => ({ ...p, name: "Spring" }))], put = (mesh, i, p, y = 0) => { o.position.set(p.x, (p.y ?? 0) + y, p.z); o.rotation.y = p.turn ?? 0; o.scale.setScalar(p.size ?? 1); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); };
  const made = [], batch = (name, list, material, y) => { if (!parts[name]) throw new Error("no module " + name); const m = new T.InstancedMesh(parts[name], material, list.length); m.name = name; list.forEach((p, i) => put(m, i, p, y)); m.computeBoundingSphere(); m.receiveShadow = material === lit; m.castShadow = /^(Rock|Spire|Spring|Rim)/.test(name); root.add(m); made.push(m); return m; };
  for (const name of new Set(all.map((p) => p.name))) batch(name, all.filter((p) => p.name === name), lit, 0);
  if (pools.length) batch("Lava", pools, bright, M.pool.surface); if (springs.length) batch("Water", springs, bright, M.spring.basin[1]);
  const tops = pools.map((p) => { const m = new T.Mesh(parts.Mixture, lit); m.name = "Mixture"; m.position.set(p.x, M.pool.surface + 0.015, p.z); m.visible = false; m.receiveShadow = true; root.add(m); return m; });
  let mixed = pools.map(() => null), pours = [];
  const need = (i) => { if (!pools[i]) throw new RangeError("no pool " + i); }, num = (n) => { if (!Number.isFinite(n)) throw new TypeError("a number is missing"); return n; };
  const steam = (seed, x, y, z, t, long, size, color = 0xffffff, up = 2.6) => { if (t < 0 || t >= long) return; const f = t / long, a = rand(seed, 0, 1) * TAU; fx.emit("Puff", x + Math.sin(a) * 0.5 * f, y + up * f * (reducedMotion ? 0.35 : 1), z + Math.cos(a) * 0.5 * f, size * (0.4 + 0.9 * step(0, 0.5, f)) * (1 - step(0.5, 1, f)), color, { turn: a }); };
  const kit = {
    root,
    /** ticks: how long the water runs. */
    pour({ tick, from, to, ticks = 60 }) { for (const p of [from, to]) for (const k of ["x", "y", "z"]) num(p?.[k]); num(tick); if (pours.length >= POURS) pours.shift(); pours.push({ tick, from: { ...from }, to: { ...to }, ticks }); return tick + FLY; },
    mix(i, { tick }) { need(i); mixed[i] = num(tick); },
    lava(i) { need(i); mixed[i] = null; },
    view(camera) { fx.view(camera); },
    sample(tick) {
      fx.begin();
      pools.forEach((p, i) => {
        const t = mixed[i] === null ? -1 : tick - mixed[i], f = t < 0 ? 0 : step(0, M.pool.mixTicks, t), r = M.pool.radius * f, y = M.pool.surface; tops[i].visible = f > 0; tops[i].scale.set(Math.max(0.01, f), 1, Math.max(0.01, f));
        for (let b = 0; b < BUBBLES; b++) { // bubbles: they swell and are gone
          const long = 70 + 30 * rand(i, b, 0), k = (tick + rand(i, b, 1) * long) / long, n = Math.floor(k), s = k - n, a = rand(i, b * 31 + (n % 97), 2) * TAU, far = Math.sqrt(rand(i, b * 17 + (n % 89), 3)) * (M.pool.radius - 0.35), goo = far < r;
          fx.emit("Blob", p.x + Math.sin(a) * far, y, p.z + Math.cos(a) * far, (reducedMotion ? 0.5 : 0.95) * step(0, 0.8, s) * (s < 0.93 ? 1 : 0), goo ? 0xb068ea : b % 2 ? 0xffd23c : 0xff8a1e, { flat: 0.7 });
        }
        if (f > 0) for (let b = 0; b < STEAM; b++) { const long = 60, k = t - (b * long) / STEAM; if (k < 0 || (f === 1 && b % 4)) continue; const n = Math.floor(k / long), a = rand(i + 3, b + n * 16, 0) * TAU, strong = f < 1 ? 1.5 : 0.5, at = f < 1 ? r : Math.sqrt(rand(i + 3, b + n * 16, 1)) * r; steam(b, p.x + Math.sin(a) * at, y, p.z + Math.cos(a) * at, k % long, long, strong); }
      });
      for (const w of pours) for (let i = 0; i < w.ticks; i++) {
        const t = tick - w.tick - i, f = t / FLY; if (t < 0 || f > 1.6) continue; const x = mix(w.from.x, w.to.x, Math.min(1, f)), z = mix(w.from.z, w.to.z, Math.min(1, f)), s = rand(5, i, 0);
        if (f <= 1) fx.emit("Blob", x + (s - 0.5) * 0.3, mix(w.from.y, w.to.y, f) + (reducedMotion ? 0 : 5.2 * f * (1 - f)), z + (rand(5, i, 1) - 0.5) * 0.3, 0.85 + 0.5 * s, i % 5 ? 0x4db4f5 : 0xd6f3ff, { turn: i }); else if (i % 8 === 0) steam(i, w.to.x + (s - 0.5) * 0.8, w.to.y, w.to.z + (rand(5, i, 1) - 0.5) * 0.8, t - FLY, FLY * 0.6, 1.5);
      }
      fx.end();
    },
    clear() { mixed = pools.map(() => null); pours = []; for (const m of tops) m.visible = false; fx.begin(); fx.end(); },
    dispose() { kit.clear(); root.removeFromParent(); fx.dispose(); for (const m of made) m.dispose(); for (const x of own) x.dispose(); },
  };
  return kit;
}

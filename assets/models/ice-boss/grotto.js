// A small modular piece of frozen ground: floors, blocks of ice, a crack with lava and a source of water. For previews and for a first arena. It decides no layout.
//
//   const grotto = await createGrotto(T, GLTFLoader, { modules: [{ name: "FloorA", x: 0, z: 0 }, ...], cracks: [{ x, z, turn }], springs: [{ x, z, turn }] });
//   scene.add(grotto.root);
//   grotto.pour({ tick, from: { x, y, z }, to: { x, y, z } });   // water flies in a curve and gives steam where it lands
//   grotto.mix(0, { tick });                                     // crack 0: the mixture grows over the lava
//   grotto.lava(0);                                              // crack 0 is lava again
//   const holes = grotto.holes();                                // for createIceFloor: no ice grows here
//   grotto.view(camera); grotto.sample(tick);
//
// The game decides when there is enough water. This kit only draws it.
import facts from "./ice-boss.json" with { type: "json" };
import { createFx, mix, rand, step, TAU } from "./fx.js";
const G = facts.grotto, C = G.crack, FLY = 26, POURS = 4, BUBBLES = 9, STEAM = 16; // a pour has at most one drop for each tick of its flight

export async function createGrotto(T, GLTFLoader, { modules = [], cracks = [], springs = [], reducedMotion = false } = {}) {
  const root = new T.Group(), parts = {}, own = new Set(), old = new Set(); root.name = "grotto";
  const [model, fx] = await Promise.all([new GLTFLoader().loadAsync(new URL("./grotto.glb", import.meta.url).href), createFx(T, GLTFLoader, root, { Blob: POURS * (FLY + 1) + BUBBLES * cracks.length, Puff: POURS * 3 + STEAM * cracks.length })]);
  model.scene.traverse((n) => { if (n.isMesh) { parts[n.name] = n.geometry; own.add(n.geometry); old.add(n.material); } });
  const lit = new T.MeshLambertMaterial({ vertexColors: true, flatShading: true }), bright = new T.MeshBasicMaterial({ vertexColors: true }), o = new T.Object3D(); for (const m of [lit, bright, ...old]) own.add(m);
  const all = [...modules, ...cracks.map((p) => ({ ...p, name: "Rim" })), ...springs.map((p) => ({ ...p, name: "Spring" }))], put = (mesh, i, p, y = 0) => { o.position.set(p.x, (p.y ?? 0) + y, p.z); o.rotation.y = p.turn ?? 0; o.scale.setScalar(p.size ?? 1); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); };
  const made = [], batch = (name, list, material, y) => { if (!parts[name]) throw new Error("no module " + name); const m = new T.InstancedMesh(parts[name], material, list.length); m.name = name; list.forEach((p, i) => put(m, i, p, y)); m.computeBoundingSphere(); m.receiveShadow = material === lit; m.castShadow = /^(Block|Spire|Spring|Rim)/.test(name); root.add(m); made.push(m); return m; };
  for (const name of new Set(all.map((p) => p.name))) batch(name, all.filter((p) => p.name === name), lit, 0);
  if (cracks.length) batch("Lava", cracks, bright, C.surface); if (springs.length) batch("Water", springs, bright, G.spring.basin[1]);
  const tops = cracks.map((p) => { const m = new T.Mesh(parts.Mixture, lit); m.name = "Mixture"; m.position.set(p.x, (p.y ?? 0) + C.surface + 0.015, p.z); m.rotation.y = p.turn ?? 0; m.visible = false; m.receiveShadow = true; root.add(m); return m; });
  let mixed = cracks.map(() => null), pours = [];
  const need = (i) => { if (!cracks[i]) throw new RangeError("no crack " + i); }, num = (n) => { if (!Number.isFinite(n)) throw new TypeError("a number is missing"); return n; };
  const on = (p, a, far) => { const x = Math.sin(a) * far * C.long, z = Math.cos(a) * far * C.wide, c = Math.cos(p.turn ?? 0), s = Math.sin(p.turn ?? 0); return [p.x + x * c + z * s, p.z - x * s + z * c]; }; // far 1: the edge of the lava
  const steam = (seed, x, y, z, t, long, size, color = 0xffffff, up = 2.6) => { if (t < 0 || t >= long) return; const f = t / long, a = rand(seed, 0, 1) * TAU; fx.emit("Puff", x + Math.sin(a) * 0.5 * f, y + up * f * (reducedMotion ? 0.35 : 1), z + Math.cos(a) * 0.5 * f, size * (0.4 + 0.9 * step(0, 0.5, f)) * (1 - step(0.5, 1, f)), color, { turn: a }); };
  const kit = {
    root,
    /** The places without ice, for the floor and for the rules. */
    holes() { return cracks.map((p, i) => ({ x: p.x, z: p.z, turn: p.turn ?? 0, long: C.long, wide: C.wide, mixed: mixed[i] !== null })); },
    /** ticks: how long the water runs. */
    pour({ tick, from, to, ticks = 60 }) { for (const p of [from, to]) for (const k of ["x", "y", "z"]) num(p?.[k]); num(tick); if (pours.length >= POURS) pours.shift(); pours.push({ tick, from: { ...from }, to: { ...to }, ticks }); return tick + FLY; },
    mix(i, { tick }) { need(i); mixed[i] = num(tick); },
    lava(i) { need(i); mixed[i] = null; },
    view(camera) { fx.view(camera); },
    sample(tick) {
      fx.begin();
      cracks.forEach((p, i) => {
        const t = mixed[i] === null ? -1 : tick - mixed[i], f = t < 0 ? 0 : step(0, C.mixTicks, t), y = (p.y ?? 0) + C.surface; tops[i].visible = f > 0; tops[i].scale.set(Math.max(0.01, f), 1, Math.max(0.01, f));
        for (let b = 0; b < BUBBLES; b++) { // bubbles: they swell and are gone
          const long = 70 + 30 * rand(i, b, 0), k = (tick + rand(i, b, 1) * long) / long, n = Math.floor(k), s = k - n, a = rand(i, b * 31 + (n % 97), 2) * TAU, far = Math.sqrt(rand(i, b * 17 + (n % 89), 3)) * 0.82, goo = far < f, [x, z] = on(p, a, far);
          fx.emit("Blob", x, y, z, (reducedMotion ? 0.5 : 0.85) * step(0, 0.8, s) * (s < 0.93 ? 1 : 0), goo ? 0xb068ea : b % 2 ? 0xffd23c : 0xff8a1e, { flat: 0.7 });
        }
        if (f > 0) for (let b = 0; b < STEAM; b++) { const long = 60, k = t - (b * long) / STEAM; if (k < 0 || (f === 1 && b % 4)) continue; const n = Math.floor(k / long), a = rand(i + 3, b + n * 16, 0) * TAU, [x, z] = on(p, a, f < 1 ? f : Math.sqrt(rand(i + 3, b + n * 16, 1))); steam(b, x, y, z, k % long, long, f < 1 ? 1.4 : 0.5); }
      });
      for (const w of pours) for (let i = 0; i < w.ticks; i++) {
        const t = tick - w.tick - i, f = t / FLY; if (t < 0 || f > 1.6) continue; const x = mix(w.from.x, w.to.x, Math.min(1, f)), z = mix(w.from.z, w.to.z, Math.min(1, f)), s = rand(5, i, 0);
        if (f <= 1) fx.emit("Blob", x + (s - 0.5) * 0.3, mix(w.from.y, w.to.y, f) + (reducedMotion ? 0 : 5.2 * f * (1 - f)), z + (rand(5, i, 1) - 0.5) * 0.3, 0.85 + 0.5 * s, i % 5 ? 0x4db4f5 : 0xd6f3ff, { turn: i }); else if (i % 8 === 0) steam(i, w.to.x + (s - 0.5) * 0.8, w.to.y, w.to.z + (rand(5, i, 1) - 0.5) * 0.8, t - FLY, FLY * 0.6, 1.5);
      }
      fx.end();
    },
    clear() { mixed = cracks.map(() => null); pours = []; for (const m of tops) m.visible = false; fx.begin(); fx.end(); },
    dispose() { kit.clear(); root.removeFromParent(); fx.dispose(); for (const m of made) m.dispose(); for (const x of own) x.dispose(); },
  };
  return kit;
}

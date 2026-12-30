// A repeatable stage: Windfall Meadow, both heroes, the camera solver of the game and the real editable cubes.
// It reads game code and never changes it. show("none" | "plinth" | "kit") changes only what
// stands under the cubes: nothing, the temporary base of the game, or this kit.
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { meadow } from "../../../../apps/web/src/meadow.ts";
import { solveCamera } from "../../../../apps/web/src/camera/index.ts";
import { Stone } from "../../../../apps/web/voxel/field.js";
import { surface } from "../../../../apps/web/voxel/surface.js";
import { createWindfall } from "../../../environments/windfall/windfall.js";
import { createWaystones, facts, look, planBurst, chipAt, chips } from "../waystone.js";

export { T, facts, look, planBurst, chipAt, chips, createWaystones, GLTFLoader };
/** One stone beside the path, the two places that the game uses, or a 4 x 4 field round the heroes. */
export const spots = (count) => count === 2 ? [{ x: -2.25, z: -1.32, yaw: 0, seed: 6 }, { x: 2.25, z: -1.32, yaw: 0, seed: 4 }] : count === 1 ? [{ x: 0.1, z: 1.6, yaw: 0.28, seed: 3 }]
  : Array.from({ length: count }, (_, i) => ({ x: -4.35 + 1.95 * (i % 4) + 0.18 * Math.sin(i * 2.4), z: 4.2 - 1.5 * Math.floor(i / 4) + 0.15 * Math.cos(i * 1.7), yaw: 0.5 * Math.sin(i * 1.3), seed: i }));
export const heroes = (count) => count === 2 ? [{ x: -1.1, z: 0 }, { x: 1.1, z: 0 }] : count === 1 ? [{ x: -1.35, z: 1.5 }, { x: 1.55, z: 1.4 }] : [{ x: -2.45, z: 2.05 }, { x: -0.45, z: 2.05 }];

export async function createStage(renderer, { count = 1, reducedMotion = false, seeds = null } = {}) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene(), env = await createWindfall(T, GLTFLoader, { reducedMotion });
  const { actors, boss } = meadow(scene, env);
  while (!boss.children.length || actors.some((a) => !a.motion)) await new Promise((r) => setTimeout(r, 15));
  for (const a of actors) a.g.traverse((n) => n.layers.set(1));
  scene.traverse((n) => { if (n.isLight) n.layers.enable(1); });
  const at = heroes(count), places = spots(count).map((s, i) => ({ ...s, seed: seeds?.[i] ?? s.seed }));
  actors.forEach((a, i) => { a.g.position.set(at[i].x, 0, at[i].z); a.body.rotation.y = i ? -0.5 : 0.5; });
  const kit = await createWaystones(T, GLTFLoader, { capacity: Math.max(16, count), reducedMotion });
  scene.add(kit.root);
  const plinths = [], ids = [], cubes = [];
  for (const p of places) {
    ids.push(kit.add(p));
    { // the base of apps/web/src/stones.ts
      const m = new T.Mesh(new T.CylinderGeometry(0.38, 0.48, 0.55, 8), new T.MeshStandardMaterial({ color: 0x526178, flatShading: true }));
      m.position.set(p.x, 0.275, p.z);
      m.castShadow = true;
      scene.add(m);
      plinths.push(m);
    }
    {
      const stone = new Stone(), { mesh, upload } = surface(stone);
      kit.coreMatrix(ids.at(-1), mesh.matrix).decompose(mesh.position, mesh.quaternion, mesh.scale);
      scene.add(mesh);
      cubes.push({ stone, mesh, upload });
    }
  }
  const camera = new T.PerspectiveCamera(50, 1, 0.05, 160);
  let tick = 0;
  function show(base) {
    kit.root.visible = base === "kit";
    for (const m of plinths) m.visible = base === "plinth";
    for (const c of cubes) c.mesh.visible = base !== "none";
  }
  show("kit");
  return {
    show,
    scene, camera, env, kit, ids, cubes, places, plinths,
    seek(to) { tick = to; for (const a of actors) a.motion.reset(), a.motion.step(0, 0, 0); },
    get tick() { return tick; },
    /** view: { mode: "low" | "high" } as in the game, or { eye, target } for a close look. */
    draw(view) {
      const size = renderer.getSize(new T.Vector2());
      camera.aspect = size.x / size.y;
      camera.fov = view.fov ?? 50;
      camera.updateProjectionMatrix();
      const { eye, target } = view.eye ? { eye: new T.Vector3(...view.eye), target: new T.Vector3(...view.target) } : solveCamera({ players: at, yaw: 0, pitch: 0.35, distance: 12, ...view, aspect: camera.aspect });
      camera.position.copy(eye);
      camera.lookAt(target.x, target.y, target.z);
      env.sample({ tick });
      env.view(camera, at);
      kit.sample(tick);
      scene.updateMatrixWorld();
      renderer.info.autoReset = false;
      renderer.info.reset();
      renderer.render(scene, camera);
      const calls = renderer.info.render.calls, triangles = renderer.info.render.triangles;
      renderer.autoClear = false;
      renderer.clearDepth();
      const sky = scene.background;
      scene.background = null;
      camera.layers.set(1);
      renderer.render(scene, camera);
      camera.layers.set(0);
      scene.background = sky;
      renderer.autoClear = true;
      return { calls, triangles, all: renderer.info.render.calls };
    },
    dispose() {
      kit.dispose();
      env.dispose();
      for (const { mesh } of cubes) for (const k of ["pages", "atlas"]) mesh.material.uniforms[k].value.dispose();
      scene.traverse((n) => { n.geometry?.dispose(); n.material?.map?.dispose(); n.material?.dispose?.(); n.shadow?.dispose?.(); });
    },
  };
}

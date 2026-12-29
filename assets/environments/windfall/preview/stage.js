// A repeatable stage: the real actors, tree drill, spell, aim ring and camera solver of the game, with either environment.
// It reads game code and never changes it.
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { casterConfig, createSession } from "@logans-world/simulation";
import { meadow } from "../../../../apps/web/src/meadow.ts";
import { treeView } from "../../../../apps/web/src/treeView.ts";
import { treeRound } from "../../../../apps/web/src/treeRound.ts";
import { solveCamera } from "../../../../apps/web/src/camera/index.ts";
import { height, tree } from "../../../../apps/web/src/arena.ts";
import { createWindfall } from "../windfall.js";

const lerp = (a, b, t) => a + (b - a) * Math.min(1, Math.max(0, t));
const ring = (angle, r) => ({ x: tree.x + Math.sin(angle) * r, z: tree.z + Math.cos(angle) * r });

/** Player paths by scenario: tick -> two positions. drill turns the tree drill on. */
export const scenarios = {
  meadow: { drill: false, at: () => [{ x: -1.5, z: 1.7 }, { x: 1.6, z: 0.7 }] },
  cast: { drill: true, at: () => [{ x: -1.6, z: 0.9 }, { x: 1.5, z: 1.5 }] },
  terrace: { drill: true, at: () => [ring(-0.62, 2.35), ring(0.7, 2.5)] },
  confuse: {
    drill: true,
    at: (t) => [ring(-0.55 - lerp(0, 2.3, (t - 8) / 90), 2.0), ring(0.55 + lerp(0, 2.3, (t - 8) / 90) * 0.98, 2.35)],
  },
  bridge: {
    drill: false,
    at: (t) => [{ x: -0.55, z: lerp(0.6, -5.6, t / 150) }, { x: 0.6, z: lerp(1.9, -4.6, t / 150) }],
  },
};

export async function createStage(renderer, { variant = "windfall", ...options } = {}) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene();
  const { actors, boss, pillar } = meadow(scene);
  while (!boss.children.length || actors.some((a) => !a.motion)) await new Promise((r) => setTimeout(r, 15));
  let env = null;
  if (variant === "windfall") {
    const keep = new Set([boss, ...actors.map((a) => a.g)]);
    for (const child of [...scene.children])
      if (!keep.has(child)) {
        scene.remove(child);
        child.traverse((n) => { n.geometry?.dispose(); n.material?.dispose(); n.shadow?.dispose(); });
      }
    env = await createWindfall(T, GLTFLoader, { caster: casterConfig, ...options });
    env.mount(scene);
  }
  for (const a of actors) a.g.traverse((n) => n.layers.set(1));
  scene.traverse((n) => { if (n.isLight) n.layers.enable(1); });
  const drawTree = treeView(scene, boss);
  const camera = new T.PerspectiveCamera(50, 1, 0.05, 160);
  const occluders = [env?.pillar ?? pillar, boss];
  const ray = new T.Raycaster(), aim = new T.Vector3();
  let name = null, tick = 0, game = null, players = null;
  drawTree(treeRound()); // starts loading the bolt and the burst
  const hideable = scene.children.slice();

  function reset(next) {
    name = next;
    tick = 0;
    game = scenarios[name].drill ? treeRound() : null;
    players = createSession().players.map((p) => ({ ...p }));
    place(true);
    for (const a of actors) a.motion.reset();
  }
  function place(still) {
    scenarios[name].at(tick).forEach((p, i) => {
      const dx = p.x - players[i].x, dz = p.z - players[i].z, moved = still ? 0 : Math.hypot(dx, dz);
      Object.assign(players[i], p);
      if (moved > 1e-5) actors[i].body.rotation.y = Math.atan2(dx, dz);
      else if (still) actors[i].body.rotation.y = Math.atan2(tree.x - p.x, tree.z - p.z);
      actors[i].motion.step(moved, 0, 0);
    });
  }
  function step() {
    tick += 1;
    place(false);
    game?.step(players);
  }
  /** Jump to a tick by replaying the simulation from the start. */
  function seek(next, to) {
    if (next !== name || to < tick) reset(next);
    while (tick < to) step();
  }
  function draw(view) {
    drawTree(game);
    const at = players.map((p, i) => {
      const y = height(p.z), a = actors[i];
      a.g.position.set(p.x, y, p.z);
      a.ring.rotation.x = a.shadow.rotation.x = -Math.PI / 2 + (y > 0 && y < 1.5 ? Math.atan(0.5) : 0);
      return a.g.position;
    });
    const size = renderer.getSize(new T.Vector2());
    camera.aspect = size.x / size.y;
    camera.updateProjectionMatrix();
    const { eye, target } = solveCamera({ players: view.focus ?? at, yaw: 0, pitch: 0.35, distance: 12, ...view, aspect: camera.aspect });
    camera.position.copy(eye);
    camera.lookAt(target.x, target.y, target.z);
    env?.sample({ tick, casting: game?.frame });
    env?.view(camera, at);
    scene.updateMatrixWorld();
    for (const object of occluders) { // same rule as the game's main loop
      const blocked = at.some((p) => [0.15, 0.9, 1.65].some((y) => {
        aim.set(p.x, p.y + y, p.z).sub(camera.position);
        ray.far = aim.length();
        ray.set(camera.position, aim.normalize());
        return ray.intersectObject(object, true).length > 0;
      }));
      object.traverse((n) => {
        if (n.isMesh && n.material.transparent !== blocked) {
          n.material.transparent = blocked;
          n.material.opacity = blocked ? 0.22 : 1;
          n.material.needsUpdate = true;
        }
      });
    }
    renderer.info.autoReset = false;
    renderer.info.reset();
    renderer.render(scene, camera);
    renderer.autoClear = false;
    renderer.clearDepth();
    const sky = scene.background;
    scene.background = null;
    camera.layers.set(1);
    renderer.render(scene, camera);
    camera.layers.set(0);
    scene.background = sky;
    renderer.autoClear = true;
    return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
  }
  reset("meadow");
  return {
    scene, camera, env, actors, boss, seek, step, draw, reset,
    get tick() { return tick; },
    get frame() { return game?.frame ?? null; },
    get scenario() { return name; },
    dispose() {
      env?.dispose();
      scene.traverse((n) => { n.geometry?.dispose(); n.material?.dispose?.(); });
    },
  };
}
export { T };

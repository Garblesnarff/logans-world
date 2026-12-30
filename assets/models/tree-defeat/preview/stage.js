// Windfall with the real tree, both real heroes and the camera of the game. It reads game code and never changes it.
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { meadow } from "../../../../apps/web/src/meadow.ts";
import { solveCamera } from "../../../../apps/web/src/camera/index.ts";
import { height, tree } from "../../../../apps/web/src/arena.ts";
import { createWindfall } from "../../../environments/windfall/windfall.js";
import { createTreeDefeat, facts } from "../tree-defeat.js";
import poses from "../../tree/poses.json";
import { IDEAS, ideaClips, play } from "./ideas.js";
export { T, GLTFLoader, facts, IDEAS, play, createTreeDefeat };

export const here = import.meta.url;
export const PLACES = { front: [{ x: -1.5, z: -3.1 }, { x: 1.5, z: -3.3 }], behind: [{ x: -1.5, z: -3.1 }, { x: 1.5, z: -3.3 }] };
export async function createStage(renderer, { reducedMotion = false, windfall = true, ideas = null } = {}) {
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene(), env = windfall ? await createWindfall(T, GLTFLoader, { caster: { requiredArcDegrees: 360, windupTicks: 90, releaseTicks: 1, recoveryTicks: 30 }, reducedMotion }) : null;
  const { actors, boss } = meadow(scene, env), load = (p) => new GLTFLoader().loadAsync(new URL(p, import.meta.url).href);
  const files = await Promise.all([load("../../adventurers/player-1.glb"), load("../../adventurers/player-2.glb")]);
  while (!boss.children.length || actors.some((a) => !a.motion)) await new Promise((r) => setTimeout(r, 15));
  for (const a of actors) a.g.traverse((n) => n.layers.set(1));
  scene.traverse((n) => { if (n.isLight) n.layers.enable(1); });
  const mixers = actors.map((a, i) => { const m = new T.AnimationMixer(a.body.children[0]), acts = Object.fromEntries(files[i].animations.map((c) => [c.name, m.clipAction(c)])); return (name, t) => { m.stopAllAction(); const x = acts[name]; x.reset().play(); x.time = t % x.getClip().duration; m.update(0); }; });
  const kit = await createTreeDefeat(T, GLTFLoader, { reducedMotion, ground: (x, z) => (Math.abs(x) < 1.55 || z < -4.9 ? height(z) : 1.5), extra: ideas ? await ideaClips(GLTFLoader, ideas) : [] });
  scene.add(kit.root);
  const caster = () => { for (const [n, r] of Object.entries(poses.caster)) boss.getObjectByName(n).quaternion.fromArray(r); };
  caster(); kit.bind(boss);
  const camera = new T.PerspectiveCamera(50, 1, 0.05, 160), stage = {
    scene, boss, kit, actors, camera, env, tick: 0, players: PLACES.front.map((p) => ({ ...p })), look: [0, 0], walk: [false, false],
    /** The tree looks at the players ("front"), or away from them ("behind"). */
    side(name) { kit.clear(); boss.rotation.y = name === "behind" ? 0 : Math.PI; boss.updateMatrixWorld(true); caster(); kit.bind(boss); },
    draw(view = {}) {
      stage.players.forEach((p, i) => { const a = actors[i]; a.g.position.set(p.x, p.y ?? height(p.z), p.z); a.g.visible = !p.hidden; a.body.rotation.y = p.look ?? Math.atan2(tree.x - p.x, tree.z - p.z); mixers[i](p.walk ? "Walk" : "Idle", stage.tick / 60); });
      const size = renderer.getSize(new T.Vector2()); camera.aspect = size.x / size.y; camera.updateProjectionMatrix();
      const { eye, target } = solveCamera({ players: view.focus ?? actors.map((a) => a.g.position), yaw: 0, pitch: 0.35, distance: 12, ...view, aspect: camera.aspect });
      camera.position.copy(eye); camera.lookAt(target.x, target.y, target.z); camera.updateMatrixWorld();
      env?.sample({ tick: stage.still ? 0 : stage.tick, casting: null }); env?.view(camera, actors.map((a) => a.g.position));
      kit.view(camera); const busy = kit.sample(stage.tick); scene.updateMatrixWorld();
      renderer.info.autoReset = false; renderer.info.reset(); renderer.render(scene, camera);
      renderer.autoClear = false; renderer.clearDepth(); const sky = scene.background; scene.background = null; camera.layers.set(1); renderer.render(scene, camera); camera.layers.set(0); scene.background = sky; renderer.autoClear = true;
      return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, busy };
    },
    dispose() { kit.dispose(); env?.dispose(); scene.traverse((n) => { n.geometry?.dispose(); for (const m of [n.material ?? []].flat()) { m.map?.dispose(); m.dispose(); } n.shadow?.dispose?.(); }); },
  };
  return stage;
}

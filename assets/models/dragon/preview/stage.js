// A small piece of Mars for previews: the dragon, both real heroes, the real healing tree, and the camera and light of the game. Not a decision on the layout of the world.
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { solveCamera } from "../../../../apps/web/src/camera/index.ts";
import { createDragon, facts, fireAt, turnAt } from "../dragon.js";
import { createMars } from "../mars.js";
export { END, FILM, story } from "./story.js";
export { T, GLTFLoader, createDragon, createMars, facts, fireAt, turnAt };

export const POOL = { x: 4.6, z: -1.6 }, SPRING = { x: 8.6, z: -3.6, turn: 0.6 }, TREE = { x: -5.6, z: -6.6 }, DRAGON = { x: 0, z: -4, yaw: Math.PI }, HEROES = [{ x: -1.7, z: 2.2 }, { x: 1.7, z: 2.4 }];
export const modules = () => {
  const out = [], pick = (i, j) => Math.abs((i * 7 + j * 13 + i * j * 3) % 11);
  for (let i = -8; i <= 8; i++) for (let j = -9; j <= 5; j++) out.push({ name: ["FloorA", "FloorA", "FloorB", "FloorC"][pick(i, j) % 4], x: i * 2, z: j * 2, turn: (pick(j, i) % 4) * Math.PI / 2 });
  for (const [name, x, z, size = 1, turn = 0] of [["Crater", -5.4, 1.2], ["Crater", 6.6, 4.8, 0.7, 1], ["Crater", 0.6, -11, 1.3, 2], ["RockS", -3.4, -8.6], ["RockS", 7.4, 1.4, 0.9, 1], ["RockS", -8.4, 3.4, 1.2, 2], ["RockS", 9.8, -0.6, 0.8, 1.5], ["RockL", -9.8, -3.6, 1, 0.4], ["RockL", 4.6, -9.6, 1.1, 1.2], ["Spire", -10.5, -10.5, 1.2], ["Spire", 11, -10.5, 1, 2], ["Spire", 8.8, -14, 1.4, 1], ["Spire", -4.8, -15, 1.5, 0.5], ["RockL", 0.8, -15, 1.4, 2]]) out.push({ name, x, z, size, turn });
  return out;
};
function far(scene) { // the plain and the mesas behind it: only for the picture
  const plain = new T.Mesh(new T.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new T.MeshLambertMaterial({ color: 0xb9583a })); plain.position.y = -0.02; plain.receiveShadow = true; plain.renderOrder = 1; scene.add(plain);
  const mesa = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new T.MeshBasicMaterial(), 30), o = new T.Object3D(), c = new T.Color(); let n = 0;
  for (let i = 0; i < 10; i++) for (let k = 0; k < 3; k++) { o.position.set((i - 4.5) * 17 + 5 * Math.sin(i * 5), 0, -58 - 7 * (i % 3)); o.scale.set((13 - k * 3.4) * (0.8 + 0.3 * Math.sin(i * 3)), (3 + 2.6 * k) * (1 + 0.45 * Math.sin(i * 7)), 6); o.updateMatrix(); mesa.setMatrixAt(n, o.matrix); mesa.setColorAt(n++, c.setHex([0xc57352, 0xcf7f5c, 0xd98c66][(i + k) % 3])); } scene.add(mesa);
  for (const [x, y, r] of [[-26, 27, 2.6], [22, 34, 1.4]]) { const m = new T.Mesh(new T.CircleGeometry(r, 9), new T.MeshBasicMaterial({ color: 0xffe3c2, fog: false })); m.position.set(x, y, -75); scene.add(m); } // Mars has two small moons
}

export async function createStage(renderer, { reducedMotion = false } = {}) {
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene(), sun = new T.DirectionalLight(0xffefc6, 2.35), load = (p) => new GLTFLoader().loadAsync(new URL(p, import.meta.url).href);
  scene.background = new T.Color("#" + facts.mars.sky); sun.position.set(6, 12, 5); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.normalBias = 0.025; Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 0.1, far: 45 });
  scene.add(sun, new T.HemisphereLight(0xfff7ee, 0x8c90bd, 1.28)); far(scene);
  const [one, two, tree] = await Promise.all([load("../../adventurers/player-1.glb"), load("../../adventurers/player-2.glb"), load("../../tree/tree.glb")]);
  const shade = (o) => o.traverse((n) => { if (n.isMesh) n.castShadow = true; });
  const boss = new T.Group(); boss.add(tree.scene); shade(boss); boss.position.set(TREE.x, 0, TREE.z); boss.rotation.y = Math.PI - 0.5; scene.add(boss);
  const heroes = [one, two].map((f, i) => { const g = new T.Group(), mixer = new T.AnimationMixer(f.scene), acts = Object.fromEntries(f.animations.map((c) => [c.name, mixer.clipAction(c)])); g.add(f.scene); shade(g); scene.add(g); return { g, at: { ...HEROES[i] }, play(name, t) { mixer.stopAllAction(); acts[name].reset().play(); mixer.setTime(t % acts[name].getClip().duration); } }; });
  const dragon = await createDragon(T, GLTFLoader, { reducedMotion }), mars = await createMars(T, GLTFLoader, { modules: modules(), pools: [POOL], springs: [SPRING], reducedMotion }); scene.add(mars.root, dragon.root);
  const camera = new T.PerspectiveCamera(50, 1, 0.05, 160), stage = {
    scene, boss, heroes, dragon, mars, camera, tick: 0, HEAL: { x: TREE.x + 0.7, y: 2.6, z: TREE.z + 1.2 },
    draw({ eye, target, ...view } = {}) {
      heroes.forEach(({ g, at, play }) => { g.position.set(at.x, 0, at.z); g.visible = !at.hidden; g.rotation.y = at.look ?? 0; play(at.walk ? "Walk" : at.act ?? "Idle", stage.tick / 60); });
      const size = renderer.getSize(new T.Vector2()); camera.aspect = size.x / size.y; camera.updateProjectionMatrix();
      const c = eye ? null : solveCamera({ players: heroes.map((h) => ({ y: 0, ...h.at })), yaw: 0, pitch: 0.35, distance: 12, ...view, aspect: camera.aspect }); if (eye) { camera.position.set(...eye); camera.lookAt(...target); } else { camera.position.copy(c.eye); camera.lookAt(c.target.x, c.target.y, c.target.z); } camera.updateMatrixWorld();
      for (const kit of [dragon, mars]) { kit.view(camera); kit.sample(stage.tick); }
      renderer.info.autoReset = false; renderer.info.reset(); renderer.render(scene, camera); return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    },
    dispose() { dragon.dispose(); mars.dispose(); scene.traverse((n) => { n.geometry?.dispose(); for (const m of [n.material ?? []].flat()) { m.map?.dispose(); m.dispose(); } n.shadow?.dispose?.(); }); },
  };
  return stage;
}

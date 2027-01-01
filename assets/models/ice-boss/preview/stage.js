// A small frozen place for previews: the ice boss, both real heroes, the dragon, the real healing tree, and the camera and light of the game. Not a decision on the layout of the dungeon.
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { solveCamera } from "../../../../apps/web/src/camera/index.ts";
import { createIceBoss, facts, holdAt, slideAt, spinAt, turnAt } from "../ice-boss.js";
import { createIceFloor, iceAt, onIce } from "../ice-floor.js";
import { createGrotto } from "../grotto.js";
export { END, FILM, story } from "./story.js";
export { T, GLTFLoader, createIceBoss, createIceFloor, createGrotto, facts, holdAt, iceAt, onIce, slideAt, spinAt, turnAt };

export const CRACK = { x: 5.0, z: -2.2, turn: 0.25 }, SPRING = { x: 9.2, z: -4.6, turn: 0.6 }, TREE = { x: -6.2, z: -6.8 }, BOSS = { x: 0, z: -3, yaw: Math.PI }, HEROES = [{ x: -1.7, z: 2.2 }, { x: 1.7, z: 2.4 }];
export const modules = () => {
  const out = [], pick = (i, j) => Math.abs((i * 7 + j * 13 + i * j * 3) % 11);
  for (let i = -8; i <= 8; i++) for (let j = -9; j <= 5; j++) out.push({ name: ["FloorA", "FloorB", "FloorC"][pick(i, j) % 3], x: i * 2, z: j * 2, turn: (pick(j, i) % 4) * Math.PI / 2 });
  for (const [name, x, z, size = 1, turn = 0] of [["BlockS", -6.8, 1.4, 1, 0.3], ["BlockS", 8.2, 2.2, 0.9, 1], ["BlockS", -3.6, -9.4, 1.1, 0.5], ["BlockL", -10.2, -2.6, 1, 0.4], ["BlockL", 4.6, -10.4, 1.1, 1.2], ["BlockL", 11.4, 0, 1, 2.2], ["Spire", -10.5, -10, 1.3], ["Spire", 11.4, -10, 1.1, 2], ["Spire", 8.2, -14, 1.5, 1], ["Spire", -4.8, -14.6, 1.6, 0.5], ["Spire", 1.4, -15.4, 1.3, 2]]) out.push({ name, x, z, size, turn });
  return out;
};
function far(scene) { // the plain and the hills behind it: only for the picture
  const plain = new T.Mesh(new T.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new T.MeshLambertMaterial({ color: 0x4a55a4 })); plain.position.y = -0.02; plain.receiveShadow = true; plain.renderOrder = 1; scene.add(plain);
  const hill = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new T.MeshBasicMaterial(), 44), o = new T.Object3D(), c = new T.Color(); let n = 0;
  for (let i = 0; i < 11; i++) for (let k = 0; k < 4; k++) { o.position.set((i - 5) * 14 + 4 * Math.sin(i * 5), 0, -56 - 7 * (i % 3)); o.scale.set((15 - k * 4) * (0.8 + 0.3 * Math.sin(i * 3)), (4 + 3.4 * k) * (1 + 0.45 * Math.sin(i * 7)), 6); o.updateMatrix(); hill.setMatrixAt(n, o.matrix); hill.setColorAt(n++, c.setHex(k === 3 ? 0x6f80d2 : [0x323a84, 0x3a4492, 0x434ea0][(i + k) % 3])); } scene.add(hill);
  for (let i = 0; i < 40; i++) { const m = new T.Mesh(star, white); m.position.set(Math.sin(i * 7.3) * 75, 16 + 26 * Math.abs(Math.sin(i * 3.1)), -78); m.scale.setScalar(0.5 + 0.5 * Math.abs(Math.sin(i * 11))); scene.add(m); }
}
const star = new T.PlaneGeometry(0.5, 0.5), white = new T.MeshBasicMaterial({ color: 0xdfe8ff });

export async function createStage(renderer, { reducedMotion = false, cracks = [CRACK] } = {}) {
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene(), sun = new T.DirectionalLight(0xffefc6, 2.35), load = (p) => new GLTFLoader().loadAsync(new URL(p, import.meta.url).href);
  scene.background = new T.Color("#" + facts.grotto.sky); sun.position.set(6, 12, 5); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.normalBias = 0.025; Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 0.1, far: 45 });
  scene.add(sun, new T.HemisphereLight(0xfff7ee, 0x8c90bd, 1.28)); far(scene);
  const [one, two, iceOne, iceTwo, treeFile, dragonFile] = await Promise.all(["../../adventurers/player-1.glb", "../../adventurers/player-2.glb", "../../adventurers/player-1-ice.glb", "../../adventurers/player-2-ice.glb", "../../tree/tree.glb", "../../dragon/dragon.glb"].map(load));
  const shade = (o) => o.traverse((n) => { if (n.isMesh) { n.castShadow = true; n.frustumCulled = false; } });
  const tree = new T.Group(), dragon = new T.Group(); tree.add(treeFile.scene); shade(tree); tree.position.set(TREE.x, 0, TREE.z); tree.rotation.y = Math.PI - 0.5; scene.add(tree);
  dragon.add(dragonFile.scene); shade(dragon); dragon.visible = false; dragon.rotation.y = Math.PI; const pose = new T.AnimationMixer(dragonFile.scene); pose.clipAction(dragonFile.animations.find((c) => c.name === "Idle")).play(); pose.setTime(0.2); scene.add(dragon);
  const heroes = [[one, iceOne], [two, iceTwo]].map(([f, ice], i) => { const g = new T.Group(), mixer = new T.AnimationMixer(f.scene), acts = Object.fromEntries([...f.animations, ...ice.animations].map((c) => [c.name, mixer.clipAction(c)])); g.add(f.scene); shade(g); scene.add(g); return { g, at: { ...HEROES[i] }, play(name, t) { mixer.stopAllAction(); acts[name].reset().play(); const long = acts[name].getClip().duration; mixer.setTime(name === "IceDizzy" ? Math.min(t, long - 1e-4) : t % long); } }; });
  const boss = await createIceBoss(T, GLTFLoader, { reducedMotion }), floor = await createIceFloor(T, GLTFLoader, { reducedMotion }), grotto = await createGrotto(T, GLTFLoader, { modules: modules(), cracks, springs: [SPRING], reducedMotion }); scene.add(grotto.root, floor.root, boss.root);
  const camera = new T.PerspectiveCamera(50, 1, 0.05, 160), stage = {
    scene, tree, dragon, heroes, boss, floor, grotto, camera, tick: 0, HEAL: { x: TREE.x + 0.7, y: 2.6, z: TREE.z + 1.2 },
    draw({ eye, target, ...view } = {}) {
      heroes.forEach(({ g, at, play }) => { g.position.set(at.x, at.y ?? 0, at.z); g.visible = !at.hidden; g.rotation.y = at.look ?? 0; play(at.walk ? "Walk" : at.act ?? "Idle", (stage.tick - (at.from ?? 0)) / 60); });
      const size = renderer.getSize(new T.Vector2()); camera.aspect = size.x / size.y; camera.updateProjectionMatrix();
      const c = eye ? null : solveCamera({ players: heroes.map((h) => ({ x: h.at.x, y: 0, z: h.at.z })), yaw: 0, pitch: 0.35, distance: 12, ...view, aspect: camera.aspect }); if (eye) { camera.position.set(...eye); camera.lookAt(...target); } else { camera.position.copy(c.eye); camera.lookAt(c.target.x, c.target.y, c.target.z); } camera.updateMatrixWorld();
      for (const kit of [grotto, floor, boss]) { kit.view(camera); kit.sample(stage.tick); }
      renderer.info.autoReset = false; renderer.info.reset(); renderer.render(scene, camera); return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    },
    clear() { boss.clear(); floor.clear(); grotto.clear(); floor.holes(grotto.holes()); },
    dispose() { boss.dispose(); floor.dispose(); grotto.dispose(); scene.traverse((n) => { n.geometry?.dispose(); for (const m of [n.material ?? []].flat()) { m.map?.dispose(); m.dispose(); } n.shadow?.dispose?.(); }); },
  };
  floor.holes(grotto.holes()); return stage;
}

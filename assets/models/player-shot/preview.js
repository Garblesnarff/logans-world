// Shows both Shoot clips and the shot inside the real meadow, with the game's own camera, scale and two passes.
// preview.mjs serves this file through Vite. It reads game code and never changes it.
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { meadow } from "../../../apps/web/src/meadow.ts";
import { solveCamera } from "../../../apps/web/src/camera/index.ts";
import { height } from "../../../apps/web/src/arena.ts";
import facts from "../adventurers/clips.json";

const W = 640, H = 360;
const load = (path) => new GLTFLoader().loadAsync(new URL(path, import.meta.url).href);
const HEART = new T.Vector3(0, 3.2, -6.4); // preview target on the trunk, not a gameplay value

export async function setup() {
  const renderer = new T.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
  renderer.setSize(W, H, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  document.body.append(renderer.domElement);
  const scene = new T.Scene();
  const { actors, boss } = meadow(scene);
  scene.traverse((n) => n instanceof T.Light && n.layers.enable(1));
  const [one, two, shot, bolt, tree] = await Promise.all(
    ["../adventurers/player-1.glb", "../adventurers/player-2.glb", "shot.glb", "../tree-spell/bolt.glb", "../tree/tree.glb"].map(load));
  while (!boss.children.length || actors.some((a) => !a.motion)) await new Promise((r) => setTimeout(r, 20));
  for (const a of actors) a.g.traverse((n) => n.layers.set(1));

  const player = (gltf, root) => {
    const mixer = new T.AnimationMixer(root);
    return (name, t) => {
      mixer.stopAllAction();
      const action = mixer.clipAction(T.AnimationClip.findByName(gltf.animations, name));
      action.reset().play();
      action.time = t % (action.getClip().duration + 1e-6);
      mixer.update(0);
    };
  };
  const bodies = actors.map((a) => a.body.children[0]);
  const pose = [one, two].map((g, i) => player(g, bodies[i]));
  const treePose = player(tree, boss.children[0]);
  const fly = (gltf) => {
    const object = gltf.scene.clone(), set = player(gltf, object);
    object.traverse((n) => n.layers.set(1));
    object.visible = false;
    scene.add(object);
    return { object, place(from, to, metres, t) {
      const dir = to.clone().sub(from).normalize();
      object.visible = true;
      object.position.copy(from).addScaledVector(dir, metres);
      object.lookAt(object.position.clone().sub(dir)); // lookAt turns +Z, so aim it backwards. The crescent stays level.
      set("Fly", t);
    } };
  };
  const shots = Array.from({ length: 4 }, () => fly(shot)), spell = fly(bolt);
  const camera = new T.PerspectiveCamera(50, W / H, 0.05, 160);

  function draw(mode, orbit = {}) {
    const players = actors.map((a) => a.g.position);
    const { eye, target } = solveCamera({ players, mode, aspect: W / H, yaw: 0, pitch: 0.35, distance: 12, ...orbit });
    camera.position.copy(eye);
    camera.lookAt(target.x, target.y, target.z);
    renderer.autoClear = true;
    camera.layers.set(0);
    renderer.render(scene, camera);
    renderer.autoClear = false;
    renderer.clearDepth();
    const sky = scene.background;
    scene.background = null;
    camera.layers.set(1);
    renderer.render(scene, camera);
    scene.background = sky;
    return renderer.domElement.toDataURL("image/png");
  }
  const put = (i, [x, z], face) => {
    actors[i].g.position.set(x, height(z), z);
    actors[i].body.rotation.y = Math.atan2(face[0] - x, face[1] - z);
  };
  const muzzles = new Map();
  /** One Shoot clip for player i at time t after its start, with the shot that it releases. */
  function throwShot(i, slot, t, speed) {
    const { duration, releaseAt, socket } = facts.characters["player-" + (i + 1)].clips.Shoot;
    if (t < 0) return;
    if (t <= duration) pose[i]("Shoot", t);
    if (t < releaseAt) return;
    if (!muzzles.has(slot)) {
      pose[i]("Shoot", releaseAt);
      bodies[i].updateWorldMatrix(true, true);
      muzzles.set(slot, bodies[i].getObjectByName(socket).getWorldPosition(new T.Vector3()));
      if (t <= duration) pose[i]("Shoot", t);
    }
    const from = muzzles.get(slot), metres = (t - releaseAt) * speed;
    if (metres < from.distanceTo(HEART)) shots[slot].place(from, HEART, metres, t);
  }
  const clear = () => { for (const s of [...shots, spell]) s.object.visible = false; };
  return {
    draw,
    restart() { muzzles.clear(); },
    /** Both players throw from the lower meadow. */
    duo(t, speed) {
      clear();
      [[-1.5, 1.7], [1.6, 0.6]].forEach((p, i) => { put(i, p, [0, -7]); pose[i]("Idle", 0); });
      treePose("CastWindup", 0);
      throwShot(0, 0, t - 0.2, speed);
      throwShot(1, 1, t - 0.85, speed);
    },
    /** Player 1 throws while player 2 runs behind the tree. The spell crosses the shots. */
    flank(t, speed) {
      clear();
      const a = 0.35 - (4 * t) / 2.3, at = (a) => [2.3 * Math.cos(a), -7 - 2.3 * Math.sin(a)];
      const [x, z] = at(a), [nx, nz] = [x + Math.sin(a), z + Math.cos(a)];
      put(0, [-0.5, -1.2], [0, -7]);
      put(1, [x, -14 - z], [nx, -14 - nz]);
      pose[0]("Idle", 0);
      pose[1]("Walk", t % 0.4);
      if (t < 1) treePose("CastWindup", 0.9 + t); else treePose("CastRelease", Math.min(0.699, t - 1 + 0.1));
      throwShot(0, 0, t - 0.15, speed);
      throwShot(0, 1, t - 0.95, speed);
      const from = new T.Vector3(-0.1, 3, -5.3), to = new T.Vector3(-0.5, 0.6, -1.2);
      if (t >= 1 && (t - 1) * 12 < from.distanceTo(to)) spell.place(from, to, (t - 1) * 12, t);
    },
    /** One projectile between the camera and a backdrop point. kind: 0 none, 1 shot, 2 spell. */
    over(mode, point, kind) {
      clear();
      [[-1.5, 1.7], [1.6, 0.6]].forEach((p, i) => { put(i, p, [0, -7]); pose[i]("Idle", 0); });
      treePose("CastWindup", 0);
      const { eye } = solveCamera({ players: actors.map((a) => a.g.position), mode, aspect: W / H, yaw: 0, pitch: 0, distance: 0 });
      const at = new T.Vector3(...point), up = new T.Vector3(eye.x, eye.y, eye.z).sub(at).normalize();
      at.addScaledVector(up, 0.9);
      if (kind === 1) shots[0].place(at, at.clone().add(new T.Vector3(-0.1, 0.1, -1)), 0, 0.03);
      if (kind === 2) spell.place(at, at.clone().add(new T.Vector3(0.15, -0.4, 1)), 0, 0.05);
      return draw(mode);
    },
    info() {
      const b = new T.Box3().setFromObject(shot.scene), m = [];
      shot.scene.traverse((n) => n.isMesh && m.push([n.name, n.material.type, n.material.map.magFilter === T.NearestFilter, n.material.side === T.FrontSide]));
      return { size: b.getSize(new T.Vector3()).toArray().map((v) => +v.toFixed(2)), m };
    },
  };
}

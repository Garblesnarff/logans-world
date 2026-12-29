// Shows the spell inside the real meadow, with the game's own camera, scale and two depth passes.
// preview.mjs serves this file through Vite. It reads game code and never changes it.
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { meadow } from "../../../apps/web/src/meadow.ts";
import { solveCamera } from "../../../apps/web/src/camera/index.ts";
import { height } from "../../../apps/web/src/arena.ts";
import poses from "../tree/poses.json";

const W = 640, H = 360;
const file = (path) => new URL(path, import.meta.url).href;
const load = (path) => new GLTFLoader().loadAsync(file(path));

export async function setup() {
  const renderer = new T.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
  renderer.setSize(W, H, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  document.body.append(renderer.domElement);
  const scene = new T.Scene();
  const { actors, boss } = meadow(scene);
  for (const a of actors) a.g.traverse((n) => n.layers.set(1));
  scene.traverse((n) => n instanceof T.Light && n.layers.enable(1));
  const [bolt, impact, tree] = await Promise.all([load("bolt.glb"), load("impact.glb"), load("../tree/tree.glb")]);
  while (!boss.children.length || actors.some((a) => !a.motion)) await new Promise((r) => setTimeout(r, 20));
  const play = (gltf, root, name) => {
    const mixer = new T.AnimationMixer(root);
    const action = mixer.clipAction(T.AnimationClip.findByName(gltf.animations, name));
    action.setLoop(name === "Fly" ? T.LoopRepeat : T.LoopOnce);
    action.clampWhenFinished = true;
    action.play();
    return (t) => { action.enabled = true; action.paused = false; action.time = t % (action.getClip().duration + 1e-6); mixer.update(0); };
  };
  const model = boss.children[0];
  for (const [name, q] of Object.entries(poses.caster)) model.getObjectByName(name).quaternion.fromArray(q);
  const spell = { bolt: bolt.scene, impact: impact.scene };
  for (const o of Object.values(spell)) {
    o.traverse((n) => n.layers.set(1)); // the players' pass, so terrain and the tree cannot hide it
    o.visible = false;
    scene.add(o);
  }
  const seek = { Fly: play(bolt, bolt.scene, "Fly"), Burst: play(impact, impact.scene, "Burst") };
  const camera = new T.PerspectiveCamera(50, W / H, 0.05, 160);
  const forward = new T.Vector3(0, 0, -1);
  let release = null;

  function draw(mode, players, orbit = {}) {
    const at = players.map(([x, z], i) => {
      actors[i].g.position.set(x, height(z), z);
      return actors[i].g.position;
    });
    const { eye, target } = solveCamera({ players: at, mode, aspect: W / H, yaw: 0, pitch: 0.35, distance: 12, ...orbit });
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
  const api = {
    hide() { spell.bolt.visible = spell.impact.visible = false; },
    face(players, point) { players.forEach(([x, z], i) => (actors[i].body.rotation.y = Math.atan2(point[0] - x, point[1] - z))); },
    bolt(from, to, u, t) {
      const a = new T.Vector3(...from), b = new T.Vector3(...to);
      spell.bolt.visible = true;
      spell.bolt.position.lerpVectors(a, b, u);
      spell.bolt.quaternion.setFromUnitVectors(forward, b.sub(a).normalize());
      seek.Fly(t);
    },
    over(mode, players, point, back) { // float the bolt between the camera and a backdrop point
      const { eye } = solveCamera({ players: players.map(([x, z]) => ({ x, y: height(z), z })), mode, aspect: W / H, yaw: 0, pitch: 0, distance: 0 });
      const at = new T.Vector3(...point), dir = new T.Vector3(eye.x, eye.y, eye.z).sub(at).normalize();
      spell.bolt.visible = true;
      spell.bolt.position.copy(at).addScaledVector(dir, back);
      spell.bolt.quaternion.setFromUnitVectors(forward, new T.Vector3(0.15, -0.4, 1).normalize());
      seek.Fly(0.05);
    },
    impact(to, t) {
      spell.impact.visible = true;
      spell.impact.position.set(...to);
      seek.Burst(Math.min(t, 0.5));
    },
    tree(clip, t) {
      if (!release || release.clip !== clip) release = { clip, seek: play(tree, model, clip) };
      release.seek(t);
    },
    idle() { for (const a of actors) a.motion.step(0, 0, 0); },
    info() { return [bolt.scene, impact.scene].map((o) => {
      const b = new T.Box3().setFromObject(o), m = [];
      o.traverse((n) => n.isMesh && m.push([n.name, n.material.type, n.material.map.magFilter === T.NearestFilter, n.material.side === T.FrontSide]));
      return { size: b.getSize(new T.Vector3()).toArray().map((v) => +v.toFixed(2)), m };
    }); },
    draw,
  };
  return api;
}

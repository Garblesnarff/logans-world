// Pictures of the real models on a clear ground. draw.py turns them into pixel art.
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createPickaxes } from "../../../models/golden-pickaxe/golden-pickaxe.js";
export { T };
const url = { p1: new URL("../../../models/adventurers/player-1.glb", import.meta.url).href, p2: new URL("../../../models/adventurers/player-2.glb", import.meta.url).href, tree: new URL("../../../models/tree/tree.glb", import.meta.url).href, pick: new URL("../../../models/golden-pickaxe/pickaxe.glb", import.meta.url).href, shot: new URL("../../../models/player-shot/shot.glb", import.meta.url).href, slime: new URL("../../../models/secret-slime/slime.glb", import.meta.url).href };
export const names = async () => Object.fromEntries(await Promise.all(Object.entries(url).map(async ([k, u]) => { const f = await new GLTFLoader().loadAsync(u), l = []; f.scene.traverse((n) => l.push(n.name + (n.isMesh ? "*" + [n.material].flat().map((m) => m.name) : ""))); return [k, l.join(" ") + " | " + f.animations.map((a) => a.name + a.duration.toFixed(2))]; })));
/** view: [eye, target, height in metres]. A model looks toward -Z, so an eye at +X sees it walk to the right. */
export async function plate(renderer, { model, clip, at = 0, eye, target, tall, only, hide, size = 480, turn = 0, swing }) {
  const f = await new GLTFLoader().loadAsync(url[model]), scene = new T.Scene(), sun = new T.DirectionalLight(0xfff4dd, 2.2), camera = new T.OrthographicCamera(-tall / 2, tall / 2, tall / 2, -tall / 2, 0.01, 60);
  camera.position.set(...eye); camera.lookAt(...target); sun.position.copy(camera.position).add(new T.Vector3(1.5, 5, 0)); scene.add(new T.HemisphereLight(0xffffff, 0x9a90b8, 2.3), sun, f.scene); f.scene.rotation.y = turn;
  if (clip) { const m = new T.AnimationMixer(f.scene); m.clipAction(f.animations.find((a) => a.name === clip)).play(); m.setTime(at); }
  if (swing) { const kit = await createPickaxes(T, GLTFLoader), hand = kit.equip(f.scene, "player-" + model[1]), m = new T.AnimationMixer(f.scene); m.clipAction(hand.clips.MineSwing).play(); m.setTime(swing / 60); hand.arc.visible = false; hand.pickaxe.name = "Pickaxe"; }
  const list = []; f.scene.traverse((n) => { if (n.isMesh && ((only && !only.some((x) => n.name.includes(x))) || hide?.some((x) => n.name.includes(x) || [n.material].flat().some((m) => m.name.includes(x))))) list.push(n); }); for (const n of list) n.visible = false;
  renderer.setClearColor(0, 0); renderer.setSize(size, size, false); renderer.render(scene, camera); return renderer.domElement.toDataURL();
}

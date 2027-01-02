// The far side of one portal with both real heroes and the camera of the game. The colour behind it is only for this preview.
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { solveCamera } from "../../../../apps/web/src/camera/index.ts";
import { createArrival } from "../portals.js";
export const SKY = { tree: 0xbfe3b0, dragon: 0xe8a878, ice: 0x7fb4e6 };
const files = [1, 2].map((n) => new URL(`../../../models/adventurers/player-${n}.glb`, import.meta.url).href);
export async function createFar(renderer, kind, options = { soon: true }) {
  const scene = new T.Scene(), far = await createArrival(T, GLTFLoader, kind, options), camera = new T.PerspectiveCamera(50, 16 / 9, 0.05, 160);
  scene.background = new T.Color(SKY[kind]); scene.add(far.root);
  const heroes = await Promise.all(files.map(async (f) => { const { scene: m } = await new GLTFLoader().loadAsync(f); scene.add(m); return m; }));
  return {
    far, scene, heroes,
    draw({ at = far.layout.from.map(([x, z]) => ({ x, z: z + 1.2 })), tick = 300, ...view } = {}) {
      heroes.forEach((h, i) => { h.position.set(at[i].x, 0, at[i].z); h.visible = !at[i].gone; h.rotation.y = view.back ? 0 : Math.PI; });
      const px = renderer.getSize(new T.Vector2()); camera.aspect = px.x / px.y; camera.updateProjectionMatrix();
      const { eye, target } = solveCamera({ players: (at.some((p) => !p.gone) ? at.filter((p) => !p.gone) : at).map((p) => ({ ...p, y: 0 })), yaw: 0, pitch: 0.35, distance: 12, ...view, aspect: camera.aspect });
      camera.position.copy(eye); camera.lookAt(target.x, target.y, target.z);
      far.sample(tick); far.view(camera, at); renderer.shadowMap.enabled = false; renderer.render(scene, camera);
    },
    /** The sign on the screen: [left, bottom, right, top] in pixels. */
    sign(w, h) { const box = [w, h, 0, 0], v = new T.Vector3(); for (const x of [-0.6, 0.6]) for (const y of [2.95, 3.75]) { v.set(x, y, 0.4).project(camera); const a = (v.x + 1) / 2 * w, b = (v.y + 1) / 2 * h; box[0] = Math.min(box[0], Math.floor(a)); box[1] = Math.min(box[1], Math.floor(b)); box[2] = Math.max(box[2], Math.ceil(a)); box[3] = Math.max(box[3], Math.ceil(b)); } return box; },
    dispose() { far.dispose(); for (const h of heroes) h.traverse((n) => { n.geometry?.dispose(); n.material?.map?.dispose(); n.material?.dispose(); }); scene.clear(); },
  };
}

// Pictures of the real bosses for the portals, 41 x 57 pixels: node bosses.mjs. Run it when a boss gets a new look, then portals.py.
import { writeFileSync } from "node:fs";
import { open } from "../preview/browser.mjs";
import { repo } from "../preview/server.mjs";
const b = await open();
const out = await b.page.evaluate(async (base) => {
  const { T, GLTFLoader } = lib, list = {};
  for (const [name, file, eye, aim, wide] of [["tree", "tree/tree.glb", [0.5, 0.52, -1], [0, 0.60, 0], 0.98], ["dragon", "dragon/dragon.glb", [0.75, 0.62, -1], [-0.02, 0.66, -0.12], 0.86]]) {
    const { scene: model } = await new GLTFLoader().loadAsync(base + file), scene = new T.Scene(), box = new T.Box3().setFromObject(model), h = box.max.y - box.min.y;
    const lamp = new T.DirectionalLight(0xffffff, 2.6); lamp.position.set(2, 3, -4); scene.add(model, lamp, new T.HemisphereLight(0xffffff, 0x8890b0, 1.9));
    const cam = new T.OrthographicCamera(-wide * h * 0.36, wide * h * 0.36, wide * h * 0.5, -wide * h * 0.5, 0.01, 100);
    cam.position.set(eye[0] * h * 4, eye[1] * h, eye[2] * h * 4); cam.lookAt(aim[0] * h, aim[1] * h, aim[2] * h);
    renderer.setClearColor(0, 0); renderer.setSize(41 * 4, 57 * 4, false); renderer.render(scene, cam); list[name] = renderer.domElement.toDataURL();
  }
  return list;
}, "/@fs" + repo + "/assets/models/");
for (const [n, d] of Object.entries(out)) writeFileSync(new URL(`./art/${n}.png`, import.meta.url), Buffer.from(d.split(",")[1], "base64"));
if (b.problems.length) console.log(b.problems);
await b.close();

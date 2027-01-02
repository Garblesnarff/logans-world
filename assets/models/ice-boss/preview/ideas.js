// The first comparison: three shapes, each with a hero, and the dragon. capture.mjs draws it.
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { solveCamera } from "../../../../apps/web/src/camera/index.ts";
export { T };
export async function createIdeas(renderer) {
  const load = async (p) => (await new GLTFLoader().loadAsync(new URL(p, import.meta.url).href)).scene, [ideas, hero, dragon, top] = await Promise.all([load("./ideas.glb"), load("../../adventurers/player-1.glb"), load("../../dragon/dragon.glb"), load("../ice-boss.glb")]);
  renderer.shadowMap.enabled = true;
  const s = new T.Scene(), sun = new T.DirectionalLight(0xfff2dc, 2.2), ground = new T.Mesh(new T.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new T.MeshLambertMaterial({ color: 0x6d86c6 })), back = new T.Color(0x2a2f6e), c = new T.PerspectiveCamera(50, 1, 0.1, 100), model = {};
  ground.receiveShadow = true; s.background = back; sun.position.set(6, 12, 5); sun.castShadow = true; Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9 }); sun.shadow.mapSize.set(1024, 1024); s.add(sun, new T.HemisphereLight(0xfff7ee, 0x8c90bd, 1.28), ground, hero);
  for (const [o, name] of [[dragon, "EyesProud"], [top, "EyesProud"]]) o.traverse((n) => { if (n.name.startsWith("Eyes")) n.visible = n.name === name; });
  top.traverse((n) => { if (n.name === "ArmL" || n.name === "ArmR") n.rotation.z = (n.name === "ArmL" ? -1 : 1) * 0.95; if (n.name === "Tail0") n.rotation.x = 0.6; });
  for (const n of [...ideas.children[0]?.isMesh ? ideas.children : ideas.children[0].children]) model[n.name] = n; model.Dragon = dragon; model.Top = top;
  for (const n of Object.values(model)) { const g = new T.Group(); g.add(n); s.add(g); n.userData.g = g; n.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.material = new T.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: n === dragon ? 0 : 0x38a0ff, emissiveIntensity: 0.06 }); } }); }
  hero.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  const black = new T.MeshBasicMaterial({ color: 0x10143a }), paper = new T.Color(0xe8eefb);
  return { draw(name, { mode = "low", yaw = 0, flat = false, hide = false } = {}) {
    for (const [n, m] of Object.entries(model)) { m.userData.g.visible = n === name; m.userData.g.rotation.y = Math.PI + yaw; }
    hero.visible = !hide; hero.position.set(name === "Dragon" ? -3.3 : -2.6, 0, 0.4); hero.rotation.y = Math.PI; ground.visible = !flat; s.background = flat ? paper : back; s.overrideMaterial = flat ? black : null;
    const size = renderer.getSize(new T.Vector2()); c.aspect = size.x / size.y; c.updateProjectionMatrix();
    if (flat) { c.position.set(-0.6, 2.6, 7.4); c.lookAt(-0.6, 1.95, 0); renderer.render(s, c); return renderer.domElement.toDataURL(); }
    const v = solveCamera({ players: [{ x: -2.4, y: 0, z: 3 }, { x: 2.4, y: 0, z: 3 }], yaw: 0, pitch: 0.35, distance: 12, mode, aspect: size.x / size.y });
    c.position.copy(v.eye); c.lookAt(v.target.x, v.target.y, v.target.z); renderer.render(s, c); return renderer.domElement.toDataURL();
  } };
}

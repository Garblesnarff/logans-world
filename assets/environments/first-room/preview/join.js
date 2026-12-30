// The room at the foot of the real blue stairs. The part of the entrance that the room replaces is cut away.
import { createBlueEntrance, foot, height, track, TIME } from "../../blue-entrance/blue-entrance.js";
import { createStage, GLTFLoader, R, T } from "./stage.js";

export async function createJoin(renderer) {
  const stage = await createStage(renderer, { stairs: false }), env = await createBlueEntrance(T, GLTFLoader, {}), { position } = R.layout.join, scene = stage.scene;
  renderer.localClippingEnabled = true;
  const cut = [new T.Plane(new T.Vector3(0, 0, 1), -position[2])];
  env.mount(scene);
  scene.traverse((n) => { if (n.isMesh && n.name && /^(mist|well|crest|great-curl|far-ridge)/.test(n.name)) n.visible = false; else if (n.isMesh && !n.material.isShaderMaterial && !stage.room.root.getObjectById(n.id) && !stage.actors.some((a) => a.g.getObjectById(n.id))) n.material.clippingPlanes = cut; });
  stage.room.root.position.set(...position);
  for (const c of stage.cubes) { c.mesh.matrix.elements[12] += position[0]; c.mesh.matrix.elements[13] += position[1]; c.mesh.matrix.elements[14] += position[2]; }
  return { stage, draw(eye, target, heroes) {
    heroes.forEach((h, i) => stage.actors[i].g.position.set(h.x, foot(Math.max(h.z, -12.9)), h.z));
    const px = renderer.getSize(new T.Vector2()), { camera } = stage;
    camera.aspect = px.x / px.y; camera.updateProjectionMatrix(); camera.position.set(...eye); camera.lookAt(...target);
    env.apply(track(TIME.open), 1); env.view(camera, heroes.map((h) => ({ ...h, y: height(h.z) })));
    stage.room.sample(105); stage.room.view(camera, heroes.map((h) => ({ ...h, y: height(h.z) })));
    camera.layers.enable(1); renderer.render(scene, camera); camera.layers.set(0);
    return renderer.domElement.toDataURL();
  } };
}

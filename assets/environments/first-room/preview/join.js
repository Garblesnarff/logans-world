// The room at the foot of the real blue stairs. clearEntrance hides the part of the entrance that the room replaces.
import { createBlueEntrance, foot, height, track, TIME } from "../../blue-entrance/blue-entrance.js";
import { createStage, GLTFLoader, R, T } from "./stage.js";

export async function createJoin(renderer, options = {}) {
  const stage = await createStage(renderer, { stairs: false, ...options }), env = await createBlueEntrance(T, GLTFLoader, {}), { position } = R.layout.join, scene = stage.scene;
  env.mount(scene); stage.room.cover.visible = false; // one pass
  const restore = R.clearEntrance(T, env.root);
  stage.room.root.position.set(...position);
  for (const c of stage.cubes) { c.mesh.matrix.elements[12] += position[0]; c.mesh.matrix.elements[13] += position[1]; c.mesh.matrix.elements[14] += position[2]; }
  return { stage, env, restore, draw(eye, target, heroes) {
    heroes.forEach((h, i) => stage.actors[i].g.position.set(h.x, foot(Math.max(h.z, -12.9)), h.z));
    const px = renderer.getSize(new T.Vector2()), { camera } = stage;
    camera.aspect = px.x / px.y; camera.updateProjectionMatrix(); camera.position.set(...eye); camera.lookAt(...target);
    env.apply(track(TIME.open), 1); env.view(camera, heroes.map((h) => ({ ...h, y: height(h.z) })));
    stage.room.sample(105); stage.room.view(camera, heroes.map((h) => ({ ...h, y: height(h.z) })));
    camera.layers.enable(1); renderer.render(scene, camera); camera.layers.set(0);
    return renderer.domElement.toDataURL();
  } };
}

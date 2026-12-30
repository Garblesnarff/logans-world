// The first room or the meadow with both real heroes, the real game camera and Nubby. He is drawn in the pass of the heroes.
import { createStage as firstRoom, T, GLTFLoader } from "../../../environments/first-room/preview/stage.js";
import { createStage as meadow } from "../../tree-defeat/preview/stage.js";
import { createSecretSlime } from "../../secret-slime/secret-slime.js";
import { height } from "../../../../apps/web/src/arena.ts";
import { coinAt, createNubby, facts } from "../nubby.js";
export { END, FILM, story } from "./story.js";
export { T, GLTFLoader, coinAt, createNubby, facts };
export async function createStage(renderer, name = "room", options = {}) {
  const inRoom = name === "room", stage = inRoom ? await firstRoom(renderer, options) : await meadow(renderer, options), ground = inRoom ? () => 0 : (x, z) => height(z);
  const nubby = await createNubby(T, GLTFLoader, { ground, ...options }), slime = inRoom ? await createSecretSlime(T, GLTFLoader, { slimes: 1 }) : null;
  for (const kit of [nubby, slime]) if (kit) { stage.scene.add(kit.root); kit.root.traverse((n) => n.layers.set(1)); }
  // stand: [{ x, z, look }] with look 0 = along -Z
  const draw = stage.draw.bind(stage);
  return Object.assign(stage, {
    nubby, slime, ground, name,
    stand(list) { if (inRoom) stage.reset(list, list.map((p) => p.look ?? 0)); else stage.players = list.map((p) => ({ ...p, look: (p.look ?? 0) + Math.PI })); },
    /** Heroes at exact places. walk: the legs move. */
    heroes(list) {
      stage.stand(list);
      if (inRoom) list.forEach((h, i) => { for (let k = 0; k < (h.walk ? stage.tick % 30 : 0); k++) stage.actors[i].motion.step(4 / 60, 0, 0); });
      else stage.players.forEach((p, i) => { p.walk = list[i].walk; });
    },
    draw(view = {}) { for (const kit of [nubby, slime]) if (kit) { kit.view(stage.camera); kit.sample(stage.tick); } return draw(view); },
  });
}

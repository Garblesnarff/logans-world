/**
 * Draws the defeat, the reward, the pickup and the goodbye of the tree with the
 * tree-defeat kit. The duel decides when each one starts.
 */
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { TreeDefeat } from "../../../assets/models/tree-defeat/tree-defeat.js";
import { height } from "./arena";
import type { TreeDuel } from "./treeDuel";

export function defeatView(
  scene: T.Scene,
  boss: T.Group,
  reducedMotion: boolean,
) {
  let kit: TreeDefeat | null = null,
    loading = false,
    owner: TreeDuel | null = null,
    slot: number | null = null,
    picked = false,
    left = false;
  function load() {
    loading = true;
    import("../../../assets/models/tree-defeat/tree-defeat.js")
      .then((m) =>
        m.createTreeDefeat(T, GLTFLoader, {
          ground: (_, z) => height(z),
          reducedMotion,
        }),
      )
      .then((made) => {
        kit = made;
        scene.add(made.root);
      })
      .catch((e) => console.error("The tree defeat did not load", e));
  }
  window.addEventListener("pagehide", (e) => {
    if (!e.persisted) kit?.dispose();
  });
  return {
    /** Gives the tree back to the caster code. Call it on every reset. */
    clear() {
      if (owner) kit?.clear();
      owner = slot = null;
      picked = left = false;
    },
    /** Call it after the caster code. True: the kit has the tree. */
    draw(duel: TreeDuel | null, camera: T.Camera) {
      if (duel && !loading) load();
      if (!duel || !kit || !boss.children.length) return false;
      const { now, defeatTick, taken, leaveTick } = duel.story;
      if (defeatTick === null || now < defeatTick) return false;
      if (!owner) {
        // Bind at the last moment. clear() then gives back the joints exactly
        // as the caster code left them.
        kit.bind(boss);
        owner = duel;
        const { x, z } = duel.fight.reward!.position;
        slot = kit.defeat({
          tick: defeatTick,
          landing: { x, y: height(z), z },
        }).slot;
      }
      if (taken && !picked) {
        picked = true;
        const { tick, x, z } = taken;
        kit.pickup({ tick, by: { x, y: height(z), z }, slot: slot! });
      }
      if (leaveTick !== null && now >= leaveTick && !left) {
        left = true;
        kit.leave({ tick: leaveTick });
      }
      kit.view(camera);
      return kit.sample(now);
    },
    read: () => kit?.read() ?? null,
  };
}

import responseData from "../../../assets/models/tree-response/response.json";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  bindResponse,
  disposeResponse,
} from "../../../assets/models/tree-response/response.js";
import type { ShotFrame, Flight } from "./shot";

export function reactionView(scene: T.Scene, boss: T.Group) {
  let reaction: ReturnType<typeof bindResponse> | undefined;
  let assets: Parameters<typeof bindResponse>[3] | undefined;
  let active: Flight | null = null,
    loading = false;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  async function load() {
    loading = true;
    const loader = new GLTFLoader();
    const [body, hit, miss, glance, daze] = await Promise.all(
      [
        new URL(
          "../../../assets/models/tree-response/response.glb",
          import.meta.url,
        ),
        new URL(
          "../../../assets/models/tree-response/hit.glb",
          import.meta.url,
        ),
        new URL(
          "../../../assets/models/tree-response/miss.glb",
          import.meta.url,
        ),
        new URL(
          "../../../assets/models/tree-response/glance.glb",
          import.meta.url,
        ),
        new URL(
          "../../../assets/models/tree-response/daze.glb",
          import.meta.url,
        ),
      ].map((u) => loader.loadAsync(u.href)),
    );
    assets = { clips: body.animations, effects: { hit, miss, glance, daze } };
  }
  window.addEventListener("pagehide", (e) => {
    if (!e.persisted && assets) {
      reaction?.dispose();
      disposeResponse(assets);
    }
  });
  return (shot?: ShotFrame, facing = { x: 0, z: 1 }) => {
    if (shot && !loading)
      load().catch((e) => console.warn("Tree effects unavailable", e));
    if (assets && !reaction && boss.children.length)
      reaction = bindResponse(T, boss, scene, assets);
    if (!reaction) return false;
    const f = shot?.contact ?? null;
    if (f !== active) {
      reaction.clear();
      active = f;
      if (f) {
        const end = new T.Vector3().fromArray(f.to);
        const flight = end.clone().sub(new T.Vector3().fromArray(f.from));
        flight.y = 0;
        flight.normalize();
        // Complete the short recovery even when contact is near the next cast.
        // Existing projectiles and the underlying caster clock continue unaffected.
        reaction.start(f.hit ? "hit" : "miss", {
          flight,
          facing,
          end,
          within: responseData.timing.minimumWin,
          reduced,
        });
      }
    }
    if (!active || !shot) return false;
    if (!reaction.at(shot.contactAge)) {
      reaction.clear();
      return false;
    }
    return active.hit;
  };
}

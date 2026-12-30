/**
 * TEMPORARY health display of the tree: one heart for each hit it can take.
 * Shapes and no numbers. The HUD kit (#105) replaces this file.
 */
import * as T from "three";
import { height, tree } from "./arena";
import type { TreeDuel } from "./treeDuel";

const HEART =
  "M16 28C6 20 2 15 2 9.5A7 7 0 0 1 16 7A7 7 0 0 1 30 9.5C30 15 26 20 16 28Z";
const CRACK = "M16 7L12 13L19 17L14 22L16 28";

export function treeHearts() {
  const root = document.querySelector<HTMLElement>("#hearts")!;
  const panel = document.querySelector<HTMLElement>("#casting")!;
  const at = new T.Vector3();
  let drawn = "";
  return (duel: TreeDuel | null, camera: T.Camera) => {
    const h = duel?.hearts;
    root.hidden = !h?.shown;
    if (!h?.shown) return;
    const now = h.full + "/" + h.of;
    if (now !== drawn) {
      drawn = now;
      root.setAttribute("aria-label", `Tree hearts: ${h.full} of ${h.of}`);
      root.innerHTML = Array.from(
        { length: h.of },
        (_, i) =>
          `<svg viewBox="0 0 32 32" class="${i < h.full ? "full" : "lost"}${i === h.full && h.since !== null ? " new" : ""}"><path d="${HEART}"/><path class="crack" d="${CRACK}"/></svg>`,
      ).join("");
    }
    // Over the crown of the tree, but always on the screen and below the text.
    at.set(tree.x, height(tree.z) + 4.6, tree.z).project(camera);
    const half = root.offsetWidth / 2 + 8,
      top = panel.hidden ? 8 : panel.offsetTop + panel.offsetHeight + 8,
      x = ((at.x + 1) * innerWidth) / 2,
      y = ((1 - at.y) * innerHeight) / 2 - root.offsetHeight / 2;
    root.style.left = Math.max(half, Math.min(innerWidth - half, x)) + "px";
    root.style.top =
      Math.max(top, Math.min(innerHeight - root.offsetHeight - 80, y)) + "px";
  };
}

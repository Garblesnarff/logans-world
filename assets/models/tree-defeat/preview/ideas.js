// The three ideas for the defeat as blockouts. Idea 2 won and is the kit itself. The other two live only here.
import { drawFace, drawPuffs, TAU } from "../acts.js";
export const IDEAS = { dizzy: "1. Dizzy top", sneeze: "2. The big sneeze", nap: "3. Nap time" };
/** ideas.glb comes from: python build_defeat.py --ideas OUT */
export const ideaClips = async (GLTFLoader, url) => (await new GLTFLoader().loadAsync(url)).animations;
const at = (list, t) => { let now = list[0][1]; for (const [from, v] of list) if (t >= from) now = v; return now; };
const draw = {
  dizzy(emit, w, t) {
    drawFace(emit, { eyes: t < 12 ? "EyeSqueeze" : "EyeSwirl", mouth: t < 14 ? 0.6 : 0 }); drawPuffs(emit, w.foot, t - 158);
    if (t > 100) for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU + t * 0.06; emit("Spark", "world", w.foot.x + Math.cos(a) * 1.7, w.foot.y + (t > 158 ? 3.2 : 4.1), w.foot.z + Math.sin(a) * 1.7, 0, a, 0, 0.8, 0xffd23e); }
  },
  nap(emit, w, t) {
    drawFace(emit, { eyes: t < 14 ? "EyeSqueeze" : t < 52 ? "EyeWide" : "EyeShut", mouth: t >= 56 && t < 98 ? 1.1 : t > 156 ? 0.4 : 0 }); drawPuffs(emit, w.foot, t - 156);
    if (t > 160) for (let i = 0; i < 3; i++) { const u = ((t - 160) * 0.012 + i / 3) % 1; emit("Zed", "body", -0.7 - u * 0.9, 2.5 + u * 1.9, -0.9, 0, 0, 0.2, 0.5 + u * 1.1, 0xffffff); }
  },
};
export function play(kit, idea, tick) {
  if (idea === "sneeze") return kit.defeat({ tick });
  kit.study({ tick, clip: idea === "dizzy" ? "Dizzy" : "Nap", draw: draw[idea], crown: () => 1 });
}

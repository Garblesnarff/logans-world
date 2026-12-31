/**
 * The silver count beside the gold, with the silver coin of the HUD kit. The kit
 * has the picture but draws no count for it. This lives inside the kit's element
 * and uses its sizes and its movements.
 */
import { atlasUrl, sprites } from "../../../assets/ui/hud/hud.js";
import map from "../../../assets/ui/hud/hud.json";

const MOST = 9999;
const CSS = `
.lw-silver{position:absolute;top:var(--top);left:50%;translate:-50% 0;display:flex;align-items:center;gap:calc(var(--s)*2)}
.lw-silver.beside{translate:calc(var(--s)*54) 0}
.lw-tall .lw-silver.beside{top:calc(var(--top) + var(--s)*36);translate:-50% 0}
.lw-silver .lw-digits i,.lw-gain .coin~i{filter:grayscale(1) brightness(1.08)}
.lw-gain .coin{margin-right:calc(var(--s)*2)}`;

/** One picture of the atlas. It follows the size of the kit by itself. */
function picture(name: string, className = "") {
  const [x, y, w, h] = sprites[name],
    px = (v: number) => `calc(var(--s)*${v})`,
    n = document.createElement("i");
  n.className = className;
  n.dataset.picture = name;
  Object.assign(n.style, {
    width: px(w),
    height: px(h),
    backgroundSize: `${px(map.size[0])} ${px(map.size[1])}`,
    backgroundPosition: `${px(-x)} ${px(-y)}`,
  });
  return n;
}
const digits = (text: string) =>
  [...text].map((c) => picture(`digit-${c === "+" ? "plus" : c}`));

/** root: the element that holds the HUD kit. Call it again for a new kit. */
export function silverView(root: HTMLElement) {
  const hud = root.querySelector<HTMLElement>(".lw-hud")!,
    style = document.createElement("style"),
    box = document.createElement("div"),
    count = document.createElement("div"),
    coin = picture("coin-silver", "coin");
  style.textContent = CSS;
  box.className = "lw-silver";
  count.className = "lw-digits";
  box.hidden = true;
  box.setAttribute("role", "img");
  box.append(coin, count);
  hud.append(style, box);
  return {
    /** Like the gold, it hides at 0. */
    set(silver: number, gold: number) {
      const text = String(Math.min(MOST, silver));
      box.hidden = !silver;
      box.classList.toggle("beside", gold > 0);
      box.setAttribute("aria-label", `Silver: ${text}`);
      count.replaceChildren(...digits(text));
    },
    /** "+amount" floats up from this place of the screen, in pixels from root. */
    pulse({ x, y, amount }: { x: number; y: number; amount: number }) {
      coin.classList.remove("lw-pop");
      void coin.offsetWidth; // starts again when two gains come close together
      coin.classList.add("lw-pop");
      const gain = document.createElement("div");
      gain.className = "lw-gain";
      gain.dataset.once = "1"; // the kit removes it when its movement ends
      gain.append(picture("coin-silver", "coin"), ...digits(`+${amount}`));
      hud.append(gain);
      const w = gain.offsetWidth / 2,
        h = gain.offsetHeight;
      gain.style.left = `${Math.max(w, Math.min(root.clientWidth - w, x))}px`;
      gain.style.top = `${Math.max(h * 2.5, Math.min(root.clientHeight - h, y))}px`;
    },
  };
}

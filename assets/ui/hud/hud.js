// The picture HUD: health, tree, gold, pickaxe and picture prompts without words. It shows what set() says, reads no clock and holds no rules of the game.
import map from "./hud.json";

export const atlasUrl = new URL("./hud.png", import.meta.url).href;
export const sprites = map.sprites;
export const HINTS = ["move", "dodge", "throw", "swing", "behind", "friend", "slime", "walk", "join"];
/** Which key or button goes with a hint. "friend" and "slime" have none: the other hero acts. */
const KEYS = {
  move: ["keys-move-1", "keys-move-2", "pad-move"], walk: ["keys-move-1", "keys-move-2", "pad-move"], behind: ["keys-move-1", "keys-move-2", "pad-move"],
  dodge: ["key-space", "key-shift", "pad-dodge"], throw: ["key-f", "key-l", "pad-throw"], swing: ["key-e", "key-k", "pad-swing"], join: ["pad-dodge", "pad-dodge", "pad-dodge"], // only a gamepad joins, with its bottom button
};
const HEARTS = { full: 2, hurt: 1, out: 0 }, PHASES = ["fight", "stagger", "beaten"];
const HERO = { health: "full", pickaxe: false, input: "keys", hint: null, here: true }, MOST_GOLD = 9999;

const CSS = `
.lw-hud{position:absolute;inset:0;overflow:hidden;pointer-events:none;user-select:none;contain:strict}
.lw-hud *{box-sizing:border-box}
.lw-hud [hidden]{display:none!important}
.lw-hud i{display:block;flex:none;background-image:var(--atlas);background-repeat:no-repeat;image-rendering:pixelated}
.lw-hero,.lw-gold,.lw-tree,.lw-card,.lw-hint,.lw-gain{position:absolute;display:flex}
.lw-hero{top:var(--top);align-items:flex-start;gap:var(--g)}
.lw-hero[data-slot="1"]{left:var(--left)}.lw-hero[data-slot="2"]{right:var(--right);flex-direction:row-reverse}
.lw-face,.lw-slot{display:flex;flex-direction:column;align-items:center}
.lw-slot{padding-top:calc(var(--s)*12)}
.lw-slot i+i{margin-top:calc(var(--s)*-7)}
.lw-hearts{display:flex;margin-top:calc(var(--s)*-9);z-index:1;gap:var(--s)}
.lw-face{position:relative}
.lw-crown{position:absolute;top:calc(var(--s)*-3);left:50%;translate:-50% 0;z-index:1}
.lw-led .lw-hero{top:calc(var(--top) + var(--s)*11)}
.lw-gold{top:var(--top);left:50%;translate:-50% 0;align-items:center;gap:calc(var(--s)*2)}
.lw-digits{display:flex}.lw-digits i+i{margin-left:calc(var(--s)*-2)}
.lw-tree{bottom:var(--bottom);left:50%;translate:-50% 0;align-items:center}
.lw-twig{display:flex;margin-left:calc(var(--s)*-14);position:relative;z-index:-1}
.lw-twig>span{display:block;position:relative;height:calc(var(--s)*44)}
.lw-twig .leaf{position:absolute;left:calc(var(--s)*4);top:calc(var(--s)*12);transform-origin:50% 0}
.lw-hint{bottom:var(--bottom);flex-direction:column;align-items:center}
.lw-hint[data-slot="1"]{left:var(--left)}.lw-hint[data-slot="2"]{right:var(--right)}
.lw-hint i+i{margin-top:calc(var(--s)*-3);z-index:1}
.lw-card{left:50%;translate:-50% 0}
.lw-tall .lw-hero{flex-direction:column;align-items:center}
.lw-tall .lw-slot{padding-top:0}
.lw-tall .lw-tree{flex-direction:column}
.lw-tall .lw-twig{margin:calc(var(--s)*-6) 0 0;width:calc(var(--s)*108);flex-wrap:wrap;justify-content:center;z-index:1}
@keyframes lw-hit{0%{transform:scale(1)}15%{transform:scale(1.22) rotate(-7deg);filter:brightness(1.9)}40%{transform:scale(.94) rotate(6deg)}70%{transform:scale(1.05) rotate(-2deg)}100%{transform:scale(1)}}
@keyframes lw-pop{0%{transform:scale(1)}30%{transform:scale(1.3)}100%{transform:scale(1)}}
@keyframes lw-fall{0%{transform:none;opacity:1}30%{transform:translate(calc(var(--s)*10),calc(var(--s)*10)) rotate(35deg)}60%{transform:translate(calc(var(--s)*-8),calc(var(--s)*24)) rotate(-40deg);opacity:1}100%{transform:translate(calc(var(--s)*6),calc(var(--s)*44)) rotate(50deg);opacity:0}}
@keyframes lw-rise{0%{transform:translate(-50%,-50%) scale(.5)}15%{transform:translate(-50%,-90%) scale(1.15)}75%{transform:translate(-50%,-150%);opacity:1}100%{transform:translate(-50%,-190%);opacity:0}}
@keyframes lw-hold{0%,90%{opacity:1}100%{opacity:0}}
@keyframes lw-flash{0%,60%{outline:calc(var(--s)*2) solid #fff}100%{outline:0 solid #fff}}
.lw-hit{animation:lw-hit .45s}.lw-pop{animation:lw-pop .35s}.lw-fall{animation:lw-fall .9s both}.lw-gain{left:0;top:0;transform:translate(-50%,-50%);animation:lw-rise 1.1s both}
.lw-still .lw-hit,.lw-still .lw-pop{animation:lw-flash .35s step-end;border-radius:calc(var(--s)*8)}
.lw-still .lw-fall{animation:lw-hold .6s both}.lw-still .lw-gain{animation:lw-hold 1.1s both}`;

/**
 * Puts the HUD in root. root must have a size and a position (relative, absolute or fixed).
 * options.reducedMotion: true or false. Without it the setting of the computer decides.
 * options.inset: free pixels at the edges { top, right, bottom, left }, for page controls or a notch.
 */
export function createHud(root, { reducedMotion, inset = {} } = {}) {
  const doc = root.ownerDocument, view = doc.defaultView, media = view.matchMedia("(prefers-reduced-motion: reduce)");
  const el = (tag, name, parent) => { const n = doc.createElement(tag); if (name) n.className = name; parent?.append(n); return n; };
  const hud = el("div", "lw-hud"), style = el("style", "", hud);
  style.textContent = CSS;
  hud.style.zIndex = "2"; hud.style.setProperty("--atlas", `url("${atlasUrl}")`);
  let s = 1, small = 1, lost = null, disposed = false; // lost: the leaf that the last hit took away
  let state = { heroes: [{ ...HERO }, { ...HERO }], tree: null, gold: 0, card: null, leader: null };

  const scaleOf = (n) => (n.closest(".lw-hint,.lw-tree") ? small : s);
  /** scale is in screen pixels for one pixel of the picture. */
  function size(n, scale) {
    const [x, y, w, h] = sprites[n.dataset.sprite], px = (v) => `${v * scale}px`;
    Object.assign(n.style, { width: px(w), height: px(h), backgroundSize: `${px(map.size[0])} ${px(map.size[1])}`, backgroundPosition: `${px(-x)} ${px(-y)}` });
  }
  function show(n, name) {
    n.hidden = !name;
    if (!name || n.dataset.sprite === name) return n;
    if (!sprites[name]) throw new Error(`The HUD has no picture "${name}"`);
    n.dataset.sprite = name; size(n, scaleOf(n));
    return n;
  }
  const label = (n, text) => { n.setAttribute("role", "img"); n.setAttribute("aria-label", text); }; // for screen readers only

  const heroes = [1, 2].map((slot) => {
    const box = el("div", "lw-hero", hud), face = el("div", "lw-face", box), medal = el("i", "", face), crown = el("div", "lw-crown", face), jewel = show(el("i", "", crown), "crown"), /* in a box of its own: a face has one picture of its own, the medal */ hearts = el("div", "lw-hearts", face), slotBox = el("div", "lw-slot", box);
    const hint = el("div", "lw-hint", hud);
    box.dataset.slot = hint.dataset.slot = slot;
    return { box, face, medal, crown, jewel, hearts: [el("i", "", hearts), el("i", "", hearts)], slot: slotBox, pick: show(el("i", "", slotBox), "pickaxe"), key: el("i", "", slotBox), hint, picture: el("i", "", hint), hintKey: el("i", "", hint) };
  });
  const gold = el("div", "lw-gold", hud), coin = show(el("i", "", gold), "coin"), digits = el("div", "lw-digits", gold);
  const tree = el("div", "lw-tree", hud), treeFace = el("i", "", tree), twig = el("div", "lw-twig", tree), card = el("div", "lw-card", hud), cardPicture = el("i", "", card);

  function write(parent, text) {
    while (parent.children.length > text.length) parent.lastChild.remove();
    [...text].forEach((c, i) => show(parent.children[i] ?? el("i", "", parent), `digit-${c === "+" ? "plus" : c}`));
  }
  const keyOf = (kind, slot, input) => KEYS[kind]?.[input === "pad" ? 2 : slot - 1] ?? null;

  function draw() {
    hud.classList.toggle("lw-led", state.leader !== null);
    state.heroes.forEach((h, i) => {
      const n = heroes[i], slot = i + 1;
      n.box.hidden = !h.here; n.crown.hidden = state.leader !== i;
      show(n.medal, `hero-${slot}-${h.health}`);
      n.hearts.forEach((x, k) => show(x, k < HEARTS[h.health] ? "heart-full" : "heart-empty"));
      n.slot.hidden = !h.pickaxe;
      show(n.key, keyOf("swing", slot, h.input));
      n.hint.hidden = !h.hint;
      if (h.hint) { show(n.picture, `hint-${h.hint}-${slot}`); show(n.hintKey, keyOf(h.hint, slot, h.input)); label(n.hint, `Player ${slot}: ${h.hint}`); }
      label(n.box, `Player ${slot}: ${h.health}${h.pickaxe ? ", has the golden pickaxe" : ""}${state.leader === i ? ", leads" : ""}`);
    });
    const count = String(Math.min(MOST_GOLD, state.gold));
    gold.hidden = !state.gold; write(digits, count); label(gold, `Gold: ${count}`);
    tree.hidden = !state.tree;
    if (state.tree) {
      const { health, maxHealth, phase } = state.tree;
      show(treeFace, `tree-${phase}`); label(tree, `Tree: ${health} of ${maxHealth}, ${phase}`);
      while (twig.children.length > maxHealth) twig.lastChild.remove();
      while (twig.children.length < maxHealth) { const cell = el("span", "", twig); el("i", "wood", cell); el("i", "leaf", cell); }
      [...twig.children].forEach((cell, i) => { show(cell.children[0], i === maxHealth - 1 ? "branch-end" : "branch"); show(cell.children[1], i < health ? "leaf-full" : "leaf-gone"); });
    }
    card.hidden = !state.card;
    if (state.card) { show(cardPicture, state.card); label(card, state.card === "reward" ? "You got the golden pickaxe" : "More below soon"); }
    placeCard();
  }

  let width = 0, height = 0;
  function placeCard() {
    if (!state.card || !width) return;
    const [, , w, h] = sprites[state.card], dpr = view.devicePixelRatio || 1, big = state.card === "reward";
    const k = big ? Math.max(1, Math.floor(Math.min((0.9 * width) / w, (0.42 * height) / h, s * 2) * dpr)) / dpr : s; // the reward is large, the sign is small
    size(cardPicture, k);
    card.style.top = `${big ? Math.round(height * 0.44 - (h * k) / 2) : Math.round((inset.top ?? 0) + s * (width < height ? 98 : 44))}px`;
  }
  /** One picture pixel is a whole number of real pixels. Only below 2 does it take half steps, or a small window would lose a third of the size. */
  function resize() {
    width = root.clientWidth; height = root.clientHeight;
    if (!width || !height) return;
    const dpr = view.devicePixelRatio || 1;
    const want = Math.min(width / 300, height / 480) * dpr;
    s = Math.max(1, want < 2 ? Math.round(want * 2) / 2 : Math.round(want)) / dpr;
    const edge = (v) => `${(v ?? 0) + Math.round(5 * s)}px`;
    for (const [k, v] of Object.entries({ "--s": `${s}px`, "--g": `${2 * s}px`, "--top": edge(inset.top), "--right": edge(inset.right), "--bottom": edge(inset.bottom), "--left": edge(inset.left) })) hud.style.setProperty(k, v);
    hud.classList.toggle("lw-tall", width < height);
    small = width < height ? Math.max(1, Math.round(s * dpr * 0.75)) / dpr : s; // on a tall screen the ground is narrow: cards and tree are a step smaller
    for (const n of [tree, ...heroes.map((h) => h.hint)]) n.style.setProperty("--s", `${small}px`);
    for (const n of hud.querySelectorAll("i[data-sprite]")) size(n, scaleOf(n));
    placeCard();
  }
  const motion = () => hud.classList.toggle("lw-still", reducedMotion ?? media.matches);

  function play(n, name) {
    n.classList.remove(name); void n.offsetWidth; // starts again when two hits come close together
    n.classList.add(name);
  }
  hud.addEventListener("animationend", ({ target, animationName }) => {
    if (target.dataset.once) target.remove();
    else if (/^lw-(hit|pop|flash)$/.test(animationName)) target.classList.remove("lw-hit", "lw-pop");
  });

  function set(next = {}) {
    if (disposed) return;
    const to = { ...state, ...next };
    if (next.heroes) to.heroes = state.heroes.map((h, i) => ({ ...h, ...next.heroes[i] }));
    for (const h of to.heroes) {
      if (!(h.health in HEARTS)) throw new Error(`Unknown health "${h.health}"`);
      if (h.hint && !HINTS.includes(h.hint)) throw new Error(`Unknown hint "${h.hint}"`);
    }
    if (to.tree) {
      to.tree = { phase: "fight", maxHealth: 3, ...to.tree };
      const max = Math.max(1, Math.min(6, Math.round(to.tree.maxHealth)));
      if (!PHASES.includes(to.tree.phase)) throw new Error(`Unknown tree phase "${to.tree.phase}"`);
      to.tree = { ...to.tree, maxHealth: max, health: Math.max(0, Math.min(max, Math.round(to.tree.health ?? max))) };
    }
    if (![null, "reward", "below"].includes(to.card)) throw new Error(`Unknown card "${to.card}"`);
    if (![null, 0, 1].includes(to.leader)) throw new Error(`Unknown leader "${to.leader}"`);
    if (!Number.isFinite(to.gold)) throw new Error("gold must be a number");
    to.gold = Math.max(0, Math.floor(to.gold));
    const was = state.tree, is = to.tree;
    if (was && is && was.maxHealth === is.maxHealth && is.health < was.health) lost = is.health; // stays until pulse shows it
    else if (!is || !was || is.maxHealth !== was.maxHealth || is.health > was.health) lost = null;
    state = to; draw();
  }

  /**
   * One short movement. kind: "hero-1", "hero-2", "tree", "gold", "pickaxe-1", "pickaxe-2", "leader".
   * at: { x, y, amount } in pixels from the top left of root. Only "gold" uses it: "+amount" floats up from there.
   */
  function pulse(kind, at) {
    if (disposed) return;
    const [what, slot] = kind.split("-"), hero = heroes[slot - 1];
    if (what === "hero" && hero) play(hero.face, "lw-hit");
    else if (what === "pickaxe" && hero) play(hero.pick, "lw-pop");
    else if (what === "leader" && !slot) { if (state.leader !== null) play(heroes[state.leader].jewel, "lw-pop"); }
    else if (what === "tree" && !slot) {
      play(treeFace, "lw-hit");
      const cell = lost !== null && twig.children[lost]; lost = null; // only a leaf that set() took away falls, and only once
      if (cell) { const n = show(el("i", "leaf lw-fall", cell), "leaf-full"); n.dataset.once = "1"; }
    } else if (what === "gold" && !slot) {
      play(coin, "lw-pop");
      if (at?.amount > 0) {
        const n = el("div", "lw-gain", hud);
        n.dataset.once = "1"; write(n, `+${Math.min(MOST_GOLD, Math.floor(at.amount))}`);
        const w = n.offsetWidth / 2, h = n.offsetHeight; // stays inside the screen at every edge
        n.style.left = `${Math.max(w, Math.min(width - w, at.x))}px`; n.style.top = `${Math.max(h * 2.5, Math.min(height - h, at.y))}px`;
      }
    } else throw new Error(`Unknown pulse "${kind}"`);
  }

  root.append(hud);
  const watch = new view.ResizeObserver(resize);
  watch.observe(root); media.addEventListener("change", motion);
  motion(); resize(); draw();
  return {
    set, pulse,
    dispose() {
      if (disposed) return;
      disposed = true; watch.disconnect(); media.removeEventListener("change", motion); hud.remove();
    },
  };
}

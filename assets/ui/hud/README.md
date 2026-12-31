# Picture HUD

A HUD that a five-year-old can read without words: hero health, tree health, party gold, the golden pickaxe and picture prompts. The gold count is the only text. Nothing here is wired into the game.

![Moving preview](captures/moving.webp)

## Use

```js
import { createHud } from "./assets/ui/hud/hud.js";
const hud = createHud(root, { reducedMotion, inset: { top: 0, bottom: 0 } }); // root needs a size and a position
hud.set({
  heroes: [{ health: "full", pickaxe: true, input: "keys", hint: "swing" }, { health: "hurt", input: "pad", hint: null }],
  tree: { health: 2, maxHealth: 3, phase: "fight" }, // null hides it
  gold: 45,                                          // 0 hides it
  card: null,                                        // "reward" or "below"
});
hud.pulse("gold", { x, y, amount: 10 });             // "+10" floats up from this place of the screen, in pixels from root
hud.dispose();
```

A field that you leave out keeps its value. `set` only shows a state. Call `pulse` when something happens, after `set`. `pulse` never changes what the display shows: a leaf falls only when `set` took one away, and only once.

| What | Values |
| --- | --- |
| `heroes[n].health` | `full` two hearts, `hurt` one heart, `out` no heart and stars |
| `heroes[n].hint` | `move`, `dodge`, `throw`, `swing`, `behind` (go behind the tree), `friend` (your friend shoots the tree), `slime` (your friend hits the red side of the slime), `walk` (walk here), `join` (press this button to join with a gamepad), `null` |
| `heroes[n].input` | `keys` or `pad`: which prompt pictures |
| `tree.phase` | `fight`, `stagger`, `beaten`. The game's `fighting`, `staggered` and `defeated` map to these |
| `pulse` | `hero-1`, `hero-2`, `tree`, `gold`, `pickaxe-1`, `pickaxe-2` |

`set` throws on an unknown name. The kit holds no rule of the game, reads no clock and changes no game file. The movements are CSS animations: the browser runs them. With reduced motion there is no movement, only a short white line and a "+n" that stands still.

The game has no hero health yet, so `hurt` and `out` wait for a rule. PR #108 draws simple hearts for the tree; this kit can take their place.

## Style: three thumbnails first

![Styles](captures/styles.webp)

A stickers, B stone and wood, C storybook cards. **A was chosen, with the stone ring of B for the faces.** The wood and the cards hide more of the fight. The dark and white line of the stickers stays clear on bright grass and in the dark room.

## Pictures

![All pictures](captures/pictures.webp)

The heroes, the tree and the pickaxe are drawn from the real models. `source/plates.mjs` takes their pictures, `source/draw.py` makes the pixel art and the atlas. The same plates give the same bytes.

**After the review (#114):**

![Before and after](captures/review-114.webp)

- An empty heart is now a hole. Full against empty is **5.4:1** in light. Before, it was 2.9:1.
- "Hurt" has a pale burst, shut eyes, a wide mouth and tears. "Stagger" has huge eyes and stars, and the tree leans. Both change the outline, for faces of 45 pixels.
- "Behind" and "friend" show one idea each.
- In portrait the tree stands between the cards, one step smaller. The HUD covers at most 21% of the near ground (the lowest 40% of the screen). Before, it was 47%.
- One gold: base `#ffcc46`, edge `#e69a2e`, shine `#ffee7c`. They are the tones of the ore on the screen, and Nubby's coin uses the same three.

**New (#129):**

- **`coin-silver`**, the coin of the slime: the shape of the gold coin in three cool greys. `sprites["coin-silver"]` has its place in the atlas. The game can now draw it without its grey filter (`apps/web/src/silver.ts`). `createHud` does not draw silver.
- **The hint `slime`**: your friend hits the slime on its red side. The game shows the hint `friend`, with the tree, at the slime now (`apps/web/src/hudState.ts`, `needsFriend`).

## Over the real scenes

Real sets, heroes and camera solver of the game, low lock left and high lock right:

![Both locks](captures/both-locks.webp)

Portrait, 390 x 844:

![Portrait](captures/portrait.webp)

The beaten tree with a knocked-out hero, and the reward card:

![Moments](captures/moments.webp)

## Proof

`node assets/ui/hud/preview/check.mjs` (about 10 seconds):

- **Atlas:** 512 x 512, 62 pictures, 80 KB. Runtime 13.5 KB, no dependency.
- **Cover:** no picture lies over a hero or the tree in 36 views (three places, both locks, wide and tall). This holds for the places where the heroes stand in these captures. A hero who walks into a corner of the screen can go behind a picture.
- **Contrast:** 574 measurements, lowest 3.6:1, on the darkest and brightest scene and on pure black and white.
- **Sizes:** nothing leaves the screen and no two groups meet, from 360 x 640 to 2560 x 1440, keys and gamepad, gold at 9999.
- **Production:** a Vite production build emits the atlas with the same bytes.
- **Life:** 65 gains at one time leave no node and no animation. `dispose` leaves nothing.

`node assets/environments/first-room/preview/server.mjs` starts a server; open `/@fs/<repo>/assets/ui/hud/preview/index.html` to try each state by hand.

## Proposals for Logan to confirm

1. **Two hearts for each hero.** Three states are enough: well, hurt, asleep with stars.
2. **The tree has a branch with leaves.** Each hit takes one leaf. At the end the tree is bald, laughs and waves a white flag. It is not dead.
3. **A dizzy tree has spiral eyes and stars.** That is the time to throw.
4. **The coin has a pickaxe on it.**
5. **The pickaxe hangs beside the hero who holds it.** Nothing shows before somebody finds it.
6. **Swing keys: E for player 1, K for player 2, the top button on a gamepad.** They are free today.
7. **The "more below soon" sign:** the blue stairs go down and the moon still sleeps.
8. **The gold count hides at 0.**
9. **The silver coin is the gold coin in grey**, with the same pickaxe.
10. **The slime picture has a red arrow and a star** on the red side.

## Not tested

- Logan has not seen it. One stranger (an AI reviewer) named 16 of 17 pictures correctly. The blue shot, "hurt", "stagger", "behind", "friend" and "join" were drawn after that, and nobody new has read them.
- Not seen on a real phone or a television.
- With one screen pixel for each CSS pixel, some sizes (1280 x 720 for example) use 1.5 screen pixels for each picture pixel, so the lines are a little uneven there.

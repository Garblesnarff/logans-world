# The picture HUD

Issue #82, item 9. A player who cannot read can play. The only text on the screen is the gold number.

Before (left) and after (right), at 1120×630: [low view](low.webp) · [high view](high.webp). Rows: meadow, mid-fight, defeat, stairs, mining. [Portrait 390×844](portrait.webp) and [phone landscape 844×390](phone.webp): the first picture is before. [Moments](moments.webp): shoot now, the light, the reward card, two heroes who are out in the sweep drill.

## How it works

- `hudState.ts` is pure. Facts go in, pictures come out. It also has the lessons: a prompt stays until this hero has done the thing one time. Enter, B and T start new lessons.
- `hud.ts` mounts the kit of `assets/ui/hud`. It calls `set`, then `pulse`. When a picture hides more than a tenth of a hero, the tree or the ore, the picture goes thin.
- `main.ts` collects the facts on each frame, and the lessons and the short movements on each tick.
- The debug frame has `hud`, `screen` (boxes in pixels) and `controls`.

| Address | Screen |
| --- | --- |
| `/` | pictures only |
| `/?debug=frame` | pictures only, with the debug record. The tests use it |
| `/?debug` | also the words of the fight, of the sweep drill and of F3 |

## Prompts

One picture for each hero, the first of this list that applies: join, move, dodge, then in the fight walk to the light, friend shoots, throw now, behind the tree, and outside the fight swing, throw.

"Throw" teaches three things, each one time: hit a stone or a pillar, wake the tree, and the team shot.

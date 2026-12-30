# The tree loses, leaves and comes back

Issue #92. The last hit makes the tree sneeze off all its leaves. The golden pickaxe was in them.
The tree does not die: it raises a white flag, says goodbye and drills itself into the ground. A flower marks the place where it can come back.

![The whole story](captures/moving.webp)

## Proposals: Logan says yes or no

1. **The last hit makes the tree sneeze.** A leaf falls on its nose. Ah... ah... CHOO! All leaves fly off.
2. **The tree is bald**, with the rings of a cut tree on its head. Then a small flower grows there.
3. **The reward was hidden in the leaves** and flies out with the sneeze.
4. **"I give up!" is a small white flag.** The tree waves goodbye with it.
5. **The tree drills itself into the ground.** The flower looks round one more time and pops down.
6. **The flower comes up first** when the tree returns. Players who know it have a short warning.

## Three ideas

![Three blockouts](captures/ideas.webp)

| Idea | For | Against |
|---|---|---|
| 1. Dizzy top: spins and sits down | Clear and quick | Swirls and stars look like the daze that the tree already has after a normal hit. A player can think that the fight goes on |
| **2. The big sneeze** | The outline changes, so it reads from behind. It explains the reward. It has a joke at the end | The longest build-up: 1.6 s |
| 3. Nap time: yawns, falls asleep, snores | Calm and friendly | From behind, only the letters tell it. It gives no reason for a reward |

## The defeat, 208 ticks

![Defeat](captures/defeat.webp)
![Both game cameras, from the front and from behind](captures/cameras.webp)

## Leave and return

![Leave and return](captures/leave-return.webp)

The return ends in the pose of a role: `caster` or `healer`, from `../tree/poses.json`.

## The reward

![Reward](captures/reward.webp)
![Far](captures/far.webp)

The light is almost clear up to 1.7 m, so that the gold pickaxe does not stand before a gold wall.

Pixels of the light at 640 x 360, by the distance from the heroes to the light:

| Heroes to light | 4 m | 8 m | 10 m | 12 m | 15 m |
|---|---|---|---|---|---|
| Low camera, light ahead | 5,638 | 3,771 | 2,219 | 1,861 | **1,529** |
| High camera, light ahead | 3,946 | 1,868 | 584 | **0** | **0** |
| Low camera, light at the side | 11,225 | 551 | 0 | 0 | 0 |
| High camera, light at the side | 7,323 | 7,945 | 3,593 | 813 | 0 |

**The high camera cannot show a light 15 m ahead of the heroes, at any height of the light.** It looks down at 55 degrees, so the top edge of the picture meets the ground about 12 m ahead. The camera itself is about 19 m from the light when the heroes are 6 m away, and there the light shows well. For a larger distance the game needs an arrow at the edge of the screen, or a camera that shows the landing place for a moment.

## Use

```js
import { createTreeDefeat, facts } from "../../../assets/models/tree-defeat/tree-defeat.js";

const kit = await createTreeDefeat(T, GLTFLoader, { ground: (x, z) => height(z), reducedMotion });
scene.add(kit.root);                              // at 0, 0, 0
kit.bind(boss);                                   // the group that holds tree.glb

const { slot } = kit.defeat({ tick, landing: { x: 2.3, y: 1.5, z: -5.7 } });
kit.pickup({ tick, by: { x, y, z }, slot });      // the feet of the hero who takes it
kit.leave({ tick });
kit.comeBack({ tick, role: "healer" });

// each drawn frame, after your own tree code
kit.view(camera);
const busy = kit.sample(tick);                    // false: your code has the tree again

kit.clear();                                      // everything as before
kit.dispose();
```

| Act | Cue | Tick |
|---|---|---|
| `defeat` | `defeatHit` | 0 |
| | `sneeze`, `rewardOut` | 97 |
| | `rewardLanded` | 145 |
| | `rest`, then a loop of 120 ticks | 208 |
| `leave` | `wave`, `dig`, `gone`, `sproutGone` | 26, 88, 120, 172 |
| `return` | `sprout`, `out`, `leaves`, `landed`, `ready` | 0, 48, 74, 84, 138 |
| pickup | burst, end | 26, 48 |

The cues are the same with reduced motion, so the setting never changes the game.

### Rules

- `sample(tick)` is the whole picture of that tick. Any order works. The kit reads no clock and decides nothing.
- The clips own `Body`, `Aim`, both brows and all arm nodes. `Aim` is new: the collar follows the trunk. `Tree` stays with the game.
- While `sample` returns true, do not write these nodes after it, and do not make the tree see-through. The effects are not part of the tree, so they would stay solid.
- The kit hides the tree group from `gone` until `out`. Take the collision away on `gone` and give it back on `out`. No hero may stand on the flower then.
- The default landing place is 2.6 m from the tree, beside it. A light in front of the tree hides its face.
- `reward({ tick, from, to })` gives a reward without the tree, for another boss or a chest. The pool has 4 places.

### Reduced motion

![Reduced motion](captures/reduced-motion.webp)

No spin, no shake, no jump, no flying leaves. The trunk turns at most 9 degrees a second. The reward fades in at its place, and the light stands still.

## Numbers

| | |
|---|---|
| Files | `defeat.glb` 249 KB, `props.glb` 79 KB, `defeat.json` |
| Added while it plays | at most 11 draw calls, 8,840 triangles (three moments measured) |
| `sample()` alone, software renderer | median 0.4 ms |

The meadow of the preview takes about 100 ms a frame in the software renderer, so a difference with the kit cannot be measured there. Nobody has measured a real device.

## Files and checks

```
python build_defeat.py                          # pip install bpy==5.3.1 numpy
python build_defeat.py --ideas OUT              # the two ideas that did not win
node preview/check.mjs --bench
node preview/capture.mjs RAW                    # also --film, --reduced and --ideas OUT/ideas.glb
python preview/captures.py RAW
node ../../environments/first-room/preview/server.mjs    # then open /assets/models/tree-defeat/preview/index.html behind the printed /@fs path
```

## Weak points

- The face is flat pictures in front of the trunk. In the spin, seen from the side, they stand a few centimetres off the bark.
- The tree of today has only one look. The healer role changes the pose and not the colour of the leaves.
- A critic said that a child can think the tree just vanished when only the flower is left. The wave with the flag must do that work. Only Logan can tell.
- There is no sound. The sneeze needs one.

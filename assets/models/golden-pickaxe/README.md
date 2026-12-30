# Logan's golden pickaxe

Logan said there is a golden pickaxe that can mine anything. This folder holds the pickaxe, its hand sockets, the strike effects and the reward on the ground. The clips are beside the heroes in `../adventurers/`. No existing adventurer file changed. Nothing here is wired into the game.

![Three silhouettes](captures/silhouettes.webp)

**Classic** won: two long points, one crossbar, a clear T from above. **Curl** reads as a shepherd's crook. **Sun and hammer** hides the point that Logan needs.

![Moving preview](captures/swing-moving.webp)

## Use

```js
import { createPickaxes } from "./assets/models/golden-pickaxe/golden-pickaxe.js";
const kit = await createPickaxes(T, GLTFLoader, { reducedMotion });
scene.add(kit.root);
const hand = kit.equip(model, "player-1");      // or "player-2". model: the scene of the hero
hand.swing(tick);                               // the golden arc. null hides it
kit.strike({ tick, point: hand.strikePoint(), from: player, seed });
kit.pickup(0, { x, y, z });                     // the reward. null takes it away
kit.view(camera); kit.sample(tick);             // once per drawn frame
```

Play `hand.clips.*` on the same `AnimationMixer` as the other clips of that hero. `MineOut` and `MineAway` play once (`LoopOnce`, `clampWhenFinished`). For a swing that is held down, loop `MineSwing`: it starts and ends in the pose of `MineHold`. The clips key the whole body, so they are for a hero who stands still. A mix with `Walk` is not tested.

| Clip | Ticks at 60 Hz | Cue |
| --- | --- | --- |
| `MineOut` | 24 | `appear` 9 |
| `MineHold` | 120, loop | |
| `MineSwing` | 36, loop | **`strike` 18** (0.3 s) |
| `MineAway` | 20 | `gone` 13 |

The cues are for art and sound. They never decide damage. The game rules own that.

## Hand sockets

`PickSocket` is a child of `ArmL` in both heroes. `equip` makes it. The clips move it, so these are the rest values, in metres. The full numbers are in `../adventurers/mining.json`.

| Hero | Position | Quaternion x, y, z, w | Strike point from the hero, who looks along -Z |
| --- | --- | --- | --- |
| player-1 | -0.26, -0.41, -0.13 | -0.5376, 0.5534, -0.0844, 0.6306 | -0.396, 0.703, -1.377 |
| player-2 | -0.26, -0.30, -0.23 | -0.5194, 0.5310, 0.0158, 0.6693 | -0.352, 0.754, -1.294 |

The blow lands to the left of the hero so that the body does not hide it from behind. `pickaxe.json` holds the real hit point of each hero in `strike.heroes`: `point`, `left`, `reach` and `turn`.

| Hero | Left | Reach | Turn |
| --- | --- | --- | --- |
| player-1 | 0.396 m | 1.433 m | -0.280 rad (16 degrees to the right) |
| player-2 | 0.352 m | 1.341 m | -0.266 rad (15 degrees to the right) |

If the game aims straight ahead, turn the model by `turn` during the swing. The point then lands on the line of aim, at `reach`.

The pickaxe shows only while a mining clip plays: from tick 9 of `MineOut` to tick 13 of `MineAway`. After `equip()` and after a stopped clip the hand is empty.

## Evidence

![Before and after: the flash](captures/before-after-flash.webp)
![Waystone from both game cameras](captures/meadow.webp)
![Ore seam from both game cameras](captures/room.webp)
![The clips](captures/clips.webp)
![The holes](captures/mined.webp)
![The reward](captures/reward.webp)
![Reduced motion](captures/reduced-motion.webp)

The preview cuts the cubes with the voxel code of the game, seven cuts per blow so that the hole is easy to see. The size of a hole in play is a game rule and not part of this kit.

| Measured by `preview/check.mjs` | |
| --- | --- |
| Point of the real pickaxe to the published strike point, tick 18 | 0.1 mm, both heroes, both places |
| Triangles | pickaxe 428, chip 10, spark 28 |
| All of it: two pickaxes, arcs, sparks and chips | 9 draw calls, 1,936 triangles |
| Frame time without and with it, 640 x 360, software renderer | median 7.0 and 7.8 ms, p95 8.0 and 9.3 ms |
| 40 strikes in one tick | use the 8 places of the pool |
| Four builds and teardowns | 0 geometries and 1 texture left each time |
| Pickaxe corners inside a head or body, worst tick | swing and hold 0%, put away 4.9%, take out 1.6% |
| Vite production build | emits all three models and draws them |

Reduced motion: no arc, one still pale star, the chips lie on the floor at once, and the reward does not turn or bob. The body still swings, because the swing tells the player what happens.

## Weak points

- At the high camera the wind-up shows the head from its edge, so for some ticks it looks like a blade. The hold and the take-out show the full T.
- A pale flash with a dark rim now marks the contact on gold. When both heroes strike the ore on the same tick, the two flashes still run together.
- No real graphics card, phone or child has tested this.

## Work it again

```sh
python build_pickaxe.py [--concepts DIR]      # Blender as a Python module: pickaxe.glb, pickaxe.json
python ../adventurers/build_mining.py         # the clips and mining.json
python ../adventurers/check_mining.py
node preview/check.mjs --bench
node preview/server.mjs                       # a page to look at it
node preview/capture.mjs RAW; node preview/capture.mjs FILM --film; node preview/capture.mjs RAW --shapes DIR
python preview/captures.py RAW FILM
```

Work time by the clock: 14 minutes, with five revisions after the first full swing. Two rounds of a fresh critic saw stills only. Round one led to the pale shaft, the pose that shows the T, and holes that you can see.

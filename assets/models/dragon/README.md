# Logan's dragon on Mars

A proud rival, 4 m high, in pixelated 3D. He has 13 clips, fire, a tail sweep and a funny defeat. With him comes a small piece of Mars with lava and water. It is art only: no game wiring.

![moving preview](captures/moving.webp)

## Logan must say yes or no

Logan decided: there is a dragon, he is on Mars, the tree heals him, and water with lava beats him. **All of this is a proposal:**

| | Question | Proposal in these files |
|---|---|---|
| 1 | What colour is he? | A, blue-green with gold wings. B is green and C is purple: `captures/choose-colour.webp` |
| 2 | What shape is he? | He stands on two legs, with horns, wings and a long tail. The other two: `captures/ideas.webp` |
| 3 | How big is he? | 4 m, 2.3 heroes. Bigger, and the high camera cuts off his head when he can hit you |
| 4 | How does he move? | He stomps. He flies only when he comes and goes |
| 5 | What are his attacks? | Fire from left to right, and one full turn with the tail. After the turn he is dizzy |
| 6 | What is his character? | Proud, and a little silly. After the fire he has to burp |
| 7 | What do water and lava make? | Purple goo that holds him like glue |
| 8 | How does he lose? | He takes a big breath and only a small puff comes out. He sits down, laughs and waves with a wing |
| 9 | What does Mars look like? | Red ground, dark rocks, pink sky, two small moons. The water comes from blue ice |
| 10 | What does the dragon do when he comes back? | Idea only, not built: he flies over the arena and makes new lava pools. He then needs a loop in the air |

| 11 | Is the dragon a "he"? | Not decided. These files say "he" only to keep the text short. Nothing in the model or the names depends on it |

The earlier idea that lava surrounds him is not used: one pool leaves space for two heroes. That is also open.

## Pictures

| | |
|---|---|
| Three first shapes, each with a hero | `captures/ideas.webp` |
| Him, both heroes and the tree in both game cameras; portrait | `captures/scale.webp`, `captures/portrait.webp` |
| The warnings at their ticks, also from behind | `captures/tells-fire.webp`, `captures/tells-tail.webp` |
| Water, lava, the goo and the hearts of the tree | `captures/mixture.webp` |
| All clips, and with reduced motion | `captures/clips.webp`, `captures/reduced-motion.webp` |

To see it move, start `node assets/environments/first-room/preview/server.mjs`, open the printed address and replace `environments/first-room` with `models/dragon`. Press **Story**.

## Corrections of issue #123

Each picture has the same call and the same tick on the old kit (above) and on the new kit (below).

![Reduced motion: the tail](captures/review-tail.webp)
![The fire warning stays](captures/review-fire.webp)
![The goo stays](captures/review-goo.webp)
![The fire warning from behind](captures/review-behind.webp)
![The scale pictures with the tree](captures/review-scale.webp)

1. **Tail with reduced motion.** The tail still swings to one side, but now a ring closes round him from tick 44 to 63, with dust on all sides. The picture is the full circle, as the rule is.
2. **Fire warning.** The whole warning stays until `fireAt()` ends, on tick 128. Its line stays until the last flame is out, on tick 146.
3. **Goo.** It stays through `Hurt` and `Healed`, and he stays as deep in it as before. Then he goes back to `Stuck`. The goo ends when he jumps out in `Exit`, or when the game plays a clip in which he is free.
4. **From behind.** Light rises from the line of the warning, beyond him, and a flame grows between his horns.
5. **Water.** The pool has a place for each drop of four pours that overlap, and for all bubbles. The kit keeps the last four pours.
6. **Scale pictures.** The tree is in the high camera and in portrait. For these pictures it stands next to him.
7. **"He"** is question 11 above.

## Use

```js
import { createDragon, fireAt, turnAt } from "./dragon.js";
import { createMars } from "./mars.js";
const dragon = await createDragon(T, GLTFLoader, { reducedMotion });
const mars = await createMars(T, GLTFLoader, { modules, pools: [{ x: 4.6, z: -1.6 }], springs: [{ x: 8.6, z: -3.6 }] });
scene.add(dragon.root, mars.root);
dragon.place({ x: 0, z: -3, yaw: Math.PI });      // yaw 0: he looks along -Z
dragon.play("Breath", { tick });                    // goes on with Idle by itself
const hit = dragon.heal({ tick, from: treeTop });   // play "Healed" on tick hit
const wet = mars.pour({ tick, from, to }); mars.mix(0, { tick: wet });
for (const kit of [dragon, mars]) { kit.view(camera); kit.sample(tick); }
```

- The kits read no clock and hold no game state. The same calls and the same tick give the same picture. `clear()` and `dispose()` leave nothing behind.
- **The pictures never decide damage.** `fireAt(k)` says where the fire is on the floor. `dragon.json` has reach, arc, tells, strikes, sockets, bounds and every cue.
- `TurnL` and `TurnR` move the body. The game turns him by `turnAt(k)`, up to 90 degrees in one clip.
- `Stomp`: rate = speed / 1.8.
- For the goo, put him on the pool and play `Stuck`. After that `Hurt`, `Healed`, `Defeat`, `Beaten` and the start of `Exit` keep the strings.
- The warnings are flat and lie at the height of his feet. They need a flat floor.
- The tail in reduced motion swings to one side. A ring that closes shows the full circle.

## Numbers

| | |
|---|---|
| Fire | 60 ticks of warning, 46 of fire. 1.2 to 5 m, 60 degrees. The fire needs 22 ticks to the floor |
| Tail | 44 ticks of warning, 20 of sweep. 3.84 m, all round |
| Size | 4.0 m high, 5.3 m with open wings |
| He adds, with shadows | 38 to 45 draw calls, 20 000 to 27 000 triangles |
| The Mars patch adds | 17 draw calls, 40 000 triangles |
| Files | `dragon.glb` 850 KB, `mars.glb` 313 KB, `effects.glb` 33 KB |
| Frame time, no graphics card, 640 x 360 | heroes and tree 12 ms, with the Mars patch 23 ms, with him 26 ms, with his fire 27 ms |

`node assets/models/dragon/preview/check.mjs` proves these, and that he fits in both cameras in 16:9, 19:9 and 9:16 when the heroes stand at the end of his fire. It also makes a production build and draws the built page.

## Make it again

`python build_dragon.py` (bpy 5.3.1, numpy) writes the three models and `dragon.json`, the same bytes each time. It reads `../nubby/nubby_shape.py` and `../tree-response/cubes.py`. `node preview/capture.mjs DIR`, then `python preview/captures.py DIR` make the pictures. `captures/ideas.webp` is from the first comparison and has the first colours.

## Not tested

- Nobody showed it to Logan. If he finds the dragon funny or scary is not known.
- The game draws the heroes over the world in a second pass (`main.ts`). This preview uses one pass, so here he can stand before a hero. Look at that when he goes into the game.
- No real phone, no real graphics card, no sound, no game code.
- Two reviewers who did not make it saw earlier pictures. Both said that the goo was not clear. It was made again after that, and nobody new has seen the new one.

## Times

UTC, 30 December 2026. Start 21:25. Three shapes 21:29. First pass with all clips and effects 21:33. Revisions 21:34 to 21:46: size, warnings, goo (two times), stomp, laugh and wave. Finish 21:47. **That is 22 minutes on the clock, less than the 45 to 90 of the issue.** The work stopped when the checks passed and the weak points that were found were corrected.

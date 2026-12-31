# The hut with the moths

Issue #129, from Logan's map and words. The hut is the home of the party. Two heroes come here to get well. Many colourful moths live inside. They are pets and they have no job.

![Home, in, warm, well](captures/moving.webp)

## Proposals: Logan says yes or no

Logan said: hut, healing, countless colourful moths. **All of this is a proposal:**

1. **The hut is a big triangle**, like a tent with a wooden roof. There is a triangle in the orange place on Logan's map. Logan has not said that it is the hut.
2. **It has two feelers on the roof**, like a moth.
3. **It has things from the map:** the orange ground, the road with yellow dashes to the door, a green wreath with a red bow, the moon, and coloured balls of light like the balls on Logan's trees.
4. **The roof goes away when somebody walks in**, like a doll's house. So both players always see their hero.
5. **To get well, stand on the round rug by the fire.** The rug is a moth with two wings: one wing for each hero. A ring of light closes, and a red heart comes.
6. **Two beds:** orange for player 1, purple for player 2.
7. **Nubby has a basket** with a green and a grey cushion. There is space for two imps.
8. **A moth sits on a hero's head** for a moment, and then it flies away.

## Three shapes first

![Three shapes with both heroes, by night](captures/silhouettes.webp)

| Shape | For | Against |
|---|---|---|
| **1. Moth tent** | The strongest outline. The triangle of the map. The bright front looks at the player | The room is narrow at the top |
| 2. Round hut | Soft and friendly | The high camera sees only a brown roof. The windows are hidden |
| 3. Wings | Wide, and also a moth | Low: from the front it looks like a common barn, and the roof hides the yard |

## Outside

![Outside](captures/outside.webp)

## Inside

![Inside](captures/inside.webp)
![Portrait, 390 x 844](captures/portrait.webp)

Outside and inside are one place, with no jump. For a camera behind the hut, the back wall goes away too. When the roof is off, the sides are 1.3 m high and the front is 0.45 m high. Two short posts and a mat with an arrow show the way out.

## The moths

![Moths](captures/moths.webp)

There are 400 moths in 12 colours and 4 patterns, in **one draw call** and 3,200 triangles. They fly, sit on the walls, the chimney and the beds, and lift off when a hero is nearer than about 1.5 m. No moth flies before the face of a hero. A few fly round the lamps outside. With reduced motion they fly slowly and sit for longer.

| Moths | Draw calls | Triangles | One frame |
|---|---|---|---|
| 0 | 43 | 46,954 | 106 and 115 ms |
| 100 | 44 | 47,766 | 125 ms |
| 400 | 44 | 50,154 | 107 and 107 ms |
| 1,600 | 44 | 59,754 | 111 ms |

Whole picture with both heroes and shadows, 640 x 360, the same machine, a software renderer. It has no graphics card, so only the difference tells something, not the time. The runs differ by more than 10 ms, so the cost of 400 moths is too small to measure here.

## To get well

![Healing](captures/heal.webp)

The kit only shows it. The game decides who gets well, and when.

## Use

```js
import { createHut, layout } from ".../assets/environments/hut/hut.js";
const hut = await createHut(THREE, GLTFLoader, { moths: 400, reducedMotion, detail: "high" });
scene.add(hut.root);                      // the doorstep is at 0, 0, 0. The door looks along +Z
hut.door("open", { tick });
hut.show("inside", { tick });             // the first hero is in: the roof goes away
hut.show("outside", { tick });            // the last hero is out: it comes back
const well = hut.heal(0, { tick });       // returns the tick of "healed"
hut.view(camera, [{ x, z }, { x, z }]);   // each frame. null for a hero who is not here
hut.sample(tick);
```

- The same calls and the same tick give the same picture. The kit has no clock, no random number and no rule.
- `{ outside: false }` leaves out the ground, the road, the fence, the counter and the wood rack, for a map that has its own.
- The two lamps of the kit also light layer 1, where the game draws the heroes. With `detail: "low"` there are 200 moths, and the yard has no shadow.
- The kit brings no moon and no sky. The previews use one moon light and one sky light.

| Cue, ticks at 60 Hz | |
|---|---|
| door | open 0, wide 26 |
| inside | start 0, lift 8, off 48 |
| outside | start 0, drop 4, on 44 |
| heal | start 0, sparks 6, **healed 90**, end 150 |

## Places

`layout.js` and `hut.json` have all numbers, in metres.

| | |
|---|---|
| Hut | 10.3 wide, 9.2 deep, ridge at 7.3 |
| Door | x 0, z 0, 2.2 wide. Two heroes fit side by side |
| Where a hero walks inside | x -3.3 to 3.3, z -7.3 to -0.35, without the `blocks` |
| Join | x -0.68 to 0.68, z -0.35 to 0.6 |
| Yard | a circle of 9.6 m round x 0, z -2.4, open at the road (z 7) |
| Get well | x -0.62 and 0.62, z -4.9 |
| Nubby | x 2.28, z -2.75, and a second place |

**Empty places for later:** `wood-pile` (left of the door, 12 logs), `trade` (an empty counter with a roof, right of the door), `golden-pickaxe` (two pegs over the fire). They have no job now.

`free({ x, z })` says if a hero can stand there. It is for previews and tests.

## Make and check

```sh
python source/build.py                    # needs bpy: writes hut.glb, hut.json and layout.js
node preview/check.mjs                    # about 15 seconds
python source/concepts.py C.glb && node preview/capture.mjs RAW C.glb && python preview/captures.py RAW
```

`node preview/server.mjs`, then open the address: walk in with WASD and the arrows.

The check walks a hero from the gate to each place, counts how much of each hero shows from the front and from behind in both cameras (wide and tall), measures that the moths stay in the room and leave a hero, and makes a production build.

## Not tested

- Logan has not seen it. Only Logan can say "that is my hut".
- No real phone, tablet or graphics card. No sound.
- It is not in the game: the way from the meadow, the walls and the healing are not wired.

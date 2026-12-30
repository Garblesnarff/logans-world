# The secret slime with the red side

Issue #93, from Logan's idea: "a secret slime that explodes when you hit it on its red side". The first enemy for the room under the stairs.

![The whole story](captures/moving.webp)

## Proposals: Logan says yes or no

1. **It hides under a floor stone.** The stone has a curl, but it is one block, and the floor round it is laid in rings. Every four seconds the stone lifts and two eyes look out.
2. **It is half slime, half snail.** The red side is a round shell with the curl of the room. So the target has a colour *and* a sign, for players who do not see red well.
3. **A green hit makes it laugh.** The hit bounces off with three small sparks. The slime squashes, jumps up and laughs with closed eyes.
4. **A red hit makes it swell like a balloon**, with a "!" over its head. Half a second later it pops into gold stars and paper.
5. **The drops stay for about four seconds**, red ones where the red side was.

## Three shapes

![Three shapes](captures/ideas.webp)

| Shape | For | Against |
|---|---|---|
| 1. Drop | Everybody knows it as a slime | From above it is round: only the colour tells the front from the back |
| **2. Snail** | The shell and the tail also show the direction. It fits a room full of curls | It needs the most triangles of the three |
| 3. Cube | Clear faces | It looks like the blocks that the players dig in this room |

## The clips

![Clips](captures/clips.webp)

## The red side at 8 angles

![Eight angles in both cameras](captures/angles.webp)

Share of the slime's pixels that are red, at 640 x 360. 0 degrees: it looks at the camera.

| | 0 | 45 | 90 | 135 | 180 | 225 | 270 | 315 |
|---|---|---|---|---|---|---|---|---|
| Low camera | 4 % | 14 % | 36 % | 48 % | 61 % | 49 % | 36 % | 15 % |
| High camera | 14 % | 21 % | 35 % | 44 % | 51 % | 44 % | 35 % | 20 % |

The top of the shell stays red also from the front. It says "there is something red behind me". The part of the shell that looks forward is dark green.

## In the first room

![Both game cameras](captures/cameras.webp)

## Use

```js
import { createSecretSlime, facts, motion } from "../../../assets/models/secret-slime/secret-slime.js";

const kit = await createSecretSlime(T, GLTFLoader, { slimes: 2, ground: (x, z) => 0, reducedMotion });
scene.add(kit.root);                             // at 0, 0, 0

kit.place(0, { x, y, z, yaw });                  // yaw 0: the face looks along -Z
kit.play(0, "Hop", { tick });

// each drawn frame
kit.view(camera);
kit.sample(tick);

kit.remove(0); kit.clear(); kit.dispose();
```

`Wake`, `Hop`, `Turn` and `SafeHit` go on to `Idle` by themselves. `RedHit` goes on to `Explode`, starts the explosion on `pop` and then hides the slime. `burst({ tick, at, yaw })` gives an explosion without a slime.

**The game moves and turns the slime.** `motion("Hop", t)` and `motion("Turn", t)` give 0 to 1, so that the feet and the floor agree:

```js
const f = facts.hop.distance * motion("Hop", tick - began);
kit.place(0, { x: x0 - Math.sin(yaw) * f, z: z0 - Math.cos(yaw) * f, yaw });
```

| Clip | Ticks | Cues at 60 Hz |
|---|---|---|
| `Hidden` | 240, loop | `peek` 144, `shut` 206 |
| `Wake` | 54 | `rattle` 0, `jump` 12, `land` 34, `stoneBreaks` 42, `awake` 54 |
| `Idle` | 96, loop | |
| `Hop` | 42 | `windup` 0, `leave` 13, `land` 30. 1.5 m far, 0.62 m high |
| `Turn` | 24 | `turn` 5, complete on 17 |
| `SafeHit` | 28 | `bounce` 0, `laugh` 8 |
| `RedHit` | 30 | `redHit` 0, `pop` 30 |
| Explosion | 300 | drops land up to 45 ticks after `pop`, and fade from 240 |

`slime.json` holds all numbers: the bounds, the red side (150 degrees wide, straight behind the face), the hop and the cues.

### Rules

- Nothing here decides damage. The game compares the direction of the hit with `redSide` and then plays `SafeHit` or `RedHit`.
- The slime needs `Turn` to be slower than a player who runs round it. If it turns at once, nobody ever reaches the red side. One hero in front and one behind is the easy way.
- `sample(tick)` is the whole picture of that tick, in any order. The kit reads no clock.
- Draw the slime in the pass of the heroes (`kit.root.traverse((n) => n.layers.set(1))`), else a hero behind the slime is drawn over it. The slime is cut at the floor, so it does not show through the ground in that pass.
- While it is hidden, a hero can walk over the stone. It stands 2.5 cm above the floor.

### Reduced motion

![Reduced motion](captures/reduced-motion.webp)

The option `reducedMotion` takes the `...Calm` clips. No jump, no shake, no flying stone or paper. The drops and the stars come up at their places, and the slime shrinks for 16 ticks after `pop`. All cues stay the same.

## Numbers

| | Draw calls | Triangles |
|---|---|---|
| Hidden | 4 | 2,012 |
| Awake | 4 | 1,678 |
| Green hit | 5 | 2,182 |
| Explosion, 15 ticks after the pop | 3 | 11,280 |

`slime.glb` and `effects.glb` have no textures. `sample()` takes about 0.8 ms (median) in the software renderer with two slimes. The room itself takes about 100 ms a frame there, so a difference cannot be measured. Nobody has measured a real device.

## Files and checks

```
python build_slime.py                           # pip install bpy==5.3.1 numpy
python build_slime.py --ideas OUT               # the three shapes
node preview/check.mjs --bench
node preview/capture.mjs RAW                    # also --film, --reduced and --ideas OUT/slimes.glb
python preview/captures.py RAW
```

`preview/index.html` plays the story and each clip. `../../environments/first-room/preview/server.mjs` serves it.

## Weak points

- In the high camera with the heroes far apart, the slime is small. The colours still read, the face does not.
- The explosion has 11,280 triangles for about one second. Two at the same time double that.
- There is no sound. The pop and the laugh need one.

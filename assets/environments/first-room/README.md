# The first room

The room at the foot of the blue spiral: four pillars that break, gold ore in the wall, and a wall that is a door.

![The room](captures/hero.webp)

**[Moving preview](captures/room-moving.webp)**: walk in, break a pillar, hit the ore, find the door and open it.

![Arrival and join](captures/arrival.webp)
![Pillar states](captures/pillars.webp)
![Ore](captures/seam.webp)
![Door](captures/door.webp)
![Reduced motion](captures/reduced-motion.webp)

## Proposals: Logan says yes or no

Issue #80 leaves these open. None of them is decided.

1. **Proposal: the room is a wave.** The wall starts low at the right, climbs round the room and rolls over into a great curl at the left, like the spiral of the stairs.
2. **Proposal: it is made of the stones of the entrance**: blue stone, pale stone and gold lines, with a dark green floor.
3. **Proposal: the size** is 10 m wide and 10 m deep, the landing included.
4. **Proposal: a pale road** comes down from the stairs. One arm curls into a spiral. The other arm runs into a wall and stops there. That is the first clue to the secret door.
5. **Proposal: the moon shines in** and draws a smiling moon on the floor.
6. **Proposal: snails with glowing shells** are the lamps.
7. **Proposal: the ore cubes look like dark rock with gold grains.** Only this preview does that. The game draws its own cubes, so today they look like the green rune cube.

Three shapes were compared before any detail: a hall, a round drum and the wave.

![Three shapes](captures/silhouettes.webp)

The hall reads as any castle. The drum is an even bowl: nothing in its shape leads the eye to the ore or to the door. The wave has a low side for the camera and a high side for the picture, and it is the shape of the stairs.

## Join to the blue entrance

| | |
|---|---|
| Position of the room in the space of `blue-entrance` | `(0, -3.78, -12.62)` |
| Turn, scale | 0, 1 |
| Origin of the room | middle of the front edge of the last blue step, on the landing. +Z goes back up the stairs |

The room replaces all of the entrance that lies beyond z -12.62: the balcony, the well and the low crests. Create it with `stairs: false` there. Without that option the room brings its own copy of the 18 steps, at the same heights. `preview/join.js` shows the join with the real entrance.

## Use

```js
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createFirstRoom, constrain } from "./first-room.js";

const room = await createFirstRoom(T, GLTFLoader, { seed: 1, reducedMotion, detail: "full", stairs: true });
scene.add(room.root);
cube.matrix.copy(room.coreMatrix(0));             // the four pillar cubes, 0 to 3
ore.matrix.copy(room.seamMatrix(1));              // the two ore cubes, 0 and 1
room.pillar(0, "damaged", { tick });              // "intact", "damaged", "collapsed"
room.burst(0, { tick, pointMm, seed });           // or "ore-0", "ore-1"
room.door("found", { tick });                     // "hidden", "found", "open"
room.sample(tick);                                // each frame, 60 ticks a second
room.view(camera, heroes);                        // stone in front of a hero opens in a dither pattern
room.clear();                                     // back to the first picture
room.dispose();
```

- The kit reads no clock, starts nothing by itself and decides nothing. The game says when a pillar breaks or the door opens.
- The kit never makes the cubes. It only says where they stand. They stay the property of the game.
- A state without a tick shows its end at once.
- `coreMatrix` and `seamMatrix` are in the space of `room.root`.
- Every model has a literal `new URL("./name.glb", import.meta.url)`. A Vite production build of a minimal page emits all three and draws the room.
- Batched meshes have `frustumCulled = false`, so nothing disappears when the camera moves.
- Reduced motion: no flight, dust or drift. Pillars change in place and the door fades in place.
- `detail: "low"`: no shadow, three lamps in place of four, fewer sparks.

`first-room.json` holds the walkable shape, pillars, cubes, ore, door and pool, in metres. `constrain({x, z}, states)` keeps a point on the floor and out of pillars and rubble. It is a helper for previews. The game may use its own rules.

## Files

| File | Content |
|---|---|
| `first-room.glb` | 77 pieces, 49,066 triangles, 2.5 MB |
| `first-room.json`, `layout.js` | The same numbers, for tools and for the runtime |
| `first-room.js`, `room.js`, `first-room.d.ts` | Runtime, its pure math, its types |
| `source/` | The generator. All shapes are made by this code with Blender (`bpy`) |
| `preview/` | Walkthrough page, checks, capture tools |

The generator reads the palette and mesh tools of `assets/environments/blue-entrance/source`. The runtime reads the chip burst of `assets/props/waystone`. A change there changes this room.

## Measured

Two heroes, six cubes, full detail:

| | Low camera | High camera |
|---|---|---|
| Draw calls, room and cubes | 13 | 13 |
| Draw calls with heroes | 31 | 31 |
| Triangles | 81,114 | 73,034 |
| Triangles in a frame that redraws the shadow | 161,708 | 153,628 |
| Hero part in view, median of 458 places, pillars up | 97% | 98% |
| Hero part in view, worst place, pillars up | 51% | 51% |

The shadow is redrawn only when a pillar or the door changes.

| Frame time, 640 x 360 | Median | p95 |
|---|---|---|
| Empty scene | 2.6 ms | 3.4 ms |
| Room, full | 101.6 ms | 108.1 ms |
| Room, low | 76.5 ms | 82 ms |

**These times come from SwiftShader, a software renderer without a graphics card.** They compare settings on one machine. They do not say how fast the room is on a real computer.

Five builds and teardowns: 0 geometries left, and the texture count stays at 1. That one belongs to the renderer, not to the room.

## Run

From the root of the repository, with Playwright installed:

```
node assets/environments/first-room/preview/server.mjs
node assets/environments/first-room/preview/check.mjs --bench
```

The first command prints the address of the walkthrough page. Add `--python PATH` to the second one, with a Python that has `bpy`, to prove that a new build gives the same files.

## Weak points

- Nobody has measured the room on a real graphics card.
- In the high camera, the great curl fills the left of the picture.
- When both heroes stand together at the start, they cover a part of the moon.
- The dark behind the open door is only a dark box. There is no next room.
- No sound.

## Times

Clock time, UTC, 30 December 2026.

| | |
|---|---|
| Start | 05:24 |
| Three shapes compared | 05:30 |
| First walkable pass | 05:34 |
| Revisions | 05:41, 05:42, 05:46, 05:48, 05:51 |
| Finish | 05:53 |

That is 28 minutes of clock time. It is less than the 45 minutes that the task asked for.

# The first room

The room at the foot of the blue spiral: four pillars that break, gold ore in the wall, and a wall that is a door.

![The room](captures/hero.webp)

**[Moving preview](captures/room-moving.webp)**: walk in, break a pillar, hit the ore, find the door and open it.

![Arrival and join](captures/arrival.webp)
![Pillar states](captures/pillars.webp)
![Ore](captures/seam.webp)
![Door](captures/door.webp)
![Reduced motion](captures/reduced-motion.webp)

## Corrections of issue #91

![Before and after: pillars and rubble](captures/before-after-pillars.webp)
![Before and after: door, ore, lamps, great curl](captures/before-after-door.webp)

1. **Pillars: the core is free on five faces.** Nothing of a pillar is above 0.550 m, the underside of the cube. The old head lies under the cube and carries it. Collapse order: the core breaks and the game hides the cube; the foot sinks for 20 ticks; at the same time the broken shaft rises out of the floor as rubble.
2. **The secret door is plain wall.** Same leaves, same joints, no frame, no light. One clue: every curl in the room turns the same way, and the curl of the door turns the other way. The road does not lead to the door any more. It leads to the ore. `reveal(0..1)` shows the frame.
3. **Rubble was 0.71 m high.** Issue #122 made it again.
4. **Gold belongs to the ore.** The lamps are coral, the light of the door is pale blue, and the moon on the floor is dimmer.
5. The fall is clamped for a negative age.
6. `course-*c` is the third short wall variant.
7. **The great curl is gone.** The wall itself is the wave, and it comes down toward the players at the left.
8. **Join:** `clearEntrance(T, entrance.root)` makes the place at run time. `blue-entrance` does not change. The list is `layout.join.drops`, and below.
9. `lights` and `cave`, 0 to 1, as options and in `ambience({ lights, cave })`.

## Corrections of issue #122

![Before and after: the gold wall](captures/before-after-gold.webp)
![Before and after: rubble](captures/before-after-rubble.webp)
![Before and after: the gate from the terrace](captures/before-after-gate.webp)

1. **All of the gold wall can be mined.** This is the preferred way of the director: four cubes side by side across the whole 2 m, all four in `layout.js`. The boulders at the sides are gone. The rock above the cubes is dark. Below the cubes lie only lumps that fell out, and nothing of them is above the underside of a cube. A test in `apps/web/room.test.ts` makes one real swing on each 5 cm of the wall, for each hero: all give gold.
   The gold wall also shines warm on the stone round it, because without its arch it was too quiet. The shine goes off with `seam: false`.
2. **Rubble is a closed low wall**, 0.69 m high. It does not open in a dither pattern any more, so it is not faint.
3. **Nobody stands in the rubble.** The game draws its heroes over the world, so a hero behind the wall seemed to stand on it. `room.cover` holds the depth of the rubble for the pass of the heroes: now the wall hides the feet.
4. **The dark rock beside the gate is gone.** It was the rock behind the walls of this room. It is there for the high camera inside the room, but its top is higher than the terrace. Now it comes with `cave`: at 0 it is not drawn, at 0.7 it is all there.

The four cubes are 48 mm wider than the opening. The outer two go 24 mm into the wall at each side, where nobody sees it.

## Proposals: Logan says yes or no

Issue #80 leaves these open. None of them is decided.

1. **Proposal: the room is a wave.** The wall starts low at the right, climbs round the room and breaks in curls at the back left, like the spiral of the stairs.
2. **Proposal: it is made of the stones of the entrance**: blue stone, pale stone and gold lines, with a dark green floor.
3. **Proposal: the size** is 10 m wide and 10 m deep, the landing included.
4. **Proposal: a pale road** comes down from the stairs. One arm curls into a spiral. The other arm leads to the ore.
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

Create the room with `stairs: false` there. Without that option the room brings its own copy of the 18 steps, at the same heights.

```js
const undo = clearEntrance(T, entrance.root);     // once. undo() puts the entrance back
```

What the entrance gives up beyond z -12.62:

| | |
|---|---|
| Whole meshes | `well-tread`, `well-riser`, `well-eye`, `well-lamps`, `great-curl`, `crest-tall` |
| Single copies beyond the line | `under-spire-a`, `under-spire-b`, `far-cliff-a`, `far-cliff-b`, `crest-low`, `crest-broad`, `grass-curl`, `shell-deep`, `shell-pale`, `boulder-a` |
| Floor triangles beyond the line | `ground` (the balcony) |
| Walk area | the line from z -12.62 to -15.6. The polygon of the room takes over. `WALK.north` must not close the way there |
| Collision | nothing: both boxes of the entrance belong to the gate |
| Game | the stone rail that `routeView.ts` puts at z -16.1 |

`preview/join.js` shows it. The check finds 0 points of the entrance inside the room after the call. Petals still drift through the air.

## Use

```js
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createFirstRoom, constrain } from "./first-room.js";

const room = await createFirstRoom(T, GLTFLoader, { seed: 1, reducedMotion, detail: "full", stairs: true });
scene.add(room.root);
cube.matrix.copy(room.coreMatrix(0));             // the four pillar cubes, 0 to 3
ore.matrix.copy(room.seamMatrix(1));              // the four ore cubes, 0 to 3 from left to right
heroScene.add(room.cover);                        // only if the heroes have a pass of their own. At the place of root
room.pillar(0, "damaged", { tick });              // "intact", "damaged", "collapsed"
room.burst(0, { tick, pointMm, seed });           // or "ore-0" to "ore-3"
room.reveal(0.4);                                 // a first hint of the door, when the game wants it
room.door("found", { tick });                     // "hidden", "found", "open"
room.sample(tick);                                // each frame, 60 ticks a second
room.view(camera, heroes);                        // stone in front of a hero opens in a dither pattern
room.ambience({ lights: 0.5, cave: 0.5 });        // blend from the night of the entrance
room.clear();                                     // back to the first picture
room.dispose();
```

- The kit reads no clock, starts nothing by itself and decides nothing. The game says when a pillar breaks or the door opens.
- The kit never makes the cubes. It only says where they stand. They stay the property of the game.
- A state without a tick shows its end at once.
- `coreMatrix` and `seamMatrix` are in the space of `room.root`.
- Every model has a literal `new URL("./name.glb", import.meta.url)`. A Vite production build of a minimal page emits all three and draws the room.
- Batched meshes have `frustumCulled = false`, so nothing disappears when the camera moves.
- A light at 0 leaves the scene. Three.js then builds its shaders again when it comes back, so do that behind a fade.
- Reduced motion: no flight, dust or drift. Pillars change in place and the door fades in place.
- `detail: "low"`: no shadow, three lamps in place of four, fewer sparks.

`first-room.json` holds the walkable shape, pillars, cubes, ore, door and pool, in metres. `constrain({x, z}, states)` keeps a point on the floor and out of pillars and rubble. It is a helper for previews. The game may use its own rules.

## Files

| File | Content |
|---|---|
| `first-room.glb` | 79 pieces, 40,710 triangles, 2.1 MB |
| `first-room.json`, `layout.js` | The same numbers, for tools and for the runtime |
| `first-room.js`, `room.js`, `join.js`, `first-room.d.ts` | Runtime, its pure math, its types |
| `source/` | The generator. All shapes are made by this code with Blender (`bpy`) |
| `preview/` | Walkthrough page, checks, capture tools |

The generator reads the palette and mesh tools of `assets/environments/blue-entrance/source`. The runtime reads the chip burst of `assets/props/waystone`. A change there changes this room.

## Measured

Two heroes, eight cubes, full detail:

| | Low camera | High camera |
|---|---|---|
| Draw calls, room and cubes | 15 | 15 |
| Draw calls with heroes | 33 | 33 |
| Triangles | 71,234 | 63,226 |
| Triangles in a frame that redraws the shadow | 141,736 | 133,728 |
| Hero part in view, median of 458 places, pillars up | 97% | 99% |
| Hero part in view, worst place, pillars up | 52% | 54% |
| The same with rubble, worst place | 67% | 54% |
| Brightest 150 pixels: ore, lamps, hidden door, moon | 0.96, 0.55, 0.25, 0.49 | 0.96, 0.53, 0.24, 0.49 |

The shadow is redrawn only when a pillar or the door changes.

| Frame time, 640 x 360 | Median | p95 |
|---|---|---|
| Empty scene | 2.3 ms | 3.4 ms |
| Room, full | 62.9 ms | 86.5 ms |
| Room, low | 50.4 ms | 66.8 ms |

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
- A pillar is now a low stand and no longer a tall column. That is the price of five free faces.
- A critic took the pool on the floor for a drawing error.
- When both heroes stand together at the start, they cover a part of the moon.
- The dark behind the open door is only a dark box. There is no next room.
- The sounds are in `assets/audio/first-sounds`.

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

# The first room

The portal room at the foot of the blue spiral: three portals to the three bosses, four pillars that break, gold ore in the wall, and a wall that is a door.

![The room](captures/hero.webp)

**[Moving preview](captures/room-moving.webp)**: the portals wake, the leader chooses the dragon, both go through and come back, and the first mark lights on the secret door.

## The portals (#130)

![Three portals](captures/portals.webp)

A portal takes the party to one boss. From left to right: **tree** (two old trunks, leaves in green, grey, yellow and red), **dragon** (a mouth of Mars rock with horns, teeth and lava), **ice boss** (crystals, snow and icicles). The pictures in the first two are made from the real models of the bosses.

![The five states](captures/states.webp)

| State | What it shows |
|---|---|
| `asleep` | The same shape in one dark colour: the tree green, the dragon red, the ice pale blue. The boss is there in the same colour. No light, no sign |
| `awake` | Full colour, light on the stone. The sign shows two grey heroes on a mat |
| `chosen` | A ring of light round the mat. On the sign the leader has his colour, and the other hero blinks: "you too" |
| `entering` | Both heroes in colour. A wave when each goes in, then a flash |
| `beaten` | Quiet colours and a gold star |

| Cue, ticks at 60 Hz | |
|---|---|
| wake | start 0, lit 40 |
| sleep | start 0, dark 30 |
| choose | start 0, ring 20 |
| enter | start 0, **first 24** (hide the first hero), **second 44** (hide the second), white 70 (change the place), end 90 |
| beat | start 0, star 36, end 60 |
| mark | start 0, lit 40 |

With reduced motion nothing moves or blinks: a state changes in place, and the flash is a soft light.

### The mark on the secret door

![Marks](captures/marks.webp)

`mark("tree", true)` lights the leaf, then there are a flame and a snowflake. Before the first mark, the door is only wall. After it, the marks that are missing show as dark cuts. Each mark also shines on the floor before the door: the high camera sees the wall at a flat angle, but it sees the floor well.

### The far side

![Far sides](captures/far-sides.webp)

`createArrival(T, GLTFLoader, "tree" | "dragon" | "ice")` gives a small floor with the same portal. Its picture is the blue room with the stairs and the moon: the way back. The sky in these pictures is only for the preview. The three dungeons are not designed here.

**New in #157.** In the real view of the game, before and now:

![Before and now](captures/review-157.webp)

- **Each floor has one large picture.** Proposal: the tree has the stump of a giant old tree with bark, rings and fallen leaves. The dragon has four claw marks with lava in them. The ice has a snowflake on a frozen lake. The pictures are flat: the sizes, the places and the walk area are the same as before.
- **"More comes soon" stones** (`soon: true`). Proposal: a small stone, a round stone on which the moon sleeps, and two rings where the next stones will be. It is the same sleeping moon as on the "more below soon" card of the HUD. Each stone has a light top on a dark plate, so it shows on any land. They are only a picture: the walk area still ends at z 4.6.
- **A sign for one hero** (`heroes: 1`). It shows one hero on the mat, grey or in colour. Nothing blinks, and there is only one wave at the door.

![The stones](captures/soon.webp)
![Two heroes and one hero](captures/one-hero.webp)
![Far sides and stones, portrait](captures/far-portrait.webp)
![The sign, portrait](captures/one-hero-portrait.webp)

```js
const far = await createArrival(T, GLTFLoader, "dragon", { reducedMotion, soon: true }); // without soon: no stones
far.portal("chosen", { tick, leader: 0, heroes: 1 });   // 1 or 2. It stays until a call names it again
room.portal("dragon", "chosen", { tick, leader: 0, heroes: 1 }); // the same in the portal room
```

`layout.arrival.soon` has the place, the height and the radius of each stone. `arrival.glb` is a new file with the three floors and the stones. It loads only for a far side.

**What the director must change in the view:**

1. `apps/web/src/farView.ts`: give `soon: true` to `createArrival`, and remove `soon()` and its `path.group`. If both stay, the stones show two times.
2. `farView.ts` and `roomView.ts`: give `heroes: 1` to `portal(...)` when one player plays. Without it the sign shows two heroes, as today.
3. The floors need no change.

### In a tall window

![Portrait](captures/portrait.webp)

**In a tall window, the camera of the game must add the two points of `layout.portals.look` to the places of the heroes.** Without them, a window of 390 x 844 shows only 27 to 58% of the two outer portals from the foot of the stairs. With them it shows at least 97% of all three. The numbers are under "Measured".

### What moved

| | Before | Now |
|---|---|---|
| Secret door | back wall, (2, -10) | left wall, (-5, -6), turned by 90 degrees |
| Pillar 2 | (3.25, -7.1) | (3.42, -5.97) |
| Pillar 3 | (-3.3, -7.3) | (-2.3, -5.95) |
| Curl of the road | radius 2.05 at (-1.15, -5.9) | radius 1.3 at (-0.2, -5.75) |
| Pool | (-3.85, -5.55) | (-3.9, -4.2) |

The gold, pillars 0 and 1, the walls, the floor and the join to the stairs did not move.

Each pair of pillars is at least 2.06 m apart, and there is at least 0.25 m for the centre of a hero to pass between fallen rubble and a wall. The check refuses less than 2.0 m and 0.2 m.

### Places

| | Portal, on the wall | Middle of the mat | Way it looks |
|---|---|---|---|
| tree | (-4, -9) | (-3.151, -8.151) | 45 degrees |
| dragon | (1.53, -10) | (1.53, -8.8) | 0 |
| ice | (4, -9) | (3.151, -8.151) | -45 degrees |

`layout.portals.list` also has `stand` (the place of each hero on the mat) and `go` (walk to here and you are through). `solid` is the collision shape of the frame: two feet, each with a place and a `stop`. The centre of a hero stays `stop` away, the same as with a pillar. `constrain` uses it. The game must add it to its own rules. A mat has a radius of 0.88 m. The opening is 1.7 m wide and 2.35 m high. `layout.arrival` has the floor of the far side.

### Proposals of #130

From Logan: the three bosses, the fight against all three together, and the secret door after the fight. From Rob: the dungeon entrance is a room with portals. From the director, a proposal: "beat all three bosses and the secret door opens", and this room as the portal room (`docs/world.md`).

**All of the list below is a proposal. Logan and Rob decide:**

1. The dragon portal is a dragon's mouth. The tree portal is made of two trees. The ice portal is a crown of ice.
2. The ice boss in the picture is a white shape with two eyes. It has no name and no real shape yet.
3. The leader stands on a round mat with the golden pickaxe on it.
4. The sign over a portal shows both heroes on the mat. That means: both must stand here.
5. A gold star for a beaten boss.
6. The marks on the door are a leaf, a flame and a snowflake.
7. The portals are asleep when the party comes in, and wake one after the other.

## The rest of the room

![Arrival and join](captures/arrival.webp)
![Pillar states](captures/pillars.webp)
![Ore](captures/seam.webp)
![Door](captures/door.webp)
![Reduced motion](captures/reduced-motion.webp)

## Corrections of issue #91


1. **Pillars: the core is free on five faces.** Nothing of a pillar is above 0.550 m, the underside of the cube. The old head lies under the cube and carries it. Collapse order: the core breaks and the game hides the cube; the foot sinks for 20 ticks; at the same time the broken shaft rises out of the floor as rubble.
2. **The secret door is plain wall.** Same leaves, same joints, no frame, no light. One clue: every curl in the room turns the same way, and the curl of the door turns the other way. The road leads to the ore. `reveal(0..1)` shows the frame.
3. **Rubble was 0.71 m high.** Issue #122 made it again.
4. **Gold belongs to the ore.** The lamps are coral, the light of the door is pale blue, and the moon on the floor is dimmer.
5. The fall is clamped for a negative age.
6. `course-*c` is the third short wall variant.
7. **The great curl is gone.** The wall itself is the wave, and it comes down toward the players at the left.
8. **Join:** `clearEntrance(T, entrance.root)` makes the place at run time. `blue-entrance` does not change. The list is `layout.join.drops`, and below.
9. `lights` and `cave`, 0 to 1, as options and in `ambience({ lights, cave })`.

## Corrections of issue #122


1. **All of the gold wall can be mined.** This is the preferred way of the director: four cubes side by side across the whole 2 m, all four in `layout.js`. The boulders at the sides are gone. The rock above the cubes is dark. Below the cubes lie only lumps that fell out, and nothing of them is above the underside of a cube. A test in `apps/web/room.test.ts` makes one real swing on each 5 cm of the wall, for each hero: all give gold.
   The gold wall also shines warm on the stone round it, because without its arch it was too quiet. The shine goes off with `seam: false`.
2. **Rubble is a closed low wall.** It was 0.69 m high; now it is 1.0 m (issue #157, below). It does not open in a dither pattern any more, so it is not faint.
3. **Nobody stands in the rubble.** The game draws its heroes over the world, so a hero behind the wall seemed to stand on it. `room.cover` holds the depth of the rubble for the pass of the heroes: now the wall hides the feet.
4. **The dark rock beside the gate is gone.** It was the rock behind the walls of this room. It is there for the high camera inside the room, but its top is higher than the terrace. Now it comes with `cave`: at 0 it is not drawn, at 0.7 it is all there.

The four cubes are 48 mm wider than the opening. The outer two go 24 mm into the wall at each side, where nobody sees it.

## Cover height (issue #157)

The rubble of a fallen pillar was 0.689 m high in the picture, and the rule says 1.0 m (`pillarCoverHeightMetres` in `packages/content/data/mining.json`). **Now the picture is exactly 1.0 m**: a third row of broken stone lies on the two others. `layout.pillar.coverHeight` is 1.0, and the check compares it with the rule. The rules need no change. A hero is about 1.7 m high, so the head still shows, and the check finds the worst place of a hero behind fallen pillars as visible as before (49% in the low camera, 52% in the high camera). The view needs no change: `room.cover` has the new height.

## Proposals: Logan and Rob decide

Issue #80 leaves these open. None of them is decided.

1. **Proposal: the room is a wave.** The wall starts low at the right, climbs round the room and breaks in curls at the back left, like the spiral of the stairs.
2. **Proposal: it is made of the stones of the entrance**: blue stone, pale stone and gold lines, with a dark green floor.
3. **Proposal: the size** is 10 m wide and 10 m deep, the landing included.
4. **Proposal: a pale road** comes down from the stairs. One arm curls into a spiral. The other arm leads to the ore.
5. **Proposal: the moon shines in** and draws a smiling moon on the floor.
6. **Proposal: snails with glowing shells** are the lamps.
7. **Proposal: the ore cubes look like dark rock with gold grains.** Only this preview does that. The game draws its own cubes, so today they look like the green rune cube.

Three shapes were compared before any detail: a hall, a round drum and the wave.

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
room.portal("dragon", "chosen", { tick, leader: 0, heroes: 2 }); // "asleep", "awake", "chosen", "entering", "beaten"
room.mark("dragon", true, { tick });              // a boss is beaten: its mark on the secret door
room.reveal(0.4);                                 // a first hint of the door, when the game wants it
room.door("found", { tick });                     // "hidden", "found", "open"
room.sample(tick);                                // each frame, 60 ticks a second
room.view(camera, heroes);                        // stone in front of a hero opens in a dither pattern
room.ambience({ lights: 0.5, cave: 0.5 });        // blend from the night of the entrance
room.clear();                                     // ends every movement now. The states stay
room.reset();                                     // a new game: portals asleep, no mark, door hidden, pillars up
room.dispose();
```

- The kit reads no clock, starts nothing by itself and decides nothing. The game says when a pillar breaks or the door opens.
- The kit never makes the cubes. It only says where they stand. They stay the property of the game.
- A state without a tick shows its end at once.
- `coreMatrix` and `seamMatrix` are in the space of `room.root`.
- Every model has a literal `new URL("./name.glb", import.meta.url)`. A Vite production build of a minimal page emits the models of the room, the portals and the chips, writes the small picture sheet into the script, and draws the room.
- Batched meshes have `frustumCulled = false`, so nothing disappears when the camera moves.
- A light at 0 leaves the scene. Three.js then builds its shaders again when it comes back, so do that behind a fade.
- Reduced motion: no flight, dust or drift. Pillars change in place and the door fades in place.
- `detail: "low"`: no shadow, three lamps in place of four, fewer sparks.

`first-room.json` holds the walkable shape, pillars, cubes, ore, door and pool, in metres. `constrain({x, z}, states)` keeps a point on the floor and out of pillars and rubble. It is a helper for previews. The game may use its own rules.

## Files

| File | Content |
|---|---|
| `first-room.glb` | 79 pieces, 40,710 triangles, 2.1 MB |
| `portals.glb`, `portal-art.png` | Three portals, 5,742 triangles, three far floors, 585 KB. Pictures, signs and mats, 9 KB |
| `first-room.json`, `layout.js` | The same numbers, for tools and for the runtime |
| `first-room.js`, `portals.js`, `room.js`, `join.js`, `first-room.d.ts` | Runtime, its pure math, its types |
| `source/` | The generator. `bosses.mjs` takes the pictures of the bosses again when a boss gets a new look. All shapes are made by this code with Blender (`bpy`) |
| `preview/` | Walkthrough page, checks, capture tools |

The generator reads the palette and mesh tools of `assets/environments/blue-entrance/source`. The runtime reads the chip burst of `assets/props/waystone`. A change there changes this room.

## Measured

Two heroes, eight cubes, full detail:

| | Before the portals | With three portals |
|---|---|---|
| Draw calls, room and cubes | 15 | 17 |
| Draw calls with heroes | 33 | 35 |
| Triangles, low camera | 71,234 | 76,392 |
| Triangles, high camera | 63,226 | 68,484 |
| Draw calls in a frame that redraws the shadow, with heroes | 37 | 40 |
| Triangles in that frame, low camera | 141,736 | 151,894 |
| One frame, middle of 60, 640 x 360 | 60 and 60 ms | 67 and 66 ms |
| One frame, `detail: "low"` | 49 and 49 ms | 55 and 55 ms |

**The times come from SwiftShader, a software renderer without a graphics card.** They compare the two versions on one machine, in turns. They do not say how fast the room is on a real computer.

| From the foot of the stairs, part of each portal in view | Tree | Dragon | Ice |
|---|---|---|---|
| Low camera | 100% | 100% | 86% |
| High camera | 100% | 100% | 100% |
| 390 x 844, low camera | 27% | 100% | 27% |
| 390 x 844, high camera | 58% | 100% | 58% |
| 390 x 844, with `look`, low camera | 100% | 100% | 97% |
| 390 x 844, with `look`, high camera | 100% | 100% | 100% |

| A hero in view | Low camera | High camera |
|---|---|---|
| Middle of 446 places | 96% | 98% |
| Worst place | 48% | 52% |

Five builds and teardowns leave 0 geometries, and the texture count stays the same.

## Run

From the root of the repository, with Playwright installed:

```
node assets/environments/first-room/preview/server.mjs
node assets/environments/first-room/preview/check.mjs --bench
```

The first command prints the address of the walkthrough page. Add `--python PATH` to the second one, with a Python that has `bpy`, to prove that a new build gives the same files.

## Weak points

- Logan has not seen the portals. No child has said which boss is behind which.
- Nothing is wired. The game does not know the portals, the marks or the far sides.
- In the high camera at the foot of the stairs, the signs over the portals are cut off at the top of the picture. They show when the party walks in.
- The secret door is on the side wall now, so both cameras see it at a flat angle. The marks are wide for that reason, and they also shine on the floor.
- The portals have no sound.
- Nobody has measured the room on a real graphics card.
- A pillar is now a low stand and no longer a tall column. That is the price of five free faces.
- A critic took the pool on the floor for a drawing error.
- When both heroes stand together at the start, they cover a part of the moon.
- The dark behind the open door is only a dark box. There is no next room.
- The sounds are in `assets/audio/first-sounds`.

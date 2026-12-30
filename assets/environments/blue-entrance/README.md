# The Unrolling Road

A walkable proposal for the first sight of the blue dungeon entrance (issue #49).

![The gate, open](captures/hero.webp)

**The idea.** The pale road does not lead to a door. The road *is* the door, rolled up tight. When it wakes, the golden eye lights up, the curl stretches backward into a horn, then opens into a tunnel. From the threshold on, the road goes **down**: 18 steps, a landing, and a well that curls on out of sight.

## Decided by Logan

- **The road goes down.** Asked in issue #49, answered by Logan, built in issue #53. The version that went up is gone.
- **It is night, with the moon he drew:** a crescent with a smiling face, up and to the right of the blue.

The slope, the depth, the steps, the walls and whatever lies below are still proposals.

## See it

```sh
bun install --frozen-lockfile
node assets/environments/blue-entrance/preview/server.mjs    # prints the address
```

Player 1: WASD and Space. Player 2: arrows and right Shift. **E** wakes or closes the gate, **Enter** restarts, **P** pauses, **C** changes the camera, **G** is grayscale, **H** hides the panels. Drag to orbit. The slider moves the gate by hand through all five states. Buttons start the walkthrough and the camera tour, and switch resolution, detail and reduced motion.

| | |
|---|---|
| Walkthrough, 47 s, no labels: one hero lags, return, interrupted closing, restart | [walkthrough.webp](captures/walkthrough.webp) |
| Down and home again in the low game camera, 11 s | [crossing.webp](captures/crossing.webp) |
| Before and now, same places | [low](captures/descent-low.webp), [high](captures/descent-high.webp), [portrait](captures/descent-portrait.webp) |
| Side, way home, one hero behind | [slope.webp](captures/slope.webp) |
| Gate states | [states.webp](captures/states.webp), [grayscale.webp](captures/grayscale.webp) |
| Behind, close, party split, high camera, way back | [angles.webp](captures/angles.webp) |
| 390 x 844 | [portrait.webp](captures/portrait.webp) |
| 640 x 360 against 480 x 270, full against low detail | [resolution.webp](captures/resolution.webp) |
| The three concepts of issue #49 | [concepts.webp](captures/concepts.webp), [concepts-grayscale.webp](captures/concepts-grayscale.webp) |

## The descent

![Before and now](captures/descent-low.webp)

- The path falls 3.78 m over 12.6 m, 16.7 degrees, and starts at the threshold. Before, it was level for 9.2 m and then fell 0.75 m.
- **Two heights.** `height(z)` is the even line: use it for the camera and for rules. `foot(z)` lies on the treads: draw the hero there. They differ by at most 10.5 cm, so the camera glides while the feet take the stairs.
- The slope stays under the 20 degrees of the low camera. A steeper one would hide the heroes' feet behind the edge.
- The tunnel leans with the path, so its room above the heroes is the same as before.
- **Weak point.** Both locked cameras follow the heroes down, so nothing on the screen sinks. Three strangers saw still frames with no hint. A smooth ramp read as level. The steps and stepped walls read as "down" in the low camera, but with only 55% certainty, and not in the high camera. The dark edges of the steps were widened after that and nobody new has looked since. From the side, and on the way home, it is plain.

## Confirmed, and invented

**Confirmed:** the blue curl is the dungeon. The entrance is near the outer tip of the broad pale strip. The style is pixelated 3D. The fish area is separate and is not here.

**Taken from Logan's drawing** (seen after the first version of this work; the photo stays outside Git):
- The pale bands are roads: white, with yellow dashes along the middle and a dark line along each edge.
- The blue goes from bright turquoise to deep blue.
- The road folds over like a breaking wave and ends in a small curl.

**In the drawing, but not here:** the word "BLACK" is written on the deep blue. We do not know what it means.

**Invented, for review.** Each one can change or go:
- The road as a rolled-up gate, its golden eye, and the way it opens.
- Slate as the material of the blue, and paving stones as the material of the road.
- The gap, the steps that slide out, the walls and lamps beside them, the landing and the well.
- The giant curl on the far wall, the wave-shaped cliffs and the sea of mist.
- Guard ferns that stand up when the way is open and curl up when it closes. They are the cue that needs no color.
- All timing and all rules for opening and closing. They exist only for this demonstration.

## How it stays safe

- The bridge is walkable only while the curl is fully open and still. Moving stone never leaves the zone that is closed to heroes.
- The gate refuses to close while a hero is on the bridge or the party is split. The ferns shake.
- If somebody steps on during the closing warning, the gate opens again.
- Stone between the camera and a hero dissolves in a dithered window. So does stone right at the lens.
- Reduced motion replaces the winding with a slow dissolve and stops drift and sway.

## What is here

| File | Content |
|---|---|
| `gate.glb`, `land.glb`, `life.glb` | 44 authored meshes with packed textures: ribbon and slate blocks, bridge, great ribbon, cliffs and undersides, crests, road beyond, shells, kerbs, ferns, plants |
| `manifest.json` | Placement, sockets, walk line, collision boxes, triangle counts |
| `gate.js` | Geometry of the curl, timing, walk surface and rules. Pure math |
| `blue-entrance.js`, `.d.ts` | Runtime and types |
| `source/` | The generator. All shapes and paint are made by this code |
| `preview/` | Preview page, checks and capture tools |

Units are metres, Y is up, 32 texels per metre. The origin is the middle of the threshold, and heroes arrive from +Z. Each mesh rests at its own pivot: blocks in their middle, plants and cliffs where they meet the ground, bridge slabs on their tread. `batches[].transforms` holds x, y, z, yaw and scale per instance.

```js
const env = await createBlueEntrance(THREE, GLTFLoader, { detail: "full", reducedMotion: false });
const gate = createGate();
env.mount(scene);                       // adds light, sky and fog, and restores the old ones on unmount
gate.step(dt, players); env.apply(gate.pose, seconds); env.view(camera, players);   // each frame
env.dispose();
```

Turn shadow maps on in the renderer. The sun redraws its shadows only when the gate moves, so other moving objects need their own ground shadow, as the heroes have here. The game must supply its own trigger and use its own collision.

## Rebuild and verify

Python 3 with `bpy`, `numpy` and `pillow`:

```sh
python assets/environments/blue-entrance/source/build.py
node assets/environments/blue-entrance/preview/check.mjs --python "$(command -v python)"   # the one verify command
```

Add `--bench` for the speed test. The repository ignores `.mp4`, so the films are WebP. `preview/captures.py` makes the evidence again.

## Measured

Software renderer (SwiftShader, 4 cores), same 20-second route of the walkthrough, 80 frames per row. Times on real hardware will differ. Use the rows only to compare with each other: runs of almost the same scene differed by about 20%. Raw data: [bench.json](captures/bench.json).

| | 640 x 360 median / p95 | 480 x 270 median / p95 | Draw calls | Triangles in view |
|---|---|---|---|---|
| Full | 102.2 / 115.5 ms | 77.4 / 89.1 ms | 106 | 171,916 |
| Low | 86.6 / 100.1 ms | 64.4 / 74.9 ms | 94 | 151,484 |

- Draw calls are the highest of 37 views and include the shadow pass and both heroes. Target: 160.
- Triangles in view include both heroes. Target: 180,000. **While the gate moves, the shadow pass brings the total to 222,572** (low: 184,764). While it is still, the shadows are not redrawn.
- Runtime files: 1.13 MiB with gzip. Target: 3 MiB.
- Two costs were cut. Drawing near stone first: 122 to 105 ms. Redrawing shadows only when stone moves: 116 to 102 ms. Each is the median of two or three fixed views, old and new measured in turns.
- Two heroes side by side have 43 cm of free space on each side in the tunnel.
- Rules: 60 simulated parties, one hour of play in total, with requests at random moments. Nobody was caught or cut off.
- Five mount and dispose cycles leave no geometry or texture behind. The rebuild gives identical files.

## Only people can judge

- Whether Logan sees his drawing in it, and whether he feels that he goes down.
- Whether the opening feels exciting or too long (7.2 seconds from wake to open).
- Feel of the controls, and speed on a real graphics card, phone or tablet. All renders here used a software renderer.
- The locked game cameras look down, so the moon is out of their picture. The orbit camera and the walkthrough show it.
- There is no sound. The preview has no touch controls for walking.

## Rights

Original work made for this repository. No outside models, textures or downloaded assets.

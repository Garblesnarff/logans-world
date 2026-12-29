# The Unrolling Road

A walkable proposal for the first sight of the blue dungeon entrance (issue #49).

![The gate, open](captures/hero.webp)

**The idea.** The pale road does not lead to a door. The road *is* the door, rolled up tight. When it wakes, the golden eye lights up, the curl stretches backward into a horn, then opens into a tunnel the heroes walk through. Beyond it the same road goes on, step by step, and curls down out of sight.

## See it

```sh
bun install --frozen-lockfile
node assets/environments/blue-entrance/preview/server.mjs    # prints the address
```

Player 1: WASD and Space. Player 2: arrows and right Shift. **E** wakes or closes the gate, **Enter** restarts, **P** pauses, **C** changes the camera, **G** is grayscale, **H** hides the panels. Drag to orbit. The slider moves the gate by hand through all five states. Buttons start the walkthrough and the camera tour, and switch resolution, detail and reduced motion.

| | |
|---|---|
| Walkthrough, 47 s, real time | [walkthrough.mp4](captures/walkthrough.mp4), short loop: [opening.webp](captures/opening.webp) |
| Three concepts | [concepts.webp](captures/concepts.webp), [concepts-grayscale.webp](captures/concepts-grayscale.webp) |
| Gate states | [states.webp](captures/states.webp), [grayscale.webp](captures/grayscale.webp) |
| First playable against final | [revision.webp](captures/revision.webp) |
| Behind, close, party split, high camera, way back | [angles.webp](captures/angles.webp) |
| 390 x 844 | [portrait.webp](captures/portrait.webp) |
| 640 x 360 against 480 x 270, full against low detail | [resolution.webp](captures/resolution.webp), same 20 s route: [resolution.mp4](captures/resolution.mp4) |

## One question for Logan

**Which one is your dungeon: A or B?** Pointing is enough.

![A: the road curls down. B: the road curls up.](captures/choice.webp)

Both are built from the same kit. `way: "down"` or `way: "up"` selects one.

## Confirmed, and invented

**Confirmed:** the blue curl is the dungeon. The entrance is near the outer tip of the broad pale strip. Pale bands curl through light and deep blue. The style is pixelated 3D. The fish area is separate and is not here.

**Not seen:** Logan's drawing was not available for this work. It follows the written description in the issue. Someone who has the drawing must compare them.

**Invented, for review.** Each one can change or go:
- The road as a rolled-up gate, its golden eye, and the way it opens.
- Slate as the material of the blue, and pale paving as the bands.
- The gap, the bridge that slides out, the balcony, the road beyond and its direction.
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
| `gate.glb`, `land.glb`, `life.glb` | 43 authored meshes with packed textures: ribbon and slate blocks, bridge, great ribbon, cliffs and undersides, crests, road beyond, shells, kerbs, ferns, plants |
| `manifest.json` | Placement, sockets, walk line, collision boxes, triangle counts |
| `manifest-up.json` | Second arrangement: only what differs |
| `gate.js` | Geometry of the curl, timing, walk surface and rules. Pure math |
| `blue-entrance.js`, `.d.ts` | Runtime and types |
| `source/` | The generator. All shapes and paint are made by this code |
| `preview/` | Preview page, checks and capture tools |

Units are metres, Y is up, 32 texels per metre. The origin is the middle of the threshold, and heroes arrive from +Z. Each mesh rests at its own pivot: blocks in their middle, plants and cliffs where they meet the ground, bridge slabs on the walk line. `batches[].transforms` holds x, y, z, yaw and scale per instance.

```js
const env = await createBlueEntrance(THREE, GLTFLoader, { detail: "full", reducedMotion: false, way: "down" });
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

Add `--bench` for the speed test. `preview/captures.py` makes the evidence again.

## Measured

Software renderer (SwiftShader, 4 cores), same 20-second route of the walkthrough, 80 frames per row. Times on real hardware will differ. Use the rows only to compare with each other. Raw data: [bench.json](captures/bench.json).

| | 640 x 360 median / p95 | 480 x 270 median / p95 | Draw calls | Triangles in view |
|---|---|---|---|---|
| Full | 97.2 / 133.9 ms | 76.9 / 99.5 ms | 101 | 160,512 |
| Low | 86.1 / 117.8 ms | 62.4 / 71.9 ms | 89 | 140,080 |

- Draw calls are the highest of 37 views and include the shadow pass and both heroes. Target: 160.
- Triangles in view include both heroes. Target: 180,000. **While the gate moves, the shadow pass brings the total to 209,100** (low: 171,260). While it is still, the shadows are not redrawn and the bridge view needs 72 calls and 155,820 triangles in total.
- Runtime files: 1.10 MiB with gzip, 1.90 MiB raw. Target: 3 MiB.
- Two costs were cut. Drawing near stone first: 122 to 105 ms. Redrawing shadows only when stone moves: 116 to 102 ms. Each is the median of two or three fixed views, old and new measured in turns.
- Two heroes side by side have 43 cm of free space on each side in the tunnel.
- Rules: 60 simulated parties, one hour of play in total, with requests at random moments. Nobody was caught or cut off.
- Five mount and dispose cycles leave no geometry or texture behind. The rebuild gives identical files.

## Only people can judge

- Whether Logan sees his drawing in it.
- Whether the opening feels exciting or too long (7.2 seconds from wake to open).
- Feel of the controls, and speed on a real graphics card, phone or tablet. All renders here used a software renderer.
- There is no sound. The preview has no touch controls for walking.

## Rights

Original work made for this repository. No outside models, textures or downloaded assets.

# Waystone kit

A weathered stone base with an open socket for the 512 mm editable rune cube. It includes the grass round it, three states and a burst of stone chips. Windfall free play uses it through `apps/web/src/stones.ts`.

![Before and after](previews/before-after.webp)

![Intact, empty socket and broken](previews/states.webp)

**[Moving preview](previews/burst-moving.webp)**: a hit on the cube, a base that breaks, and 16 bursts at once.

![Six seeds, intact and broken](previews/seeds.webp)

The two places that the game uses now, with the temporary base, this kit, and this kit broken:

![Game places](previews/game-places.webp)

## The cube stays free

- The cube stands where the game puts it now (`apps/web/src/stones.ts`): centre 0.806 m above the ground.
- **Nothing in the kit is above the underside of the cube (0.550 m).** So nothing touches or covers its five other faces, and it can leave upward or to any side.
- Four pins of 56 mm carry it. They touch 4.8% of the underside.
- The kit never holds, hides or cuts the cube. `coreMatrix` only says where it stands.

## What is here

| File | Content |
|---|---|
| `stone.glb` | 4 designs x 3 states, and the chip |
| `grass.glb` | 4 rings of grass and flowers |
| `waystone.json` | Socket sizes, bounds, triangles |
| `waystone.js`, `waystone.d.ts` | Runtime and its types |
| `source/build.py` | The generator. All shapes are made by this code |
| `preview/` | Preview page, checks, timings and capture tools |

The four designs are cradle, drum, cairn and crown. A seed picks the design, a quarter turn, the grass and a small change of tone: 64 combinations. A stone keeps its pieces when it breaks. The palette and mesh tools are read from `assets/environments/windfall/source`, so a change there changes the next build here.

## Use

```js
const stones = await createWaystones(T, GLTFLoader, { capacity: 16, reducedMotion });
scene.add(stones.root);
const id = stones.add({ x: 2, y: 0, z: 1, yaw: 0.3, seed: 7 });
stones.coreMatrix(id, matrix);                       // place your own cube here
// If you write into cube.matrix, set cube.matrixAutoUpdate = false first, or Three.js overwrites it.
stones.burst(id, { tick, pointMm: { x, y, z } });    // chips from a hit on the cube, in its colour
stones.dress(id, "broken");                          // "intact", "empty" or "broken"
stones.burst(id, { tick });                          // chips from the rim
stones.sample(tick);                                 // once per drawn frame
stones.dispose();
```

- The caller decides when a stone breaks. The kit holds no damage state and no collision. The foot fits in a circle of 0.72 m radius (corners). The temporary base of the game has 0.48 m, and players stop at 0.61 m. Fallen pieces reach 1.33 m.
- **Chips:** 18 chips and 8 puffs of dust. They rest at tick 62 and are gone at tick 178. The pool holds 16 bursts. A 17th ends the oldest one.
- **Reduced motion:** chips lie still for 72 ticks and then go. No flight, dust or wind.
- The kit never reads a clock. The same calls and tick give the same picture.
- The kit expects flat ground. The voxel test page `/voxel/` still holds its cube 0.2 m higher. On a slope the foot and the chips do not follow the ground.

## Measured

`check.mjs --bench`: 640x360, 24 frames for each row, all rows take turns. **This is a software renderer** (SwiftShader). Compare rows, and do not read the milliseconds as game speed.

| Stones | Camera | Under the cubes | Median ms | p95 ms | Draw calls, whole frame | Triangles, world pass |
|---:|---|---|---:|---:|---:|---:|
| 1 | low | Nothing, no cubes | 114.8 | 119.7 | 140 | 152,830 |
| 1 | low | Before: temporary base | 114.4 | 120.3 | 143 | 152,906 |
| 1 | low | After: this kit | 117.1 | 121.1 | 144 | 157,408 |
| 1 | low | This kit and 16 bursts | 123.4 | 129.9 | 145 | 175,712 |
| 1 | high | Nothing, no cubes | 105.7 | 110.6 | 132 | 150,824 |
| 1 | high | Before: temporary base | 106.4 | 114.5 | 135 | 150,900 |
| 1 | high | After: this kit | 108.4 | 112.6 | 136 | 155,402 |
| 1 | high | This kit and 16 bursts | 112.6 | 126.3 | 137 | 173,706 |
| 16 | low | Nothing, no cubes | 117.5 | 120.5 | 140 | 152,830 |
| 16 | low | Before: temporary base | 121.4 | 170.7 | 188 | 154,046 |
| 16 | low | After: this kit | 143.1 | 152 | 159 | 208,791 |
| 16 | low | This kit and 16 bursts | 151.3 | 156.8 | 160 | 227,095 |
| 16 | high | Nothing, no cubes | 101.2 | 119.3 | 132 | 151,260 |
| 16 | high | Before: temporary base | 104.6 | 132.6 | 180 | 152,476 |
| 16 | high | After: this kit | 123.6 | 127.7 | 151 | 207,221 |
| 16 | high | This kit and 16 bursts | 129.6 | 133.1 | 152 | 225,525 |

- **Draw calls:** the kit adds 3 for 1 stone and 3 for 16 (stone, its shadow, grass). A burst adds 1. 16 temporary bases add 32, so 16 stones need 29 fewer calls than before. This needs the WebGL extension `WEBGL_multi_draw`. Without it Three.js draws each stone separately.
- **The cost:** 16 stones are slower here than 16 temporary bases, because they have many more triangles. No graphics card or phone was measured.
- `sample()` with 16 bursts: at most 0.15 ms.
- Size: 1.45 MB on disk, 0.76 MB gzipped for both GLB files.

![16 stones before and after, both cameras](previews/game-16.webp)

More: [1 stone in both cameras](previews/game-1.webp), [16 stones with mixed states](previews/mixed-16.webp), [burst by tick](previews/burst.webp), [reduced motion](previews/reduced-motion.webp).

## Rebuild and check

```sh
python assets/props/waystone/source/build.py                                   # bpy, numpy and pillow. About 6 seconds
node assets/props/waystone/preview/server.mjs                                  # preview page
node assets/props/waystone/preview/check.mjs --logic --python "$(which python)" # clearance, seeds, chip flight, rebuild
node assets/props/waystone/preview/check.mjs --browser                         # draw calls, exposure, states, chips, teardown
node assets/props/waystone/preview/check.mjs --bench
python assets/props/waystone/preview/captures.py FRAMES_DIR
```

`--browser`, `--bench` and `captures.py` need Playwright with Chromium.

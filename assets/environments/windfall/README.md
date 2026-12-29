# Windfall Meadow

A finished environment for the first playable encounter: sunlit meadow, worn footbridge, layered banks and a root sanctuary.

![Windup from the bridge](captures/hero.webp)

**The idea.** A great stone cradle once curved around the healing tree. It is broken now. One piece fell beside the path, where the old pillar stood. Nine seed carvings on the cradle, and the same nine on the ground around the roots, wake one after another as the tree prepares to cast. When it loses its aim, they swing crooked and the fallen piece glimmers. Then they close again in the order in which they woke.

## See it

```sh
bun install --frozen-lockfile
node assets/environments/windfall/preview/server.mjs   # prints the address
```

Drag to orbit, scroll to zoom, space to pause. Buttons switch the old meadow and this one, player routes, moods, cameras, resolution, grayscale, reduced motion and detail, and replay the 20-second orbit.

| | |
|---|---|
| Both locks and a spell in flight | [compare-locks.webp](captures/compare-locks.webp) |
| Windup, casting from behind, bridge crossing | [compare-cast.webp](captures/compare-cast.webp) |
| Close, wide and back orbit | [compare-orbit.webp](captures/compare-orbit.webp) |
| 390 x 844 | [compare-portrait.webp](captures/compare-portrait.webp) |
| Moods in grayscale | [moods-grayscale.webp](captures/moods-grayscale.webp) |
| In motion | [cast.webp](captures/cast.webp), [confuse.webp](captures/confuse.webp), [orbit.webp](captures/orbit.webp) |
| First art pass | [pass-1.png](captures/pass-1.png) |

Before and after use identical ticks, players and cameras. In the comparison, the game's own rule still fades the tree when it hides a player.

## Production proposals

None of these are story facts. Each one can be changed or dropped.

- The stone cradle, and that it once closed around the tree.
- The fallen piece as the replacement for the placeholder pillar. It keeps the pillar's position and collision circle.
- The seed carvings, their waking order, and the fallen piece glimmering when the tree loses its aim.
- Cloth ribbons and fresh planks on the bridge: somebody still looks after it.
- The spring in the upper bank, the water around the banks, and the far trees and rock towers. They are scenery and imply no map.

## What is here

| File | Content |
|---|---|
| `terrain.glb` | 20 meshes: ground, cliff strata, corner, buttress, turf edges, rocks, far trees and towers |
| `structures.glb` | 12 meshes: cradle, its roots, fallen piece, five bridge parts, three root shapes |
| `life.glb` | 16 meshes: grasses, fern, reeds, ivy, flowers, shrub, mushrooms, ribbon, cascade, seeds |
| `sky.png` | Painted sky |
| `manifest.json` | Seeded placement |
| `windfall.js`, `windfall.d.ts` | Runtime and its types |
| `source/` | The generator. All shapes and paint are made by this code |
| `preview/` | Preview page, checks and capture tools |

All 48 meshes have different geometry. They share one painted 16-tile palette. The ground has its own painted texture. Units are metres, Y is up, and the origin is the arena origin.

**Manifest.** `batches[]` holds one record for each group: `id`, `mesh`, `zone`, `count`, `transforms` (x, y, z, yaw, scale for each instance), optional `tints`, `castShadow`, and `density` for groups that the low setting may thin. An instance's stable ID is the batch ID, a slash and its index, such as `flower-poppy/12`. `meshes` holds the file, material, triangle count and bounds. `sockets` holds the tree pivot, fallen piece, spring and seed positions.

**Rebuild** (Python 3 with `bpy`, `numpy` and `pillow`; about 7 seconds):

```sh
python assets/environments/windfall/source/build.py
```

The same seed gives the same bytes.

## Integration

The runtime takes Three.js from the caller, so it adds no package. It reads the tick and the caster frame. It never reads a clock, moves a player or holds collision.

In `meadow.ts`: remove the background, fog, lights, terrain, bridge, grass, flowers, pillar and rocks. Keep the actors and the tree. The environment brings its own fog, sky and lights, and the lights also reach the actor layer.

In `main.ts`:

```ts
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createWindfall } from "../../../assets/environments/windfall/windfall.js";

const { actors, boss } = meadow(scene);
const env = await createWindfall(T, GLTFLoader, {
  caster: casterConfig, // exported by @logans-world/content
  reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
});
env.mount(scene);
const pillar = env.pillar; // the existing fade rule keeps working
```

Before `scene.updateMatrixWorld()` in each drawn frame:

```ts
env.sample({ tick: state.tick, casting: game?.frame });
env.view(camera, positions);
```

`env.dispose()` removes everything and restores the scene's old fog and background.

This wiring was tried in a temporary copy of the repository: typecheck, all tests and the production build passed, and the built game ran without console errors. The app in this branch is unchanged.

`view` hides banks that face away. It also dithers the cradle out when it stands between the camera and the players or the tree.

## Measured

`check.mjs --bench`: the same 20-second orbit, 200 frames for each row, nearest scaling. **This is a software renderer** (SwiftShader on a 4-thread Intel Xeon at 2.80 GHz). Use the ratios, not the milliseconds.

| Scene | Size | Median ms | p95 ms | Draw calls, median / max | Triangles, median / max |
|---|---|---:|---:|---:|---:|
| Before | 640x360 | 56.0 | 76.5 | 286 / 294 | 59,234 / 62,834 |
| Windfall | 640x360 | 99.4 | 133.5 | 142 / 157 | 156,155 / 161,986 |
| Windfall, low detail | 640x360 | 63.9 | 92.5 | 133 / 146 | 105,578 / 110,523 |
| Before | 480x270 | 42.5 | 58.9 | 286 / 294 | 59,234 / 62,834 |
| Windfall | 480x270 | 78.5 | 108.1 | 142 / 157 | 156,155 / 161,986 |
| Windfall, low detail | 480x270 | 49.4 | 67.1 | 133 / 146 | 105,578 / 110,523 |

| Target | Result |
|---|---|
| At most 3 MiB of new runtime art | 1.05 MB on disk, 0.55 MB gzipped |
| At most 60 more draw calls | 137 fewer at the maximum |
| At most 100,000 more triangles | 96,921 more at the median, 99,152 more at the maximum |

**The miss: frame time.** On this renderer the full scene takes about 1.8 times as long as the old one. With parts removed one at a time, the largest costs were shadows (about 34%) and grass with flowers (about 31%). `detail: "low"` keeps 30% of the grass, drops moving shade, halves the shadow map and lets only the bridge, fallen piece and cradle cast shadows. It takes about 1.15 times as long as the old scene.

## Checks

```sh
node assets/environments/windfall/preview/check.mjs --python python3 --bench
python assets/environments/windfall/preview/captures.py
```

Both need Node and Playwright with Chromium. `check.mjs` proves:

- a rebuild matches the committed art and every mesh and reference exists. If PNG compression differs across platforms, the check compares decoded RGBA, geometry, GLB metadata and manifest, then requires two local builds to match byte for byte. Add `--strict-bytes` to require exact committed bytes too;
- bounds, scales, unique IDs, instance counts and at least 18 different shapes;
- nothing solid rises more than 3 cm above the walk surface, bridge planks stay within 1.2 cm of the slope, and no plant within reach is taller than 40 cm;
- nothing grows in the circling lane, and the fallen piece fills the pillar's collision circle;
- the seeds wake in order, turn when aim is lost, and end asleep;
- a paused tick draws the same picture, and nothing flashes across the screen;
- five mount and dispose cycles return to zero geometries and textures;
- the preview page has no console errors or missing files.

## Limits

- No real graphics card, phone or controller was used. Test frame time on the family's devices before choosing the default detail.
- The game's movement limit stops players just inside the grass edge. There is no fence. The mossy ledges below the edge are outside the limit, but a player may still try to reach them.
- From the far side of the tree, the cradle fills the top of the view. Its rear carvings are kept dull so that the players stay brighter.
- In a wide view the crooked seeds are small. The tree's own confusion and the cyan ring stay the main signs.
- The two flat ground planes have no underside. The game camera never goes below 10 degrees above the horizon, so it cannot see this. The bridge, cradle and rocks are closed from below.
- The water, sky and wind have no sound.

**Needs a human playtest:** whether the place feels safe and then hostile, whether players notice the waking order without being told, whether the lower meadow feels too empty while walking, whether anyone tries to climb the ledges, and motion comfort.

## Rights

All geometry, paint and code here are original work for this project. No third-party assets, references or family media are included.

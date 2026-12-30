# Voxel multi-stone QA (issue #67)

Chrome automation of the multi-stone damage, picking and reset
flow on the Vite dev route, against main
`7234bec139db1fbafe1212e2eafa6661c18ec7f9` (rebased after
director review; #59/#63 merged).
Spec: `tests/e2e/voxel.spec.ts`. No production hooks, no timing
thresholds; assertions through visible UI (`#stats`, button
labels) and matched captures.

## Commands

```sh
bun install --frozen-lockfile
bun run check
# Playwright is a temporary install outside tracked manifests:
NODE_PATH=<harness>/node_modules CHROME_PATH=<chrome> \
  ARENA_SWIFTSHADER=1 <harness>/node_modules/.bin/playwright \
  test tests/e2e/voxel.spec.ts --workers=1
```

The spec spawns `vite --host 127.0.0.1 --port 5217` itself, or
uses `ARENA_URL` when set. It is inert under `bun test`.

## Environment

- Routes: `/voxel/?grid=2` (4 stones) and `/voxel/?grid=4`
  (16 stones) on the Vite dev server
- Browser: Chromium 148.0.7778.97 headless, Playwright 1.66.1
- Renderer: SwiftShader software WebGL, 1120×630 viewport
- Console/page/request errors and WebGL error strings collected
  per test; Vite debug and ReadPixels performance warnings are
  not errors and are ignored

## Results

**6 passed in 5 consecutive runs from a cold dev server**
(each run: Vite dependency cache cleared, ~4.6–4.8 minutes
under SwiftShader).
No console, page, request or WebGL errors. Matched captures
attached to Playwright output and inspected: grid2 intact /
two stones carved / broken / reset, single-mm, magnify, meadow,
rotated, grid4 intact / carved.

| Check | Result |
|---|---|
| Picking two stones (grid=2) | Bottom-left carve removes 29,785 mm³; top-left brings total to 59,570 mm³; region captures prove only the clicked stone changes (carved diff ~0.33 vs untouched drift ~0.12, ratio asserted) |
| Single millimetre | Single-voxel brush removes exactly 1 mm³; five probes remove 5 mm³ and spend no integrity (0 broken) |
| Four-hit break | Hits 1–3 keep 0 broken; hit 4 breaks the stone (stats "1 broken", 119,140 mm³ removed; region capture proves the mesh is gone) |
| Reset | Removed/broken return to 0; region capture matches intact again |
| Zoom levels | Inspect → Magnify → Meadow → Inspect; region captures differ at each level and carving lands in both Magnify and Meadow |
| Rotation | Drag rotates all stones (region capture differs), removes 0 mm³, picking still works after |
| Pointer cancel | Cancel mid-drag, then release within 5 px of the press point: no carve (without the cancel handler that release would carve); next tap carves normally |
| Count changes (grid=4) | 16 stones / 8192 blocks, carve lands; count cycles 16 → 1 → 4 → 9 → 16 with removed reset to 0 |

## Harness notes

- Stone centres are matched-capture coordinates at 1120×630;
  they are viewport-specific by design (visible-UI assertion).
- Synthetic `pointerdown` throws in `setPointerCapture` (no
  active pointer), so pointer-cancel coverage uses a real mouse
  drag plus a dispatched `pointercancel`.
- Page load under SwiftShader is slow; the spec waits on the
  visible `#stats` "0 broken" text, not fixed sleeps, and sets
  a generous per-test timeout. No timing thresholds asserted.
- Director-review flake: on a cold dev server Vite optimizes
  dependencies when the voxel module graph is first requested
  and full-reloads the page, destroying the execution context
  mid-drag. The spec now does one warm-up load in `beforeAll`
  (forcing optimization before any test) and `gotoVoxel` waits
  for a stable page (stats ready and an in-page marker surviving
  two animation frames) instead of hiding it with a retry or
  fixed sleep. The server uses a Vite-chosen free port and a
  repo-root working directory derived from the spec file.
- Region comparisons decode the screenshot PNG in-spec (no new
  dependency) and assert mean absolute pixel difference over
  matched stone regions. App errors shown in `#results` fail
  every test.

## Limitations

- One headless Chromium with software WebGL; no physical touch,
  Safari/Firefox or mobile hardware.
- Captures inspected by the test author (AI), not Rob/Logan.
- Benchmark mode and simultaneous-impact timing are covered by
  `docs/playtests/voxel/grid.md`, not repeated here.

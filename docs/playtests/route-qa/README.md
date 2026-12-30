# Route QA (issue #95)

Camera on the blue stairs and route test gaps, against main
`e5413ec42964888f20c21f3fcf63958a41eb8f73` (rebased onto `bad857a` for the PR; no camera/route files changed between them). Owns
`apps/web/src/camera/`, its tests (`apps/web/camera.test.ts`),
`tests/e2e/route.spec.ts`, and this directory.

## Camera change

Enclosed-descent blend in `solveCamera`: when both players are
far north (z < −20), in the stairs x-range (4 < x < 11), and
below the meadow reference (mean foot elevation < 0.5 m,
falling to −2.28 m at the landing), an enclosure factor
(smoothstep of mean elevation) blends the high view toward
the low view: pitch 55° → 28°, base distance 14 → 9 m, target
looking 2.5 m ahead down the stairs. Framing still wins — the
look-ahead target is framed around, so full bodies stay inside
the 0.88 margin (unit-tested, and heads asserted on every
route stop). In free view the same enclosure caps eye height
at mean foot elevation + 4.5 m by flattening the eye, so the
eye stays out of the tunnel roof near the landing.

Before/after captures in `captures/` (threshold, mid-stairs,
landing, high view). Before: mid-stairs the roof covers the
lower half of the picture and the way down is a dithered
window. After: stairs ahead are visible, heroes lower in
frame, roof window larger.

## Split party (measure and propose, not built)

Existing split test: P1 walks to the landing, P2 stays in the
meadow. Both stay in frame on every drawn frame (head reach
≤ 0.881 asserted), but the camera pulls far back and both
heroes are small; capture `captures/split-party.png`. Proposal for Rob: a soft leash — when separation
passes ~18 m, show the behind player a cue toward their
partner (edge arrow in their colour) and gently cap how far
the ahead player can progress until the gap closes under
~14 m. Not built, per issue.

## Route test gaps closed

New tests in `tests/e2e/route.spec.ts` (9 total):

| Test | App change that makes it fail (tried) |
|---|---|
| Gate opens in 7.2 s of simulation ticks | gate `TIME.open` 7.2 → 3.0 |
| B/T hide entrance, restore day light; return restores route | route night forced always 1 |
| Throw at a waystone after walk down + Enter | throw range 3.6 → 0 |
| Free view near landing keeps eye out of roof | enclosure factor forced 0 |
| Portrait heroes framed at each stop | camera distance capped at 5 m |

Each mutation was applied on a copy, built, run against its
test (1 failed each), then restored. No console/page/request
errors asserted in every test. No timing thresholds; gate
timing counted in simulation ticks (432 ± slack).

**Report to director (item 5):** `apps/web/route.test.ts`
"closed gate" — as read on this main it steps the gate 20 s
and asserts passable opens at 7.1–7.3 s and stays open, and
the closed-gate walk asserts stopping at the mouth in both
directions at walk and dodge step. If the concern is the
8-second stepping variant, it is not in this file on
`e5413ec`; not edited, per issue.

## Commands and runs

```sh
bun install --frozen-lockfile
bun run check
bun run build
CHROME_PATH=<chrome> ARENA_SWIFTSHADER=1 \
  bun run test:e2e tests/e2e/route.spec.ts
```

Full spec run 5 times: **9 passed (26.7m), 9 passed
(29.7m), 9 passed (26.2m), 9 passed (25.8m), 9 passed
(26.3m)**. Chromium 148 headless SwiftShader,
1120×630 + portrait 390×844.

## Limitations

- One headless Chromium, software WebGL; no physical
  controllers/touch/mobile hardware.
- Captures inspected by the test author (AI), not Rob/Logan.
- Enclosure is inferred from player position/elevation in
  the camera solver because `main.ts` is outside this issue's
  ownership; if the entrance moves (PLACE is provisional),
  the x/z gate in `camera/index.ts` must move with it.

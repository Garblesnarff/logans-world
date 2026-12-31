# Route QA (issue #95)

Camera on the blue stairs and route test gaps, against main
`7825878c143ddea42b0e5c912c7610402c0ce35f` (issue #112
correction; camera merged in PR #107 and unchanged in
behaviour). Captures remade from this main. Owns
`apps/web/src/camera/`, its tests (`apps/web/camera.test.ts`),
`tests/e2e/route.spec.ts`, and this directory.

## Camera change

The high camera lowers from 55° to 28° over the first 1.6 m of descent,
shortens its base distance from 14 to 9 m and looks up to 2.5 m ahead.
The final high view shows the lit steps through the arch halfway down.
Low view keeps its original target. In free view the eye gradually comes
under a ceiling 4.5 m above mean foot height. Each pitch candidate gets
its own framing calculation so a split party stays inside the 0.88 margin.
The blend also fades at the sides of the stair corridor.

![Midway before](captures/before-high-stairs.png)
![Midway after](captures/after-high-stairs.png)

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
| B/T hide entrance, restore day light; return restores route | each of: `active` → `routeReady && !round`; `setMood(0)` removed; `show(!!kit)` — all fail (issue #112) |
| High view mid-stairs eye height (browser) | enclosure blend forced 0 (high-view revert) |
| Throw at a waystone after walk down + Enter | throw range 3.6 → 0 |
| Free view near landing keeps eye out of roof | enclosure factor forced 0 |
| Portrait heroes framed at each stop | camera distance capped at 5 m |

Each mutation was applied on a copy, built, run against its
test (1 failed each), then restored. The B/T test now
asserts picture state from the debug frame
(`route.entranceShown`, `route.moodApplied`, read-only
fields added in `main.ts` fed by `routeView.draw`'s return),
not player-position `night`. Portrait asserts feet as well
as heads. Free-view pitch at the landing is documented in
`camera/index.ts`: the roof ceiling deliberately overrides
the 10° minimum inside the enclosure. No console/page/request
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

Full spec run 5 times: **9 passed (26.6m), 9 passed
(30.2m), 9 passed (26.3m), 9 passed (29.7m), 9 passed
(26.2m)**. Chromium 148 headless SwiftShader,
1120×630 + portrait 390×844.

## Limitations

- One headless Chromium, software WebGL; no physical
  controllers/touch/mobile hardware.
- Captures inspected by the test author (AI), not Rob/Logan.
- Enclosure is inferred from player position/elevation in
  the camera solver because `main.ts` is outside this issue's
  ownership; if the entrance moves (PLACE is provisional),
  the x/z gate in `camera/index.ts` must move with it.

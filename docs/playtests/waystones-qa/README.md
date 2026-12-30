# Waystone QA (issue #81)

Waystone damage, rubble and reset in the playable arena,
through the debug frame `stones` array
`{ hp, removed, dressing, chips }`, against main
`e5413ec42964888f20c21f3fcf63958a41eb8f73` (rebased after director review). Spec:
`tests/e2e/waystones.spec.ts`, owning only that file and this
directory. Production build; no production hooks beyond the
debug frame; no timing thresholds (chip waits by simulation
ticks).

## Commands

```sh
bun install --frozen-lockfile
bun run check
bun run build
CHROME_PATH=<chrome> ARENA_SWIFTSHADER=1 \
  bun run test:e2e tests/e2e/waystones.spec.ts
```

Playwright is a tracked dependency; CI runs this spec. The
spec self-serves `apps/web/dist` or uses `ARENA_URL`, and is
inert under `bun test`. `throwAt` waits until the debug frame
shows the thrower idle (clip not `Shoot`) before pressing:
hp changes while the 30-tick throw is still in progress and
a press during it is dropped.

## Environment

- Chromium 148.0.7778.97 headless, Playwright 1.66.1,
  SwiftShader software WebGL, 1120×630 (portrait 390×844 for
  the readability capture)
- Synthetic keyboard F/L; reduced motion via media emulation
- Console/page/request/WebGL errors collected in every test

## Results

**8 passed in each of 5 full runs** (~3.4 minutes each under
SwiftShader). Captures attached to Playwright output and
inspected: intact/hit/broken in free, low and high views,
reset, reduced-motion broken, after-drills, portrait broken.

| Check | Result |
|---|---|
| Intact after load | Both stones `intact`, hp 100/100, removed 0, chips 0, no request failed |
| Nearest-only damage | F hits only left, L only right; hp 100 → 75 → 50 → 25 → 0 each |
| Removed rises, second > first | Left 165,666 → 479,165 → 798,900 → 1,118,421 mm³ (deltas 165,666 / 313,499 / 319,735 / 319,521); right 169,018 → 482,517 → 802,252 → 1,121,773 |
| Chips | Max 26 live chips after a hit, first seen tick 85, back to 0 at tick 260 (175-tick span) |
| Break + Enter | Fourth hit sets `dressing: broken`; Enter restores `intact`, hp 100, removed 0, chips 0 |
| Reduced motion | Chips still appear (max 72) and clear (160-tick span); break still happens |
| Drills | Break a stone, B tree drill and back: intact, no chips. Same for T sweep drill |
| Range / dodge | Throw from >3.6 m (P1 at −1.00, 2.33) changes nothing over 90 ticks; dodge during windup cancels, hp/removed unchanged |

## Mutation checks (each tried, each fails its test)

Per the PR #74 standard, every test was run against an app
change that removes its feature. All 8 mutations failed the
named test (1 failed each); sources restored after each.

| Test | App change that makes it fail |
|---|---|
| Intact after load | `stones.ts` debug `dressing` forced to `null` |
| Nearest-only damage | Throw target forced to stone 0 (`s.target = 0`) |
| Chips appear/clear | `kit.burst(...)` calls removed |
| Break + Enter | `kit.dress(..., "broken")` removed |
| Reduced motion | Burst suppressed when `reduced` |
| Drills leave no broken stone | `reset()` keeps breakable state instead of recreating it |
| Range / dodge | Throw range 3.6 → 99 m |
| Matched captures | Camera lock cycle (`KeyC` mode advance) removed |

## Camera readability report

Captures are committed in `captures/` (intact/hit/broken from
each lock, hero-south, portrait low/high), taken on the
rebased build. Corrected after director review: the earlier
text overstated occlusion.

- **Low lock, 1120×630, spawn:** Both stones are fully visible
  beside the heroes (`waystones-low-intact.png`), gold markers
  readable. Occlusion at spawn is little to none: heroes stand
  at x ±1, stones at x ±2.25, so each stone clears its hero.
- **Hero south of each stone, low lock**
  (`waystones-low-hero-south.png`): heroes walked north to
  z < −0.4, south of the stones and between camera and stone.
  Both stones remain visible beside the heroes; a hero hides a
  stone only if they also move sideways to the stone's x.
- **High lock, 1120×630:** No occlusion at spawn; intact,
  hit and broken are distinguishable
  (`waystones-high-*.png`), though each stone is smaller and
  marker count is harder to read than in low lock.
- **Damage:** In both locks the pit after one hit is a few
  dark pixels; the gold marker count (4 → 3 → 2 → 1) is the
  clear damage signal. Broken rubble reads as a grey pile
  where the blue cube was.
- **Portrait 390×844:** High lock shows both stones fully.
  Low lock with heroes south of the stones puts both stones
  at the frame edges, partly cropped
  (`waystones-portrait-low.png`) — that is the one framing
  where a stone can be missed, and it needs the heroes
  advanced toward the bridge.

My read, matching the captures: stones are findable and
intact-vs-broken is clear in both locks at 1120×630; damage
is marker-only. There is no spawn occlusion case for moving
them. Portrait low lock at the bridge is the weak framing.

## Limitations

- One headless Chromium, software WebGL; no physical
  controllers, touch, Safari/Firefox or mobile hardware.
- Captures inspected by the test author (AI), not Rob/Logan;
  child readability is unproven.
- SwiftShader pacing is environment only.

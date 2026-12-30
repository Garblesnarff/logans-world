# Waystone QA (issue #81)

Waystone damage, rubble and reset in the playable arena,
through the debug frame `stones` array
`{ hp, removed, dressing, chips }`, against main
`e5413ec42964888f20c21f3fcf63958a41eb8f73` (rebased after director review). Spec:
`tests/e2e/waystones.spec.ts`, owning only that file and this
directory. The production build exposes the existing debug frame. The chip tests use simulation ticks.

## Commands

```sh
bun install --frozen-lockfile
bun run check
CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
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

The contributor reported five 8/8 SwiftShader passes at `61e0bc7`.
A separate Chrome review on macOS also passed 8/8 in 32.4 seconds
at that revision. The Mac command above uses the installed Chrome.
Set `ARENA_SWIFTSHADER=1` to select software rendering.

After tightening both drill entry checks and adding aligned hero
and portrait damage captures, all eight tests passed in 32.8 seconds
on installed Chrome. The committed captures come from that run.
The chip counts below come from the contributor's SwiftShader run.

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

The original author reported that all eight feature removals failed the indicated tests, restoring the sources after each.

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

The left player throws once, then three more times. Enter restores both
stones between camera locks. The right stone stays intact for comparison.

| View | Intact | One hit | Broken |
|---|---|---|---|
| Low, 1120×630 | [intact](captures/waystones-low-intact.png) | [hit](captures/waystones-low-hit.png) | [broken](captures/waystones-low-broken.png) |
| High, 1120×630 | [intact](captures/waystones-high-intact.png) | [hit](captures/waystones-high-hit.png) | [broken](captures/waystones-high-broken.png) |
| Low, 390×844 | [intact](captures/waystones-portrait-low-intact.png) | [hit](captures/waystones-portrait-low-hit.png) | [broken](captures/waystones-portrait-low-broken.png) |
| High, 390×844 | [intact](captures/waystones-portrait-high-intact.png) | [hit](captures/waystones-portrait-high-hit.png) | [broken](captures/waystones-portrait-high-broken.png) |

Both stones are visible at desktop spawn. The pits are small. Count
the gold markers to judge damage. The rubble clearly replaces the
blue cube after the fourth hit.

At portrait spawn the low camera clips the outer edges of both
stones and makes the markers unreliable. The rubble remains visible.
Both stones fit in the high view. Walking toward the bridge increases
the cropping in [portrait low](captures/waystones-portrait-low.png).
Compare [portrait high](captures/waystones-portrait-high.png) and
[desktop low](captures/waystones-low-bridge.png).

The players also walked sideways to within 0.2 m of their own
stone's x coordinate while standing at z = 0. In the
[aligned low view](captures/waystones-low-hero-south.png) each hero
hides most of their stone. The [aligned high view](captures/waystones-high-hero-south.png)
reveals both blue cores. Check the low camera framing and marker visibility
before moving the stones.

## Limitations

These are desktop browser captures with simulated keyboard input.
No physical phone, gamepad, Safari, Firefox or child playtest was used.

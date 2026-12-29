# Windfall Meadow · arena playtest (issue #21)

Automated browser playtesting of the merged playable arena, plus
visual inspection of screenshots from the same runs. The regression
suite is `tests/e2e/arena.spec.ts`; this file records what was run,
what was seen, and what is still unverified. No runtime fixes are in
this change — defects below are for Codex/Rob to schedule.

## Environment

- Build: production Vite build of `main` at `5932ae2` (arena PR #22
  plus trainer/animation PRs #23/#24 merged), served locally, exercised at `/?debug=1` through
  `canvas.dataset.frame` (`tick`, `players`, `mode`, `eye`,
  `pillar`, `tree`, projected `heads` in NDC).
- Browser: Chromium 148.0.7778.97 headless (Playwright 1.66.1,
  temporary install outside tracked manifests), WebGL via
  SwiftShader software rendering on a small Linux VM. Viewports
  1120×630 (internal buffer 640×360) and 360×640 portrait (internal
  buffer 203×360 — internal height is fixed at 360, width follows
  aspect).
- Frame pacing here is **not** representative of a GPU machine:
  exploratory rAF sampling gave a median interval around 367 ms
  under SwiftShader, and the simulation's accumulator cap means the
  game slows down rather than spiralling. Codex's earlier Apple M4
  run recorded median 16.7 ms. The suite therefore drives movement
  by simulation ticks, not wall-clock time, and records pacing as an
  annotation instead of asserting it.
- Physical devices: **none**. Gamepads are simulated standard pads
  injected through `navigator.getGamepads`. No Safari, no mobile
  hardware, no touch, no family play session in this pass.

## How to run

Playwright is not in the tracked manifests yet (Codex owns package
changes), so install it temporarily outside the repo:

```sh
mkdir -p /tmp/arena-e2e && cd /tmp/arena-e2e
npm init -y && npm install @playwright/test
cd <repo>
bun install --frozen-lockfile
bun run build
NODE_PATH=/tmp/arena-e2e/node_modules \
  /tmp/arena-e2e/node_modules/.bin/playwright test \
  tests/e2e/arena.spec.ts --workers=1
```

The spec serves `apps/web/dist` itself on an ephemeral port, or
uses `ARENA_URL` when set. `CHROME_PATH` selects a Chromium binary;
`ARENA_SWIFTSHADER=1` adds software-WebGL flags for GPU-less
machines. Screenshots are attached to the Playwright report/output
directory, not committed.

Note for Codex: `bun test` discovers `*.spec.ts`, so the spec is
inert under the Bun runtime (it registers only outside Bun). Keep
that guard, or exclude `tests/e2e` from `bun test`, when Playwright
joins the manifests. `bun run check` stays green either way.

## Coverage

All twelve tests drive the real build through keyboard, mouse and
simulated pads, asserting on debug frames and labels:

| Area | What is exercised |
|---|---|
| Load | Ticking sim, spawn positions, HUD labels, 640×360 internal buffer, no page/console/request errors |
| Two keyboards | Simultaneous move together and apart; both dodge at once (Space + right Shift, movement held) |
| Controls dialog | Space-after-mouse-Resume regression: focus returns to canvas, Space dodges, dialog stays closed |
| Camera ownership | V passes P1↔P2; ten consecutive view changes cycle low/high/free with heads framed every time |
| Held movement | Orbit while holding W, lock to low without releasing, back through high to free; heading held across the lock, camera-relative on return |
| Keyboard + pad | First pad joins as P2, arrows go quiet, pad stick/dodge; after V, keyboard C and mouse drag stop working, pad LB and right stick own the camera |
| Two pads | Join order (first P2, second P1), per-player sticks, non-owner LB ignored, RB claims camera, owner LB cycles |
| Disconnect/rejoin | Disconnect opens the pause dialog, ticks freeze, Resume cannot bypass; reconnect in the same slot restores and resumes; disconnect again and "Use keyboards" fallback restores arrow control |
| Bridge | Both players up the ramp; low and high presets keep heads framed with clearance recorded |
| Pillar | P2 routed behind the pillar; low/high head framing, obstruction flags recorded, free-orbit cutaway recorded |
| Overlap | Both driven to the same spot; head separation measured (known defect, pinned) |
| Narrow portrait | 360×640, ~10 m separation in low view, head clearance measured, dialog fits the viewport |
| Frame pacing | rAF intervals and tick advance recorded as annotations, not asserted |

## Results

Full suite: **12 passed** in 4.7 minutes under SwiftShader against
current `main` (the same suite should run far faster on a GPU).
Review fix (Codex, PR #25): the controller-fallback test now waits
for the actual keyboard label with a bounded `expect.poll` — label
refresh happens on the animation frame — and the fallback test
passed 5/5 repeat runs against current main before the full suite
re-ran green. The label was stale, not stuck: no runtime bug. No page errors, console
errors or failed requests in any test. Recorded frames from that
run (debug `tick`, eye, projected heads):

- Load: free view, spawn (−1, 0) / (1, 0), internal buffer
  640×360, labels `P1 · FREE VIEW`, `P1 WASD + Space`,
  `P2 Arrows + R Shift`.
- Bridge low (tick 105): eye (0, 4.43, 5.46), heads NDC x ±0.139,
  y 0.197 — 253 px head clearance at 630 tall. Bridge high
  (tick 160): eye (0, 12.82, 5.03), heads x ±0.091, y 0.079 —
  290 px clearance. Both presets frame the ramp comfortably.
- Overlap: head separation **0.0 px** at coincident positions —
  the players can occupy exactly the same spot (D2).
- Pillar low (tick 180, P2 behind pillar): `pillar` obstruction
  flag false (cutaway engaged, pillar translucent), eye
  (1.15, 3.93, 7.91), heads framed. Pillar high (tick 235): same
  cutaway, eye (1.15, 12.32, 7.48). Free orbit to eye
  (9.63, 9.07, −9.80): pillar unblocked again, heads framed.
- Narrow low (tick 265): separation 9.33 m, heads NDC x −0.880 /
  +0.867, side clearance 21.6 px at 360 wide — head points framed,
  bodies clipped (D1). Internal buffer 203×360.
- Frame pacing sample: rAF intervals n=9, median 383 ms, p95
  483 ms under SwiftShader; sim advanced 55 ticks during the 3 s
  sample. Environment only — see above.
- Held movement, both pad configurations, disconnect/rejoin,
  Space-after-Resume and ten view changes all behaved as the
  coverage table describes, including heading held across the
  orbit→lock transition and camera-relative movement resuming on
  return to free.

## Defects and observations

### D1 · Portrait: player bodies clip at the screen edges (visual, major in portrait)

Repro: 360×640 viewport, players ~10 m apart (P1 about x −5, P2
about x 5), low view. Head points sit exactly at the camera limit
(|NDC x| = 0.88, 21.6 px from each edge), but the character bodies
are wider than that margin, so both players are visibly cut off by
the screen edges in the screenshot. The same clipping appears at
~7 m separation. Root cause is known from issue #14: the camera
frames feet/head points, with no body radius. Options are a body
radius in the framing point set, a portrait separation cap, or
accepting it — a Codex/Rob call. The narrow test pins the head
clearance and attaches the screenshot so the clipping stays visible
in every run.

### D2 · No player-player collision: bodies interpenetrate (gameplay/visual, known)

Repro: drive both players to the same spot (e.g. hold D +
ArrowLeft from spawn). They pass through each other and can stand
coincident; head separation at coincidence is under 40 px at
1120×630 and the models/rings overlap, one partly hiding the
other. Already noted as a limit in `docs/playtests/arena/README.md`;
the suite now pins it so adding collision is a deliberate test/doc
update.

### D3 · Portrait composition: large empty band at the bottom (visual, minor)

In 360×640 low view the bottom quarter of the viewport is empty
dark gradient below the meadow, with both players in the upper
half. The internal buffer is 203×360, so portrait is also much
lower resolution horizontally than the 360×640 figure from issue
#14 assumed. Worth a look when portrait is a real target; not a
framing failure.

### D4 · Players draw over terrain and obstacles (intentional trade-off, confirm)

Actors render in a separate depth-cleared pass, so neither player
can be hidden by the pillar, tree or terrain. That preserves the
"both players always visible" goal, at the cost of x-ray-looking
moments when a player is directly behind the pillar (which also
turns translucent via the obstruction raycast). In the pillar
low-view screenshot the cutaway is almost total — the pillar
nearly vanishes, leaving a floating gem and cap — so a player may
not realise an obstacle is there. Orbiting behind the tree also
turns part of its canopy grey/translucent. Recorded so the look
is a decision, not a surprise.

### D5 · High view foreshortens players and can crop the landmark (known)

From issue #14's pinned numbers: high view at 640×360 renders
players ~27–37 px tall internally, and the tree canopy can leave
the frame. Bridge high-view screenshot in this run keeps heads
framed with clearance; the landmark crop is composition, not
framing failure.

### Observations, not defects

- Dodge only triggers while movement is held, on keyboard and pad.
  Standing still and pressing Space/A does nothing. Consistent, but
  worth confirming it is the intended feel for Logan.
- R ("recenter") also exits a locked view back to free, because it
  resets mode/yaw/pitch/distance together. The dialog says
  "R recenters"; whether it should keep the current lock is a
  design question.
- While a pad is disconnected, Resume cannot dismiss the pause —
  the dialog reopens until the pad reconnects in its original slot
  or "Use keyboards" is chosen. That reads as intentional pause
  behaviour and is now regression-covered.
- Keyboard V passes camera ownership even when a pad owns the
  camera, while C/R/mouse are gated to the owner's device. Minor
  inconsistency; harmless in local co-op.
- Pillar collision blocks the direct east path at z 0 (P2 stops at
  x 2.3); routing around north or south works. Bridge side walls
  clamp x to ±1.25 on the ramp as designed.

## Honest coverage limits

- Simulated pads only; physical gamepad feel, Bluetooth drops,
  non-standard mappings and pad audio/haptics are unverified.
- One Chromium build, headless, software WebGL. Safari/WebKit,
  Firefox, mobile GPUs, touch controls and real display refresh
  behaviour are unverified.
- Screenshots were inspected by the test author (AI), not by Rob or
  Logan. Family play — especially whether Logan can read the
  players, the bridge route and the dodge cue — is still the real
  test.
- No combat (issue #7), audio, saves or network play exist yet to
  test. Frame pacing numbers here measure SwiftShader on a small
  VM, not the game on target hardware.

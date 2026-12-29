# Portrait full-body framing (issue #28)

Fixes D1 from the arena playtest (`docs/playtests/arena.md`):
in portrait, both adventurers' bodies clipped at the screen edges
even though their head points sat exactly at the camera's 0.88 NDC
margin. The camera framed feet/head points; bodies are wider than
points.

## Reproduction (before)

Wider hero bounds: 1.28 m wide × 0.81 m deep × 1.73 m tall, both
players. Projecting those body corners through the old solver:

| Case | Distance | Max body-corner NDC | Body edge clearance |
|---|---:|---:|---:|
| 360×640 low, 10 m separation | 21.95 m | 1.011 | −3.2 px (clipped) |
| 360×640 high, 10 m separation | 22.36 m | 1.005 | −2.8 px (clipped) |
| 360×640 low, 10 m, one player +1.5 m slope | 22.21 m | 1.011 | −2.0 px (clipped) |
| 360×640 free, 10 m, one player +1.5 m slope | 20.12 m | 1.059 | −10.6 px (clipped) |
| 360×640 low, 20 m separation | 43.61 m | 0.945 | 9.2 px (inside, under margin) |
| 640×360 low, 20 m separation | 14.00 m | 0.964 | 11.6 px (inside, under margin) |

Negative clearance is body past the viewport edge; anything under
21.6 px at 360 wide (38.4 px at 640 wide) is inside the screen but
inside the promised 6%-per-edge margin.

## Change

`apps/web/src/camera/` only; no collision, UI or rendering changes.

- Player bounds are now the wider adventurer for both players:
  `PLAYER_WIDTH_M` 1.28, `PLAYER_DEPTH_M` 0.81,
  `PLAYER_HEIGHT_M` 1.73 (was 1.7), target mid-height 0.865 m.
- The solver frames conservative full-body bounds: eight corners
  per player, a square of `PLAYER_BODY_RADIUS_M` half-extent
  (half the footprint diagonal, ≈0.757 m) in the camera's right
  and forward axes at foot and head height. The square contains
  the 1.28 × 0.81 m body at any facing angle, including depth
  toward the camera, on slopes at actual elevations.
- Same exact closed-form distance solve, same 0.88 NDC limit
  (6% of the full viewport dimension per edge), same modes and
  lock angles. Distance remains a maximum of linear functions, so
  it stays continuous while moving, climbing or orbiting.
- Zoom is preserved when bounds already fit: requested free
  distance and lock base distances are unchanged for close pairs
  (pinned in tests). Framing still wins over zoom when bodies
  would otherwise leave the margin.

## Before / after

Flat side-by-side pair in locked views. Projected height is the
smaller player's feet-to-head segment at the internal resolution;
edge clearance is the smallest distance from any full-body corner
(rotated through facing angles) to any viewport edge. After values
are pinned in `apps/web/camera.test.ts`.

| Viewport | View | Separation | Distance before → after | Height px before → after | Body clearance px before → after |
|---|---|---:|---:|---:|---:|
| 640×360 | low | 2 m | 9.00 → 9.00 | 68.6 → 69.9 | 132.8 → 132.2 |
| 640×360 | low | 10 m | 9.00 → 9.00 | 70.0 → 71.2 | 58.3 → 58.4 |
| 640×360 | low | 20 m | 14.00 → 15.75 | 45.5 → 40.9 | 11.6 → 47.6 |
| 640×360 | high | 2 m | 14.00 → 14.00 | 27.1 → 27.6 | 148.7 → 149.0 |
| 640×360 | high | 10 m | 14.00 → 14.00 | 30.3 → 30.8 | 148.7 → 149.0 |
| 640×360 | high | 20 m | 14.40 → 15.89 | 36.9 → 32.5 | 14.7 → 45.2 |
| 360×640 | low | 2 m | 9.00 → 9.00 | 122.0 → 124.2 | 40.3 → 40.4 |
| 360×640 | low | 10 m | 21.95 → 25.95 | 50.1 → 43.1 | −3.2 → 25.5 |
| 360×640 | low | 20 m | 43.61 → 47.61 | 25.2 → 23.5 | 9.2 → 23.7 |
| 360×640 | high | 2 m | 14.00 → 14.00 | 48.2 → 49.0 | 89.5 → 89.6 |
| 360×640 | high | 10 m | 22.36 → 26.09 | 31.4 → 27.1 | −2.8 → 24.2 |
| 360×640 | high | 20 m | 44.02 → 47.75 | 16.0 → 14.9 | 9.4 → 23.0 |

Slope and opposite-position checks (body-corner NDC / clearance):

| Case | Before | After |
|---|---|---|
| Portrait low, 10 m, one +1.5 m | NDC 1.011, −2.0 px | NDC 0.851, 26.9 px |
| Portrait high, 10 m, one +1.5 m | NDC 1.005, −0.8 px | NDC 0.855, 26.1 px |
| Portrait free, 10 m, one +1.5 m | NDC 1.059, −10.6 px | NDC 0.856, 26.0 px |
| Portrait low, opposite Z 16 m | NDC 0.957, 13.8 px | NDC 0.823, 56.7 px |
| Landscape low, opposite Z 16 m | NDC 0.957, 7.8 px | NDC 0.823, 31.9 px |

Cost, stated plainly: framing-limited rows pull back about 4 m in
portrait and sprites shrink (portrait high at 10 m drops from
31 px to 27 px internally; 20 m portrait is 15–24 px). That is
the price of never clipping a body. Arena separation limits or a
higher internal resolution remain the readability levers; the
solver does not crop or cap distance to enlarge sprites.

## Browser evidence

Production build of this branch, Chromium 148.0.7778.97 headless
(SwiftShader), driven by keyboard through `/?debug=1`. Captures
inspected visually; not committed.

- Portrait 360×640, separation 9.67 m (P1 x −4.67, P2 x 5.00),
  low view, tick 300: eye (0.17, 9.49, 23.71), heads NDC x
  ±0.739 (was ±0.88 with bodies clipped). Both full bodies inside
  the edges with clear margin in the capture.
- Same position, high view, tick 370: eye (0.17, 21.64, 14.55),
  heads NDC x ±0.747, bodies inside.
- Portrait bridge slope, both at z −3.33 on the ramp, low view,
  tick 135: eye (0, 4.61, 5.12), heads NDC x ±0.437; high view
  tick 205 heads x ±0.286. Bodies and rings fully on the deck in
  both captures.
- Landscape 1120×630, separation 13.33 m, low view, tick 335:
  eye (0, 4.69, 10.51), heads NDC x ±0.738, bodies inside.
- No page errors or failed requests in any capture run.

Regression coverage: `apps/web/camera.test.ts` now projects
full-body corners (rotated through facing angles) in every framing
assertion, including the sweep, both locks, slopes, negative
elevations and opposite separation, plus an explicit portrait
regression test and the re-pinned pixel table above.

## Flagged separately: portrait empty space

Not fixed here (no UI/rendering changes in this issue): in
portrait at wide separation the camera sits farther back and the
meadow occupies the upper half of the 360×640 viewport, leaving
the bottom ~40% empty gradient above the HUD. The internal buffer
is 203×360. Composition options (target offset in portrait,
internal-resolution policy, arena separation cap) are for
Codex/Rob; full-body visibility no longer depends on them.

## Limits

- Bounds are conservative: a square around the footprint diagonal
  overestimates the body at most facing angles, so actual body
  clearance lands above the 6% margin in framing-limited rows.
- Weapons, dodge lean, animation extremes and the ground ring are
  not separately bounded; the radius covers the ring (0.51 m) and
  the widest static silhouette. If animation clips exceed the
  1.28 × 0.81 × 1.73 m box, the constants need revisiting.
- Browser evidence is one headless Chromium with software WebGL
  and simulated keyboard input; no physical devices, Safari or
  mobile hardware.

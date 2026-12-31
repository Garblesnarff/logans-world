# Arena heading test flake (issue #125)

Base main `fa6485f0ee4ed28724b7e4775463dbfce5ab4c47`
(corrected after director review on PR #137).

## Cause

Old test held W across Playwright waits (drag, press C,
waitForFrame), so travel distance depended on runner speed.
With `ARENA_CPU_THROTTLE=6` (CDP CPU throttling, added to
`gotoArena` for reproduction) the old test failed **3 of 5**
runs locally.

Corrected cause (director's instrumented runs): the hero
stays near z = 0 heading west-northwest and on slow runners
reaches the **west arena edge at x = -8.7**, then slides due
north along it — a ~1.5 rad heading change, matching the CI
failure. My earlier bridge-edge (z = -2) trace was from a
passing 4x run, not a failing one; that slide also exists
but is not the proven failure. Either way, unbounded travel
across waits is the defect.

## Fix

Orbit first, then the whole held sequence runs in-page on
simulation ticks (MutationObserver on the debug frame): W
held throughout, C presses and heading windows at fixed tick
offsets (orbit 0-18, lock 24-42, free 54-72). Total travel
is bounded however slow the runner is. 25° limit unchanged,
no retry.

Bridge presets test: holds both keys until both z positions
are below -2.8 (condition wait), not a 50-tick count — CI
saw P2 at -2.667.

## Proof

- Old test, 6x throttle: 3 failed / 2 passed in 5 runs.
- New test, 6x throttle: 20 consecutive passes.
- Director: old 9/10 under load (1.5 rad failure), new
  10/10 under load and 10/10 at 6x; held-heading disabled
  in main.ts makes the new test fail.

## Audit: every holdTicks use, one line each

`arena.spec.ts`
- `driveTo` chunk hold: closed loop re-reads position and
  re-aims each chunk — latency only changes chunk count.
- Together toward bridge, 30 ticks: asserts z < -1.2 and
  |x ∓ 1| < 0.3; extra ticks walk further up the ramp,
  x unchanged — safe.
- Apart, 15 ticks: asserts separation > 2.6 only — extra
  ticks increase separation — safe.
- Pad/arrows z checks, 15 ticks each: assert z thresholds
  in the held direction only — safe.
- Fallback ArrowUp, 15 ticks: asserts z drops > 0.3 —
  safe.
- Bridge ramp: **was vulnerable** (fixed above): exact
  z < -2.8 after a tick count, latency ate the margin.
- Portrait separation, 60/27/60/27 ticks: asserts
  separation > 8.5 and heads framed (camera guarantee);
  extra ticks widen separation — safe.
- Both-dodge / Space-after-Resume (not holdTicks): movement
  held across waitForFrame(dodgeTicks > 0), dodge state
  asserted only — safe.

`integrated.spec.ts`
- `driveTo` chunk hold: closed loop, as above — safe.
- Held heading, 10 + 15 ticks across pressCycleView:
  asserts only z decreases in low lock — safe.
- Walk clip (not holdTicks): W held across wait for Walk
  and z < -0.3, threshold only — safe.

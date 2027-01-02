# Browser CI time (issue #142)

## Before: measured on GitHub

Run 53019792622 (main `8d16a9f`, push, success): **40.8 runner
minutes** total; browser jobs 40.6, check job 0.2.

| Job | Minutes | Test step | Setup (checkout+bun+install+build+Chromium) |
|---|---:|---:|---:|
| browser (1) | 3.5 | 3.1 | ~0.4 |
| browser (2) | 6.1 | 5.7 | ~0.4 |
| browser (3) | 11.7 | 11.1 | ~0.6 |
| browser (4) | 9.4 | 8.9 | ~0.5 |
| browser (5) | 5.8 | 5.4 | ~0.4 |
| browser (6) | 4.1 | 3.6 | ~0.5 |

Setup is ~2.8 of 40.8 minutes (7%); Chromium install alone is
~0.3 x 6 = 1.8. The test step is 37.8 minutes (93%). Job logs
are not readable through the API token available here, so
per-test CI times come from local runs of the same specs
(Chromium 148, SwiftShader, 1 worker) scaled by the shard
totals above. Local per-test examples (before): route low
walk 4.2m, high 3.4m, free-eye 3.5m, B/T 3.4m, throw 2.9m,
split 2.4m, gate 2.1m, portrait 1.8m, drills 1.2m (route
spec 25-29m local for 9 tests; 75 tests in 11 specs total).

Where the time goes: every test loads the whole game (models,
kits) on a fresh page, then heroes walk long distances at
game speed while the software renderer draws 640x360 every
frame and the simulation advances at most 5 ticks per drawn
frame. Walking/waiting under SwiftShader dominates; captures
and page load are seconds each.

## What was tried and rejected, with numbers

- Tick multiplier `?debug&speed=8`: route low walk failed
  and took 5.0m (was 4.2m). Closed-loop drives overshoot
  (key-up latency is worth 8x ticks) and 40 sim steps per
  drawn frame starve the renderer on a small CPU. Removed.
- `detail=low`: route low walk 3.2m vs 3.3m with buffer
  alone. Noise. Not used.

## Changes

1. `?debug&buffer=90` (main.ts, debug only): internal render
   buffer 160x90 instead of 640x360 in tests. Same picture,
   framing, simulation and assertions; captures are smaller.
   The one test that asserts the 640x360 buffer still loads
   at full buffer. Local route low walk: 4.2m -> 3.3m (-21%).
2. Parallel workers in CI: `workers: 8, fullyParallel: true`
   when `CI` is set (PW_WORKERS overrides; local default
   stays 1). Tests are independent (ephemeral ports, fresh
   pages). Runner minutes are job duration, so using the
   runner's 4 vCPUs cuts minutes without removing a test,
   assertion or shard. Risk: CPU contention could flake
   timing-sensitive tests; tick/condition waits should hold,
   and CI runs below are the evidence.
3. Cache `~/.cache/ms-playwright` between shards/runs keyed
   on bun.lock: saves most of the 0.3m Chromium download
   per job (~1.8m per push).

No test, assertion or shard removed; no retry added; no
limit widened.

## After: CI minutes

Baseline (run 53082231828, main `a0d6a18`, 9 shards):
**67.8 runner minutes** — browser (1) 4.0, (2) 3.6, (3) 6.1,
(4) 9.3, (5) 10.7, (6) 18.5, (7) 6.2, (8) 6.7, (9) 2.1,
check 0.7. Main later measured 67.8-73.7.

After (run 53240320469, head `1cddc22`, three green attempts):
**33.2, 28.3, 35.7 runner minutes** — about a 57% saving.
The director accepted this and closed the one-third goal
(the repository is public, so minutes cost nothing).

Per-test times (local, Chromium 148, SwiftShader, 1 worker;
CI per-test logs are not readable through the API token):

| Test | Before | After (buffer=90) |
|---|---:|---:|
| route low walk | 4.2m | 3.3m |
| route high walk | 3.4m | — |
| route free-eye | 3.5m | — |
| route B/T entrance | 3.4m | — |
| route waystone throw | 2.9m | — |
| route split party | 2.4m | — |
| route gate timing | 2.1m | — |
| route portrait stops | 1.8m | — |
| route drills | 1.2m | — |

Where the time goes, per test: page/model load seconds,
walking and simulation waits dominate (heroes walk at game
speed while SwiftShader draws every frame and the sim
advances at most 5 ticks per drawn frame), captures seconds.

Note: voxel tests run serial within their shard (parallel
Vite dev servers contend on the dependency cache), so one
voxel failure skips the later voxel tests in that run.

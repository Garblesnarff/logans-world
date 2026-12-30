# One-millimetre stone experiment

From the repository root, run `bun run dev` and visit `/voxel/` on that server. This page is separate from the production game. Choose Inspect, then Magnify. Tap to carve or drag to rotate. Switch from the 24 mm radius brush to Single voxel to remove one cubic millimetre. Reset clears the field. Benchmark replaces existing edits and runs for roughly 17 seconds at 60 Hz. Keep the tab visible and sized at 1120×630 for the comparison below. The console reports medians, p95s and maxima.

| Intact | After 80 impacts |
| --- | --- |
| ![Rune stone](intact60.png) | ![Surface pits, tunnel and an opening through the left edge](bench60.png) |

[Close view after three cuts](cut60.png)

## What was measured

One local Chrome run on Apple M4, ANGLE Metal. The drawing buffer was 640×360. The full Windfall art kit, plinth and two idle characters remained in place throughout. All phases used the inspection camera with a 0.28 radian stone rotation. Each phase had 20 warmup and 180 sampled animation-frame intervals. The two edited phases included 36 shallow cuts and 44 deeper cuts. The latter carve an edge channel and a tunnel through the stone.

| Phase | Median / p95 / max frame interval (ms) | Median / p95 / max CPU edit (ms) | Edited blocks |
| --- | --- | --- | --- |
| No stone | 16.7 / 16.7 / 16.8 | — | 0 |
| Intact | 16.7 / 16.8 / 16.8 | — | 0 |
| Surface cuts | 16.7 / 16.8 / 16.8 | 0.8 / 1.5 / 1.5 | 144 |
| Deep cuts | 16.7 / 16.7 / 16.8 | 1.5 / 2.3 / 2.7 | 316 |
| Carved | 16.7 / 16.7 / 16.8 | — | 316 |

Frame p95 immediately following an edited render measured 16.8 ms for surface cuts and 16.7 ms for deep cuts. CPU edit includes the occupancy changes, dirty row tracking and counter update. Frame intervals are refresh-limited. They do not establish GPU headroom or input latency. No per-impact mesh rebuild occurs. The renderer traces the first occupied cell from the surface of a 12-triangle cube in one additional draw call, moving the total from 129 to 130.

## Storage and limitations

The 512 mm cube has 134,217,728 potential cells. Each 32³ block is implicitly solid until edited. A 4096-entry 16-bit index and a fixed atlas of 512 blocks (4096 bytes each) reserve 2,105,344 bytes on the CPU plus the same texture payload on the GPU, excluding driver and JS overhead. After 4,022,981 cell removals the 316 occupied atlas rows used 1,294,336 payload bytes. Reset reuses the allocation. The experiment refuses cuts that could exceed capacity. Single-voxel removal, page boundaries, internal cavities, replay, reset, capacity and through-cuts have Bun tests.

This is a static prop with a custom shader. No dynamic fracture, falling fragments, player collision update, multiplayer synchronization, save data or carved shadows. Picking uses submillimetre ray samples. Near an exact voxel corner that can miss a thin intersection. No phone, multi-prop, sustained thermal or full-world test. Before expanding, measure simultaneous edits and several visible stones using a shared allocation pool.

[Multi-object benchmark and simulation integration](grid.md)

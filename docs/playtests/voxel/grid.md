# Multiple destructible stones

Run `bun run dev` and open `/voxel/?grid=4`. Use the count button to cycle through layouts. In a grid, four normal hits break a stone. Single voxel is a precision probe and does not spend integrity. Inspect targets the bottom left stone. Reset restores all props. The original `/voxel/` free carving view stays available.

![Before the test](grid-intact.png)
![After the test](grid-cut.png)

## Reproduction and results

Open each of `?grid=1`, `?grid=2`, `?grid=3` and `?grid=4` from the voxel route. Choose Benchmark once per page. The camera is fixed across grids. Each phase warms for 20 frames then samples 180 animation intervals. Every impact hits all visible stones on one tick. The 36 shallow hits and 44 deep cuts per stone use a stress material with 100 integrity and one damage per hit so the same surfaces remain visible. Reset after completion to restore standard four-hit stone. The browser console logs STONE with median, p95 and maximum values.

Chrome on Apple M4, 1120×630 viewport, 640×360 rendering. One run per size. Times below are p95 milliseconds. Edit time includes simulation, carving and marking textures for upload. GPU execution is asynchronous. Frame intervals include rendering and display pacing. [Raw observations](grid.json).

| Stones | Hidden | Intact | Shallow frames | Deep frames | Carved | Shallow edit | Deep edit | Removed mm³ |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 16.8 | 16.7 | 16.8 | 16.7 | 16.7 | 0.3 | 0.6 | 4,022,981 |
| 4 | 16.8 | 16.7 | 16.7 | 16.8 | 16.7 | 0.7 | 1.6 | 16,091,924 |
| 9 | 16.7 | 16.7 | 16.7 | 16.8 | 16.7 | 1.4 | 3.3 | 36,206,829 |
| 16 | 16.8 | 16.8 | 16.8 | 16.8 | 16.8 | 2.6 | 3.5 | 64,367,696 |

Each object reserves 2,105,344 bytes on each of CPU and GPU for the index and atlas. Sixteen reserve 64.25 MiB combined before driver overhead, geometry and simulation. Each adds one draw and 12 triangles. Empty blocks are implicit, but the pool is allocated up front.

This is an isolated Windfall test with idle heroes and synchronized impacts at identical local coordinates. The regular game, collision, multiplayer transport, debris physics and persistence are outside this test. These results cannot establish mobile performance or GPU headroom.

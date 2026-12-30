# Windfall in the playable arena

Press B and then C to compare the first cast at 1120×630. The camera and starting positions are shared. Animation phases differ slightly.

| Practice field | Windfall |
| --- | --- |
| ![Original tree arena](../tree/tree-low.png) | ![Windfall windup](wind-low.png) |

![Clearing the target together](wind-flight.png)

## Playtest

Use W and Up together as soon as the drill starts. When the tree loses aim, turn inward with D and Left until both labels say Clear. Moving back inside before impact can still cause a hit. Repeat with just one player moving to see tracking. H pauses, Enter resets, T switches to the sweep exercise. The dungeon and ranged attack have separate art previews.

The production preview loaded the new terrain, structures, life, sky and manifest. Blocking the terrain request restored the playable practice field. The preview showed Hit / Safe while standing, Safe / Hit with only P1 running, and Safe / Safe after both broke aim and escaped. Checked help pause, both locks and restart. [Portrait capture](wind-phone.png) uses a 390×844 browser viewport and keyboard input.

## Rendering

Use `?detail=low` or `?detail=full` to override automatic selection. Unknown and software renderers default to low. Detail and the system reduced-motion preference are read on load. The earlier Windfall art benchmark found 50.9 ms median in full detail versus 25.8 ms in low on local SwiftShader at 640×360. That benchmark forced GPU readback.

For this integration, Chrome on Apple M4 Metal sampled 240 consecutive animation-frame intervals per setting with reduced motion, 1120×630 viewport, 640×360 internal resolution and the low camera in tree practice. Both full and low measured 16.7 ms median and 16.7 ms p95 to one decimal place in the final run. These are refresh-limited frame intervals, not GPU execution times. Physical controllers, touch play and mobile hardware were not tested.

Run the existing arena and integrated browser suites against the production preview with ARENA_URL set to its origin. The suites leave external servers running.

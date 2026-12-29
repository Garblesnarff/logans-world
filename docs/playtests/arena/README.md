# Windfall Meadow · movement build

[Motion capture](motion.webm) · [Free orbit](free.png) · [Low](low.png) · [High](high.png) · [Pillar cutaway](orbit.png)

![Two adventurers facing the hillside](free.png)

## Chrome check

Production Vite build at 1120 × 630 with a 640 × 360 internal buffer, Chrome 159.0.8154.113 headless on Apple M4, ANGLE Metal, WebGL2. Use `/?debug=1` to inspect the canvas data-frame attribute. It exposes player coordinates, projected heads, camera eye, mode, tick and obstruction flags. Use `?hd=1` for the comparative 540-line render.

Playwright drove the keyboard and mouse and injected standard gamepad states. Two players walked up the ramp to z = −4.8 m together. Both dodged in opposite directions with 17 boosted ticks remaining. Ten view changes, recenter, drag and zoom worked. The pillar became translucent when the camera orbited to +X. P2 claimed the camera. Disconnect paused ticks and reconnect at the original index resumed after confirmation. After clicking Controls and Resume, Space originally reopened the dialog. The retest passed after the focus fix. No failed asset requests or page errors in the final scenario.

## Limits

Physical devices, Safari, mobile performance and family play are unverified. Two players can still visually overlap. High view can crop the landmark. Players draw over terrain to preserve visibility. Walking uses procedural leg swings pending authored clips. No attacks, audio, saves or production geography. The main JS bundle exceeds Vite’s 500 kB warning threshold.

## Frame timing

The benchmark ran separately from video capture. It used 60 seconds of animation-frame timestamps, skipping the first interval. Every 2.5 seconds it cycled camera mode and changed both players’ input, alternating forward, backward, apart and together. This measures frame pacing on one machine. It does not measure GPU execution time.

Final run · 3,600 intervals, median 16.7 ms, p95 16.7 ms, zero over 50 ms. Maximum absolute projected head coordinate was 0.8800. A preliminary run before the gradual-turn change recorded one interval over 50 ms.

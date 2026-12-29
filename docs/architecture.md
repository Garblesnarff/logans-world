# Content and rendering

## Changing balance

Edit [movement](../packages/content/data/movement.json) or the [trainer sweep](../packages/content/data/trainer-sweep.json). Run `bun run validate:content` for a fast check or `bun run check` for the full build. Reload the game after rebuilding. The build bundles the data. There is no remote configuration service.

- Movement reads metres per second and a duration in simulation ticks. The simulation clock stays fixed at 60 Hz. The prototype limits a dodge or full sweep cycle to 3,600 ticks (one minute). Age zero is the first boosted step. After movement, age equals dodgeTicks from the data minus one minus the remaining timer. A zero timer means no immunity. Keep the inclusive immunity window before the final step.
- The sweep record is ready for the trainer implementation in issue #6. Derive phase boundaries cumulatively from durations. Keep one-hit tracking, aim, immunity checks and event emission in code. Views and sounds consume the same events.
- The content workspace imports no gameplay code. It validates versioned records and freezes them before simulation starts. Invalid input fails the build. Add a version reader and tests when a record shape changes.

## Growing the catalog

When a feature lands, give its records stable IDs. Store references in saves, never mesh names or list positions. Validate unique IDs and cross-references before release. Keep save schema, record format and balance revision distinct. Pin an expedition to one content revision.

|Record|Author in data|Keep in code|
|---|---|---|
|Enemy appearance|Tree model ID, healer or caster behavior ID, attacks and timings|Target tracking, healing, circling and loss of aim|
|Item or upgrade|Icon ID, effect ID, magnitude, duration and stacking limit|Allowed effect handlers and stacking rules|
|Level|Seed, authored room IDs, connections, spawns and encounter IDs|Reachability checks and generation|
|Visual asset|Scale, pivot, palette, clips and cue names|Rendering, interpolation and cue playback|

Use the same tree asset with two encounter records. Defeating the healer must leave the returning caster available. Never evaluate code from data. Start with authored rooms and use procedural generation for repeated scenery before varying gameplay routes.

## Browser target for issue #5

This is the planned stack. The arena implements Vite, Three.js, WebGL2, pixel scaling, GLB models, PBR surfaces and instanced vegetation. HDR, custom shader effects and audio remain future work.

- TypeScript compiles to JavaScript. Bun manages workspaces and tests. Vite serves and bundles the browser app.
- Three.js renders through WebGL2 on an HTML canvas. Draw to a low-resolution target, enlarge with nearest filtering and keep interface text at display resolution. Test 640×360 against a higher internal resolution on the same orbit.
- Use GLSL for focused effects such as grass sway and world-space attack warnings. Keep the warning readable from behind the tree and with effects reduced. Do not round simulation positions to the pixel grid.
- Start with rough PBR surfaces and a prefiltered HDR environment for soft ambient light. Compare shadow detail and silhouette contrast under fixed exposure. Retain a cheaper lighting preset for slower devices.
- Instance repeated grass, rocks and trees in bounded chunks. Seed procedural meshes and reuse geometry. Keep the hand-authored GLB hero models distinct. Measure draw calls and p95 frame times before and after each optimization.
- Start Web Audio after user interaction. Route effects, ambience and UI separately. Deduplicate sounds by simulation event ID and pair critical cues with visuals.

## Art pipeline reference

[Agent Sprite Forge sprite schema](https://github.com/0x0funky/agent-sprite-forge/blob/main/shared/schemas/sprite.schema.json) informed the versioned data approach. Its consistent frame anchors and named clip events suit original inventory icons and effects. Keep orbitable characters in GLB. Art cues never decide damage. No third-party generator, code or assets are bundled.

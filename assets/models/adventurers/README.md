# Two adventurers

Two reversible studies in Logan's pixelated 3D direction, each with Idle, Walk and Dodge clips. No final names, identities or classes.

![Front](previews/front.png)
![Rear](previews/rear.png)

- **player-1** is loud, broad and sure of everything. Flame-tipped hair fins, a gap-toothed grin, a fist on the hip, one stacked copper pauldron and a short sun cape.
- **player-2** is careful, curious and already noticed the trap. A tall leaning hood, brass goggles that look sideways, narrow leaf shoulders, a hip satchel and moth eye spots on the back of the hood.

More previews: [three-quarter and side](previews/turn.png), [grayscale on grass and bark values](previews/grayscale.png), [orbit](previews/orbit.gif).

| Locked view, 50° vertical FOV | 720p | 270p, nearest upscale | 270p grayscale |
| --- | --- | --- | --- |
| 20°, 9 m | [view](previews/wide-20.png) | [view](previews/wide-20-270p.png) | [view](previews/wide-20-270p-gray.png) |
| 55°, 14 m | [view](previews/wide-55.png) | [view](previews/wide-55-270p.png) | [view](previews/wide-55-270p-gray.png) |

## Clips

| | player-1 | player-2 |
| --- | --- | --- |
| Idle, loop | ![](previews/idle-1.gif) 2.0 s. Proud breathing, chin lift, cape sway. | ![](previews/idle-2.gif) 3.0 s. Checks both flanks, hand on the clasp. |
| Walk, loop | ![](previews/walk-1.gif) 0.5 s, 2.0 m per loop. Big stomps, wide arm swing, flying cape. | ![](previews/walk-2.gif) 0.4 s, 1.6 m per loop. Hunched scurry, small arm swing. |
| Dodge, once | 0.3 s. Low shoulder barge, pauldron first. | 0.3 s. One full turn on the right foot. |

![Dodge at full speed, then at quarter speed](previews/dodge.gif)

`clips.json` holds the durations, loop flags, authored speed and planted-foot times. The clips have one key per 1/60 s with linear interpolation. All motion is in place: no channel targets the root node. The marks in the walk loops move at 4 m/s.

### Integration note: turn off the procedural motion

The clips own the position and rotation of every part, so they replace the procedural motion in `apps/web/src/main.ts`. If both run, the leg swing overwrites the clip and the dodge lean is added twice.

1. In `meadow.ts`, keep `gltf.animations` beside `gltf.scene`. Make one `AnimationMixer` per loaded scene.
2. In `main.ts`, remove the loop that writes `leg.rotation.x` on `LegL` and `LegR`.
3. In `main.ts`, remove `body.rotation.x = p.dodgeTicks ? 0.5 : 0`. Keep `body.rotation.y`, which sets the facing.
4. Walk: set `timeScale` to actual speed divided by `speedMps`. Feet then stay planted at any speed.
5. Dodge: play once with `clampWhenFinished`. Set `timeScale` to 0.3 divided by the simulation dodge time.
6. Fade into Dodge in 0.05 s or less and out in about 0.08 s. player-2 turns a full circle, so a long fade weakens the turn.

The clips are visual only. The simulation still owns position, immunity and timing.

## Measured after reimport

| | player-1 | player-2 |
| --- | --- | --- |
| File | 146,892 bytes | 139,152 bytes |
| Triangles (limit 8,000) | 1,530 | 1,306 |
| Materials (limit 3) | 1 | 1 |
| Draw calls | 7 | 7 |
| Height | 1.72 m | 1.73 m |
| Width × depth | 1.28 × 0.81 m | 0.93 × 0.72 m |

Metres, Y up, feet at y = 0, face toward −Z. The character's right hand is +X.

## Texture and filtering

- Each file embeds one 256×128 PNG. One texel is 1/32 m (3.1 cm) on every surface, before small taper stretch.
- Every mark is hand-placed in `build_adventurers.py`. No noise, baked light or camera effect.
- The GLB sampler sets magnification to NEAREST and minification to NEAREST_MIPMAP_NEAREST. Three.js reads both without extra code.
- Patches have a 2-texel gutter. That protects the first mip level. For strong minification, set `minFilter` to `NearestFilter` or limit the mip levels.

## Nodes

`LegL`, `LegR`, `Body`, `Head`, `ArmL`, `ArmR`, and `Cape` or `Mantle` are separate rigid nodes. Each pivot sits at its joint, with identity rotation at rest. The clips move these nodes. There is no skin or collision.

## Limits

- At 270p the eyes, goggles and mouth are one or two pixels wide. They flicker during orbit. The large colour shapes stay stable.
- At 270p in the 55° view a character is about 27 pixels tall. Hair, hood and shoulders carry the identity, not the face.
- player-1's tunic and player-2's coat are close to dark bark in grayscale. Their cape, scarf, hood and hem carry the shape there.
- The parts are rigid. Knees and elbows do not bend, so each foot rolls from heel to toe on a stiff leg.
- 4 m/s is fast for these legs. Each foot is planted for less than half of the loop, so Walk reads as a jog or a scurry.
- Between keys, a shoe can dip up to 1.1 cm below the ground in player-1's Dodge. During a 0.05 s fade the largest measured dip is 2.2 cm.
- In the unanimated rest pose, player-1's right elbow touches the cape and player-2's sleeves touch the mantle. The clips clear both. Keep one clip active at all times.
- The cloth check covers legs, forearms and hands. Shoulders and the pauldron stay against the cloth by design.
- Preview grass and bark colours are stand-ins.

## Rebuild

```
pip install bpy==5.3.1 pillow==13.0.0
python build_adventurers.py
python check_adventurers.py
```

`motion.py` holds the clips. Checks: clip names and lengths, no root motion, matching loop ends, ground height, planted-foot slip, and cape, mantle and coat hem clearance on every key. Add `idle`, `walk` or `dodge` to render only that preview.

`--blend DIR` on the first script also saves editable Blender files. The previews load `../tree/tree.glb` and do not change it.

## Rights

Original geometry and pixels made by `build_adventurers.py` for Logan's World. No third-party models, textures, fonts, characters or reference images.

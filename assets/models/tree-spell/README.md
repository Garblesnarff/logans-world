# Tree spell

A projectile and an impact burst for the returning tree. A reversible study in Logan's pixelated 3D direction, built from 1/16 m cubes.

| Low lock | High lock, direct hit on player-2 |
| --- | --- |
| ![Low lock](previews/cast-low.gif) | ![High lock](previews/cast-high.gif) |

Both loops show the real meadow, tree and adventurers through the game camera, at its 640 × 360 internal size. The 12 m/s speed and the landing points are preview values only.

- **Bolt**: a bright seed held by four thorns, with a tail of autumn leaves. The thorns sweep back, so the shape points where it flies.
- **Impact**: the seed pops, a crown of thorns snaps up and sinks again, and leaves scatter.

## Why it stays visible

The bright core always has a near-black rim. One of the two stands out on any backdrop. The colours are unlit, so sun and shade do not change them.

![Bolt over each backdrop, in colour and grayscale](previews/backdrops.png)

Measured in those renders, as WCAG contrast ratios:

| Backdrop | Core to backdrop | Rim to backdrop |
| --- | --- | --- |
| Canopy, low lock | **5.5** | 2.0 |
| Bark, high lock | **5.0** | 2.0 |
| Cliff, low and high | **5.3, 3.4** | 2.1, 2.9 |
| player-2, high lock | **3.3** | 3.0 |
| Deck, low and high | 2.6, 2.2 | **4.5, 4.7** |
| Grass, low and high | 2.1, 2.0 | **5.8, 4.9** |
| Path, low and high | 1.7, 1.6 | **7.6, 6.3** |
| Sky, low lock | 1.4 | **8.0** |

Core to rim is at least 9.9 everywhere. The bolt covers 25 to 52 pixels in width.

There is no full-screen flash, additive glow or light. The impact brightens at most 0.4% of the screen in the low lock, 0.2% in the high lock and 1.4% at the closest free zoom.

## Files

| | bolt.glb | impact.glb |
| --- | --- | --- |
| Size | 98,256 bytes | 122,720 bytes |
| Triangles | 2,012 | 2,296 |
| Draw calls | 3 | 9, for 0.5 s |
| Material | 1, unlit (`KHR_materials_unlit`) | 1, unlit |
| Extent during the clip | 1.31 × 1.31 × 1.67 m | 2.75 m wide, 0.94 m above ground |
| Origin | centre of the core | contact point on the ground |
| Axes | flies toward local −Z, Y up | Y up, any yaw |
| Clip | `Fly`, 0.4 s loop | `Burst`, 0.5 s, once |

One unit is one metre. The core with its rim is 0.69 m wide. **These are visual sizes, not hit sizes.** [clips.json](clips.json) holds the same axes and times.

## Integration notes

1. Aim the bolt with `quaternion.setFromUnitVectors(new Vector3(0, 0, -1), direction)`. Do not use `lookAt`, because Three.js points +Z of a mesh at the target.
2. At the tree's `releaseAt`, the midpoint of its hands is 1.69 m along `Aim` −Z from the pivot. Start the bolt there.
3. Loop `Fly`. It moves parts only, so the runtime owns position and speed.
4. On arrival, hide the bolt and play `Burst` with `LoopOnce` at ground height. It is brightest at about 0.06 s. The bright star is gone at 0.2 s and all parts are gone at 0.5 s. Then remove or reuse it.
5. Put both models on render layer 1, with the adventurers. The previews do this. On layer 0 the adventurers always draw over the spell, and the pillar can hide it.
6. Do not cast shadows from either model. A ground marker must still show where the shot lands.

## Limits

- The burst can cover a player's legs for about 0.2 s on a direct hit. The head stayed clear in the high-lock preview. A direct hit in the low lock was not rendered.
- Leaves and chips are one to three pixels wide in the high lock and twinkle a little.
- On the ramp the burst stays level unless the runtime tilts it to the slope. Low chips can then sink into the boards.
- On layer 1 the bolt shows through the pillar, as the adventurers do.
- Light fog still tints the spell at long range.
- The previews use the game's scene and camera but not its loop. The spell is not connected to the game yet.
- The previews used software rendering in Chromium. Frame rate was not measured.

## Rebuild

```
pip install bpy==5.3.1 pillow==13.0.0 numpy
python build_spell.py
python check_spell.py
```

`--blend DIR` on the first script also saves editable Blender files. `--no-render` on the second skips the pixels. The pixel checks also need Node, `bun install` and Playwright with Chromium. `preview.mjs` serves the scene and `preview.js` draws it. They read the game's code and do not change it.

## Rights

Original geometry and colours made by `build_spell.py` for Logan's World. No third-party models, textures, fonts, characters or reference images.

# Player shot

A small crescent that both adventurers throw. A reversible study in Logan's pixelated 3D direction, built from the same 1/16 m cubes as the tree spell. The throws are the `Shoot` clips in [`../adventurers`](../adventurers).

| Low lock | High lock |
| --- | --- |
| ![Both throw, low lock](previews/duo-low.gif) | ![Both throw, high lock](previews/duo-high.gif) |
| ![Flanking, low lock](previews/flank-low.gif) | ![Flanking, high lock](previews/flank-high.gif) |

The second row shows the idea from Logan: one player throws while the other runs behind the tree. The tree spell crosses the shots there. All loops use the real meadow, models and game camera at the internal 640 × 360. The 14 m/s speed, target height and routes are preview values only.

## It does not look like the tree spell

| | Player shot | Tree spell |
| --- | --- | --- |
| Shape | flat, hollow arch | round ball with four spikes |
| Motion | stays level and rocks 24° to each side | thorns turn all the time |
| Trail | two sparks from the tips | a thick tail of leaves |
| Colour | white and blue, navy rim | cream, red and gold, near-black rim |

![Shot and spell over each backdrop, in colour and grayscale](previews/versus-spell.png)

In each pair the shot is on the left. Measured in those renders:

- The shot is 20 to 43 px wide and 13 to 34 px high. Its box covers 28% to 41% of the spell's box.
- Its white part or its navy rim has a contrast of at least 3.8 on all 12 backdrops.

## File

| | shot.glb |
| --- | --- |
| Size | 17,564 bytes |
| Triangles, draw calls | 272, 3 |
| Material | 1, unlit (`KHR_materials_unlit`) |
| Extent during the clip | 0.87 × 0.56 × 0.91 m (x, y, z) |
| Origin | centre of the crescent |
| Axes | flies toward local −Z, Y up |
| Clip | `Fly`, 0.2 s loop |

**These are visual sizes, not hit sizes.** [clips.json](clips.json) holds the same axes and times.

## Integration notes

1. Start the shot at the world position of `ShotSocket` at `releaseAt` (0.2 s). See the adventurers' README.
2. Aim it with `shot.lookAt(shot.position.clone().sub(direction))`. Three.js points +Z of a mesh at the target, so give it a point behind the shot. This also keeps the crescent level.
3. Loop `Fly`. It moves parts only, so the runtime owns position and speed.
4. Put the model on render layer 1, with the adventurers and the tree spell. Do not cast shadows from it.

## Limits

- In the high lock the throwing arm is only a few pixels long. The shot itself is the clearest sign there.
- There is no hit effect. The issue did not ask for one.
- Both players throw the same model. Colour does not show who threw it.
- In the low lock, a shot leaves almost directly away from the camera. It passes over the thrower's head for a few frames.
- Over the sky in the low lock the shot is only 13 px high, because it is seen almost edge-on.
- On layer 1 the shot shows through the pillar, as the adventurers do.
- The previews use the game's scene and camera but not its loop. The shot is not connected to the game yet.
- The previews used software rendering in Chromium. Frame rate was not measured.

## Rebuild

```
pip install bpy==5.3.1 pillow==13.0.0 numpy
python build_shot.py
python check_shot.py
```

`--blend DIR` on the first script also saves an editable Blender file. `--no-render` on the second skips the pixels. The pixel checks also need Node, `bun install` and Playwright with Chromium. `preview.mjs` serves the scene and `preview.js` draws it. They read the game's code and do not change it.

## Rights

Original geometry and colours made by `build_shot.py` for Logan's World. No third-party models, textures, fonts, characters or reference images.

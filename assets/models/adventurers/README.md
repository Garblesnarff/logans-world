# Two adventurers

Two reversible studies for issue #13, in Logan's pixelated 3D direction. No final names, identities or classes.

![Front](previews/front.png)
![Rear](previews/rear.png)

- **player-1** is loud, broad and sure of everything. Flame-tipped hair fins, a gap-toothed grin, a fist on the hip, one stacked copper pauldron and a short sun cape.
- **player-2** is careful, curious and already noticed the trap. A tall leaning hood, brass goggles that look sideways, narrow leaf shoulders, a hip satchel and moth eye spots on the back of the hood.

More previews: [three-quarter and side](previews/turn.png), [grayscale on grass and bark values](previews/grayscale.png), [orbit](previews/orbit.gif).

| Locked view, 50° vertical FOV | 720p | 270p, nearest upscale | 270p grayscale |
| --- | --- | --- | --- |
| 20°, 9 m | [view](previews/wide-20.png) | [view](previews/wide-20-270p.png) | [view](previews/wide-20-270p-gray.png) |
| 55°, 14 m | [view](previews/wide-55.png) | [view](previews/wide-55-270p.png) | [view](previews/wide-55-270p-gray.png) |

## Measured after reimport

| | player-1 | player-2 |
| --- | --- | --- |
| File | 110,620 bytes | 95,444 bytes |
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

`LegL`, `LegR`, `Body`, `Head`, `ArmL`, `ArmR`, and `Cape` or `Mantle` are separate rigid nodes. Each pivot sits at its joint, with identity rotation. There is no rig, animation or collision.

## Limits

- At 270p the eyes, goggles and mouth are one or two pixels wide. They flicker during orbit. The large colour shapes stay stable.
- At 270p in the 55° view a character is about 27 pixels tall. Hair, hood and shoulders carry the identity, not the face.
- player-1's tunic and player-2's coat are close to dark bark in grayscale. Their cape, scarf, hood and hem carry the shape there.
- The arms hold a fixed pose, so a walk cycle needs new arm poses or a rig.
- Preview grass and bark colours are stand-ins.

## Rebuild

```
pip install bpy==5.3.1 pillow==13.0.0
python build_adventurers.py
python check_adventurers.py
```

`--blend DIR` on the first script also saves editable Blender files. The previews load `../tree/tree.glb` and do not change it.

## Rights

Original geometry and pixels made by `build_adventurers.py` for Logan's World. No third-party models, textures, fonts, characters or reference images.

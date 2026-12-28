# Returning tree

A reversible study for issue #2. One model, two roles: healer first, caster later. Not a final style decision.

| Healer (rest pose) and caster | Raised camera |
| --- | --- |
| ![Front](previews/front.png) | ![Wide front](previews/wide-front.png) |

More previews: [back](previews/back.png), [wide back](previews/wide-back.png), [aim at +45°, 0°, −45°](previews/aim.png), [silhouettes, side and front](previews/silhouettes.png). The blue capsule is a 1.7 m stand-in. It is not in the GLB.

## Measured after reimport

| | |
| --- | --- |
| tree.glb | 427,748 bytes, no textures |
| Triangles | 12,083 of 15,000 |
| Materials | 3 of 3: Bark, Leaves (double-sided), Glow |
| Draw calls | 16 |
| Height | 4.10 m, feet at y = 0 |
| Healer pose | 4.29 m wide, 2.64 m deep |
| Caster pose | 3.25 m wide, 3.44 m deep, claws reach z = −1.97 |
| Trunk radius | median 0.74 m at 0.3–0.6 m height, 0.80 m profile at the ground |
| Root toes | low, reach about 1.2 m. Outside a 0.8 m collision cylinder |

Metres, Y up, face toward −Z. The tree's right hand is +X.

## Nodes

```
Tree
├─ Body
├─ BrowL, BrowR
└─ Aim              pivot on the trunk axis at y = 1.52
   ├─ ArmL ─ ForearmL
   └─ ArmR ─ ForearmR
```

- Every node has an identity rotation in the file. That is the healer pose.
- [poses.json](poses.json) holds local rotations for both poses as glTF quaternions (x, y, z, w). Interpolate between them to change role.
- `Aim` casts along its local −Z. For a target offset (dx, dz), yaw is `atan2(-dx, -dz)` about Y. Positive pitch about X raises the branches. Use order YXZ.
- Previews cover yaw to ±45°. For a target further round, turn `Tree` as well, or an arm crosses the face.
- In the caster pose the midpoint of the two glowing seeds is 1.62 m from the pivot, within 1.2° of the aim direction.
- Leaf and bark colours are vertex colours. `Glow` is one flat colour, so a tint can support a role change. The previews do not tint it.
- No animation, skin, collision or gameplay data.

## Limits

- From directly behind, the crown hides the caster's branches. Do not use the pose as the only attack warning.
- From the front, the caster's branches are foreshortened. The brows, glow and missing side arms carry the role.
- Joints are rigid. Leaves and knots cover the seams.
- Not yet tested in Three.js or in a browser.

## Rebuild

Python 3.13, seeded output:

```
pip install bpy==5.3.1
python build_tree.py
python check_tree.py
```

`python build_tree.py --blend tree.blend` also saves an editable Blender file. `python check_tree.py --no-render` skips the previews.

## Licensing

Original geometry made by build_tree.py for Logan's World. No third-party models, textures, fonts or reference images.

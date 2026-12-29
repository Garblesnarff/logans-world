# Returning tree

A reversible study. One model, two roles: healer first, caster later. The caster has three clips. Not a final style decision.

| Healer (rest pose) and caster | Raised camera |
| --- | --- |
| ![Front](previews/front.png) | ![Wide front](previews/wide-front.png) |

More previews: [back](previews/back.png), [wide back](previews/wide-back.png), [aim at +45°, 0°, −45°](previews/aim.png), [silhouettes, side and front](previews/silhouettes.png). The blue capsule is a 1.7 m stand-in. It is not in the GLB.

## Caster clips

Each preview shows front, rear, high front and high rear.

| Cast: `CastWindup`, then `CastRelease` | `LoseAim` |
| --- | --- |
| ![Cast](previews/cast.gif) | ![Lose aim](previews/lose-aim.gif) |
| 0.9 s: elbows out, crown down, trunk strains, then goes still. 0.7 s: both hands punch out and recoil. | 4.1 s: startled, looks left and scratches its crown, looks right, double take, shrugs, shakes its leaves straight. |

From behind, 35° up. Left to right: caster pose, windup, release, then four moments of `LoseAim`:

![Key poses from behind](previews/clips-rear.png)

- **Casting** is narrow, symmetric and still. **Confusion** is wide, lopsided and restless.
- From directly behind, a hand light shows in every sample of the `LoseAim` search, at 15°, 35° and 55° camera pitch, and with `Aim` at ±45°. The red leaf stripe also swings from side to side.

[clips.json](clips.json) holds durations, start and end poses, joint owners and these times:

| Field | Meaning |
| --- | --- |
| `releaseAt` 0.1 s | The hands reach full stretch in `CastRelease`. Start the spell effect here. |
| `aimTrueUntil` | Until this time the hands agree with the Aim direction within 2°. After it they recoil or search. |
| `searchLoop` 0.45–3.45 s | This part of `LoseAim` joins itself. Repeat it for a longer confusion. |

### Handoff: one writer per joint

| Joints | While a clip plays | At all other times |
| --- | --- | --- |
| `Tree`, `Aim` | Runtime | Runtime |
| `Body` | Clip | Identity. No pose writes it. |
| `ArmL/R`, `ForearmL/R`, `BrowL/R` | Clip | Pose code, from poses.json |

1. Pose code eases healer to caster, then stops. Skip the `Aim` entry in poses.json, because the runtime owns that node.
2. With the joints exactly at the caster pose, play `CastWindup` with `LoopOnce` and `clampWhenFinished`. No fade is necessary.
3. To hold the windup, let it clamp on its last frame. Then stop it and play `CastRelease` in the same frame. Its first frame is identical.
4. `CastRelease` and `LoseAim` end at the caster pose, with `Body` at identity. Call `action.stop()`, then let pose code write again.
5. To interrupt a clip, fade to the next clip. Do not start pose code until the mixer has stopped.
6. For a longer search, subtract 3.0 s from `action.time` when it passes 3.45 s.
7. Set `timeScale` to fit the simulation. Clip time never decides direction, hits or damage.

`Tree` and `Aim` have no channels. Stop turning `Aim` during `LoseAim`, so the search does not look like aiming.

## Measured after reimport

| | |
| --- | --- |
| tree.glb | 501,012 bytes, no textures |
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
- The clips move `Body`, brows, arms and forearms. No skin, collision or gameplay data.

## Limits

- From directly behind, the crown hides the caster's branches. `CastWindup` only lowers the crown there, so it still needs a ground warning.
- From the front, the caster's branches are foreshortened. The brows, glow and missing side arms carry the role.
- Joints are rigid. Leaves and knots cover the seams.
- The `Body` clips squash and stretch the trunk by up to 8% and shift its base by up to 13 cm. The collision cylinder does not follow.
- The `Aim` collar does not tilt with the trunk, so they overlap a little on deep tilts.
- The eyes are part of `Body` and cannot blink or look aside. The brows and the turn of the trunk carry the expression.
- With `Aim` at −45°, a hand passes through a crown branch for three frames of `LoseAim`. Elbow knobs can touch the bark, as in the still caster pose.
- The clips are tested in Three.js but not in the game.

## Rebuild

Python 3.13, seeded output:

```
pip install bpy==5.3.1
python build_tree.py
python check_tree.py
python check_clips.py      # also needs pillow==13.0.0
```

`motion.py` holds the clips. `python build_tree.py --blend tree.blend` also saves an editable Blender file. `--no-render` skips the previews of either check.

## Licensing

Original geometry made by build_tree.py for Logan's World. No third-party models, textures, fonts or reference images.

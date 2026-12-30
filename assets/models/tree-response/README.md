# Tree reaction to a partner shot

What the returning tree does when a player's shot misses it, glances off it, or lands while the partner is behind it. A reversible study for issue #44. It adds clips for the merged [tree](../tree) and changes no existing file.

![Partner hit, low lock](previews/hit.webp)

**[Moving preview of every case](previews/reaction.webp)** (15 s, real speed): the game today, miss, glance, partner hit in low, high and rear views, and the same with swapped roles.

![Miss, glancing shot and partner hit in low, high and rear views](previews/compare.webp)

| | Tree | Effect | Length |
| --- | --- | --- | --- |
| **Miss** | does not react | the shot turns dull, tips over and is gone | 15 ticks |
| **Glancing shot** | one shoulder twitches, the frown and the aim stay | the shot stays whole and skips off | 24 ticks |
| **Partner hit** | folds round the shot, is thrown back, hangs limp and dizzy, pulls itself up | white star, the shot snaps in two, leaves fly, then small crescents and leaves circle the crown | 66 ticks, plus the daze |

Confusion (`LoseAim`) is wide, high and restless. The daze is low and limp, with the arms almost on the ground, so the two do not look alike.

More: [before and after](previews/before-after.webp), [shot from behind](previews/behind.webp), [grayscale](previews/compare-grayscale.webp), [reduced motion](previews/reduced-motion.webp), [portrait](previews/portrait.webp).

## One thing for #44 to decide: the tree fades

In a partner hit, one player is behind the tree. The game then fades the tree to 22%, so in both locked cameras the stagger is almost invisible.

![Top: the tree fades, as today. Bottom: the tree stays solid.](previews/fade.webp)

**Recommendation:** do not fade the tree while a reaction plays. Both heroes are drawn in a later pass and the danger ring ignores depth, so a solid tree covers neither. The pictures and numbers here use a solid tree during the reaction, unless they say otherwise. The effects show in both cases.

## Measured

At 640 × 360 in the preview scene, with the shooter in front and behind:

| | Low | High | Rear |
| --- | --- | --- | --- |
| Effect area: miss / glance / hit, mean pixels | 208 / 580 / 3,957 | 93 / 232 / 1,662 | 100 / 187 / 1,672 |
| Least visible part of either hero after a hit | 89% | 94% | 90% |
| Least visible part of the danger ring after a hit | 100% | 95% | 100% |

The crown travels 0.42 m in a glance and 1.25 m in a hit. "Visible" compares the same tick with and without a reaction, at six moments. Small losses there can also come from similar colours.

| Cost | |
| --- | --- |
| Files at run time | 66 KiB with gzip, 265 KiB raw, no textures |
| Extra draw calls | at most 22, for less than a second (138 to 160 in Windfall) |
| Extra triangles | about 2,300 |
| Frame time, software rendering | 90.9 ms without, 91.1 ms with a hit. This is less than the noise |
| Helper | 7.5 µs for each tick |

No real graphics card or phone was tested.

## Files

| File | Contents |
| --- | --- |
| `response.glb` | six clips on the tree's joint names, no mesh |
| `hit.glb`, `glance.glb`, `miss.glb`, `daze.glb` | one effect each, unlit, 1/16 m cubes |
| `response.json` | clip names, ticks, poses, joint owners, sockets |
| `response.js` | the timeline (`plan`, `sample`) and an optional helper (`bindResponse`) |

### Clips, in ticks of 1/60 s

| Clip | Ticks | From → to | |
| --- | --- | --- | --- |
| `Glance` | 24 | caster → caster | |
| `StaggerBack` | 30 | caster → dazed | the shot comes from the side that the trunk faces |
| `StaggerForward` | 30 | caster → dazed | the shot comes from behind the trunk |
| `Dazed` | 48, loop | dazed → dazed | may stop every 24 ticks |
| `Recover` | 36 | dazed → caster | |
| `Slump` | 32 | caster → dazed | reduced motion; play it backwards to recover |

### Offsets for a partner hit

| Tick after contact | |
| --- | --- |
| 0 | hide the shot, start the stagger and `hit.glb` |
| 0–3 | blend from the pose that the tree has |
| 9 | the star is gone |
| 10 | strongest pose |
| 14 | `daze.glb` appears |
| 30 | dazed; the loop can start, or `Recover` |
| last 36 | `Recover`, ends exactly on the first frame of `CastWindup` |

The shot leaves the hand 12 ticks after the throw starts (`releaseAt` in the adventurers' clips). At the preview's 14 m/s, contact was 17 ticks after the throw.

### Sockets

| Socket | Place | Used by |
| --- | --- | --- |
| contact | 1.75 m above `Tree`, 0.8 m from its axis, on the side that the shot comes from | hit, glance |
| crown | `Body`, local (0, 3.3, 0). Copy the position only | daze |
| end | where the shot stops | miss |

Effects point local −Z along the flight of the shot. Leave them on layer 0 and outside the tree's group.

## Integration notes

```js
const loaded = await loadResponse(GLTFLoader);
const reaction = bindResponse(THREE, boss, scene, loaded);
// at contact: stop the tree's mixer first, then
reaction.start("hit", { flight, facing: { x: 0, z: 1 }, within: ticksUntilNextCast, reduced });
reaction.at(tick - contactTick);   // each frame while tick - contactTick <= reaction.plan.ticks
reaction.clear();                  // restores the joints as they were at start(), then the mixer may write again
```

1. **One writer.** While a reaction plays, `treeView` must not pose the tree. The runtime keeps `Tree` and `Aim`; no clip has a channel for them.
2. **The caller decides the outcome.** Nothing here tests positions, angles or damage.
3. **Time is short.** In the preview, contact is at tick 75 of a 180-tick cast, and the spell still leaves at 120. The preview lets the reaction cover `CastRelease`, so the late spell looks like a misfire. `within` fits the daze into the time that is left. Whether a hit should cancel that spell is a game rule for #44.
4. With less than 66 ticks left, `plan` ends in the dazed pose (`endPose`). Then blend the next cast clip in over a few ticks.
5. After a glance the tree is in the caster pose. If it is still confused, start `LoseAim` again at 0.
6. Without the helper, add `response.animations` to the tree's clip list and play them by name. Then the first four ticks need a cross-fade.

## Proposals, not decisions

- **Green leaves fly out of the hit** among the red and gold ones, as a hint that the healing tree is still inside. Nodes `HealerLeaf1` to `HealerLeaf3` in `hit.glb`. Remove or hide them to drop the idea.
- The dizzy ring of crescents and leaves.
- What counts as a miss, a glance or a hit. In the preview it is a button.

## Reduced motion

`reduced: true` replaces the stagger with a slow slump, holds one still frame of each effect, and removes the sway, the shake and the glance twitch.

## Limits

- Not connected to the game. Paths and shot speed in the preview are examples.
- Two directions only. A shot from the side uses the nearer one.
- From the far side, the trunk hides most of the star. The arms, flying leaves and circling pieces carry the hit there.
- In the rear view, Windfall's arch can cover the top of the crown.
- At the strongest lean the trunk overlaps the collar of the branches, because `Aim` does not tilt.
- In the high lock a glance is small.
- No sound. No child has judged whether it reads as "we did it".

## Preview, checks and rebuild

```
bun install
node assets/models/tree-response/preview/server.mjs          # prints the address of the interactive page
node assets/models/tree-response/preview/check.mjs --logic --python PATH
node assets/models/tree-response/preview/check.mjs --browser
node assets/models/tree-response/preview/check.mjs --bench   # alone
pip install bpy==5.3.1 numpy pillow==13.0.0
python assets/models/tree-response/build_response.py
python assets/models/tree-response/preview/captures.py FRAMES_DIR
```

The browser parts need Playwright with Chromium. The build reads `../tree/tree.glb` and `../tree/motion.py`.

## Rights

Original geometry, motion and colours made by the scripts here for Logan's World. No third-party models, textures, fonts or reference images.

# Beat the tree

Issue #82, item 2. Three team hits beat the tree. It gives up, gives the golden pickaxe away, waves goodbye and goes into the ground.

[Low view](low.webp) · [High view](high.webp). In each: mid-fight, stagger, reward landed, rest, pickup, empty place.

## Two ways into the same fight

- **B** starts it at two marks. The road stays closed, as before.
- **In the meadow**, throw at the tree (F, L or pad X) from 5 m or nearer. It wakes, and the fight starts where the heroes stand. Walking past does not wake it, because everybody must pass it to reach the road. When both heroes are more than 9 m away, the tree calms down and has all its hearts again.

Enter puts everything back. M turns the sound off and on, and the browser remembers it.

## How it works

- `treeRound.ts` makes the caster, the counter and the duel together. Cast IDs start again at 1 in each round, so an old duel must never meet a new caster.
- `treeDuel.ts` is the bridge. Raw counter events go in. The tree state comes out, with the ticks at which pictures and sounds start. It has no browser code.
- The simulation decides at the tick on which the ball leaves the hand. The heart breaks when the ball arrives.
- While the tree is staggered the caster does not step. After 90 ticks the same cast goes on, so its spell still comes, at the old place.
- `defeatedTicks` in `tree-fight.json` is 200: the longest ball (54 ticks) plus the landing of the reward (145). Nobody can take the pickaxe in the air.
- `defeatView.ts` draws with the tree-defeat kit. `sounds.ts` plays the first-sounds kit. Both load when the first fight starts.
- After `gone` the trunk no longer blocks the way.
- The picture HUD shows the health of the tree as leaves. See [the HUD](../hud/README.md).

## Proposals: Logan or Rob says yes or no

1. Three hearts over the tree show its health. A lost heart is small, dark and cracked.
2. A throw wakes the tree in the meadow.
3. The tree calms down when both heroes walk away, and gets its hearts back.
4. After a hit, the spell of that cast still comes.
5. The pickaxe lands to the right of the tree, 2.6 m from it. One hero takes it for the whole party.
6. The tree waits as long as needed. It leaves 0.8 to 2.8 seconds after the pickup, or later if its defeat is not finished.
7. The place stays empty until Enter. The tree does not come back in a new role yet.

## Known limits

- In low view, and more in portrait, the light can be outside the picture when both heroes stand far to the left of the tree. An arrow at the edge belongs to the HUD kit.
- Players who use only controllers must press one key or tap one time to get sound.
- Not tested: how the sounds sound, a real graphics card, physical controllers, Safari, a phone, and how it feels to Logan.

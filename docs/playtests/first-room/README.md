# The first room

Issue #82, item 3. The blue stairs lead into the first room. There the party digs gold and breaks pillars.

[Low view](low.webp) · [High view](high.webp): arrival, a swing at the ore, the ore after three hits with the gold count, a broken pillar as cover. [Portrait](portrait.webp). [The hole after three hits, enlarged](hole.webp).

## Play it

Beat the tree, take the golden pickaxe, follow the road and go down the stairs. Or open `/?debug&pickaxe`, which gives the pickaxe at once.

E (P1), K (P2) or the top face button swings. Stand in front of the cube and look at it. Four hits break a cube. Throws (F, L, pad X) hurt pillars and not the ore. Enter puts everything back.

## How it works

- `route.ts`, `PLACE.room`: where the room is. `roomFloor.ts`: the walls, from the published layout of the room.
- `roomPlay.ts` is the bridge to `mining.ts`: presses and places go in, and voxels, cover and moments come out. It has no browser code.
- `roomView.ts` draws the room in its own scene with the lens of the entrance.
- Until the room has loaded, and if it cannot load, the old rail closes the landing.
- `roomSounds.json` is temporary. The gold count is part of [the picture HUD](../hud/README.md).

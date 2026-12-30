# From the meadow to the blue stairs

Issue #82, item 1. Walk past the tree on the right side and follow the pale road.

[Low view](low.webp) · [High view](high.webp)

## What is decided, and what is a proposal

Logan decided that the blue spiral is the dungeon and that its entrance goes down. **The world layout is not decided.** These are proposals:

- The entrance stands behind the meadow, to the right of the tree. One record holds this: `PLACE` in `apps/web/src/route.ts` (position, turn, and where the road joins). A unit test walks the route with another place and turn.
- The road is made from the kit's own stair slabs and kerbs.
- Night falls while the party walks. It follows the player who is farthest along, and it is complete before the threshold.
- The first step onto the road wakes the gate. It opens in 7.2 seconds and stays open until Enter. The curl blocks the way until then.
- The landing ends at a low stone rail with lamps. A panel says "The stairs go on down. More below soon!"

## How it works

- `route.ts` is pure math: where a step may end, the floor height, the zone and the night value. Positions are never rounded.
- The floor line, stair treads and widths come from the kit's `gate.js`. Heroes stand on the treads. The camera follows the even line.
- `routeView.ts` draws the kit in its own scene with a second camera and one shared depth buffer. The kit's shaders assume that the threshold is the world origin, so its scene stays there.
- The camera solver did not change. It already frames elevation. The game now gives it the floor line of the route.
- The meadow is drawn first. The entrance loads after the first picture. Until it is ready, or if it fails to load, the old meadow edge holds. The drills always keep the old edge and hide the entrance.
- Reduced motion: the gate dissolves instead of unrolling, and mist, stars and plants stand still. The light still changes, because it moves only when a player walks.

## What the kit should publish later

- Shaders that work when the kit is moved, or a stated rule that it needs its own scene.
- A daylight setting, so the game does not have to change the kit's lights and fog.
- `WALK` in its type file, and the end of the landing as a socket.

## Known limits

- High view on the stairs: the tunnel roof fills much of the picture. The kit cuts a dithered window, so both heroes stay visible. Free view near the landing can meet the same roof.
- The locked views look down, so the moon is above the picture. Free view shows it.
- A party that splits widely sees one sky. The player in the meadow gets night too.
- Some meadow scenery and distant trees that stood where the road and the entrance are now is hidden in free play.
- Not tested: a real graphics card, physical controllers, a phone, and how it feels to Logan.

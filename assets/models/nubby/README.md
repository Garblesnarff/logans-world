# Nubby, the imp who drops coins and punches enemies

Issues #106 and #129, from Logan's idea. Nubby is a friend. He is 0.96 m high, a little more than half of a hero.

![The whole story](captures/moving.webp)

## Proposals: Logan says yes or no

1. **Nubby is black, grey and green.** Logan said so. Which part has which colour is a proposal: black body, grey face, belly, ears and horns, green gloves, shoes and back nubs. The coin stays gold.
2. **His name is his shape:** two short nubs for horns, and small nubs down the back of his head.
3. **He carries his coin on the end of his tail.** To drop it he spins, and the coin flies off. A new coin grows at once.
4. **He lives in the gold ore of the first room.** The players meet him when they mine the ore for the first time: he falls out with the gold.
5. **He follows the party, not one hero.** He stays near the middle of the two heroes, so that no child loses him to the other one.
6. **He sits down while the heroes mine**, and he ducks and holds his head when he is scared. He never gets hurt.

Logan only said the name, the coins, the punches and the three colours. All the rest is a proposal.

## Before and now: Logan chooses

![Pink before, black, grey and green now](captures/colours.webp)

Only the colours are different. The shape, the 16 clips, the punch and all numbers are the same. His face is grey, because a dark mouth does not show on a black face. `python build_nubby.py --pink` makes the first look again.

## Three shapes

![Three shapes](captures/ideas.webp)

| Shape | For | Against |
|---|---|---|
| **1. Fists and coin tail** | The gloves say "punch", the tail says "coin", also from behind and from above | Wide for his size |
| 2. Coin sack | Clearly the one with the money | From behind he is only a sack. Nothing says "punch" |
| 3. Wings | A good outline from above | He looks as if he can fly, and the wings hide the gloves |

The colours, the face and the shading are newer than this picture, and than the review picture below. The light edge (#157) is newer than `colours.webp` and `coin.webp`.

## In the game

![Meadow, both cameras](captures/meadow.webp)
![First room with the slime, both cameras](captures/room.webp)

## The clips

![Clips](captures/clips.webp)

| Clip | Ticks at 60 Hz | Loop | Cues |
|---|---|---|---|
| Idle | 120 | yes | |
| Walk, 3 m/s at rate 1 | 24 | yes | stepL 0, stepR 12 |
| Run, 6 m/s at rate 1 | 16 | yes | stepL 0, stepR 8 |
| Punch | 38 | then Idle | ready 13, **hit 16**, recover 21 |
| Drop | 48 | then Idle | jump 9, **coin 24**, land 29, newCoin 38 |
| Cheer | 50 | yes | jump 0, land 22, jump2 23, land2 45 |
| Scared | 48 | yes | |
| Sit | 120 | yes | |

Reduced motion has the same ticks and the same cues, with small movements: no spin, no shaking, and the coin slides to its place.

![Reduced motion](captures/reduced-motion.webp)

## After the review (#114)

![Before and after](captures/review-114.webp)

- The coin of the tail is gone on tick 24, the tick on which the thrown coin appears.
- "Scared": he ducks, holds his head, and his teeth chatter.

## The coin

![The coin](captures/coin.webp)

It has the three gold tones and the brown pickaxe of the gold picture in the HUD kit (issue #105): base `#ffcc46`, edge `#e69a2e`, shine `#ffee7c`. They are the tones of the ore on the screen. It gives its own light, so it is gold in the dark room too. It touches the floor 30 ticks after its cue and lies still after 62. There is a pool of 24 coins. When it is full, the oldest coin makes room.

## In the dark room (#157)

![Without and with his light edge, both cameras](captures/dark-room.webp)
![Portrait](captures/dark-room-portrait.webp)

**Proposal: a pale green-grey light edge** round his outline. He stays black, grey and green. The edge is a part of his own material, so he needs no light and no second draw. On the dark floor the middle contrast of his outline from the high camera is **3.1 to 1** now, and it was 1.6 to 1. The patch `lightEdge` in the view gives 3.2.

**What the director must change in the view** (`apps/web/src/nubbyView.ts`):

1. Remove `lightEdge` and `skins.forEach(lightEdge)`. Until then the patch takes the place of the edge of the kit, so nothing breaks and nothing is double.
2. **Render order and depth.** The kit expects the normal depth of the world: draw `root` in the same pass as the scenery, on layer 0, with no `clearDepth()` between them. All materials test the depth. He and the coins write it; the shadows do not, and they have `renderOrder` -1. Every other `renderOrder` is 0. Today the view puts all of it on layer 1, after `clearDepth()`, so he and the coins show through pillars and walls. In a test in the first room, with layer 0 a pillar hides him correctly, and in the open he has the same pixels from the high camera. The price: behind a wall he is not to see. If he must always show, keep layer 1, and add `room.cover` so that the rubble hides his feet.
3. **One load: no change is necessary.** `createNubby` loads `nubby.glb` and `coin.glb` one time for each `GLTFLoader` class. All kits on the page share them: the one in his basket and the one with the coin pool. Each kit has its own materials and pools. The last `dispose()` frees the shared parts.

## Use

```js
import { createNubby, facts } from ".../assets/models/nubby/nubby.js";
const nubby = await createNubby(THREE, GLTFLoader, { ground: (x, z) => 0, reducedMotion });
scene.add(nubby.root);

nubby.place(0, { x, z, yaw });                          // yaw 0 looks along -Z
nubby.play(0, "Walk", { tick, rate: speed / 3 });       // the feet do not slide
nubby.play(0, "Punch", { tick });                       // the fist is out on tick + facts.cues.Punch.hit
const coin = nubby.play(0, "Drop", { tick, to: { x, z } });
nubby.take(coin, { tick, to: { x, y: 1, z } });         // flies to the hero in facts.coin.fly ticks
nubby.coin({ tick, from, to });                         // a coin without Nubby, for example from the ore

nubby.view(camera); nubby.sample(tick);                 // each frame
```

- The kit has no clock, no random number and no game state. The same calls and the same tick give the same picture.
- **The drawing decides nothing.** The game decides if a punch hits, what it does, who gets a coin and how much gold it is.
- `nubby.json` has the bounds, the punch reach (1.06 m from his middle to the middle of the glove front, 0.54 m high; the outermost corner of the round glove is at 1.11 m), the cues and the coin numbers. The collision radius of 0.34 m is a proposal.

## Cost

| | Draw calls, with shadows | Triangles, with shadows |
|---|---|---|
| Idle | 13 | 2,152 |
| Punch with stars | 14 | 2,646 |
| Drop with one coin | 14 | 2,406 |
| Idle and 24 coins | 14 | 7,696 |

`nubby.glb` is 448 KB and `coin.glb` is 22 KB.

## Make and check

```sh
python build_nubby.py                 # needs bpy: writes nubby.glb, coin.glb and nubby.json
node preview/check.mjs                # numbers, pictures, both cameras, production build
node preview/capture.mjs RAW && python preview/captures.py RAW
```

`preview/index.html` plays the story and each clip. `../../environments/first-room/preview/server.mjs` serves it. `ideas.webp`, `coin.webp` and `colours.webp` were put together by hand from the same scenes.

## Not tested

- Logan has not seen Nubby in these colours. Only Logan can say "that is Nubby".
- No real phone or tablet, and no sound.
- In the high camera his face is small. The colours and the gloves carry him there, not the smile.
- When he punches away from the camera, his body hides a part of the fist. The stars still show.

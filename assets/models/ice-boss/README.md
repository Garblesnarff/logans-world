# The ice boss

A proud ice top that skates on one blade, 4.2 m high, in pixelated 3D. It has 14 clips, ice that spreads over the floor, a twirl that spins a hero, and a funny defeat. With it come a small ground patch for previews, and new clips for both heroes: slide, spun and dizzy. It is art only: no game wiring.

![moving preview](captures/moving.webp)

## Logan must say yes or no

**Logan decided:** there is an ice boss. It makes the floor icy and may spin the players. It fights together with the other two bosses, and the tree heals it. Water with lava beats it too. **Rob decided:** each boss has its own dungeon behind a portal.

Everything in this table is a **proposal**:

| | Question | Proposal in these files |
|---|---|---|
| 1 | **What is its name?** | **Spinsicle**, **King Brrr** or **Slippy Whirl**. Logan can choose one, or say no to all three. No file or code uses a name: it is `ice-boss` everywhere |
| 2 | What is it? | 1, a spinning top of ice with a crown, a red scarf and red mittens. The other two: 2, a long sledge beast. 3, a wide block giant. See `captures/three-ideas.webp` |
| 3 | How big is it? | 4.2 m, 2.4 heroes, as high as the dragon. Much bigger, and the high camera cuts off its crown |
| 4 | How does it move? | It glides on one blade and never walks. The dragon stomps |
| 5 | How does it make ice? | It grows a big crystal over its head, jumps, and breaks it on the floor. The ice is a circle of 3.4 m. It stays 8 seconds and melts in 2 |
| 6 | How does it spin a hero? | A hero who stands too near is caught, goes round with it two times in less than a second, and is let go. Then both are dizzy. It is a carnival ride, not an injury |
| 7 | What else can it do? | It slides across its own ice, 7 m in a line |
| 8 | What does ice do beside lava? | It melts there. The edge glows orange beside lava and purple beside the mixture |
| 9 | What is its character? | Proud of its crown and its twirl. A rival, not a monster |
| 10 | How does it lose? | It runs out of speed like a top, falls on its side, and the crown slips over its eyes. Then it laughs and waves. It can come back |
| 11 | What does it do when it comes back in a new role? | Idea only, not built: it freezes water, so that the heroes can cross it |

## Ask Logan: show this, say this

Open the picture, say the words, and write down his own words. Each answer can be no.

| | Show | Say |
|---|---|---|
| 1 | `captures/moving.webp` | "What is its name? Is it Spinsicle, King Brrr or Slippy Whirl? Or do you have a better name?" |
| 2 | `captures/three-ideas.webp` | "Here are three ice bosses. Which one do you want?" |
| 3 | `captures/scale.webp` | "Here it is beside the tree and the dragon. Is it big enough?" |
| 4 | `captures/moving.webp` | "How does it move? Do you like that?" |
| 5 | `captures/lose.webp`, "Freeze: the crystal breaks" | "It breaks a big crystal, and the floor is ice. Is that how you want it?" |
| 6 | `captures/spun.webp` | "It spins you round two times, and then you are both dizzy. Is that fun, or too much?" |
| 7 | `captures/tells.webp`, the right column | "Here it gets ready to slide at you. Do you want it to do that?" |
| 8 | `captures/ice.webp`, the pictures beside the lava | "What happens to the ice beside the lava?" Then: "Here it melts. Is that right?" |
| 9 | `captures/faces.webp` | "Is it funny, or is it scary? What is this face?" Point at Dizzy |
| 10 | `captures/faces.webp`, "Beaten: the crown slips" | "You win! It falls over, and its crown slips over its eyes. Do you like that?" |
| 11 | `captures/faces.webp`, "Beaten: it waves" | "You beat it. What happens then?" Then: "If it comes back, what can it do?" Wait, and give no example |

## Pictures

| | |
|---|---|
| Three shapes and the dragon, in plain black and in both game cameras, each with a hero | `captures/three-ideas.webp` |
| It between the tree and the dragon, with both heroes: front, side and back. Portrait | `captures/scale.webp`, `captures/portrait.webp` |
| The three warnings at their ticks, also from behind | `captures/tells.webp` |
| The ice on the floor: it spreads, stays and melts. Its edge beside lava and the mixture | `captures/ice.webp` |
| The hero who is spun, and the two dizzy ones | `captures/spun.webp` |
| The ground patch for previews | `captures/ground.webp` |
| The new clips of both heroes, near | `captures/heroes.webp` |
| Stuck in the mixture, the defeat, the hearts of the tree | `captures/lose.webp` |
| Its faces, also when it is beaten. All clips, and all clips with reduced motion | `captures/faces.webp`, `captures/clips.webp`, `captures/reduced-motion.webp` |

To see it move, start `node assets/environments/first-room/preview/server.mjs`, open the printed address and replace `environments/first-room` with `models/ice-boss`. Press **Story**.

## Eyes that read (#157)

![Surprised and dizzy: near, both cameras, portrait](captures/eyes.webp)

**Proposals.** The surprised eyes (stuck, hurt, end of Freeze) have a dark line round them and a small pupil. Before, they were white on pale skin. The dizzy face is the same picture, 1.28 times as large, so the spirals stand out over the edge of the head. This costs no draw call.

**What the director must change in the view:** nothing.

## Use

```js
const boss = await createIceBoss(THREE, GLTFLoader, { reducedMotion, ground: (x, z) => 0 });
const floor = await createIceFloor(THREE, GLTFLoader, { reducedMotion });
scene.add(boss.root, floor.root);                 // both stay at 0, 0, 0
boss.place({ x: 0, z: -3, yaw: Math.PI });        // each frame while it moves. yaw 0 looks along -Z
boss.play("Freeze", { tick });                    // Glide: rate = speed / 2.5
floor.freeze({ tick: tick + 60, x: 0, z: -3 });   // the game starts the ice when the crystal breaks
floor.holes(holes);                               // oval places of lava and mixture: there is no ice
onIce(floor.read(), hero.x, hero.z, tick, holes); // for the rules. It needs no picture
holdAt(k, { angle, reducedMotion });              // where a caught hero is, k ticks after the start of Twirl
boss.heal({ tick, from });                        // returns the tick for play("Healed")
boss.daze({ tick, x, z });                        // stars over the hero who was spun
boss.view(camera); floor.view(camera);            // then sample(tick) on both
boss.clear(); boss.dispose();
```

All numbers are in `ice-boss.json`: size, clips, cues, attacks, ice, sockets and the mixture. Ticks are 60 in a second. The types are in the `.d.ts` files.

- **Before its first clip it is not to see.** This is intended: play `Return` or `Idle` when it must be there. You can schedule clips ahead, in the order of their ticks, and they stay. The kit keeps the newest 256 calls, and the oldest go. `play("Glide", ...)` on each tick is allowed: it adds a call only when its `rate` changes. 256 is more than 4 seconds of a speed that changes on each tick, so do not schedule more clips ahead than that. A call removes the clips that start later than its tick.
- **Who is hit is a game decision.** The JSON gives the circle or the lane of each attack and the ticks of its tell and its strike. The picture has the same shape.
- **Freeze**: circle of 3.4 m, tell 0 to 60, strike 60 to 90. **Twirl**: circle of 3 m, tell 0 to 48, strike 48 to 66, the hero is held from 66 to 112. **Slide**: lane of 7 by 3.4 m, tell 0 to 44, strike 44 to 74.
- The game moves the boss. `slideAt(k)` and `turnAt(k)` tell how far. For a shorter slide give `metres` to `play` too.
- The hold is for two heroes at one time: give `holdAt` the angle at which each was caught.
- The ice keeps at most 4 patches. A fifth takes the place of one that has melted, or of the oldest. Give `y` to `freeze` on a high floor.
- After `Twirl`, throw the hero 2.5 m away in 30 ticks, then play `IceDizzy`.
- The sockets `chest`, `head` and `nose`, and the hearts, are the same as for the dragon.
- In the mixture play `Stuck`. `Hurt` and `Healed` then go back to `Stuck`. The mixture stays until `Exit`, or until the game plays a clip in which it is free.
- With reduced motion it does not spin, the hero is lifted but not turned, and a full ring of snowflakes shows the circle.

### What the rules must provide

| | The rules decide | The kit gives |
|---|---|---|
| The boss | Its position and yaw on each tick, and which clip starts when | `place`, `play`, `slideAt`, `turnAt` |
| The heroes | Who is hit, who is caught and at which angle, who slides on the ice and how | Shapes and ticks in `attacks`, `onIce`, `holdAt`, the hero clips |
| The ice | The list of patches: tick, x, z, y. **At most four at one time**. The rules must use the same limit, or the picture and the rules differ | `freeze`, `melt`, `iceAt`, `read` |
| The holes | The list of lava and mixture places, and the tick on which lava becomes mixture | `floor.holes(list)` draws the edge of that list |
| The throw | Where a hero goes after the spin, and that a wall or lava stops the way | 2.5 m in 30 ticks is a proposal |
| The mixture | That the boss is caught in it, for how long, and how it comes out | `Stuck`, `Exit` |
| The heal | When the tree heals, how much, and what stops it | `heal`, `Healed` |
| The defeat | When it has lost, and if it comes back | `Defeat`, `Beaten`, `Return` |

- **The rules own the holes, not the kit.** `grotto.holes()` is only for previews. It says `mixed` as soon as `mix()` is called, but the picture of the mixture needs more ticks to cover the lava. In the game, give the list of the rules to both `onIce` and `floor.holes`.
- **Little time to walk out.** A hero walks 4 m in a second. From the centre of the circle, with no time to react:

| | The way out | The hero walks in the tell | To spare |
|---|---|---|---|
| Twirl | 3.0 m | 3.2 m in 48 ticks | 3 ticks |
| Freeze | 3.4 m | 4.0 m in 60 ticks | 9 ticks |

  A child needs more than that. The rules can start an attack only when the hero is not near the centre, let a dodge get out, or wait longer before the strike. This needs a play test.
- **The catch is a jump.** At tick 66 `holdAt` puts a caught hero on a circle of 2.3 m, wherever they stood. The rules can move the hero there between ticks 48 and 66, so that the camera and the picture do not jump.

**The heroes.** `../adventurers/player-1-ice.glb` and `player-2-ice.glb` hold only three clips each, for the skeleton of the heroes that are there already: `IceSlide` (loop, 48 ticks), `IceSpun` (loop, 32) and `IceDizzy` (60, ends in `Idle`). `../adventurers/ice.json` has the numbers. Load them and give the clips to the mixer of the hero. No old file of the heroes is changed.

**The ground patch.** `createGrotto` gives floor, ice blocks, a lava crack and a spring with water. It is for previews. It does not decide the plan of a dungeon.

## Numbers

| | |
|---|---|
| Files | boss 768 KB, effects 50 KB, ground patch 300 KB, hero clips 38 KB each |
| The boss adds, with its shadow | 27 draw calls and 17,720 triangles. In an attack at most 36 and 24,320 |
| The ice adds | 5 draw calls and 4,826 triangles for one patch |
| The ground patch adds | 16 draw calls and 53,772 triangles |
| Frame time at 640 x 360, without a graphics card | 14.0 ms with the heroes and the tree only, 29.1 with the ground patch, 31.4 with the boss, 32.9 in the twirl, 34.7 in the twirl on ice |
| Pixels that a warning changes at 640 x 360 | 9,461 or more, in both cameras, from the front, the side and behind |
| A caught hero in the picture | hidden behind the boss for about 8 of the 46 ticks, in both cameras |
| Size in the picture at 640 x 360, heroes 4.6 m away | 127 pixels high in the low camera, 97 in the high camera |

## Make it again

Blender 5.3.1 as the Python module `bpy`, with `numpy` and `Pillow`. Run `python build_ice_boss.py` here and `python build_ice.py` in `../adventurers`. Then `node preview/capture.mjs RAW`, `python preview/captures.py RAW`, `node preview/check.mjs` and `python check_ice.py` in `../adventurers`.

## Not tested

- Logan has not seen it. Nobody knows yet if a five-year-old says "ice", finds it funny, or understands the twirl.
- It was not played. The tells give a walking hero a little time to get out from the middle, by calculation only.
- It was not tested on a phone, on a television, or with a graphics card. The heroes' clips were not tested in the game.
- There is no sound.

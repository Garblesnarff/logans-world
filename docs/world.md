# The world of Logan's World

This file says what the world is, who decided each part, and what is still open. Read it before you design a place, a creature or a rule. If a task conflicts with a line marked **Logan**, the task is wrong.

Sources: the drive-home interview of 28 December 2026, Logan's map and his video walkthrough, and Rob's decisions in the director chat. The family photo, the map photo and the video stay out of this repo.

## Who decides

- **Logan** (age 5) is the creative director. His words win.
- **Rob** makes product decisions and fills the gaps that Logan has not filled.
- **Proposal** means a worker or the director invented it. Logan or Rob can say no. Keep each proposal cheap to change.
- **Weak** means the interviewer guessed and Logan only said "yeah", or the audio was unclear. Do not build on it.

## The map (Logan, from his drawing and video)

| On the drawing | Logan's meaning |
|---|---|
| Orange enclosure | The base, with the whole area around it |
| Pale winding path with yellow dashes | The road |
| Decorated trees | Trees |
| Two little figures | Dogs |
| Wavy blue area with fish | Fish, in what looks like a lake |
| Large blue curl | The dungeon |
| Outer end of the curl | The dungeon entrance. It goes DOWN |
| Black background | The night sky |
| Crescent | The moon |

Not decided by Logan: where the adventure begins on the map, the route between the places, how big anything is, and what the three figures and the triangle shape inside the orange area are.

## Home (Logan)

- A **hut** is the place to return to between adventures. The party retreats there to heal.
- Countless colourful **moths** flutter inside as pets. They have no job. There are too many to count.
- **Nubby** is an imp. He is **black, grey and green**. He drops coins and punches enemies. Logan described two imps, maybe both called Nubby, a charge, and protection for everyone.
- Logan described collecting 12 wood, selling or trading, gold, and a **shiny gold pickaxe that can mine whatever you want**. The one with the pickaxe is the rich leader and **decides where we go**.

Open: what the outside of the hut looks like, who lives there, how the trade works, whether both imps live at the hut.

## The bosses (Logan)

- **Three bosses fight together:** a dragon, a tree and an ice boss.
- **Tree:** green with grey, yellow and reddish leaves. In the first fight it heals the others until it is beaten. Then the two that are left work together.
- **Dragon:** big, with lava around it. Lava does six damage when a player jumps in. There is a dragon on Mars. "I would start off with the dragons outside."
- **Ice boss:** makes the floor icy and may spin the players. Its name is open.
- **How to beat a boss:** mix a little water with lava, put it around the boss, and get the boss to walk into the mixture. Logan said this for the tree, and that the same trick works on the ice boss.
- **After the fight** a secret door leads to a big dungeon with **three layers**, stairs and **returning bosses**.
- **The tree returns** as a fighter: "He just actually fights." It shoots earth magic and red, blue, grey, purple and pink spells. If everyone runs around the tree, it loses track of where to shoot. Logan wants to get behind it while Daddy shoots.

## The secret slime (Logan)

A slime, maybe called "Squishheart", stands in a hidden **green** area. A hit on its **red side** makes it explode. Its **green side** is safe to hit. It gives **silver**.

## Rob's decisions

- Browser first, two players, pixelated 3D (Logan chose the pixelated look).
- A roguelite loop: go out, fight, come home, go again.
- 1 mm voxels and scenery that breaks.
- **30 December 2026: the dungeon entrance is a room with portals. A portal takes the party to the dungeon of one boss.**
- **31 December 2026: for now the portals work without the golden pickaxe.** Then hero 1 leads. When a hero holds the pickaxe, that hero leads. This can change when the world grows, so the rules keep both cases.

## Proposals in the build (Logan or Rob can say no)

Nubby, as wired on 31 December 2026:

- He starts in his basket at the hut. He leaves it when all heroes are 9 m away. He does not go back to bed by himself.
- He follows the party. At a portal he waits on the mat.
- He punches an enemy that is near. He does not walk to enemies by himself.
- His punch on the tree only shakes it. Only the team shot hurts the tree.
- His punch on the secret slime is always a safe hit.
- He is afraid of the tree's ring just before the spell flies. He is never hurt.
- He sits while a hero mines.

## How the portal room fits Logan's words (director's reading, a proposal)

1. The party walks the road to the blue curl and goes down the stairs. That exists.
2. At the bottom is the **portal room**. That is the room we have, with portals added.
3. Each portal leads to one boss's own place: the tree's, the dragon's (Mars), the ice boss's. There the party learns that boss alone.
4. The **leader with the golden pickaxe chooses the portal**. That is Logan's rule that the leader decides where we go.
5. When the party has met all three, the three fight **together**, with the tree healing the others. That is Logan's raid.
6. After that fight, the **secret door** in the portal room opens to the three-layer dungeon, where the bosses return in new roles.
7. The party goes home to the hut between trips.

One tension to put to Logan: he said three bosses together. Steps 3 and 5 keep that, but step 3 adds fights that he did not describe.

## Where the build differs from Logan's words today

| In the game | Logan said | Action |
|---|---|---|
| Windfall Meadow | Not on his map. It is a test arena | Replace with his map |
| The tree is beaten by three team shots | The first tree heals others and is beaten with the water and lava mixture. The shooting tree is the one that returns | Keep the present fight for the returning tree. Build the mixture fight |
| The slime hides in bushes on the left of the meadow | A hidden green area. He did not say where | A proposal. Move it with his map: `HIDEOUT` in `apps/web/src/slimePlay.ts` |
| The pickaxe is a reward from the tree | It comes from wood, trade and gold | Open. Ask Logan |

## Open questions for Logan, in order

1. "Show me where we begin."
2. What are the three figures and the triangle in the orange area? Is the triangle the hut?
3. What does the hut look like outside?
4. What happens if you pick the imp? What happens if you pick the blood elf?
5. The ice boss's name.
6. How do we get the water and the lava?
7. Yes or no on the proposals in the README of each art kit.

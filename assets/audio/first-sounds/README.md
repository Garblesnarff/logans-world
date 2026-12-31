# First sounds

52 sounds for the tree's defeat, its goodbye and return, the secret slime, the reward (#102), the golden pickaxe and the first room (#122). They only play: the game decides everything.

Hear them: `node assets/environments/first-room/preview/server.mjs`, then open the printed address with `assets/audio/first-sounds/preview/index.html` at the end in place of the room. A phone works too.

## Use

```js
const sounds = await createFirstSounds();             // loads the files; no AudioContext yet
button.addEventListener("click", () => sounds.unlock()); // the first tap of a player starts the audio
sounds.start("defeat", { id: event.id, tick: event.tick }); // one act, one event ID
sounds.sample(tick);                                  // each frame: plays each cue one time
```

- **Acts:** `defeat`, `pickup`, `leave`, `return` go with the tree-defeat kit (#92). `Hidden`, `Wake`, `Hop`, `Turn`, `SafeHit`, `RedHit` have the names of the slime's clips (#93). `RedHit` contains the pop: do not start a sound for `Explode`.
- **The pickaxe:** `swing` starts on the press of the button. `ore`, `stone`, `miss`, `gold` and `bonus` start on the strike, tick 18 of the swing. `bonus` holds the break of the cube and the gold bonus.
- **The room:** `collapse` starts when a pillar breaks. `step-1` and `step-2` are one step of player 1 and player 2: call them each time a foot comes down. `arrive` is for the first step on the floor at the foot of the stairs. `room` is the quiet tone: start it one time, end it with `stop(id)`.
- **A cue can have some sounds.** They take turns, so the same coin never comes two times in a row.
- **`id`** is the ID of the event in the simulation. The same ID never sounds twice, also when a snapshot sends it again. For two slimes, use an ID for each event, not for each slime.
- **`stop(id)`** ends an act with a fade of 30 ms, for example `Hidden` when the slime wakes. `clear()` is for a new round. `dispose()` frees everything.
- **`gain` and `pan`** of `start()`: the game can make a far event quiet or put it left or right.
- **`volume(group, value)`:** `voice`, `effect` and `music`. Music is only the short figures for the reward and the wins.
- **`output`:** give the effects channel of the game when it has one. Then the game owns the AudioContext, and it must wake it itself.
- A cue that is more than 12 ticks late is left out, so that a tab that slept does not play everything at once. At most 16 sounds play together, and at most 3 of one kind.
- `sounds.json` holds the ticks, the lengths and the groups. A sound never stands alone: each cue has a picture in the animation, so the game also works without sound.

## The sounds

| Tree and reward | Slime |
| --- | --- |
| `tree-bonk` the last hit: hollow wood, then a dizzy whistle | `slime-peek`, `slime-shut` the stone moves: the hint for the secret |
| `tree-ahh`, `tree-choo` the big sneeze, with the leaves | `slime-rattle`, `slime-out`, `slime-land`, `slime-crumble` it wakes |
| `tree-gasp`, `tree-flag`, `tree-chuckle` bald, flag, shy laugh | `slime-hop`, `slime-turn` it moves |
| `reward-land`, `reward-take` the golden pickaxe | `slime-bounce`, `slime-laugh` the green side: no harm, and it laughs |
| `tree-bye`, `tree-drill`, `tree-flower` it goes | `slime-eep`, `slime-swell`, `slime-pop`, `slime-drops`, `slime-win` the red side |
| `tree-burst`, `tree-land`, `tree-tada` it comes back | |

| Pickaxe and gold | First room |
| --- | --- |
| `pick-swing` a whoosh, loudest on the strike | `room-crack`, `room-fall` the pillar breaks, and its stone lands on tick 20 |
| `pick-ore-1` to `-3` bright, with a ring | `room-boot-1` to `-3` steps of player 1: heavy boots |
| `pick-stone-1`, `-2` dull, no ring | `room-shoe-1` to `-3` steps of player 2: light shoes |
| `pick-miss` a soft puff of air | `room-arrive` three quiet notes that ask a question |
| `pick-break` the cube bursts, `gold-bonus` the win | `room-tone` soft air and six drips, 12 seconds, no seam |
| `gold-1` to `-4` one small coin, four notes that climb | |

**Ten gold hits.** The coin is the quietest sound of the pickaxe (-25 dB, 8 dB below the hit), it is short, and its four notes climb. Four hits break a cube, so the fourth note leads into the bonus.

![The sound board](captures/board.webp)

## Make them again

`python source/build.py` (numpy and ffmpeg) makes all files and the numbers in `sounds.json`. `source/music.py` makes the musical figures from sine waves. `source/takes/` holds the recordings, and `source/takes.json` names the generation and the words for each one.

**Origin:** the recordings come from ElevenLabs sound effects, made for this game. No recording of a real person is in here. The terms of that service apply to them. The music and the whistle are our own code.

## Checks

`node preview/check.mjs` (all parts together, about 15 seconds): files and cues, start time and peaks of each sound, the rules above, the page, and a production build. `MODELS=<folder>` compares the ticks with `defeat.json` and `slime.json` when these kits are not on the branch.

Results in headless Chromium:

- Every sound starts 7.6 to 15.1 ms after its cue. One frame is 16.7 ms.
- Pickaxe and room: 21 groups of four sounds at one time, over the room tone. The loudest peak is 0.90. Ten gold hits as fast as the rules allow: 0.63.
- The room tone has no seam: one period later the samples are the same.
- The whoosh is loudest on tick 17.9. The strike is on tick 18 in `pickaxe.json` and in `mining.json`.
- No clipping. The loudest single sound has a peak of 0.69. Two explosions, a sneeze and a reward at one time reach 0.89, and 160 red hits in 40 ticks reach 0.94.
- All files together are 545 KB. The 23 sounds of #122 are 201 KB of that, and the room tone alone is 72 KB.
- A blind listener, the YAMNet sound classifier, heard only the files. It said: `tree-choo` sneeze 0.96, `tree-flower` plop 0.92, `slime-land` plop 0.80, `slime-laugh` laughter 0.67, `reward-take` glockenspiel 0.59, `slime-pop` plop 0.50, `tree-ahh` gasp 0.50. It rejected the first sneeze (cow), the first pop (gunshot) and the first stone rattle (glass), so these were made again.
- For #122 it said: `pick-ore-1` to `-3` clink 0.67 to 0.74 and glass 0.80 to 0.92, `gold-1` to `-4` clink 0.59 to 0.85, `pick-break` crack 0.41, `room-crack` breaking 0.59, `room-fall` breaking 0.41, `room-arrive` music 0.67. It heard glass in the hit on ore, so the ring of a metal bar was added. It gave no clear name to the steps, the hits on stone, the miss and the room tone.
- It gave no clear name to `slime-bounce`, `slime-turn`, `slime-swell`, `tree-drill`, `tree-flag` and `tree-bonk`.

To hear a full story, press a story button on the page above. It plays the sounds with the times of the animations. The films with sound are not in the repository, because it does not keep MP4 files.

## Not tested

- Nobody has judged these sounds by ear yet. A program cannot tell if a sneeze is funny.
- Safari and a real phone. The kit measures the silence that a decoder can put before an MP3 and skips it, but only Chromium proved it.
- The game plays `swing`, `ore`, `stone`, `gold`, `bonus` and `collapse`. It does not call `miss`, `step-1`, `step-2`, `arrive` and `room` yet. That is a later issue.

## For Logan to say yes or no

1. The tree laughs a little when it gives up.
2. The slime laughs when a ball hits its green side.
3. The coins climb in four notes, and the fourth leads into the bonus.
4. The foot of the stairs has a short figure of three notes.

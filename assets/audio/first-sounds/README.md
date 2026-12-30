# First sounds

29 sounds for the tree's defeat, its goodbye and return, the secret slime, and the golden pickaxe (#102). They only play: the game decides everything.

Hear them: `node assets/environments/first-room/preview/server.mjs`, then open the printed address with `assets/audio/first-sounds/preview/index.html` at the end in place of the room. A phone works too.

## Use

```js
const sounds = await createFirstSounds();             // loads the files; no AudioContext yet
button.addEventListener("click", () => sounds.unlock()); // the first tap of a player starts the audio
sounds.start("defeat", { id: event.id, tick: event.tick }); // one act, one event ID
sounds.sample(tick);                                  // each frame: plays each cue one time
```

- **Acts:** `defeat`, `pickup`, `leave`, `return` go with the tree-defeat kit (#92). `Hidden`, `Wake`, `Hop`, `Turn`, `SafeHit`, `RedHit` have the names of the slime's clips (#93). `RedHit` contains the pop: do not start a sound for `Explode`.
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

## Make them again

`python source/build.py` (numpy and ffmpeg) makes all files and the numbers in `sounds.json`. `source/music.py` makes the musical figures from sine waves. `source/takes/` holds the recordings, and `source/takes.json` names the generation and the words for each one.

**Origin:** the recordings come from ElevenLabs sound effects, made for this game. No recording of a real person is in here. The terms of that service apply to them. The music and the whistle are our own code.

## Checks

`node preview/check.mjs` (all parts together, about 15 seconds): files and cues, start time and peaks of each sound, the rules above, the page, and a production build. `MODELS=<folder>` compares the ticks with `defeat.json` and `slime.json` when these kits are not on the branch.

Results in headless Chromium:

- Every sound starts 7.6 to 13.7 ms after its cue. One frame is 16.7 ms.
- No clipping. The loudest single sound has a peak of 0.69. Two explosions, a sneeze and a reward at one time reach 0.89, and 160 red hits in 40 ticks reach 0.94.
- All files together are 344 KB.
- A blind listener, the YAMNet sound classifier, heard only the files. It said: `tree-choo` sneeze 0.96, `tree-flower` plop 0.92, `slime-land` plop 0.80, `slime-laugh` laughter 0.67, `reward-take` glockenspiel 0.59, `slime-pop` plop 0.50, `tree-ahh` gasp 0.50. It rejected the first sneeze (cow), the first pop (gunshot) and the first stone rattle (glass), so these were made again.
- It gave no clear name to `slime-bounce`, `slime-turn`, `slime-swell`, `tree-drill`, `tree-flag` and `tree-bonk`.

To hear a full story, press a green button on the page above. It plays the sounds with the times of the animations. The films with sound are not in the repository, because it does not keep MP4 files.

## Not tested

- Nobody has judged these sounds by ear yet. A program cannot tell if a sneeze is funny.
- Safari and a real phone. The kit measures the silence that a decoder can put before an MP3 and skips it, but only Chromium proved it.
- The game does not play them yet. That is a later issue.

## For Logan to say yes or no

1. The tree laughs a little when it gives up.
2. The slime laughs when a ball hits its green side.

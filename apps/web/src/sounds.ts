/**
 * Plays the first-sounds kit from the moments of the simulation.
 * It only listens: nothing in the game waits for a sound.
 * No AudioContext exists before a key press or a tap, or while muted.
 */
import type {
  Act,
  FirstSounds,
} from "../../../assets/audio/first-sounds/first-sounds.js";
import borrowed from "./roomSounds.json";

const { note: _, ...roomActs } = borrowed;
/** One thing that happened in the simulation. The id never repeats in a round. */
type Moment = {
  act: Act | keyof typeof roomActs;
  id: string;
  tick: number;
  /** The id of an earlier moment that ends here, with the sounds that it still has. */
  stop?: string;
};

const KEY = "logans-world:muted";
// Storage can be closed in a private window. The game then starts with sound.
function remembered() {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function sounds() {
  let kit: FirstSounds | null = null,
    loading = false,
    muted = remembered();
  /** How many moments of each list have started. */
  let started = new WeakMap<readonly Moment[], number>();
  const fired: { tick: number; sound: string }[] = [];
  function level() {
    for (const group of ["voice", "effect", "music"] as const)
      kit?.volume(group, muted ? 0 : 1);
  }
  window.addEventListener("pagehide", (e) => {
    if (!e.persisted) void kit?.dispose();
  });
  return {
    get muted() {
      return muted;
    },
    /** Gets the files. This makes no AudioContext. */
    load() {
      if (loading) return;
      loading = true;
      import("../../../assets/audio/first-sounds/first-sounds.js")
        .then((m) => m.createFirstSounds())
        .then((made) => {
          Object.assign(made.facts.acts, roomActs);
          kit = made;
          level();
        })
        .catch((e) => console.warn("Sounds unavailable", e));
    },
    /** Call it in a key press or a tap. */
    unlock() {
      if (!muted)
        kit?.unlock().catch((e) => console.warn("Sounds stay off", e));
    },
    toggle() {
      muted = !muted;
      level();
      try {
        localStorage.setItem(KEY, muted ? "1" : "0");
      } catch {
        // Not remembered. The key still works.
      }
    },
    /** One simulation tick. lists: the moments of each part, oldest first. */
    step(tick: number, ...lists: (readonly Moment[])[]) {
      if (!kit) return;
      for (const moments of lists) {
        for (let i = started.get(moments) ?? 0; i < moments.length; i++) {
          const { act, id, tick: at, stop } = moments[i];
          if (stop) kit.stop(stop);
          kit.start(act as Act, { id, tick: at });
        }
        started.set(moments, moments.length);
      }
      for (const sound of kit.sample(tick)) fired.push({ tick, sound });
    },
    clear() {
      kit?.clear();
      started = new WeakMap();
      fired.length = 0;
    },
    debug: () => ({
      ready: !!kit,
      muted,
      state: kit?.read().state ?? "locked",
      fired,
    }),
  };
}

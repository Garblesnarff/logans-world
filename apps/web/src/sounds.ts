/**
 * Plays the first-sounds kit from the moments of the simulation.
 * It only listens: nothing in the game waits for a sound.
 * No AudioContext exists before a key press or a tap, or while muted.
 */
import type { FirstSounds } from "../../../assets/audio/first-sounds/first-sounds.js";
import type { Moment } from "./treeDuel";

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
    muted = remembered(),
    started = 0;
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
    /** One simulation tick. moments: all of this round, oldest first. */
    step(tick: number, moments: readonly Moment[]) {
      if (!kit) return;
      for (; started < moments.length; started++) {
        const { act, id, tick: at } = moments[started];
        kit.start(act, { id, tick: at });
      }
      for (const sound of kit.sample(tick)) fired.push({ tick, sound });
    },
    clear() {
      kit?.clear();
      started = fired.length = 0;
    },
    debug: () => ({
      ready: !!kit,
      muted,
      state: kit?.read().state ?? "locked",
      fired,
    }),
  };
}

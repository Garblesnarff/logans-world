/** Mounts the picture HUD of assets/ui/hud and feeds it. The rules are in hudState.ts. */
import * as T from "three";
import {
  createHud,
  type HudState,
  type Pulse,
} from "../../../assets/ui/hud/hud.js";

type Place = { x: number; y: number; z: number };
/** One short movement. A gain has the place in the world where the gold came from. */
export type Beat = { kind: Pulse; tick: number; amount?: number; at?: Place };

export function hudView(root: HTMLElement, reducedMotion: boolean, log: boolean) {
  const make = () => createHud(root, { reducedMotion });
  const point = new T.Vector3();
  let kit = make(),
    shown: Required<HudState> | null = null,
    drawn = "",
    waiting: Beat[] = [],
    beats: (Omit<Beat, "at"> & { x?: number; y?: number })[] = [];
  return {
    /** Something happened on this tick. The next draw shows it. */
    beat(beat: Beat) {
      waiting.push(beat);
    },
    draw(state: Required<HudState>, camera: T.Camera) {
      const now = JSON.stringify(state);
      if (now !== drawn) kit.set(state);
      drawn = now;
      shown = state;
      // After set: a leaf falls only when set took it away.
      for (const { kind, tick, amount, at } of waiting) {
        let place;
        if (amount && at) {
          point.set(at.x, at.y, at.z).project(camera);
          place = {
            x: ((point.x + 1) * root.clientWidth) / 2,
            y: ((1 - point.y) * root.clientHeight) / 2,
            amount,
          };
        }
        kit.pulse(kind, place);
        if (log) beats.push({ kind, tick, ...place });
      }
      waiting = [];
    },
    /** A new kit: no "+n" and no movement of the old session stays on the screen. */
    reset() {
      kit.dispose();
      kit = make();
      shown = null;
      drawn = "";
      waiting = [];
      beats = [];
    },
    debug: () =>
      shown && {
        hearts: shown.heroes.map((h) => ({ full: 2, hurt: 1, out: 0 })[h!.health!]),
        tree: shown.tree,
        gold: shown.gold,
        /** The heroes who have the pickaxe beside their face. */
        holders: [1, 2].filter((slot) => shown!.heroes[slot - 1]!.pickaxe),
        inputs: shown.heroes.map((h) => h!.input),
        prompts: shown.heroes.map((h) => h!.hint),
        card: shown.card,
        beats,
      },
  };
}

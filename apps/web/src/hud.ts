/** Mounts the picture HUD of assets/ui/hud and feeds it. The rules are in hudState.ts. */
import * as T from "three";
import {
  createHud,
  type Pulse,
} from "../../../assets/ui/hud/hud.js";
import { silverView } from "./silver";
import type { Shown } from "./hudState";

type Place = { x: number; y: number; z: number };
/** One short movement. A gain has the place in the world where the gold or the silver came from. */
export type Beat = { kind: Pulse | "silver"; tick: number; amount?: number; at?: Place };

/** Left, top, right, bottom in pixels. */
export type Box = readonly number[];
/** A picture steps back when it hides more than this part of a hero, the tree or the ore. */
const HIDES = 0.1;
/** The part of the thing that the picture hides, 0 to 1. */
export function hidden(thing: Box, picture: Box) {
  const w = Math.min(thing[2], picture[2]) - Math.max(thing[0], picture[0]),
    h = Math.min(thing[3], picture[3]) - Math.max(thing[1], picture[1]);
  return w > 0 && h > 0
    ? (w * h) / ((thing[2] - thing[0]) * (thing[3] - thing[1]))
    : 0;
}

export function hudView(root: HTMLElement, reducedMotion: boolean, log: boolean) {
  const make = () => createHud(root, { reducedMotion });
  const point = new T.Vector3();
  let kit = make(),
    purse = silverView(root),
    shown: Shown | null = null,
    drawn = "",
    waiting: Beat[] = [],
    beats: (Omit<Beat, "at"> & { x?: number; y?: number })[] = [];
  let places: { node: HTMLElement; box: Box }[] | null = null;
  window.addEventListener("resize", () => (places = null));
  /** Two heroes far apart can stand under a corner. Then the picture there goes thin. */
  function stepBack(things: readonly Box[]) {
    places ??= [
      ...root.querySelectorAll<HTMLElement>(
        ".lw-face, .lw-slot, .lw-gold, .lw-silver, .lw-tree, .lw-hint, .lw-card",
      ),
    ].map((node) => {
      const { left, top, right, bottom } = node.getBoundingClientRect();
      return { node, box: [left, top, right, bottom] };
    });
    for (const { node, box } of places) {
      const thin = things.some((t) => hidden(t, box) > HIDES);
      node.classList.toggle("thin", thin);
    }
  }
  return {
    /** Something happened on this tick. The next draw shows it. */
    beat(beat: Beat) {
      waiting.push(beat);
    },
    /** things: what the pictures must not hide. */
    draw(state: Shown, camera: T.Camera, things: readonly Box[]) {
      const now = JSON.stringify(state);
      if (now !== drawn) {
        const { silver, ...pictures } = state;
        kit.set(pictures);
        purse.set(silver, state.gold);
        root.dataset.card = state.card ?? "";
        places = null;
      }
      drawn = now;
      stepBack(things);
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
        if (kind !== "silver") kit.pulse(kind, place);
        else if (place) purse.pulse(place);
        if (log) beats.push({ kind, tick, ...place });
      }
      waiting = [];
    },
    /** A new kit: no "+n" and no movement of the old session stays on the screen. */
    reset() {
      kit.dispose();
      kit = make();
      purse = silverView(root);
      shown = null;
      drawn = "";
      places = null;
      waiting = [];
      beats = [];
    },
    debug: () =>
      shown && {
        hearts: shown.heroes.map((h) => ({ full: 2, hurt: 1, out: 0 })[h!.health!]),
        tree: shown.tree,
        gold: shown.gold,
        silver: shown.silver,
        /** The heroes who have the pickaxe beside their face. */
        holders: [1, 2].filter((slot) => shown!.heroes[slot - 1]!.pickaxe),
        inputs: shown.heroes.map((h) => h!.input),
        prompts: shown.heroes.map((h) => h!.hint),
        card: shown.card,
        /** Pictures that stepped back. */
        thin: root.querySelectorAll(".thin").length,
        beats,
      },
  };
}

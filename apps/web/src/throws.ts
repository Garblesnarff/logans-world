/**
 * A thrown ball at the nearest target, for the rune stones and for the room.
 * Pure simulation: windup, release and flight by tick. A dodge cancels the
 * windup, and a ball that has left the hand flies on.
 */
import { TICKS_PER_SECOND, type Player } from "@logans-world/simulation";
import type { PropStrikeSegment } from "../../../packages/simulation/src/propContacts";
import { timing } from "./shot";
import shot from "./shot.json";

type Place = { x: number; y: number; z: number };
export const THROW_RANGE = 3.6;
/** From the feet to the hand that lets the ball go, in metres. */
const HAND = 1.15;
const mm = (v: Place) => ({
  x: Math.round(v.x * 1000),
  y: Math.round(v.y * 1000),
  z: Math.round(v.z * 1000),
});

export interface Throw {
  /** Ticks since the press. 0 when the hand is free. */
  age: number;
  target: number;
  flight: null | {
    strike: PropStrikeSegment;
    start: Place;
    end: Place;
    ticks: number;
    elapsed: number;
  };
}

/** age: the ticks since the press of a throw, or 0. On the next tick hero i still throws, if no dodge ends it. */
export const throwsOn = (age: number, i: number) => age > 0 && age < timing[i].duration;
/**
 * Hero i throws, so a press of the swing on the next tick does nothing. The ages
 * are of the throws at a stone, at the tree and at the slime. The slime comes
 * after the swing, so its throw counts up to its last tick.
 */
export const handsFull = (i: number, { stone, tree, slime }: Record<"stone" | "tree" | "slime", number>) =>
  throwsOn(stone, i) || throwsOn(tree, i) || slime > 0;

/** targets: the places to aim at. foot: height of the floor under a hero. */
export function throwing(
  targets: readonly Place[],
  foot: (p: { x: number; z: number }) => number,
  cutRadiusMm?: number,
) {
  const shots: Throw[] = timing.map(() => ({ age: 0, target: -1, flight: null }));
  return {
    shots,
    reset() {
      for (const s of shots) {
        s.age = 0;
        s.target = -1;
        s.flight = null;
      }
    },
    /** Returns the balls that arrive on this tick. */
    step(
      tick: number,
      players: readonly Pick<Player, "slot" | "x" | "z">[],
      pressed: readonly boolean[],
      dodging: readonly boolean[],
      stands: (target: number) => boolean,
    ) {
      const landed: PropStrikeSegment[] = [];
      shots.forEach((s, i) => {
        const player = players[i];
        if (s.flight && ++s.flight.elapsed >= s.flight.ticks) {
          landed.push(s.flight.strike);
          s.flight = null;
        }
        if (dodging[i] || s.age >= timing[i].duration) s.age = 0;
        if (s.age) s.age++;
        else if (pressed[i] && !dodging[i] && !s.flight) {
          let range = THROW_RANGE;
          s.target = -1;
          targets.forEach((t, j) => {
            const d = Math.hypot(t.x - player.x, t.z - player.z);
            if (d <= range && stands(j)) {
              range = d;
              s.target = j;
            }
          });
          if (s.target >= 0) s.age = 1;
        }
        if (s.age !== timing[i].release + 1) return;
        const { x, y, z } = targets[s.target];
        const start = { x: player.x, y: foot(player) + HAND, z: player.z },
          end = { x, y, z };
        const metres = Math.hypot(end.x - start.x, end.y - start.y, end.z - start.z);
        s.flight = {
          start,
          end,
          strike: {
            attackId: player.slot + "-" + tick,
            slot: player.slot,
            startMm: mm(start),
            endMm: mm(end),
            ...(cutRadiusMm === undefined ? {} : { cutRadiusMm }),
          },
          ticks: Math.max(
            1,
            Math.ceil((metres * TICKS_PER_SECOND) / shot.metresPerSecond),
          ),
          elapsed: 0,
        };
      });
      return landed;
    },
  };
}

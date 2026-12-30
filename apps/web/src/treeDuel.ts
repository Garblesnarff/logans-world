/**
 * The bridge between the counter shots and the tree fight rules.
 * Raw counter events go in. The state of the tree comes out, with the ticks at
 * which pictures and sounds start. No rendering, no browser, no clock.
 *
 * One duel belongs to one caster and one counter. Make all three together:
 * cast IDs start again at 1, and an old duel rejects them as duplicates.
 */
import {
  createTreeFight,
  stepTreeFight,
  type CounterEvent,
  type Player,
  type TreeFightState,
} from "@logans-world/simulation";
import facts from "../../../assets/models/tree-defeat/defeat.json";

const { defeat, leave } = facts.acts;
const REST = facts.clips.Rest.ticks;
const HEARTS_STAY = 60;

/** One thing that happened, for the sound kit and the debug frame. */
export type Moment = {
  act: "defeat" | "pickup" | "leave";
  id: string;
  tick: number;
};
export type Taken = { tick: number; slot: number; x: number; z: number };

export function treeDuel() {
  let fight: TreeFightState = createTreeFight();
  /** The ball needs time to fly. A picture of the hit waits for this tick. */
  const hits: { tick: number; health: number }[] = [];
  let defeatTick: number | null = null,
    leaveTick: number | null = null,
    taken: Taken | null = null,
    now = 0;
  const moments: Moment[] = [];
  return {
    get fight() {
      return fight;
    },
    /** False while the tree is staggered or beaten: it must not aim or cast. */
    get canCast() {
      return fight.canAim;
    },
    /** The tree has no health left. The fight does not start again by itself. */
    get over() {
      return fight.health === 0;
    },
    /** The party has the golden pickaxe. State only: mining comes later. */
    get pickaxe() {
      return fight.reward?.takenBy != null;
    },
    /** The tree is below the ground, so it no longer blocks the way. */
    get gone() {
      return leaveTick !== null && now >= leaveTick + leave.cues.gone;
    },
    /** The goodbye is finished and nothing moves any more. */
    get quiet() {
      return leaveTick !== null && now >= leaveTick + leave.ticks;
    },
    get story() {
      return { now, defeatTick, taken, leaveTick };
    },
    /** What the health display shows: a heart breaks when the ball arrives. */
    get hearts() {
      const last = hits.filter((h) => h.tick <= now).at(-1);
      return {
        full: last?.health ?? fight.maxHealth,
        of: fight.maxHealth,
        since: last ? now - last.tick : null,
        shown: defeatTick === null || now < defeatTick + HEARTS_STAY,
      };
    },
    moments: moments as readonly Moment[],
    /** flight: ticks that the winning ball of this shooter needs to the tree. */
    step(
      tick: number,
      players: readonly Player[],
      events: readonly CounterEvent[],
      flight: (shooter: number) => number = () => 0,
    ) {
      now = tick;
      const result = stepTreeFight(fight, players, events);
      fight = result.state;
      for (const e of result.events) {
        if (e.type === "shotAccepted")
          hits.push({ tick: tick + flight(e.shooter), health: e.health });
        if (e.type === "defeated") {
          defeatTick = tick + flight(e.shooter);
          moments.push({ act: "defeat", id: `defeat-${e.id}`, tick: defeatTick });
        }
        if (e.type === "rewardTaken") {
          const by = players.find((p) => p.slot === e.slot)!;
          taken = { tick, slot: e.slot, x: by.x, z: by.z };
          moments.push({ act: "pickup", id: "pickup", tick });
          // The tree waits for the pickup picture, then for the end of its
          // rest loop, so that the goodbye starts from the pose it starts in.
          const rest = defeatTick! + defeat.ticks;
          const from = Math.max(0, tick + facts.reward.pickup.ticks - rest);
          leaveTick = rest + Math.ceil(from / REST) * REST;
          moments.push({ act: "leave", id: "leave", tick: leaveTick });
        }
      }
      return result.events;
    },
  };
}
export type TreeDuel = ReturnType<typeof treeDuel>;

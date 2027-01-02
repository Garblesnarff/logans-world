/**
 * The bridge between the heroes and the mining rules, for the first room.
 * Presses and places go in. Mining state, cut voxels, solid pillars and the
 * ticks at which pictures and sounds start come out. No rendering, no browser.
 *
 * The rules are in packages/simulation/src/mining.ts. This file only gives them
 * the cubes, the hero places and the thrown balls.
 */
import {
  createMining,
  miningBreakableConfig,
  stepMining,
  type MiningEvent,
  type MiningPropSpec,
  type PillarCoverRecord,
} from "../../../packages/simulation/src/mining";
import { resolveCarvePoint } from "../../../packages/simulation/src/carvePoint";
import type { Vec3Mm } from "../../../packages/simulation/src/breakable";
import mining from "../../../packages/content/data/mining.json";
import type { Player, Slot } from "@logans-world/simulation";
import { pushOut } from "./pushOut";
import { Stone } from "../voxel/field";
import { layout, walk } from "./roomFloor";
import type { Route } from "./route";
import { throwing, throwsOn } from "./throws";

type Point = { x: number; z: number };
/** Ticks from the press of a swing to the empty hand. */
const SWING = mining.windupTicks + mining.strikeTicks + mining.recoverTicks;
export interface HeroInput {
  /** Way the hero looks: the angle about +Y, 0 looks along +Z. */
  look: number;
  swing: boolean;
  shoot: boolean;
  dodging: boolean;
  pickaxe: boolean;
}
/** One thing for the sound kit, like the moments of the tree. */
export type RoomMoment = {
  act: "swing" | "ore" | "stone" | "gold" | "bonus" | "collapse";
  id: string;
  tick: number;
};
/** One thing for the picture. The cube is an index into props. */
export type Change =
  | { type: "swing"; slot: Slot }
  | {
      type: "cut";
      cube: number;
      /** The first cell on the way of the blow that was still there. */
      cell: Vec3Mm;
      rows: Set<number>;
      /** Null for a thrown ball. */
      swing: Slot | null;
      ratio: number;
    }
  | { type: "broken"; cube: number };

/** Gold that a cube gave on this tick, and the middle of that cube. */
export type Gain = { amount: number; at: { x: number; y: number; z: number } };

export const PILLARS = layout.pillars.length;

/** A hero turns to the cube of the swing at most this far in one tick. Radians. */
const TURN = 0.1;
/** The next way to look, the short way round. */
export function turnTo(from: number, to: number) {
  const way = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return Math.abs(way) <= TURN ? to : from + Math.sign(way) * TURN;
}

export function roomPlay(route: Route) {
  const quarter = (route.place.yaw / Math.PI) * 2;
  if (Math.abs(quarter - Math.round(quarter)) > 1e-9)
    throw new Error("The cubes of the room need an entrance at a quarter turn");
  const floor = route.place.position.y + route.place.room.y + layout.floor.y;
  const at = ([x, y, z]: readonly [number, number, number]) => ({
    ...route.fromRoom({ x, z }),
    y: floor + y,
  });
  /** The four pillars, then the four cubes of the ore. */
  const centres = [...layout.pillars.map((p) => p.core), ...layout.seam.cores].map(at);
  const props: MiningPropSpec[] = centres.map((c, i) => {
    const material = i < PILLARS ? "pillar" : "ore",
      { sizeMm } = miningBreakableConfig.materials[material];
    return {
      propId: i < PILLARS ? "pillar-" + i : "ore-" + (i - PILLARS),
      material,
      minMm: {
        x: Math.round(c.x * 1000) - sizeMm.x / 2,
        y: Math.round(c.y * 1000) - sizeMm.y / 2,
        z: Math.round(c.z * 1000) - sizeMm.z / 2,
      },
    };
  });
  const { sizeMm } = miningBreakableConfig.materials.ore;
  const indexOf = new Map(props.map((p, i) => [p.propId, i]));
  const stands = layout.pillars.map((p, i) => ({
    ...route.fromRoom(p),
    propId: props[i].propId,
    radius: p.stop,
  }));
  /** The two feet of each portal frame. Between them a hero can walk up to the wall. */
  const frames = layout.portals.list.flatMap((p) =>
    p.solid.map((foot) => ({ centre: route.fromRoom(foot), radius: foot.stop })),
  );
  const cores = props.map(() => new Stone());
  const throws = throwing(centres, () => floor);
  let state = createMining(props);
  const moments: RoomMoment[] = [];
  let gains: Gain[] = [];
  let events: readonly MiningEvent[] = [];

  /** Broken pillars block with the low cover that the rules publish. */
  function solid(): { centre: Point; radius: number }[] {
    const covers = new Map<string, PillarCoverRecord>(
      state.covers.map((c) => [c.propId, c]),
    );
    return stands.map((s) => covers.get(s.propId) ?? { centre: s, radius: s.radius });
  }
  return {
    props,
    centres,
    cores,
    shots: throws.shots,
    moments: moments as readonly RoomMoment[],
    get state() {
      return state;
    },
    get gains(): readonly Gain[] {
      return gains;
    },
    /** What the mining rules said on this tick, as they said it. A pickaxe swing can hit more than cubes. */
    get events() {
      return events;
    },
    /** Ticks since the press of this swing, or -1. */
    swingAge: (i: number) => state.swings[i].age,
    /**
     * This hero must not walk on the tick that comes now. The movement runs
     * before the mining rules, so their own flag comes one tick too late: it
     * would let the press tick slip, and hold the hero one tick too long.
     * press: this tick presses a swing, and nothing outside the room stops it.
     * A ball thrown here stops it too. dodge: this hero dodges now, which ends
     * a swing before its strike.
     */
    rooted(i: number, { press, dodge }: { press: boolean; dodge: boolean }) {
      if (dodge) return false;
      const age = state.swings[i].age + 1; // on this tick
      return age > 0 && age < SWING ? age < mining.rootTicksAfterPress : press && !throwsOn(throws.shots[i].age, i);
    },
    /** The middle of the cube that the rules chose for the swing of this hero, or null. */
    aim(i: number): Point | null {
      const id = state.swings[i].aimTargetPropId;
      return id === null ? null : centres[indexOf.get(id)!];
    },
    reset() {
      state = createMining(props);
      cores.forEach((c) => c.reset());
      throws.reset();
      moments.length = 0;
      gains = [];
      events = [];
    },
    /**
     * Keeps a hero out of the pillars and the portal frames. Fresh rubble pushes
     * out at walking speed. A frame stands beside the ore and the walls, so what
     * one of them pushes out must not end in another: they push in turn.
     */
    keepOut(from: Point, to: Point): Point {
      const solids = [...frames, ...solid()],
        start = route.toRoom(from);
      let p = to;
      for (let round = 0; round < 200; round++) {
        const out = pushOut(from, p, solids);
        if (out.x === p.x && out.z === p.z) return p;
        const next = route.fromRoom(walk(start, route.toRoom(out))),
          moved = Math.hypot(next.x - p.x, next.z - p.z);
        p = next;
        if (moved < 1e-7) return p;
      }
      return { x: from.x, z: from.z }; // no room there
    },
    step(
      tick: number,
      players: readonly Pick<Player, "slot" | "x" | "z">[],
      inputs: readonly HeroInput[],
    ): Change[] {
      const landed = throws.step(
        tick,
        players,
        // Two hands: nobody throws in the middle of a swing.
        inputs.map((h, i) => h.shoot && state.swings[i].phase === "idle"),
        inputs.map((h) => h.dodging),
        (i) => !state.breakables.props[i].broken,
      );
      const result = stepMining(
        state,
        props,
        players.map((p, i) => ({
          slot: p.slot,
          x: p.x,
          y: route.height(p),
          z: p.z,
          facingX: Math.sin(inputs[i].look),
          facingZ: Math.cos(inputs[i].look),
          hasPickaxe: inputs[i].pickaxe,
          swingPressed: inputs[i].swing && !throws.shots[i].age,
          dodging: inputs[i].dodging,
        })),
        landed,
      );
      state = result.state;
      events = result.events;
      const changes: Change[] = [],
        paths = new Map(landed.map((s) => [s.attackId, { strike: s, swing: null as Slot | null }]));
      gains = [];
      const say = (act: RoomMoment["act"], id: string) =>
        moments.push({ act, id: `${act}-${id}`, tick });
      for (const e of result.events) {
        if (e.type === "swingStarted") {
          changes.push({ type: "swing", slot: e.slot });
          say("swing", e.swingId);
        } else if (e.type === "swingStruck")
          paths.set(e.swingId, { strike: e.segment, swing: e.slot });
        else if (e.type === "goldGained") {
          say(e.reason === "ore_cut" ? "gold" : "bonus", e.hitId);
          // A cut that breaks the cube pays twice. That is one gain.
          const at = centres[indexOf.get(e.propId)!],
            same = gains.find((g) => g.at === at);
          if (same) same.amount += e.amount;
          else gains.push({ amount: e.amount, at });
        }
        else if (e.type === "collapsed") say("collapse", e.propId);
        else if (e.type === "broken")
          changes.push({ type: "broken", cube: indexOf.get(e.propId)! });
        else if (e.type === "carve") {
          const cube = indexOf.get(e.propId)!,
            core = cores[cube],
            { strike, swing } = paths.get(e.hitId)!;
          say(e.material === "ore" ? "ore" : "stone", e.hitId);
          // Follow the blow through earlier holes to the first cell that is left.
          const cell = resolveCarvePoint(
            e.pointMm,
            {
              x: strike.endMm.x - strike.startMm.x,
              y: strike.endMm.y - strike.startMm.y,
              z: strike.endMm.z - strike.startMm.z,
            },
            sizeMm,
            (x, y, z) => core.solid(x, y, z),
          );
          if (!cell) continue;
          const rows = core.cut(cell.x, cell.y, cell.z, e.cutRadiusMm);
          changes.push({ type: "cut", cube, cell, rows, swing, ratio: e.integrityRatio });
        }
      }
      return changes;
    },
    /** World place of a cell of a cube, in metres. */
    worldOf(cube: number, cell: Vec3Mm) {
      const { minMm } = props[cube];
      return {
        x: (minMm.x + cell.x + 0.5) / 1000,
        y: (minMm.y + cell.y + 0.5) / 1000,
        z: (minMm.z + cell.z + 0.5) / 1000,
      };
    },
    floor,
  };
}
export type RoomPlay = ReturnType<typeof roomPlay>;

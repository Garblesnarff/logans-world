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
  type MiningPropSpec,
  type PillarCoverRecord,
} from "../../../packages/simulation/src/mining";
import { resolveCarvePoint } from "../../../packages/simulation/src/carvePoint";
import type { Vec3Mm } from "../../../packages/simulation/src/breakable";
import { type Player, TICKS_PER_SECOND, type Slot } from "@logans-world/simulation";
import { WALK_SPEED_MPS } from "../../../packages/simulation/src/movement";
import { Stone } from "../voxel/field";
import { layout } from "./roomFloor";
import type { Route } from "./route";
import { throwing } from "./throws";

type Point = { x: number; z: number };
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

/** The most that rubble moves a hero in one tick, in metres: walking speed. */
const PUSH = WALK_SPEED_MPS / TICKS_PER_SECOND;
export const PILLARS = layout.pillars.length;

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
  const cores = props.map(() => new Stone());
  const throws = throwing(centres, () => floor);
  let state = createMining(props);
  const moments: RoomMoment[] = [];
  let gains: Gain[] = [];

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
    /** Ticks since the press of this swing, or -1. */
    swingAge: (i: number) => state.swings[i].age,
    reset() {
      state = createMining(props);
      cores.forEach((c) => c.reset());
      throws.reset();
      moments.length = 0;
      gains = [];
    },
    /** Keeps a hero out of the pillars. Fresh rubble pushes out at walking speed. */
    keepOut(from: Point, to: Point): Point {
      let { x, z } = to;
      for (const { centre, radius } of solid()) {
        const dx = x - centre.x,
          dz = z - centre.z,
          d = Math.hypot(dx, dz);
        if (d >= radius) continue;
        const was = Math.hypot(from.x - centre.x, from.z - centre.z),
          wide = Math.max(d, Math.min(radius, was + PUSH)),
          a = Math.atan2(dz, dx);
        x = centre.x + wide * Math.cos(a);
        z = centre.z + wide * Math.sin(a);
      }
      return { x, z };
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

/**
 * The bridge between the heroes and the rules of Nubby. Places, swings, enemies
 * and warnings go in. Nubby, his coins, his punches and the ticks at which
 * pictures and sounds start come out. No rendering, no browser, no clock.
 *
 * The rules are in packages/simulation/src/nubby.ts. They know a rectangle and
 * straight lines. nubbyWay.ts gives them the next corner of the real floor.
 */
import { nubby } from "../../../packages/content/src/index";
import mining from "../../../packages/content/data/mining.json";
import type { Player, Slot } from "@logans-world/simulation";
import {
  createNubby,
  stepNubby,
  type NubbyCoin,
  type NubbyEnemyInput,
  type NubbyState,
  type NubbyWarningInput,
} from "../../../packages/simulation/src/nubby";
import type { SlimeAllyStrike } from "../../../packages/simulation/src/slime";
import { farAt } from "./far";
import { BASKET, between, nubbyWay, type Point, type Ways } from "./nubbyWay";
import { layout } from "./roomFloor";
import type { Route } from "./route";

export const SLIME = "slime";
export const TREE = "tree";
/** He keeps this far from the middle of a hero. Metres. */
export const APART = nubby.bodyRadiusMetres + nubby.heroBodyRadiusMetres;
/** A PROPOSAL. He stays on the ground this long after a swing, so he does not jump up between two. Ticks. */
const REST = 45;
/** He sits down for a hero who mines this near. Metres. */
const WATCH = 4.5;
/** Metres beside the line of a blow that must be free. */
const ELBOW = nubby.bodyRadiusMetres + 0.3;

export type NubbyMoment = { act: "gold" | "stone"; id: string; tick: number };
/** One thing for the picture. */
export type NubbyChange =
  | { type: "coin"; coin: NubbyCoin }
  /** hero: who took it. Null: it lay there too long. */
  | { type: "gone"; id: string; hero: 0 | 1 | null }
  | { type: "punch"; enemy: string };
export type NubbyGain = { amount: number; at: { x: number; y: number; z: number } };
/** Where he goes now. */
export type Target = "basket" | "party" | "hero-1" | "hero-2" | "seat" | "mat";

export interface NubbyInput extends Ways {
  /** Only this player plays. Null: both do. */
  alone: Slot | null;
  /** The party walks into a portal by itself. */
  crossing: boolean;
  /** Ticks since the press of the swing of each hero, or -1, and the middle of the thing it is for. */
  swings: readonly { age: number; at: Point | null }[];
  enemies: readonly NubbyEnemyInput[];
  warnings: readonly NubbyWarningInput[];
}

/** The rules with their feet still: they only take coins and keep him out of the heroes. */
const STILL = { ...nubby, followDistanceMetres: 1e9 };

export function nubbyPlay(
  route: Route,
  floor: {
    /** Puts somebody out of the solid things on the floor: stones, pillars, portal frames. */
    settle(from: Point, to: Point): Point;
    /** Counts the times that these things changed. */
    version(): number;
    /** The slime pushes him, as it pushes a hero. It moves, so it is not part of the floor. */
    push?(from: Point, to: Point): Point;
  },
) {
  const way = nubbyWay(route, floor.settle),
    bed = { ...route.home.toWorld(BASKET.spot), yaw: BASKET.spot.yaw + route.home.place.yaw };
  let state: NubbyState = createNubby(),
    asleep = true,
    /** A debug start without him. He does not leave the basket. */
    stays = false,
    target: Target = "basket",
    rest = 0,
    miner = 0,
    punches = 0,
    treePunch = -Infinity,
    version = -1,
    strikes: SlimeAllyStrike[] = [],
    gains: NubbyGain[] = [];
  const moments: NubbyMoment[] = [];

  const facing = (yaw: number) => ({ x: -Math.sin(yaw), z: -Math.cos(yaw) });
  const at = (p: Point, yaw: number): NubbyState => ({
    ...createNubby(),
    x: p.x,
    z: p.z,
    yaw,
    facing: facing(yaw),
  });
  const clear = (p: Point, heroes: readonly Point[]) =>
    heroes.every((h) => between(p, h) >= APART - 1e-6);
  /** The nearest place to p where he can stand and that is outside every hero. */
  function roomFor(p: Point, heroes: readonly Point[], from: Point): Point {
    if (way.stands(p) && clear(p, heroes)) return p;
    for (let r = 0.15; r < 3; r += 0.15)
      for (let k = 0; k < 24; k++) {
        const a = (k * Math.PI) / 12,
          q = { x: p.x + Math.cos(a) * r, z: p.z + Math.sin(a) * r };
        // Not through a wall: he sees the place from where he was.
        if (clear(q, heroes) && way.stands(q) && way.sees(from, q)) return q;
      }
    return way.stands(p) ? p : { x: from.x, z: from.z };
  }
  /** A place where he is not in the way of the blow. */
  function seat(hero: Point, ore: Point, heroes: readonly Point[]): Point | null {
    const d = between(hero, ore) || 1,
      ux = (ore.x - hero.x) / d,
      uz = (ore.z - hero.z) / d,
      free = (p: Point) => {
        const along = Math.max(
          0,
          Math.min(mining.reachMetres, (p.x - hero.x) * ux + (p.z - hero.z) * uz),
        );
        return (
          clear(p, heroes) &&
          Math.hypot(p.x - hero.x - ux * along, p.z - hero.z - uz * along) >= ELBOW &&
          way.stands(p)
        );
      };
    if (free(state)) return state;
    let best: Point | null = null;
    for (const r of [nubby.sitOffsetMetres, nubby.sitOffsetMetres + 0.4])
      for (let k = 0; k < 16; k++) {
        const a = (k * Math.PI) / 8,
          p = { x: hero.x + Math.cos(a) * r, z: hero.z + Math.sin(a) * r };
        if ((!best || between(p, state) < between(best, state)) && free(p) && way.sees(state, p))
          best = p;
      }
    return best;
  }
  /** One hero for the rules who stands where he shall go: past the goal, as far as they keep away from a hero. */
  function lure(p: Point, far = between(state, p)): Player[] {
    const d = between(state, p);
    if (d < 1e-6) return [];
    const long = (far + nubby.followDistanceMetres) / d;
    return [
      { slot: 1, x: state.x + (p.x - state.x) * long, z: state.z + (p.z - state.z) * long, dodgeTicks: 0 },
    ];
  }
  /** The hero whom the rules see when they walk to a place: straight, or round the next corner. */
  function guide(p: Point): Player[] {
    if (way.sees(state, p)) return lure(p);
    const next = way.corner(state, p);
    return next ? lure(next.at, next.far) : [];
  }

  return {
    way,
    moments: moments as readonly NubbyMoment[],
    get state() {
      return state;
    },
    get asleep() {
      return asleep;
    },
    /** For the slime, on this tick. Never the raw segment: it could count as the second hero. */
    get strikes(): readonly SlimeAllyStrike[] {
      return strikes;
    },
    get gains(): readonly NubbyGain[] {
      return gains;
    },
    /** The tick of his last punch at the tree. It is a picture only. */
    get treePunch() {
      return treePunch;
    },
    /** Where he is: in the basket he lies higher. */
    height: () => (asleep ? route.height(bed) + BASKET.height : route.foot(state)),
    /** beside: he begins with these heroes, and not in the basket. stay: he sleeps until the next reset. */
    reset({ beside, stay = false }: { beside?: readonly Point[]; stay?: boolean } = {}) {
      state = at(bed, bed.yaw);
      asleep = !beside;
      stays = stay;
      target = "basket";
      rest = miner = punches = 0;
      treePunch = -Infinity;
      version = -1;
      strikes = [];
      gains = [];
      moments.length = 0;
      way.forget();
      if (!beside) return;
      const middle = {
        x: beside.reduce((n, p) => n + p.x, 0) / beside.length,
        z: beside.reduce((n, p) => n + p.z, 0) / beside.length,
      };
      way.set({ open: true, passable: false }, true);
      state = at(roomFor({ x: middle.x, z: middle.z + 1 }, beside, middle), 0);
    },
    step(tick: number, players: readonly Player[], input: NubbyInput): NubbyChange[] {
      strikes = [];
      gains = [];
      way.set(input, version !== (version = floor.version()));
      const zones = players.map((p) => route.zone(p)),
        // Who is behind a portal, or walks into it, is in another place.
        here = players.filter((_, i) => zones[i] !== "far"),
        party = players.filter((p) => !input.alone || p.slot === input.alone),
        followed = input.crossing ? [] : party.filter((p) => here.includes(p));
      if (asleep) {
        if (stays || party.some((p) => between(p, bed) < BASKET.leave)) return [];
        asleep = false;
      }

      // 1. Where does he go? In the end the rules get one or two heroes to follow.
      let lead: readonly Player[] = [],
        sit = false;
      const digs = input.swings.findIndex(
        ({ age }, i) => age >= 0 && zones[i] === "room" && between(players[i], state) < WATCH,
      );
      if (digs >= 0) {
        rest = REST;
        miner = digs;
      } else if (rest) rest--;
      const swing = input.swings[miner],
        ahead = swing?.at,
        bench =
          rest && !input.crossing && zones[miner] === "room" && between(players[miner], state) < WATCH
            ? ahead
              ? seat(players[miner], ahead, here)
              : state
            : null;
      if (bench) {
        target = "seat";
        sit = between(bench, state) < 0.1;
        if (!sit) lead = guide(bench);
      } else if (followed.length) {
        const nearest = followed.reduce((a, b) => (between(b, state) < between(a, state) ? b : a)),
          one = "hero-" + nearest.slot === "hero-2" ? "hero-2" : "hero-1",
          [a, b] = followed,
          near = b && between(a, b) <= nubby.partySplitDistanceMetres;
        if (near && way.sees(state, { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 })) {
          target = "party";
          lead = followed;
        } else {
          target = one;
          lead = way.sees(state, nearest) ? [nearest] : [];
          if (!lead.length) {
            const next = way.corner(state, nearest);
            // The rules stop before a hero. He must reach a corner, and stop only at the end of the way.
            if (next) lead = lure(next.at, Math.max(between(state, next.at), next.far - nubby.followDistanceMetres));
          }
        }
      } else {
        // A PROPOSAL. He does not go through a portal. He waits on its mat until the party is back.
        target = "mat";
        const boss = farAt(party[0]),
          mats = layout.portals.list.map(({ id, mat }) => ({ id, at: route.fromRoom(mat) })),
          { at: mat } =
            mats.find((m) => m.id === boss) ??
            mats.reduce((a, b) => (between(b.at, party[0]) < between(a.at, party[0]) ? b : a));
        if (between(mat, state) > 0.05) lead = guide(mat);
      }

      // 2. The rules move him, on the rectangle of this place and of the next one.
      const old = state,
        moved = stepNubby(
          { ...old, coins: [] },
          {
            players: lead,
            enemies: input.enemies,
            warnings: input.warnings,
            bounds: way.rect(old, lead[0] ?? old),
            mining: { isMining: sit, orePosition: null },
          },
        );
      for (const e of moved.events)
        if (e.type === "nubbyPunch") {
          punches++;
          if (e.enemyId === SLIME) strikes.push(e.strike);
          if (e.enemyId === TREE) {
            treePunch = tick;
            moments.push({ act: "stone", id: e.punchId, tick });
          }
        }
      // 3. The real floor, with its walls and corners.
      let place = way.walk(old, moved.state);
      if (floor.push) {
        const pushed = floor.push(old, place);
        if (pushed.x !== place.x || pushed.z !== place.z) place = way.walk(old, pushed);
      }
      // 4. The rules again, with the real heroes: who takes a coin, and is he inside somebody?
      const dropped = moved.state.coins,
        lying = [...old.coins, ...dropped].slice(-nubby.maxFloorCoins),
        settled = stepNubby(
          {
            ...moved.state,
            ...place,
            coins: lying,
            punchAge: -1,
            punchTargetId: null,
            walkCoinTimer: 0,
          },
          { players: here, bounds: way.rect(place, place) },
          STILL,
        );
      const { x, z } = roomFor(settled.state, here, place),
        { coins, goldBySlot, partyGold } = settled.state;
      state = { ...moved.state, x, z, coins, goldBySlot, partyGold };

      const changes: NubbyChange[] = dropped.map((coin) => ({ type: "coin", coin }));
      if (moved.state.phase === "punch" && moved.state.punchAge === 0)
        changes.push({ type: "punch", enemy: moved.state.punchTargetId! });
      const taken = new Map<string, 0 | 1>();
      for (const e of settled.events)
        if (e.type === "goldGained") {
          taken.set(e.hitId, (e.slot - 1) as 0 | 1);
          moments.push({ act: "gold", id: e.hitId, tick });
          gains.push({ amount: e.amount, at: { ...e.position, y: route.height(e.position) + 0.2 } });
        }
      const left = new Set(coins.map((c) => c.id));
      for (const { id } of [...old.coins, ...dropped])
        if (!left.has(id)) changes.push({ type: "gone", id, hero: taken.get(id) ?? null });
      return changes;
    },
    debug: () => ({
      phase: asleep ? "basket" : state.phase,
      x: state.x,
      z: state.z,
      yaw: state.yaw,
      target,
      coinsOnFloor: state.coins.length,
      coins: state.coins.map(({ x, z }) => [x, z]),
      gold: state.partyGold,
      punches,
      scared: !asleep && state.phase === "scared",
    }),
  };
}
export type NubbyPlay = ReturnType<typeof nubbyPlay>;

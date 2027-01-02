/**
 * The way of Nubby over the world. The rules of Nubby walk in a straight line
 * inside one rectangle. The hut, the lane, the ramp of the meadow and the
 * pillars of the room are not rectangles, so this file says how far he sees,
 * and which corner he goes to when he does not see the party.
 * Pure math: no rendering, no browser, no clock.
 */
import type { WalkableBounds } from "../../../packages/simulation/src/slime";
import { nubby } from "../../../packages/content/src/index";
import { WALK } from "../../../assets/environments/blue-entrance/gate.js";
import { constrain as meadowEdge } from "./arena";
import { hut } from "./home";
import { layout } from "./roomFloor";
import type { Route, Zone } from "./route";

export type Point = { x: number; z: number };
export const between = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

/** He keeps this far from the middle of a hero. Metres. */
export const APART = nubby.bodyRadiusMetres + nubby.heroBodyRadiusMetres;
/** He walks round a hero on a circle this wide. Metres: a little air, so that he never touches. */
const ROUND = APART + 0.06;
/** One piece of this circle. Radians. */
const PIECE = Math.PI / 12;
/** He is at a corner when he is this near to it. Metres. */
const AT = 0.25;
/** The first hero whom he would run into on the straight way from a to b. He stops this far before b. air: metres more between them. */
export function meets(a: Point, b: Point, heroes: readonly Point[], stop = 0, air = 0): Point | null {
  const d = between(a, b),
    far = Math.max(0, d - stop);
  let first: Point | null = null,
    least = Infinity;
  if (d < 1e-9) return null;
  for (const h of heroes) {
    const along = ((h.x - a.x) * (b.x - a.x) + (h.z - a.z) * (b.z - a.z)) / d,
      t = Math.max(0, Math.min(far, along)) / d,
      gap = between(h, { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
    // Who stands beside him is in the way only when he comes nearer.
    if (gap < APART + air - 1e-6 && gap < between(a, h) - 1e-6 && along < least) {
      least = along;
      first = h;
    }
  }
  return first;
}

/**
 * A PROPOSAL of the art kit: Nubby lives in the basket of the hut. Everything
 * about his place there is in this one record.
 */
export const BASKET = {
  /** In the space of the hut. The kit has two places. The second is for a second imp. */
  spot: hut.nubby[0],
  /** The hut kit has this height only in its preview (stage.js). Metres. */
  height: 0.24,
  /** The party has left when its nearest hero is this far from the basket. Metres: about the gate of the yard. */
  leave: 9,
};

/** Metres between two looks at the floor along a line. */
const LOOK = 0.2;
/** He does not see farther than this. Metres. */
const SIGHT = 9;
const NEAR = 1e-6;

/** Corners in the space of the hut: inside, through the door, and round the house. */
const HOME_NODES: Point[] = [
  [0, -3.8], [1, -2.2], [0, -1.2], [0, 0.2], [0, 1.6], [0, 4], [0, 6.2],
  [-2.8, 1.5], [2.8, 1.5], [-2.6, 3.8], [2.6, 3.8],
  [-4.6, 4.2], [4.6, 4.2], [-6.6, 2.4], [6.6, 2.4], [-6.9, -1.5], [6.9, -1.5], [-6.6, -6], [6.6, -6],
  [-5.7, -8.9], [5.7, -8.9], [0, -9.9],
].map(([x, z]) => ({ x, z }));
/** World: round the fallen stone, over the ramp, round the tree. */
const MEADOW_NODES: Point[] = [
  [7.8, 3], [5.2, 2.6], [1.6, 2.6], [5.2, -1.7], [1.2, 0], [-1.2, 0], [-6, 0],
  [0, -1.6], [0, -5.4], [-1.9, -5.4], [1.9, -5.4], [-1.9, -8.7], [1.9, -8.7], [-6.5, -7], [6.8, -5.6], [6.8, -9],
].map(([x, z]) => ({ x, z }));
/** In the space of the room: round the four pillars and to the portals. */
const ROOM_NODES: Point[] = [
  [0, -0.5], [0, -2], [0, -4], [0, -6], [0, -8.2], [1.4, -5], [-1, -5],
  [-1.6, -2.4], [1.6, -2.4], [-4, -3.9], [4, -3.7], [-4.2, -5], [4.3, -5], [-3.6, -7.3], [3.6, -7.4],
  [1.5, -7.4], [-1.2, -7.4], [2.2, -8.6], [-2.6, -8.4], [0.7, -8.9],
].map(([x, z]) => ({ x, z }));

/** The names of the places, and which piece of the way each zone is in. */
export type Place = "home" | "lane" | "meadow" | "road" | "stairs" | "room";
const PLACE: Record<Exclude<Zone, "far">, Place> = {
  hut: "home",
  door: "home",
  yard: "home",
  lane: "lane",
  meadow: "meadow",
  road: "road",
  terrace: "stairs",
  stairs: "stairs",
  landing: "stairs",
  room: "room",
};
const box = (points: readonly Point[], pad: number): WalkableBounds => ({
  minX: Math.min(...points.map((p) => p.x)) - pad,
  maxX: Math.max(...points.map((p) => p.x)) + pad,
  minZ: Math.min(...points.map((p) => p.z)) - pad,
  maxZ: Math.max(...points.map((p) => p.z)) + pad,
});
const join = (a: WalkableBounds, b: WalkableBounds): WalkableBounds => ({
  minX: Math.min(a.minX, b.minX),
  maxX: Math.max(a.maxX, b.maxX),
  minZ: Math.min(a.minZ, b.minZ),
  maxZ: Math.max(a.maxZ, b.maxZ),
});

/** The rectangle round each place, for the rules of Nubby. They take his body off, so it is added here. */
export function placeBounds(route: Route): Record<Place, WalkableBounds> {
  const { home, place } = route,
    body = nubby.bodyRadiusMetres,
    { yard } = hut,
    r = yard.radius - yard.stop,
    edge = (x: number, z: number) => meadowEdge(x, z, x, z);
  return {
    home: box([-1, 1].flatMap((s) => [-1, 1].map((t) => home.toWorld({ x: yard.x + s * r, z: yard.z + t * r }))), body),
    lane: box(home.place.lane.path, home.place.lane.halfWidth + body),
    meadow: box([edge(-99, 99), edge(99, 99), edge(-99, -99), edge(99, -99)], body),
    road: box([route.start, route.end], place.join.halfWidth + place.join.overlap + body),
    stairs: box(
      [-1, 1].flatMap((s) => [WALK.south, WALK.north].map((z) => route.toWorld({ x: s * 2.5, z }))),
      body,
    ),
    // The heroes stop before each wall, but the edge at z 0 leads up the stairs.
    room: box(
      layout.walk.polygon.map(([x, z]) =>
        route.fromRoom({ x: x - Math.sign(x) * layout.walk.margin, z: Math.min(0, z + layout.walk.margin) }),
      ),
      body,
    ),
  };
}

export interface Ways {
  /** The road to the stairs is there. */
  open: boolean;
  /** The gate can be walked through. */
  passable: boolean;
}
/** settle: where the things that stand on the floor put somebody who wants to stand at p. */
export function nubbyWay(route: Route, settle: (from: Point, p: Point) => Point) {
  const bounds = placeBounds(route),
    { inside, basket } = hut,
    xs = inside.polygon.map((p) => p[0]),
    zs = inside.polygon.map((p) => p[1]),
    reach = basket.radius + hut.door.stop + 0.02;
  const nodes = [
    ...HOME_NODES.map(route.home.toWorld),
    ...route.home.place.lane.path,
    ...MEADOW_NODES,
    ...[-8, -12, -17, -22, -26.5, -29, -34, -38].map((z) => ({ x: route.start.x, z })),
    ...ROOM_NODES.map(route.fromRoom),
  ];
  let ways: Ways = { open: false, passable: false },
    links: { to: number; far: number }[][] | null = null,
    /** The corner that he goes to, for some ticks. One for each goal. at -1: there is no way. */
    kept: ({ at: number; far: number; age: number } | undefined)[] = [];

  /** His own basket is furniture for the heroes, and a bed for him. */
  function nook(p: Point) {
    const l = route.home.toLocal(p);
    return (
      between(l, basket) < reach &&
      l.x >= Math.min(...xs) && l.x <= Math.max(...xs) &&
      l.z >= Math.min(...zs) && l.z <= Math.max(...zs)
    );
  }
  /** Where a step of his ends. The floor of the heroes is his floor. */
  function walk(from: Point, to: Point): Point {
    if (nook(to)) return { x: to.x, z: to.z };
    const floor = (p: Point) => route.constrain(from, p, ways.open, ways.passable, true);
    const p = settle(from, floor(to));
    // What pushes him out of a stone must not push him into a wall.
    return stands(p) ? p : floor(p);
  }
  function stands(p: Point) {
    if (nook(p)) return true;
    const q = route.constrain(p, p, ways.open, ways.passable, true);
    if (between(p, q) > NEAR) return false;
    return between(p, settle(p, p)) < NEAR;
  }
  /** He can walk straight from a to b. a itself may be in a tight place. */
  function sees(a: Point, b: Point, far = SIGHT) {
    const d = between(a, b);
    if (d > far) return false;
    const n = Math.ceil(d / LOOK);
    for (let i = n; i > 0; i--)
      if (!stands({ x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n })) return false;
    return true;
  }
  function link() {
    const free = nodes.map(stands);
    links = nodes.map(() => []);
    for (let i = 0; i < nodes.length; i++)
      for (let j = i + 1; j < nodes.length; j++) {
        if (!free[i] || !free[j] || !sees(nodes[i], nodes[j])) continue;
        const far = between(nodes[i], nodes[j]);
        links[i].push({ to: j, far });
        links[j].push({ to: i, far });
      }
    return links;
  }
  /** Metres from every corner to the goal, on ways that do not meet these heroes. */
  function distances(goal: Point, heroes: readonly Point[], stop: number, air: number) {
    const net = links ?? link(),
      // A corner on which a hero stands is no corner now.
      free = nodes.map((n) => heroes.every((h) => between(h, n) >= APART + air)),
      far = nodes.map((n, i) => (free[i] && sees(n, goal) && !meets(n, goal, heroes, stop, air) ? between(n, goal) : Infinity)),
      open = new Set(nodes.keys());
    while (open.size) {
      let best = -1;
      for (const i of open) if (best < 0 || far[i] < far[best]) best = i;
      if (far[best] === Infinity) break;
      open.delete(best);
      for (const { to, far: d } of net[best])
        if (free[to] && far[best] + d < far[to] && !meets(nodes[to], nodes[best], heroes, 0, air)) far[to] = far[best] + d;
    }
    return far;
  }
  /** The zone under him. The route knows no zone for his basket. */
  const zone = (p: Point): Zone => (nook(p) ? "hut" : route.zone(p));
  const placeOf = (p: Point): Place | null => {
    const z = zone(p);
    return z === "far" ? null : PLACE[z];
  };
  return {
    bounds,
    zone,
    /** Where his feet are drawn. */
    foot: (p: Point) => (nook(p) ? route.home.place.position.y : route.foot(p)),
    walk,
    stands,
    sees,
    /** The floor changed: a pillar fell, the tree left, a place has loaded. */
    set(next: Ways, changed: boolean) {
      if (changed || next.open !== ways.open || next.passable !== ways.passable) {
        links = null;
        kept = [];
      }
      ways = next;
    },
    place: placeOf,
    /** The rectangle for a walk from here to there: both places, so that no join holds him. */
    rect(from: Point, to: Point) {
      const [a, b] = [from, to].map((p) => {
        const place = placeOf(p);
        return place && bounds[place];
      });
      return a && b ? join(a, b) : (a ?? b ?? undefined);
    },
    /**
     * The next corner on the shortest way to a place that he does not see, and the metres of the whole way.
     * It is a way past the heroes, when there is one. key: the goal. stop: he stops this far before it.
     */
    corner(from: Point, goal: Point, key: number, heroes: readonly Point[], stop: number): { at: Point; far: number } | null {
      const old = kept[key];
      if (old && old.at < 0 && old.age++ < 12) return null;
      if (old && old.at >= 0 && old.age++ < 12 && between(from, nodes[old.at]) > AT)
        return { at: nodes[old.at], far: between(from, nodes[old.at]) + old.far };
      // First a way with air. He turns a little before or behind a corner, and from there the next piece must be
      // free too, or he would go back for it. Then a way that begins round a hero. Then any way.
      for (const [solid, begins, air] of [[heroes, heroes, AT], [heroes, [], 0], [[], [], 0]] as const) {
        const far = distances(goal, solid, stop, air);
        let best = -1,
          least = Infinity;
        nodes.forEach((n, i) => {
          const d = between(from, n) + far[i];
          if (d < least && between(from, n) > 0.1 && !meets(from, n, begins) && sees(from, n)) {
            least = d;
            best = i;
          }
        });
        if (best < 0) continue;
        kept[key] = { at: best, far: far[best], age: 0 };
        return { at: nodes[best], far: least };
      }
      kept[key] = { at: -1, far: Infinity, age: 0 };
      return null;
    },
    /** The next place on the shorter way round a hero, or null when the walls leave no way. */
    round(from: Point, to: Point, hero: Point, heroes: readonly Point[], stop: number): Point | null {
      const begin = Math.atan2(from.z - hero.z, from.x - hero.x);
      let best: Point | null = null,
        least = Infinity;
      for (const side of [1, -1]) {
        let next: Point | null = null;
        for (let k = 1; k <= 12; k++) {
          const a = begin + side * k * PIECE,
            p = { x: hero.x + Math.cos(a) * ROUND, z: hero.z + Math.sin(a) * ROUND };
          if (!stands(p) || heroes.some((h) => between(h, p) < APART)) break;
          if (!meets(from, p, heroes) && sees(from, p)) next = p;
          if (!next) break;
          const d = k * PIECE * ROUND + between(p, to);
          if (d >= least) break;
          if (meets(p, to, [hero], stop) || !sees(p, to)) continue;
          least = d;
          best = next;
          break;
        }
      }
      return best;
    },
    forget() {
      kept = [];
    },
  };
}
export type NubbyWay = ReturnType<typeof nubbyWay>;

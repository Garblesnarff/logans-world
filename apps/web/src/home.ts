/**
 * The place of the hut, the lane to the meadow, and where a hero may walk there.
 * Pure math: no rendering, no browser, no clock. Every size of the hut comes
 * from the published layout of the hut kit.
 */
import layout from "../../../assets/environments/hut/layout.js";
import { meadowEast } from "./arena";

export { layout as hut };
type Point = { x: number; z: number };

/**
 * A PROPOSAL. Logan has not shown where the adventure begins, and the meadow is
 * a test arena that his map will replace. Everything about where home stands is
 * in this one record. Move it here and the lane, the walls, the night, the
 * light and the start follow.
 */
export const HOME = {
  /** World position of the doorstep, in metres. */
  position: { x: 24, y: 0, z: -2 },
  /** Turn round Y in radians. At 0 the door looks at the locked cameras. */
  yaw: 0,
  lane: {
    /** World. From the edge of the meadow to the gate of the yard. */
    path: [
      { x: meadowEast, z: 3 },
      { x: 13.4, z: 4.2 },
      { x: 19, z: 8.2 },
      { x: 22.6, z: 7.6 },
      { x: 24, z: 4.4 },
    ],
    halfWidth: 1.2,
  },
  /** Where the heroes begin: outside the door. In the space of the hut. */
  start: [
    { x: -1, z: 3.4 },
    { x: 1, z: 3.4 },
  ],
  /**
   * The hut is drawn when a hero is nearer than this to the middle of the yard,
   * in metres. Between the two it fades, so it does not pop.
   */
  seen: { all: 17.5, none: 21.5 },
};
export type Home = typeof HOME;
export type HomeZone = "lane" | "yard" | "door" | "hut";

const NEAR = 1e-9;
const { door, inside, yard, outline, blocks } = layout;
/** Half the body of a hero with a little air, as the kit counts it. */
const HERO = door.stop;
const xs = inside.polygon.map((p) => p[0]),
  zs = inside.polygon.map((p) => p[1]);
const ROOM = {
  x0: Math.min(...xs),
  x1: Math.max(...xs),
  z0: Math.min(...zs),
  z1: Math.max(...zs),
};
/** The walls and the low roof, seen from above. */
const WALLS = {
  x0: outline[0][0],
  x1: outline[1][0],
  z0: outline[2][1],
  z1: outline[0][1],
};
/** The kit gives the way through the door only as a text, in inside.note. */
const DOOR = {
  x0: door.x - door.width / 2 + HERO,
  x1: door.x + door.width / 2 - HERO,
  z0: ROOM.z1,
  z1: WALLS.z1 + HERO,
};
/** A hero who walks at the wall this near to the opening is led to it. Metres. */
const LEAD = 0.7;
type Rect = typeof ROOM;
type Block = { x: number; z: number; w?: number; d?: number; r?: number; yaw?: number };
const isIndoors = (b: Block) => b.x > WALLS.x0 && b.x < WALLS.x1 && b.z > WALLS.z0 && b.z < WALLS.z1;
const hearth = blocks.find((b) => b.id === "hearth")!;
/**
 * The kit leaves a gap of 3 cm between the hearth and each bed, and a place
 * behind the bed that is as thin. A hero would vanish in it, so it is closed.
 */
const NOOKS: readonly Block[] = [-1, 1].map((side) => {
  const from = hearth.w! / 2,
    to = ROOM.x1 + HERO;
  return { x: hearth.x + (side * (from + to)) / 2, z: hearth.z, w: to - from, d: hearth.d };
});
const FURNITURE: readonly Block[] = [...blocks.filter(isIndoors), ...NOOKS];
const OUTDOORS: readonly Block[] = [
  ...blocks.filter((b) => !isIndoors(b)),
  {
    x: (WALLS.x0 + WALLS.x1) / 2,
    z: (WALLS.z0 + WALLS.z1) / 2,
    w: WALLS.x1 - WALLS.x0,
    d: WALLS.z1 - WALLS.z0,
  },
];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const same = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z) < NEAR;
const clampTo = (r: Rect, p: Point) => ({ x: clamp(p.x, r.x0, r.x1), z: clamp(p.z, r.z0, r.z1) });

/** The nearest place outside a block, or the same place. */
function outside(b: Block, p: Point): Point {
  if (b.r) {
    const dx = p.x - b.x,
      dz = p.z - b.z,
      d = Math.hypot(dx, dz),
      r = b.r + HERO;
    if (d >= r) return p;
    return d ? { x: b.x + (dx / d) * r, z: b.z + (dz / d) * r } : { x: b.x, z: b.z + r };
  }
  const c = Math.cos(b.yaw ?? 0),
    s = Math.sin(b.yaw ?? 0),
    dx = p.x - b.x,
    dz = p.z - b.z;
  // In the space of the box: u along its width, v along its depth.
  let u = dx * c - dz * s,
    v = dx * s + dz * c;
  const w = b.w! / 2,
    d = b.d! / 2,
    nu = clamp(u, -w, w),
    nv = clamp(v, -d, d),
    gap = Math.hypot(u - nu, v - nv);
  if (gap >= HERO) return p;
  if (gap > 0) {
    // Round the corner, straight at a side.
    u = nu + ((u - nu) / gap) * HERO;
    v = nv + ((v - nv) / gap) * HERO;
  } else if (w - Math.abs(u) < d - Math.abs(v)) u = (u < 0 ? -1 : 1) * (w + HERO);
  else v = (v < 0 ? -1 : 1) * (d + HERO);
  return { x: b.x + u * c + v * s, z: b.z - u * s + v * c };
}

/** One piece of floor: its own edge, and the things that stand on it. */
interface Area {
  zone: HomeZone;
  edge(p: Point): Point;
  blocks: readonly Block[];
}
const onArea = (a: Area, p: Point) =>
  same(a.edge(p), p) && a.blocks.every((b) => same(outside(b, p), p));
/** The nearest free place of one area, or null in a corner that has none. */
function settle(a: Area, p: Point): Point | null {
  let q = a.edge(p);
  for (let round = 0; round < 24; round++) {
    if (onArea(a, q)) return q;
    for (const b of a.blocks) q = outside(b, q);
    q = a.edge(q);
  }
  return null;
}

/**
 * The way through the door is only 1.4 m wide for the middle of a hero, and one
 * millimetre beside it is wall. A child who walks straight at the door must get
 * in, so what the wall stops turns into a step to the side, to the opening.
 */
function lead(from: Point, to: Point, stopped: Point): Point {
  const over = Math.abs(stopped.x - door.x) - (DOOR.x1 - door.x),
    side = Math.sign(stopped.x - door.x),
    push = to.z - from.z,
    atFront = push < 0 && Math.abs(stopped.z - DOOR.z1) < 1e-6,
    atRoom = push > 0 && Math.abs(stopped.z - DOOR.z0) < 1e-6;
  if (over <= 0 || over > LEAD || !(atFront || atRoom)) return stopped;
  if ((to.x - from.x) * side > 1e-9) return stopped; // wants to go away from it
  const rest = Math.abs(to.z - stopped.z);
  return { x: stopped.x - side * Math.min(rest, over), z: stopped.z };
}

export function createHome(place: Home = HOME) {
  const { position: at, yaw, lane } = place;
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const toLocal = (p: Point) => {
    const x = p.x - at.x,
      z = p.z - at.z;
    return { x: x * c - z * s, z: z * c + x * s };
  };
  const toWorld = (p: Point) => ({ x: at.x + p.x * c + p.z * s, z: at.z + p.z * c - p.x * s });
  const path = lane.path.map(toLocal);
  let length = 0;
  const parts = path.slice(1).map((b, i) => {
    const a = path[i],
      long = Math.hypot(b.x - a.x, b.z - a.z),
      part = { a, long, ux: (b.x - a.x) / long, uz: (b.z - a.z) / long, from: length };
    length += long;
    return part;
  });
  const along = (part: (typeof parts)[number], p: Point) =>
    clamp((p.x - part.a.x) * part.ux + (p.z - part.a.z) * part.uz, 0, part.long);
  const radius = yard.radius - yard.stop;
  /** Two of them that touch have a piece of floor in common. */
  const areas: Area[] = [
    { zone: "hut", edge: (p) => clampTo(ROOM, p), blocks: FURNITURE },
    { zone: "door", edge: (p) => clampTo(DOOR, p), blocks: [] },
    {
      zone: "yard",
      edge(p) {
        const dx = p.x - yard.x,
          dz = p.z - yard.z,
          d = Math.hypot(dx, dz);
        return d <= radius
          ? p
          : { x: yard.x + (dx / d) * radius, z: yard.z + (dz / d) * radius };
      },
      blocks: OUTDOORS,
    },
    // Each part of the lane has round ends, so a bend has no gap.
    ...parts.map((part): Area => ({
      zone: "lane",
      edge(p) {
        const t = along(part, p),
          x = part.a.x + part.ux * t,
          z = part.a.z + part.uz * t,
          d = Math.hypot(p.x - x, p.z - z);
        return d <= lane.halfWidth
          ? p
          : {
              x: x + ((p.x - x) / d) * lane.halfWidth,
              z: z + ((p.z - z) / d) * lane.halfWidth,
            };
      },
      blocks: [],
    })),
  ];
  const areaOf = (l: Point) => areas.find((a) => onArea(a, l));

  /** Metres along the lane from the meadow. All of it in the yard and in the hut. */
  function progress(p: Point) {
    const l = toLocal(p),
      zone = areaOf(l)?.zone;
    if (!zone) return 0;
    if (zone !== "lane") return length;
    let best = 0,
      least = Infinity;
    for (const part of parts) {
      const t = along(part, l),
        d = Math.hypot(l.x - part.a.x - part.ux * t, l.z - part.a.z - part.uz * t);
      if (d < least) {
        least = d;
        best = part.from + t;
      }
    }
    return best;
  }
  const middle = toWorld(yard);
  return {
    place,
    length,
    toLocal,
    toWorld,
    middle,
    start: place.start.map(toWorld),
    /** A hero can stand here. */
    free: (p: Point) => !!areaOf(toLocal(p)),
    zone: (p: Point): HomeZone | null => areaOf(toLocal(p))?.zone ?? null,
    /** Where a step may end. It slides along walls and furniture. */
    constrain(from: Point, to: Point): Point {
      const a = toLocal(from),
        b = toLocal(to);
      if (areaOf(b)) return { x: to.x, z: to.z };
      const mine = areas.filter((area) => onArea(area, a));
      let best: Point | null = null,
        least = Infinity;
      for (const area of mine.length ? mine : areas) {
        const q = settle(area, b);
        if (!q) continue;
        const d = Math.hypot(q.x - b.x, q.z - b.z);
        if (d < least) {
          least = d;
          best = q;
        }
      }
      return best ? toWorld(lead(a, b, best)) : { x: from.x, z: from.z };
    },
    progress,
    /** 0 is day, 1 is night. Night is complete before the gate of the yard. */
    night(p: Point) {
      const k = clamp((progress(p) - 0.5) / (length - 4), 0, 1);
      return k * k * (3 - 2 * k);
    },
    /** The floor. meadow: the height at the start of the lane. */
    height: (p: Point, meadow: number) => meadow + (at.y - meadow) * (progress(p) / length),
    /** How much of the hut the picture shows for heroes who stand here, 0 to 1. */
    seen(heroes: readonly Point[]) {
      const d = Math.min(...heroes.map((p) => Math.hypot(p.x - middle.x, p.z - middle.z))),
        k = clamp((place.seen.none - d) / (place.seen.none - place.seen.all), 0, 1);
      return k * k * (3 - 2 * k);
    },
  };
}
export type HomeFloor = ReturnType<typeof createHome>;

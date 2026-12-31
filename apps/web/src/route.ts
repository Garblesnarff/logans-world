/**
 * The walkable route from the hut over Windfall Meadow and down the blue stairs
 * to the first room. Pure math: no rendering, no browser, no rounding.
 *
 * The far sides of the portals are not on it: far.ts has their floor.
 *
 * Five areas touch: home with its lane, the meadow, a straight road, the
 * entrance and the first room. A step may end in any of them. The entrance kit
 * owns its own floor line and widths, the room kit and the hut kit own their
 * walls. Home is in home.ts.
 */
import {
  WALK,
  constrain as kitConstrain,
  foot as kitFoot,
  height as kitHeight,
} from "../../../assets/environments/blue-entrance/gate.js";
import { createHome, type HomeZone } from "./home";
import { farAt, walkFar } from "./far";
import { layout, walk } from "./roomFloor";
import {
  constrain as arenaConstrain,
  height as meadowHeight,
  obstacle,
  tree,
} from "./arena";

/**
 * PROVISIONAL. Logan has not decided the world layout. Everything about where
 * the entrance sits is in this one record. Move it here and the road, the
 * floor, the bounds and the night follow.
 */
export const PLACE = {
  /** World position of the entrance threshold, in metres. */
  position: { x: 7.4, y: 1.5, z: -28 },
  /** Turn round Y in radians. At 0 the stairs run away from the locked cameras. */
  yaw: 0,
  join: {
    /** Where the road leaves the meadow. World, on the edge of its walkable area. */
    from: { x: 7.4, z: -9.7 },
    /** Where the road meets the terrace. Entrance space. */
    to: { x: 0, z: WALK.south },
    halfWidth: 1.2,
    /** How far the road's walkable strip reaches into both neighbours. */
    overlap: 0.5,
  },
  /**
   * The first room, in entrance space: the place that the room publishes. Its
   * cubes line up with the world, so the entrance must stand at a quarter turn.
   */
  room: {
    x: layout.join.position[0],
    y: layout.join.position[1],
    z: layout.join.position[2],
  },
};
export type Place = typeof PLACE;
export type Zone = "meadow" | "road" | "terrace" | "stairs" | "landing" | "room" | "far" | HomeZone;
type Point = { x: number; z: number };

export const isHome = (zone: Zone): zone is HomeZone =>
  zone === "lane" || zone === "yard" || zone === "door" || zone === "hut";
const NEAR = 1e-9;
const same = (a: Point, b: Point) =>
  Math.abs(a.x - b.x) < NEAR && Math.abs(a.z - b.z) < NEAR;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const turn = (p: Point, yaw: number) => {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  return { x: p.x * c + p.z * s, z: p.z * c - p.x * s };
};

export function createRoute(place: Place = PLACE, home = createHome()) {
  const { position: at, yaw, join, room } = place;
  /** The tree goes below the ground after its defeat. Then heroes walk there. */
  let solid = [obstacle, tree];
  const meadowConstrain = (ox: number, oz: number, x: number, z: number) =>
    arenaConstrain(ox, oz, x, z, solid);
  const toLocal = (p: Point) => turn({ x: p.x - at.x, z: p.z - at.z }, -yaw);
  const toWorld = (p: Point) => {
    const t = turn(p, yaw);
    return { x: t.x + at.x, z: t.z + at.z };
  };
  /** The room is there. Until then the landing ends at its stone rail. */
  let below = false;
  const toRoom = (p: Point) => {
    const l = toLocal(p);
    return { x: l.x - room.x, z: l.z - room.z };
  };
  const fromRoom = (p: Point) => toWorld({ x: p.x + room.x, z: p.z + room.z });
  const start = join.from,
    end = toWorld(join.to);
  const length = Math.hypot(end.x - start.x, end.z - start.z);
  const along = { x: (end.x - start.x) / length, z: (end.z - start.z) / length };
  /** Distance along the road, and to the side of its middle line. */
  const onRoad = (p: Point) => {
    const dx = p.x - start.x,
      dz = p.z - start.z;
    return {
      along: dx * along.x + dz * along.z,
      side: dz * along.x - dx * along.z,
    };
  };
  const roadLimit = (p: Point) => {
    const r = onRoad(p),
      u = clamp(r.along, -join.overlap, length + join.overlap),
      w = clamp(r.side, -join.halfWidth, join.halfWidth);
    return {
      x: start.x + along.x * u - along.z * w,
      z: start.z + along.z * u + along.x * w,
    };
  };

  /**
   * Where a step may end. The gate blocks the tunnel until it is passable.
   * open: the road to the stairs is there. homely: the lane to the hut is there.
   */
  function constrain(
    from: Point,
    to: Point,
    open: boolean,
    passable: boolean,
    homely = false,
  ): Point {
    const far = farAt(from);
    if (far) return walkFar(far, from, to);
    const meadow = (a: Point, b: Point) => meadowConstrain(a.x, a.z, b.x, b.z);
    const field = meadow(from, to);
    // The drills, and a route that has not loaded, keep the old meadow edge.
    if ((!open && !homely) || same(field, to)) return field;
    const entrance = (a: Point, b: Point) => {
      const l = kitConstrain(toLocal(a), toLocal(b), passable);
      // The floor of the room takes over at the last step.
      return toWorld(below ? { x: l.x, z: Math.max(l.z, room.z) } : l);
    };
    const chamber = (a: Point, b: Point) => fromRoom(walk(toRoom(a), toRoom(b)));
    const road = (_: Point, b: Point) => roadLimit(b);
    const down = open ? [road, entrance, ...(below ? [chamber] : [])] : [],
      others = homely ? [...down, home.constrain] : down;
    if (others.some((area) => same(area(from, to), to))) return { x: to.x, z: to.z };
    // Slide along the edge of an area the player already stands in.
    const areas = [meadow, ...others];
    const mine = areas.filter((area) => same(area(from, from), from));
    let best = field,
      least = Infinity;
    for (const area of mine.length ? mine : areas) {
      const p = area(from, to),
        d = Math.hypot(p.x - to.x, p.z - to.z);
      if (d < least) {
        least = d;
        best = p;
      }
    }
    return best;
  }

  function zone(p: Point): Zone {
    const l = toLocal(p);
    if (farAt(p)) return "far";
    if (same(meadowConstrain(p.x, p.z, p.x, p.z), p)) return "meadow";
    const homely = home.zone(p);
    if (homely) return homely;
    if (onRoad(p).along < length) return "road";
    if (l.z > WALK.ramp[0]) return "terrace";
    if (below && l.z <= room.z) return "room";
    return l.z > WALK.ramp[1] ? "stairs" : "landing";
  }

  function floor(p: Point, line: (z: number) => number) {
    const where = zone(p);
    if (where === "far") return 0;
    if (where === "meadow") return meadowHeight(p.z);
    if (where === "room") return at.y + room.y + layout.floor.y;
    if (where === "road") {
      const a = meadowHeight(start.z),
        u = clamp(onRoad(p).along / length, 0, 1);
      return a + (at.y - a) * u;
    }
    if (isHome(where)) return home.height(p, meadowHeight(home.place.lane.path[0].z));
    return at.y + line(toLocal(p).z);
  }
  /** Metres walked past the meadow edge to the stairs. Zero in the meadow, at home and behind a portal. */
  function progress(p: Point) {
    const where = zone(p);
    if (where === "meadow" || where === "far" || isHome(where)) return 0;
    if (where === "road") return clamp(onRoad(p).along, 0, length);
    return length + Math.max(0, join.to.z - toLocal(p).z);
  }
  /** 0 is day, 1 is night. Night is complete before the threshold. */
  function night(p: Point) {
    const k = clamp((progress(p) - 0.5) / (length + 4), 0, 1);
    return k * k * (3 - 2 * k);
  }
  return {
    place,
    home,
    setTree(stands: boolean) {
      solid = stands ? [obstacle, tree] : [obstacle];
    },
    /** Opens the way from the last step into the room. */
    setRoom(there: boolean) {
      below = there;
    },
    toRoom,
    fromRoom,
    length,
    start,
    end,
    toLocal,
    toWorld,
    constrain,
    zone,
    progress,
    night,
    /** Even line of the floor, for the camera and for rules. */
    height: (p: Point) => floor(p, kitHeight),
    /** Where feet are drawn: on the treads. At most 0.105 m from height. */
    foot: (p: Point) => floor(p, kitFoot),
    /** Metres below the threshold. */
    depth: (p: Point) => {
      const where = zone(p);
      return where === "stairs" || where === "landing" || where === "room"
        ? -kitHeight(toLocal(p).z)
        : 0;
    },
    /** At the rail of the landing, while there is no room behind it. */
    atStop: (p: Point) => zone(p) === "landing" && toLocal(p).z < WALK.north + 1.8,
  };
}
export type Route = ReturnType<typeof createRoute>;

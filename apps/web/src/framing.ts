/**
 * What the shared camera must show beside the heroes. The solver frames bodies,
 * so each of these points is the foot of one more body. Pure math.
 * The far sides need none: the locked views show the heroes and the whole portal.
 */
import { layout } from "./roomFloor";
import type { Route } from "./route";

type Vec3 = { x: number; y: number; z: number };
const smooth = (x: number) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

/**
 * How much a tall window needs help to show all three portals, 0 to 1. It comes
 * on the way down the stairs, and goes at a portal or the gold: there the thing
 * in front of the heroes is what counts, and they must not be small.
 */
export function wideNeed(heroes: readonly Vec3[], aspect: number, route: Route) {
  const down = Math.min(...heroes.map((p) => route.depth(p))) / -route.place.room.y,
    z = heroes.reduce((n, p) => n + route.toRoom(p).z, 0) / heroes.length;
  return smooth((1.3 - aspect) / 0.4) * smooth(down) * smooth((z + 8.2) / 4.7);
}
export function alsoSee(
  heroes: readonly Vec3[],
  aspect: number,
  route: Route,
): Vec3[] {
  const k = wideNeed(heroes, aspect, route);
  if (!k) return [];
  // From the middle of the heroes, where a point changes nothing, to its place.
  const mid = { x: 0, y: 0, z: 0 };
  for (const p of heroes) for (const a of ["x", "y", "z"] as const) mid[a] += p[a] / heroes.length;
  return layout.portals.look.map(([x, z]) => {
    const at = route.fromRoom({ x, z });
    return {
      x: mid.x + (at.x - mid.x) * k,
      y: mid.y + (route.height(at) - mid.y) * k,
      z: mid.z + (at.z - mid.z) * k,
    };
  });
}
/** Entrance space: a step of the stairs between the gate and the room. */
const CUT = { x: 0, y: -2.6, z: -8 };
/**
 * That camera stands so far back that the gate is between it and the heroes.
 * What is nearer than this many metres, along the way that it looks, is then
 * not drawn: the gate and the upper stairs.
 */
export function cutAway(
  eye: Vec3,
  target: Vec3,
  need: number,
  route: Route,
  heroes: readonly Vec3[] = [],
) {
  if (!need) return 0;
  const { y } = route.place.position,
    at = route.toWorld(CUT),
    f = { x: target.x - eye.x, y: target.y - eye.y, z: target.z - eye.z },
    long = Math.hypot(f.x, f.y, f.z),
    deep = (p: Vec3) => ((p.x - eye.x) * f.x + (p.y - eye.y) * f.y + (p.z - eye.z) * f.z) / long,
    stairs = deep({ x: at.x, y: y + CUT.y, z: at.z });
  // The free view can stand anywhere. When the stairs are not between the camera
  // and the heroes, a cut would remove the room or the heroes: make none.
  if (heroes.some((p) => stairs > deep(p) - CLEAR)) return 0;
  return Math.max(0, need * stairs);
}
/** The cut stays at least this many metres short of the nearest hero. */
const CLEAR = 1;

/**
 * What the shared camera must show beside the heroes. The solver frames bodies,
 * so each of these points is the foot of one more body. Pure math.
 */
import { FAR, type Boss } from "./far";
import { layout } from "./roomFloor";
import type { Route } from "./route";

type Vec3 = { x: number; y: number; z: number };
const smooth = (x: number) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};
/** A body of 1.73 m that starts here ends at the top of the sign over the portal. */
const SIGN = 2.45;

export function alsoSee(
  heroes: readonly Vec3[],
  aspect: number,
  route: Route,
  far: Boss | null,
): Vec3[] {
  if (far) return [-0.9, 0.9].map((x) => ({ x: FAR[far].x + x, y: SIGN, z: FAR[far].z }));
  // A wide window shows the three portals from the foot of the stairs by itself.
  const floor = -route.place.room.y,
    down = Math.min(...heroes.map((p) => route.depth(p))) / floor,
    k = smooth((1.3 - aspect) / 0.4) * smooth(down);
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

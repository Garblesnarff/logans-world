/** Keeps a hero out of round things that stand on the floor. Pure math. */
import { TICKS_PER_SECOND } from "@logans-world/simulation";
import { WALK_SPEED_MPS } from "../../../packages/simulation/src/movement";

type Point = { x: number; z: number };
/** The most that a thing which grows or moves pushes a hero in one tick: walking speed. */
const PUSH = WALK_SPEED_MPS / TICKS_PER_SECOND;

export function pushOut(
  from: Point,
  to: Point,
  solids: readonly { centre: Point; radius: number }[],
): Point {
  let { x, z } = to;
  for (const { centre, radius } of solids) {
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
}

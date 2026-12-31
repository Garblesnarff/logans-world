/**
 * The far side of the three portals: where each small place lies in the world,
 * and where a hero may walk there. Pure math: no rendering, no browser.
 * Every size comes from the published layout of the room kit.
 */
import type { Boss } from "../../../assets/environments/first-room/first-room";
import { layout } from "./roomFloor";
import { pushOut } from "./pushOut";

type Point = { x: number; z: number };
export type { Boss };
const { arrival, portals } = layout;

/**
 * PROVISIONAL. Nobody walks to these places, so they only need to be far from
 * everything else and from each other. The portal stands at the origin of each,
 * and the party walks away from it along +Z, to the locked cameras. They stay
 * out of z < -20: there the cameras think that the party is on the blue stairs.
 */
export const FAR: Record<Boss, Point> = {
  tree: { x: 200, z: 0 },
  dragon: { x: 240, z: 0 },
  ice: { x: 280, z: 0 },
};
export const BOSSES = portals.list.map((p) => p.id);
/** Metres round the origin that belong to a place. */
const REACH = 12;

const { x: xs, z: zs } = arrival.walk;
const clamp = (v: number, [a, b]: readonly [number, number]) => Math.max(a, Math.min(b, v));
/** The two feet of each frame, moved from the wall of the room to the far side. */
const FEET = Object.fromEntries(
  portals.list.map((p) => {
    const c = Math.cos(p.yaw),
      s = Math.sin(p.yaw);
    return [
      p.id,
      p.solid.map((foot) => {
        const x = foot.x - p.x,
          z = foot.z - p.z;
        return {
          centre: { x: x * c - z * s, z: z * c + x * s - portals.gate.out },
          radius: foot.stop,
        };
      }),
    ];
  }),
) as Record<Boss, { centre: Point; radius: number }[]>;

/** The place under this point, or null. */
export const farAt = (p: Point): Boss | null =>
  BOSSES.find((b) => Math.hypot(p.x - FAR[b].x, p.z - FAR[b].z) < REACH) ?? null;
export const toFar = (b: Boss, p: Point) => ({ x: p.x - FAR[b].x, z: p.z - FAR[b].z });
export const fromFar = (b: Boss, p: Point) => ({ x: p.x + FAR[b].x, z: p.z + FAR[b].z });

/** Where a step ends: on the published floor, and outside the frame of the portal. */
export function walkFar(b: Boss, from: Point, to: Point): Point {
  const a = toFar(b, from);
  let p = toFar(b, to);
  for (let round = 0; round < 40; round++) {
    const q = pushOut(a, { x: clamp(p.x, xs), z: clamp(p.z, zs) }, FEET[b]);
    const moved = Math.hypot(q.x - p.x, q.z - p.z);
    p = q;
    if (moved < 1e-9) return round ? fromFar(b, p) : { x: to.x, z: to.z };
  }
  return { x: from.x, z: from.z };
}

export const obstacle = { x: 3.4, z: 0, r: 0.8 };
export const tree = { x: 0, z: -7, r: 0.8 };
/** The walkable meadow ends here. */
export const meadowEast = 8.7;
export const height = (z: number) => Math.max(0, Math.min(1.5, (-z - 2) / 2));
export function relative(x: number, z: number, yaw: number) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  return { x: x * c + z * s, z: z * c - x * s };
}
export function constrain(
  oldX: number,
  oldZ: number,
  x: number,
  z: number,
  solid = [obstacle, tree],
) {
  x = Math.max(-8.7, Math.min(meadowEast, x));
  z = Math.max(-9.7, Math.min(5.7, z));
  if (z < -2 && z > -5 && Math.abs(x) > 1.25) {
    if (oldZ >= -2) z = -2;
    else if (oldZ <= -5) z = -5;
    else x = Math.sign(oldX) * 1.25;
  }
  for (const o of solid) {
    const d = Math.hypot(x - o.x, z - o.z);
    if (d < o.r + 0.3) {
      const a = Math.atan2(z - o.z, x - o.x);
      x = o.x + Math.cos(a) * (o.r + 0.3);
      z = o.z + Math.sin(a) * (o.r + 0.3);
    }
  }
  return { x, z };
}

// Compare with the original held intent so a series of small stick turns
// can still release the old heading after a camera lock.
export function sameIntent(
  a: { x: number; z: number },
  b: { x: number; z: number },
) {
  return (
    a.x * b.x + a.z * b.z >
    Math.cos(Math.PI / 6) * Math.hypot(a.x, a.z) * Math.hypot(b.x, b.z)
  );
}

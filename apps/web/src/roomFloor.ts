/**
 * The floor of the first room, in the space of the room: metres, the origin is
 * the front edge of the last blue step, and +Z goes back up the stairs.
 * Pure math. Every number comes from the published layout of the room.
 */
import layout from "../../../assets/environments/first-room/layout.js";

export { layout };
type Point = { x: number; z: number };

const { margin } = layout.walk;
const seam = layout.seam;
/** The front of the ore wall. A hero stops before it or beside it. */
const ore = {
  west: seam.x - seam.size[0] / 2,
  east: seam.x + seam.size[0] / 2,
  south: seam.z + seam.stop,
};
const walls = layout.walls.path.slice(1).map(([bx, bz], i) => {
  const [ax, az] = layout.walls.path[i],
    length = Math.hypot(bx - ax, bz - az),
    ux = (bx - ax) / length,
    uz = (bz - az) / length;
  // The path runs from the right of the stairs round to the left of them.
  return { ax, az, ux, uz, length, nx: uz, nz: -ux };
});

/** Where a step to `to` ends. The open edge at z 0 leads up the stairs. */
export function walk(from: Point, to: Point): Point {
  let x = to.x,
    z = Math.min(to.z, 0);
  const inOre = () => x > ore.west && x < ore.east && z < ore.south;
  // Two walls that meet push in turn. Each round leaves half of the rest.
  for (let round = 0; round < 60; round++) {
    let moved = 0;
    if (inOre()) {
      const wasZ = z;
      // A hair of float drift past a side still counts as beside the wall.
      if (from.z < ore.south && from.x <= ore.west + 1e-6) x = ore.west;
      else if (from.z < ore.south && from.x >= ore.east - 1e-6) x = ore.east;
      else z = ore.south;
      moved += z - wasZ;
    }
    for (const w of walls) {
      const dx = x - w.ax,
        dz = z - w.az,
        along = dx * w.ux + dz * w.uz;
      if (along >= 0 && along <= w.length) {
        const gap = margin - (dx * w.nx + dz * w.nz);
        if (gap <= 0) continue;
        x += w.nx * gap;
        z += w.nz * gap;
        moved += gap;
      } else {
        // Round the corners that stand out into the room.
        const end = along < 0 ? 0 : w.length,
          ex = dx - w.ux * end,
          ez = dz - w.uz * end,
          d = Math.hypot(ex, ez);
        if (d >= margin || d === 0) continue;
        x += (ex / d) * (margin - d);
        z += (ez / d) * (margin - d);
        moved += margin - d;
      }
    }
    z = Math.min(z, 0);
    if (moved < 1e-12) break;
  }
  return { x, z };
}

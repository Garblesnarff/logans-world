/**
 * Where a hero can walk in the portal room: the ore, the walls, the frames of
 * the portals, and pillars that stand or lie. The game asks two parts in turn,
 * route.constrain and room.keepOut, and so does this file.
 */
import { describe, expect, test } from "bun:test";
import movement from "../../packages/content/data/movement.json";
import { layout, walk } from "./src/roomFloor";
import { roomPlay } from "./src/roomPlay";
import { createRoute } from "./src/route";

type Point = { x: number; z: number };
const STEP = movement.walkMps / 60,
  DODGE = movement.dodgeMps / 60;
/** STEPS=16000000 gives one million to each of the 16 sets of broken pillars. */
const STEPS = Number(process.env.STEPS ?? 1_000_000);
const TOLERANCE = 0.01;
const SETS = Array.from({ length: 16 }, (_, set) => layout.pillars.map((_, i) => !!(set & (1 << i))));
const { seam } = layout;
const FRAMES = layout.portals.list.flatMap((p) => p.solid);

function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Metres outside the walls, from the published polygon. Negative inside. */
function outside(p: Point) {
  const path = layout.walk.polygon;
  let worst = -Infinity;
  // The polygon is convex but for the two corners at the landing.
  for (let i = 0; i + 1 < path.length; i++) {
    const [ax, az] = path[i],
      dx = path[i + 1][0] - ax,
      dz = path[i + 1][1] - az,
      l = Math.hypot(dx, dz),
      along = ((p.x - ax) * dx + (p.z - az) * dz) / l;
    if (along >= 0 && along <= l) worst = Math.max(worst, -((p.x - ax) * dz - (p.z - az) * dx) / l);
  }
  return worst + layout.walk.margin;
}
/** How deep the middle of a hero is in something solid, in metres. */
function depth(p: Point, broken: readonly boolean[]) {
  const ore =
    Math.abs(p.x - seam.x) < seam.size[0] / 2 && p.z < seam.z + seam.stop
      ? Math.min(seam.size[0] / 2 - Math.abs(p.x - seam.x), seam.z + seam.stop - p.z)
      : 0;
  return {
    ore,
    wall: outside(p),
    frame: Math.max(...FRAMES.map((f) => f.stop - Math.hypot(p.x - f.x, p.z - f.z))),
    pillar: Math.max(
      ...layout.pillars.map(
        (o, i) => (broken[i] ? o.rubbleStop : o.stop) - Math.hypot(p.x - o.x, p.z - o.z),
      ),
    ),
  };
}
const worst = (p: Point, broken: readonly boolean[]) => Math.max(...Object.values(depth(p, broken)));

/** The room with these pillars broken by real swings. */
function room(broken: readonly boolean[]) {
  const route = createRoute();
  route.setRoom(true);
  const play = roomPlay(route);
  let tick = 0;
  layout.pillars.forEach((p, i) => {
    if (!broken[i]) return;
    const heroes = [
      { slot: 1 as const, ...route.fromRoom({ x: p.x, z: p.z + p.stop }) },
      { slot: 2 as const, ...route.fromRoom({ x: 0, z: -1 }) },
    ];
    for (let t = 0; t < 4 * 40; t++)
      play.step(
        ++tick,
        heroes,
        heroes.map((_, h) => ({
          look: Math.PI,
          swing: h === 0 && t % 40 === 0,
          shoot: false,
          dodging: false,
          pickaxe: true,
        })),
      );
  });
  expect(play.state.covers.map((c) => c.propId).sort()).toEqual(
    broken.flatMap((b, i) => (b ? ["pillar-" + i] : [])),
  );
  return (from: Point, to: Point): Point => {
    const a = route.fromRoom(from),
      b = route.constrain(a, route.fromRoom(to), true, true, true);
    return route.toRoom(route.zone(b) === "room" ? play.keepOut(a, b) : b);
  };
}
const START = { x: 0, z: -1.5 };
const GRID = 0.05;
const key = (p: Point) => Math.round(p.x / GRID) + "," + Math.round(p.z / GRID);
/** Every place of a 5 cm grid that a hero can walk to from the foot of the stairs. */
function reach(go: ReturnType<typeof room>) {
  const seen = new Map<string, Point>([[key(START), START]]),
    todo = [START];
  for (let p = todo.pop(); p; p = todo.pop())
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const to = { x: (Math.round(p.x / GRID) + dx) * GRID, z: (Math.round(p.z / GRID) + dz) * GRID };
      if (to.z > -0.05 || seen.has(key(to))) continue;
      const end = go(p, to);
      if (Math.hypot(end.x - to.x, end.z - to.z) > 1e-6) continue;
      seen.set(key(to), to);
      todo.push(to);
    }
  return seen;
}

describe("a hero in the portal room", () => {
  const rooms = SETS.map(room);

  test("the place where the frame of the dragon pushed a hero into the gold is safe", () => {
    for (const from of [{ x: 0.05, z: -9.25 }, { x: 0.02, z: -9.36 }, { x: 0, z: -9.3 }])
      for (let i = 0; i < 40; i++) {
        let p: Point = from;
        for (let t = 0; t < 60; t++) {
          const a = (i / 40) * Math.PI * 2;
          p = rooms[0](p, { x: p.x + Math.sin(a) * DODGE, z: p.z + Math.cos(a) * DODGE });
          expect(worst(p, SETS[0])).toBeLessThan(TOLERANCE);
        }
      }
  });

  test("a sweep of 5 cm: no step from any place ends in something solid, and every mat can be reached", () => {
    let steps = 0;
    SETS.forEach((broken, set) => {
      const go = rooms[set],
        places = reach(go);
      expect(places.size).toBeGreaterThan(20_000);
      for (const { mat, stand } of layout.portals.list)
        for (const spot of [mat, ...stand])
          expect([set, spot, places.has(key(spot))]).toEqual([set, spot, true]);
      let bad: unknown = null;
      for (const p of places.values())
        for (let a = 0; a < 4; a++) {
          const angle = (a / 4) * Math.PI * 2 + set,
            end = go(p, { x: p.x + Math.sin(angle) * DODGE, z: p.z + Math.cos(angle) * DODGE });
          steps++;
          if (end.z < 0 && worst(end, broken) > TOLERANCE) bad ??= { set, p, end, ...depth(end, broken) };
        }
      expect(bad).toBeNull();
    });
    expect(steps).toBeGreaterThan(1_000_000);
  }, 120_000);

  test(`${STEPS} random steps: never in the gold, a wall, a frame or a pillar, no jump, and never stuck`, () => {
    const report = { solid: 0, jump: 0, stuck: 0 };
    SETS.forEach((broken, set) => {
      const go = rooms[set],
        rand = random(82 + set),
        places = reach(go);
      let p: Point = START,
        angle = 0,
        step = STEP;
      for (let i = 0; i < STEPS / SETS.length; i++) {
        if (i % 30 === 0) {
          // Half of the walks go to a frame or the gold, where the corners are.
          const goal = rand() < 0.5 ? FRAMES[Math.floor(rand() * FRAMES.length)] : null;
          angle = goal ? Math.atan2(goal.x - p.x, goal.z - p.z) + rand() - 0.5 : rand() * Math.PI * 2;
          step = rand() < 0.3 ? DODGE : STEP;
        }
        const to = { x: p.x + Math.sin(angle) * step, z: Math.min(-0.01, p.z + Math.cos(angle) * step) },
          end = go(p, to);
        report.solid = Math.max(report.solid, worst(end, broken));
        report.jump = Math.max(report.jump, Math.hypot(end.x - p.x, end.z - p.z) / step);
        // From where they are, one step in some way brings them on.
        if (i % 97 === 0) {
          const free = [0, 1, 2, 3, 4, 5, 6, 7].filter((a) => {
            const q = go(end, {
              x: end.x + Math.sin((a * Math.PI) / 4) * STEP,
              z: end.z + Math.cos((a * Math.PI) / 4) * STEP,
            });
            return Math.hypot(q.x - end.x, q.z - end.z) > STEP * 0.5;
          });
          if (!free.length) report.stuck++;
          // And the place belongs to the floor that leads back to the stairs.
          let near = false;
          for (const dx of [-2, -1, 0, 1, 2])
            for (const dz of [-2, -1, 0, 1, 2])
              near ||= places.has(key({ x: end.x + dx * GRID, z: end.z + dz * GRID }));
          if (!near) report.stuck++;
        }
        p = end;
      }
    });
    if (process.env.STEPS) console.log(STEPS, report);
    expect(report.solid).toBeLessThan(TOLERANCE);
    expect(report.stuck).toBe(0);
    expect(report.jump).toBeLessThan(2.5);
  }, 900_000);
});

import { describe, expect, test } from "bun:test";
import {
  WALK,
  createGate,
  halfWidth,
} from "../../assets/environments/blue-entrance/gate.js";
import { constrain as meadow, height as meadowHeight } from "./src/arena";
import { PLACE, createRoute, type Place } from "./src/route";

const WALK_STEP = 4 / 60,
  DODGE_STEP = 8 / 60;
type Point = { x: number; z: number };
const route = createRoute();

/** Walks straight at a goal, one tick at a time. Returns every place on the way. */
function walk(r: typeof route, from: Point, goal: Point, passable = true, step = WALK_STEP) {
  const path = [from];
  let p = from;
  for (let i = 0; i < 2000; i++) {
    const dx = goal.x - p.x,
      dz = goal.z - p.z,
      d = Math.hypot(dx, dz);
    if (d < 1e-6) break;
    const k = Math.min(1, step / d);
    const next = r.constrain(p, { x: p.x + dx * k, z: p.z + dz * k }, true, passable);
    if (Math.hypot(next.x - p.x, next.z - p.z) < 1e-9) break;
    path.push((p = next));
  }
  return path;
}
const end = (path: Point[]) => path[path.length - 1];
function random(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}

describe("one walkable route", () => {
  test("leads from the meadow to the landing, and only down after the threshold", () => {
    const r = route;
    const path = [
      ...walk(r, { x: 7.4, z: -6 }, r.toWorld({ x: 0, z: 0.8 })),
      ...walk(r, r.toWorld({ x: 0, z: 0.8 }), r.toWorld({ x: 0, z: -30 })),
    ];
    expect(end(path).z).toBeCloseTo(r.toWorld({ x: 0, z: WALK.north }).z, 9);
    expect([...new Set(path.map(r.zone))]).toEqual([
      "meadow",
      "road",
      "terrace",
      "stairs",
      "landing",
    ]);
    const heights = path.map(r.height);
    expect(heights[0]).toBe(1.5);
    expect(heights[heights.length - 1]).toBeCloseTo(1.5 - 3.78, 9);
    heights.slice(1).forEach((h, i) => expect(h).toBeLessThanOrEqual(heights[i] + 1e-12));
    expect(r.atStop(end(path))).toBe(true);
    expect(r.atStop(path[0])).toBe(false);
    expect(r.depth(end(path))).toBeCloseTo(3.78, 9);
  });

  test("leads all the way home", () => {
    const up = walk(route, route.toWorld({ x: 0, z: WALK.north }), { x: 7.4, z: -7 });
    expect(end(up)).toEqual({ x: 7.4, z: -7 });
    expect(route.height(end(up))).toBe(1.5);
  });

  test("night falls with distance and is complete before the threshold", () => {
    expect(route.night({ x: 0, z: 0 })).toBe(0);
    expect(route.night({ x: 7.4, z: -9.7 })).toBe(0);
    expect(route.night(route.toWorld({ x: 0, z: 2 }))).toBe(1);
    let last = 0;
    for (let z = -9; z > -28; z -= 0.05) {
      const n = route.night({ x: 7.4, z });
      expect(n).toBeGreaterThanOrEqual(last);
      expect(n - last).toBeLessThan(0.02);
      last = n;
    }
    expect(last).toBe(1);
  });

  test("the closed gate stops both directions, the open gate stops neither", () => {
    const top = route.toWorld({ x: 0, z: 3 }),
      bottom = route.toWorld({ x: 0, z: -14 });
    for (const step of [WALK_STEP, DODGE_STEP]) {
      expect(route.toLocal(end(walk(route, top, bottom, false, step))).z).toBeCloseTo(WALK.mouth, 9);
      expect(end(walk(route, top, bottom, true, step))).toEqual(bottom);
      expect(end(walk(route, bottom, top, true, step))).toEqual(top);
    }
    const gate = createGate();
    expect(gate.passable).toBe(false);
    gate.wake();
    let opened = 0;
    for (let i = 1; i <= 60 * 20; i++) {
      gate.step(1 / 60, [top]);
      if (gate.passable && !opened) opened = i;
    }
    // Opens after 7.2 s of simulation and stays open: 20 s is past the kit's own closing time.
    expect(opened / 60).toBeGreaterThan(7.1);
    expect(opened / 60).toBeLessThan(7.3);
    expect(gate.passable).toBe(true);
  });

  test("a wild walk never leaves the floor, sticks, or jumps in height", () => {
    const rand = random(82),
      visited = new Set<string>();
    for (let run = 0; run < 24; run++) {
      let p: Point = run % 2 ? { x: 7.4, z: -8 } : route.toWorld({ x: 0, z: -run * 0.6 });
      let angle = 0;
      for (let tick = 0; tick < 3000; tick++) {
        if (tick % 45 === 0) angle = rand() * Math.PI * 2;
        const step = rand() < 0.3 ? DODGE_STEP : WALK_STEP;
        const next = route.constrain(
          p,
          { x: p.x + Math.sin(angle) * step, z: p.z + Math.cos(angle) * step },
          true,
          true,
        );
        const moved = Math.hypot(next.x - p.x, next.z - p.z);
        const zone = route.zone(next),
          l = route.toLocal(next);
        visited.add(zone);
        // The meadow has always pushed a player round its two round obstacles.
        if (zone !== "meadow") expect(moved).toBeLessThanOrEqual(step * 2 + 1e-9);
        expect(Math.abs(route.height(next) - route.height(p))).toBeLessThanOrEqual(moved * 0.51 + 1e-9);
        expect(Math.abs(route.foot(next) - route.height(next))).toBeLessThanOrEqual(0.1051);
        if (zone === "road") expect(Math.abs(next.x - 7.4)).toBeLessThanOrEqual(1.2 + 1e-9);
        if (["terrace", "stairs", "landing"].includes(zone)) {
          expect(Math.abs(l.x)).toBeLessThanOrEqual(halfWidth(l.z) + 1e-9);
          expect(l.z).toBeGreaterThanOrEqual(WALK.north - 1e-9);
        }
        p = next;
      }
      // Still free: some direction moves a full step.
      const free = Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4).some((a) => {
        const to = { x: p.x + Math.sin(a) * WALK_STEP, z: p.z + Math.cos(a) * WALK_STEP };
        const got = route.constrain(p, to, true, true);
        return Math.hypot(got.x - to.x, got.z - to.z) < 1e-9;
      });
      expect(free).toBe(true);
    }
    expect(visited.size).toBe(5);
  });

  test("the meadow keeps its old rules, and all of its old edge while the route is shut", () => {
    const rand = random(7);
    for (let i = 0; i < 20000; i++) {
      const raw = { x: rand() * 17.4 - 8.7, z: rand() * 15.4 - 9.7 };
      const from = meadow(raw.x, raw.z, raw.x, raw.z);
      const to = { x: from.x + (rand() - 0.5) * 0.26, z: from.z + (rand() - 0.5) * 0.26 };
      const old = meadow(from.x, from.z, to.x, to.z);
      expect(route.constrain(from, to, false, true)).toEqual(old);
      expect(route.height(old)).toBe(meadowHeight(old.z));
      if (from.z > -9.1) expect(route.constrain(from, to, true, true)).toEqual(old);
    }
    // Beside the road the edge is still an edge.
    expect(route.constrain({ x: 0, z: -9.7 }, { x: 0, z: -9.8 }, true, true).z).toBe(-9.7);
  });

  test("moves as one record: another place and turn still join up", () => {
    const moved: Place = {
      ...PLACE,
      position: { x: -24, y: 0, z: 4 },
      yaw: Math.PI / 2,
      join: { ...PLACE.join, from: { x: -8.7, z: 4 } },
    };
    const r = createRoute(moved);
    const path = walk(r, { x: -8, z: 4 }, r.toWorld({ x: 0, z: -14 }));
    expect(end(path).x).toBeCloseTo(r.toWorld({ x: 0, z: -14 }).x, 6);
    expect(r.height(end(path))).toBeCloseTo(-3.78, 9);
    expect(new Set(path.map(r.zone)).size).toBe(5);
  });
});

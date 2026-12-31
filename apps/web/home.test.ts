import { describe, expect, test } from "bun:test";
import { free as kitFree } from "../../assets/environments/hut/hut.js";
import { HOME, createHome, hut } from "./src/home";
import { FULL, HOLD, SPELL, WAKE_PIPS, healthy, homePlay, stepHealth, wingAt } from "./src/homePlay";
import { constrain as meadow } from "./src/arena";
import { createRoute, isHome } from "./src/route";

type Point = { x: number; z: number };
const WALK_STEP = 4 / 60,
  DODGE_STEP = 8 / 60;
const home = createHome(),
  route = createRoute();
const HERO = hut.door.stop;
const at = (x: number, z: number) => home.toWorld({ x, z });

function random(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
/** Written again here, and not taken from home.ts: how deep the body is in a thing, or 0. */
function deep(l: Point, b: { x: number; z: number; w?: number; d?: number; r?: number; yaw?: number }) {
  const dx = l.x - b.x,
    dz = l.z - b.z;
  if (b.r) return Math.max(0, b.r + HERO - Math.hypot(dx, dz));
  const a = b.yaw ?? 0,
    u = Math.abs(dx * Math.cos(a) - dz * Math.sin(a)) - b.w! / 2,
    v = Math.abs(dx * Math.sin(a) + dz * Math.cos(a)) - b.d! / 2;
  if (u <= 0 && v <= 0) return HERO + Math.min(-u, -v);
  return Math.max(0, HERO - Math.hypot(Math.max(u, 0), Math.max(v, 0)));
}
const [[left, front], [right], [, back]] = [hut.outline[0], hut.outline[1], hut.outline[2]];
/** On which side of the wall. The door is on both. */
function side(l: Point) {
  if (l.x > left && l.x < right && l.z < front && l.z > back)
    return Math.abs(l.x) <= hut.door.width / 2 - HERO + 1e-9 && l.z > -0.36 ? "door" : "in";
  return "out";
}
function walk(from: Point, goals: readonly Point[], step = WALK_STEP) {
  const path = [from];
  let p = from;
  for (const goal of goals)
    for (let i = 0; i < 4000; i++) {
      const dx = goal.x - p.x,
        dz = goal.z - p.z,
        d = Math.hypot(dx, dz);
      if (d < 1e-6) break;
      const k = Math.min(1, step / d),
        next = route.constrain(p, { x: p.x + dx * k, z: p.z + dz * k }, true, true, true);
      if (Math.hypot(next.x - p.x, next.z - p.z) < 1e-9) break;
      path.push((p = next));
    }
  return path;
}
const last = <V,>(list: readonly V[]) => list[list.length - 1];
const LANE = HOME.lane.path;

describe("the floor of home", () => {
  test("a 5 cm sweep: each place is free or gets a near free place, as the kit says", () => {
    let floor = 0;
    for (let x = -11; x <= 11; x += 0.05)
      for (let z = -13; z <= 7; z += 0.05) {
        const p = at(x, z),
          l = { x, z };
        const ok = home.free(p);
        if (ok) {
          floor++;
          for (const b of hut.blocks) expect(deep(l, b)).toBeLessThan(1e-6);
        }
        // The kit has its own answer for previews. The two differ only by a hair at an edge.
        if (z < 4 && ok !== kitFree(l)) {
          const near = [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => kitFree({ x: x + i * 0.06, z: z + j * 0.06 })));
          // Behind a corner of the wall the kit is square and this floor is round.
          const corner =
            Math.abs(Math.abs(x) - right) <= HERO + 0.06 &&
            (Math.abs(z - front) <= HERO + 0.06 || Math.abs(z - back) <= HERO + 0.06);
          // Between the hearth and a bed the kit has a gap of 3 cm. It is closed here.
          const nook = z < -5.8 && z > -7.4 && Math.abs(x) > 1.25 && Math.abs(x) < 3.35;
          if (nook && z < -6) expect(ok).toBe(false);
          else if (!nook && !corner) expect(near).toContain(ok);
        }
        // From a free place, a step to here ends on the floor and never jumps.
        if (!ok) continue;
        for (let a = 0; a < 8; a++) {
          const to = {
            x: p.x + Math.sin((a * Math.PI) / 4) * DODGE_STEP,
            z: p.z + Math.cos((a * Math.PI) / 4) * DODGE_STEP,
          };
          const got = home.constrain(p, to);
          if (!Number.isFinite(got.x + got.z)) throw new Error(`NaN at ${x}, ${z}`);
          if (!home.free(got)) throw new Error(`off the floor at ${x}, ${z}`);
          if (Math.hypot(got.x - p.x, got.z - p.z) >= 0.3) throw new Error(`jump at ${x}, ${z}`);
        }
      }
    expect(floor).toBeGreaterThan(50000);
  }, 60_000);

  test("the same sweep over the lane and its join with the meadow", () => {
    for (let x = 7; x <= 26; x += 0.05)
      for (let z = -1; z <= 11; z += 0.05) {
        const p = { x, z },
          on = home.free(p) || (() => { const m = meadow(x, z, x, z); return m.x === x && m.z === z; })();
        if (!on) continue;
        for (let a = 0; a < 8; a++) {
          const to = {
            x: x + Math.sin((a * Math.PI) / 4) * DODGE_STEP,
            z: z + Math.cos((a * Math.PI) / 4) * DODGE_STEP,
          };
          const got = route.constrain(p, to, true, true, true);
          if (!Number.isFinite(got.x + got.z)) throw new Error(`NaN at ${x}, ${z}`);
          if (Math.hypot(got.x - x, got.z - z) >= 0.3) throw new Error(`jump at ${x}, ${z}`);
          if (route.height(got) !== 0) throw new Error(`height at ${x}, ${z}`);
        }
      }
  }, 60_000);

  test("500,000 wild steps: no escape, no wall or furniture crossed, no stuck place, every part visited", () => {
    const rand = random(129),
      zones: Record<string, number> = {};
    let p = home.start[0],
      angle = 0,
      still = 0;
    for (let tick = 0; tick < 500_000; tick++) {
      if (tick % 40 === 0) angle = rand() * Math.PI * 2;
      // Now and then a goal, or a random walk almost never finds the door.
      if (tick % 4000 < 400) {
        const l = home.toLocal(p),
          goal =
            tick % 8000 < 4000
              ? side(l) === "out" && l.z < 1.4
                ? { x: l.x < 0 ? -7 : 7, z: 3 }
                : Math.abs(l.x) > 0.3 && side(l) === "out"
                  ? { x: 0, z: 2.2 }
                  : { x: 0, z: -3 }
              : side(l) === "out"
                ? { x: 0, z: 5 }
                : { x: 0, z: 3 };
        angle = Math.atan2(goal.x - l.x, goal.z - l.z);
      }
      const step = rand() < 0.3 ? DODGE_STEP : WALK_STEP;
      const next = route.constrain(
        p,
        { x: p.x + Math.sin(angle) * step, z: p.z + Math.cos(angle) * step },
        true,
        true,
        true,
      );
      const moved = Math.hypot(next.x - p.x, next.z - p.z);
      if (!Number.isFinite(moved)) throw new Error("NaN");
      const zone = route.zone(next);
      zones[zone] = (zones[zone] ?? 0) + 1;
      if (isHome(zone)) {
        if (moved >= 0.3) throw new Error(`jump of ${moved}`);
        if (!home.free(next)) throw new Error("escaped");
        const was = side(home.toLocal(p)),
          is = side(home.toLocal(next));
        if ((was === "in" && is === "out") || (was === "out" && is === "in"))
          throw new Error("through a wall");
        const l = home.toLocal(next);
        for (const b of hut.blocks) if (deep(l, b) > 1e-6) throw new Error(`in ${b.id}`);
      }
      still = moved < 1e-4 ? still + 1 : 0;
      if (tick % 50 === 0 || still > 5) {
        const free = Array.from({ length: 16 }, (_, i) => (i * Math.PI) / 8).some((a) => {
          const to = { x: next.x + Math.sin(a) * WALK_STEP, z: next.z + Math.cos(a) * WALK_STEP },
            got = route.constrain(next, to, true, true, true);
          return Math.hypot(got.x - next.x, got.z - next.z) > WALK_STEP * 0.9;
        });
        if (!free) throw new Error(`stuck at ${next.x}, ${next.z}`);
      }
      p = next;
    }
    for (const zone of ["hut", "door", "yard", "lane", "meadow"]) expect(zones[zone]).toBeGreaterThan(500);
  }, 60_000);

  test("walls, furniture and the fence stop a hero who leans on them, and the door does not", () => {
    const from = at(0, -3);
    const lean = (x: number, z: number, start = from) => home.toLocal(last(walk(start, [at(x, z)])));
    const [basket] = hut.blocks.filter((b) => b.id === "basket");
    const by = lean(basket.x, basket.z);
    expect(Math.hypot(by.x - basket.x, by.z - basket.z)).toBeCloseTo(basket.r! + HERO, 2);
    expect(lean(0, -20).z).toBeCloseTo(hut.blocks[2].z + hut.blocks[2].d! / 2 + HERO, 6); // the hearth
    expect(lean(-9, -3.6, at(-2, -3.6)).x).toBeCloseTo(hut.inside.polygon[0][0], 6);
    expect(lean(4, -3, at(4.8, 1.4)).z).toBeGreaterThan(front);
    // From behind and from both sides the house is closed.
    for (const [x, z] of [[0, -10], [-7, -4], [7, -4]])
      expect(side(lean(0, -4, at(x, z)))).toBe("out");
    const out = lean(0, -30, at(8, -2));
    expect(Math.hypot(out.x - hut.yard.x, out.z - hut.yard.z)).toBeLessThan(hut.yard.radius);
    expect(lean(0, 3).z).toBeCloseTo(3, 6);
  });

  test("who walks straight at the door gets in and out, also one shoulder beside it", () => {
    for (const x of [-1.35, -0.9, -0.681, 0, 0.681, 1.2]) {
      const press = (from: Point, dz: number) => {
        let p = from;
        for (let i = 0; i < 90; i++) p = route.constrain(p, { x: p.x, z: p.z + dz }, true, true, true);
        return home.toLocal(p);
      };
      expect(side(press(at(x, 2), -WALK_STEP))).toBe("in");
      expect(press(at(x, -1), WALK_STEP).z).toBeGreaterThan(front + HERO);
    }
    // Farther away it is a wall, and who wants to go away from the door may.
    const past = (dx: number) => home.toLocal(last(walk(at(1.2, 1.4), [at(1.2 + dx, 1.4 - 2)])));
    expect(past(3).x).toBeGreaterThan(3); // until the counter stops the hero
    expect(side(home.toLocal(last(walk(at(2, 2), [at(2, 0)]))))).toBe("out");
  });

  test("two heroes walk from the door over the lane to the tree and the stairs, and back in", () => {
    home.start.forEach((start, i) => {
      const o = i ? 0.4 : -0.4;
      const there = walk(start, [
        at(o, 5),
        ...[...LANE].reverse().slice(1),
        { x: 6, z: 3 },
        { x: o, z: 1 },
        { x: o, z: -5.4 },
        { x: 7.4, z: -5.6 },
        { x: 7.4 + o, z: -43 },
      ]);
      expect([...new Set(there.map(route.zone))]).toEqual([
        "yard", "lane", "meadow", "road", "terrace", "stairs", "landing",
      ]);
      const back = walk({ x: 6, z: 3 }, [...LANE, at(o, 3), at(o, 0), at(o, -3), at(o * 1.5, -4.9)]);
      expect([...new Set(back.map(route.zone))]).toEqual(["meadow", "lane", "yard", "door", "hut"]);
      expect(wingAt(home.toLocal(last(back)))).toBe(i);
      for (const path of [there, back])
        path.slice(1).forEach((p, n) => {
          expect(Math.hypot(p.x - path[n].x, p.z - path[n].z)).toBeLessThan(0.3);
          expect(Math.abs(home.night(p) - home.night(path[n]))).toBeLessThan(0.02);
        });
    });
  });

  test("home is shut in the drills, and the old meadow edge comes back", () => {
    const edge = { x: 8.7, z: 3 },
      over = { x: 8.8, z: 3 };
    expect(route.constrain(edge, over, true, true, false)).toEqual(edge);
    expect(route.constrain(edge, over, false, true, true)).toEqual(over);
    // The way home is there before the stairs have loaded. The road is not.
    expect(route.constrain({ x: 7.4, z: -9.7 }, { x: 7.4, z: -9.8 }, false, true, true).z).toBe(-9.7);
  });

  test("night at home, day in the meadow, and the hut is hidden from the middle of the meadow", () => {
    for (const p of home.start) expect(home.night(p)).toBe(1);
    expect(home.night(at(0, -4))).toBe(1);
    expect(home.night(LANE[LANE.length - 1])).toBe(1);
    expect(home.night(LANE[0])).toBe(0);
    expect(home.night({ x: 0, z: 0 })).toBe(0);
    for (const p of home.start) expect(route.night(p)).toBe(0);
    expect(home.seen(home.start)).toBe(1);
    // One hero at home is enough to draw it.
    expect(home.seen([{ x: 0, z: -7 }, home.start[1]])).toBe(1);
    expect(home.seen([{ x: -1, z: 0 }, { x: 1, z: 0 }])).toBe(0);
    expect(home.seen([{ x: -2, z: -5.4 }, { x: 2, z: -5.4 }])).toBe(0);
    expect(home.seen([route.toWorld({ x: 0, z: 0 })])).toBe(0);
  });

  test("moves as one record: another place and a quarter turn still join up", () => {
    const moved = createHome({
      ...HOME,
      position: { x: -30, y: 0, z: 2 },
      yaw: Math.PI / 2,
      lane: { ...HOME.lane, path: [{ x: -8.7, z: 2 }, { x: -24.5, z: 2 }] },
    });
    const r = createRoute(undefined, moved);
    let p: Point = { x: -8, z: 2 };
    for (let i = 0; i < 500; i++)
      p = r.constrain(p, { x: p.x - WALK_STEP, z: p.z }, true, true, true);
    expect(moved.zone(p)).toBe("hut");
    expect(moved.toLocal(moved.toWorld({ x: 1, z: 2 })).x).toBeCloseTo(1, 9);
  });
});

describe("hearts and the warm rug", () => {
  test("a hurt hero is well after the hold and not one tick before", () => {
    let health = stepHealth(healthy(), { damage: 1 }).health;
    expect(health).toEqual({ pips: FULL - 1, hold: 0 });
    for (let i = 1; i < HOLD; i++) {
      const next = stepHealth(health, { warm: true });
      expect(next.event).toBe(i === 1 ? "warm" : null);
      expect(next.health).toEqual({ pips: FULL - 1, hold: i });
      health = next.health;
    }
    expect(stepHealth(health, { warm: true })).toEqual({ health: healthy(), event: "healed" });
  });
  test("a spell of the tree in the meadow never takes the last pip, so the fight goes on", () => {
    let health = healthy();
    for (const pips of [2, 1, 1, 1]) {
      const next = stepHealth(health, { damage: SPELL.pips, leaves: SPELL.leaves });
      expect(next).toEqual({ health: { pips, hold: 0 }, event: "hurt" });
      health = next.health;
    }
  });
  test("a step off the rug or a new hit starts the hold again", () => {
    const hurt = { pips: 1, hold: HOLD - 1 };
    expect(stepHealth(hurt, { warm: false })).toEqual({ health: { pips: 1, hold: 0 }, event: "cold" });
    expect(stepHealth({ pips: 2, hold: 40 }, { warm: true, damage: 1 }).health).toEqual({ pips: 1, hold: 0 });
  });
  test("a healthy hero on the rug has nothing to wait for", () => {
    expect(stepHealth(healthy(), { warm: true })).toEqual({ health: healthy(), event: null });
  });
  test("the third hit knocks out, and the hero wakes up on the own wing of the rug", () => {
    const play = homePlay(home),
      far = [{ x: -2, z: -5 }, { x: 2, z: -5 }];
    play.reset(far);
    expect(play.night).toBe(0);
    for (const pips of [2, 1]) {
      expect(play.step(far, [0, 1]).out).toEqual([]);
      expect(play.heroes.map((h) => h.pips)).toEqual([FULL, pips]);
    }
    const { out, changes } = play.step(far, [0, 1]);
    expect(out).toEqual([{ hero: 1, to: at(hut.heal[1].x, hut.heal[1].z) }]);
    expect(changes).toContainEqual({ type: "roof", off: true });
    expect(play.heroes[1]).toEqual({ pips: WAKE_PIPS, hold: 0 });
    expect(play.knockouts).toEqual([0, 1]);
    // Night falls in steps, also after this jump.
    expect(play.night).toBeCloseTo(0.02, 9);
    const now = [far[0], out[0].to];
    for (let i = 0; i < HOLD; i++) play.step(now, [0, 0]);
    expect(play.heroes[1].pips).toBe(FULL);
    expect(play.healed).toEqual([0, 1]);
    expect(play.night).toBe(1);
  });
  test("each hero can use each wing, both at the same time, and the picture hears of it", () => {
    const play = homePlay(home),
      wings = [at(hut.heal[1].x, hut.heal[1].z), at(hut.heal[0].x, hut.heal[0].z)];
    play.reset(wings);
    play.step([at(0, 3), at(1, 3)], [1, 2]);
    expect(play.step(wings, [0, 0]).changes.filter((c) => c.type === "warm")).toEqual([
      { type: "warm", hero: 0, at: hut.heal[1] },
      { type: "warm", hero: 1, at: hut.heal[0] },
    ]);
    expect(play.step([at(0, 3), wings[1]], [0, 0]).changes).toContainEqual({ type: "cold", hero: 0 });
    // Beside the rug there is no heat.
    expect(wingAt({ x: 0, z: -2 })).toBe(-1);
  });
  test("the door opens for a hero who comes near, the roof for one who is in, and both close again", () => {
    const play = homePlay(home),
      far = at(0, 5);
    play.reset([far, far]);
    const seen: string[] = [];
    for (const path of [walk(far, [at(0, -3)]), walk(at(0, -3), [far])])
      for (const p of path)
        for (const c of play.step([p, far], [0, 0]).changes)
          seen.push(c.type === "door" ? `door ${c.open}` : c.type === "roof" ? `roof ${c.off}` : c.type);
    expect(seen).toEqual(["door true", "roof true", "roof false", "door false"]);
    // Wild steps on the step of the door do not make the roof flicker.
    let flips = 0;
    for (let i = 0; i < 100; i++)
      flips += play.step([at(0, i % 2 ? 0.05 : -0.05), far], [0, 0]).changes.filter((c) => c.type === "roof").length;
    expect(flips).toBe(1);
  });
});

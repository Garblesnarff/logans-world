import { describe, expect, test } from "bun:test";
import * as T from "three";
import mining from "../../packages/content/data/mining.json";
import movement from "../../packages/content/data/movement.json";
import kitSounds from "../../assets/audio/first-sounds/sounds.json";
import pickaxe from "../../assets/models/golden-pickaxe/pickaxe.json";
import { solveCamera } from "./src/camera";
import { bindMotion } from "./src/motion";
import { layout, walk } from "./src/roomFloor";
import { roomPlay, type HeroInput } from "./src/roomPlay";
import { swingTurn } from "./src/roomView";
import { PLACE, createRoute } from "./src/route";
import { timing } from "./src/shot";

type Point = { x: number; z: number };
const STEP = movement.walkMps / 60,
  DODGE = movement.dodgeMps / 60;
const NORTH = Math.PI;
const STRIKE = mining.windupTicks,
  SWING = mining.windupTicks + mining.strikeTicks + mining.recoverTicks;

/** Distance from the wall path. The published polygon, checked on its own. */
function toWalls(p: Point) {
  const path = layout.walk.polygon;
  let best = Infinity;
  for (let i = 0; i + 1 < path.length; i++) {
    const [ax, az] = path[i],
      dx = path[i + 1][0] - ax,
      dz = path[i + 1][1] - az,
      t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(p.x - ax - dx * t, p.z - az - dz * t));
  }
  return best;
}
function inside(p: Point) {
  const path = layout.walk.polygon;
  let odd = false;
  for (let i = 0, j = path.length - 1; i < path.length; j = i++) {
    const [ax, az] = path[i],
      [bx, bz] = path[j];
    if (az > p.z !== bz > p.z && p.x < ((bx - ax) * (p.z - az)) / (bz - az) + ax) odd = !odd;
  }
  return odd;
}
function random(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}

/** The room with two heroes who stand where the test puts them. */
function scene() {
  const route = createRoute();
  route.setRoom(true);
  const room = roomPlay(route);
  let tick = 0;
  /** Before the second ore cube, and out of everybody's way. */
  const heroes = [
    { slot: 1 as const, ...route.fromRoom({ x: -1.26, z: -9.2 }) },
    { slot: 2 as const, ...route.fromRoom({ x: 0, z: -2 }) },
  ];
  const idle: HeroInput = { look: NORTH, swing: false, shoot: false, dodging: false, pickaxe: true };
  function step(...changes: Partial<HeroInput>[]) {
    return room.step(++tick, heroes, [0, 1].map((i) => ({ ...idle, ...changes[i] })));
  }
  const run = (n: number) => Array.from({ length: n }, () => step()).flat();
  return {
    route,
    room,
    heroes,
    step,
    run,
    get tick() {
      return tick;
    },
    /** One whole swing of hero 1. */
    swing() {
      return [...step({ swing: true }), ...run(SWING)];
    },
    put(i: number, p: Point) {
      Object.assign(heroes[i], route.fromRoom(p));
    },
    cube: (id: string) => {
      const i = room.props.findIndex((p) => p.propId === id);
      return { ...room.state.breakables.props[i], removed: room.cores[i].removed };
    },
  };
}

describe("the floor of the room", () => {
  test("a wild walk stays inside the published walls and before the ore", () => {
    const rand = random(82);
    let far = { x: 0, z: 0 };
    for (let run = 0; run < 12; run++) {
      let p: Point = { x: 0, z: -2 },
        angle = 0;
      for (let tick = 0; tick < 4000; tick++) {
        if (tick % 40 === 0) angle = rand() * Math.PI * 2;
        const step = rand() < 0.3 ? DODGE : STEP;
        const next = walk(p, { x: p.x + Math.sin(angle) * step, z: p.z + Math.cos(angle) * step });
        expect(Math.hypot(next.x - p.x, next.z - p.z)).toBeLessThanOrEqual(step * 2 + 1e-9);
        if (next.z < 0) expect(inside(next)).toBe(true);
        expect(toWalls(next)).toBeGreaterThanOrEqual(layout.walk.margin - 1e-9);
        if (Math.abs(next.x - layout.seam.x) < layout.seam.size[0] / 2 - 1e-9)
          expect(next.z).toBeGreaterThanOrEqual(layout.seam.z + layout.seam.stop - 1e-9);
        // A place where a hero can stand does not move them.
        const still = walk(next, next);
        expect(Math.hypot(still.x - next.x, still.z - next.z)).toBeLessThan(1e-9);
        p = next;
        far = { x: Math.max(far.x, Math.abs(p.x)), z: Math.min(far.z, p.z) };
      }
    }
    // It went to the side walls and to the back wall.
    expect(far.x).toBeCloseTo(5 - layout.walk.margin, 6);
    expect(far.z).toBeCloseTo(-10 + layout.walk.margin, 6);
  });

  test("the stairs lead into the room and back, and only when the room is there", () => {
    const route = createRoute();
    const go = (from: Point, to: Point) => {
      const path = [from];
      for (let i = 0, p = from; i < 2000; i++) {
        const d = Math.hypot(to.x - p.x, to.z - p.z);
        if (d < 1e-6) break;
        const k = Math.min(1, STEP / d);
        p = route.constrain(p, { x: p.x + (to.x - p.x) * k, z: p.z + (to.z - p.z) * k }, true, true);
        path.push(p);
      }
      return path;
    };
    const top = route.toWorld({ x: 0, z: 0.5 }),
      goal = route.fromRoom({ x: 0.5, z: -8 });
    expect(route.zone(go(top, goal).at(-1)!)).toBe("landing");
    expect(route.atStop(go(top, goal).at(-1)!)).toBe(true);
    route.setRoom(true);
    const down = go(top, goal);
    expect(down.at(-1)!.x).toBeCloseTo(goal.x, 6);
    expect(down.at(-1)!.z).toBeCloseTo(goal.z, 6);
    expect([...new Set(down.map(route.zone))]).toEqual(["terrace", "stairs", "room"]);
    down.slice(1).forEach((p, i) => {
      expect(Math.abs(route.height(p) - route.height(down[i]))).toBeLessThan(0.03);
      expect(route.atStop(p)).toBe(false);
    });
    expect(route.height(goal)).toBeCloseTo(PLACE.position.y + layout.join.position[1], 9);
    expect(route.foot(goal)).toBe(route.height(goal));
    expect(route.night(goal)).toBe(1);
    const up = go(goal, top);
    expect(up.at(-1)!.z).toBeCloseTo(top.z, 6);
    // Beside the stairs the open edge is still an edge.
    const side = route.fromRoom({ x: 1.6, z: -0.02 });
    expect(route.toRoom(route.constrain(side, { x: side.x, z: side.z + 0.1 }, true, true)).z).toBeLessThanOrEqual(1e-9);
  });

  test("a turned entrance keeps the cubes on its walls, and a skew one is refused", () => {
    const turned = createRoute({ ...PLACE, yaw: Math.PI / 2 });
    const room = roomPlay(turned);
    const { minMm } = room.props[0],
      core = turned.fromRoom(layout.pillars[0]);
    expect(minMm.x + 256).toBe(Math.round(core.x * 1000));
    expect(minMm.z + 256).toBe(Math.round(core.z * 1000));
    expect(() => roomPlay(createRoute({ ...PLACE, yaw: 0.3 }))).toThrow("quarter turn");
  });
});

describe("mining in the room", () => {
  test("without the pickaxe a swing does nothing", () => {
    const s = scene();
    s.step({ swing: true, pickaxe: false });
    expect(s.room.state.swings[0].phase).toBe("idle");
    s.run(60);
    expect(s.room.state.partyGold).toBe(0);
    expect(s.room.cores.map((c) => c.removed)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(s.room.moments).toEqual([]);
  });

  test("the ore breaks on the strike tick, each hit goes deeper, and the fourth gives the bonus", () => {
    const s = scene();
    const changes = s.step({ swing: true });
    expect(changes).toEqual([{ type: "swing", slot: 1 }]);
    expect(s.run(STRIKE - 1)).toEqual([]);
    const hit = s.step();
    expect(hit).toHaveLength(1);
    expect(hit[0]).toMatchObject({ type: "cut", cube: 5, swing: 1, ratio: 0.75 });
    expect(s.room.state.goldBySlot).toEqual({ 1: mining.goldPerOreCut, 2: 0 });
    s.run(SWING);
    let removed = s.cube("ore-1").removed,
      depth = (hit[0] as { cell: { z: number } }).cell.z;
    // The blow comes from the south, so the first cut is on the front of the cube.
    expect(depth).toBe(511);
    for (let i = 2; i <= 4; i++) {
      const cut = s.swing().find((c) => c.type === "cut") as { cell: { z: number } };
      expect(cut.cell.z).toBeLessThan(depth);
      expect(s.cube("ore-1").removed).toBeGreaterThan(removed);
      depth = cut.cell.z;
      removed = s.cube("ore-1").removed;
    }
    expect(s.cube("ore-1").broken).toBe(true);
    expect(s.room.state.partyGold).toBe(4 * mining.goldPerOreCut + mining.oreBreakBonusGold);
    expect(s.cube("ore-2").integrity).toBe(100);
    // An empty place gives nothing more.
    s.swing();
    expect(s.room.state.partyGold).toBe(65);
  });

  test("a swing at any place of the gold wall gives gold", () => {
    const { x, size, z, stop } = layout.seam;
    for (const slot of [0, 1])
      for (let at = x - size[0] / 2; at <= x + size[0] / 2 + 1e-9; at += 0.05) {
        const s = scene();
        s.put(1 - slot, { x: 3, z: -1 });
        s.put(slot, { x: at, z: z + stop });
        s.step(...[0, 1].map((i) => ({ swing: i === slot })));
        s.run(SWING);
        expect([at, s.room.state.partyGold]).toEqual([at, mining.goldPerOreCut]);
      }
  });

  test("the pickaxe is shared: both heroes swing at once and one gets the bonus", () => {
    const s = scene();
    s.put(1, { x: -1.2, z: -9.1 });
    for (let i = 0; i < 2; i++) {
      s.step({ swing: true }, { swing: true });
      s.run(SWING);
    }
    expect(s.cube("ore-1").broken).toBe(true);
    const { goldBySlot, partyGold } = s.room.state;
    expect(partyGold).toBe(65);
    expect(goldBySlot[1] + goldBySlot[2]).toBe(65);
    expect(Math.min(goldBySlot[1], goldBySlot[2])).toBe(20);
  });

  test("a dodge before the strike stops the swing, a dodge after it is too late", () => {
    const s = scene();
    s.step({ swing: true });
    s.run(STRIKE - 2);
    s.step({ dodging: true });
    s.run(60);
    expect(s.cube("ore-1").integrity).toBe(100);
    s.step({ swing: true });
    s.run(STRIKE);
    s.step({ dodging: true });
    expect(s.cube("ore-1").integrity).toBe(75);
  });

  test("a thrown ball does nothing to the ore and breaks a pillar", () => {
    const s = scene();
    s.step({ shoot: true });
    expect(s.room.shots[0].target).toBe(5);
    let flew = 0;
    for (let i = 0; i < 80; i++) {
      s.step();
      if (s.room.shots[0].flight) flew++;
    }
    expect(flew).toBeGreaterThan(0);
    expect(s.cube("ore-1")).toMatchObject({ integrity: 100, removed: 0 });
    expect(s.room.state.partyGold).toBe(0);

    s.put(0, { x: 2.8, z: -2.6 });
    let removed = 0;
    for (let i = 1; i <= 4; i++) {
      s.step({ shoot: true });
      s.run(80);
      expect(s.cube("pillar-1").integrity).toBe(100 - 25 * i);
      expect(s.cube("pillar-1").removed).toBeGreaterThan(removed);
      removed = s.cube("pillar-1").removed;
    }
    expect(s.room.state.covers.map((c) => c.propId)).toEqual(["pillar-1"]);
    expect(s.room.state.partyGold).toBe(0);
    // A throw never aims at a cube that is already broken.
    const brokenTarget = s.room.shots[0].target;
    s.step({ shoot: true });
    expect(s.room.shots[0].target).not.toBe(brokenTarget);
  });

  test("a hero who slides along the side of the ore wall does not jump to its front", () => {
    const seam = layout.seam,
      west = seam.x - seam.size[0] / 2,
      south = seam.z + seam.stop;
    // Float drift can leave the hero a hair inside the side of the wall.
    for (const drift of [5e-15, 1e-12, -5e-15, 0]) {
      const from = { x: west + drift, z: south - 0.3 },
        to = walk(from, { x: from.x + 0.09, z: from.z - 0.02 });
      expect(Math.abs(to.z - (from.z - 0.02))).toBeLessThan(0.05);
      expect(to.x).toBeLessThanOrEqual(west + 1e-6);
    }
  });

  test("one body does one thing: no throw in a swing and no swing in a throw", () => {
    const s = scene();
    s.step({ swing: true });
    s.step({ shoot: true });
    expect(s.room.shots[0].age).toBe(0);
    s.run(SWING);
    s.step({ shoot: true });
    s.step({ swing: true });
    expect(s.room.state.swings[0].phase).toBe("idle");
    expect(timing[0].release).toBeGreaterThan(1);
  });

  test("four strikes turn a pillar into low cover that blocks with its published radius", () => {
    const s = scene();
    const { x, z } = layout.pillars[2],
      { stop, rubbleStop } = layout.pillars[2];
    const from = (d: number) => s.route.fromRoom({ x, z: z + d });
    /** Walks north into the pillar and says how near the middle the hero ends. */
    const press = (start: number, step: number) => {
      let p = from(start);
      for (let i = 0; i < 60; i++) p = s.room.keepOut(p, { x: p.x, z: p.z - step });
      return Math.hypot(p.x - from(0).x, p.z - from(0).z);
    };
    for (const step of [STEP, DODGE]) expect(press(2, step)).toBeCloseTo(stop, 9);
    s.put(0, { x, z: z + stop });
    for (let i = 0; i < 4; i++) s.swing();
    expect(s.cube("pillar-2").broken).toBe(true);
    expect(s.room.state.covers).toHaveLength(1);
    expect(s.room.state.covers[0].radius).toBe(rubbleStop);
    for (const step of [STEP, DODGE]) expect(press(2, step)).toBeCloseTo(rubbleStop, 9);
    // The hero who stood at the pillar is moved out at walking speed, with no jump.
    let p = from(stop),
      ticks = 0;
    for (; Math.hypot(p.x - from(0).x, p.z - from(0).z) < rubbleStop - 1e-9; ticks++) {
      const next = s.room.keepOut(p, p);
      expect(Math.hypot(next.x - p.x, next.z - p.z)).toBeLessThanOrEqual(STEP + 1e-9);
      p = next;
      expect(ticks).toBeLessThan(20);
    }
    expect(ticks).toBeGreaterThan(3);
    // The others still stand.
    expect(s.cube("pillar-1").broken).toBe(false);
  });

  test("every pillar can be broken, and no cover shuts a hero in", () => {
    for (const { id, x, z, rubbleStop } of layout.pillars) {
      const s = scene();
      s.put(0, { x, z: z + 0.7 });
      for (let i = 0; i < 4; i++) s.swing();
      expect(s.room.state.covers.map((c) => c.propId)).toEqual(["pillar-" + id]);
      // A ring round the rubble is free: walls do not push a hero back into it.
      for (let a = 0; a < 48; a++) {
        const p = {
          x: x + Math.cos((a / 24) * Math.PI) * (rubbleStop + 0.01),
          z: z + Math.sin((a / 24) * Math.PI) * (rubbleStop + 0.01),
        };
        const free = walk(p, p);
        expect(Math.hypot(free.x - p.x, free.z - p.z)).toBeLessThan(1e-9);
      }
    }
  });

  test("moments have their own id and the tick on which they happened", () => {
    const s = scene();
    s.swing();
    s.swing();
    const { moments } = s.room;
    expect(new Set(moments.map((m) => m.id)).size).toBe(moments.length);
    expect(moments.map((m) => [m.act, m.tick])).toEqual([
      ["swing", 1],
      ["ore", 1 + STRIKE],
      ["gold", 1 + STRIKE],
      ["swing", 2 + SWING],
      ["ore", 2 + SWING + STRIKE],
      ["gold", 2 + SWING + STRIKE],
    ]);
  });

  test("a reset gives the first state back, and the same play gives the same result", () => {
    const s = scene();
    const fresh = structuredClone(s.room.state);
    const play = () => {
      s.put(0, { x: -1.26, z: -9.2 });
      for (let i = 0; i < 3; i++) s.swing();
      s.put(0, { x: 2.8, z: -3.2 });
      for (let i = 0; i < 4; i++) s.swing();
      s.step({ shoot: true });
      s.run(10);
      return { state: structuredClone(s.room.state), removed: s.room.cores.map((c) => c.removed) };
    };
    const first = play();
    expect(first.state.covers).toHaveLength(1);
    s.room.reset();
    expect(s.room.state).toEqual(fresh);
    expect(s.room.cores.map((c) => c.removed)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(s.room.cores.every((c) => c.solid(256, 200, 511))).toBe(true);
    expect(s.room.moments).toEqual([]);
    expect(s.room.shots.map((x) => [x.age, x.flight])).toEqual([[0, null], [0, null]]);
    const start = scene();
    expect(start.room.state).toEqual(fresh);
    expect(play()).toEqual(first);
  });
});

describe("the picture of a swing", () => {
  const clip = (name: string, seconds: number) =>
    new T.AnimationClip(name, seconds, [
      new T.NumberKeyframeTrack(".position[y]", [0, seconds], [0, 1]),
    ]);
  function hero() {
    const m = bindMotion(
      new T.Group(),
      [clip("Idle", 2), clip("Walk", 0.5), clip("Dodge", 0.3), clip("Shoot", 0.5)],
      4,
      18,
    );
    m.addMining({ MineSwing: clip("MineSwing", 0.6), MineAway: clip("MineAway", 1 / 3) });
    return m;
  }
  test("the clip is on its strike pose on the strike tick, then the pickaxe goes away", () => {
    const m = hero();
    m.step(0, 0, 0);
    for (let age = 0; age <= STRIKE; age++) m.step(0, 0, 0, 0, age);
    expect(m.name).toBe("MineSwing");
    expect(m.time).toBeCloseTo(pickaxe.strike.tick / 60, 9);
    for (let age = STRIKE + 1; age < SWING; age++) m.step(0, 0, 0, 0, age);
    m.step(0, 0, 0);
    expect(m.name).toBe("MineAway");
    for (let i = 0; i < 25; i++) m.step(0, 0, 0);
    expect(m.name).toBe("Idle");
    // Without a swing it does not come back.
    m.step(0, 0, 0);
    expect(m.name).toBe("Idle");
  });
  test("walking and dodging do not wait for the pickaxe", () => {
    const m = hero();
    m.step(0, 0, 0, 0, SWING - 1);
    m.step(0.06, 0, 0);
    expect(m.name).toBe("Walk");
    m.step(0, 0, 0, 0, 3);
    m.step(0.1, 0, 17);
    expect(m.name).toBe("Dodge");
  });
  test("on the strike tick the published point is straight ahead of the hero", () => {
    for (const [i, who] of (["player-1", "player-2"] as const).entries()) {
      const { point, reach } = pickaxe.strike.heroes[who];
      const p = new T.Vector3(...point).applyAxisAngle(new T.Vector3(0, 1, 0), swingTurn(i, STRIKE));
      expect(p.x).toBeCloseTo(0, 2);
      expect(p.z).toBeCloseTo(-reach, 2);
      expect(swingTurn(i, -1)).toBe(0);
      for (let age = 0; age <= SWING; age++)
        expect(Math.abs(swingTurn(i, age) - swingTurn(i, age - 1))).toBeLessThan(0.07);
    }
  });
  test("the sound kit has every moment of the room, on the ticks of the rules", () => {
    for (const act of ["swing", "ore", "stone", "gold", "bonus", "collapse"] as const)
      expect(kitSounds.acts[act].cues.length).toBeGreaterThan(0);
    // The whoosh starts before the strike, and the hits start on it.
    expect(kitSounds.acts.swing.cues[0][0]).toBeLessThan(STRIKE);
    for (const act of ["ore", "stone"] as const) expect(kitSounds.acts[act].cues[0][0]).toBe(0);
  });
});

test("the high view does not tilt when both heroes walk from wall to wall in the room", () => {
  const route = createRoute();
  route.setRoom(true);
  const pitch = (x: number, z: number) => {
    const p = route.fromRoom({ x, z }),
      y = route.height(p);
    const { eye, target } = solveCamera({
      players: [{ x: p.x - 0.4, y, z: p.z }, { x: p.x + 0.4, y, z: p.z }],
      yaw: 0,
      pitch: 0,
      distance: 0,
      aspect: 16 / 9,
      mode: "high",
    });
    return Math.atan2(eye.y - target.y, eye.z - target.z);
  };
  const middle = pitch(0, -6);
  for (let x = -4.2; x <= 4.2; x += 0.2)
    for (const z of [-4.5, -7]) expect(pitch(x, z)).toBeCloseTo(middle, 6);
});

test("the gold of one tick is one gain at the cube, and it lasts one tick", () => {
  const s = scene();
  const gains: { amount: number; at: { x: number } }[][] = [];
  for (let i = 0; i < 4; i++) {
    s.step({ swing: true });
    for (let t = 0; t < SWING; t++) {
      s.step();
      if (s.room.gains.length) gains.push(s.room.gains.map((g) => ({ ...g })));
    }
  }
  // The fourth cut breaks the cube: the cut and the bonus are one gain.
  expect(gains.map((g) => g.map((x) => x.amount))).toEqual([
    [mining.goldPerOreCut],
    [mining.goldPerOreCut],
    [mining.goldPerOreCut],
    [mining.goldPerOreCut + mining.oreBreakBonusGold],
  ]);
  for (const [g] of gains) expect(s.room.centres).toContain(g.at as never);
  s.room.reset();
  expect(s.room.gains).toEqual([]);
});

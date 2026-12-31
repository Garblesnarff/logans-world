/** The bridge to the journey rules: places of heroes go in, portals and places come out. */
import { describe, expect, test } from "bun:test";
import data from "../../packages/content/data/journey.json";
import kitSounds from "../../assets/audio/first-sounds/sounds.json";
import { createJourney, stepJourney } from "../../packages/simulation/src/journey";
import { solveCamera } from "./src/camera";
import { BOSSES, FAR, farAt, fromFar, toFar, walkFar, type Boss } from "./src/far";
import { alsoSee, cutAway, wideNeed } from "./src/framing";
import { hintOf, nothingLearned, type Facts } from "./src/hudState";
import { CONFIG, PLACE_OF, journeyInput, journeyPlay, session, spotAt, type Party } from "./src/journeyPlay";
import { layout } from "./src/roomFloor";
import { createRoute } from "./src/route";

type Point = { x: number; z: number };
const HOLD = data.portalHoldTicks,
  { enter } = layout.portals.cues;
const portal = (b: Boss) => layout.portals.list.find((p) => p.id === b)!;

function party(start: Partial<Party> = {}, report: string[] = []) {
  const route = createRoute();
  route.setRoom(true);
  const trip = journeyPlay(route, report);
  const foot = [-0.8, 0.8].map((x) => route.fromRoom({ x, z: -1.5 }));
  const heroes: Point[] = foot.map((p) => ({ ...p }));
  const state: Party = { played: [true, true], pickaxe: 1, ready: true, ...start };
  let tick = 0;
  const s = {
    route,
    trip,
    heroes,
    state,
    get tick() {
      return tick;
    },
    step() {
      const moved = trip.step(++tick, heroes, state);
      moved?.at.forEach(({ x, z }, i) => Object.assign(heroes[i], { x, z }));
      return moved;
    },
    run(n: number) {
      for (let i = 0; i < n; i++) s.step();
    },
    put(i: number, room: Point) {
      heroes[i] = route.fromRoom(room);
    },
    foot(i: number) {
      heroes[i] = { ...foot[i] };
    },
    stand(b: Boss, ...who: number[]) {
      for (const i of who) s.put(i, portal(b).stand[i]);
    },
    /** The steps of the journey from home to the room. */
    arrive() {
      s.run(5);
      expect(trip.state.place).toBe("portalRoom");
      return s;
    },
    /** Ticks until the walk through the portal is over. */
    cross() {
      for (let i = 0; i < 200; i++) if (s.step()?.jump) return i + 1;
      throw new Error("nobody went through");
    },
  };
  return s;
}

describe("which spot a hero stands on", () => {
  const route = createRoute();
  route.setRoom(true);
  test("each mat is the spot of its own portal, up to its edge", () => {
    for (const b of BOSSES) {
      const { mat, stand } = portal(b),
        id = data.portals.find((p) => p.toPlace === PLACE_OF[b])!.id;
      for (const p of [mat, ...stand]) expect(spotAt(route, route.fromRoom(p))).toBe(id);
      expect(spotAt(route, route.fromRoom({ x: mat.x, z: mat.z + mat.r - 0.01 }))).toBe(id);
      expect(spotAt(route, route.fromRoom({ x: mat.x, z: mat.z + mat.r + 0.01 }))).toBeNull();
      const home = layout.arrival.mat;
      expect(spotAt(route, fromFar(b, home))).toBe(id + "-back");
      expect(spotAt(route, fromFar(b, { x: home.x, z: home.z + home.r + 0.01 }))).toBeNull();
    }
    expect(spotAt(route, { x: 0, z: 0 })).toBeNull();
  });
  test("the tree, the dragon on Mars and the ice boss have their own places", () => {
    expect(PLACE_OF).toEqual({ tree: "treeDungeon", dragon: "marsDungeon", ice: "iceDungeon" });
  });
});

describe("the portals in the room", () => {
  test("they sleep until the party comes in, and wake one after the other", () => {
    const s = party();
    s.heroes[0] = { x: 0, z: 0 };
    s.heroes[1] = { x: 1, z: 0 };
    s.run(10);
    expect(s.trip.state.place).toBe("road");
    expect(s.trip.portals().room).toEqual({ tree: "asleep", dragon: "asleep", ice: "asleep" });
    s.foot(0);
    s.run(1);
    expect(s.trip.state.place).toBe("stairs"); // one place for each tick
    s.run(1);
    expect(s.trip.portals().room).toEqual({ tree: "awake", dragon: "awake", ice: "awake" });
    const [a, b, c] = BOSSES.map(s.trip.wakeTick);
    expect([b - a, c - b]).toEqual([20, 20]);
  });
  test("they are awake without the pickaxe, because the data says always, and hero 1 then leads", () => {
    for (const b of BOSSES)
      expect(data.portals.find((p) => p.toPlace === PLACE_OF[b])!.requires).toBe("always");
    const s = party({ pickaxe: null }).arrive();
    expect(s.trip.portals()).toMatchObject({ leader: 0, room: { tree: "awake" } });
  });
  test("they sleep, and nobody can enter, while the far sides are not there", () => {
    const s = party({ ready: false }).arrive();
    s.stand("tree", 0, 1);
    s.run(HOLD * 3);
    expect(s.trip.portals().room.tree).toBe("asleep");
    expect(s.trip.state.place).toBe("portalRoom");
    expect(s.trip.moments).toEqual([]);
  });
});

describe("the leader chooses", () => {
  test("alone the leader only chooses, and the friend is called", () => {
    const s = party().arrive();
    s.stand("dragon", 0);
    s.run(HOLD * 5);
    expect(s.trip.portals().room).toEqual({ tree: "awake", dragon: "chosen", ice: "awake" });
    expect([s.trip.awaited(0), s.trip.awaited(1)]).toEqual([false, true]);
    expect(s.trip.debug()).toMatchObject({ place: "portalRoom", hold: 0, crossing: null });
    // At another portal the friend is not with the leader.
    s.stand("ice", 1);
    s.run(HOLD * 5);
    expect(s.trip.portals().room.ice).toBe("awake");
    expect(s.trip.awaited(1)).toBe(true);
    expect(s.trip.crossing).toBe(false);
  });
  test("the hero with the pickaxe is the leader, and the other one cannot choose", () => {
    const s = party({ pickaxe: 2 }).arrive();
    s.stand("tree", 0);
    s.run(HOLD * 2);
    expect(s.trip.portals()).toMatchObject({ leader: 1, room: { tree: "awake" } });
    s.foot(0);
    s.stand("tree", 1);
    s.step();
    expect(s.trip.portals().room.tree).toBe("chosen");
    expect(s.trip.awaited(0)).toBe(true);
  });
  test("both must stand there for the whole hold time, without a break", () => {
    const s = party().arrive();
    s.stand("tree", 0, 1);
    s.run(HOLD - 1);
    expect(s.trip.debug().hold).toBe(HOLD - 1);
    s.foot(1);
    s.step();
    expect(s.trip.debug().hold).toBe(0);
    s.stand("tree", 1);
    s.run(HOLD - 1);
    expect(s.trip.crossing).toBe(false);
    s.step();
    expect(s.trip.crossing).toBe(true);
    expect(s.trip.portals().room.tree).toBe("entering");
  });
});

describe("through a portal and back", () => {
  for (const b of BOSSES)
    test(`${b}: the party goes in on the cues, arrives on its own pad, and comes back the same way`, () => {
      const s = party().arrive();
      s.stand(b, 0, 1);
      s.run(HOLD);
      const from = s.heroes.map((p) => ({ ...p }));
      let last = from;
      for (let age = 1; age < enter.white; age++) {
        expect(s.step()!.jump).toBe(false);
        expect([s.trip.gone(0), s.trip.gone(1)]).toEqual([age >= enter.first, age >= enter.second]);
        // They walk in. Nobody jumps.
        s.heroes.forEach((p, i) => expect(Math.hypot(p.x - last[i].x, p.z - last[i].z)).toBeLessThan(0.12));
        last = s.heroes.map((p) => ({ ...p }));
      }
      const there = s.step()!;
      expect(there.jump).toBe(true);
      expect([s.trip.gone(0), s.trip.gone(1)]).toEqual([false, false]);
      expect(s.trip.state.place).toBe(PLACE_OF[b]);
      s.heroes.forEach((p, i) => {
        expect(farAt(p)).toBe(b);
        const l = toFar(b, p);
        expect([l.x, l.z]).toEqual([expect.closeTo(layout.arrival.from[i][0], 9), layout.arrival.from[i][1]]);
      });
      expect(there.at.map((p) => p.look)).toEqual([0, 0]); // the portal is behind them
      // They stand on the mat, but the way back waits until the leader has left it.
      s.run(HOLD * 3);
      expect(s.trip.crossing).toBe(false);
      expect(s.trip.portals().back).toBe("awake");
      s.heroes[0] = fromFar(b, { x: 0, z: 4 });
      s.step();
      s.heroes[0] = fromFar(b, { x: -0.4, z: 1.5 });
      s.step();
      expect(s.trip.portals().back).toBe("chosen");
      s.run(HOLD - 1);
      expect(s.trip.portals().back).toBe("entering");
      expect(s.cross()).toBe(enter.white);
      expect(s.trip.state.place).toBe("portalRoom");
      s.heroes.forEach((p, i) => {
        const l = s.route.toRoom(p);
        expect(Math.hypot(l.x - portal(b).stand[i].x, l.z - portal(b).stand[i].z)).toBeLessThan(1e-9);
      });
      expect(s.trip.portals().room[b]).toBe("awake");
      s.run(HOLD * 3);
      expect(s.trip.crossing).toBe(false);
      expect(s.trip.moments.map((m) => m.act)).toEqual(["arrive", "arrive"]);
      expect(new Set(s.trip.moments.map((m) => m.id)).size).toBe(2);
    });

  test("on the pad a hero stays on the published floor and outside the frame", () => {
    const { x, z } = layout.arrival.walk;
    let seed = 7;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const b of BOSSES) {
      let p = fromFar(b, layout.arrival.mat),
        angle = 0;
      const far = { x0: 9, x1: -9, z0: 9, z1: -9 };
      for (let i = 0; i < 40_000; i++) {
        if (i % 25 === 0) angle = rand() * Math.PI * 2;
        const q = walkFar(b, p, { x: p.x + Math.sin(angle) * 0.15, z: p.z + Math.cos(angle) * 0.15 }),
          l = toFar(b, q);
        expect(Math.hypot(q.x - p.x, q.z - p.z)).toBeLessThan(0.4);
        if (l.x < x[0] - 1e-9 || l.x > x[1] + 1e-9 || l.z < z[0] - 1e-9 || l.z > z[1] + 1e-9)
          throw new Error(`${b}: off the floor at ${JSON.stringify(l)}`);
        // The feet of the frame are on the line of the portal, as in the room.
        const { yaw, solid, x: px, z: pz } = portal(b);
        for (const foot of solid) {
          const side = (foot.x - px) * Math.cos(yaw) - (foot.z - pz) * Math.sin(yaw);
          expect(Math.hypot(l.x - side, l.z)).toBeGreaterThan(foot.stop - 0.01);
        }
        far.x0 = Math.min(far.x0, l.x);
        far.x1 = Math.max(far.x1, l.x);
        far.z0 = Math.min(far.z0, l.z);
        far.z1 = Math.max(far.z1, l.z);
        p = q;
      }
      expect([far.x0, far.x1, far.z0, far.z1].map((v) => +v.toFixed(9))).toEqual([...x, ...z]);
    }
  });
});

describe("one player", () => {
  test("who is alone: the hero who moved. Before that, hero 1", () => {
    expect(session([false, false])).toEqual({ count: 1, alone: 1 });
    expect(session([true, false])).toEqual({ count: 1, alone: 1 });
    expect(session([false, true])).toEqual({ count: 1, alone: 2 });
    expect(session([true, true])).toEqual({ count: 2, alone: null });
  });
  for (const alone of [0, 1] as const)
    for (const pickaxe of [null, 1, 2] as const)
      test(`hero ${alone + 1} alone, pickaxe ${pickaxe}: in and back, and the other hero comes along`, () => {
        const s = party({ played: [alone === 0, alone === 1], pickaxe });
        s.heroes[1 - alone] = { x: 0, z: 0 }; // still in the meadow
        s.arrive();
        s.stand("ice", alone);
        s.step();
        expect(s.trip.portals()).toMatchObject({ leader: alone, room: { ice: "chosen" } });
        expect([s.trip.awaited(0), s.trip.awaited(1)]).toEqual([false, false]);
        s.run(HOLD - 1);
        s.run(enter.white - 1);
        expect(s.trip.gone(alone)).toBe(true);
        expect(s.heroes[1 - alone]).toEqual({ x: 0, z: 0 });
        expect(s.step()!.jump).toBe(true);
        expect(s.heroes.map(farAt)).toEqual(["ice", "ice"]);
        s.heroes[alone] = fromFar("ice", { x: 0, z: 4 });
        s.step();
        s.heroes[alone] = fromFar("ice", layout.arrival.mat);
        s.run(HOLD);
        s.cross();
        expect(s.trip.state.place).toBe("portalRoom");
      });

  /**
   * The workaround in journeyInput(). `test.failing` is green while the rules
   * cannot do it. When issue #150 is done, this test turns red. Then report the
   * spots as they are, delete the workaround, and make these normal tests.
   */
  test.failing("ISSUE #150 IS DONE when this test turns red: delete the workaround in journeyInput()", () => {
    let state = { ...createJourney(CONFIG), place: "portalRoom" };
    for (let i = 0; i < HOLD; i++)
      state = stepJourney(state, { sessionHeroCount: 1, standingOn: { 2: "portal-tree" } }, CONFIG).state;
    expect(state.place).toBe("treeDungeon");
  });
  test("the workaround reports the lone hero at the slot that the rules ask for", () => {
    const spots = [null, "portal-tree"] as const;
    expect(journeyInput(spots, { played: [false, true], pickaxe: null }, 1)).toEqual({
      sessionHeroCount: 1,
      pickaxeHolder: null,
      standingOn: { 1: "portal-tree" },
    });
    expect(journeyInput(spots, { played: [true, true], pickaxe: null }, 1)).toEqual({
      sessionHeroCount: 2,
      pickaxeHolder: null,
      standingOn: { 1: null, 2: "portal-tree" },
    });
  });
});

describe("the bosses and the secret door", () => {
  test("normal play reports no boss", () => {
    const s = party().arrive();
    s.run(1000);
    expect(s.trip.debug()).toMatchObject({ bossesBeaten: [], raidAwake: false, doorOpen: false });
  });
  test("each reported boss lights its own mark, the third wakes the raid, and the door stays shut", () => {
    const s = party({}, ["tree", "mars", "ice"]);
    const seen: string[] = [];
    let raid = 0;
    for (let i = 0; i < 300; i++) {
      s.step();
      const { marks, doorOpen } = s.trip.portals(),
        now = BOSSES.filter((b) => marks[b]).join();
      if (now !== (seen.at(-1) ?? "")) seen.push(now);
      expect(s.trip.state.raidAwake).toBe(now === "tree,dragon,ice");
      if (s.trip.state.raidAwake) raid++;
      expect(doorOpen).toBe(false);
    }
    expect(raid).toBeGreaterThan(0);
    expect(seen).toEqual(["tree", "tree,dragon", "tree,dragon,ice"]);
    expect(s.trip.portals().room).toEqual({ tree: "beaten", dragon: "beaten", ice: "beaten" });
  });
  test("the raid cannot be reported from the room, so the door has no way to open yet", () => {
    const s = party({}, ["tree", "mars", "ice", "raid"]);
    s.run(400);
    expect(s.trip.debug()).toMatchObject({ raidAwake: true, doorOpen: false });
  });
});

test("Enter gives the first journey back, also from the middle of a walk through a portal", () => {
  const s = party({ pickaxe: 2 }, ["tree"]);
  const first = structuredClone([s.trip.debug(), s.trip.portals()]);
  const play = () => {
    s.arrive();
    s.stand("tree", 0, 1);
    s.run(HOLD + 30);
  };
  play();
  expect(s.trip.crossing).toBe(true);
  s.trip.reset();
  expect([s.trip.debug(), s.trip.portals()]).toEqual(first);
  expect(s.trip.moments).toEqual([]);
  expect([s.trip.gone(0), s.trip.gone(1)]).toEqual([false, false]);
  s.foot(0);
  s.foot(1);
  play();
  expect(s.trip.crossing).toBe(true);
});
test("home puts the portals to sleep, and a new trip wakes them again", () => {
  const s = party().arrive();
  s.heroes.splice(0, 2, ...s.route.home.start.map((p) => ({ ...p })));
  s.run(5);
  expect(s.trip.state.place).toBe("hut");
  expect(s.trip.portals().room.tree).toBe("asleep");
  s.foot(0);
  s.arrive();
  expect(s.trip.portals().room.tree).toBe("awake");
});

test("the friend whom the leader waits for sees the picture of a hero and a ring", () => {
  const hero = { pips: 3, pad: false, padWaits: false, danger: false, canThrow: true, canWake: false, canDig: true, rear: false, canHit: false, needsFriend: false, awaited: false };
  const facts: Facts = { heroes: [hero, { ...hero, awaited: true }], tree: null, fight: null, gold: 0, silver: 0, pickaxe: true, card: null };
  const learned = nothingLearned();
  learned.forEach((l) => l.add("move"));
  expect(hintOf(facts, 1, learned)).toBe("walk");
  expect(hintOf(facts, 0, learned)).toBe("swing");
});
test("the sound kit has the sound of an arrival", () => {
  expect(kitSounds.acts.arrive.cues).toEqual([[0, "room-arrive"]]);
});

describe("the camera", () => {
  const route = createRoute();
  route.setRoom(true);
  /** Where a point is on the screen, -1 to 1. */
  function screen(eye: Vec, target: Vec, aspect: number, p: Vec) {
    const len = Math.hypot(target.x - eye.x, target.y - eye.y, target.z - eye.z),
      f = { x: (target.x - eye.x) / len, y: (target.y - eye.y) / len, z: (target.z - eye.z) / len },
      side = Math.hypot(f.x, f.z),
      r = { x: -f.z / side, z: f.x / side },
      u = { x: -r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y },
      d = { x: p.x - eye.x, y: p.y - eye.y, z: p.z - eye.z },
      depth = d.x * f.x + d.y * f.y + d.z * f.z,
      tan = Math.tan((25 * Math.PI) / 180);
    return [(d.x * r.x + d.z * r.z) / depth / tan / aspect, (d.x * u.x + d.y * u.y + d.z * u.z) / depth / tan];
  }
  type Vec = { x: number; y: number; z: number };
  const see = (heroes: Vec[], mode: "low" | "high", aspect: number, extra = true) =>
    solveCamera({ players: [...heroes, ...(extra ? alsoSee(heroes, aspect, route) : [])], mode, aspect, yaw: 0, pitch: 0, distance: 0 });
  const { width, height } = layout.portals.gate;
  const inFrame = (at: number[]) => Math.max(...at.map(Math.abs)) <= 1;

  for (const mode of ["low", "high"] as const) {
    test(`${mode}: a tall window shows the three openings from the foot of the stairs`, () => {
      const heroes = [-0.8, 0.8].map((x) => ({ ...route.fromRoom({ x, z: -1.5 }), y: route.height(route.fromRoom({ x, z: -1.5 })) }));
      const corners = layout.portals.list.flatMap((p) =>
        [-1, 1].flatMap((side) =>
          [0, height].map((y) => ({
            ...route.fromRoom({ x: p.x + (side * Math.cos(p.yaw) * width) / 2, z: p.z - (side * Math.sin(p.yaw) * width) / 2 }),
            y: heroes[0].y + y,
          })),
        ),
      );
      const shown = (extra: boolean) => {
        const { eye, target } = see(heroes, mode, 390 / 844, extra);
        return corners.filter((c) => inFrame(screen(eye, target, 390 / 844, c))).length;
      };
      expect(shown(true)).toBe(corners.length);
      expect(shown(false)).toBeLessThan(corners.length);
      expect(alsoSee(heroes, 16 / 9, route)).toEqual([]);
    });
    test(`${mode}: from there the gate is cut away, and the room and the heroes are not`, () => {
      const aspect = 390 / 844,
        heroes = [-0.8, 0.8].map((x) => ({ ...route.fromRoom({ x, z: -1.5 }), y: route.height(route.fromRoom({ x, z: -1.5 })) })),
        { eye, target } = see(heroes, mode, aspect),
        cut = cutAway(eye, target, wideNeed(heroes, aspect, route), route, heroes),
        long = Math.hypot(target.x - eye.x, target.y - eye.y, target.z - eye.z),
        deep = (p: Vec) =>
          ((p.x - eye.x) * (target.x - eye.x) + (p.y - eye.y) * (target.y - eye.y) + (p.z - eye.z) * (target.z - eye.z)) / long;
      const { x, y, z } = route.place.position;
      for (const h of [0, 4]) expect(deep({ x, y: y + h, z })).toBeLessThan(cut); // the threshold of the gate
      for (const p of heroes) for (const h of [0, 1.73]) expect(deep({ ...p, y: p.y + h })).toBeGreaterThan(cut);
      expect(cutAway(eye, target, wideNeed(heroes, 16 / 9, route), route)).toBe(0);
      // The free view turned to the side or to the far end: the stairs are not in front
      // of the heroes, so nothing is cut. Before, the whole room vanished at 180 degrees.
      const mid = { x: (heroes[0].x + heroes[1].x) / 2, y: heroes[0].y + 1, z: (heroes[0].z + heroes[1].z) / 2 },
        back = Math.hypot(eye.x - mid.x, eye.z - mid.z),
        from = Math.atan2(eye.x - mid.x, eye.z - mid.z);
      for (const turn of [Math.PI / 2, Math.PI, -Math.PI / 2]) {
        const around = { x: mid.x + Math.sin(from + turn) * back, y: eye.y, z: mid.z + Math.cos(from + turn) * back };
        expect(cutAway(around, mid, 1, route, heroes)).toBe(0);
      }
      expect(cutAway(eye, target, 1, route, heroes)).toBeGreaterThan(0);
    });
    test(`${mode}: the pad shows the heroes and the whole portal with its sign`, () => {
      const { x, z } = layout.arrival.walk;
      for (const aspect of [390 / 844, 16 / 9])
        for (const b of BOSSES)
          for (const [p, q] of [[{ x: x[0], z: z[1] }, { x: x[1], z: z[1] }], [{ x: x[0], z: z[0] }, { x: x[1], z: z[1] }], [layout.arrival.mat, layout.arrival.mat], [{ x: -0.4, z: z[1] }, { x: 0.4, z: z[1] }]]) {
            const heroes = [p, q].map((l) => ({ ...fromFar(b, l), y: 0 })),
              { eye, target } = see(heroes, mode, aspect);
            for (const h of heroes)
              for (const y of [0, 1.73]) expect(inFrame(screen(eye, target, aspect, { ...h, y }))).toBe(true);
            for (const side of [-0.85, 0.85])
              for (const y of [0, layout.portals.gate.sign.y + 0.5])
                expect(inFrame(screen(eye, target, aspect, { x: FAR[b].x + side, y, z: 0 }))).toBe(true);
          }
    });
    test(`${mode}: the camera of a tall window glides down the stairs into the room`, () => {
      let last: Vec | null = null;
      for (let z = 14; z > -8; z -= 0.05) {
        const heroes = [-0.6, 0.6].map((x) => {
          const p = route.fromRoom({ x, z });
          return { ...p, y: route.height(p) };
        });
        const { eye } = see(heroes, mode, 390 / 844);
        if (last) expect(Math.hypot(eye.x - last.x, eye.y - last.y, eye.z - last.z)).toBeLessThan(0.4);
        last = eye;
      }
    });
  }
});

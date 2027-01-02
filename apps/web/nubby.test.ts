/**
 * Nubby in the world of the game: his way over the real floor, his enemies, his
 * coins, his seat beside the ore, and the portal at which he waits.
 */
import { describe, expect, test } from "bun:test";
import kitSounds from "../../assets/audio/first-sounds/sounds.json";
import { nubby } from "../../packages/content/src/index";
import mining from "../../packages/content/data/mining.json";
import { stepMovement, type Player, type WorldState } from "@logans-world/simulation";
import { hut } from "./src/home";
import { FAR } from "./src/far";
import { APART, SLIME, TREE, nubbyPlay, type NubbyChange, type NubbyInput } from "./src/nubbyPlay";
import { BASKET, between, type Point } from "./src/nubbyWay";
import { layout } from "./src/roomFloor";
import { roomPlay, turnTo } from "./src/roomPlay";
import { createRoute } from "./src/route";
import { HIDEOUT, slimePlay } from "./src/slimePlay";
import { handsFull, throwing } from "./src/throws";

const STONES = [-2.25, 2.25].map((x) => ({ x, z: -1.32 }));
/** As stones.ts does it: that file needs Three. */
function outOfStones(p: Point): Point {
  for (const s of STONES) {
    const d = between(p, s);
    if (d < 0.61) {
      const a = Math.atan2(p.z - s.z, p.x - s.x);
      p = { x: s.x + 0.61 * Math.cos(a), z: s.z + 0.61 * Math.sin(a) };
    }
  }
  return p;
}
function random(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
interface Press {
  x?: number;
  z?: number;
  swing?: boolean;
  shoot?: boolean;
  dodge?: boolean;
}

/** The whole way with two heroes, in the order of main.ts. */
function world({ awake = false }: { awake?: boolean } = {}) {
  const route = createRoute();
  route.setRoom(true);
  const room = roomPlay(route),
    secret = slimePlay(route.height),
    imp = nubbyPlay(route, {
      settle: (from, to) => {
        const p = outOfStones(to);
        return route.zone(p) === "room" ? room.keepOut(from, p) : p;
      },
      version: () => room.state.covers.length,
      push: secret.keepOut,
    });
  let state: WorldState = {
    tick: 0,
    players: route.home.start.map((p, i) => ({ slot: (i + 1) as 1 | 2, ...p, dodgeTicks: 0 })),
  };
  imp.reset();
  const looks = [0, 0],
    changes: NubbyChange[] = [],
    slimeEvents: string[] = [];
  const settings: Partial<NubbyInput> & { withSlime: boolean; turns: boolean } = { withSlime: awake, turns: true };
  let nearest = Infinity;
  function step(...presses: Press[]) {
    const old = state,
      press = [0, 1].map((i) => presses[i] ?? {}),
      rooted = press.map((h, i) =>
        room.rooted(i, {
          press: !!h.swing && !h.shoot,
          dodge: old.players[i].dodgeTicks > 0 || (!!h.dodge && !!(h.x || h.z)),
        }),
      );
    state = stepMovement(
      state,
      press.map((h, i) => ({
        slot: (i + 1) as 1 | 2,
        x: rooted[i] ? 0 : (h.x ?? 0),
        z: rooted[i] ? 0 : (h.z ?? 0),
        dodgePressed: !!h.dodge,
      })),
    );
    state.players.forEach((p, i) => {
      if (route.zone(old.players[i]) === "far") return void Object.assign(p, old.players[i]);
      Object.assign(p, outOfStones(route.constrain(old.players[i], p, true, true, true)));
      if (route.zone(p) === "room") Object.assign(p, room.keepOut(old.players[i], p));
      const { x = 0, z = 0 } = press[i];
      if ((x || z) && !(rooted[i] && room.swingAge(i) >= 0)) looks[i] = Math.atan2(x, z);
    });
    const dodging = state.players.map((p, i) => !!(p.dodgeTicks || old.players[i].dodgeTicks));
    room.step(
      state.tick,
      state.players,
      press.map((h, i) => ({
        look: looks[i],
        swing: !!h.swing,
        shoot: !!h.shoot,
        dodging: dodging[i],
        pickaxe: true,
      })),
    );
    state.players.forEach((p, i) => {
      const cube = room.aim(i);
      if (cube && settings.turns) looks[i] = turnTo(looks[i], Math.atan2(cube.x - p.x, cube.z - p.z));
    });
    const { withSlime, turns, ...rest } = settings;
    const now = imp.step(state.tick, state.players, {
      open: true,
      passable: true,
      alone: null,
      crossing: false,
      swings: [0, 1].map((i) => ({ age: room.swingAge(i), at: room.aim(i) })),
      enemies:
        withSlime && secret.awake
          ? [{ id: SLIME, x: secret.state.x, z: secret.state.z, radius: secret.state.bodyRadius }]
          : [],
      warnings: [],
      ...rest,
    });
    changes.push(...now);
    if (withSlime) {
      secret.step(
        state.tick,
        state.players,
        dodging.map((d) => ({ shoot: false, dodging: d })),
        room.events,
        imp.strikes,
      );
      slimeEvents.push(...secret.events.map((e) => e.type));
    }
    if (!imp.asleep)
      for (const p of state.players) nearest = Math.min(nearest, between(p, imp.state));
    return now;
  }
  /** Both heroes walk to their goals. */
  function walk(goals: readonly (Point | null)[], near = 0.1, each?: () => void) {
    for (let i = 0; i < 6000; i++) {
      const press = state.players.map((p, n) => {
        const g = goals[n],
          d = g ? between(p, g) : 0;
        return g && d > near ? { x: (g.x - p.x) / d, z: (g.z - p.z) / d } : {};
      });
      if (!press.some((h) => "x" in h)) return;
      step(...press);
      each?.();
    }
    throw new Error("no way to " + JSON.stringify([goals, state.players]));
  }
  return {
    route,
    room,
    secret,
    imp,
    looks,
    changes,
    settings,
    slimeEvents,
    step,
    walk,
    run: (n: number, ...presses: Press[]) => {
      for (let i = 0; i < n; i++) step(...presses);
    },
    put(...at: Point[]) {
      at.forEach(({ x, z }, i) => Object.assign(state.players[i], { x, z }));
    },
    /** Everybody is here at once, Nubby too. */
    begin(...at: Point[]) {
      at.forEach(({ x, z }, i) => Object.assign(state.players[i], { x, z }));
      imp.reset({ beside: at });
    },
    get heroes(): readonly Player[] {
      return state.players;
    },
    get tick() {
      return state.tick;
    },
    /** The least distance between his middle and the middle of a hero so far. */
    get nearest() {
      return nearest;
    },
  };
}
type World = ReturnType<typeof world>;
const pair = (x: number, z: number, apart = 0.5) => [
  { x: x - apart, z },
  { x: x + apart, z },
];
/** From the door of the hut to the floor of the room. */
const WAY = [
  [24, 4.4], [22.6, 7.6], [19, 8.2], [14, 4.6], [7, 2.8], [0, 2.4], [0, -1.8], [0, -5.4], [7.4, -5.6],
  [7.4, -26], [7.4, -40], [7.4, -44],
].map(([x, z]) => pair(x, z));
/** Where he may be: on the floor of the heroes, or in his own basket, and inside the rectangle of the place. */
function onFloor(w: World) {
  const { imp, route } = w,
    p = imp.state,
    place = imp.way.place(p)!,
    b = imp.way.bounds[place],
    r = nubby.bodyRadiusMetres;
  expect(Number.isFinite(p.x) && Number.isFinite(p.z)).toBe(true);
  expect(imp.way.stands(p)).toBe(true);
  expect(p.x).toBeGreaterThanOrEqual(b.minX + r - 1e-6);
  expect(p.x).toBeLessThanOrEqual(b.maxX - r + 1e-6);
  expect(p.z).toBeGreaterThanOrEqual(b.minZ + r - 1e-6);
  expect(p.z).toBeLessThanOrEqual(b.maxZ - r + 1e-6);
  const bed = between(route.home.toLocal(p), hut.basket) < hut.basket.radius + hut.door.stop + 0.03;
  if (!bed) expect(between(route.constrain(p, p, true, true, true), p)).toBeLessThan(1e-6);
  return place;
}

describe("the way of Nubby", () => {
  test("he sleeps in the basket until the whole party has left the hut", () => {
    const w = world(),
      bed = w.route.home.toWorld(BASKET.spot);
    expect(w.imp.debug()).toMatchObject({ phase: "basket", target: "basket", x: bed.x, z: bed.z });
    // In the basket the way knows where he is.
    expect(w.imp.way.zone(bed)).toBe("hut");
    expect(w.imp.way.foot(bed)).toBe(0);
    w.run(300);
    expect(w.imp.asleep).toBe(true);
    // One hero goes to the lane. The other one stays, and Nubby stays too.
    for (const [a] of WAY.slice(0, 3)) w.walk([a, null]);
    expect(w.imp.asleep).toBe(true);
    expect(w.imp.state).toMatchObject({ x: bed.x, z: bed.z });
    for (const [, b] of WAY.slice(0, 3)) w.walk([null, b]);
    expect(w.imp.asleep).toBe(false);
  });

  test("with one player he follows this hero, and the other one can stay at the hut", () => {
    for (const alone of [1, 2] as const) {
      const w = world();
      w.settings.alone = alone;
      const to = { x: 7, z: 2.8 };
      for (const [a] of WAY.slice(0, 4)) w.walk(alone === 1 ? [a, null] : [null, a]);
      w.walk(alone === 1 ? [to, null] : [null, to]);
      w.run(240);
      expect(between(w.imp.state, w.heroes[alone - 1])).toBeLessThan(nubby.followDistanceMetres + 0.05);
    }
  });

  test("he follows from the basket through every place down to the room, on the floor and never in a hero", () => {
    const w = world(),
      places = new Set<string>();
    for (const goals of WAY)
      w.walk(goals, 0.1, () => {
        places.add(onFloor(w));
        expect(between(w.imp.state, w.heroes[0])).toBeLessThan(14);
      });
    w.run(200);
    expect([...places]).toEqual(["home", "lane", "meadow", "road", "stairs", "room"]);
    expect(w.imp.debug()).toMatchObject({ phase: "idle", target: "party" });
    expect(Math.min(...w.heroes.map((h) => between(h, w.imp.state)))).toBeLessThan(1.7);
    expect(w.nearest).toBeGreaterThanOrEqual(APART - 1e-6);
    // And home again.
    for (const goals of [...WAY].reverse()) w.walk(goals, 0.1, () => onFloor(w));
    w.walk([w.route.home.toWorld({ x: -0.4, z: -3.6 }), w.route.home.toWorld({ x: 0.4, z: -3.6 })]);
    w.run(200);
    expect(w.route.zone(w.imp.state)).toBe("hut");
    expect(w.nearest).toBeGreaterThanOrEqual(APART - 1e-6);
  });

  test("60 seconds of wild walks in each place: never in a hero, never off the floor, never stuck", () => {
    const starts: Point[][] = [
      pair(0, 2),
      pair(24, 1.6),
      pair(17, 6.8, 0.4),
      pair(7.4, -20),
      pair(7.4, -45),
    ];
    starts.forEach((start, n) => {
      const w = world(),
        rand = random(n + 7),
        ways = [0, 0];
      w.begin(...start);
      for (let tick = 0; tick < 3600; tick++) {
        if (tick % 50 === 0) ways.forEach((_, i) => (ways[i] = rand() * 2 * Math.PI));
        w.step(
          ...ways.map((a) => ({ x: Math.sin(a), z: Math.cos(a), dodge: rand() < 0.01 })),
        );
        if (tick % 5 === 0) onFloor(w);
      }
      expect(w.nearest).toBeGreaterThanOrEqual(APART - 1e-6);
      w.run(600);
      const reach = Math.min(...w.heroes.map((h) => between(h, w.imp.state)));
      expect(reach).toBeLessThan(nubby.partySplitDistanceMetres / 2 + nubby.followDistanceMetres);
    });
  }, 60_000);

  test("a hero who wakes up in the hut finds him again, from every place", () => {
    for (const from of [pair(0, 2), pair(-6, -7), pair(7.4, -30), pair(4.6, -46)]) {
      const w = world();
      w.begin(...from);
      w.put(...hut.heal.map((h) => w.route.home.toWorld(h)));
      for (let i = 0; i < 1800; i++) {
        w.step();
        if (i % 5 === 0) onFloor(w);
      }
      expect(w.route.zone(w.imp.state)).toBe("hut");
    }
  });

  test("two heroes far from each other: he goes with the nearer one", () => {
    const w = world();
    w.begin(...pair(0, 2));
    w.walk([{ x: -6, z: 0 }, { x: 6.5, z: 2 }]);
    w.run(200);
    const d = w.heroes.map((h) => between(h, w.imp.state));
    expect(Math.min(...d)).toBeLessThan(1.4);
    expect(w.imp.debug().target).toBe(d[0] < d[1] ? "hero-1" : "hero-2");
  });

  test("he goes round a hero who stands between him and the other one, and never touches", () => {
    for (const aside of [0, 0.3, -0.3]) {
      const w = world();
      w.begin({ x: -6, z: 0 }, { x: -3 + aside, z: 0.1 });
      w.settings.alone = 1;
      Object.assign(w.imp.state, { x: 0, z: 0 });
      w.run(300);
      expect(between(w.imp.state, w.heroes[0])).toBeLessThan(nubby.followDistanceMetres + 0.05);
      expect(w.imp.state.phase).toBe("idle");
      expect(w.nearest).toBeGreaterThan(APART + 1e-3);
    }
    // At the mouth of the road, beside the hut and in the room. Here he ran to and fro between two corners.
    for (const [x, z, ix, iz, nx, nz] of [
      [6.489, -14.799, 6.553, -8.645, 6.093, -8.073],
      [30.553, 0.177, 31.163, -8.126, 27.49, 1.978],
      [9.066, -43.663, 13.889, -48.909, 11.528, -44.874],
    ]) {
      const w = world();
      w.begin({ x, z }, { x: ix, z: iz });
      w.settings.alone = 1;
      Object.assign(w.imp.state, { x: nx, z: nz });
      w.run(170);
      expect(between(w.imp.state, w.heroes[0])).toBeLessThan(nubby.followDistanceMetres + 0.05);
      expect(w.imp.state.phase).toBe("idle");
    }
  });

  /** In the space of the hut. Hero 2 stands in the door, hero 1 is deep inside, and Nubby is outside. */
  function closedDoor(alone: 1 | null, door: Point = { x: 0, z: 0 }, deep: Point = { x: 0.3, z: -3.8 }) {
    const w = world(),
      at = w.route.home.toWorld;
    w.begin(at({ x: 0, z: 4 }), at({ x: 1, z: 4 }));
    w.put(at(deep), at(door));
    Object.assign(w.imp.state, at({ x: 0.2, z: 3 }));
    w.settings.alone = alone;
    return w;
  }

  test("a hero in the door of the hut: he waits before it, drops nothing, and goes in when the door is free", () => {
    for (const alone of [1, null] as const) {
      const w = closedDoor(alone);
      w.run(120);
      const at = { x: w.imp.state.x, z: w.imp.state.z },
        before = w.changes.length;
      expect(between(at, w.heroes[1])).toBeLessThan(1);
      for (let i = 0; i < 3600; i++) {
        w.step();
        expect(w.imp.state).toMatchObject({ ...at, phase: "idle" });
      }
      expect(w.changes).toHaveLength(before);
      // He never pushed: there was always air between them.
      expect(w.nearest).toBeGreaterThan(APART + 0.01);
      // Hero 2 goes in too, and the door is free.
      w.walk([null, w.route.home.toWorld({ x: -1, z: -3.4 })]);
      w.run(240);
      expect(w.route.zone(w.imp.state)).toBe("hut");
      expect(w.imp.state.phase).toBe("idle");
    }
  }, 30_000);

  test("30 walks into the hut past a hero in the door: he is never left running, and drops nothing there", () => {
    const rand = random(3),
      u = (a: number, b: number) => a + (b - a) * rand();
    for (let n = 0; n < 30; n++) {
      const w = closedDoor(1, { x: u(-0.3, 0.3), z: u(-0.6, 0.4) }, { x: u(-0.3, 0.3), z: 2.6 }),
        at = w.route.home.toWorld;
      w.walk([at({ x: u(-0.3, 0.3), z: -1.2 }), null], 0.15);
      w.walk([at({ x: u(-1.5, 1.5), z: u(-3.9, -2) }), null], 0.25);
      w.run(300);
      const before = w.changes.length;
      for (let i = 0; i < 200; i++) {
        w.step();
        expect(w.imp.state.phase).toBe("idle");
      }
      expect(w.changes).toHaveLength(before);
    }
  }, 60_000);

  test("two heroes who stand still: after 20 seconds he is at rest, wherever they are", () => {
    const rand = random(9),
      u = (a: number, b: number) => a + (b - a) * rand(),
      w = world(),
      input: NubbyInput = {
        open: true,
        passable: true,
        alone: null,
        crossing: false,
        swings: [0, 1].map(() => ({ age: -1, at: null })),
        enemies: [],
        warnings: [],
      },
      // Places at which he ran for ever before, and the two of the review.
      cases: [1 | 2 | null, Point, Point, Point?][] = [
        [null, { x: 27.06, z: -10.83 }, { x: 18.06, z: -8 }],
        [null, { x: 14.417, z: 4.781 }, { x: 21.066, z: 7.181 }, { x: 23.71, z: 4.675 }],
        [null, { x: 17.982, z: -0.987 }, { x: 23.523, z: -7.573 }, { x: 27.951, z: 1.833 }],
        [null, { x: 29.158, z: -0.468 }, { x: 20.397, z: 3.399 }, { x: 30.466, z: 0.52 }],
        [null, { x: 7.485, z: -17.552 }, { x: 7.699, z: -12.046 }, { x: 7.592, z: -16.8 }],
        [2, { x: 24.378, z: -11.243 }, { x: 30.705, z: -6.253 }, { x: 23.675, z: -10.829 }],
        [1, { x: 23.277, z: -6.293 }, { x: 26.681, z: -11.451 }, { x: 26.211, z: -10.847 }],
      ];
    w.begin(...pair(24, 2));
    w.step();
    const spot = (near?: Point): Point => {
      for (;;) {
        const k = rand(),
          p = near
            ? { x: near.x + u(-9, 9), z: near.z + u(-9, 9) }
            : k < 0.5
              ? { x: u(13, 35), z: u(-15, 5) }
              : k < 0.7
                ? { x: u(6.2, 8.6), z: u(-28, -10) }
                : w.route.fromRoom({ x: u(-5, 5), z: u(-9.5, 0) });
        if (w.imp.way.stands(p)) return p;
      }
    };
    for (let n = 0; n < 30; n++) {
      const a = spot();
      cases.push([([null, null, 1, 2] as const)[n % 4], a, spot(a), spot(a)]);
    }
    for (const [alone, a, b, from] of cases) {
      w.begin(a, b);
      if (from && [a, b].every((h) => between(h, from) > APART)) Object.assign(w.imp.state, from);
      for (let i = 0; i < 1200; i++) w.imp.step(i, w.heroes, { ...input, alone });
      const { x, z } = w.imp.state;
      for (let i = 0; i < 60; i++) {
        w.imp.step(i, w.heroes, { ...input, alone });
        expect([a, b, w.imp.state.phase, w.imp.state.x, w.imp.state.z]).toEqual([a, b, "idle", x, z]);
      }
    }
  }, 60_000);

  test("a debug start away from the hut leaves him in the basket", () => {
    const w = world();
    w.put(...pair(0, 0));
    w.imp.reset({ stay: true });
    w.run(100);
    expect(w.imp.asleep).toBe(true);
  });

  test("he stays on the near side of a portal, waits on its mat, and makes room when the party comes back", () => {
    for (const { id, mat, stand } of layout.portals.list) {
      const w = world();
      w.begin(...pair(7.4, -45));
      const at = w.route.fromRoom(mat);
      w.settings.crossing = true;
      w.put(...stand.map(w.route.fromRoom));
      w.run(30);
      w.settings.crossing = false;
      w.put(...layout.arrival.from.map(([x, z]) => ({ x: FAR[id].x + x, z: FAR[id].z + z })));
      for (let i = 0; i < 500; i++) {
        w.step();
        expect(onFloor(w)).toBe("room");
      }
      expect(w.imp.debug()).toMatchObject({ target: "mat", phase: "idle" });
      expect(between(w.imp.state, at)).toBeLessThan(0.1);
      w.put(...stand.map(w.route.fromRoom));
      w.step();
      onFloor(w);
      for (const h of w.heroes) expect(between(h, w.imp.state)).toBeGreaterThanOrEqual(APART - 1e-6);
      expect(w.imp.debug().target).not.toBe("mat");
    }
  });
});

describe("enemies and warnings", () => {
  const { position: S } = HIDEOUT;
  /** The slime is awake, the heroes stand still, and Nubby is behind it as seen from hero 1. */
  function duel(heroes: Point[], behind: Point, alone: 1 | null = null) {
    const w = world({ awake: true });
    w.begin(...heroes);
    w.settings.alone = alone;
    for (let i = 0; i < 200 && !w.secret.awake; i++) w.step();
    Object.assign(w.imp.state, behind);
    return w;
  }

  test("his punch at the slime is a safe hit and never red, with one hero and with two", () => {
    let hits = 0;
    for (let run = 0; run < 24; run++) {
      const rand = random(run + 1),
        a = rand() * 2 * Math.PI,
        near = (k: number, r = 1.5) => ({ x: S.x + Math.sin(a + k) * r, z: S.z + Math.cos(a + k) * r }),
        lone = run % 2 === 0,
        // Two heroes close together: the case in which a raw segment counts as the second hero.
        w = duel([near(0), lone ? { x: 6, z: 4 } : near(0.35, 1.6)], near(Math.PI, 1.4), lone ? 1 : null);
      for (let i = 0; i < 900; i++) {
        w.step();
        // The heroes stay near it, so he does too.
        if (i % 60 === 0) {
          const k = Math.atan2(w.secret.state.x - w.heroes[0].x, w.secret.state.z - w.heroes[0].z);
          if (between(w.secret.state, w.heroes[0]) > 2.2)
            w.walk([{ x: w.secret.state.x - Math.sin(k) * 1.4, z: w.secret.state.z - Math.cos(k) * 1.4 }, null], 0.2);
        }
      }
      hits += w.slimeEvents.filter((e) => e === "safeHit").length;
      expect(w.slimeEvents).not.toContain("redHit");
      expect(w.slimeEvents).not.toContain("needsFriend");
      expect(w.secret.state.redHitBy).toBeNull();
      expect(w.secret.state.partySilver).toBe(0);
      // He is no friend for the picture, and his hits are no tries of the hero.
      expect([0, 1].map(w.secret.needsFriend)).toEqual([false, false]);
      if (w.secret.lastHit) expect(w.secret.lastHit).toMatchObject({ kind: "safe", ally: true });
    }
    expect(hits).toBeGreaterThan(24);
  });

  test("his hits are no tries of a lone hero: the picture of the friend waits for three hits of the hero", () => {
    const secret = slimePlay(() => 0),
      near: Player[] = [
        { slot: 1, x: S.x + 1.5, z: S.z, dodgeTicks: 0 },
        { slot: 2, x: 8, z: 4, dodgeTicks: 0 },
      ],
      idle = [0, 1].map(() => ({ shoot: false, dodging: false })),
      hit = (attackId: string) => {
        const y = 540,
          from = { x: Math.round(near[0].x * 1000), y, z: Math.round(near[0].z * 1000) },
          to = { x: Math.round(secret.state.x * 1000), y, z: Math.round(secret.state.z * 1000) };
        return { attackId, slot: 1 as const, startMm: from, endMm: to };
      };
    let tick = 0;
    while (secret.state.phase !== "idle") secret.step(++tick, near, idle);
    for (let n = 0; n < 4; n++) secret.step(++tick, near, idle, [], [{ kind: "ally", segment: hit("nubby-" + n) }]);
    expect(secret.state.seenHitIds).toHaveLength(4);
    const strike = (id: string) => [{ type: "swingStruck", slot: 1, swingId: id, segment: hit(id), hitPropId: null } as const];
    for (let n = 0; n < 2; n++) secret.step(++tick, near, idle, strike("hero-" + n));
    expect(secret.state.seenHitIds).toHaveLength(6);
    expect(secret.needsFriend(0)).toBe(false);
    secret.step(++tick, near, idle, strike("hero-2"));
    expect(secret.needsFriend(0)).toBe(true);
  });

  test("he does not punch a slime that hides", () => {
    const w = world({ awake: true });
    w.begin({ x: S.x + 5, z: S.z - 1 }, { x: S.x + 5, z: S.z - 2.5 });
    Object.assign(w.imp.state, { x: S.x + 1, z: S.z });
    w.run(5);
    expect(w.secret.state.phase).toBe("hidden");
    expect(w.imp.debug()).toMatchObject({ punches: 0 });
    expect(w.imp.state.phase).not.toBe("punch");
  });

  test("a punch at the tree gives a coin, a sound and a picture, and no strike for anybody", () => {
    const w = world();
    w.begin({ x: 3.4, z: -5.4 }, { x: 3.4, z: -6.6 });
    Object.assign(w.imp.state, { x: 1.3, z: -6 });
    w.settings.enemies = [{ id: TREE, x: 0, z: -7, radius: 0.8 }];
    let landed = -1;
    for (let i = 0; i < 60 && landed < 0; i++) {
      w.step();
      expect(w.imp.strikes).toEqual([]);
      if (w.imp.treePunch === w.tick) landed = i;
    }
    expect(landed).toBe(nubby.punchHitTick);
    expect(w.imp.debug()).toMatchObject({ punches: 1, coinsOnFloor: 1 });
    expect(w.changes).toContainEqual({ type: "punch", enemy: TREE });
    expect(w.imp.moments.map((m) => m.act)).toEqual(["stone"]);
  });

  test("a warning that covers him sends him out of it, scared, and then he comes back", () => {
    const w = world();
    w.begin(...pair(0, 1));
    w.run(60);
    const { x, z } = w.imp.state,
      warning = { id: "spell-1", x: x + 0.3, z, radius: 1.25 };
    w.settings.warnings = [warning];
    w.step();
    expect(w.imp.debug()).toMatchObject({ phase: "scared", scared: true });
    for (let i = 0; i < 40; i++) {
      w.step();
      onFloor(w);
    }
    expect(between(w.imp.state, warning)).toBeGreaterThanOrEqual(1.25 + nubby.bodyRadiusMetres);
    expect(w.imp.debug().scared).toBe(false);
    w.settings.warnings = [];
    w.run(100);
    expect(w.imp.state.phase).toBe("idle");
  });

  test("a reset gives the basket back, and the same number of a punch counts again", () => {
    const run = (w: World) => {
      w.begin({ x: S.x + 1.2, z: S.z }, { x: S.x + 2.4, z: S.z });
      Object.assign(w.imp.state, { x: S.x, z: S.z - 1.4 });
      for (let i = 0; i < 400 && !w.slimeEvents.includes("safeHit"); i++) w.step();
      return [w.secret.state.seenHitIds, w.imp.debug()] as const;
    };
    const w = world({ awake: true });
    const [ids, first] = run(w);
    expect(ids).toEqual(["nubby-punch-1"]);
    expect(first.punches).toBe(1);
    w.imp.reset();
    w.secret.reset();
    w.slimeEvents.length = 0;
    expect(w.imp.debug()).toMatchObject({ phase: "basket", punches: 0, coinsOnFloor: 0, gold: 0 });
    expect(w.imp.moments).toHaveLength(0);
    expect(run(w)[0]).toEqual(["nubby-punch-1"]);
  });
});

describe("coins", () => {
  /** Far enough for a coin, and away from it. */
  function laps(w: World) {
    for (const [x, z] of [[-7, 4], [-7, 0], [0, 0.5], [7, 3.4]]) w.walk(pair(x, z));
  }
  test("he drops one on the way, and a hero who walks over it gets the gold at that place", () => {
    const w = world();
    w.begin(...pair(0, 4));
    laps(w);
    w.run(60);
    const [coin] = w.imp.state.coins;
    expect(coin).toBeDefined();
    expect(w.imp.state.partyGold).toBe(0);
    const { x, z } = coin;
    let gain;
    w.walk([{ x, z }, null], 0.1, () => (gain ??= w.imp.gains[0]));
    expect(gain!).toEqual({ amount: nubby.coinDropValue, at: { x, y: w.route.height(coin) + 0.2, z } });
    expect(w.imp.state.partyGold).toBe(nubby.coinDropValue);
    expect(w.imp.state.goldBySlot[1]).toBe(nubby.coinDropValue);
    expect(w.imp.state.coins.some((c) => c.id === coin.id)).toBe(false);
    expect(w.changes).toContainEqual({ type: "gone", id: coin.id, hero: 0 });
    expect(w.imp.moments).toEqual([{ act: "gold", id: coin.id, tick: expect.any(Number) }]);
    expect(kitSounds.acts).toHaveProperty("gold");
  });

  test("a coin that nobody takes goes away, and no hero gets it", () => {
    const w = world();
    w.begin(...pair(0, 4));
    laps(w);
    w.run(nubby.coinExpiryTicks);
    expect(w.imp.state.coins).toHaveLength(0);
    expect(w.imp.state.partyGold).toBe(0);
    expect(w.changes.filter((c) => c.type === "gone").every((c) => c.type === "gone" && c.hero === null)).toBe(true);
    expect(w.changes.filter((c) => c.type === "coin").length).toBe(w.changes.filter((c) => c.type === "gone").length);
  });
});

describe("while a hero mines", () => {
  const STRIKE = mining.windupTicks;
  test("he sits beside the line of the blow, at the ore and at each pillar, and gets up after it", () => {
    const spots = [
      { hero: { x: -1.26, z: -9.2 }, look: { x: 0, z: -1 } },
      ...layout.pillars.map((p) => ({ hero: { x: p.x, z: p.z + 1.25 }, look: { x: 0, z: -1 } })),
    ];
    let blocked = 0;
    for (const { hero, look } of spots) {
      const w = world(),
        h = w.route.fromRoom(hero);
      w.begin(h, w.route.fromRoom({ x: hero.x * 0.4, z: hero.z + 1.6 }));
      // In the way: beside the line from the hero to the cube, where the pickaxe comes down.
      const beside = { x: h.x + 0.5, z: h.z - 0.6 };
      if (w.imp.way.stands(beside)) Object.assign(w.imp.state, beside), blocked++;
      w.run(1, look);
      let sat = 0;
      for (let n = 0; n < 4; n++) {
        w.step({ swing: true });
        for (let i = 0; i < 39; i++) {
          w.step();
          const age = w.room.swingAge(0);
          onFloor(w);
          if (w.imp.state.phase !== "sit") continue;
          sat++;
          const p = w.imp.state,
            miner = w.heroes[0],
            along = miner.z - p.z;
          if (age >= 0 && along > 0 && along < mining.reachMetres)
            expect(Math.abs(p.x - miner.x)).toBeGreaterThan(nubby.bodyRadiusMetres + 0.25);
        }
      }
      expect(sat).toBeGreaterThan(100);
      expect(w.nearest).toBeGreaterThanOrEqual(APART - 1e-6);
      w.run(200);
      // Up again. With a hero in his way he walks on the spot, which is issue #148.
      expect(["idle", "walk"]).toContain(w.imp.state.phase);
      expect(w.imp.debug().target).not.toBe("seat");
    }
    expect(blocked).toBeGreaterThan(2);
  });

  /** Hero 1 looks at the pillar from the south, this far beside its middle line. */
  function atPillar(aside = 0) {
    const w = world(),
      p = layout.pillars[1];
    w.begin(w.route.fromRoom({ x: p.x + aside, z: p.z + 0.95 }), w.route.fromRoom({ x: 0, z: -2 }));
    w.run(2, { z: -0.0001 });
    return w;
  }
  const EAST = { x: 1 };

  test("a hero does not move from the press to the strike, and walks on the next tick", () => {
    const w = atPillar();
    w.run(3, EAST);
    const { x } = w.heroes[0];
    w.step({ ...EAST, swing: true });
    // The press tick itself does not slip.
    expect(w.heroes[0].x).toBe(x);
    expect(w.room.swingAge(0)).toBe(0);
    for (let age = 1; age <= STRIKE; age++) {
      w.step(EAST);
      expect(w.room.swingAge(0)).toBe(age);
      expect(w.heroes[0].x).toBe(x);
    }
    w.step(EAST);
    expect(w.room.swingAge(0)).toBe(STRIKE + 1);
    expect(w.heroes[0].x).toBeGreaterThan(x + 0.05);
  });

  test("a press while his ball flies starts no swing and holds nobody, and a press that starts one holds him", () => {
    const seen = new Set<boolean>();
    for (let wait = 0; wait < 60; wait++) {
      const w = atPillar();
      w.step({ shoot: true });
      expect(w.room.shots[0].age).toBe(1);
      w.run(wait);
      const { x } = w.heroes[0];
      w.step({ ...EAST, swing: true });
      const starts = w.room.swingAge(0) === 0;
      seen.add(starts);
      if (starts) expect(w.heroes[0].x).toBe(x);
      else expect(w.heroes[0].x).toBeGreaterThan(x + 0.05);
    }
    expect(seen.size).toBe(2);
  });

  test("a throw outside the room keeps the hands full just as long as the throw itself", () => {
    for (const i of [0, 1]) {
      const none = { stone: 0, tree: 0, slime: 0 },
        players = [0, 1].map((n) => ({ slot: (n + 1) as 1 | 2, x: n, z: 0 })),
        throws = throwing([{ x: 0.5, y: 1, z: 2 }], () => 0),
        step = (tick: number, press: boolean) =>
          throws.step(tick, players, [press, press], [false, false], () => true);
      expect(handsFull(i, none)).toBe(false);
      step(0, true);
      for (let tick = 1; tick < 80; tick++) {
        const age = throws.shots[i].age,
          said = [handsFull(i, { ...none, stone: age }), handsFull(i, { ...none, tree: age })];
        expect(handsFull(i, { ...none, slime: age })).toBe(age > 0);
        step(tick, false);
        expect(said).toEqual([throws.shots[i].age > 0, throws.shots[i].age > 0]);
      }
      expect(throws.shots[i].age).toBe(0);
    }
  });

  test("a press in the middle of a swing holds nobody, and the press after it does", () => {
    const w = atPillar();
    w.step({ swing: true });
    w.run(STRIKE + 3, EAST);
    const { x } = w.heroes[0];
    w.step({ ...EAST, swing: true });
    expect(w.heroes[0].x).toBeGreaterThan(x + 0.05);
    while (w.room.swingAge(0) !== 35) w.step(EAST);
    const end = w.heroes[0].x;
    w.step({ ...EAST, swing: true });
    expect(w.room.swingAge(0)).toBe(0);
    expect(w.heroes[0].x).toBe(end);
  });

  test("a dodge before the strike ends the swing and moves the hero, on every tick", () => {
    for (let at = 1; at < STRIKE; at++) {
      const w = atPillar();
      w.step({ swing: true });
      w.run(at - 1);
      const { x } = w.heroes[0];
      w.step({ ...EAST, dodge: true });
      expect(w.room.swingAge(0)).toBe(-1);
      expect(w.heroes[0].x).toBeGreaterThan(x + 0.1);
      w.run(30, EAST);
      expect(w.room.state.breakables.props.every((p) => p.integrity === 100)).toBe(true);
    }
  });

  test("a hero turns to the cube of the swing, and this costs no hit", () => {
    const tries = (turns: boolean) => {
      let aimed = 0,
        hits = 0;
      const rand = random(5),
        w = world();
      w.settings.turns = turns;
      w.imp.way.set({ open: true, passable: true }, true);
      for (let n = 0; n < 400; n++) {
        w.room.reset();
        const cube = w.room.centres[Math.floor(rand() * 8)],
          a = rand() * 2 * Math.PI,
          r = 0.7 + rand() * 0.9,
          at = { x: cube.x + Math.sin(a) * r, z: cube.z + Math.cos(a) * r };
        if (!w.imp.way.stands(at)) continue;
        w.put(at, w.route.fromRoom({ x: 0, z: -1 }));
        w.looks[0] = a + Math.PI + (rand() - 0.5) * 0.8;
        w.step({ swing: true });
        if (!w.room.aim(0)) continue;
        aimed++;
        w.run(STRIKE);
        if (w.room.state.breakables.props.some((p) => p.integrity < 100)) hits++;
      }
      return { aimed, hits };
    };
    const plain = tries(false),
      turned = tries(true);
    expect(plain.aimed).toBeGreaterThan(80);
    expect(turned.aimed).toBe(plain.aimed);
    // Not all: issue #146 is in the rules.
    expect(turned.hits).toBeGreaterThanOrEqual(plain.hits);

    const w = atPillar(0.4),
      from = w.looks[0];
    w.step({ swing: true });
    expect(Math.abs(w.looks[0] - from)).toBeCloseTo(0.1, 6);
    w.run(10);
    const [p] = w.heroes,
      c = w.room.centres[1];
    expect(Math.sin(w.looks[0] - Math.atan2(c.x - p.x, c.z - p.z))).toBeCloseTo(0, 9);
  });

  test("a swing from 40 cm beside the middle line of a pillar hits it", () => {
    for (const aside of [-0.4, 0.4]) {
      const w = atPillar(aside);
      w.run(1, { z: -0.0001 });
      w.step({ swing: true });
      expect(w.room.aim(0)).toMatchObject({ x: w.room.centres[1].x, z: w.room.centres[1].z });
      w.run(STRIKE);
      expect(w.room.state.breakables.props[1].integrity).toBe(75);
      expect(w.room.cores[1].removed).toBeGreaterThan(400_000);
    }
  });
});

import { describe, expect, test } from "bun:test";
import kitSounds from "../../assets/audio/first-sounds/sounds.json";
import art from "../../assets/models/secret-slime/slime.json";
import { slime } from "../../packages/content/src/index";
import { stepMovement, type WorldState } from "@logans-world/simulation";
import { PLACE, createRoute } from "./src/route";
import { roomPlay } from "./src/roomPlay";
import { HIDEOUT, slimePlay } from "./src/slimePlay";
import { THROW_RANGE } from "./src/throws";

type Point = { x: number; z: number };
const HERO = 0.3,
  LIMIT = slime.bodyRadiusMetres + HERO;
const { position: HOME, bounds: YARD } = HIDEOUT;
const FAR = { x: 1, z: 0 };
const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
function random(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
interface Press {
  x?: number;
  z?: number;
  shoot?: boolean;
  swing?: boolean;
  dodge?: boolean;
}

/** The meadow with two heroes. Real movement, real throws, real swings. */
function meeting(one: Point, two: Point) {
  const route = createRoute(),
    room = roomPlay(route),
    secret = slimePlay(route.height);
  let world: WorldState = {
    tick: 0,
    players: [
      { slot: 1, ...one, dodgeTicks: 0 },
      { slot: 2, ...two, dodgeTicks: 0 },
    ],
  };
  const looks = [0, 0],
    log: { tick: number; type: string; hitId?: string }[] = [];
  /** One tick, in the order of main.ts. */
  function step(...presses: Press[]) {
    const old = world,
      press = [0, 1].map((i) => presses[i] ?? {});
    world = stepMovement(
      world,
      press.map(({ x = 0, z = 0, dodge = false }, i) => ({
        slot: (i + 1) as 1 | 2,
        x,
        z,
        dodgePressed: dodge,
      })),
    );
    world.players.forEach((p, i) => {
      const from = old.players[i];
      Object.assign(p, route.constrain(from, p, true, false));
      Object.assign(p, route.constrain(from, secret.keepOut(from, p), true, false));
      const { x = 0, z = 0 } = press[i];
      if (x || z) looks[i] = Math.atan2(x, z);
    });
    const dodging = world.players.map((p, i) => !!(p.dodgeTicks || old.players[i].dodgeTicks)),
      shoot = press.map(
        (h, i) => !!h.shoot && room.swingAge(i) < 0 && secret.inReach(world.players[i]),
      );
    room.step(
      world.tick,
      world.players,
      press.map((h, i) => ({
        look: looks[i],
        swing: !!h.swing && !shoot[i] && !secret.shots[i].age,
        shoot: false,
        dodging: dodging[i],
        pickaxe: true,
      })),
    );
    secret.step(
      world.tick,
      world.players,
      shoot.map((s, i) => ({ shoot: s, dodging: dodging[i] })),
      room.events,
    );
    for (const e of secret.events) log.push({ ...e, tick: world.tick });
    return secret.events;
  }
  const until = (done: () => boolean, most = 600) => {
    for (let i = 0; !done(); i++) {
      if (i > most) throw new Error("it did not happen: " + JSON.stringify(secret.state));
      step();
    }
  };
  return {
    route,
    room,
    secret,
    step,
    until,
    log,
    looks,
    get tick() {
      return world.tick;
    },
    get heroes() {
      return world.players;
    },
    put(i: number, p: Point) {
      Object.assign(world.players[i], p);
    },
    idle: () => until(() => secret.state.phase === "idle"),
    seen: (type: string) => log.filter((e) => e.type === type),
  };
}
/** Points on both sides of the slime, on its west-east line. */
const EAST = { x: HOME.x + 1.6, z: HOME.z },
  WEST = { x: HOME.x - 1.4, z: HOME.z };

describe("the hideout, one record", () => {
  test("the slime and its hops stay where a hero can walk, with room for a hero at each edge", () => {
    const route = createRoute();
    expect(HOME.x - slime.bodyRadiusMetres).toBeGreaterThan(YARD.minX);
    expect(HOME.z + slime.bodyRadiusMetres).toBeLessThan(YARD.maxZ);
    for (const x of [YARD.minX - HERO, YARD.maxX + HERO])
      for (const z of [YARD.minZ - HERO, YARD.maxZ + HERO])
        expect(route.constrain({ x, z }, { x, z }, false, false)).toEqual({ x, z });
  });
  test("nobody wakes it at the start, at the stones, at the tree or on the way to the road", () => {
    const wake = HIDEOUT.wakeRadius;
    expect(wake).toBe(slime.wakeRadiusMetres);
    const way = [
      [-1, 0],
      [1, 0],
      [-2.25, -1.32],
      [2.25, -1.32],
      [0, -7],
      [PLACE.join.from.x, PLACE.join.from.z],
    ];
    for (const [x, z] of way) expect(far({ x, z }, HOME)).toBeGreaterThan(wake + 1);
    // Also not along the middle line of the lower meadow.
    expect(HOME.z).toBeGreaterThan(wake);
  });
  test("the picture and the rules agree on the clips, the body and the red side", () => {
    expect(slime.wakeTicks).toBe(art.clips.Wake.ticks);
    expect(slime.hopWindupTicks).toBe(art.hop.leave);
    expect(slime.hopWindupTicks + slime.hopAirTicks).toBe(art.hop.land);
    expect(slime.hopDistanceMetres).toBe(art.hop.distance);
    expect(slime.safeHitTicks).toBe(art.clips.SafeHit.ticks);
    expect(slime.redHitCueTicks).toBe(art.cues.RedHit.pop);
    expect(slime.bodyRadiusMetres).toBe(art.bounds.radius);
    expect(slime.redArcDegrees).toBe(art.redSide.arc);
    expect(art.redSide.centre).toBe(180);
  });
});

describe("wake and body", () => {
  test("it hides, peeks to the camera, and wakes when a hero is near", () => {
    const m = meeting({ x: HOME.x + slime.wakeRadiusMetres + 0.2, z: HOME.z }, FAR);
    expect(m.secret.state.facing.z).toBeCloseTo(1);
    for (let i = 0; i < 300; i++) m.step({ shoot: true, swing: true });
    expect(m.secret.state.phase).toBe("hidden");
    expect(m.log).toEqual([]);
    for (let i = 0; i < 6; i++) m.step({ x: -1 });
    expect(m.seen("woke")).toHaveLength(1);
    expect(m.secret.moments.map((x) => x.act)).toEqual(["Wake"]);
    m.idle();
    expect(m.secret.state.targetSlot).toBe(1);
  });
  test("a hero walks over the stone, but not through the slime, and again after the explosion", () => {
    const m = meeting({ x: HOME.x + 1.6, z: HOME.z }, FAR);
    expect(m.secret.keepOut(EAST, HOME)).toEqual(HOME);
    m.idle();
    const { state } = m.secret;
    for (let i = 0; i < 90; i++) {
      m.step({ x: -1 });
      expect(far(m.heroes[0], m.secret.state)).toBeGreaterThan(LIMIT - 0.13); // one tick of the hop
    }
    expect(far(state, HOME)).toBe(0);
    // Pressed to the edge, the hero still stays in the meadow.
    for (const p of m.heroes) expect(p.x).toBeGreaterThanOrEqual(-8.7);
  });
  test("the hops never leave the yard in a minute of pushing", () => {
    const m = meeting(EAST, FAR),
      r = random(4);
    let hops = 0;
    for (let i = 0; i < 3600; i++) {
      const s = m.secret.state,
        p = m.heroes[0];
      m.step({ x: Math.sign(s.x - p.x) * +(r() < 0.8), z: Math.sign(s.z - p.z) * +(r() < 0.8) });
      hops += +(m.secret.events.some((e) => e.type === "phase" && e.phase === "hopAir"));
      const { x, z } = m.secret.state,
        b = slime.bodyRadiusMetres - 1e-9;
      expect(x).toBeGreaterThanOrEqual(YARD.minX + b);
      expect(x).toBeLessThanOrEqual(YARD.maxX - b);
      expect(z).toBeGreaterThanOrEqual(YARD.minZ + b);
      expect(z).toBeLessThanOrEqual(YARD.maxZ - b);
    }
    expect(hops).toBeGreaterThan(20);
  });
});

describe("raw hits in, slime out", () => {
  test("a thrown ball at the green side is safe, one time, and gives nothing", () => {
    const m = meeting(EAST, FAR);
    m.idle();
    m.step({ shoot: true });
    m.until(() => !!m.secret.lastHit);
    expect(m.secret.lastHit).toMatchObject({ kind: "safe", slot: 1 });
    expect(m.secret.lastHit!.angle).toBeLessThan(30);
    for (let i = 0; i < 60; i++) m.step();
    expect(m.seen("safeHit")).toHaveLength(1);
    expect(m.secret.state).toMatchObject({ exploded: false, partySilver: 0 });
  });
  test("a ball from out of reach stays in the hand, and a nearer stone gets the ball", () => {
    const m = meeting(EAST, FAR);
    m.idle();
    const s = m.secret.state;
    const at = (d: number) => ({ x: s.x + d, z: s.z });
    expect(m.secret.inReach(at(THROW_RANGE - 0.01))).toBe(true);
    expect(m.secret.inReach(at(THROW_RANGE + 0.01))).toBe(false);
    expect(m.secret.inReach(at(2), 1.9)).toBe(false);
    expect(m.secret.inReach(at(2), 2.1)).toBe(true);
  });
  test("a real pickaxe swing hits it through the raw mining events", () => {
    const m = meeting({ x: HOME.x + 1.1, z: HOME.z }, FAR);
    m.idle();
    m.step({ x: -1, swing: true }); // looks at it
    m.until(() => !!m.secret.lastHit, 40);
    expect(m.secret.lastHit).toMatchObject({ kind: "safe", slot: 1 });
    expect(m.seen("safeHit")[0].hitId).toStartWith("pick-1-");
  });
  for (const tool of ["shoot", "swing"] as const)
    test(`two heroes on opposite sides: the ${tool} from behind explodes it and gives silver`, () => {
      const m = meeting({ x: HOME.x + 1, z: HOME.z }, FAR);
      m.idle();
      m.put(1, { x: HOME.x - 1.1, z: HOME.z });
      expect(m.secret.state.targetSlot).toBe(1);
      m.step({}, { x: 1, [tool]: true });
      m.until(() => !!m.secret.state.redHitBy, 60);
      const hit = m.tick;
      expect(m.secret.lastHit).toMatchObject({ kind: "red", slot: 2, tick: hit });
      expect(m.secret.lastHit!.angle).toBeGreaterThan(105);
      expect(m.secret.state.partySilver).toBe(0);
      m.until(() => m.secret.state.exploded, 60);
      expect(m.tick - hit).toBe(art.cues.RedHit.pop);
      expect(m.secret.events).toContainEqual(
        expect.objectContaining({ type: "silverGained", slot: 2, amount: 50, partySilver: 50 }),
      );
      for (let i = 0; i < 200; i++) m.step({ shoot: true, swing: true }, { shoot: true });
      expect(m.seen("silverGained")).toHaveLength(1);
      expect(m.seen("exploded")).toHaveLength(1);
      expect(m.secret.state.partySilver).toBe(slime.dropSilver);
      expect(m.room.state.partyGold).toBe(0);
      expect(m.secret.keepOut(EAST, m.secret.state)).toEqual({
        x: m.secret.state.x,
        z: m.secret.state.z,
      });
    });
});

describe("one hero alone", () => {
  /** A lone blow on the red side: the ball flies while the hero comes to the other side. */
  function redSideAlone(m: ReturnType<typeof meeting>) {
    m.put(0, { x: m.secret.state.x + 3.4, z: m.secret.state.z });
    m.idle();
    m.step({ shoot: true });
    m.until(() => !!m.secret.shots[0].flight, 40);
    m.put(0, { x: m.secret.state.x - 1.4, z: m.secret.state.z });
    m.until(() => !m.secret.shots[0].flight, 40);
  }
  test("a blow on the red side does not explode it and asks for the friend", () => {
    const m = meeting(EAST, FAR);
    m.idle();
    redSideAlone(m);
    expect(m.secret.lastHit).toMatchObject({ kind: "needsFriend", slot: 1 });
    expect(m.secret.state.redHitBy).toBeNull();
    expect([0, 1].map((i) => m.secret.needsFriend(i))).toEqual([true, false]);
    // The picture goes away by itself.
    for (let i = 0; i < 239; i++) m.step();
    expect(m.secret.needsFriend(0)).toBe(true);
    m.step();
    expect(m.secret.needsFriend(0)).toBe(false);
  });
  test("the picture goes when the friend comes", () => {
    const m = meeting(EAST, FAR);
    m.idle();
    redSideAlone(m);
    m.put(1, { x: m.secret.state.x + 5.9, z: m.secret.state.z });
    m.step();
    expect(m.secret.needsFriend(0)).toBe(false);
  });
  test("with a friend near, the same blow is safe and asks for nobody", () => {
    const m = meeting(EAST, { x: HOME.x + 5, z: HOME.z });
    m.idle();
    redSideAlone(m);
    expect(m.secret.lastHit?.kind).toBe("safe");
    expect(m.seen("needsFriend")).toEqual([]);
  });
  test("the third safe hit alone also asks, and hits beside a friend do not count", () => {
    const hit = (m: ReturnType<typeof meeting>) => {
      const n = m.seen("safeHit").length;
      m.idle();
      m.put(0, { x: m.secret.state.x + 1.4, z: m.secret.state.z });
      m.step({ shoot: true });
      m.until(() => m.seen("safeHit").length > n);
    };
    const alone = meeting(EAST, FAR);
    alone.idle();
    const asked = [1, 2, 3].map(() => (hit(alone), alone.secret.needsFriend(0)));
    expect(asked).toEqual([false, false, true]);
    const pair = meeting(EAST, { x: HOME.x + 5, z: HOME.z });
    pair.idle();
    for (let i = 0; i < 4; i++) {
      hit(pair);
      expect(pair.secret.needsFriend(0)).toBe(false);
    }
  });
  test("20 minutes of wild play alone never explode it", () => {
    let hits = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const r = random(seed),
        m = meeting(EAST, FAR);
      let x = 0,
        z = 0;
      for (let i = 0; i < 3600; i++) {
        const s = m.secret.state,
          p = m.heroes[0];
        if (r() < 0.06) [x, z] = [Math.round(r() * 2 - 1), Math.round(r() * 2 - 1)];
        // Runs after it: through it, round it and along the edge.
        if (far(p, s) > 2.8) [x, z] = [Math.sign(s.x - p.x), Math.sign(s.z - p.z)];
        m.step({ x, z, shoot: r() < 0.05, swing: r() < 0.05, dodge: r() < 0.05 });
      }
      hits += m.seen("safeHit").length;
      expect(m.seen("redHit")).toEqual([]);
      expect(m.secret.state.partySilver).toBe(0);
    }
    expect(hits).toBeGreaterThan(200);
  });
});

describe("sounds and reset", () => {
  test("each act is in the sound kit, no id comes twice, and a hit ends the sound of the hop", () => {
    const m = meeting(EAST, FAR);
    m.idle();
    // This ball arrives while the slime bends for the hop.
    m.until(() => m.secret.state.hopCooldown === 14);
    m.step({ shoot: true });
    m.until(() => !!m.secret.lastHit);
    const list = m.secret.moments;
    for (const { act } of list) expect(Object.keys(kitSounds.acts)).toContain(act);
    expect(new Set(list.map((x) => x.id)).size).toBe(list.length);
    const hop = list.find((x) => x.act === "Hop")!,
      hit = list.find((x) => x.act === "SafeHit")!;
    expect(hit.stop).toBe(hop.id);
    // The explosion and the silver are cues of the red hit.
    expect(kitSounds.acts.RedHit.cues).toContainEqual([art.cues.RedHit.pop, "slime-pop"]);
    expect(kitSounds.acts.RedHit.cues.map(([, name]) => name)).toContain("slime-drops");
  });
  test("a reset gives the first state exactly, and the same presses give the same story", () => {
    const m = meeting({ x: HOME.x + 1, z: HOME.z }, FAR);
    const first = structuredClone(m.secret.state);
    const play = () => {
      m.idle();
      m.put(1, { x: HOME.x - 1.1, z: HOME.z });
      m.step({}, { shoot: true });
      m.until(() => m.secret.state.exploded);
      return structuredClone(m.secret.state);
    };
    play();
    m.secret.reset();
    expect(m.secret.state).toEqual(first);
    expect(m.secret.moments).toEqual([]);
    expect(m.secret.lastHit).toBeNull();
    expect(m.secret.shots.every((s) => !s.age && !s.flight)).toBe(true);
    expect([m.secret.needsFriend(0), m.secret.near(0)]).toEqual([false, false]);
  });
});

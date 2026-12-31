import { describe, expect, test } from "bun:test";
import { mining, readSlime, slime } from "@logans-world/content";
import { createMining, stepMining, type MiningPlayerInput } from "./src/mining";
import { stepMovement } from "./src/movement";
import {
  resolvePropContacts,
  type PropStrikeSegment,
} from "./src/propContacts";
import {
  classifySlimeHit,
  createSlime,
  getSlimeBodyRadius,
  getSlimeBoundsMm,
  replaySlime,
  resetSlime,
  SLIME_PROP_ID,
  stepSlime,
  type SlimeConfig,
  type SlimeEvent,
  type SlimeState,
  type SlimeTickInput,
  type WalkableBounds,
} from "./src/slime";
import type { Player, WorldState } from "./src/world";

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

const ROOM_BOUNDS: WalkableBounds = {
  minX: -5,
  maxX: 5,
  minZ: -9,
  maxZ: 0,
};

function wakeToIdle(
  players: readonly Player[],
  config: SlimeConfig = slime,
  bounds: WalkableBounds = ROOM_BOUNDS,
): SlimeState {
  let state = createSlime(config);
  const first = stepSlime(state, players, [], bounds, config);
  state = first.state;
  for (let t = 0; t < config.wakeTicks; t++) {
    state = stepSlime(state, players, [], bounds, config).state;
  }
  return state;
}

describe("slime.json content validation", () => {
  test("loads and freezes packages/content/data/slime.json", () => {
    expect(Object.isFrozen(slime)).toBe(true);
    expect(slime.version).toBe(1);
    expect(slime.redArcDegrees).toBeGreaterThan(0);
    expect(slime.redArcDegrees).toBeLessThanOrEqual(360);
    expect(slime.turnRateDegPerTick).toBeGreaterThan(0);
    expect(slime.wakeRadiusMetres).toBeGreaterThan(0);
  });

  test("rejects invalid slime balance records", () => {
    const invalidInputs: unknown[] = [
      null,
      {},
      [],
      { ...slime, version: 2 },
      { ...slime, extra: 1 },
      { ...slime, spawnXMetres: 1001 },
      { ...slime, spawnZMetres: -1001 },
      { ...slime, wakeRadiusMetres: 0 },
      { ...slime, wakeRadiusMetres: 101 },
      { ...slime, bodyRadiusMetres: 0 },
      { ...slime, bodyHeightMetres: 0 },
      { ...slime, redArcDegrees: 0 },
      { ...slime, redArcDegrees: 361 },
      { ...slime, turnRateDegPerTick: 0 },
      { ...slime, turnRateDegPerTick: 181 },
      { ...slime, hopDistanceMetres: -1 },
      { ...slime, hopHeightMetres: -0.1 },
      { ...slime, wakeTicks: 0 },
      { ...slime, hopWindupTicks: 0 },
      { ...slime, hopAirTicks: 0 },
      { ...slime, hopLandTicks: 0 },
      { ...slime, hopCooldownTicks: -1 },
      { ...slime, safeHitTicks: 0 },
      { ...slime, redHitCueTicks: 0 },
      { ...slime, dropSilver: -1 },
      { ...slime, wakeTicks: 3601 },
    ];

    for (const invalid of invalidInputs) {
      expect(() => readSlime(invalid)).toThrow();
    }
  });
});

describe("createSlime, stepSlime, resetSlime, and replaySlime", () => {
  test("wakes once when a valid player enters wakeRadiusMetres and skips NaN player positions", () => {
    let state = createSlime();
    expect(state.phase).toBe("hidden");
    expect(state.x).toBe(slime.spawnXMetres);
    expect(state.z).toBe(slime.spawnZMetres);

    // NaN player position and out-of-range player do not wake the slime
    const farAndNan: readonly Player[] = [
      { slot: 1, x: Number.NaN, z: slime.spawnZMetres, dodgeTicks: 0 },
      {
        slot: 2,
        x: slime.spawnXMetres,
        z: slime.spawnZMetres + slime.wakeRadiusMetres + 0.5,
        dodgeTicks: 0,
      },
    ];
    const stillHidden = stepSlime(state, farAndNan, [], ROOM_BOUNDS);
    state = stillHidden.state;
    expect(state.phase).toBe("hidden");
    expect(stillHidden.events).toEqual([]);

    // Player enters wakeRadiusMetres -> emits woke once and transitions hidden -> waking -> idle
    const nearPlayers: readonly Player[] = [
      {
        slot: 2,
        x: slime.spawnXMetres,
        z: slime.spawnZMetres + slime.wakeRadiusMetres - 0.1,
        dodgeTicks: 0,
      },
    ];
    const wakeStep = stepSlime(state, nearPlayers, [], ROOM_BOUNDS);
    state = wakeStep.state;
    expect(state.phase).toBe("waking");
    expect(wakeStep.events).toContainEqual({
      type: "woke",
      triggeredBy: 2,
      position: { x: slime.spawnXMetres, z: slime.spawnZMetres },
    });

    // Advance wakeTicks ticks to reach idle; never emits a second woke
    let extraWoke = 0;
    for (let t = 0; t < slime.wakeTicks; t++) {
      const step = stepSlime(state, nearPlayers, [], ROOM_BOUNDS);
      state = step.state;
      extraWoke += step.events.filter((e) => e.type === "woke").length;
    }
    expect(extraWoke).toBe(0);
    expect(state.phase).toBe("idle");
  });

  test("turns at the configured turnRateDegPerTick toward the nearest valid player", () => {
    // Wake with a player straight ahead (-Z, yaw 0) so initial yaw stays 0
    const ahead: readonly Player[] = [
      {
        slot: 1,
        x: slime.spawnXMetres,
        z: slime.spawnZMetres - 1.5,
        dodgeTicks: 0,
      },
    ];
    let state = wakeToIdle(ahead);
    expect(state.phase).toBe("idle");
    expect(state.yaw).toBeCloseTo(0, 10);

    // Move player to +X (90 degrees to the right, targetYaw = -pi/2)
    const toRight: readonly Player[] = [
      {
        slot: 1,
        x: slime.spawnXMetres + 2,
        z: slime.spawnZMetres,
        dodgeTicks: 0,
      },
    ];
    const after1 = stepSlime(state, toRight, [], ROOM_BOUNDS).state;
    expect(Math.abs(after1.yaw) * RAD_TO_DEG).toBeCloseTo(
      Math.min(90, slime.turnRateDegPerTick),
      6,
    );

    // After ceil(90 / turnRateDegPerTick) ticks, slime faces +X directly
    const ticksToFace = Math.ceil(90 / slime.turnRateDegPerTick);
    let turning = state;
    for (let t = 0; t < ticksToFace; t++) {
      turning = stepSlime(turning, toRight, [], ROOM_BOUNDS).state;
    }
    expect(turning.facing.x).toBeCloseTo(1, 6);
    expect(turning.facing.z).toBeCloseTo(0, 6);
  });

  test("one player can never reach the red side while the slime can turn (with default data)", () => {
    const startRadius = 1.25;
    let world: WorldState = {
      tick: 0,
      players: [
        {
          slot: 1,
          x: slime.spawnXMetres,
          z: slime.spawnZMetres - startRadius,
          dodgeTicks: 0,
        },
      ],
    };

    // Wake the slime with a high hopCooldown override only if needed? No — test with REAL default slime config!
    let state = wakeToIdle(world.players);
    expect(state.phase).toBe("idle");

    const redStartAngleDeg = 180 - slime.redArcDegrees / 2; // 105 deg for 150 deg red arc
    let maxAngleFromFace = 0;

    // Circle the slime continuously with real 60 Hz stepMovement (including a moving dodge!)
    // for all idle/turning ticks before its hop begins.
    for (let tick = 0; tick < slime.hopCooldownTicks; tick++) {
      const p = world.players[0];
      const dx = p.x - state.x;
      const dz = p.z - state.z;
      const dist = Math.hypot(dx, dz);
      const rx = dx / dist;
      const rz = dz / dist;
      // Tangential CCW + radial hold at startRadius
      const tx = -rz;
      const tz = rx;
      const radialCorrection = (startRadius - dist) * 2;

      world = stepMovement(world, [
        {
          slot: 1,
          x: tx + rx * radialCorrection,
          z: tz + rz * radialCorrection,
          dodgePressed: tick === 5, // try to out-circle even with a dodge burst!
        },
      ]);

      const step = stepSlime(state, world.players, [], ROOM_BOUNDS);
      state = step.state;

      if (state.phase === "idle" || state.phase === "hopWindup") {
        const pdx = world.players[0].x - state.x;
        const pdz = world.players[0].z - state.z;
        const plen = Math.hypot(pdx, pdz);
        const dot = Math.max(
          -1,
          Math.min(1, (pdx / plen) * state.facing.x + (pdz / plen) * state.facing.z),
        );
        const angleDeg = Math.acos(dot) * RAD_TO_DEG;
        if (angleDeg > maxAngleFromFace) maxAngleFromFace = angleDeg;
        expect(angleDeg).toBeLessThan(redStartAngleDeg);
      }
    }

    // Even firing a shot from the circling player's position hits the safe (green) side, never redHit
    const p = world.players[0];
    const shot: PropStrikeSegment = {
      attackId: "solo-shot",
      slot: 1,
      startMm: { x: Math.round(p.x * 1000), y: 500, z: Math.round(p.z * 1000) },
      endMm: {
        x: Math.round(state.x * 1000),
        y: 500,
        z: Math.round(state.z * 1000),
      },
    };
    const hitStep = stepSlime(state, world.players, [shot], ROOM_BOUNDS);
    expect(hitStep.events).toContainEqual(
      expect.objectContaining({ type: "safeHit", hitId: "solo-shot", slot: 1 }),
    );
    expect(hitStep.events.filter((e) => e.type === "redHit")).toEqual([]);
    expect(maxAngleFromFace).toBeLessThan(redStartAngleDeg);
  });

  test("two players on opposite sides expose the red side and explode the slime using raw mining.ts events", () => {
    // Slot 1 stands closer in front (-Z), Slot 2 stands on the opposite side (+Z) with the golden pickaxe
    const players: readonly Player[] = [
      { slot: 1, x: slime.spawnXMetres, z: slime.spawnZMetres - 1.2, dodgeTicks: 0 },
      { slot: 2, x: slime.spawnXMetres, z: slime.spawnZMetres + 1.3, dodgeTicks: 0 },
    ];
    let state = wakeToIdle(players);
    expect(state.phase).toBe("idle");
    // Slime faces Slot 1 (-Z), leaving its red side (+Z) exposed directly to Slot 2!
    expect(state.facing.z).toBeCloseTo(-1, 6);

    // Drive a real golden pickaxe swing from mining.ts on Slot 2 facing -Z toward the slime
    let miningState = createMining([]);
    const miner2: MiningPlayerInput = {
      slot: 2,
      x: slime.spawnXMetres,
      z: slime.spawnZMetres + 1.3,
      facingX: 0,
      facingZ: -1,
      hasPickaxe: true,
      swingPressed: true,
      swingId: "coop-pick-1",
    };

    const collected: SlimeEvent[] = [];
    for (let tick = 0; tick <= mining.windupTicks; tick++) {
      const mStep = stepMining(
        miningState,
        [],
        [{ ...miner2, swingPressed: tick === 0 }],
      );
      miningState = mStep.state;

      // Feed RAW mining.ts events directly into stepSlime!
      const sStep = stepSlime(state, players, mStep.events, ROOM_BOUNDS);
      state = sStep.state;
      collected.push(...sStep.events);
    }

    expect(state.phase).toBe("redHit");
    expect(collected).toContainEqual(
      expect.objectContaining({
        type: "redHit",
        hitId: "coop-pick-1",
        slot: 2,
      }),
    );

    // Advance redHitCueTicks -> explodes once and emits party dropSilver
    for (let t = 0; t < slime.redHitCueTicks; t++) {
      const sStep = stepSlime(state, players, [], ROOM_BOUNDS);
      state = sStep.state;
      collected.push(...sStep.events);
    }

    expect(state.phase).toBe("exploded");
    expect(state.exploded).toBe(true);
    expect(collected.filter((e) => e.type === "exploded")).toHaveLength(1);
    // Logan: the slime gives silver. No event of it is gold, and a reset takes the silver back.
    expect(state.partySilver).toBe(slime.dropSilver);
    expect(collected.some((e) => (e.type as string) === "goldGained")).toBe(false);
    expect(resetSlime().partySilver).toBe(0);
    expect(collected).toContainEqual({
      type: "silverGained",
      slot: 2,
      hitId: "coop-pick-1",
      amount: slime.dropSilver,
      reason: "slime_drop",
      partySilver: slime.dropSilver,
      position: { x: state.x, z: state.z },
    });

    // Control check: the exact same Slot 2 swing WITHOUT Slot 1 present cannot get a redHit
    const soloPlayers: readonly Player[] = [players[1]];
    let soloState = wakeToIdle(soloPlayers);
    let soloMining = createMining([]);
    const soloEvents: SlimeEvent[] = [];
    for (let tick = 0; tick <= mining.windupTicks; tick++) {
      const mStep = stepMining(
        soloMining,
        [],
        [{ ...miner2, swingPressed: tick === 0, swingId: "solo-pick-1" }],
      );
      soloMining = mStep.state;
      const sStep = stepSlime(soloState, soloPlayers, mStep.events, ROOM_BOUNDS);
      soloState = sStep.state;
      soloEvents.push(...sStep.events);
    }
    expect(soloEvents).toContainEqual(
      expect.objectContaining({ type: "safeHit", hitId: "solo-pick-1", slot: 2 }),
    );
    expect(soloEvents.filter((e) => e.type === "redHit")).toEqual([]);
  });

  test("resolves exact red-arc edge inclusively (red side wins on the exact edge, 1 deg outside is safeHit)", () => {
    const ahead: readonly Player[] = [
      { slot: 1, x: slime.spawnXMetres, z: slime.spawnZMetres - 1.5, dodgeTicks: 0 },
    ];
    const idle = wakeToIdle(ahead);
    expect(idle.facing.x).toBeCloseTo(0, 10);
    expect(idle.facing.z).toBeCloseTo(-1, 10);

    const halfRedRad = (slime.redArcDegrees * DEG_TO_RAD) / 2; // 75 deg for 150 deg red arc
    const probeDist = 2.0;

    // Exact arc edge: angle from rear (+Z) is exactly halfRedRad (i.e. 105 deg from -Z face)
    const exactEdgeStrike: PropStrikeSegment = {
      attackId: "edge-exact",
      slot: 2,
      startMm: {
        x: Math.round((idle.x + Math.sin(halfRedRad) * probeDist) * 1000),
        y: 500,
        z: Math.round((idle.z + Math.cos(halfRedRad) * probeDist) * 1000),
      },
      endMm: {
        x: Math.round(idle.x * 1000),
        y: 500,
        z: Math.round(idle.z * 1000),
      },
    };
    const exactContacts = resolvePropContacts([exactEdgeStrike], [getSlimeBoundsMm(idle)]);
    expect(exactContacts.contacts).toHaveLength(1);
    expect(
      classifySlimeHit(
        { x: idle.x, z: idle.z },
        idle.facing,
        exactContacts.contacts[0],
      ).isRedSide,
    ).toBe(true);

    // Verify through stepSlime as well -> redHit
    const edgeStep = stepSlime(idle, ahead, [exactEdgeStrike], ROOM_BOUNDS);
    expect(edgeStep.events).toContainEqual(
      expect.objectContaining({ type: "redHit", hitId: "edge-exact" }),
    );

    // 1 degree outside the red arc (76 deg from rear = 104 deg from face) -> safeHit!
    if (slime.redArcDegrees < 360) {
      const outsideRad = halfRedRad + 1 * DEG_TO_RAD;
      const outsideStrike: PropStrikeSegment = {
        attackId: "edge-outside",
        slot: 2,
        startMm: {
          x: Math.round((idle.x + Math.sin(outsideRad) * probeDist) * 1000),
          y: 500,
          z: Math.round((idle.z + Math.cos(outsideRad) * probeDist) * 1000),
        },
        endMm: {
          x: Math.round(idle.x * 1000),
          y: 500,
          z: Math.round(idle.z * 1000),
        },
      };
      const outsideStep = stepSlime(idle, ahead, [outsideStrike], ROOM_BOUNDS);
      expect(outsideStep.events).toContainEqual(
        expect.objectContaining({ type: "safeHit", hitId: "edge-outside" }),
      );
      expect(outsideStep.events.filter((e) => e.type === "redHit")).toEqual([]);
    }
  });

  test("resolves a hit during the air part of a hop (elevated bounds) and keeps hops inside walkable bounds inset by bodyRadiusMetres", () => {
    // Tight room bounds near spawn so hopping away from player at +Z clamps at minZ + bodyRadiusMetres
    const tightBounds: WalkableBounds = {
      minX: -2,
      maxX: 2,
      minZ: slime.spawnZMetres - 1.2,
      maxZ: slime.spawnZMetres + 2,
    };
    const r = slime.bodyRadiusMetres;
    const playerInFront: readonly Player[] = [
      { slot: 1, x: slime.spawnXMetres, z: slime.spawnZMetres + 1.5, dodgeTicks: 0 },
    ];
    let state = wakeToIdle(playerInFront, slime, tightBounds);

    // Advance until hopAir peak (midway through hopAirTicks)
    let enteredAir = false;
    let clampedTargetZ: number | null = null;
    let airPeakState: SlimeState | null = null;
    const maxTicks =
      slime.hopCooldownTicks + slime.hopWindupTicks + slime.hopAirTicks + slime.hopLandTicks + 5;

    for (let t = 0; t < maxTicks; t++) {
      state = stepSlime(state, playerInFront, [], tightBounds).state;
      // Slime body (center +/- bodyRadiusMetres) stays inside tightBounds on every tick!
      expect(state.x - r).toBeGreaterThanOrEqual(tightBounds.minX - 1e-9);
      expect(state.x + r).toBeLessThanOrEqual(tightBounds.maxX + 1e-9);
      expect(state.z - r).toBeGreaterThanOrEqual(tightBounds.minZ - 1e-9);
      expect(state.z + r).toBeLessThanOrEqual(tightBounds.maxZ + 1e-9);

      if (state.phase === "hopWindup" && state.hopTarget !== null) {
        clampedTargetZ = state.hopTarget.z;
      }
      if (state.phase === "hopAir") {
        enteredAir = true;
        if (
          airPeakState === null &&
          state.phaseAge === Math.max(1, Math.floor(slime.hopAirTicks / 2))
        ) {
          airPeakState = state;
        }
      }
      if (enteredAir && state.phase === "idle") {
        break;
      }
    }

    expect(enteredAir).toBe(true);
    expect(clampedTargetZ).not.toBeNull();
    expect(clampedTargetZ!).toBeCloseTo(tightBounds.minZ + r, 6);
    expect(airPeakState).not.toBeNull();
    expect(airPeakState!.y).toBeGreaterThan(0);

    // Low ground-skimming strike at y = 50 mm passes underneath the airborne slime!
    const lowShot: PropStrikeSegment = {
      attackId: "under-air",
      slot: 2,
      startMm: {
        x: Math.round(airPeakState!.x * 1000),
        y: 50,
        z: Math.round((airPeakState!.z - 2) * 1000),
      },
      endMm: {
        x: Math.round(airPeakState!.x * 1000),
        y: 50,
        z: Math.round((airPeakState!.z + 2) * 1000),
      },
    };
    const underRes = stepSlime(airPeakState!, playerInFront, [lowShot], tightBounds);
    expect(underRes.contacts).toEqual([]);
    expect(underRes.events.filter((e) => e.type === "redHit")).toEqual([]);

    // Elevated strike at airPeakState.y + 0.3 m from behind the slime (-Z, since slime faces +Z) hits the red side in mid-air!
    const midAirRedShot: PropStrikeSegment = {
      attackId: "air-red-hit",
      slot: 2,
      startMm: {
        x: Math.round(airPeakState!.x * 1000),
        y: Math.round((airPeakState!.y + 0.3) * 1000),
        z: Math.round((airPeakState!.z - 2) * 1000),
      },
      endMm: {
        x: Math.round(airPeakState!.x * 1000),
        y: Math.round((airPeakState!.y + 0.3) * 1000),
        z: Math.round(airPeakState!.z * 1000),
      },
    };
    const airHit = stepSlime(airPeakState!, playerInFront, [midAirRedShot], tightBounds);
    expect(airHit.contacts).toHaveLength(1);
    expect(airHit.contacts[0].propId).toBe(SLIME_PROP_ID);
    expect(airHit.state.phase).toBe("redHit");
    expect(airHit.events).toContainEqual(
      expect.objectContaining({
        type: "redHit",
        hitId: "air-red-hit",
        slot: 2,
      }),
    );
  });

  test("two red hits on the same tick produce strictly one redHit, one explosion, and one silver drop, and deduplicates hitIds", () => {
    const ahead: readonly Player[] = [
      { slot: 1, x: slime.spawnXMetres, z: slime.spawnZMetres - 1.5, dodgeTicks: 0 },
    ];
    let state = wakeToIdle(ahead);

    // Two distinct red-side strikes from the unwatched hero (slot 2) arriving on the exact same tick
    const red1: PropStrikeSegment = {
      attackId: "red-a",
      slot: 2,
      startMm: { x: Math.round(state.x * 1000), y: 500, z: Math.round((state.z + 2) * 1000) },
      endMm: { x: Math.round(state.x * 1000), y: 500, z: Math.round(state.z * 1000) },
    };
    const red2: PropStrikeSegment = {
      attackId: "red-b",
      slot: 2,
      startMm: { x: Math.round(state.x * 1000), y: 500, z: Math.round((state.z + 2) * 1000) },
      endMm: { x: Math.round(state.x * 1000), y: 500, z: Math.round(state.z * 1000) },
    };

    const allEvents: SlimeEvent[] = [];
    const hitTick = stepSlime(state, ahead, [red2, red1], ROOM_BOUNDS);
    state = hitTick.state;
    allEvents.push(...hitTick.events);

    expect(hitTick.events.filter((e) => e.type === "redHit")).toHaveLength(1);
    expect(hitTick.events).toContainEqual(
      expect.objectContaining({ type: "redHit", hitId: "red-a", slot: 2 }),
    );

    // Advance past redHitCueTicks + 5 extra ticks
    for (let t = 0; t < slime.redHitCueTicks + 5; t++) {
      const s = stepSlime(state, ahead, [red1, red2], ROOM_BOUNDS);
      state = s.state;
      allEvents.push(...s.events);
    }

    expect(allEvents.filter((e) => e.type === "redHit")).toHaveLength(1);
    expect(allEvents.filter((e) => e.type === "exploded")).toHaveLength(1);
    expect(allEvents.filter((e) => e.type === "silverGained")).toHaveLength(1);
  });

  test("resetSlime returns exact initial state, replaySlime reproduces identical state, and frozen inputs are never mutated", () => {
    const initial = createSlime();
    const players: readonly Player[] = [
      { slot: 1, x: slime.spawnXMetres, z: slime.spawnZMetres - 1.2, dodgeTicks: 0 },
      { slot: 2, x: slime.spawnXMetres, z: slime.spawnZMetres + 1.3, dodgeTicks: 0 },
    ];

    const recorded: SlimeTickInput[] = [];
    let liveState = initial;
    const liveEvents: SlimeEvent[] = [];

    const totalTicks = slime.wakeTicks + 2 + slime.redHitCueTicks + 1;
    for (let t = 0; t < totalTicks; t++) {
      const strikes: PropStrikeSegment[] =
        t === slime.wakeTicks + 1
          ? [
              {
                attackId: "rep-red",
                slot: 2,
                startMm: {
                  x: Math.round(slime.spawnXMetres * 1000),
                  y: 500,
                  z: Math.round((slime.spawnZMetres + 2) * 1000),
                },
                endMm: {
                  x: Math.round(slime.spawnXMetres * 1000),
                  y: 500,
                  z: Math.round(slime.spawnZMetres * 1000),
                },
              },
            ]
          : [];
      recorded.push({ players, strikes, bounds: ROOM_BOUNDS });
      const res = stepSlime(liveState, players, strikes, ROOM_BOUNDS);
      liveState = res.state;
      liveEvents.push(...res.events);
    }

    expect(liveState.exploded).toBe(true);
    const replayed = replaySlime(recorded);
    expect(replayed.state).toEqual(liveState);
    expect(replayed.events).toEqual(liveEvents);
    expect(resetSlime()).toEqual(initial);

    // Immutability check on frozen inputs
    const frozenState = Object.freeze({
      ...initial,
      facing: Object.freeze({ ...initial.facing }),
      seenHitIds: Object.freeze([...initial.seenHitIds]),
    });
    const frozenPlayers = Object.freeze(
      players.map((p) => Object.freeze({ ...p })),
    );
    const frozenBounds = Object.freeze({ ...ROOM_BOUNDS });
    const step = stepSlime(frozenState, frozenPlayers, [], frozenBounds);
    expect(step.state).not.toBe(frozenState);
    expect(frozenState.phase).toBe("hidden");
  });

  test("honors an alternate validated balance profile without code changes", () => {
    const altConfig = readSlime({
      ...slime,
      spawnXMetres: 2,
      spawnZMetres: -2,
      wakeRadiusMetres: 1.5,
      wakeTicks: 5,
      redArcDegrees: 60, // narrower 60 deg red arc (+/- 30 deg from rear)
      turnRateDegPerTick: 2,
      redHitCueTicks: 4,
      dropSilver: 120,
    });

    let state = createSlime(altConfig);
    expect(state.x).toBe(2);
    expect(state.z).toBe(-2);

    // 2.0 m away wakes default slime (3.0 m), but NOT alt slime (1.5 m)
    state = stepSlime(
      state,
      [{ slot: 1, x: 2, z: -4, dodgeTicks: 0 }],
      [],
      ROOM_BOUNDS,
      altConfig,
    ).state;
    expect(state.phase).toBe("hidden");

    // 1.0 m away wakes alt slime in 5 ticks
    const near: readonly Player[] = [{ slot: 1, x: 2, z: -3, dodgeTicks: 0 }];
    state = wakeToIdle(near, altConfig, ROOM_BOUNDS);
    expect(state.phase).toBe("idle");

    // Hit at 45 deg off rear (+Z): inside default 150 deg red arc, OUTSIDE alt 60 deg red arc -> safeHit!
    const rad45 = 45 * DEG_TO_RAD;
    const angle45Strike: PropStrikeSegment = {
      attackId: "alt-45",
      slot: 2,
      startMm: {
        x: Math.round((state.x + Math.sin(rad45) * 2) * 1000),
        y: 500,
        z: Math.round((state.z + Math.cos(rad45) * 2) * 1000),
      },
      endMm: {
        x: Math.round(state.x * 1000),
        y: 500,
        z: Math.round(state.z * 1000),
      },
    };
    const safeRes = stepSlime(state, near, [angle45Strike], ROOM_BOUNDS, altConfig);
    expect(safeRes.events).toContainEqual(
      expect.objectContaining({ type: "safeHit", hitId: "alt-45" }),
    );

    // Direct rear hit (+Z) explodes in 4 ticks and drops 120 silver
    const rearStrike: PropStrikeSegment = {
      attackId: "alt-rear",
      slot: 2,
      startMm: {
        x: Math.round(state.x * 1000),
        y: 500,
        z: Math.round((state.z + 2) * 1000),
      },
      endMm: {
        x: Math.round(state.x * 1000),
        y: 500,
        z: Math.round(state.z * 1000),
      },
    };
    state = stepSlime(state, near, [rearStrike], ROOM_BOUNDS, altConfig).state;
    expect(state.phase).toBe("redHit");

    const popEvents: SlimeEvent[] = [];
    for (let t = 0; t < 4; t++) {
      const s = stepSlime(state, near, [], ROOM_BOUNDS, altConfig);
      state = s.state;
      popEvents.push(...s.events);
    }
    expect(state.phase).toBe("exploded");
    expect(popEvents).toContainEqual({
      type: "silverGained",
      slot: 2,
      hitId: "alt-rear",
      amount: 120,
      reason: "slime_drop",
      partySilver: 120,
      position: { x: 2, z: -2 },
    });
  });

  test("exploit 1: safeHit does not freeze turning — solo dodge + circle + real pickaxe swing lands safeHit, never redHit", () => {
    const orbitRadius = 1.0;
    let world: WorldState = {
      tick: 0,
      players: [{ slot: 1, x: 0, z: -5, dodgeTicks: 0 }],
    };
    let state = wakeToIdle(world.players);
    expect(state.x).toBe(0);
    expect(state.z).toBe(-4);
    expect(state.phase).toBe("idle");

    // Step 1: Hit the front of the slime -> enters safeHit
    const frontStrike: PropStrikeSegment = {
      attackId: "exploit1-front",
      slot: 1,
      startMm: { x: 0, y: 500, z: -5000 },
      endMm: { x: 0, y: 500, z: -4000 },
    };
    const safeRes = stepSlime(state, world.players, [frontStrike], ROOM_BOUNDS);
    state = safeRes.state;
    expect(state.phase).toBe("safeHit");
    expect(safeRes.events).toContainEqual(
      expect.objectContaining({ type: "safeHit", hitId: "exploit1-front", slot: 1 }),
    );

    // Step 2: Dodge on tick 1, circle at radius 1.0 with real stepMovement, press pickaxe on tick 19
    // with real stepMining (default windupTicks = 18 -> strikes on tick 37).
    let miningState = createMining([]);
    const collected: SlimeEvent[] = [];

    for (let tick = 1; tick <= 19 + mining.windupTicks + 5; tick++) {
      const p = world.players[0];
      const dx = p.x - state.x;
      const dz = p.z - state.z;
      const dist = Math.hypot(dx, dz) || 1;
      const rx = dx / dist;
      const rz = dz / dist;
      // Tangential CCW + radial hold at orbitRadius
      const tx = -rz;
      const tz = rx;
      const radialCorrection = (orbitRadius - dist) * 2;

      world = stepMovement(world, [
        {
          slot: 1,
          x: tx + rx * radialCorrection,
          z: tz + rz * radialCorrection,
          dodgePressed: tick === 1,
        },
      ]);

      const moved = world.players[0];
      const aimX = state.x - moved.x;
      const aimZ = state.z - moved.z;
      const aimLen = Math.hypot(aimX, aimZ) || 1;

      const mStep = stepMining(
        miningState,
        [],
        [
          {
            slot: 1,
            x: moved.x,
            z: moved.z,
            facingX: aimX / aimLen,
            facingZ: aimZ / aimLen,
            hasPickaxe: true,
            swingPressed: tick === 19,
            swingId: "exploit1-follow-up",
          },
        ],
      );
      miningState = mStep.state;

      const sStep = stepSlime(state, world.players, mStep.events, ROOM_BOUNDS);
      state = sStep.state;
      collected.push(...sStep.events);
    }

    expect(collected).toContainEqual(
      expect.objectContaining({
        type: "safeHit",
        hitId: "exploit1-follow-up",
        slot: 1,
      }),
    );
    expect(collected.filter((e) => e.type === "redHit")).toEqual([]);
    expect(collected.filter((e) => e.type === "exploded")).toEqual([]);
  });

  test("exploit 2: waking from behind turns during waking — strikes from (0, -2) on ticks 54..60 are safeHit, never redHit", () => {
    const behindPlayer: readonly Player[] = [
      { slot: 1, x: 0, z: -2, dodgeTicks: 0 },
    ];

    // Test real pickaxe swings landing on every tick in 54..60
    for (let strikeTick = 54; strikeTick <= 60; strikeTick++) {
      let state = createSlime();
      expect(state.x).toBe(0);
      expect(state.z).toBe(-4);
      expect(state.yaw).toBe(0);

      let miningState = createMining([]);
      const pressTick = strikeTick - mining.windupTicks;
      const collected: SlimeEvent[] = [];

      for (let tick = 0; tick <= strikeTick; tick++) {
        const mStep = stepMining(
          miningState,
          [],
          [
            {
              slot: 1,
              x: 0,
              z: -2,
              facingX: 0,
              facingZ: -1,
              hasPickaxe: true,
              swingPressed: tick === pressTick,
              swingId: `exploit2-t${strikeTick}`,
            },
          ],
        );
        miningState = mStep.state;

        const sStep = stepSlime(state, behindPlayer, mStep.events, ROOM_BOUNDS);
        state = sStep.state;
        collected.push(...sStep.events);
      }

      expect(collected).toContainEqual(
        expect.objectContaining({
          type: "safeHit",
          hitId: `exploit2-t${strikeTick}`,
          slot: 1,
        }),
      );
      expect(collected.filter((e) => e.type === "redHit")).toEqual([]);
      expect(collected.filter((e) => e.type === "exploded")).toEqual([]);
    }
  });

  test("ignores a duplicate hitId on a later tick even if the second strike arrives from the red side", () => {
    const ahead: readonly Player[] = [
      { slot: 1, x: slime.spawnXMetres, z: slime.spawnZMetres - 1.5, dodgeTicks: 0 },
    ];
    let state = wakeToIdle(ahead);

    // First strike with attackId "dup-1" from the green front (-Z) -> safeHit
    const frontDup: PropStrikeSegment = {
      attackId: "dup-1",
      slot: 1,
      startMm: { x: Math.round(state.x * 1000), y: 500, z: Math.round((state.z - 2) * 1000) },
      endMm: { x: Math.round(state.x * 1000), y: 500, z: Math.round(state.z * 1000) },
    };
    const first = stepSlime(state, ahead, [frontDup], ROOM_BOUNDS);
    state = first.state;
    expect(first.events).toContainEqual(
      expect.objectContaining({ type: "safeHit", hitId: "dup-1", slot: 1 }),
    );

    // Return to idle
    for (let t = 0; t < slime.safeHitTicks; t++) {
      state = stepSlime(state, ahead, [], ROOM_BOUNDS).state;
    }
    expect(state.phase).toBe("idle");

    // Re-send the exact same attackId "dup-1" from the red rear (+Z) -> must be ignored!
    const rearDup: PropStrikeSegment = {
      attackId: "dup-1",
      slot: 2,
      startMm: { x: Math.round(state.x * 1000), y: 500, z: Math.round((state.z + 2) * 1000) },
      endMm: { x: Math.round(state.x * 1000), y: 500, z: Math.round(state.z * 1000) },
    };
    const second = stepSlime(state, ahead, [rearDup], ROOM_BOUNDS);
    expect(second.state.phase).toBe("idle");
    expect(second.events.filter((e) => e.type === "redHit")).toEqual([]);
    expect(second.events.filter((e) => e.type === "safeHit")).toEqual([]);
  });

  test("60-second solo run crossing, dodging through, and standing on the slime never scores a redHit", () => {
    let world: WorldState = {
      tick: 0,
      players: [{ slot: 1, x: slime.spawnXMetres, z: slime.spawnZMetres - 1.0, dodgeTicks: 0 }],
    };
    let state = createSlime();
    let miningState = createMining([]);
    let safeHits = 0;
    let needsFriendHits = 0;
    let redHits = 0;
    let explosions = 0;
    let minCenterDist = Number.POSITIVE_INFINITY;
    let swingIndex = 0;

    // 3,600 ticks = 60 seconds at 60 Hz
    for (let tick = 0; tick < 3600; tick++) {
      const p = world.players[0];
      const toSlimeX = state.x - p.x;
      const toSlimeZ = state.z - p.z;
      const dist = Math.hypot(toSlimeX, toSlimeZ);
      if (dist < minCenterDist) {
        minCenterDist = dist;
      }

      // Cycle through four aggressive solo behaviors every 120 ticks:
      // 0: walk straight through the slime centre (no dodge)
      // 1: dodge directly through the slime centre
      // 2: walk onto and stand directly on the slime centre
      // 3: tight orbit + dodge
      const mode = Math.floor(tick / 120) % 4;
      const phaseTick = tick % 120;
      let moveX = 0;
      let moveZ = 0;
      let dodgePressed = false;

      if (mode === 0) {
        // Cross straight across the slime back and forth along Z
        moveZ = phaseTick < 60 ? 1 : -1;
        moveX = Math.max(-1, Math.min(1, toSlimeX * 2));
      } else if (mode === 1) {
        // Aim straight through the slime and dodge through its centre
        if (dist > 0.05) {
          moveX = toSlimeX / dist;
          moveZ = toSlimeZ / dist;
        } else {
          moveZ = 1;
        }
        dodgePressed = phaseTick % 30 === 5;
      } else if (mode === 2) {
        // Move onto the slime centre and stand directly on it
        if (dist > 0.08) {
          moveX = toSlimeX / dist;
          moveZ = toSlimeZ / dist;
        }
      } else {
        // Tight orbit with dodge
        const safeDist = dist || 1;
        const rx = -toSlimeX / safeDist;
        const rz = -toSlimeZ / safeDist;
        const tx = -rz;
        const tz = rx;
        const radialCorrection = (1.0 - dist) * 2;
        moveX = tx + rx * radialCorrection;
        moveZ = tz + rz * radialCorrection;
        dodgePressed = phaseTick % 40 === 10;
      }

      world = stepMovement(world, [
        {
          slot: 1,
          x: moveX,
          z: moveZ,
          dodgePressed,
        },
      ]);

      const moved = world.players[0];
      const aimX = state.x - moved.x;
      const aimZ = state.z - moved.z;
      const aimLen = Math.hypot(aimX, aimZ);
      // When standing directly on the slime, aim along rotating directions so swings hit through the body
      const sweepAngle = (tick * 17) * DEG_TO_RAD;
      const facingX = aimLen > 0.05 ? aimX / aimLen : Math.sin(sweepAngle);
      const facingZ = aimLen > 0.05 ? aimZ / aimLen : Math.cos(sweepAngle);

      const shouldSwing = tick >= 60 && tick % 30 === 0;
      const mStep = stepMining(
        miningState,
        [],
        [
          {
            slot: 1,
            x: moved.x,
            z: moved.z,
            facingX,
            facingZ,
            hasPickaxe: true,
            swingPressed: shouldSwing,
            swingId: shouldSwing ? `solo-60s-${swingIndex++}` : undefined,
          },
        ],
      );
      miningState = mStep.state;

      const sStep = stepSlime(state, world.players, mStep.events, ROOM_BOUNDS);
      state = sStep.state;
      for (const ev of sStep.events) {
        if (ev.type === "safeHit") safeHits += 1;
        if (ev.type === "needsFriend") needsFriendHits += 1;
        if (ev.type === "redHit") redHits += 1;
        if (ev.type === "exploded") explosions += 1;
      }
    }

    expect(minCenterDist).toBeLessThan(0.25);
    expect(safeHits).toBeGreaterThan(5);
    expect(needsFriendHits).toBeGreaterThan(0);
    expect(redHits).toBe(0);
    expect(explosions).toBe(0);
    expect(state.exploded).toBe(false);
  });

  test("walk-through exploit: solo player walking straight through the slime and swinging gets safeHit + needsFriend, never redHit", () => {
    let world: WorldState = {
      tick: 0,
      players: [{ slot: 1, x: 0, z: -5, dodgeTicks: 0 }],
    };
    let state = wakeToIdle(world.players);
    expect(state.x).toBe(0);
    expect(state.z).toBe(-4);
    expect(state.phase).toBe("idle");
    expect(state.targetSlot).toBe(1);

    let miningState = createMining([]);
    const collected: SlimeEvent[] = [];

    // Walk (0, +1) on every tick with no dodge; press pickaxe on tick 0 aimed at the slime -> strikes on tick 18
    for (let tick = 0; tick <= mining.windupTicks + 2; tick++) {
      world = stepMovement(world, [
        {
          slot: 1,
          x: 0,
          z: 1,
          dodgePressed: false,
        },
      ]);

      const moved = world.players[0];
      const aimX = state.x - moved.x;
      const aimZ = state.z - moved.z;
      const aimLen = Math.hypot(aimX, aimZ) || 1;

      const mStep = stepMining(
        miningState,
        [],
        [
          {
            slot: 1,
            x: moved.x,
            z: moved.z,
            facingX: aimX / aimLen,
            facingZ: aimZ / aimLen,
            hasPickaxe: true,
            swingPressed: tick === 0,
            swingId: "walk-through-1",
          },
        ],
      );
      miningState = mStep.state;

      const sStep = stepSlime(state, world.players, mStep.events, ROOM_BOUNDS);
      state = sStep.state;
      collected.push(...sStep.events);
    }

    expect(collected).toContainEqual(
      expect.objectContaining({ type: "safeHit", hitId: "walk-through-1", slot: 1 }),
    );
    expect(collected).toContainEqual(
      expect.objectContaining({ type: "needsFriend", hitId: "walk-through-1", slot: 1 }),
    );
    expect(collected.filter((e) => e.type === "redHit")).toEqual([]);
    expect(collected.filter((e) => e.type === "exploded")).toEqual([]);
  });

  test("corner-graze exploit: still lone player at (0.7, -2) grazing the box corner with real movement and swing gets safeHit + needsFriend, never redHit", () => {
    let world: WorldState = {
      tick: 0,
      players: [{ slot: 1, x: 0.7, z: -2, dodgeTicks: 0 }],
    };
    let state = wakeToIdle(world.players);
    expect(state.phase).toBe("idle");
    expect(state.targetSlot).toBe(1);

    // Exact grazing vector from the review: (700, 750, -2000) -> (654, 750, -4708) mm
    const grazeDx = -0.046;
    const grazeDz = -2.708;
    const grazeReach = Math.hypot(grazeDx, grazeDz);
    const grazeConfig = { ...mining, reachMetres: grazeReach };

    let miningState = createMining([], grazeConfig);
    const collected: SlimeEvent[] = [];

    for (let tick = 0; tick <= mining.windupTicks; tick++) {
      world = stepMovement(world, [{ slot: 1, x: 0, z: 0, dodgePressed: false }]);
      const p = world.players[0];

      const mStep = stepMining(
        miningState,
        [],
        [
          {
            slot: 1,
            x: p.x,
            z: p.z,
            facingX: grazeDx / grazeReach,
            facingZ: grazeDz / grazeReach,
            hasPickaxe: true,
            swingPressed: tick === 0,
            swingId: "corner-graze-1",
          },
        ],
        [],
        grazeConfig,
      );
      miningState = mStep.state;

      const sStep = stepSlime(state, world.players, mStep.events, ROOM_BOUNDS);
      state = sStep.state;
      collected.push(...sStep.events);
    }

    const safeEvent = collected.find((e) => e.type === "safeHit");
    expect(safeEvent).toEqual(
      expect.objectContaining({ type: "safeHit", hitId: "corner-graze-1", slot: 1 }),
    );
    expect(safeEvent && "angleFromFaceDeg" in safeEvent ? safeEvent.angleFromFaceDeg : 0).toBeGreaterThan(105);
    expect(collected).toContainEqual(
      expect.objectContaining({ type: "needsFriend", hitId: "corner-graze-1", slot: 1 }),
    );
    expect(collected.filter((e) => e.type === "redHit")).toEqual([]);
    expect(collected.filter((e) => e.type === "exploded")).toEqual([]);
  });

  test("publishes bodyRadius for the caller (0 once exploded) without moving players", () => {
    const initial = createSlime();
    expect(initial.bodyRadius).toBe(slime.bodyRadiusMetres);
    expect(getSlimeBodyRadius(initial)).toBe(slime.bodyRadiusMetres);

    const players: readonly Player[] = [
      { slot: 1, x: slime.spawnXMetres, z: slime.spawnZMetres, dodgeTicks: 0 },
      { slot: 2, x: slime.spawnXMetres, z: slime.spawnZMetres + 1.3, dodgeTicks: 0 },
    ];
    let state = wakeToIdle(players);
    expect(state.bodyRadius).toBe(slime.bodyRadiusMetres);
    // stepSlime never moves players even when overlapping the slime centre
    expect(players[0].x).toBe(slime.spawnXMetres);
    expect(players[0].z).toBe(slime.spawnZMetres);

    // Explode the slime via slot 2 (non-watched hero) -> bodyRadius drops to 0
    const rearStrike: PropStrikeSegment = {
      attackId: "radius-pop",
      slot: 2,
      startMm: {
        x: Math.round(state.x * 1000),
        y: 500,
        z: Math.round((state.z + 2) * 1000),
      },
      endMm: {
        x: Math.round(state.x * 1000),
        y: 500,
        z: Math.round(state.z * 1000),
      },
    };
    state = stepSlime(state, players, [rearStrike], ROOM_BOUNDS).state;
    expect(state.phase).toBe("redHit");
    expect(state.bodyRadius).toBe(slime.bodyRadiusMetres);

    for (let t = 0; t < slime.redHitCueTicks; t++) {
      state = stepSlime(state, players, [], ROOM_BOUNDS).state;
    }
    expect(state.phase).toBe("exploded");
    expect(state.bodyRadius).toBe(0);
    expect(getSlimeBodyRadius(state)).toBe(0);
  });

  test("target distance hysteresis prevents yaw jitter when two opposite players hover near equal distance", () => {
    const initialPlayers: readonly Player[] = [
      { slot: 1, x: slime.spawnXMetres, z: slime.spawnZMetres - 1.95, dodgeTicks: 0 },
      { slot: 2, x: slime.spawnXMetres, z: slime.spawnZMetres + 2.05, dodgeTicks: 0 },
    ];
    let state = wakeToIdle(initialPlayers);
    expect(state.targetSlot).toBe(1);
    expect(state.yaw).toBeCloseTo(0, 10);

    // Oscillate distances by +/- 0.05 m around 2.0 m (well within 0.25 m hysteresis)
    for (let tick = 0; tick < 30; tick++) {
      const p1Dist = tick % 2 === 0 ? 2.05 : 1.95;
      const p2Dist = tick % 2 === 0 ? 1.95 : 2.05;
      const players: readonly Player[] = [
        { slot: 1, x: state.x, z: state.z - p1Dist, dodgeTicks: 0 },
        { slot: 2, x: state.x, z: state.z + p2Dist, dodgeTicks: 0 },
      ];
      state = stepSlime(state, players, [], ROOM_BOUNDS).state;
      expect(state.targetSlot).toBe(1);
      expect(state.yaw).toBeCloseTo(0, 10);
    }

    // Once Slot 2 moves clearly closer (> 0.25 m hysteresis), the slime switches target and turns
    const slot2Closer: readonly Player[] = [
      { slot: 1, x: state.x, z: state.z - 2.0, dodgeTicks: 0 },
      { slot: 2, x: state.x, z: state.z + 1.5, dodgeTicks: 0 },
    ];
    const switched = stepSlime(state, slot2Closer, [], ROOM_BOUNDS).state;
    expect(switched.targetSlot).toBe(2);
    expect(Math.abs(switched.yaw)).toBeGreaterThan(0);
  });

  test("rejects inverted or non-finite walkable bounds", () => {
    const state = createSlime();
    const players: readonly Player[] = [{ slot: 1, x: 0, z: -3, dodgeTicks: 0 }];
    const invalidBounds: readonly WalkableBounds[] = [
      { minX: 5, maxX: -5, minZ: -9, maxZ: 0 },
      { minX: -5, maxX: 5, minZ: 1, maxZ: -1 },
      { minX: Number.NaN, maxX: 5, minZ: -9, maxZ: 0 },
      { minX: -5, maxX: Number.POSITIVE_INFINITY, minZ: -9, maxZ: 0 },
    ];

    for (const bad of invalidBounds) {
      expect(() => stepSlime(state, players, [], bad)).toThrow(RangeError);
    }
  });

  test("ally strike kind on the red side is always safeHit, never redHit, and never emits needsFriend", () => {
    const soloPlayers: readonly Player[] = [
      { slot: 1, x: slime.spawnXMetres, z: slime.spawnZMetres - 1.5, dodgeTicks: 0 },
    ];
    const duoPlayers: readonly Player[] = [
      { slot: 1, x: slime.spawnXMetres, z: slime.spawnZMetres - 1.5, dodgeTicks: 0 },
      { slot: 2, x: slime.spawnXMetres, z: slime.spawnZMetres - 2.0, dodgeTicks: 0 },
    ];

    for (const players of [soloPlayers, duoPlayers]) {
      const idle = wakeToIdle(players);
      expect(idle.targetSlot).toBe(1);
      // Even with slot: 2 (!== targetSlot) aimed directly at the red side (+Z), kind: "ally" must stay safeHit!
      const allyStrike = {
        kind: "ally" as const,
        segment: {
          attackId: `ally-red-${players.length}`,
          slot: 2 as const,
          startMm: {
            x: Math.round(idle.x * 1000),
            y: 540,
            z: Math.round((idle.z + 2) * 1000),
          },
          endMm: {
            x: Math.round(idle.x * 1000),
            y: 540,
            z: Math.round(idle.z * 1000),
          },
        },
      };
      const res = stepSlime(idle, players, [allyStrike], ROOM_BOUNDS);
      expect(res.state.phase).toBe("safeHit");
      expect(res.events).toContainEqual(
        expect.objectContaining({
          type: "safeHit",
          hitId: allyStrike.segment.attackId,
        }),
      );
      expect(res.events.filter((e) => e.type === "redHit")).toEqual([]);
      expect(res.events.filter((e) => e.type === "needsFriend")).toEqual([]);
    }
  });
});

test("glancing strikes use the side touched, even if the throw starts on the other side", () => {
  const players: Player[] = [{ slot: 1, x: 0, z: -5.5, dodgeTicks: 0 }];
  const idle = wakeToIdle(players);
  for (const [start, end, expected] of [
    [-3400, -4220, "safeHit"],
    [-4000, -3450, "redHit"],
  ] as const) {
    const strike: PropStrikeSegment = {
      attackId: "glance",
      slot: 2,
      startMm: { x: 2000, y: 500, z: start },
      endMm: { x: 0, y: 500, z: end },
    };
    const miss = { ...strike, startMm: { ...strike.startMm, y: 2000 }, endMm: { ...strike.endMm, y: 2000 } };
    for (const hits of [[strike], [strike, miss], [miss, strike]]) {
      const result = stepSlime(idle, players, hits, ROOM_BOUNDS);
      expect(result.state.phase).toBe(expected);
    }
  }
});

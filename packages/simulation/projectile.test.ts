import { describe, expect, test } from "bun:test";
import { movement } from "@logans-world/content";
import {
  CASTER_RELEASE_START,
  casterConfig,
  createCaster,
  stepCaster,
  type CasterReleaseEvent,
} from "./src/caster";
import { stepMovement } from "./src/movement";
import {
  createProjectiles,
  extractCasterReleases,
  PROJECTILE_IMPACT_RADIUS_METRES,
  PROJECTILE_SPEED_MPS,
  projectileConfig,
  readProjectile,
  stepProjectiles,
  type ProjectileConfig,
  type ProjectileEvent,
  type ProjectileRelease,
} from "./src/projectile";
import { TICKS_PER_SECOND } from "./src/timing";
import type { MovementInput, Player, Slot, WorldState } from "./src/world";

const DEG_TO_RAD = Math.PI / 180;
const MAX_REMAINING_DODGE_TICKS = movement.dodgeTicks - 1;

function expectedFlightTicks(
  distanceMetres: number,
  config: ProjectileConfig = projectileConfig,
): number {
  if (distanceMetres <= 0) return 1;
  const stepDistance = config.speedMps / TICKS_PER_SECOND;
  return Math.max(1, Math.ceil((distanceMetres - 1e-9) / stepDistance));
}

function makeRelease(options: {
  castId: number;
  origin?: { x: number; z: number };
  target: { x: number; z: number };
  stale?: boolean;
  direction?: { x: number; z: number };
}): ProjectileRelease {
  const origin = options.origin ?? { x: 0, z: 0 };
  const dx = options.target.x - origin.x;
  const dz = options.target.z - origin.z;
  const dist = Math.hypot(dx, dz);
  const direction =
    options.direction ??
    (dist > 0 ? { x: dx / dist, z: dz / dist } : { x: 0, z: -1 });
  const stale = options.stale ?? false;
  return {
    castId: options.castId,
    origin,
    aim: {
      point: options.target,
      direction,
      lost: stale,
    },
    stale,
  };
}

function polarPlayer(
  slot: Slot,
  origin: { x: number; z: number },
  radius: number,
  angleDeg: number,
): Player {
  const rad = angleDeg * DEG_TO_RAD;
  return {
    slot,
    x: origin.x + Math.cos(rad) * radius,
    z: origin.z + Math.sin(rad) * radius,
    dodgeTicks: 0,
  };
}

describe("projectile JSON config validation", () => {
  test("loads and freezes packages/simulation/src/projectile.json", () => {
    expect(Object.isFrozen(projectileConfig)).toBe(true);
    expect(projectileConfig.version).toBe(1);
    expect(PROJECTILE_SPEED_MPS).toBe(projectileConfig.speedMps);
    expect(PROJECTILE_IMPACT_RADIUS_METRES).toBe(
      projectileConfig.impactRadiusMetres,
    );
    expect(projectileConfig.speedMps).toBeGreaterThan(0);
    expect(projectileConfig.impactRadiusMetres).toBeGreaterThan(0);
  });

  test("rejects invalid speed, radius, version, or unknown fields", () => {
    const invalidInputs: unknown[] = [
      null,
      {},
      [],
      { ...projectileConfig, version: 2 },
      { ...projectileConfig, extra: 1 },
      { ...projectileConfig, speedMps: 0 },
      { ...projectileConfig, speedMps: -5 },
      { ...projectileConfig, speedMps: Number.NaN },
      { ...projectileConfig, speedMps: Number.POSITIVE_INFINITY },
      { ...projectileConfig, speedMps: "10" },
      { ...projectileConfig, impactRadiusMetres: 0 },
      { ...projectileConfig, impactRadiusMetres: -1 },
      { ...projectileConfig, impactRadiusMetres: Number.NaN },
      { ...projectileConfig, impactRadiusMetres: Number.POSITIVE_INFINITY },
      { version: 1, speedMps: 10 },
      { version: 1, impactRadiusMetres: 1.25 },
    ];

    for (const invalid of invalidInputs) {
      expect(() => readProjectile(invalid)).toThrow();
    }
  });
});

describe("createProjectiles and stepProjectiles", () => {
  test("consumes #30 stale aim release snapshot, flies to the frozen stale point, and misses relocated players", () => {
    const origin = { x: 0, z: 0 };
    const radius =
      (casterConfig.minCircleRadiusMetres +
        casterConfig.maxCircleRadiusMetres) *
      0.5;
    const stepDeg = Math.max(
      casterConfig.minStepArcDegrees * 2,
      Math.min(
        casterConfig.maxStepArcDegrees * 0.5,
        (casterConfig.requiredArcDegrees /
          Math.max(1, casterConfig.windupTicks - 2)) *
          1.6,
      ),
    );

    let caster = createCaster(origin.x, origin.z);
    let projectiles = createProjectiles();
    let releaseSnapshot: CasterReleaseEvent | null = null;
    let impactEvent: ProjectileEvent | null = null;
    const allEvents: ProjectileEvent[] = [];

    // Drive #30 stepCaster until release while both players circle to confuse the tree
    for (let age = 0; age <= CASTER_RELEASE_START; age++) {
      const p1 = polarPlayer(1, origin, radius * 0.9, age * stepDeg);
      const p2 = polarPlayer(2, origin, radius, 180 - age * stepDeg);
      const castStep = stepCaster(caster, [p1, p2]);
      caster = castStep.caster;

      const releases = extractCasterReleases(castStep.events);
      if (releases.length > 0) {
        releaseSnapshot = releases[0];
      }

      const projStep = stepProjectiles(projectiles, [p1, p2], releases);
      projectiles = projStep.state;
      allEvents.push(...projStep.events);
    }

    expect(releaseSnapshot).not.toBeNull();
    expect(releaseSnapshot!.stale).toBe(true);
    expect(releaseSnapshot!.aim.lost).toBe(true);

    // Move both players far behind the tree (opposite the stale aim point) while the projectile finishes flight
    const stalePoint = releaseSnapshot!.aim.point;
    const safePlayers: readonly Player[] = [
      {
        slot: 1,
        x: -stalePoint.x * 2,
        z: -stalePoint.z * 2,
        dodgeTicks: 0,
      },
      {
        slot: 2,
        x: -stalePoint.x * 2 - 2,
        z: -stalePoint.z * 2,
        dodgeTicks: 0,
      },
    ];

    const dist = Math.hypot(
      stalePoint.x - origin.x,
      stalePoint.z - origin.z,
    );
    const totalTicks = expectedFlightTicks(dist);

    // 1 tick already elapsed on the release tick; step remaining ticks until arrival
    for (let tick = 2; tick <= totalTicks; tick++) {
      const step = stepProjectiles(projectiles, safePlayers);
      projectiles = step.state;
      allEvents.push(...step.events);
    }

    expect(projectiles.projectiles).toEqual([]);
    const impacts = allEvents.filter((e) => e.type === "impact");
    expect(impacts).toHaveLength(1);
    impactEvent = impacts[0];
    expect(impactEvent).toEqual({
      type: "impact",
      castId: releaseSnapshot!.castId,
      origin,
      position: stalePoint,
      direction: expect.objectContaining({
        x: expect.any(Number),
        z: expect.any(Number),
      }),
      radius: projectileConfig.impactRadiusMetres,
      stale: true,
      hitSlots: [],
      dodgedSlots: [],
    });
    expect(allEvents.filter((e) => e.type === "hit")).toEqual([]);
    expect(allEvents.filter((e) => e.type === "dodged")).toEqual([]);
  });

  test("flies straight to the fixed release point without retargeting and resolves moving targets once on arrival", () => {
    const target = { x: 0, z: 4 };
    const release = makeRelease({ castId: 1, target });
    const flightTicks = expectedFlightTicks(4);

    let projectiles = createProjectiles();
    const collected: ProjectileEvent[] = [];

    for (let tick = 1; tick <= flightTicks; tick++) {
      // Mid-flight: slot 2 stands right along the projectile path at z = 2 (must NOT trigger mid-flight hit),
      // while slot 1 flees away from target (0, 4) to (0, 4 + radius + 3).
      // On arrival tick: slot 2 steps into target (0, 4) and gets hit; slot 1 is safely out of range.
      const players: readonly Player[] =
        tick < flightTicks
          ? [
              {
                slot: 1,
                x: 0,
                z: target.z + projectileConfig.impactRadiusMetres + 3,
                dodgeTicks: 0,
              },
              { slot: 2, x: 0, z: 2, dodgeTicks: 0 },
            ]
          : [
              {
                slot: 1,
                x: 0,
                z: target.z + projectileConfig.impactRadiusMetres + 3,
                dodgeTicks: 0,
              },
              { slot: 2, x: 0, z: target.z, dodgeTicks: 0 },
            ];

      const step = stepProjectiles(
        projectiles,
        players,
        tick === 1 ? [release] : [],
      );
      projectiles = step.state;
      collected.push(...step.events);

      if (tick < flightTicks) {
        expect(step.events).toEqual([]);
        expect(step.projectiles).toHaveLength(1);
        // Strictly straight line along +Z (x === 0, z increases monotonically)
        expect(step.projectiles[0].position.x).toBeCloseTo(0, 10);
        expect(step.projectiles[0].position.z).toBeCloseTo(
          (projectileConfig.speedMps / TICKS_PER_SECOND) * tick,
          10,
        );
        // Never retargeted toward fled slot 1
        expect(step.projectiles[0].target).toEqual(target);
      }
    }

    expect(projectiles.projectiles).toEqual([]);
    expect(collected).toEqual([
      {
        type: "impact",
        castId: 1,
        origin: { x: 0, z: 0 },
        position: target,
        direction: { x: 0, z: 1 },
        radius: projectileConfig.impactRadiusMetres,
        stale: false,
        hitSlots: [2],
        dodgedSlots: [],
      },
      {
        type: "hit",
        castId: 1,
        slot: 2,
        position: target,
        radius: projectileConfig.impactRadiusMetres,
        stale: false,
        dodgeAge: null,
      },
    ]);

    // Stepping again after arrival emits nothing (area resolves once only)
    const afterArrival = stepProjectiles(projectiles, [
      { slot: 1, x: 0, z: target.z, dodgeTicks: 0 },
      { slot: 2, x: 0, z: target.z, dodgeTicks: 0 },
    ]);
    expect(afterArrival.events).toEqual([]);
  });

  test("resolves joint hits for both players in deterministic slot order and honors exact impact radius boundary", () => {
    const r = projectileConfig.impactRadiusMetres;
    const target = { x: 0, z: 3 };
    const flightTicks = expectedFlightTicks(3);
    const release = makeRelease({ castId: 7, target });

    // Place slot 1 at exact boundary (dist === r) and slot 2 inside (dist === r * 0.5), passed reversed
    const bothInsideReversed: readonly Player[] = [
      { slot: 2, x: r * 0.5, z: target.z, dodgeTicks: 0 },
      { slot: 1, x: -r, z: target.z, dodgeTicks: 0 },
    ];

    let projectiles = createProjectiles();
    let arrivalEvents: readonly ProjectileEvent[] = [];

    for (let tick = 1; tick <= flightTicks; tick++) {
      const step = stepProjectiles(
        projectiles,
        bothInsideReversed,
        tick === 1 ? [release] : [],
      );
      projectiles = step.state;
      if (tick === flightTicks) {
        arrivalEvents = step.events;
      }
    }

    expect(arrivalEvents).toEqual([
      {
        type: "impact",
        castId: 7,
        origin: { x: 0, z: 0 },
        position: target,
        direction: { x: 0, z: 1 },
        radius: r,
        stale: false,
        hitSlots: [1, 2],
        dodgedSlots: [],
      },
      {
        type: "hit",
        castId: 7,
        slot: 1,
        position: target,
        radius: r,
        stale: false,
        dodgeAge: null,
      },
      {
        type: "hit",
        castId: 7,
        slot: 2,
        position: target,
        radius: r,
        stale: false,
        dodgeAge: null,
      },
    ]);

    // Just outside impact radius (r + 0.01) misses cleanly
    let missState = createProjectiles();
    let missEvents: readonly ProjectileEvent[] = [];
    for (let tick = 1; tick <= flightTicks; tick++) {
      const step = stepProjectiles(
        missState,
        [{ slot: 1, x: r + 0.01, z: target.z, dodgeTicks: 0 }],
        tick === 1 ? [release] : [],
      );
      missState = step.state;
      if (tick === flightTicks) missEvents = step.events;
    }
    expect(missEvents).toHaveLength(1);
    expect(missEvents[0]).toEqual(
      expect.objectContaining({
        type: "impact",
        castId: 7,
        hitSlots: [],
        dodgedSlots: [],
      }),
    );
  });

  test("resolves dodge immunity timing on arrival using real stepMovement across boundary ages", () => {
    const target = { x: 0, z: 4 };
    const flightTicks = expectedFlightTicks(4);
    const release = makeRelease({ castId: 1, target });

    // Ensure the flight has enough ticks to trigger a dodge covering up to MAX_REMAINING_DODGE_TICKS
    const preDelayTicks = Math.max(0, movement.dodgeTicks + 2 - flightTicks);
    const arrivalTick = preDelayTicks + flightTicks;

    function runArrivalAtDodgeAge(targetDodgeAge: number) {
      const dodgeTriggerTick = arrivalTick - targetDodgeAge;
      let world: WorldState = {
        tick: 0,
        players: [
          { slot: 1, x: 0, z: target.z, dodgeTicks: 0 },
          { slot: 2, x: 0, z: target.z, dodgeTicks: 0 }, // slot 2 stays stationary (vulnerable)
        ],
      };
      let projectiles = createProjectiles();
      let arrivalEvents: readonly ProjectileEvent[] = [];

      for (let tick = 1; tick <= arrivalTick; tick++) {
        const inputs: MovementInput[] =
          tick >= dodgeTriggerTick
            ? [
                {
                  slot: 1,
                  x: (tick - dodgeTriggerTick) % 2 === 0 ? 1 : -1,
                  z: 0,
                  dodgePressed: tick === dodgeTriggerTick,
                },
              ]
            : [];
        world = stepMovement(world, inputs);

        const releases = tick === preDelayTicks + 1 ? [release] : [];
        const step = stepProjectiles(projectiles, world.players, releases);
        projectiles = step.state;
        if (tick === arrivalTick) {
          arrivalEvents = step.events;
        }
      }

      return { world, arrivalEvents };
    }

    // Startup vulnerability (age 0 and age immuneFrom - 1)
    if (movement.immuneFrom > 0) {
      const age0 = runArrivalAtDodgeAge(0);
      expect(age0.world.players[0].dodgeTicks).toBe(MAX_REMAINING_DODGE_TICKS);
      expect(age0.arrivalEvents).toContainEqual(
        expect.objectContaining({ type: "hit", castId: 1, slot: 1, dodgeAge: 0 }),
      );

      const preAge = movement.immuneFrom - 1;
      const pre = runArrivalAtDodgeAge(preAge);
      expect(pre.world.players[0].dodgeTicks).toBe(
        MAX_REMAINING_DODGE_TICKS - preAge,
      );
      expect(pre.arrivalEvents).toContainEqual(
        expect.objectContaining({
          type: "hit",
          castId: 1,
          slot: 1,
          dodgeAge: preAge,
        }),
      );
    }

    // Lower immunity boundary (age === immuneFrom): slot 1 dodges while stationary slot 2 takes a hit
    const lower = runArrivalAtDodgeAge(movement.immuneFrom);
    expect(lower.world.players[0].dodgeTicks).toBe(
      MAX_REMAINING_DODGE_TICKS - movement.immuneFrom,
    );
    expect(lower.arrivalEvents).toEqual([
      expect.objectContaining({
        type: "impact",
        castId: 1,
        hitSlots: [2],
        dodgedSlots: [1],
      }),
      expect.objectContaining({
        type: "dodged",
        castId: 1,
        slot: 1,
        dodgeAge: movement.immuneFrom,
      }),
      expect.objectContaining({
        type: "hit",
        castId: 1,
        slot: 2,
        dodgeAge: null,
      }),
    ]);

    // Upper immunity boundary (age === immuneThrough): slot 1 still immune
    const upper = runArrivalAtDodgeAge(movement.immuneThrough);
    expect(upper.world.players[0].dodgeTicks).toBe(
      MAX_REMAINING_DODGE_TICKS - movement.immuneThrough,
    );
    expect(upper.arrivalEvents).toContainEqual(
      expect.objectContaining({
        type: "dodged",
        castId: 1,
        slot: 1,
        dodgeAge: movement.immuneThrough,
      }),
    );

    // Late vulnerability (age === immuneThrough + 1)
    const lateAge = movement.immuneThrough + 1;
    const late = runArrivalAtDodgeAge(lateAge);
    const expectedLateRemaining = MAX_REMAINING_DODGE_TICKS - lateAge;
    expect(late.world.players[0].dodgeTicks).toBe(expectedLateRemaining);
    expect(late.arrivalEvents).toContainEqual(
      expect.objectContaining({
        type: "hit",
        castId: 1,
        slot: 1,
        dodgeAge: expectedLateRemaining > 0 ? lateAge : null,
      }),
    );

    // Exhausted dodge (dodgeTicks === 0): vulnerable
    const exhausted = runArrivalAtDodgeAge(MAX_REMAINING_DODGE_TICKS);
    expect(exhausted.world.players[0].dodgeTicks).toBe(0);
    expect(exhausted.arrivalEvents).toContainEqual(
      expect.objectContaining({
        type: "hit",
        castId: 1,
        slot: 1,
        dodgeAge: null,
      }),
    );
  });

  test("resolves zero-distance releases immediately on the release tick with finite direction", () => {
    const origin = { x: 2, z: -1 };
    const zeroRelease = makeRelease({
      castId: 1,
      origin,
      target: origin,
      direction: { x: 0, z: -1 },
    });

    const step = stepProjectiles(
      createProjectiles(),
      [{ slot: 1, x: origin.x, z: origin.z, dodgeTicks: 0 }],
      [zeroRelease],
    );

    expect(step.projectiles).toEqual([]);
    expect(step.events).toEqual([
      {
        type: "impact",
        castId: 1,
        origin,
        position: origin,
        direction: { x: 0, z: -1 },
        radius: projectileConfig.impactRadiusMetres,
        stale: false,
        hitSlots: [1],
        dodgedSlots: [],
      },
      {
        type: "hit",
        castId: 1,
        slot: 1,
        position: origin,
        radius: projectileConfig.impactRadiusMetres,
        stale: false,
        dodgeAge: null,
      },
    ]);
  });

  test("ignores duplicate releases with the same castId (same tick, mid-flight, and post-impact)", () => {
    const target = { x: 0, z: 3 };
    const flightTicks = expectedFlightTicks(3);
    const release = makeRelease({ castId: 1, target });
    const players: readonly Player[] = [
      { slot: 1, x: 0, z: target.z, dodgeTicks: 0 },
    ];

    // Duplicate in the same releases array spawns only 1 projectile
    let step = stepProjectiles(createProjectiles(), players, [
      release,
      release,
    ]);
    let state = step.state;
    const allEvents: ProjectileEvent[] = [...step.events];
    if (flightTicks > 1) {
      expect(step.projectiles).toHaveLength(1);
    }

    // Re-sending the same castId mid-flight is ignored and does not reset progress
    for (let tick = 2; tick <= flightTicks; tick++) {
      step = stepProjectiles(state, players, [release]);
      state = step.state;
      allEvents.push(...step.events);
    }

    // Re-sending the same castId after impact is ignored
    const postImpact = stepProjectiles(state, players, [release]);
    allEvents.push(...postImpact.events);

    expect(postImpact.projectiles).toEqual([]);
    expect(allEvents.filter((e) => e.type === "impact")).toHaveLength(1);
    expect(allEvents.filter((e) => e.type === "hit")).toHaveLength(1);
  });

  test("reset via createProjectiles clears in-flight spells and castId history so castId 1 works again", () => {
    const target = { x: 0, z: 4 };
    const flightTicks = expectedFlightTicks(4);
    const release = makeRelease({ castId: 1, target });
    const players: readonly Player[] = [
      { slot: 1, x: 0, z: target.z, dodgeTicks: 0 },
    ];

    // Start cast 1 in flight (or complete it)
    let state = stepProjectiles(createProjectiles(), players, [release]).state;
    for (let tick = 2; tick <= flightTicks; tick++) {
      state = stepProjectiles(state, players).state;
    }
    expect(state.seenCastIds).toEqual([1]);

    // Before reset, castId 1 is rejected as duplicate
    expect(stepProjectiles(state, players, [release]).events).toEqual([]);

    // After reset, createProjectiles() clears history and accepts castId 1 cleanly
    let resetState = createProjectiles();
    expect(resetState.projectiles).toEqual([]);
    expect(resetState.seenCastIds).toEqual([]);

    const resetEvents: ProjectileEvent[] = [];
    for (let tick = 1; tick <= flightTicks; tick++) {
      const step = stepProjectiles(
        resetState,
        players,
        tick === 1 ? [release] : [],
      );
      resetState = step.state;
      resetEvents.push(...step.events);
    }

    expect(resetEvents.filter((e) => e.type === "impact")).toHaveLength(1);
    expect(resetEvents.filter((e) => e.type === "hit")).toHaveLength(1);
  });

  test("honors alternate validated speed and radius data", () => {
    const fastWide = readProjectile({
      version: 1,
      speedMps: 24,
      impactRadiusMetres: 2.5,
    });
    const target = { x: 0, z: 4 };
    const release = makeRelease({ castId: 1, target });

    // At 24 m/s (0.4 m/tick), 4 m takes exactly 10 ticks (vs 24 ticks at default 10 m/s)
    const fastTicks = expectedFlightTicks(4, fastWide);
    expect(fastTicks).toBe(10);

    // Player at distance 2.2 m from target: hits under radius 2.5 m, misses under narrower 0.75 m radius
    const player: readonly Player[] = [
      { slot: 1, x: 2.2, z: target.z, dodgeTicks: 0 },
    ];

    let state = createProjectiles();
    let impactTick: number | null = null;
    let events: readonly ProjectileEvent[] = [];

    for (let tick = 1; tick <= fastTicks; tick++) {
      const step = stepProjectiles(
        state,
        player,
        tick === 1 ? [release] : [],
        { projectile: fastWide },
      );
      state = step.state;
      if (step.events.length > 0) {
        impactTick = tick;
        events = step.events;
      }
    }

    expect(impactTick).toBe(10);
    expect(events).toEqual([
      expect.objectContaining({
        type: "impact",
        castId: 1,
        radius: 2.5,
        hitSlots: [1],
      }),
      expect.objectContaining({
        type: "hit",
        castId: 1,
        slot: 1,
        radius: 2.5,
      }),
    ]);

    // Narrow radius (0.75 m) misses the same player at 2.2 m
    const slowNarrow = readProjectile({
      version: 1,
      speedMps: 6,
      impactRadiusMetres: 0.75,
    });
    const slowTicks = expectedFlightTicks(4, slowNarrow);
    expect(slowTicks).toBe(40);

    let narrowState = createProjectiles();
    let narrowImpactTick: number | null = null;
    let narrowEvents: readonly ProjectileEvent[] = [];
    for (let tick = 1; tick <= slowTicks; tick++) {
      const step = stepProjectiles(
        narrowState,
        player,
        tick === 1 ? [release] : [],
        { projectile: slowNarrow },
      );
      narrowState = step.state;
      if (step.events.length > 0) {
        narrowImpactTick = tick;
        narrowEvents = step.events;
      }
    }

    expect(narrowImpactTick).toBe(40);
    expect(narrowEvents).toEqual([
      expect.objectContaining({
        type: "impact",
        castId: 1,
        radius: 0.75,
        hitSlots: [],
        dodgedSlots: [],
      }),
    ]);
  });

  test("does not mutate input state, releases, or players", () => {
    const initial = createProjectiles();
    const frozenInitial = Object.freeze({
      projectiles: Object.freeze([...initial.projectiles]),
      seenCastIds: Object.freeze([...initial.seenCastIds]),
    });
    const release = Object.freeze(makeRelease({ castId: 1, target: { x: 0, z: 4 } }));
    const frozenReleases = Object.freeze([release]);
    const p1 = Object.freeze({ slot: 1 as const, x: 0, z: 4, dodgeTicks: 0 });
    const frozenPlayers = Object.freeze([p1]);

    const step1 = stepProjectiles(frozenInitial, frozenPlayers, frozenReleases);
    expect(step1.state).not.toBe(frozenInitial);
    expect(frozenInitial.projectiles).toEqual([]);
    expect(frozenInitial.seenCastIds).toEqual([]);

    const frozenMidFlight = Object.freeze({
      projectiles: Object.freeze(
        step1.state.projectiles.map((p) =>
          Object.freeze({
            ...p,
            origin: Object.freeze({ ...p.origin }),
            target: Object.freeze({ ...p.target }),
            position: Object.freeze({ ...p.position }),
            direction: Object.freeze({ ...p.direction }),
          }),
        ),
      ),
      seenCastIds: Object.freeze([...step1.state.seenCastIds]),
    });

    const step2 = stepProjectiles(frozenMidFlight, frozenPlayers);
    expect(step2.state).not.toBe(frozenMidFlight);
    expect(frozenMidFlight.projectiles[0].age).toBe(1);
    expect(step2.projectiles[0].age).toBe(2);
  });
});

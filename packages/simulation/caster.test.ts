import { describe, expect, test } from "bun:test";
import {
  CASTER_CYCLE_TICKS,
  CASTER_RECOVERY_END,
  CASTER_RECOVERY_START,
  CASTER_RELEASE_END,
  CASTER_RELEASE_START,
  CASTER_WINDUP_END,
  CASTER_WINDUP_START,
  casterConfig,
  createCaster,
  readCaster,
  stepCaster,
  type CasterConfig,
  type CasterEvent,
  type CasterState,
} from "./src/caster";
import { stepMovement, TICK_DURATION_SECONDS, WALK_SPEED_MPS } from "./src/movement";
import type { Player, Slot, WorldState } from "./src/world";

const DEG_TO_RAD = Math.PI / 180;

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

function midCircleRadius(config: CasterConfig): number {
  return (config.minCircleRadiusMetres + config.maxCircleRadiusMetres) * 0.5;
}

/**
 * Picks a clean per-tick angular step (degrees) guaranteed to sit inside
 * (minStepArcDegrees, maxStepArcDegrees) and reach requiredArcDegrees well
 * within windupTicks.
 */
function validCircleStepDeg(config: CasterConfig): number {
  const needed = (config.requiredArcDegrees / Math.max(1, config.windupTicks - 2)) * 1.6;
  const upperBound = Math.min(config.maxStepArcDegrees * 0.5, config.requiredArcDegrees * 0.25);
  const lowerBound = config.minStepArcDegrees * 2;
  return Math.max(lowerBound, Math.min(upperBound, needed));
}

describe("caster JSON config validation", () => {
  test("loads and freezes packages/content/data/caster.json with consistent derived phase constants", () => {
    expect(Object.isFrozen(casterConfig)).toBe(true);
    expect(casterConfig.version).toBe(1);
    expect(CASTER_WINDUP_START).toBe(0);
    expect(CASTER_WINDUP_END).toBe(casterConfig.windupTicks - 1);
    expect(CASTER_RELEASE_START).toBe(casterConfig.windupTicks);
    expect(CASTER_RELEASE_END).toBe(
      casterConfig.windupTicks + casterConfig.releaseTicks - 1,
    );
    expect(CASTER_RECOVERY_START).toBe(
      casterConfig.windupTicks + casterConfig.releaseTicks,
    );
    expect(CASTER_RECOVERY_END).toBe(
      casterConfig.windupTicks +
        casterConfig.releaseTicks +
        casterConfig.recoveryTicks -
        1,
    );
    expect(CASTER_CYCLE_TICKS).toBe(
      casterConfig.windupTicks +
        casterConfig.releaseTicks +
        casterConfig.recoveryTicks,
    );
  });

  test("rejects invalid caster records before simulation", () => {
    const invalidInputs: unknown[] = [
      null,
      {},
      [],
      { ...casterConfig, version: 2 },
      { ...casterConfig, extra: 1 },
      { ...casterConfig, windupTicks: 0 },
      { ...casterConfig, releaseTicks: 1.5 },
      { ...casterConfig, recoveryTicks: NaN },
      { ...casterConfig, windupTicks: 3600 },
      { ...casterConfig, minCircleRadiusMetres: 0 },
      {
        ...casterConfig,
        maxCircleRadiusMetres: casterConfig.minCircleRadiusMetres,
      },
      { ...casterConfig, requiredArcDegrees: 0 },
      { ...casterConfig, requiredArcDegrees: 721 },
      { ...casterConfig, minStepArcDegrees: -0.1 },
      {
        ...casterConfig,
        minStepArcDegrees: casterConfig.requiredArcDegrees,
      },
      {
        ...casterConfig,
        maxStepArcDegrees: casterConfig.minStepArcDegrees,
      },
      { ...casterConfig, maxStepArcDegrees: 180 },
    ];

    for (const invalid of invalidInputs) {
      expect(() => readCaster(invalid)).toThrow();
    }
  });
});

describe("createCaster and stepCaster", () => {
  test("tracks the nearest player with stable lower-slot tie-breaking and releases accurately when not confused", () => {
    const origin = { x: 2, z: -3 };
    let caster = createCaster(origin.x, origin.z);
    expect(caster.age).toBe(-1);
    expect(caster.castId).toBe(0);

    // Tick 0: slot 2 is closer -> tracks slot 2
    const tick0 = stepCaster(caster, [
      { slot: 1, x: 2, z: 3, dodgeTicks: 0 }, // dist 6
      { slot: 2, x: 5, z: -3, dodgeTicks: 0 }, // dist 3 along +X
    ]);
    caster = tick0.caster;
    expect(tick0.castId).toBe(1);
    expect(tick0.phase).toBe("windup");
    expect(tick0.age).toBe(0);
    expect(tick0.aim.targetSlot).toBe(2);
    expect(tick0.aim.lost).toBe(false);
    expect(tick0.aim.point).toEqual({ x: 5, z: -3 });
    expect(tick0.aim.direction.x).toBeCloseTo(1, 10);
    expect(tick0.aim.direction.z).toBeCloseTo(0, 10);
    expect(tick0.events).toEqual([
      {
        type: "phase",
        castId: 1,
        phase: "windup",
        age: 0,
        origin,
        aim: tick0.aim,
      },
    ]);

    // Tick 1: exact distance tie with reversed array order -> slot 1 wins
    const tick1 = stepCaster(caster, [
      { slot: 2, x: 5, z: -3, dodgeTicks: 0 }, // dist 3 along +X
      { slot: 1, x: -1, z: -3, dodgeTicks: 0 }, // dist 3 along -X
    ]);
    caster = tick1.caster;
    expect(tick1.aim.targetSlot).toBe(1);
    expect(tick1.aim.point).toEqual({ x: -1, z: -3 });
    expect(tick1.aim.direction.x).toBeCloseTo(-1, 10);
    expect(tick1.aim.direction.z).toBeCloseTo(0, 10);
    expect(tick1.events).toEqual([]);

    // Hold stationary through end of windup, then release accurately toward slot 1
    const stationary: readonly Player[] = [
      { slot: 1, x: -1, z: -3, dodgeTicks: 0 },
      { slot: 2, x: 5, z: -3, dodgeTicks: 0 },
    ];
    for (let age = 2; age <= CASTER_WINDUP_END; age++) {
      const step = stepCaster(caster, stationary);
      caster = step.caster;
      expect(step.phase).toBe("windup");
      expect(step.aim.lost).toBe(false);
      expect(step.events).toEqual([]);
    }

    // Release tick: emits phase + release with stale: false even if player moves on release tick
    const releaseStart = stepCaster(caster, [
      { slot: 1, x: 2, z: -6, dodgeTicks: 0 },
      { slot: 2, x: 5, z: -3, dodgeTicks: 0 },
    ]);
    expect(releaseStart.phase).toBe("release");
    expect(releaseStart.age).toBe(CASTER_RELEASE_START);
    expect(releaseStart.aim.lost).toBe(false);
    expect(releaseStart.aim.point).toEqual({ x: -1, z: -3 });
    expect(releaseStart.events).toEqual([
      {
        type: "phase",
        castId: 1,
        phase: "release",
        age: CASTER_RELEASE_START,
        origin,
        aim: releaseStart.aim,
      },
      {
        type: "release",
        castId: 1,
        phase: "release",
        age: CASTER_RELEASE_START,
        origin,
        aim: releaseStart.aim,
        stale: false,
      },
    ]);
  });

  test("both runners circling in the same direction confuse the tree, emit one loseAim cue, freeze last aim, and release stale", () => {
    const origin = { x: 0, z: 0 };
    const radius = midCircleRadius(casterConfig);
    const stepDeg = validCircleStepDeg(casterConfig);
    let caster = createCaster(origin.x, origin.z);

    let loseAimEvents: CasterEvent[] = [];
    let aimBeforeLoss: CasterState["aim"] | null = null;
    let frozenPoint: { x: number; z: number } | null = null;

    for (let age = 0; age <= CASTER_RELEASE_START; age++) {
      // Slot 1 slightly closer so tree tracks slot 1 consistently before confusion
      const p1 = polarPlayer(1, origin, radius * 0.9, age * stepDeg);
      const p2 = polarPlayer(2, origin, radius, 180 + age * stepDeg);

      const prevAim = caster.aim;
      const result = stepCaster(caster, [p1, p2]);
      caster = result.caster;

      for (const ev of result.events) {
        if (ev.type === "loseAim") {
          loseAimEvents.push(ev);
          aimBeforeLoss = prevAim;
          frozenPoint = result.aim.point;
        }
      }

      if (frozenPoint !== null) {
        // Once lost, aim stays strictly frozen even as players keep moving around the tree
        expect(result.aim.lost).toBe(true);
        expect(result.aim.point).toEqual(frozenPoint);
      }

      if (age === CASTER_RELEASE_START) {
        expect(result.phase).toBe("release");
        expect(result.events).toContainEqual(
          expect.objectContaining({
            type: "release",
            castId: 1,
            stale: true,
            aim: expect.objectContaining({
              point: frozenPoint,
              lost: true,
            }),
          }),
        );
      }
    }

    expect(loseAimEvents).toHaveLength(1);
    expect(aimBeforeLoss).not.toBeNull();
    expect(frozenPoint).toEqual(aimBeforeLoss!.point);
  });

  test("both runners circling in opposite directions confuse the tree and release toward the stale aim point", () => {
    const origin = { x: 0, z: 0 };
    const radius = midCircleRadius(casterConfig);
    const stepDeg = validCircleStepDeg(casterConfig);
    let caster = createCaster(origin.x, origin.z);

    let loseAimCount = 0;
    let frozenAimPoint: { x: number; z: number } | null = null;
    let releaseEvent: CasterEvent | null = null;

    for (let age = 0; age <= CASTER_RELEASE_START; age++) {
      // Slot 1 circles CCW (+angle), Slot 2 circles CW (-angle)
      const p1 = polarPlayer(1, origin, radius * 0.9, age * stepDeg);
      const p2 = polarPlayer(2, origin, radius, 90 - age * stepDeg);

      const prevPoint = caster.aim.point;
      const step = stepCaster(caster, [p1, p2]);
      caster = step.caster;

      for (const ev of step.events) {
        if (ev.type === "loseAim") {
          loseAimCount += 1;
          frozenAimPoint = step.aim.point;
          expect(step.aim.point).toEqual(prevPoint);
        }
        if (ev.type === "release") {
          releaseEvent = ev;
        }
      }
    }

    expect(loseAimCount).toBe(1);
    expect(frozenAimPoint).not.toBeNull();
    expect(releaseEvent).toEqual(
      expect.objectContaining({
        type: "release",
        castId: 1,
        stale: true,
        aim: expect.objectContaining({
          point: frozenAimPoint,
          lost: true,
        }),
      }),
    );
  });

  test("works with real 60 Hz stepMovement when both players circle the tree at walking speed", () => {
    const origin = { x: 0, z: 0 };
    // Choose a radius inside the valid band where walking can cover requiredArcDegrees inside windupTicks
    const maxWalkableRadius =
      (WALK_SPEED_MPS * TICK_DURATION_SECONDS * (casterConfig.windupTicks - 5)) /
      (casterConfig.requiredArcDegrees * DEG_TO_RAD);
    const targetRadius = Math.max(
      casterConfig.minCircleRadiusMetres + 0.3,
      Math.min(
        casterConfig.maxCircleRadiusMetres - 0.3,
        maxWalkableRadius * 0.75,
      ),
    );

    let world: WorldState = {
      tick: 0,
      players: [
        { slot: 1, x: targetRadius, z: 0, dodgeTicks: 0 },
        { slot: 2, x: -targetRadius, z: 0, dodgeTicks: 0 },
      ],
    };
    let caster = createCaster(origin.x, origin.z);
    let lostAim = false;

    for (let age = 0; age <= CASTER_RELEASE_START; age++) {
      // Tangential + slight inward radial correction keeps both players orbiting cleanly via stepMovement
      const inputs = world.players.map((player) => {
        const dx = player.x - origin.x;
        const dz = player.z - origin.z;
        const dist = Math.hypot(dx, dz);
        const rx = dx / dist;
        const rz = dz / dist;
        // Slot 1 CCW, Slot 2 CW
        const sign = player.slot === 1 ? 1 : -1;
        const tx = -rz * sign;
        const tz = rx * sign;
        const radialError = targetRadius - dist;
        return {
          slot: player.slot,
          x: tx + rx * radialError * 2,
          z: tz + rz * radialError * 2,
          dodgePressed: false,
        };
      });

      world = stepMovement(world, inputs);
      const step = stepCaster(caster, world.players);
      caster = step.caster;
      if (step.events.some((ev) => ev.type === "loseAim")) {
        lostAim = true;
      }
    }

    expect(lostAim).toBe(true);
    expect(caster.aim.lost).toBe(true);
  });

  test("does not lose aim with only one runner present", () => {
    const origin = { x: 0, z: 0 };
    const radius = midCircleRadius(casterConfig);
    const stepDeg = validCircleStepDeg(casterConfig);
    let caster = createCaster(origin.x, origin.z);

    let lostAim = false;
    let releaseStale: boolean | null = null;

    for (let age = 0; age <= CASTER_RELEASE_START; age++) {
      const onlySlot1 = [polarPlayer(1, origin, radius, age * stepDeg)];
      const step = stepCaster(caster, onlySlot1);
      caster = step.caster;
      if (step.events.some((e) => e.type === "loseAim")) lostAim = true;
      const rel = step.events.find((e) => e.type === "release");
      if (rel && rel.type === "release") releaseStale = rel.stale;
    }

    expect(lostAim).toBe(false);
    expect(caster.aim.lost).toBe(false);
    expect(releaseStale).toBe(false);
  });

  test("does not lose aim when one partner stops before reaching the threshold", () => {
    const origin = { x: 0, z: 0 };
    const radius = midCircleRadius(casterConfig);
    const stepDeg = validCircleStepDeg(casterConfig);
    const stopTick = Math.max(
      1,
      Math.floor((casterConfig.requiredArcDegrees * 0.5) / stepDeg),
    );
    let caster = createCaster(origin.x, origin.z);

    let lostAim = false;
    let releaseStale: boolean | null = null;

    for (let age = 0; age <= CASTER_RELEASE_START; age++) {
      const p1 = polarPlayer(1, origin, radius, age * stepDeg);
      // Slot 2 circles only halfway to requiredArcDegrees, then stops
      const p2Angle = Math.min(age, stopTick) * stepDeg;
      const p2 = polarPlayer(2, origin, radius, 180 + p2Angle);

      const step = stepCaster(caster, [p1, p2]);
      caster = step.caster;
      if (step.events.some((e) => e.type === "loseAim")) lostAim = true;
      const rel = step.events.find((e) => e.type === "release");
      if (rel && rel.type === "release") releaseStale = rel.stale;
    }

    expect(lostAim).toBe(false);
    expect(caster.aim.lost).toBe(false);
    expect(releaseStale).toBe(false);
  });

  test("ignores stationary jitter, radial motion, out-of-range circling, and trunk discontinuities", () => {
    const origin = { x: 0, z: 0 };
    const radius = midCircleRadius(casterConfig);

    // 1. Stationary jitter (both sub-threshold micro-jitter and larger back-and-forth oscillation)
    let jitterCaster = createCaster(origin.x, origin.z);
    const microJitterDeg = casterConfig.minStepArcDegrees * 0.4;
    const wiggleDeg = Math.min(
      casterConfig.maxStepArcDegrees * 0.5,
      Math.max(casterConfig.minStepArcDegrees * 3, 2),
    );
    for (let age = 0; age <= CASTER_WINDUP_END; age++) {
      const p1 = polarPlayer(
        1,
        origin,
        radius,
        age % 2 === 0 ? 0 : microJitterDeg,
      );
      const p2 = polarPlayer(
        2,
        origin,
        radius,
        180 + (age % 2 === 0 ? -wiggleDeg : wiggleDeg),
      );
      const step = stepCaster(jitterCaster, [p1, p2]);
      jitterCaster = step.caster;
      expect(step.aim.lost).toBe(false);
    }
    expect(jitterCaster.circleProgress[0].signedArcDegrees).toBe(0);
    expect(
      Math.abs(jitterCaster.circleProgress[1].signedArcDegrees),
    ).toBeLessThan(casterConfig.requiredArcDegrees);

    // 2. Pure radial motion inside the ring
    let radialCaster = createCaster(origin.x, origin.z);
    const rMin = casterConfig.minCircleRadiusMetres + 0.1;
    const rMax = casterConfig.maxCircleRadiusMetres - 0.1;
    for (let age = 0; age <= CASTER_WINDUP_END; age++) {
      const t = (Math.sin(age * 0.25) + 1) * 0.5;
      const r = rMin + t * (rMax - rMin);
      const step = stepCaster(radialCaster, [
        polarPlayer(1, origin, r, 30),
        polarPlayer(2, origin, r, 210),
      ]);
      radialCaster = step.caster;
      expect(step.aim.lost).toBe(false);
    }
    expect(radialCaster.circleProgress[0].signedArcDegrees).toBe(0);
    expect(radialCaster.circleProgress[1].signedArcDegrees).toBe(0);

    // 3. Discontinuities near/through the trunk (< minCircleRadiusMetres) and single-tick teleports (> maxStepArcDegrees)
    let trunkCaster = createCaster(origin.x, origin.z);
    const innerR = casterConfig.minCircleRadiusMetres * 0.4;
    for (let age = 0; age <= CASTER_WINDUP_END; age++) {
      // Slot 1 repeatedly walks across the trunk from 0 deg through innerR to 180 deg
      const phase = age % 4;
      const p1 =
        phase === 0
          ? polarPlayer(1, origin, radius, 0)
          : phase === 1
            ? polarPlayer(1, origin, innerR, 45)
            : phase === 2
              ? polarPlayer(1, origin, radius, 180)
              : polarPlayer(1, origin, innerR, -135);
      // Slot 2 teleports by > maxStepArcDegrees every tick while staying inside the ring
      const jumpStep = Math.min(170, casterConfig.maxStepArcDegrees + 15);
      const p2 = polarPlayer(2, origin, radius, (age * jumpStep) % 360);

      const step = stepCaster(trunkCaster, [p1, p2]);
      trunkCaster = step.caster;
      expect(step.aim.lost).toBe(false);
    }
    expect(trunkCaster.circleProgress[0].signedArcDegrees).toBe(0);
    expect(trunkCaster.circleProgress[1].signedArcDegrees).toBe(0);

    // 4. Circling outside maxCircleRadiusMetres does not count
    let farCaster = createCaster(origin.x, origin.z);
    const farRadius = casterConfig.maxCircleRadiusMetres + 1;
    const stepDeg = validCircleStepDeg(casterConfig);
    for (let age = 0; age <= CASTER_WINDUP_END; age++) {
      const step = stepCaster(farCaster, [
        polarPlayer(1, origin, farRadius, age * stepDeg),
        polarPlayer(2, origin, farRadius, 180 - age * stepDeg),
      ]);
      farCaster = step.caster;
      expect(step.aim.lost).toBe(false);
    }
    expect(farCaster.circleProgress[0].signedArcDegrees).toBe(0);
    expect(farCaster.circleProgress[1].signedArcDegrees).toBe(0);
  });

  test("accumulates smoothly across the +/-180 degree (pi / -pi) angle wraparound boundary", () => {
    const origin = { x: 0, z: 0 };
    const radius = midCircleRadius(casterConfig);
    const stepDeg = validCircleStepDeg(casterConfig);
    let caster = createCaster(origin.x, origin.z);

    let loseAimCount = 0;
    // Start both players right beside the -X branch cut (+175 deg moving positive across +180/-180,
    // and -175 deg moving negative across -180/+180)
    for (let age = 0; age <= CASTER_WINDUP_END; age++) {
      const p1 = polarPlayer(1, origin, radius, 175 + age * stepDeg);
      const p2 = polarPlayer(2, origin, radius, -175 - age * stepDeg);
      const step = stepCaster(caster, [p1, p2]);
      caster = step.caster;
      if (step.events.some((e) => e.type === "loseAim")) {
        loseAimCount += 1;
      }
    }

    expect(loseAimCount).toBe(1);
    expect(caster.aim.lost).toBe(true);
    expect(caster.circleProgress[0].signedArcDegrees).toBeGreaterThanOrEqual(
      casterConfig.requiredArcDegrees,
    );
    expect(caster.circleProgress[1].signedArcDegrees).toBeLessThanOrEqual(
      -casterConfig.requiredArcDegrees,
    );
  });

  test("resets aim-loss state, castId, and circling progress cleanly across repeat casts", () => {
    const origin = { x: 0, z: 0 };
    const radius = midCircleRadius(casterConfig);
    const stepDeg = validCircleStepDeg(casterConfig);
    let caster = createCaster(origin.x, origin.z);

    // Cast 1: confuse the tree during windup, finish release and recovery
    for (let age = 0; age < CASTER_CYCLE_TICKS; age++) {
      const p1 = polarPlayer(1, origin, radius * 0.9, age * stepDeg);
      const p2 = polarPlayer(2, origin, radius, 180 - age * stepDeg);
      caster = stepCaster(caster, [p1, p2]).caster;
    }

    expect(caster.castId).toBe(1);
    expect(caster.age).toBe(CASTER_RECOVERY_END);
    expect(caster.phase).toBe("recovery");
    expect(caster.aim.lost).toBe(true);

    // Cast 2 tick 0: resets castId -> 2, aim.lost -> false, progress -> 0, tracks new nearest player (slot 2)
    const stationaryCast2: readonly Player[] = [
      { slot: 1, x: 0, z: radius + 2, dodgeTicks: 0 },
      { slot: 2, x: 0, z: -radius, dodgeTicks: 0 },
    ];
    const cast2Start = stepCaster(caster, stationaryCast2);
    caster = cast2Start.caster;

    expect(cast2Start.castId).toBe(2);
    expect(cast2Start.age).toBe(0);
    expect(cast2Start.phase).toBe("windup");
    expect(cast2Start.aim.lost).toBe(false);
    expect(cast2Start.aim.targetSlot).toBe(2);
    expect(cast2Start.aim.point).toEqual({ x: 0, z: -radius });
    expect(caster.circleProgress[0].signedArcDegrees).toBe(0);
    expect(caster.circleProgress[1].signedArcDegrees).toBe(0);

    // Cast 2 completes without circling -> releases accurately (stale: false)
    let cast2ReleaseStale: boolean | null = null;
    for (let age = 1; age < CASTER_CYCLE_TICKS; age++) {
      const step = stepCaster(caster, stationaryCast2);
      caster = step.caster;
      const rel = step.events.find((e) => e.type === "release");
      if (rel && rel.type === "release") {
        cast2ReleaseStale = rel.stale;
      }
    }
    expect(cast2ReleaseStale).toBe(false);
    expect(caster.aim.lost).toBe(false);

    // Cast 3: circling again triggers a fresh loseAim cue with castId 3
    let cast3LoseAim = false;
    for (let age = 0; age <= CASTER_WINDUP_END; age++) {
      const p1 = polarPlayer(1, origin, radius, age * stepDeg);
      const p2 = polarPlayer(2, origin, radius, 180 + age * stepDeg);
      const step = stepCaster(caster, [p1, p2]);
      caster = step.caster;
      if (step.events.some((e) => e.type === "loseAim" && e.castId === 3)) {
        cast3LoseAim = true;
      }
    }
    expect(caster.castId).toBe(3);
    expect(cast3LoseAim).toBe(true);
    expect(caster.aim.lost).toBe(true);
  });

  test("honors an alternate validated configuration (timings, radius band, required arc, jitter/jump thresholds)", () => {
    const altConfig = readCaster({
      version: 1,
      windupTicks: 30,
      releaseTicks: 10,
      recoveryTicks: 20,
      minCircleRadiusMetres: 2.5,
      maxCircleRadiusMetres: 6,
      requiredArcDegrees: 45,
      minStepArcDegrees: 1,
      maxStepArcDegrees: 30,
    });

    const origin = { x: 0, z: 0 };

    // Radius 2.0 m is inside default [1.5, 8], but below alt minCircleRadiusMetres (2.5) -> ignored!
    let innerRingCaster = createCaster(origin.x, origin.z);
    for (let age = 0; age < altConfig.windupTicks; age++) {
      const step = stepCaster(
        innerRingCaster,
        [
          polarPlayer(1, origin, 2.0, age * 5),
          polarPlayer(2, origin, 2.0, 180 + age * 5),
        ],
        altConfig,
      );
      innerRingCaster = step.caster;
      expect(step.aim.lost).toBe(false);
    }

    // Inside alt ring (4.0 m) at 5 deg/tick: reaches 45 deg at age 9 (well before alt windupEnd 29),
    // releases at age 30 with stale: true, recovers at age 40, and resets to castId 2 at age 60!
    let altCaster = createCaster(origin.x, origin.z);
    let loseAimAge: number | null = null;
    let releaseAge: number | null = null;
    let recoveryAge: number | null = null;

    for (let tick = 0; tick < 60; tick++) {
      const step = stepCaster(
        altCaster,
        [
          polarPlayer(1, origin, 4.0, tick * 5),
          polarPlayer(2, origin, 4.0, 180 - tick * 5),
        ],
        altConfig,
      );
      altCaster = step.caster;
      for (const ev of step.events) {
        if (ev.type === "loseAim") loseAimAge = ev.age;
        if (ev.type === "release") {
          releaseAge = ev.age;
          expect(ev.stale).toBe(true);
        }
        if (ev.type === "phase" && ev.phase === "recovery") {
          recoveryAge = ev.age;
        }
      }
    }

    expect(loseAimAge).toBe(9);
    expect(releaseAge).toBe(30);
    expect(recoveryAge).toBe(40);
    expect(altCaster.age).toBe(59);
    expect(altCaster.phase).toBe("recovery");

    const nextCast = stepCaster(
      altCaster,
      [
        polarPlayer(1, origin, 4.0, 0),
        polarPlayer(2, origin, 4.0, 180),
      ],
      altConfig,
    );
    expect(nextCast.castId).toBe(2);
    expect(nextCast.age).toBe(0);
    expect(nextCast.phase).toBe("windup");
    expect(nextCast.aim.lost).toBe(false);
  });

  test("does not mutate input caster state or players array", () => {
    const initial = createCaster(1, 2);
    const frozenCaster = Object.freeze({
      ...initial,
      origin: Object.freeze({ ...initial.origin }),
      aim: Object.freeze({
        ...initial.aim,
        point: Object.freeze({ ...initial.aim.point }),
        direction: Object.freeze({ ...initial.aim.direction }),
      }),
      circleProgress: Object.freeze(
        initial.circleProgress.map((entry) => Object.freeze({ ...entry })),
      ),
    });
    const p1 = Object.freeze({ slot: 1 as const, x: 4, z: 2, dodgeTicks: 0 });
    const p2 = Object.freeze({ slot: 2 as const, x: -2, z: 2, dodgeTicks: 0 });
    const frozenPlayers = Object.freeze([p1, p2]);

    const result = stepCaster(frozenCaster, frozenPlayers);

    expect(result.caster).not.toBe(frozenCaster);
    expect(result.caster.origin).not.toBe(frozenCaster.origin);
    expect(result.caster.aim).not.toBe(frozenCaster.aim);
    expect(result.caster.circleProgress).not.toBe(frozenCaster.circleProgress);
    expect(frozenCaster.age).toBe(-1);
    expect(frozenCaster.castId).toBe(0);
    expect(frozenPlayers[0]).toEqual({ slot: 1, x: 4, z: 2, dodgeTicks: 0 });
  });
});

import { describe, expect, test } from "bun:test";
import {
  movement,
  readMovement,
  readSweep,
  trainerSweep,
} from "@logans-world/content";
import type { MovementInput, Player, WorldState } from "./src/index";
import { stepMovement } from "./src/movement";
import {
  createSweep,
  DODGE_IMMUNITY_END_AGE,
  DODGE_IMMUNITY_START_AGE,
  getDodgeAge,
  isDodgeImmune,
  stepSweep,
  SWEEP_ACTIVE_END,
  SWEEP_ACTIVE_START,
  SWEEP_CYCLE_TICKS,
  SWEEP_DAMAGE_PIPS,
  SWEEP_RADIUS_METRES,
  SWEEP_RECOVERY_END,
  SWEEP_RECOVERY_START,
  SWEEP_SECTOR_DEGREES,
  SWEEP_WINDUP_END,
  SWEEP_WINDUP_START,
  type SweepEvent,
  type SweepState,
} from "./src/sweep";

const MAX_REMAINING_DODGE_TICKS = movement.dodgeTicks - 1;
const INSIDE_Z = trainerSweep.radiusMetres * 0.5;
const OUTSIDE_Z = -(trainerSweep.radiusMetres + 5);

function makeWorld(
  p1: { x: number; z: number; dodgeTicks?: number },
  p2: { x: number; z: number; dodgeTicks?: number },
): WorldState {
  return {
    tick: 0,
    players: [
      { slot: 1, x: p1.x, z: p1.z, dodgeTicks: p1.dodgeTicks ?? 0 },
      { slot: 2, x: p2.x, z: p2.z, dodgeTicks: p2.dodgeTicks ?? 0 },
    ],
  };
}

/**
 * Runs a real stepMovement + stepSweep simulation through `totalTicks` (1-indexed
 * tick `t` corresponds to sweep age `t - 1` during swing 1).
 * When `dodgeTriggerTick` is set, slot 1 initiates a real moving dodge on that
 * tick and steers back and forth on X so it stays centered inside the +Z sector.
 */
function runSweepWithRealMovement(options: {
  totalTicks: number;
  dodgeTriggerTick?: number;
  initialWorld?: WorldState;
  origin?: { x: number; z: number };
}) {
  let world =
    options.initialWorld ??
    makeWorld({ x: 0, z: INSIDE_Z }, { x: 0, z: OUTSIDE_Z });
  let sweep = createSweep(options.origin?.x ?? 0, options.origin?.z ?? 0);

  const history: Array<{
    tick: number;
    world: WorldState;
    sweep: SweepState;
    events: readonly SweepEvent[];
  }> = [];

  for (let tick = 1; tick <= options.totalTicks; tick++) {
    const inputs: MovementInput[] = [];
    if (
      options.dodgeTriggerTick !== undefined &&
      tick >= options.dodgeTriggerTick
    ) {
      const offset = tick - options.dodgeTriggerTick;
      inputs.push({
        slot: 1,
        x: offset % 2 === 0 ? 1 : -1,
        z: 0,
        dodgePressed: tick === options.dodgeTriggerTick,
      });
    }

    world = stepMovement(world, inputs);
    const result = stepSweep(sweep, world.players);
    sweep = result.sweep;

    history.push({
      tick,
      world,
      sweep,
      events: result.events,
    });
  }

  return history;
}

/**
 * Computes the 1-indexed tick at which slot 1 should trigger a dodge so that
 * `activeStartTick` hits the requested `targetDodgeAge`. Falls back to swing 2
 * if `windupTicks` is shorter than `targetDodgeAge`.
 */
function planDodgeTiming(targetDodgeAge: number) {
  const swing1ActiveTick = SWEEP_ACTIVE_START + 1;
  if (swing1ActiveTick - targetDodgeAge >= 1) {
    return {
      activeStartTick: swing1ActiveTick,
      dodgeTriggerTick: swing1ActiveTick - targetDodgeAge,
    };
  }
  const swing2ActiveTick = SWEEP_CYCLE_TICKS + SWEEP_ACTIVE_START + 1;
  return {
    activeStartTick: swing2ActiveTick,
    dodgeTriggerTick: swing2ActiveTick - targetDodgeAge,
  };
}

describe("public @logans-world/content config path", () => {
  test("derives createSweep, exported constants, hit damagePips, and immunity directly from @logans-world/content", () => {
    const initial = createSweep(0, 0);

    expect(initial.radius).toBe(trainerSweep.radiusMetres);
    expect(initial.sectorDegrees).toBe(trainerSweep.arcDegrees);
    expect(initial.damagePips).toBe(trainerSweep.damagePips);

    expect(SWEEP_WINDUP_START).toBe(0);
    expect(SWEEP_WINDUP_END).toBe(trainerSweep.windupTicks - 1);
    expect(SWEEP_ACTIVE_START).toBe(trainerSweep.windupTicks);
    expect(SWEEP_ACTIVE_END).toBe(
      trainerSweep.windupTicks + trainerSweep.activeTicks - 1,
    );
    expect(SWEEP_RECOVERY_START).toBe(
      trainerSweep.windupTicks + trainerSweep.activeTicks,
    );
    expect(SWEEP_RECOVERY_END).toBe(
      trainerSweep.windupTicks +
        trainerSweep.activeTicks +
        trainerSweep.recoveryTicks -
        1,
    );
    expect(SWEEP_CYCLE_TICKS).toBe(
      trainerSweep.windupTicks +
        trainerSweep.activeTicks +
        trainerSweep.recoveryTicks,
    );
    expect(SWEEP_RADIUS_METRES).toBe(trainerSweep.radiusMetres);
    expect(SWEEP_SECTOR_DEGREES).toBe(trainerSweep.arcDegrees);
    expect(SWEEP_DAMAGE_PIPS).toBe(trainerSweep.damagePips);
    expect(DODGE_IMMUNITY_START_AGE).toBe(movement.immuneFrom);
    expect(DODGE_IMMUNITY_END_AGE).toBe(movement.immuneThrough);

    // Step through the public 2-argument stepSweep path to active start and verify hit damagePips
    const players: readonly Player[] = [
      { slot: 1, x: 0, z: trainerSweep.radiusMetres, dodgeTicks: 0 },
    ];
    let sweep = initial;
    for (let age = 0; age < SWEEP_ACTIVE_START; age++) {
      sweep = stepSweep(sweep, players).sweep;
    }
    const active = stepSweep(sweep, players);
    expect(active.sweep.phase).toBe("active");
    expect(active.sweep.age).toBe(SWEEP_ACTIVE_START);
    expect(active.sweep.hitSlots).toEqual([1]);
    expect(active.events).toContainEqual({
      type: "hit",
      swing: 1,
      phase: "active",
      age: SWEEP_ACTIVE_START,
      slot: 1,
      damagePips: trainerSweep.damagePips,
      origin: { x: 0, z: 0 },
      direction: { x: 0, z: 1 },
      dodgeAge: null,
    });
  });

  test("applies an alternate validated balance profile (radius, timing, damagePips, and immunity) while preserving single-hit behavior", () => {
    const altSweep = readSweep({
      version: 1,
      windupTicks: 20,
      activeTicks: 8,
      recoveryTicks: 16,
      radiusMetres: 5,
      arcDegrees: 90,
      damagePips: 2,
    });
    const altMovement = readMovement({
      version: 1,
      walkMps: 4,
      dodgeMps: 8,
      dodgeTicks: 20,
      immuneFrom: 4,
      immuneThrough: 13,
    });
    const altConfig = { sweep: altSweep, movement: altMovement };

    let sweep = createSweep(0, 0, altSweep);
    expect(sweep.radius).toBe(5);
    expect(sweep.sectorDegrees).toBe(90);
    expect(sweep.damagePips).toBe(2);

    // Windup ticks 0..19 -> no hits even at 4.5 m (outside default 3 m, inside alternate 5 m)
    const lockPlayers: readonly Player[] = [
      { slot: 1, x: 0, z: 4.5, dodgeTicks: 0 },
      { slot: 2, x: 0, z: -10, dodgeTicks: 0 },
    ];
    for (let age = 0; age <= 19; age++) {
      const step = stepSweep(sweep, lockPlayers, altConfig);
      sweep = step.sweep;
      expect(sweep.age).toBe(age);
      expect(sweep.phase).toBe("windup");
      expect(step.events.filter((e) => e.type === "hit")).toEqual([]);
    }

    // Active tick 20:
    // - Slot 1 at 4.5 m along +Z with dodgeTicks = 15 (age 4 = alt immuneFrom) -> dodged!
    // - Slot 2 at 50 deg off +Z at 2 m (inside default 120 deg, outside alt 90 deg) -> missed!
    const rad50 = (50 * Math.PI) / 180;
    const tick20 = stepSweep(
      sweep,
      [
        { slot: 1, x: 0, z: 4.5, dodgeTicks: 15 },
        {
          slot: 2,
          x: 2 * Math.sin(rad50),
          z: 2 * Math.cos(rad50),
          dodgeTicks: 0,
        },
      ],
      altConfig,
    );
    sweep = tick20.sweep;
    expect(sweep.age).toBe(20);
    expect(sweep.phase).toBe("active");
    expect(sweep.hitSlots).toEqual([]);
    expect(tick20.events).toContainEqual(
      expect.objectContaining({ type: "dodged", slot: 1, age: 20, dodgeAge: 4 }),
    );
    expect(tick20.events.filter((e) => e.type === "hit")).toEqual([]);

    // Active tick 21: slot 1 at dodgeTicks = 6 (age 13 = alt immuneThrough) -> still dodged!
    const tick21 = stepSweep(
      sweep,
      [{ slot: 1, x: 0, z: 4.5, dodgeTicks: 6 }],
      altConfig,
    );
    sweep = tick21.sweep;
    expect(sweep.hitSlots).toEqual([]);
    expect(tick21.events).toEqual([
      expect.objectContaining({ type: "dodged", slot: 1, age: 21, dodgeAge: 13 }),
    ]);

    // Active tick 22: slot 1 at dodgeTicks = 5 (age 14 > alt immuneThrough) -> hit with damagePips: 2!
    const tick22 = stepSweep(
      sweep,
      [{ slot: 1, x: 0, z: 4.5, dodgeTicks: 5 }],
      altConfig,
    );
    sweep = tick22.sweep;
    expect(sweep.hitSlots).toEqual([1]);
    expect(tick22.events).toEqual([
      {
        type: "hit",
        swing: 1,
        phase: "active",
        age: 22,
        slot: 1,
        damagePips: 2,
        origin: { x: 0, z: 0 },
        direction: { x: 0, z: 1 },
        dodgeAge: 14,
      },
    ]);

    // Remaining active ticks 23..27: single-hit behavior prevents repeat damage
    for (let age = 23; age <= 27; age++) {
      const step = stepSweep(
        sweep,
        [{ slot: 1, x: 0, z: 4.5, dodgeTicks: 0 }],
        altConfig,
      );
      sweep = step.sweep;
      expect(sweep.age).toBe(age);
      expect(sweep.phase).toBe("active");
      expect(step.events).toEqual([]);
    }

    // Recovery ticks 28..43, then wraps to swing 2 tick 0 on next step
    for (let age = 28; age <= 43; age++) {
      const step = stepSweep(sweep, lockPlayers, altConfig);
      sweep = step.sweep;
      expect(sweep.age).toBe(age);
      expect(sweep.phase).toBe("recovery");
    }
    const swing2 = stepSweep(sweep, lockPlayers, altConfig);
    expect(swing2.sweep.swing).toBe(2);
    expect(swing2.sweep.age).toBe(0);
    expect(swing2.sweep.phase).toBe("windup");
    expect(swing2.sweep.hitSlots).toEqual([]);
  });
});

describe("dodge age and immunity derivation", () => {
  test("maps remaining boosted ticks after stepMovement to configured dodge age and immunity", () => {
    const immuneStartTicks = MAX_REMAINING_DODGE_TICKS - movement.immuneFrom;
    const immuneEndTicks = MAX_REMAINING_DODGE_TICKS - movement.immuneThrough;
    const postImmuneTicks = immuneEndTicks - 1;

    expect(getDodgeAge(MAX_REMAINING_DODGE_TICKS)).toBe(0);
    expect(getDodgeAge(immuneStartTicks)).toBe(DODGE_IMMUNITY_START_AGE);
    expect(getDodgeAge(immuneEndTicks)).toBe(DODGE_IMMUNITY_END_AGE);
    expect(getDodgeAge(1)).toBe(movement.dodgeTicks - 2);
    expect(getDodgeAge(0)).toBeNull();

    if (movement.immuneFrom > 0) {
      const preImmuneTicks =
        MAX_REMAINING_DODGE_TICKS - (movement.immuneFrom - 1);
      expect(getDodgeAge(preImmuneTicks)).toBe(movement.immuneFrom - 1);
      expect(isDodgeImmune(preImmuneTicks)).toBe(false);
    }

    expect(isDodgeImmune(immuneStartTicks)).toBe(true);
    expect(
      isDodgeImmune(
        Math.floor((immuneStartTicks + immuneEndTicks) / 2),
      ),
    ).toBe(true);
    expect(isDodgeImmune(immuneEndTicks)).toBe(true);
    expect(isDodgeImmune(postImmuneTicks)).toBe(false);
    expect(isDodgeImmune(0)).toBe(false);
  });
});

describe("createSweep and stepSweep", () => {
  test("evaluates tick zero on the first call, locks nearest target, and breaks ties to lower slot", () => {
    const initial = createSweep(2, -3);
    expect(initial.origin).toEqual({ x: 2, z: -3 });
    expect(initial.age).toBe(-1);
    expect(initial.swing).toBe(0);
    expect(initial.radius).toBe(SWEEP_RADIUS_METRES);
    expect(initial.sectorDegrees).toBe(SWEEP_SECTOR_DEGREES);
    expect(initial.damagePips).toBe(SWEEP_DAMAGE_PIPS);
    expect(initial.hitSlots).toEqual([]);

    // Slot 2 is closer -> locks toward slot 2 (+X)
    const closerSlot2: readonly Player[] = [
      { slot: 1, x: 2, z: 2, dodgeTicks: 0 }, // dist 5
      { slot: 2, x: 4, z: -3, dodgeTicks: 0 }, // dist 2 along +X
    ];
    const first = stepSweep(initial, closerSlot2);
    expect(first.sweep.age).toBe(SWEEP_WINDUP_START);
    expect(first.sweep.phase).toBe("windup");
    expect(first.sweep.swing).toBe(1);
    expect(first.sweep.origin).toEqual({ x: 2, z: -3 });
    expect(first.sweep.direction.x).toBeCloseTo(1, 10);
    expect(first.sweep.direction.z).toBeCloseTo(0, 10);
    expect(first.sweep.hitSlots).toEqual([]);
    expect(first.events).toEqual([
      {
        type: "phase",
        swing: 1,
        phase: "windup",
        age: 0,
        origin: { x: 2, z: -3 },
        direction: first.sweep.direction,
        radius: trainerSweep.radiusMetres,
        sectorDegrees: trainerSweep.arcDegrees,
      },
    ]);

    // Direction stays locked on tick 1 even if slot 2 teleports behind trainer
    const tick1 = stepSweep(first.sweep, [
      { slot: 1, x: 2, z: 2, dodgeTicks: 0 },
      { slot: 2, x: 0, z: -3, dodgeTicks: 0 },
    ]);
    expect(tick1.sweep.age).toBe(1);
    expect(tick1.sweep.direction).toEqual(first.sweep.direction);

    // Equal distance tie -> lower slot (slot 1) wins even if passed second
    const tiedPlayers: readonly Player[] = [
      { slot: 2, x: 2, z: 0, dodgeTicks: 0 }, // dist 2 along +X
      { slot: 1, x: -2, z: 0, dodgeTicks: 0 }, // dist 2 along -X
    ];
    const tieResult = stepSweep(createSweep(0, 0), tiedPlayers);
    expect(tieResult.sweep.direction.x).toBeCloseTo(-1, 10);
    expect(tieResult.sweep.direction.z).toBeCloseTo(0, 10);
  });

  test("enforces exact cumulative phase boundary ticks from @logans-world/content", () => {
    const insideTarget: readonly Player[] = [
      { slot: 1, x: 0, z: INSIDE_Z, dodgeTicks: 0 },
      { slot: 2, x: 0, z: OUTSIDE_Z, dodgeTicks: 0 },
    ];
    let sweep = createSweep(0, 0);

    // Windup ticks 0..windupEnd: no hits
    for (let expectedAge = 0; expectedAge <= SWEEP_WINDUP_END; expectedAge++) {
      const result = stepSweep(sweep, insideTarget);
      sweep = result.sweep;
      expect(sweep.age).toBe(expectedAge);
      expect(sweep.phase).toBe("windup");
      expect(sweep.hitSlots).toEqual([]);
      expect(result.events.filter((e) => e.type === "hit")).toEqual([]);
    }

    // First active tick: phase event + hit on slot 1 with configured damagePips
    const activeFirst = stepSweep(sweep, insideTarget);
    sweep = activeFirst.sweep;
    expect(sweep.age).toBe(SWEEP_ACTIVE_START);
    expect(sweep.phase).toBe("active");
    expect(sweep.hitSlots).toEqual([1]);
    expect(activeFirst.events.map((e) => e.type)).toEqual(["phase", "hit"]);
    expect(activeFirst.events[1]).toEqual({
      type: "hit",
      swing: 1,
      phase: "active",
      age: SWEEP_ACTIVE_START,
      slot: 1,
      damagePips: trainerSweep.damagePips,
      origin: { x: 0, z: 0 },
      direction: { x: 0, z: 1 },
      dodgeAge: null,
    });

    // Intermediate active ticks: slot 1 already hit, slot 2 still outside -> no extra hits
    for (
      let expectedAge = SWEEP_ACTIVE_START + 1;
      expectedAge < SWEEP_ACTIVE_END;
      expectedAge++
    ) {
      const result = stepSweep(sweep, insideTarget);
      sweep = result.sweep;
      expect(sweep.age).toBe(expectedAge);
      expect(sweep.phase).toBe("active");
      expect(result.events).toEqual([]);
    }

    // Final active tick: slot 2 enters sector on the last active tick and is hit
    if (trainerSweep.activeTicks >= 2) {
      const activeLast = stepSweep(sweep, [
        { slot: 1, x: 0, z: INSIDE_Z, dodgeTicks: 0 },
        { slot: 2, x: 0, z: INSIDE_Z, dodgeTicks: 0 },
      ]);
      sweep = activeLast.sweep;
      expect(sweep.age).toBe(SWEEP_ACTIVE_END);
      expect(sweep.phase).toBe("active");
      expect(sweep.hitSlots).toEqual([1, 2]);
      expect(activeLast.events).toEqual([
        {
          type: "hit",
          swing: 1,
          phase: "active",
          age: SWEEP_ACTIVE_END,
          slot: 2,
          damagePips: trainerSweep.damagePips,
          origin: { x: 0, z: 0 },
          direction: { x: 0, z: 1 },
          dodgeAge: null,
        },
      ]);
    }

    // First recovery tick: phase event, no new hits even for an un-hit player
    let recoverySweep = createSweep(0, 0);
    for (let i = 0; i <= SWEEP_ACTIVE_END; i++) {
      const players: readonly Player[] =
        i === 0
          ? [{ slot: 1, x: 0, z: INSIDE_Z, dodgeTicks: 0 }]
          : [{ slot: 1, x: 0, z: -OUTSIDE_Z, dodgeTicks: 0 }];
      recoverySweep = stepSweep(recoverySweep, players).sweep;
    }
    const recoveryFirst = stepSweep(recoverySweep, [
      { slot: 1, x: 0, z: INSIDE_Z, dodgeTicks: 0 },
    ]);
    expect(recoveryFirst.sweep.age).toBe(SWEEP_RECOVERY_START);
    expect(recoveryFirst.sweep.phase).toBe("recovery");
    expect(recoveryFirst.sweep.hitSlots).toEqual([]);
    expect(recoveryFirst.events.map((e) => e.type)).toEqual(["phase"]);

    // Advance to final recovery tick
    let endSweep = recoveryFirst.sweep;
    for (
      let expectedAge = SWEEP_RECOVERY_START + 1;
      expectedAge <= SWEEP_RECOVERY_END;
      expectedAge++
    ) {
      const result = stepSweep(endSweep, [
        { slot: 1, x: 0, z: INSIDE_Z, dodgeTicks: 0 },
      ]);
      endSweep = result.sweep;
      expect(endSweep.age).toBe(expectedAge);
      expect(endSweep.phase).toBe("recovery");
      expect(result.events).toEqual([]);
    }
    expect(endSweep.age).toBe(SWEEP_RECOVERY_END);
  });

  test("checks configured radius and sector arc boundaries accurately", () => {
    const r = trainerSweep.radiusMetres;
    const halfArcRad = (trainerSweep.arcDegrees * Math.PI) / 360;

    function evaluateAtActiveStart(targetPos: { x: number; z: number }) {
      let sweep = createSweep(0, 0);
      // Lock direction to -Z on tick 0 using a reference player at (0, -r * 0.5)
      sweep = stepSweep(sweep, [
        { slot: 1, x: 0, z: -r * 0.5, dodgeTicks: 0 },
      ]).sweep;
      for (let age = 1; age < SWEEP_ACTIVE_START; age++) {
        sweep = stepSweep(sweep, [
          { slot: 1, x: 0, z: -(r + 5), dodgeTicks: 0 },
        ]).sweep;
      }
      return stepSweep(sweep, [
        { slot: 1, x: targetPos.x, z: targetPos.z, dodgeTicks: 0 },
      ]);
    }

    // Exact configured radius straight ahead (-Z) -> hit
    expect(evaluateAtActiveStart({ x: 0, z: -r }).sweep.hitSlots).toEqual([1]);
    // Just outside configured radius -> miss
    expect(
      evaluateAtActiveStart({ x: 0, z: -(r + 0.01) }).sweep.hitSlots,
    ).toEqual([]);
    // Exact origin (distance 0) -> hit
    expect(evaluateAtActiveStart({ x: 0, z: 0 }).sweep.hitSlots).toEqual([1]);

    // Exact +/- half-arc edges at radius r * 0.5 -> hit
    const probeDist = r * 0.5;
    expect(
      evaluateAtActiveStart({
        x: probeDist * Math.sin(halfArcRad),
        z: -probeDist * Math.cos(halfArcRad),
      }).sweep.hitSlots,
    ).toEqual([1]);
    expect(
      evaluateAtActiveStart({
        x: -probeDist * Math.sin(halfArcRad),
        z: -probeDist * Math.cos(halfArcRad),
      }).sweep.hitSlots,
    ).toEqual([1]);

    if (trainerSweep.arcDegrees < 360) {
      // Just outside half-arc -> miss
      const outsideRad = Math.min(Math.PI, halfArcRad + Math.PI / 180);
      expect(
        evaluateAtActiveStart({
          x: probeDist * Math.sin(outsideRad),
          z: -probeDist * Math.cos(outsideRad),
        }).sweep.hitSlots,
      ).toEqual([]);

      // Directly behind trainer (+Z) -> miss
      expect(evaluateAtActiveStart({ x: 0, z: probeDist }).sweep.hitSlots).toEqual(
        [],
      );
    }
  });

  test("verifies dodge immunity lower boundary and startup vulnerability using real stepMovement", () => {
    // Startup age 0 (dodgeTicks = dodgeTicks - 1): vulnerable when immuneFrom > 0
    if (movement.immuneFrom > 0) {
      const plan0 = planDodgeTiming(0);
      const startupAge0 = runSweepWithRealMovement({
        totalTicks: plan0.activeStartTick,
        dodgeTriggerTick: plan0.dodgeTriggerTick,
      });
      const frame0 = startupAge0[plan0.activeStartTick - 1];
      expect(frame0.sweep.age).toBe(SWEEP_ACTIVE_START);
      expect(frame0.world.players[0].dodgeTicks).toBe(
        MAX_REMAINING_DODGE_TICKS,
      );
      expect(frame0.sweep.hitSlots).toEqual([1]);
      expect(frame0.events).toContainEqual(
        expect.objectContaining({
          type: "hit",
          slot: 1,
          age: SWEEP_ACTIVE_START,
          damagePips: trainerSweep.damagePips,
          dodgeAge: 0,
        }),
      );

      // Tick right before immunity starts (age = immuneFrom - 1): still vulnerable!
      const preAge = movement.immuneFrom - 1;
      const planPre = planDodgeTiming(preAge);
      const startupPre = runSweepWithRealMovement({
        totalTicks: planPre.activeStartTick,
        dodgeTriggerTick: planPre.dodgeTriggerTick,
      });
      const framePre = startupPre[planPre.activeStartTick - 1];
      expect(framePre.sweep.age).toBe(SWEEP_ACTIVE_START);
      expect(framePre.world.players[0].dodgeTicks).toBe(
        MAX_REMAINING_DODGE_TICKS - preAge,
      );
      expect(framePre.sweep.hitSlots).toEqual([1]);
      expect(framePre.events).toContainEqual(
        expect.objectContaining({
          type: "hit",
          slot: 1,
          age: SWEEP_ACTIVE_START,
          damagePips: trainerSweep.damagePips,
          dodgeAge: preAge,
        }),
      );
    }

    // Lower immunity boundary (age = immuneFrom): immune across all overlapping immune active ticks
    const planStart = planDodgeTiming(movement.immuneFrom);
    const immuneSpan = Math.min(
      trainerSweep.activeTicks,
      movement.immuneThrough - movement.immuneFrom + 1,
    );
    const immuneRun = runSweepWithRealMovement({
      totalTicks: planStart.activeStartTick + immuneSpan - 1,
      dodgeTriggerTick: planStart.dodgeTriggerTick,
    });
    for (let offset = 0; offset < immuneSpan; offset++) {
      const frame = immuneRun[planStart.activeStartTick - 1 + offset];
      const expectedDodgeAge = movement.immuneFrom + offset;
      expect(frame.sweep.age).toBe(SWEEP_ACTIVE_START + offset);
      expect(frame.world.players[0].dodgeTicks).toBe(
        MAX_REMAINING_DODGE_TICKS - expectedDodgeAge,
      );
      expect(frame.sweep.hitSlots).toEqual([]);
      expect(frame.events).toContainEqual(
        expect.objectContaining({
          type: "dodged",
          slot: 1,
          age: SWEEP_ACTIVE_START + offset,
          dodgeAge: expectedDodgeAge,
        }),
      );
      expect(frame.events.filter((e) => e.type === "hit")).toEqual([]);
    }
  });

  test("verifies dodge immunity upper boundary, late vulnerability, and expired dodge (dodgeTicks 0) using real stepMovement", () => {
    // Upper immunity boundary (age = immuneThrough) on active start,
    // transitioning to late vulnerability on the next active tick (if activeTicks >= 2).
    const planEnd = planDodgeTiming(movement.immuneThrough);
    const lateVulnRun = runSweepWithRealMovement({
      totalTicks: planEnd.activeStartTick + trainerSweep.activeTicks - 1,
      dodgeTriggerTick: planEnd.dodgeTriggerTick,
    });

    const firstActive = lateVulnRun[planEnd.activeStartTick - 1];
    expect(firstActive.sweep.age).toBe(SWEEP_ACTIVE_START);
    expect(firstActive.world.players[0].dodgeTicks).toBe(
      MAX_REMAINING_DODGE_TICKS - movement.immuneThrough,
    );
    expect(firstActive.sweep.hitSlots).toEqual([]);
    expect(firstActive.events).toContainEqual(
      expect.objectContaining({
        type: "dodged",
        slot: 1,
        age: SWEEP_ACTIVE_START,
        dodgeAge: movement.immuneThrough,
      }),
    );

    if (trainerSweep.activeTicks >= 2) {
      const secondActive = lateVulnRun[planEnd.activeStartTick];
      const postRemaining =
        MAX_REMAINING_DODGE_TICKS - (movement.immuneThrough + 1);
      const expectedLateDodgeAge =
        postRemaining > 0 ? movement.immuneThrough + 1 : null;
      expect(secondActive.sweep.age).toBe(SWEEP_ACTIVE_START + 1);
      expect(secondActive.world.players[0].dodgeTicks).toBe(postRemaining);
      expect(secondActive.sweep.hitSlots).toEqual([1]);
      expect(secondActive.events).toEqual([
        {
          type: "hit",
          swing: secondActive.sweep.swing,
          phase: "active",
          age: SWEEP_ACTIVE_START + 1,
          slot: 1,
          damagePips: trainerSweep.damagePips,
          origin: { x: 0, z: 0 },
          direction: { x: 0, z: 1 },
          dodgeAge: expectedLateDodgeAge,
        },
      ]);

      // Remaining active ticks cannot double-hit slot 1
      for (let offset = 2; offset < trainerSweep.activeTicks; offset++) {
        const laterFrame = lateVulnRun[planEnd.activeStartTick - 1 + offset];
        expect(laterFrame.events).toEqual([]);
        expect(laterFrame.sweep.hitSlots).toEqual([1]);
      }
    }

    // Exhausted dodge (18th/final boosted step completes -> dodgeTicks === 0 -> no immunity -> HIT!)
    const planExhausted = planDodgeTiming(MAX_REMAINING_DODGE_TICKS);
    const exhaustedRun = runSweepWithRealMovement({
      totalTicks: planExhausted.activeStartTick,
      dodgeTriggerTick: planExhausted.dodgeTriggerTick,
    });
    const exhaustedFrame = exhaustedRun[planExhausted.activeStartTick - 1];
    expect(exhaustedFrame.sweep.age).toBe(SWEEP_ACTIVE_START);
    expect(exhaustedFrame.world.players[0].dodgeTicks).toBe(0);
    expect(exhaustedFrame.sweep.hitSlots).toEqual([1]);
    expect(exhaustedFrame.events).toContainEqual(
      expect.objectContaining({
        type: "hit",
        slot: 1,
        age: SWEEP_ACTIVE_START,
        damagePips: trainerSweep.damagePips,
        dodgeAge: null,
      }),
    );
  });

  test("handles simultaneous contacts for both players with independent dodge immunity and one hit per swing", () => {
    const xOffset = Math.min(0.25, INSIDE_Z * 0.25);
    let sweep = createSweep(0, 0);
    const bothInsideReversed: readonly Player[] = [
      { slot: 2, x: xOffset, z: INSIDE_Z, dodgeTicks: 0 },
      { slot: 1, x: -xOffset, z: INSIDE_Z, dodgeTicks: 0 },
    ];

    for (let age = 0; age < SWEEP_ACTIVE_START; age++) {
      sweep = stepSweep(sweep, bothInsideReversed).sweep;
    }

    const activeFirst = stepSweep(sweep, bothInsideReversed);
    expect(activeFirst.sweep.age).toBe(SWEEP_ACTIVE_START);
    expect(activeFirst.sweep.hitSlots).toEqual([1, 2]);
    const hits = activeFirst.events.filter((e) => e.type === "hit");
    expect(hits.map((e) => e.slot)).toEqual([1, 2]);
    expect(hits.every((e) => e.damagePips === trainerSweep.damagePips)).toBe(
      true,
    );

    // Subsequent active ticks do not double-hit either player
    sweep = activeFirst.sweep;
    for (
      let age = SWEEP_ACTIVE_START + 1;
      age <= SWEEP_ACTIVE_END;
      age++
    ) {
      const next = stepSweep(sweep, bothInsideReversed);
      sweep = next.sweep;
      expect(next.events).toEqual([]);
      expect(sweep.hitSlots).toEqual([1, 2]);
    }

    // Mixed simultaneous contact: slot 1 dodges (immune via real stepMovement) while slot 2 walks (hit)
    const plan = planDodgeTiming(movement.immuneFrom);
    let world = makeWorld(
      { x: -xOffset, z: INSIDE_Z },
      { x: xOffset, z: INSIDE_Z },
    );
    let mixedSweep = createSweep(0, 0);

    for (let tick = 1; tick <= plan.activeStartTick; tick++) {
      const inputs: MovementInput[] =
        tick >= plan.dodgeTriggerTick
          ? [
              {
                slot: 1,
                x: (tick - plan.dodgeTriggerTick) % 2 === 0 ? 1 : -1,
                z: 0,
                dodgePressed: tick === plan.dodgeTriggerTick,
              },
            ]
          : [];
      world = stepMovement(world, inputs);
      const step = stepSweep(mixedSweep, world.players);
      mixedSweep = step.sweep;

      if (tick === plan.activeStartTick) {
        expect(mixedSweep.age).toBe(SWEEP_ACTIVE_START);
        expect(world.players[0].dodgeTicks).toBe(
          MAX_REMAINING_DODGE_TICKS - movement.immuneFrom,
        );
        expect(world.players[1].dodgeTicks).toBe(0);
        expect(mixedSweep.hitSlots).toEqual([2]);
        expect(step.events).toContainEqual(
          expect.objectContaining({
            type: "dodged",
            slot: 1,
            dodgeAge: movement.immuneFrom,
          }),
        );
        expect(step.events).toContainEqual(
          expect.objectContaining({
            type: "hit",
            slot: 2,
            damagePips: trainerSweep.damagePips,
            dodgeAge: null,
          }),
        );
      }
    }
  });

  test("supports repeat swings: wraps after recoveryEnd, re-locks target, clears hitSlots, and can hit again", () => {
    let sweep = createSweep(0, 0);

    // Swing 1: slot 1 is nearest at (0, INSIDE_Z), slot 2 is far at (0, OUTSIDE_Z)
    const swing1Players: readonly Player[] = [
      { slot: 1, x: 0, z: INSIDE_Z, dodgeTicks: 0 },
      { slot: 2, x: 0, z: OUTSIDE_Z, dodgeTicks: 0 },
    ];

    for (let i = 0; i < SWEEP_CYCLE_TICKS; i++) {
      sweep = stepSweep(sweep, swing1Players).sweep;
    }

    expect(sweep.swing).toBe(1);
    expect(sweep.age).toBe(SWEEP_RECOVERY_END);
    expect(sweep.phase).toBe("recovery");
    expect(sweep.direction).toEqual({ x: 0, z: 1 });
    expect(sweep.hitSlots).toEqual([1]);

    // Swing 2 tick 0: slot 2 is now closer at (0, -INSIDE_Z * 0.5), slot 1 stays at (0, INSIDE_Z)
    const swing2Players: readonly Player[] = [
      { slot: 1, x: 0, z: INSIDE_Z, dodgeTicks: 0 },
      { slot: 2, x: 0, z: -INSIDE_Z * 0.5, dodgeTicks: 0 },
    ];
    const swing2Start = stepSweep(sweep, swing2Players);
    sweep = swing2Start.sweep;

    expect(sweep.swing).toBe(2);
    expect(sweep.age).toBe(0);
    expect(sweep.phase).toBe("windup");
    expect(sweep.hitSlots).toEqual([]);
    expect(sweep.direction.x).toBeCloseTo(0, 10);
    expect(sweep.direction.z).toBeCloseTo(-1, 10);
    expect(swing2Start.events).toEqual([
      {
        type: "phase",
        swing: 2,
        phase: "windup",
        age: 0,
        origin: { x: 0, z: 0 },
        direction: sweep.direction,
        radius: trainerSweep.radiusMetres,
        sectorDegrees: trainerSweep.arcDegrees,
      },
    ]);

    // Advance swing 2 to activeStart -> slot 2 is hit, slot 1 (behind trainer unless 360 deg) is missed
    for (let age = 1; age < SWEEP_ACTIVE_START; age++) {
      sweep = stepSweep(sweep, swing2Players).sweep;
    }
    const swing2Active = stepSweep(sweep, swing2Players);
    expect(swing2Active.sweep.swing).toBe(2);
    expect(swing2Active.sweep.age).toBe(SWEEP_ACTIVE_START);
    expect(swing2Active.sweep.hitSlots).toContain(2);
    expect(swing2Active.events).toContainEqual(
      expect.objectContaining({
        type: "hit",
        swing: 2,
        slot: 2,
        age: SWEEP_ACTIVE_START,
        damagePips: trainerSweep.damagePips,
      }),
    );

    // Finish swing 2 and verify swing 3 can hit slot 1 again (repeat hit on same slot)
    sweep = swing2Active.sweep;
    for (let age = SWEEP_ACTIVE_START + 1; age <= SWEEP_RECOVERY_END; age++) {
      sweep = stepSweep(sweep, swing1Players).sweep;
    }
    for (let age = 0; age <= SWEEP_ACTIVE_START; age++) {
      const step = stepSweep(sweep, swing1Players);
      sweep = step.sweep;
      if (age === SWEEP_ACTIVE_START) {
        expect(sweep.swing).toBe(3);
        expect(sweep.hitSlots).toEqual([1]);
        expect(step.events).toContainEqual(
          expect.objectContaining({
            type: "hit",
            swing: 3,
            slot: 1,
            age: SWEEP_ACTIVE_START,
            damagePips: trainerSweep.damagePips,
          }),
        );
      }
    }
  });

  test("does not mutate input sweep state or players array", () => {
    const initial = createSweep(0, 0);
    const frozenSweep = Object.freeze({
      ...initial,
      origin: Object.freeze({ ...initial.origin }),
      direction: Object.freeze({ ...initial.direction }),
      hitSlots: Object.freeze([...initial.hitSlots]),
    });
    const player1 = Object.freeze({
      slot: 1 as const,
      x: 0,
      z: INSIDE_Z,
      dodgeTicks: 0,
    });
    const player2 = Object.freeze({
      slot: 2 as const,
      x: 0,
      z: INSIDE_Z * 1.5,
      dodgeTicks: 0,
    });
    const frozenPlayers = Object.freeze([player1, player2]);

    const result = stepSweep(frozenSweep, frozenPlayers);

    expect(result.sweep).not.toBe(frozenSweep);
    expect(result.sweep.origin).not.toBe(frozenSweep.origin);
    expect(result.sweep.direction).not.toBe(frozenSweep.direction);
    expect(result.sweep.hitSlots).not.toBe(frozenSweep.hitSlots);
    expect(frozenSweep.age).toBe(-1);
    expect(frozenSweep.swing).toBe(0);
    expect(frozenPlayers[0]).toEqual({
      slot: 1,
      x: 0,
      z: INSIDE_Z,
      dodgeTicks: 0,
    });
  });
});

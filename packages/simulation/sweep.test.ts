import { describe, expect, test } from "bun:test";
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
  SWEEP_RADIUS_METRES,
  SWEEP_RECOVERY_END,
  SWEEP_RECOVERY_START,
  SWEEP_SECTOR_DEGREES,
  SWEEP_WINDUP_END,
  SWEEP_WINDUP_START,
  type SweepEvent,
  type SweepState,
} from "./src/sweep";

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
 * Runs a real stepMovement + stepSweep simulation for `totalTicks` (1-indexed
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
    makeWorld({ x: 0, z: 1.5 }, { x: 0, z: -10 });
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

describe("dodge age and immunity derivation", () => {
  test("maps remaining boosted ticks after stepMovement to dodge age and immunity", () => {
    expect(getDodgeAge(17)).toBe(0);
    expect(getDodgeAge(15)).toBe(2);
    expect(getDodgeAge(14)).toBe(DODGE_IMMUNITY_START_AGE);
    expect(getDodgeAge(6)).toBe(DODGE_IMMUNITY_END_AGE);
    expect(getDodgeAge(5)).toBe(12);
    expect(getDodgeAge(1)).toBe(16);
    expect(getDodgeAge(0)).toBeNull();

    expect(isDodgeImmune(17)).toBe(false);
    expect(isDodgeImmune(15)).toBe(false);
    expect(isDodgeImmune(14)).toBe(true);
    expect(isDodgeImmune(10)).toBe(true);
    expect(isDodgeImmune(6)).toBe(true);
    expect(isDodgeImmune(5)).toBe(false);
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
        radius: 3,
        sectorDegrees: 120,
      },
    ]);

    // Direction stays locked on tick 1 even if slot 2 teleports behind trainer
    const tick1 = stepSweep(first.sweep, [
      { slot: 1, x: 2, z: 2, dodgeTicks: 0 },
      { slot: 2, x: 0, z: -3, dodgeTicks: 0 },
    ]);
    expect(tick1.sweep.age).toBe(1);
    expect(tick1.sweep.phase).toBe("windup");
    expect(tick1.sweep.direction).toEqual(first.sweep.direction);
    expect(tick1.events).toEqual([]);

    // Equal distance tie -> lower slot (slot 1) wins even if passed second
    const tiedPlayers: readonly Player[] = [
      { slot: 2, x: 2, z: 0, dodgeTicks: 0 }, // dist 2 along +X
      { slot: 1, x: -2, z: 0, dodgeTicks: 0 }, // dist 2 along -X
    ];
    const tieResult = stepSweep(createSweep(0, 0), tiedPlayers);
    expect(tieResult.sweep.direction.x).toBeCloseTo(-1, 10);
    expect(tieResult.sweep.direction.z).toBeCloseTo(0, 10);
  });

  test("enforces exact phase boundary ticks (windup 0–44, active 45–50, recovery 51–86)", () => {
    const insideTarget: readonly Player[] = [
      { slot: 1, x: 0, z: 1.5, dodgeTicks: 0 },
      { slot: 2, x: 0, z: -10, dodgeTicks: 0 },
    ];
    let sweep = createSweep(0, 0);

    // Ticks 0..44 (windup): no hits
    for (let expectedAge = 0; expectedAge <= SWEEP_WINDUP_END; expectedAge++) {
      const result = stepSweep(sweep, insideTarget);
      sweep = result.sweep;
      expect(sweep.age).toBe(expectedAge);
      expect(sweep.phase).toBe("windup");
      expect(sweep.hitSlots).toEqual([]);
      expect(result.events.filter((e) => e.type === "hit")).toEqual([]);
    }

    // Tick 45 (first active tick): phase event + hit on slot 1
    const tick45 = stepSweep(sweep, insideTarget);
    sweep = tick45.sweep;
    expect(sweep.age).toBe(SWEEP_ACTIVE_START);
    expect(sweep.phase).toBe("active");
    expect(sweep.hitSlots).toEqual([1]);
    expect(tick45.events.map((e) => e.type)).toEqual(["phase", "hit"]);

    // Ticks 46..49 (active): slot 1 already hit, slot 2 still outside -> no extra hits
    for (let expectedAge = 46; expectedAge < SWEEP_ACTIVE_END; expectedAge++) {
      const result = stepSweep(sweep, insideTarget);
      sweep = result.sweep;
      expect(sweep.age).toBe(expectedAge);
      expect(sweep.phase).toBe("active");
      expect(result.events).toEqual([]);
    }

    // Tick 50 (final active tick): slot 2 enters sector on the last active tick and is hit
    const tick50 = stepSweep(sweep, [
      { slot: 1, x: 0, z: 1.5, dodgeTicks: 0 },
      { slot: 2, x: 0, z: 2, dodgeTicks: 0 },
    ]);
    sweep = tick50.sweep;
    expect(sweep.age).toBe(SWEEP_ACTIVE_END);
    expect(sweep.phase).toBe("active");
    expect(sweep.hitSlots).toEqual([1, 2]);
    expect(tick50.events).toEqual([
      {
        type: "hit",
        swing: 1,
        phase: "active",
        age: 50,
        slot: 2,
        origin: { x: 0, z: 0 },
        direction: { x: 0, z: 1 },
        dodgeAge: null,
      },
    ]);

    // Tick 51 (first recovery tick): phase event, no new hits even for an un-hit player
    let recoverySweep = createSweep(0, 0);
    for (let i = 0; i <= SWEEP_ACTIVE_END; i++) {
      // Keep slot 1 outside during active ticks 45..50
      const players: readonly Player[] =
        i === 0
          ? [{ slot: 1, x: 0, z: 1, dodgeTicks: 0 }]
          : [{ slot: 1, x: 0, z: 10, dodgeTicks: 0 }];
      recoverySweep = stepSweep(recoverySweep, players).sweep;
    }
    const tick51 = stepSweep(recoverySweep, [
      { slot: 1, x: 0, z: 1, dodgeTicks: 0 },
    ]);
    expect(tick51.sweep.age).toBe(SWEEP_RECOVERY_START);
    expect(tick51.sweep.phase).toBe("recovery");
    expect(tick51.sweep.hitSlots).toEqual([]);
    expect(tick51.events.map((e) => e.type)).toEqual(["phase"]);

    // Advance to tick 86 (final recovery tick)
    let endSweep = tick51.sweep;
    for (
      let expectedAge = SWEEP_RECOVERY_START + 1;
      expectedAge <= SWEEP_RECOVERY_END;
      expectedAge++
    ) {
      const result = stepSweep(endSweep, [
        { slot: 1, x: 0, z: 1, dodgeTicks: 0 },
      ]);
      endSweep = result.sweep;
      expect(endSweep.age).toBe(expectedAge);
      expect(endSweep.phase).toBe("recovery");
      expect(result.events).toEqual([]);
    }
    expect(endSweep.age).toBe(SWEEP_RECOVERY_END);
  });

  test("checks 3 m radius and 120-degree sector boundaries accurately", () => {
    function evaluateAtActiveStart(targetPos: { x: number; z: number }) {
      let sweep = createSweep(0, 0);
      // Lock direction to -Z on tick 0 using a reference player at (0, -1)
      sweep = stepSweep(sweep, [{ slot: 1, x: 0, z: -1, dodgeTicks: 0 }]).sweep;
      for (let age = 1; age < SWEEP_ACTIVE_START; age++) {
        sweep = stepSweep(sweep, [{ slot: 1, x: 0, z: -10, dodgeTicks: 0 }]).sweep;
      }
      return stepSweep(sweep, [
        { slot: 1, x: targetPos.x, z: targetPos.z, dodgeTicks: 0 },
      ]);
    }

    // Exact 3 m straight ahead (-Z) -> hit
    expect(evaluateAtActiveStart({ x: 0, z: -3 }).sweep.hitSlots).toEqual([1]);
    // Just outside 3 m -> miss
    expect(evaluateAtActiveStart({ x: 0, z: -3.01 }).sweep.hitSlots).toEqual([]);
    // Exact origin (distance 0) -> hit
    expect(evaluateAtActiveStart({ x: 0, z: 0 }).sweep.hitSlots).toEqual([1]);

    // Exact +60 deg and -60 deg edges at radius 2 m -> hit
    const sin60 = Math.sqrt(3) / 2;
    const cos60 = 0.5;
    expect(
      evaluateAtActiveStart({ x: 2 * sin60, z: -2 * cos60 }).sweep.hitSlots,
    ).toEqual([1]);
    expect(
      evaluateAtActiveStart({ x: -2 * sin60, z: -2 * cos60 }).sweep.hitSlots,
    ).toEqual([1]);

    // Outside 60 deg half-angle (61 deg) at radius 2 m -> miss
    const rad61 = (61 * Math.PI) / 180;
    expect(
      evaluateAtActiveStart({
        x: 2 * Math.sin(rad61),
        z: -2 * Math.cos(rad61),
      }).sweep.hitSlots,
    ).toEqual([]);

    // Directly behind trainer (+Z) -> miss
    expect(evaluateAtActiveStart({ x: 0, z: 1 }).sweep.hitSlots).toEqual([]);
  });

  test("verifies dodge immunity lower boundary (age 3 / dodgeTicks 14) and startup vulnerability (age 0 and age 2) using real stepMovement", () => {
    // Dodge pressed on tick 46 (sweep age 45): dodgeTicks === 17 (age 0) -> vulnerable, hit!
    const startupAge0 = runSweepWithRealMovement({
      totalTicks: 46,
      dodgeTriggerTick: 46,
    });
    const atAge45_startup0 = startupAge0[45];
    expect(atAge45_startup0.sweep.age).toBe(45);
    expect(atAge45_startup0.world.players[0].dodgeTicks).toBe(17);
    expect(atAge45_startup0.sweep.hitSlots).toEqual([1]);
    expect(atAge45_startup0.events).toContainEqual(
      expect.objectContaining({ type: "hit", slot: 1, age: 45, dodgeAge: 0 }),
    );

    // Dodge pressed on tick 44: at tick 46 (sweep age 45), dodgeTicks === 15 (age 2) -> still vulnerable!
    const startupAge2 = runSweepWithRealMovement({
      totalTicks: 46,
      dodgeTriggerTick: 44,
    });
    const atAge45_startup2 = startupAge2[45];
    expect(atAge45_startup2.sweep.age).toBe(45);
    expect(atAge45_startup2.world.players[0].dodgeTicks).toBe(15);
    expect(atAge45_startup2.sweep.hitSlots).toEqual([1]);
    expect(atAge45_startup2.events).toContainEqual(
      expect.objectContaining({ type: "hit", slot: 1, age: 45, dodgeAge: 2 }),
    );

    // Dodge pressed on tick 43: at tick 46 (sweep age 45), dodgeTicks === 14 (age 3) -> IMMUNE!
    // Across active ticks 45..50, dodgeAge is 3..8 (dodgeTicks 14..9), surviving the entire swing.
    const immuneLowerBoundary = runSweepWithRealMovement({
      totalTicks: 51,
      dodgeTriggerTick: 43,
    });
    for (let sweepAge = SWEEP_ACTIVE_START; sweepAge <= SWEEP_ACTIVE_END; sweepAge++) {
      const frame = immuneLowerBoundary[sweepAge];
      const expectedDodgeAge = 3 + (sweepAge - SWEEP_ACTIVE_START);
      expect(frame.sweep.age).toBe(sweepAge);
      expect(frame.world.players[0].dodgeTicks).toBe(17 - expectedDodgeAge);
      expect(frame.sweep.hitSlots).toEqual([]);
      expect(frame.events).toContainEqual(
        expect.objectContaining({
          type: "dodged",
          slot: 1,
          age: sweepAge,
          dodgeAge: expectedDodgeAge,
        }),
      );
      expect(frame.events.filter((e) => e.type === "hit")).toEqual([]);
    }
  });

  test("verifies dodge immunity upper boundary (age 11 / dodgeTicks 6), late vulnerability (age 12 / dodgeTicks 5), and expired dodge (dodgeTicks 0) using real stepMovement", () => {
    // Dodge pressed on tick 35:
    // - On tick 46 (sweep age 45): 12th dodge step -> dodgeTicks === 6 (age 11) -> IMMUNE!
    // - On tick 47 (sweep age 46): 13th dodge step -> dodgeTicks === 5 (age 12) -> LATE VULNERABILITY HIT!
    // - On ticks 48..51 (sweep ages 47..50): already hit -> no second hit on this swing.
    const lateVulnRun = runSweepWithRealMovement({
      totalTicks: 51,
      dodgeTriggerTick: 35,
    });

    const age45 = lateVulnRun[45];
    expect(age45.sweep.age).toBe(45);
    expect(age45.world.players[0].dodgeTicks).toBe(6);
    expect(age45.sweep.hitSlots).toEqual([]);
    expect(age45.events).toContainEqual(
      expect.objectContaining({ type: "dodged", slot: 1, age: 45, dodgeAge: 11 }),
    );

    const age46 = lateVulnRun[46];
    expect(age46.sweep.age).toBe(46);
    expect(age46.world.players[0].dodgeTicks).toBe(5);
    expect(age46.sweep.hitSlots).toEqual([1]);
    expect(age46.events).toEqual([
      {
        type: "hit",
        swing: 1,
        phase: "active",
        age: 46,
        slot: 1,
        origin: { x: 0, z: 0 },
        direction: { x: 0, z: 1 },
        dodgeAge: 12,
      },
    ]);

    for (let sweepAge = 47; sweepAge <= SWEEP_ACTIVE_END; sweepAge++) {
      expect(lateVulnRun[sweepAge].events).toEqual([]);
      expect(lateVulnRun[sweepAge].sweep.hitSlots).toEqual([1]);
    }

    // Dodge pressed on tick 29: on tick 46 (sweep age 45), 18th boosted step finishes -> dodgeTicks === 0 -> no immunity -> HIT!
    const exhaustedDodgeRun = runSweepWithRealMovement({
      totalTicks: 46,
      dodgeTriggerTick: 29,
    });
    const age45Exhausted = exhaustedDodgeRun[45];
    expect(age45Exhausted.sweep.age).toBe(45);
    expect(age45Exhausted.world.players[0].dodgeTicks).toBe(0);
    expect(age45Exhausted.sweep.hitSlots).toEqual([1]);
    expect(age45Exhausted.events).toContainEqual(
      expect.objectContaining({
        type: "hit",
        slot: 1,
        age: 45,
        dodgeAge: null,
      }),
    );
  });

  test("handles simultaneous contacts for both players with independent dodge immunity and one hit per swing", () => {
    // Both players inside +Z sector on tick 45, passed in reverse slot order
    let sweep = createSweep(0, 0);
    const bothInsideReversed: readonly Player[] = [
      { slot: 2, x: 0.5, z: 1.5, dodgeTicks: 0 },
      { slot: 1, x: -0.5, z: 1.5, dodgeTicks: 0 },
    ];

    for (let age = 0; age < SWEEP_ACTIVE_START; age++) {
      sweep = stepSweep(sweep, bothInsideReversed).sweep;
    }

    const activeFirst = stepSweep(sweep, bothInsideReversed);
    expect(activeFirst.sweep.age).toBe(45);
    expect(activeFirst.sweep.hitSlots).toEqual([1, 2]);
    const hits = activeFirst.events.filter((e) => e.type === "hit");
    expect(hits.map((e) => e.slot)).toEqual([1, 2]);

    // Subsequent active ticks do not double-hit either player
    sweep = activeFirst.sweep;
    for (let age = 46; age <= SWEEP_ACTIVE_END; age++) {
      const next = stepSweep(sweep, bothInsideReversed);
      sweep = next.sweep;
      expect(next.events).toEqual([]);
      expect(sweep.hitSlots).toEqual([1, 2]);
    }

    // Mixed simultaneous contact: slot 1 dodges (immune via real stepMovement) while slot 2 walks (hit)
    let world = makeWorld({ x: -0.5, z: 1.5 }, { x: 0.5, z: 1.5 });
    let mixedSweep = createSweep(0, 0);

    for (let tick = 1; tick <= 46; tick++) {
      const inputs: MovementInput[] =
        tick >= 43
          ? [
              {
                slot: 1,
                x: (tick - 43) % 2 === 0 ? 1 : -1,
                z: 0,
                dodgePressed: tick === 43,
              },
            ]
          : [];
      world = stepMovement(world, inputs);
      const step = stepSweep(mixedSweep, world.players);
      mixedSweep = step.sweep;

      if (tick === 46) {
        expect(mixedSweep.age).toBe(45);
        expect(world.players[0].dodgeTicks).toBe(14); // age 3 -> immune
        expect(world.players[1].dodgeTicks).toBe(0); // walking -> vulnerable
        expect(mixedSweep.hitSlots).toEqual([2]);
        expect(step.events).toContainEqual(
          expect.objectContaining({ type: "dodged", slot: 1, dodgeAge: 3 }),
        );
        expect(step.events).toContainEqual(
          expect.objectContaining({ type: "hit", slot: 2, dodgeAge: null }),
        );
      }
    }
  });

  test("supports repeat swings: wraps after tick 86, re-locks target, clears hitSlots, and can hit again", () => {
    let sweep = createSweep(0, 0);

    // Swing 1: slot 1 is nearest at (0, 1.5), slot 2 is far at (0, -5)
    const swing1Players: readonly Player[] = [
      { slot: 1, x: 0, z: 1.5, dodgeTicks: 0 },
      { slot: 2, x: 0, z: -5, dodgeTicks: 0 },
    ];

    for (let i = 0; i < SWEEP_CYCLE_TICKS; i++) {
      sweep = stepSweep(sweep, swing1Players).sweep;
    }

    expect(sweep.swing).toBe(1);
    expect(sweep.age).toBe(SWEEP_RECOVERY_END);
    expect(sweep.phase).toBe("recovery");
    expect(sweep.direction).toEqual({ x: 0, z: 1 });
    expect(sweep.hitSlots).toEqual([1]);

    // Swing 2 tick 0: slot 2 is now closer at (0, -1), slot 1 stays at (0, 1.5)
    const swing2Players: readonly Player[] = [
      { slot: 1, x: 0, z: 1.5, dodgeTicks: 0 },
      { slot: 2, x: 0, z: -1, dodgeTicks: 0 },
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
        radius: 3,
        sectorDegrees: 120,
      },
    ]);

    // Advance swing 2 to tick 45 -> slot 2 is hit, slot 1 (behind trainer) is missed
    for (let age = 1; age < SWEEP_ACTIVE_START; age++) {
      sweep = stepSweep(sweep, swing2Players).sweep;
    }
    const swing2Active = stepSweep(sweep, swing2Players);
    expect(swing2Active.sweep.swing).toBe(2);
    expect(swing2Active.sweep.age).toBe(45);
    expect(swing2Active.sweep.hitSlots).toEqual([2]);
    expect(swing2Active.events).toContainEqual(
      expect.objectContaining({ type: "hit", swing: 2, slot: 2, age: 45 }),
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
          expect.objectContaining({ type: "hit", swing: 3, slot: 1, age: 45 }),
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
    const player1 = Object.freeze({ slot: 1 as const, x: 0, z: 1, dodgeTicks: 0 });
    const player2 = Object.freeze({ slot: 2 as const, x: 0, z: 2, dodgeTicks: 0 });
    const frozenPlayers = Object.freeze([player1, player2]);

    const result = stepSweep(frozenSweep, frozenPlayers);

    expect(result.sweep).not.toBe(frozenSweep);
    expect(result.sweep.origin).not.toBe(frozenSweep.origin);
    expect(result.sweep.direction).not.toBe(frozenSweep.direction);
    expect(result.sweep.hitSlots).not.toBe(frozenSweep.hitSlots);
    expect(frozenSweep.age).toBe(-1);
    expect(frozenSweep.swing).toBe(0);
    expect(frozenPlayers[0]).toEqual({ slot: 1, x: 0, z: 1, dodgeTicks: 0 });
  });
});

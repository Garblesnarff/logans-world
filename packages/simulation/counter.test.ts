import { describe, expect, test } from "bun:test";
import {
  CASTER_CYCLE_TICKS,
  casterConfig,
  createCaster,
  stepCaster,
} from "./src/caster";
import {
  counterConfig,
  createCounter,
  getPartnerSlot,
  isBehindTree,
  readCounter,
  stepCounter,
  type CasterSnapshot,
  type CounterConfig,
  type CounterEvent,
  type CounterInput,
} from "./src/counter";
import type { Player, Slot } from "./src/world";

const DEG_TO_RAD = Math.PI / 180;

function makeCasterSnapshot(options: {
  castId?: number;
  origin?: { x: number; z: number };
  facing?: { x: number; z: number };
  lost?: boolean;
  phase?: "windup" | "release" | "recovery";
  age?: number;
}): CasterSnapshot {
  const origin = options.origin ?? { x: 0, z: 0 };
  const facing = options.facing ?? { x: 0, z: 1 };
  const lost = options.lost ?? true;
  return {
    origin,
    castId: options.castId ?? 1,
    phase: options.phase ?? "windup",
    age: options.age ?? 60,
    aim: {
      point: { x: origin.x + facing.x * 3, z: origin.z + facing.z * 3 },
      direction: facing,
      lost,
    },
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

/**
 * Helper: fires a shot from `shooter` on tick 0 and steps through `shotReleaseTicks`
 * so the release resolves on tick `config.shotReleaseTicks`.
 */
function fireAndResolve(options: {
  caster: CasterSnapshot;
  players: readonly Player[];
  inputsOnPress: readonly CounterInput[];
  config?: CounterConfig;
  initialState?: ReturnType<typeof createCounter>;
}) {
  const cfg = options.config ?? counterConfig;
  let state = options.initialState ?? createCounter();
  const allEvents: CounterEvent[] = [];
  let lastResult = stepCounter(
    state,
    options.caster,
    options.players,
    options.inputsOnPress,
    cfg,
  );
  state = lastResult.state;
  allEvents.push(...lastResult.events);

  for (let tick = 1; tick <= cfg.shotReleaseTicks; tick++) {
    lastResult = stepCounter(state, options.caster, options.players, [], cfg);
    state = lastResult.state;
    allEvents.push(...lastResult.events);
  }

  return { state, lastResult, allEvents };
}

describe("counter JSON config validation", () => {
  test("loads and freezes packages/simulation/src/counter.json", () => {
    expect(Object.isFrozen(counterConfig)).toBe(true);
    expect(counterConfig.version).toBe(1);
    expect(counterConfig.rearConeDegrees).toBeGreaterThan(0);
    expect(counterConfig.rearConeDegrees).toBeLessThanOrEqual(360);
    expect(counterConfig.minPartnerRangeMetres).toBeGreaterThan(0);
    expect(counterConfig.maxPartnerRangeMetres).toBeGreaterThan(
      counterConfig.minPartnerRangeMetres,
    );
    expect(counterConfig.maxShooterRangeMetres).toBeGreaterThan(0);
    expect(counterConfig.shotCooldownTicks).toBeGreaterThan(
      counterConfig.shotReleaseTicks,
    );
    expect(counterConfig.windowTicks).toBeGreaterThanOrEqual(1);
  });

  test("rejects invalid rear cone, range, timing, version, or unknown fields", () => {
    const invalidInputs: unknown[] = [
      null,
      {},
      [],
      { ...counterConfig, version: 2 },
      { ...counterConfig, extra: 1 },
      { ...counterConfig, rearConeDegrees: 0 },
      { ...counterConfig, rearConeDegrees: 361 },
      { ...counterConfig, minPartnerRangeMetres: 0 },
      {
        ...counterConfig,
        maxPartnerRangeMetres: counterConfig.minPartnerRangeMetres,
      },
      { ...counterConfig, maxShooterRangeMetres: 0 },
      { ...counterConfig, shotReleaseTicks: -1 },
      { ...counterConfig, shotReleaseTicks: 1.5 },
      { ...counterConfig, shotCooldownTicks: 0 },
      {
        ...counterConfig,
        shotCooldownTicks: counterConfig.shotReleaseTicks,
      },
      { ...counterConfig, windowTicks: 0 },
      { ...counterConfig, windowTicks: 3601 },
      { ...counterConfig, shotCooldownTicks: 3601 },
    ];

    for (const invalid of invalidInputs) {
      expect(() => readCounter(invalid)).toThrow();
    }
  });
});

describe("createCounter and stepCounter", () => {
  test("supports both interchangeable roles (slot 1 shoots / slot 2 flanks, and slot 2 shoots / slot 1 flanks) with one success per cast", () => {
    const partnerDist =
      (counterConfig.minPartnerRangeMetres +
        counterConfig.maxPartnerRangeMetres) *
      0.5;
    const shooterDist = Math.min(counterConfig.maxShooterRangeMetres * 0.5, 4);
    const caster = makeCasterSnapshot({
      castId: 1,
      facing: { x: 0, z: 1 }, // facing +Z, so rear is -Z
      lost: true,
    });

    // Role A: Slot 1 shoots from front (+Z), Slot 2 is behind (-Z)
    const roleAPlayers: readonly Player[] = [
      { slot: 1, x: 0, z: shooterDist, dodgeTicks: 0 },
      { slot: 2, x: 0, z: -partnerDist, dodgeTicks: 0 },
    ];
    const roleA = fireAndResolve({
      caster,
      players: roleAPlayers,
      inputsOnPress: [{ slot: 1, shootPressed: true }],
    });

    expect(roleA.allEvents).toContainEqual({
      type: "shotStart",
      castId: 1,
      shooter: 1,
      partner: 2,
      ticksUntilRelease: counterConfig.shotReleaseTicks,
    });
    expect(roleA.lastResult.events).toEqual([
      {
        type: "counterSuccess",
        castId: 1,
        shooter: 1,
        partner: 2,
        origin: { x: 0, z: 0 },
        shooterPosition: { x: 0, z: shooterDist },
        partnerPosition: { x: 0, z: -partnerDist },
        frozenFacing: { x: 0, z: 1 },
      },
    ]);
    expect(roleA.lastResult.windowOpen).toBe(false);
    expect(roleA.lastResult.rearReadySlots).toEqual([2]);

    // A second shot during the SAME cast (after cooldown) must fail with already_countered
    let state = roleA.state;
    const remainingCooldown =
      counterConfig.shotCooldownTicks - counterConfig.shotReleaseTicks;
    for (let i = 0; i < remainingCooldown - 1; i++) {
      state = stepCounter(state, caster, roleAPlayers, []).state;
    }
    const secondShot = fireAndResolve({
      caster,
      players: roleAPlayers,
      inputsOnPress: [{ slot: 1, shootPressed: true }],
      initialState: state,
    });
    expect(secondShot.lastResult.events).toEqual([
      expect.objectContaining({
        type: "counterMiss",
        castId: 1,
        shooter: 1,
        partner: 2,
        reason: "already_countered",
      }),
    ]);

    // Role B: Slot 2 shoots from front (+Z), Slot 1 is behind (-Z)
    const roleBPlayers: readonly Player[] = [
      { slot: 1, x: 0, z: -partnerDist, dodgeTicks: 0 },
      { slot: 2, x: 0, z: shooterDist, dodgeTicks: 0 },
    ];
    const roleB = fireAndResolve({
      caster: makeCasterSnapshot({
        castId: 2,
        facing: { x: 0, z: 1 },
        lost: true,
      }),
      players: roleBPlayers,
      inputsOnPress: [{ slot: 2, shootPressed: true }],
    });

    expect(roleB.lastResult.events).toEqual([
      {
        type: "counterSuccess",
        castId: 2,
        shooter: 2,
        partner: 1,
        origin: { x: 0, z: 0 },
        shooterPosition: { x: 0, z: shooterDist },
        partnerPosition: { x: 0, z: -partnerDist },
        frozenFacing: { x: 0, z: 1 },
      },
    ]);
    expect(roleB.lastResult.rearReadySlots).toEqual([1]);
    expect(getPartnerSlot(1)).toBe(2);
    expect(getPartnerSlot(2)).toBe(1);
  });

  test("works end-to-end with real stepCaster circling confusion and frozen facing", () => {
    const origin = { x: 1, z: -2 };
    const circleRadius =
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
    let counter = createCounter();
    let lostAtAge: number | null = null;
    let successEvent: CounterEvent | null = null;

    // Circle until tree loses aim, then move slot 1 directly behind frozen facing and have slot 2 shoot
    for (let tick = 0; tick < CASTER_CYCLE_TICKS; tick++) {
      let players: readonly Player[];
      let inputs: readonly CounterInput[] = [];

      if (lostAtAge === null) {
        players = [
          polarPlayer(1, origin, circleRadius * 0.9, tick * stepDeg),
          polarPlayer(2, origin, circleRadius, 180 - tick * stepDeg),
        ];
      } else {
        const rearX = -caster.aim.direction.x;
        const rearZ = -caster.aim.direction.z;
        const partnerDist =
          (counterConfig.minPartnerRangeMetres +
            counterConfig.maxPartnerRangeMetres) *
          0.5;
        const shooterDist = Math.min(counterConfig.maxShooterRangeMetres * 0.5, 4);
        players = [
          {
            slot: 1,
            x: origin.x + rearX * partnerDist,
            z: origin.z + rearZ * partnerDist,
            dodgeTicks: 0,
          },
          {
            slot: 2,
            x: origin.x + caster.aim.direction.x * shooterDist,
            z: origin.z + caster.aim.direction.z * shooterDist,
            dodgeTicks: 0,
          },
        ];
        if (tick === lostAtAge + 1) {
          inputs = [{ slot: 2, shootPressed: true }];
        }
      }

      const castStep = stepCaster(caster, players);
      caster = castStep.caster;
      if (lostAtAge === null && caster.aim.lost) {
        lostAtAge = tick;
      }

      const counterStep = stepCounter(counter, caster, players, inputs);
      counter = counterStep.state;
      for (const ev of counterStep.events) {
        if (ev.type === "counterSuccess") {
          successEvent = ev;
        }
      }
    }

    expect(lostAtAge).not.toBeNull();
    expect(successEvent).toEqual(
      expect.objectContaining({
        type: "counterSuccess",
        castId: 1,
        shooter: 2,
        partner: 1,
      }),
    );
  });

  test("rejects wrong side, shooter-only behind tree, and exact rear-cone / range boundaries", () => {
    const partnerDist =
      (counterConfig.minPartnerRangeMetres +
        counterConfig.maxPartnerRangeMetres) *
      0.5;
    const halfConeRad = (counterConfig.rearConeDegrees * Math.PI) / 360;
    const caster = makeCasterSnapshot({
      castId: 1,
      facing: { x: 0, z: 1 }, // facing +Z, rear axis is -Z
      lost: true,
    });

    // Partner in front of tree (+Z) -> partner_not_behind
    const frontMiss = fireAndResolve({
      caster,
      players: [
        { slot: 1, x: 0, z: 3, dodgeTicks: 0 },
        { slot: 2, x: 0, z: partnerDist, dodgeTicks: 0 },
      ],
      inputsOnPress: [{ slot: 1, shootPressed: true }],
    });
    expect(frontMiss.lastResult.events).toEqual([
      expect.objectContaining({
        type: "counterMiss",
        shooter: 1,
        partner: 2,
        reason: "partner_not_behind",
      }),
    ]);

    // Shooter is behind tree, but OTHER player (partner) is in front -> still partner_not_behind!
    const shooterBehindMiss = fireAndResolve({
      caster,
      players: [
        { slot: 1, x: 0, z: -partnerDist, dodgeTicks: 0 },
        { slot: 2, x: 0, z: partnerDist, dodgeTicks: 0 },
      ],
      inputsOnPress: [{ slot: 1, shootPressed: true }],
    });
    expect(shooterBehindMiss.lastResult.events).toEqual([
      expect.objectContaining({
        type: "counterMiss",
        shooter: 1,
        partner: 2,
        reason: "partner_not_behind",
      }),
    ]);

    // Exact +/- half-cone boundary -> behind; 1 degree outside -> not behind
    expect(
      isBehindTree(
        { x: 0, z: 0 },
        { x: 0, z: 1 },
        {
          x: partnerDist * Math.sin(halfConeRad),
          z: -partnerDist * Math.cos(halfConeRad),
        },
      ),
    ).toBe(true);
    expect(
      isBehindTree(
        { x: 0, z: 0 },
        { x: 0, z: 1 },
        {
          x: -partnerDist * Math.sin(halfConeRad),
          z: -partnerDist * Math.cos(halfConeRad),
        },
      ),
    ).toBe(true);

    if (counterConfig.rearConeDegrees < 360) {
      const outsideRad = Math.min(Math.PI, halfConeRad + DEG_TO_RAD);
      const sideMiss = fireAndResolve({
        caster,
        players: [
          { slot: 1, x: 0, z: 3, dodgeTicks: 0 },
          {
            slot: 2,
            x: partnerDist * Math.sin(outsideRad),
            z: -partnerDist * Math.cos(outsideRad),
            dodgeTicks: 0,
          },
        ],
        inputsOnPress: [{ slot: 1, shootPressed: true }],
      });
      expect(sideMiss.lastResult.events).toEqual([
        expect.objectContaining({
          type: "counterMiss",
          shooter: 1,
          partner: 2,
          reason: "partner_not_behind",
        }),
      ]);
    }

    // Partner too close (< minPartnerRangeMetres) or too far (> maxPartnerRangeMetres) -> partner_out_of_range
    const tooClose = fireAndResolve({
      caster,
      players: [
        { slot: 1, x: 0, z: 3, dodgeTicks: 0 },
        {
          slot: 2,
          x: 0,
          z: -(counterConfig.minPartnerRangeMetres * 0.5),
          dodgeTicks: 0,
        },
      ],
      inputsOnPress: [{ slot: 1, shootPressed: true }],
    });
    expect(tooClose.lastResult.events).toEqual([
      expect.objectContaining({
        type: "counterMiss",
        shooter: 1,
        partner: 2,
        reason: "partner_out_of_range",
      }),
    ]);

    const tooFar = fireAndResolve({
      caster,
      players: [
        { slot: 1, x: 0, z: 3, dodgeTicks: 0 },
        {
          slot: 2,
          x: 0,
          z: -(counterConfig.maxPartnerRangeMetres + 0.5),
          dodgeTicks: 0,
        },
      ],
      inputsOnPress: [{ slot: 1, shootPressed: true }],
    });
    expect(tooFar.lastResult.events).toEqual([
      expect.objectContaining({
        type: "counterMiss",
        shooter: 1,
        partner: 2,
        reason: "partner_out_of_range",
      }),
    ]);

    // Shooter too far (> maxShooterRangeMetres) -> shooter_out_of_range
    const shooterFar = fireAndResolve({
      caster,
      players: [
        { slot: 1, x: 0, z: counterConfig.maxShooterRangeMetres + 1, dodgeTicks: 0 },
        { slot: 2, x: 0, z: -partnerDist, dodgeTicks: 0 },
      ],
      inputsOnPress: [{ slot: 1, shootPressed: true }],
    });
    expect(shooterFar.lastResult.events).toEqual([
      expect.objectContaining({
        type: "counterMiss",
        shooter: 1,
        partner: 2,
        reason: "shooter_out_of_range",
      }),
    ]);

    // Missing partner -> partner_missing
    const missingPartner = fireAndResolve({
      caster,
      players: [{ slot: 1, x: 0, z: 3, dodgeTicks: 0 }],
      inputsOnPress: [{ slot: 1, shootPressed: true }],
    });
    expect(missingPartner.lastResult.events).toEqual([
      expect.objectContaining({
        type: "counterMiss",
        shooter: 1,
        partner: 2,
        reason: "partner_missing",
      }),
    ]);
  });

  test("enforces early/late timing at shot release (not_distracted, release-time position check, window_expired, cast reset, and cooldown)", () => {
    const partnerDist =
      (counterConfig.minPartnerRangeMetres +
        counterConfig.maxPartnerRangeMetres) *
      0.5;
    const validPlayers: readonly Player[] = [
      { slot: 1, x: 0, z: 3, dodgeTicks: 0 },
      { slot: 2, x: 0, z: -partnerDist, dodgeTicks: 0 },
    ];
    const notBehindPlayers: readonly Player[] = [
      { slot: 1, x: 0, z: 3, dodgeTicks: 0 },
      { slot: 2, x: 0, z: partnerDist, dodgeTicks: 0 },
    ];
    const notLostCaster = makeCasterSnapshot({ castId: 1, lost: false });
    const lostCaster = makeCasterSnapshot({ castId: 1, lost: true });

    // 1. Early: shot releases while aim is NOT lost -> not_distracted
    const earlyMiss = fireAndResolve({
      caster: notLostCaster,
      players: validPlayers,
      inputsOnPress: [{ slot: 1, shootPressed: true }],
    });
    expect(earlyMiss.lastResult.events).toEqual([
      expect.objectContaining({
        type: "counterMiss",
        castId: 1,
        shooter: 1,
        partner: 2,
        reason: "not_distracted",
      }),
    ]);

    // 2. Pressed before aim is lost (and partner not yet behind), but at shot release aim IS lost and partner IS behind -> succeeds!
    if (counterConfig.shotReleaseTicks >= 1) {
      let state = createCounter();
      state = stepCounter(
        state,
        notLostCaster,
        notBehindPlayers,
        [{ slot: 1, shootPressed: true }],
      ).state;
      for (let tick = 1; tick < counterConfig.shotReleaseTicks; tick++) {
        state = stepCounter(state, notLostCaster, notBehindPlayers, []).state;
      }
      const onRelease = stepCounter(state, lostCaster, validPlayers, []);
      expect(onRelease.events).toEqual([
        expect.objectContaining({
          type: "counterSuccess",
          castId: 1,
          shooter: 1,
          partner: 2,
        }),
      ]);
    }

    // 3. Late (window expired): shot releases at lostAimTicks === windowTicks + 1 -> window_expired
    let lateState = createCounter();
    const pressAtLostTick = Math.max(
      1,
      counterConfig.windowTicks - counterConfig.shotReleaseTicks + 1,
    );
    let lateEvents: readonly CounterEvent[] = [];
    for (let lostTick = 1; lostTick <= counterConfig.windowTicks + 1; lostTick++) {
      const inputs: readonly CounterInput[] =
        lostTick === pressAtLostTick ? [{ slot: 1, shootPressed: true }] : [];
      const step = stepCounter(lateState, lostCaster, validPlayers, inputs);
      lateState = step.state;
      if (lostTick === pressAtLostTick + counterConfig.shotReleaseTicks) {
        lateEvents = step.events;
      }
    }
    expect(lateEvents).toEqual([
      expect.objectContaining({
        type: "counterMiss",
        castId: 1,
        shooter: 1,
        partner: 2,
        reason: "window_expired",
      }),
    ]);

    // 4. Exact last valid tick of window (lostAimTicks === windowTicks) -> still succeeds!
    if (counterConfig.windowTicks > counterConfig.shotReleaseTicks) {
      let boundaryState = createCounter();
      const boundaryPressTick =
        counterConfig.windowTicks - counterConfig.shotReleaseTicks;
      let boundaryEvents: readonly CounterEvent[] = [];
      for (let lostTick = 1; lostTick <= counterConfig.windowTicks; lostTick++) {
        const inputs: readonly CounterInput[] =
          lostTick === boundaryPressTick
            ? [{ slot: 1, shootPressed: true }]
            : [];
        const step = stepCounter(boundaryState, lostCaster, validPlayers, inputs);
        boundaryState = step.state;
        if (lostTick === counterConfig.windowTicks) {
          boundaryEvents = step.events;
        }
      }
      expect(boundaryEvents).toEqual([
        expect.objectContaining({
          type: "counterSuccess",
          castId: 1,
          shooter: 1,
          partner: 2,
        }),
      ]);
    }

    // 5. Late (cast wrapped to castId 2 with aim.lost === false before shot release) -> not_distracted
    if (counterConfig.shotReleaseTicks >= 1) {
      let wrapState = createCounter();
      wrapState = stepCounter(
        wrapState,
        lostCaster,
        validPlayers,
        [{ slot: 1, shootPressed: true }],
      ).state;
      for (let tick = 1; tick < counterConfig.shotReleaseTicks; tick++) {
        wrapState = stepCounter(wrapState, lostCaster, validPlayers, []).state;
      }
      const wrappedCaster = makeCasterSnapshot({
        castId: 2,
        age: 0,
        lost: false,
      });
      const wrappedRelease = stepCounter(wrapState, wrappedCaster, validPlayers, []);
      expect(wrappedRelease.events).toEqual([
        expect.objectContaining({
          type: "counterMiss",
          castId: 2,
          shooter: 1,
          partner: 2,
          reason: "not_distracted",
        }),
      ]);
    }

    // 6. Retrigger pressed while on cooldown is ignored
    let cdState = createCounter();
    const firstPress = stepCounter(cdState, lostCaster, validPlayers, [
      { slot: 1, shootPressed: true },
    ]);
    cdState = firstPress.state;
    expect(firstPress.events.some((e) => e.type === "shotStart")).toBe(true);
    const ignoredPress = stepCounter(cdState, lostCaster, validPlayers, [
      { slot: 1, shootPressed: true },
    ]);
    expect(ignoredPress.events.some((e) => e.type === "shotStart")).toBe(false);
  });

  test("resolves simultaneous inputs deterministically regardless of input ordering", () => {
    const partnerDist =
      (counterConfig.minPartnerRangeMetres +
        counterConfig.maxPartnerRangeMetres) *
      0.5;
    const caster = makeCasterSnapshot({
      castId: 1,
      facing: { x: 0, z: 1 },
      lost: true,
    });

    // Case A: Both players behind the tree and both press shoot on the same tick (passed reversed [2, 1]).
    // Slot 1 succeeds; Slot 2 misses with already_countered (strictly one success per cast).
    const bothBehind: readonly Player[] = [
      { slot: 1, x: -0.5, z: -partnerDist, dodgeTicks: 0 },
      { slot: 2, x: 0.5, z: -partnerDist, dodgeTicks: 0 },
    ];
    const simBothBehind = fireAndResolve({
      caster,
      players: bothBehind,
      inputsOnPress: [
        { slot: 2, shootPressed: true },
        { slot: 1, shootPressed: true },
      ],
    });
    expect(simBothBehind.lastResult.events).toEqual([
      expect.objectContaining({
        type: "counterSuccess",
        castId: 1,
        shooter: 1,
        partner: 2,
      }),
      expect.objectContaining({
        type: "counterMiss",
        castId: 1,
        shooter: 2,
        partner: 1,
        reason: "already_countered",
      }),
    ]);

    // Case B: Only Slot 1 is behind the tree; Slot 2 is in front; both press shoot simultaneously.
    // Slot 1 misses (partner 2 not behind), Slot 2 succeeds (partner 1 is behind).
    const onlySlot1Behind: readonly Player[] = [
      { slot: 1, x: 0, z: -partnerDist, dodgeTicks: 0 },
      { slot: 2, x: 0, z: 3, dodgeTicks: 0 },
    ];
    const simMixed = fireAndResolve({
      caster,
      players: onlySlot1Behind,
      inputsOnPress: [
        { slot: 2, shootPressed: true },
        { slot: 1, shootPressed: true },
      ],
    });
    expect(simMixed.lastResult.events).toEqual([
      expect.objectContaining({
        type: "counterMiss",
        castId: 1,
        shooter: 1,
        partner: 2,
        reason: "partner_not_behind",
      }),
      expect.objectContaining({
        type: "counterSuccess",
        castId: 1,
        shooter: 2,
        partner: 1,
      }),
    ]);
  });

  test("reset via createCounter clears cast history, window timers, and pending shots", () => {
    const partnerDist =
      (counterConfig.minPartnerRangeMetres +
        counterConfig.maxPartnerRangeMetres) *
      0.5;
    const caster = makeCasterSnapshot({
      castId: 1,
      facing: { x: 0, z: 1 },
      lost: true,
    });
    const players: readonly Player[] = [
      { slot: 1, x: 0, z: 3, dodgeTicks: 0 },
      { slot: 2, x: 0, z: -partnerDist, dodgeTicks: 0 },
    ];

    const first = fireAndResolve({
      caster,
      players,
      inputsOnPress: [{ slot: 1, shootPressed: true }],
    });
    expect(first.state.succeededCastIds).toEqual([1]);

    // Reset via createCounter() allows castId 1 to succeed cleanly again
    const resetState = createCounter();
    expect(resetState.succeededCastIds).toEqual([]);
    expect(resetState.lostAimCastId).toBeNull();
    expect(resetState.lostAimTicks).toBe(0);

    const afterReset = fireAndResolve({
      caster,
      players,
      inputsOnPress: [{ slot: 1, shootPressed: true }],
      initialState: resetState,
    });
    expect(afterReset.lastResult.events).toEqual([
      expect.objectContaining({
        type: "counterSuccess",
        castId: 1,
        shooter: 1,
        partner: 2,
      }),
    ]);
  });

  test("honors an alternative validated configuration (rear cone, range, instant/delayed release, cooldown, and window)", () => {
    const altConfig: CounterConfig = readCounter({
      version: 1,
      rearConeDegrees: 60, // +/- 30 deg (narrower than default 120 deg)
      minPartnerRangeMetres: 2,
      maxPartnerRangeMetres: 5,
      maxShooterRangeMetres: 8,
      shotReleaseTicks: 0, // instant release on press tick
      shotCooldownTicks: 5,
      windowTicks: 10,
    });
    const caster = makeCasterSnapshot({
      castId: 1,
      facing: { x: 0, z: 1 },
      lost: true,
    });

    // Partner at 40 deg off rear (-Z) at 3 m: inside default 120 deg, OUTSIDE alt 60 deg -> partner_not_behind!
    const rad40 = 40 * DEG_TO_RAD;
    const narrowConeMiss = stepCounter(
      createCounter(),
      caster,
      [
        { slot: 1, x: 0, z: 3, dodgeTicks: 0 },
        {
          slot: 2,
          x: 3 * Math.sin(rad40),
          z: -3 * Math.cos(rad40),
          dodgeTicks: 0,
        },
      ],
      [{ slot: 1, shootPressed: true }],
      altConfig,
    );
    expect(narrowConeMiss.events).toEqual([
      expect.objectContaining({ type: "shotStart", ticksUntilRelease: 0 }),
      expect.objectContaining({
        type: "counterMiss",
        shooter: 1,
        partner: 2,
        reason: "partner_not_behind",
      }),
    ]);

    // Shooter at 9 m (inside default 12 m, outside alt 8 m) -> shooter_out_of_range
    const rangeMiss = stepCounter(
      createCounter(),
      caster,
      [
        { slot: 1, x: 0, z: 9, dodgeTicks: 0 },
        { slot: 2, x: 0, z: -3, dodgeTicks: 0 },
      ],
      [{ slot: 1, shootPressed: true }],
      altConfig,
    );
    expect(rangeMiss.events).toContainEqual(
      expect.objectContaining({
        type: "counterMiss",
        shooter: 1,
        partner: 2,
        reason: "shooter_out_of_range",
      }),
    );

    // Valid partner at (0, -3), shooter at (0, 3): instant release succeeds on the press tick!
    const instantSuccess = stepCounter(
      createCounter(),
      caster,
      [
        { slot: 1, x: 0, z: 3, dodgeTicks: 0 },
        { slot: 2, x: 0, z: -3, dodgeTicks: 0 },
      ],
      [{ slot: 1, shootPressed: true }],
      altConfig,
    );
    expect(instantSuccess.events).toEqual([
      expect.objectContaining({ type: "shotStart", ticksUntilRelease: 0 }),
      expect.objectContaining({
        type: "counterSuccess",
        castId: 1,
        shooter: 1,
        partner: 2,
      }),
    ]);

    // Alt windowTicks (10): expires on lostAimTicks === 11
    let winState = createCounter();
    const validAltPlayers: readonly Player[] = [
      { slot: 1, x: 0, z: 3, dodgeTicks: 0 },
      { slot: 2, x: 0, z: -3, dodgeTicks: 0 },
    ];
    for (let tick = 1; tick <= 10; tick++) {
      winState = stepCounter(winState, caster, validAltPlayers, [], altConfig).state;
    }
    const tick11 = stepCounter(
      winState,
      caster,
      validAltPlayers,
      [{ slot: 1, shootPressed: true }],
      altConfig,
    );
    expect(tick11.events).toContainEqual(
      expect.objectContaining({
        type: "counterMiss",
        shooter: 1,
        partner: 2,
        reason: "window_expired",
      }),
    );
  });

  test("does not mutate input state, caster snapshot, players, or inputs", () => {
    const initial = createCounter();
    const frozenState = Object.freeze({
      ...initial,
      succeededCastIds: Object.freeze([...initial.succeededCastIds]),
      slots: Object.freeze(initial.slots.map((s) => Object.freeze({ ...s }))),
    });
    const caster = makeCasterSnapshot({ castId: 1, lost: true });
    const frozenCaster = Object.freeze({
      ...caster,
      origin: Object.freeze({ ...caster.origin }),
      aim: Object.freeze({
        ...caster.aim,
        point: Object.freeze({ ...caster.aim.point }),
        direction: Object.freeze({ ...caster.aim.direction }),
      }),
    });
    const p1 = Object.freeze({ slot: 1 as const, x: 0, z: 3, dodgeTicks: 0 });
    const p2 = Object.freeze({ slot: 2 as const, x: 0, z: -3, dodgeTicks: 0 });
    const frozenPlayers = Object.freeze([p1, p2]);
    const input1 = Object.freeze({ slot: 1 as const, shootPressed: true });
    const frozenInputs = Object.freeze([input1]);

    const res = stepCounter(
      frozenState,
      frozenCaster,
      frozenPlayers,
      frozenInputs,
    );

    expect(res.state).not.toBe(frozenState);
    expect(frozenState.lostAimTicks).toBe(0);
    expect(frozenState.slots[0].cooldownTicks).toBe(0);
    expect(frozenInputs[0]).toEqual({ slot: 1, shootPressed: true });
  });
});

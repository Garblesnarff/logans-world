import { describe, expect, test } from "bun:test";
import { readTreeFight, treeFight } from "@logans-world/content";
import {
  counterConfig,
  createCounter,
  stepCounter,
  type CasterSnapshot,
  type CounterEvent,
} from "./src/counter";
import {
  createTreeFight,
  extractCounterShots,
  replayTreeFight,
  resetTreeFight,
  stepTreeFight,
  type TreeFightEvent,
  type TreeFightShot,
  type TreeFightShotInput,
  type TreeFightTickInput,
} from "./src/treeFight";
import type { Player, Slot } from "./src/world";

const FAR_PLAYERS: readonly Player[] = [
  { slot: 1, x: treeFight.rewardXMetres + 20, z: treeFight.rewardZMetres, dodgeTicks: 0 },
  { slot: 2, x: treeFight.rewardXMetres - 20, z: treeFight.rewardZMetres, dodgeTicks: 0 },
];

function makeShot(
  castId: number,
  options?: { id?: string; shooter?: 1 | 2; partner?: 1 | 2 },
): TreeFightShot {
  return {
    type: "counterSuccess",
    ...(options?.id !== undefined ? { id: options.id } : {}),
    castId,
    shooter: options?.shooter ?? 1,
    partner: options?.partner ?? 2,
  };
}

/**
 * Produces a real CounterSuccessEvent from counter.ts for the given castId.
 */
function runRealCounterShot(castId: number) {
  const caster: CasterSnapshot = {
    origin: { x: 0, z: 0 },
    castId,
    phase: "windup",
    age: 60,
    aim: {
      point: { x: 0, z: 3 },
      direction: { x: 0, z: 1 },
      lost: true,
    },
  };
  const players: readonly Player[] = [
    { slot: 1, x: 0, z: 3, dodgeTicks: 0 },
    { slot: 2, x: 0, z: -3, dodgeTicks: 0 },
  ];
  let counter = createCounter();
  let step = stepCounter(counter, caster, players, [
    { slot: 1, shootPressed: true },
  ]);
  counter = step.state;
  for (let i = 1; i <= counterConfig.shotReleaseTicks; i++) {
    step = stepCounter(counter, caster, players, []);
    counter = step.state;
  }
  return extractCounterShots(step.events);
}

describe("tree-fight.json content validation", () => {
  test("loads and freezes packages/content/data/tree-fight.json", () => {
    expect(Object.isFrozen(treeFight)).toBe(true);
    expect(treeFight.version).toBe(1);
    expect(treeFight.maxHealth).toBeGreaterThanOrEqual(1);
    expect(treeFight.damagePerShot).toBeGreaterThanOrEqual(1);
    expect(treeFight.damagePerShot).toBeLessThanOrEqual(treeFight.maxHealth);
    expect(treeFight.staggerTicks).toBeGreaterThanOrEqual(1);
    expect(treeFight.defeatedTicks).toBeGreaterThanOrEqual(0);
    expect(treeFight.rewardPickupRadiusMetres).toBeGreaterThan(0);
  });

  test("rejects invalid tree-fight balance records including out-of-bounds reward coordinates", () => {
    const invalidInputs: unknown[] = [
      null,
      {},
      [],
      { ...treeFight, version: 2 },
      { ...treeFight, extra: 1 },
      { ...treeFight, maxHealth: 0 },
      { ...treeFight, maxHealth: 2.5 },
      { ...treeFight, damagePerShot: 0 },
      { ...treeFight, damagePerShot: treeFight.maxHealth + 1 },
      { ...treeFight, staggerTicks: 0 },
      { ...treeFight, staggerTicks: 3601 },
      { ...treeFight, defeatedTicks: -1 },
      { ...treeFight, defeatedTicks: 3601 },
      { ...treeFight, rewardXMetres: Number.NaN },
      { ...treeFight, rewardZMetres: Number.POSITIVE_INFINITY },
      { ...treeFight, rewardXMetres: 1001 },
      { ...treeFight, rewardXMetres: -1001 },
      { ...treeFight, rewardZMetres: 1001 },
      { ...treeFight, rewardZMetres: -1001 },
      { ...treeFight, rewardPickupRadiusMetres: 0 },
      { ...treeFight, rewardPickupRadiusMetres: -0.5 },
      { ...treeFight, rewardPickupRadiusMetres: 101 },
    ];

    for (const invalid of invalidInputs) {
      expect(() => readTreeFight(invalid)).toThrow();
    }
  });
});

describe("createTreeFight, stepTreeFight, resetTreeFight, and replayTreeFight", () => {
  test("rejects raw counter.ts non-counterSuccess events (shotStart, counterMiss) and accepts raw counterSuccess on release", () => {
    const validPlayers: readonly Player[] = [
      { slot: 1, x: 0, z: 3, dodgeTicks: 0 },
      { slot: 2, x: 0, z: -3, dodgeTicks: 0 },
    ];

    // 1. Raw counter.ts MISS flow (not_distracted): shotStart + counterMiss both rejected, health untouched!
    const notLostCaster: CasterSnapshot = {
      origin: { x: 0, z: 0 },
      castId: 1,
      phase: "windup",
      age: 10,
      aim: { point: { x: 0, z: 3 }, direction: { x: 0, z: 1 }, lost: false },
    };
    let missCounter = createCounter();
    let fightAfterMiss = createTreeFight();
    const missFightEvents: TreeFightEvent[] = [];

    for (let t = 0; t <= counterConfig.shotReleaseTicks; t++) {
      const cStep = stepCounter(
        missCounter,
        notLostCaster,
        validPlayers,
        t === 0 ? [{ slot: 1, shootPressed: true }] : [],
      );
      missCounter = cStep.state;
      // Feed raw cStep.events directly into stepTreeFight without extractCounterShots!
      const fStep = stepTreeFight(fightAfterMiss, validPlayers, cStep.events);
      fightAfterMiss = fStep.state;
      missFightEvents.push(...fStep.events);
    }

    expect(fightAfterMiss.health).toBe(treeFight.maxHealth);
    expect(fightAfterMiss.phase).toBe("fighting");
    expect(fightAfterMiss.consumedShotIds).toEqual([]);
    // Both shotStart (tick 0) and counterMiss (release tick) were rejected with not_counter_success
    expect(missFightEvents.filter((e) => e.type === "shotAccepted")).toEqual([]);
    expect(
      missFightEvents.filter(
        (e) => e.type === "shotRejected" && e.reason === "not_counter_success",
      ),
    ).toHaveLength(2);

    // 2. Raw counter.ts SUCCESS flow: shotStart on tick 0 is rejected (NOT consuming cast-1),
    //    then counterSuccess on release tick IS accepted and damages the tree!
    const lostCaster: CasterSnapshot = {
      origin: { x: 0, z: 0 },
      castId: 1,
      phase: "windup",
      age: 60,
      aim: { point: { x: 0, z: 3 }, direction: { x: 0, z: 1 }, lost: true },
    };
    let okCounter = createCounter();
    let fightAfterOk = createTreeFight();
    const okFightEvents: TreeFightEvent[] = [];

    for (let t = 0; t <= counterConfig.shotReleaseTicks; t++) {
      const cStep = stepCounter(
        okCounter,
        lostCaster,
        validPlayers,
        t === 0 ? [{ slot: 1, shootPressed: true }] : [],
      );
      okCounter = cStep.state;
      const fStep = stepTreeFight(fightAfterOk, validPlayers, cStep.events);
      fightAfterOk = fStep.state;
      okFightEvents.push(...fStep.events);
    }

    expect(fightAfterOk.health).toBe(
      Math.max(0, treeFight.maxHealth - treeFight.damagePerShot),
    );
    expect(fightAfterOk.consumedShotIds).toEqual(["cast-1"]);
    expect(
      okFightEvents.filter(
        (e) => e.type === "shotRejected" && e.reason === "not_counter_success",
      ),
    ).toHaveLength(1);
    expect(okFightEvents).toContainEqual(
      expect.objectContaining({
        type: "shotAccepted",
        id: "cast-1",
        castId: 1,
        shooter: 1,
        partner: 2,
      }),
    );

    // 3. Any unknown or missing event type is also rejected with not_counter_success
    const untypedEvent = {
      castId: 2,
      shooter: 1,
      partner: 2,
    } as unknown as TreeFightShotInput;
    const untypedStep = stepTreeFight(createTreeFight(), FAR_PLAYERS, [
      untypedEvent,
    ]);
    expect(untypedStep.state.health).toBe(treeFight.maxHealth);
    expect(untypedStep.events).toEqual([
      expect.objectContaining({
        type: "shotRejected",
        reason: "not_counter_success",
      }),
    ]);
  });

  test("completes a three-shot defeat with default data using real counter.ts results, then drops reward and unlocks rematch", () => {
    const shotsNeeded = Math.ceil(treeFight.maxHealth / treeFight.damagePerShot);
    let state = createTreeFight();

    expect(state.phase).toBe("fighting");
    expect(state.health).toBe(treeFight.maxHealth);
    expect(state.canAim).toBe(true);
    expect(state.reward).toBeNull();
    expect(state.rematchAvailable).toBe(false);

    // Non-lethal shots (shots 1..shotsNeeded-1): damage -> staggered -> fighting
    for (let shotNum = 1; shotNum < shotsNeeded; shotNum++) {
      const counterShots = runRealCounterShot(shotNum);
      expect(counterShots).toHaveLength(1);

      const hit = stepTreeFight(state, FAR_PLAYERS, counterShots);
      state = hit.state;
      const expectedHealth = Math.max(
        0,
        treeFight.maxHealth - shotNum * treeFight.damagePerShot,
      );

      expect(state.phase).toBe("staggered");
      expect(state.health).toBe(expectedHealth);
      expect(state.canAim).toBe(false);
      expect(state.phaseTicksRemaining).toBe(treeFight.staggerTicks);
      expect(hit.events).toEqual([
        {
          type: "shotAccepted",
          id: `cast-${shotNum}`,
          castId: shotNum,
          shooter: 1,
          partner: 2,
          damage: treeFight.damagePerShot,
          health: expectedHealth,
          maxHealth: treeFight.maxHealth,
        },
        {
          type: "phase",
          phase: "staggered",
          health: expectedHealth,
          maxHealth: treeFight.maxHealth,
          canAim: false,
        },
      ]);

      // Stay staggered for staggerTicks - 1 ticks, then recover on tick staggerTicks
      for (let t = 1; t < treeFight.staggerTicks; t++) {
        const s = stepTreeFight(state, FAR_PLAYERS);
        state = s.state;
        expect(state.phase).toBe("staggered");
        expect(state.canAim).toBe(false);
        expect(s.events).toEqual([]);
      }
      const recover = stepTreeFight(state, FAR_PLAYERS);
      state = recover.state;
      expect(state.phase).toBe("fighting");
      expect(state.canAim).toBe(true);
      expect(recover.events).toEqual([
        {
          type: "phase",
          phase: "fighting",
          health: expectedHealth,
          maxHealth: treeFight.maxHealth,
          canAim: true,
        },
      ]);
    }

    // Final lethal shot (shot 3 under default data: maxHealth 3, damagePerShot 1)
    const lethalShots = runRealCounterShot(shotsNeeded);
    const defeatStep = stepTreeFight(state, FAR_PLAYERS, lethalShots);
    state = defeatStep.state;

    expect(state.health).toBe(0);
    expect(state.canAim).toBe(false);
    expect(state.rematchAvailable).toBe(false);
    expect(state.reward).toEqual({
      position: { x: treeFight.rewardXMetres, z: treeFight.rewardZMetres },
      pickupRadiusMetres: treeFight.rewardPickupRadiusMetres,
      takenBy: null,
    });
    expect(defeatStep.events).toContainEqual({
      type: "defeated",
      id: `cast-${shotsNeeded}`,
      castId: shotsNeeded,
      shooter: 1,
      partner: 2,
      rewardPosition: {
        x: treeFight.rewardXMetres,
        z: treeFight.rewardZMetres,
      },
      rewardPickupRadiusMetres: treeFight.rewardPickupRadiusMetres,
    });

    // Advance through defeated phase to rewardReady
    if (treeFight.defeatedTicks > 0) {
      expect(state.phase).toBe("defeated");
      for (let t = 1; t < treeFight.defeatedTicks; t++) {
        state = stepTreeFight(state, FAR_PLAYERS).state;
        expect(state.phase).toBe("defeated");
      }
      const readyStep = stepTreeFight(state, FAR_PLAYERS);
      state = readyStep.state;
      expect(state.phase).toBe("rewardReady");
      expect(readyStep.events).toEqual([
        {
          type: "phase",
          phase: "rewardReady",
          health: 0,
          maxHealth: treeFight.maxHealth,
          canAim: false,
        },
      ]);
    } else {
      expect(state.phase).toBe("rewardReady");
    }

    // Slot 2 walks onto the reward -> rewardTaken once, rematchAvailable becomes true without any player defeat
    const pickup = stepTreeFight(state, [
      { slot: 1, x: treeFight.rewardXMetres + 10, z: treeFight.rewardZMetres, dodgeTicks: 0 },
      { slot: 2, x: treeFight.rewardXMetres, z: treeFight.rewardZMetres, dodgeTicks: 0 },
    ]);
    state = pickup.state;
    expect(state.phase).toBe("rewardTaken");
    expect(state.reward!.takenBy).toBe(2);
    expect(state.rematchAvailable).toBe(true);
    expect(pickup.events).toEqual([
      {
        type: "rewardTaken",
        slot: 2,
        position: { x: treeFight.rewardXMetres, z: treeFight.rewardZMetres },
      },
      {
        type: "phase",
        phase: "rewardTaken",
        health: 0,
        maxHealth: treeFight.maxHealth,
        canAim: false,
      },
    ]);

    // Standing on the reward on subsequent ticks never emits a second rewardTaken
    const afterPickup = stepTreeFight(state, [
      { slot: 1, x: treeFight.rewardXMetres, z: treeFight.rewardZMetres, dodgeTicks: 0 },
      { slot: 2, x: treeFight.rewardXMetres, z: treeFight.rewardZMetres, dodgeTicks: 0 },
    ]);
    expect(afterPickup.events).toEqual([]);
  });

  test("deduplicates shot IDs and sorts same-tick shots numerically by castId (cast-9 before cast-10)", () => {
    const initial = createTreeFight();
    const shotA = makeShot(1, { id: "shot-dup", shooter: 1, partner: 2 });
    const shotB = makeShot(1, { id: "shot-dup", shooter: 2, partner: 1 });

    // Same ID twice in one tick -> accepted once, second rejected as duplicate_shot
    const tick1 = stepTreeFight(initial, FAR_PLAYERS, [shotB, shotA]);
    expect(tick1.state.health).toBe(
      Math.max(0, treeFight.maxHealth - treeFight.damagePerShot),
    );
    expect(tick1.events).toContainEqual(
      expect.objectContaining({ type: "shotAccepted", id: "shot-dup" }),
    );
    expect(tick1.events).toContainEqual(
      expect.objectContaining({
        type: "shotRejected",
        id: "shot-dup",
        reason: "duplicate_shot",
      }),
    );

    // Same-tick numeric ordering: cast-10 passed before cast-9 -> cast-9 is accepted first!
    const multi = stepTreeFight(createTreeFight(), FAR_PLAYERS, [
      makeShot(10),
      makeShot(9),
    ]);
    expect(multi.events).toContainEqual(
      expect.objectContaining({
        type: "shotAccepted",
        id: "cast-9",
        castId: 9,
      }),
    );
    expect(multi.events).toContainEqual(
      expect.objectContaining({
        type: "shotRejected",
        id: "cast-10",
        castId: 10,
      }),
    );
  });

  test("consumes shots rejected during stagger so re-sending them later stays rejected, and rejects shots after defeat", () => {
    const cfg = readTreeFight({
      version: 1,
      maxHealth: 2,
      damagePerShot: 1,
      staggerTicks: 5,
      defeatedTicks: 3,
      rewardXMetres: 0,
      rewardZMetres: 2,
      rewardPickupRadiusMetres: 1.25,
    });

    let state = createTreeFight(cfg);
    state = stepTreeFight(state, FAR_PLAYERS, [makeShot(1)], cfg).state;
    expect(state.phase).toBe("staggered");
    expect(state.canAim).toBe(false);

    // Shot 2 during stagger -> rejected with "staggered" AND consumed!
    const duringStagger = stepTreeFight(state, FAR_PLAYERS, [makeShot(2)], cfg);
    expect(duringStagger.state.health).toBe(1);
    expect(duringStagger.state.phase).toBe("staggered");
    expect(duringStagger.state.consumedShotIds).toEqual(["cast-1", "cast-2"]);
    expect(duringStagger.events).toEqual([
      {
        type: "shotRejected",
        id: "cast-2",
        castId: 2,
        shooter: 1,
        partner: 2,
        reason: "staggered",
      },
    ]);

    // Finish stagger -> re-sending consumed cast-2 stays rejected as duplicate_shot!
    state = duringStagger.state;
    for (let t = 0; t < 4; t++) {
      state = stepTreeFight(state, FAR_PLAYERS, [], cfg).state;
    }
    expect(state.phase).toBe("fighting");
    const resendStaggered = stepTreeFight(state, FAR_PLAYERS, [makeShot(2)], cfg);
    expect(resendStaggered.state.health).toBe(1);
    expect(resendStaggered.state.phase).toBe("fighting");
    expect(resendStaggered.events).toEqual([
      {
        type: "shotRejected",
        id: "cast-2",
        castId: 2,
        shooter: 1,
        partner: 2,
        reason: "duplicate_shot",
      },
    ]);

    // Fresh cast-3 defeats the tree
    state = stepTreeFight(resendStaggered.state, FAR_PLAYERS, [makeShot(3)], cfg).state;
    expect(state.phase).toBe("defeated");

    // Shot during defeated -> rejected with "already_defeated"
    const duringDefeated = stepTreeFight(state, FAR_PLAYERS, [makeShot(4)], cfg);
    expect(duringDefeated.events).toContainEqual(
      expect.objectContaining({
        type: "shotRejected",
        id: "cast-4",
        reason: "already_defeated",
      }),
    );

    // Advance to rewardReady -> shot rejected with "already_defeated"
    state = duringDefeated.state;
    for (let t = 0; t < 2; t++) {
      state = stepTreeFight(state, FAR_PLAYERS, [], cfg).state;
    }
    expect(state.phase).toBe("rewardReady");
    const duringReady = stepTreeFight(state, FAR_PLAYERS, [makeShot(5)], cfg);
    expect(duringReady.events).toContainEqual(
      expect.objectContaining({
        type: "shotRejected",
        id: "cast-5",
        reason: "already_defeated",
      }),
    );

    // Take reward -> shot during rewardTaken still rejected with "already_defeated"
    state = stepTreeFight(
      duringReady.state,
      [{ slot: 1, x: 0, z: 2, dodgeTicks: 0 }],
      [],
      cfg,
    ).state;
    expect(state.phase).toBe("rewardTaken");
    const duringTaken = stepTreeFight(state, FAR_PLAYERS, [makeShot(6)], cfg);
    expect(duringTaken.events).toContainEqual(
      expect.objectContaining({
        type: "shotRejected",
        id: "cast-6",
        reason: "already_defeated",
      }),
    );
  });

  test("gives the reward only to valid player slots (1 or 2), lower slot wins ties, and ignores out-of-reach players", () => {
    const cfg = readTreeFight({
      version: 1,
      maxHealth: 1,
      damagePerShot: 1,
      staggerTicks: 10,
      defeatedTicks: 0,
      rewardXMetres: 1,
      rewardZMetres: -2,
      rewardPickupRadiusMetres: 1.5,
    });

    // Defeat with players far away -> enters rewardReady immediately (defeatedTicks = 0)
    let state = stepTreeFight(
      createTreeFight(cfg),
      [
        { slot: 1, x: 10, z: 10, dodgeTicks: 0 },
        { slot: 2, x: -10, z: -10, dodgeTicks: 0 },
      ],
      [makeShot(1)],
      cfg,
    ).state;
    expect(state.phase).toBe("rewardReady");
    expect(state.rematchAvailable).toBe(false);

    // Invalid slots (0 or 3) standing directly on the reward cannot take it
    const invalidSlotPlayers = [
      { slot: 0 as unknown as Slot, x: 1, z: -2, dodgeTicks: 0 },
      { slot: 3 as unknown as Slot, x: 1, z: -2, dodgeTicks: 0 },
    ];
    const invalidPickup = stepTreeFight(state, invalidSlotPlayers, [], cfg);
    expect(invalidPickup.state.phase).toBe("rewardReady");
    expect(invalidPickup.state.reward!.takenBy).toBeNull();
    expect(invalidPickup.events).toEqual([]);

    // Just outside pickup radius (1.51 m) -> reward stays uncollected
    const outOfReach = stepTreeFight(
      state,
      [
        { slot: 1, x: 1 + 1.51, z: -2, dodgeTicks: 0 },
        { slot: 2, x: 1, z: -2 - 1.51, dodgeTicks: 0 },
      ],
      [],
      cfg,
    );
    state = outOfReach.state;
    expect(state.phase).toBe("rewardReady");
    expect(state.reward!.takenBy).toBeNull();
    expect(state.rematchAvailable).toBe(false);
    expect(outOfReach.events).toEqual([]);

    // Both valid players arrive within radius on the exact same tick (passed in reverse order [slot 2, slot 1]) -> slot 1 wins!
    const bothArrive = stepTreeFight(
      state,
      [
        { slot: 2, x: 1, z: -2, dodgeTicks: 0 },
        { slot: 1, x: 1 + 1.5, z: -2, dodgeTicks: 0 }, // exact boundary 1.5 m
      ],
      [],
      cfg,
    );
    expect(bothArrive.state.phase).toBe("rewardTaken");
    expect(bothArrive.state.reward!.takenBy).toBe(1);
    expect(bothArrive.state.rematchAvailable).toBe(true);
    expect(bothArrive.events).toEqual([
      {
        type: "rewardTaken",
        slot: 1,
        position: { x: 1, z: -2 },
      },
      {
        type: "phase",
        phase: "rewardTaken",
        health: 0,
        maxHealth: 1,
        canAim: false,
      },
    ]);
  });

  test("resetTreeFight returns the exact initial state and allows a clean new run", () => {
    const initial = createTreeFight();
    const state = stepTreeFight(initial, FAR_PLAYERS, [makeShot(1)]).state;
    expect(state).not.toEqual(initial);

    const reset = resetTreeFight();
    expect(reset).toEqual(initial);

    // Reusing castId 1 after reset is accepted cleanly
    const freshHit = stepTreeFight(reset, FAR_PLAYERS, [makeShot(1)]);
    expect(freshHit.events).toContainEqual(
      expect.objectContaining({ type: "shotAccepted", id: "cast-1" }),
    );
  });

  test("replaying a recorded input list reproduces an identical state and event stream", () => {
    const shotsNeeded = Math.ceil(treeFight.maxHealth / treeFight.damagePerShot);
    const recorded: TreeFightTickInput[] = [];

    let liveState = createTreeFight();
    const liveEvents: TreeFightEvent[] = [];

    function pushTick(
      players: readonly Player[],
      shots: readonly TreeFightShotInput[] = [],
    ) {
      recorded.push({ players, shots });
      const res = stepTreeFight(liveState, players, shots);
      liveState = res.state;
      liveEvents.push(...res.events);
    }

    const fakeShotStart: CounterEvent = {
      type: "shotStart",
      castId: 1,
      shooter: 1,
      partner: 2,
      ticksUntilRelease: 12,
    };

    for (let s = 1; s <= shotsNeeded; s++) {
      // Send shotStart + shot + duplicate on same tick
      pushTick(FAR_PLAYERS, [fakeShotStart, makeShot(s), makeShot(s)]);
      if (s < shotsNeeded) {
        // Send a rejected shot during stagger
        pushTick(FAR_PLAYERS, [makeShot(90 + s)]);
        for (let t = 2; t <= treeFight.staggerTicks; t++) {
          pushTick(FAR_PLAYERS);
        }
      }
    }

    // Wait through defeated phase + send a post-defeat shot
    for (let t = 0; t < treeFight.defeatedTicks; t++) {
      pushTick(FAR_PLAYERS, t === 0 ? [makeShot(200)] : []);
    }

    // One out-of-reach tick, then pickup by slot 2
    pushTick(FAR_PLAYERS);
    pushTick([
      { slot: 1, x: treeFight.rewardXMetres + 10, z: treeFight.rewardZMetres, dodgeTicks: 0 },
      { slot: 2, x: treeFight.rewardXMetres, z: treeFight.rewardZMetres, dodgeTicks: 0 },
    ]);

    expect(liveState.phase).toBe("rewardTaken");
    expect(liveState.rematchAvailable).toBe(true);

    const replayed = replayTreeFight(recorded);
    expect(replayed.state).toEqual(liveState);
    expect(replayed.events).toEqual(liveEvents);
  });

  test("does not mutate frozen state, players, or shots inputs", () => {
    const initial = createTreeFight();
    const frozenState = Object.freeze({
      ...initial,
      consumedShotIds: Object.freeze([...initial.consumedShotIds]),
    });
    const p1 = Object.freeze({ slot: 1 as const, x: 0, z: 3, dodgeTicks: 0 });
    const p2 = Object.freeze({ slot: 2 as const, x: 0, z: -3, dodgeTicks: 0 });
    const frozenPlayers = Object.freeze([p1, p2]);
    const shot = Object.freeze(makeShot(1));
    const frozenShots = Object.freeze([shot]);

    const res = stepTreeFight(frozenState, frozenPlayers, frozenShots);
    expect(res.state).not.toBe(frozenState);
    expect(frozenState.health).toBe(treeFight.maxHealth);
    expect(frozenState.phase).toBe("fighting");
    expect(frozenState.consumedShotIds).toEqual([]);
  });

  test("alternate validated balance profile changes shots-to-defeat, stagger, reward location, and pickup radius without code changes", () => {
    const altConfig = readTreeFight({
      version: 1,
      maxHealth: 4,
      damagePerShot: 2, // 2-shot defeat instead of default 3-shot
      staggerTicks: 6,
      defeatedTicks: 4,
      rewardXMetres: -5,
      rewardZMetres: 6,
      rewardPickupRadiusMetres: 0.75,
    });

    let state = createTreeFight(altConfig);
    expect(state.health).toBe(4);

    // Shot 1: 4 -> 2, staggered for 6 ticks
    state = stepTreeFight(state, FAR_PLAYERS, [makeShot(1)], altConfig).state;
    expect(state.health).toBe(2);
    expect(state.phase).toBe("staggered");
    expect(state.phaseTicksRemaining).toBe(6);

    for (let t = 0; t < 6; t++) {
      state = stepTreeFight(state, FAR_PLAYERS, [], altConfig).state;
    }
    expect(state.phase).toBe("fighting");

    // Shot 2: 2 -> 0 (defeated in 2 shots!), reward placed at (-5, 6) with radius 0.75 m
    state = stepTreeFight(state, FAR_PLAYERS, [makeShot(2)], altConfig).state;
    expect(state.health).toBe(0);
    expect(state.phase).toBe("defeated");
    expect(state.reward).toEqual({
      position: { x: -5, z: 6 },
      pickupRadiusMetres: 0.75,
      takenBy: null,
    });

    for (let t = 0; t < 4; t++) {
      state = stepTreeFight(state, FAR_PLAYERS, [], altConfig).state;
    }
    expect(state.phase).toBe("rewardReady");

    // 1.0 m from (-5, 6) is inside default 1.25 m radius, but OUTSIDE alt 0.75 m radius
    state = stepTreeFight(
      state,
      [{ slot: 1, x: -4, z: 6, dodgeTicks: 0 }],
      [],
      altConfig,
    ).state;
    expect(state.phase).toBe("rewardReady");

    // 0.5 m from (-5, 6) collects the reward
    state = stepTreeFight(
      state,
      [{ slot: 2, x: -4.5, z: 6, dodgeTicks: 0 }],
      [],
      altConfig,
    ).state;
    expect(state.phase).toBe("rewardTaken");
    expect(state.reward!.takenBy).toBe(2);
    expect(state.rematchAvailable).toBe(true);
  });
});

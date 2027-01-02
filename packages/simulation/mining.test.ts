import { describe, expect, test } from "bun:test";
import { mining, readMining } from "@logans-world/content";
import { Stone } from "../../apps/web/voxel/field";
import { resolveCarvePoint } from "./src/carvePoint";
import {
  buildMiningBreakableConfig,
  createMining,
  replayMining,
  resetMining,
  stepMining,
  type MiningConfig,
  type MiningEvent,
  type MiningPlayerInput,
  type MiningPropSpec,
  type MiningState,
  type MiningTickInput,
} from "./src/mining";
import type { PropStrikeSegment } from "./src/propContacts";

// Room layout: ore cube centered at (0, 0.806, -1.2), pillar centered at (2.8, 0.806, -4.0), stone at (-2, 0.806, -1.2)
const ROOM_PROPS: readonly MiningPropSpec[] = [
  { propId: "ore-1", material: "ore", minMm: { x: -256, y: 550, z: -1456 } },
  { propId: "pillar-1", material: "pillar", minMm: { x: 2544, y: 550, z: -4256 } },
  { propId: "stone-1", material: "stone", minMm: { x: -2256, y: 550, z: -1456 } },
];

function minerAt(
  slot: 1 | 2,
  x: number,
  z: number,
  facingX: number,
  facingZ: number,
  overrides?: Partial<MiningPlayerInput>,
): MiningPlayerInput {
  return {
    slot,
    x,
    z,
    facingX,
    facingZ,
    hasPickaxe: true,
    ...overrides,
  };
}

/**
 * Runs one full swing cycle (press on tick 0, strike on windupTicks, recover through totalTicks).
 */
function runFullSwing(
  initial: MiningState,
  props: readonly MiningPropSpec[],
  players: readonly MiningPlayerInput[],
  config: MiningConfig = mining,
) {
  const totalTicks =
    config.windupTicks + config.strikeTicks + config.recoverTicks;
  let state = initial;
  const events: MiningEvent[] = [];
  let strikeTickEvents: readonly MiningEvent[] = [];

  for (let tick = 0; tick <= totalTicks; tick++) {
    const tickPlayers = players.map((p) => ({
      ...p,
      swingPressed: tick === 0 ? p.swingPressed : false,
    }));
    const step = stepMining(state, props, tickPlayers, [], config);
    state = step.state;
    events.push(...step.events);
    if (tick === config.windupTicks) {
      strikeTickEvents = step.events;
    }
  }

  return { state, events, strikeTickEvents };
}

describe("mining.json content validation", () => {
  test("loads and freezes packages/content/data/mining.json with valid breakable materials", () => {
    expect(Object.isFrozen(mining)).toBe(true);
    expect(mining.version).toBe(1);
    expect(mining.windupTicks).toBeGreaterThanOrEqual(1);
    expect(mining.strikeTicks).toBeGreaterThanOrEqual(1);
    expect(mining.recoverTicks).toBeGreaterThanOrEqual(1);

    const bConfig = buildMiningBreakableConfig(mining);
    expect(Object.hasOwn(bConfig.materials, "ore")).toBe(true);
    expect(Object.hasOwn(bConfig.materials, "pillar")).toBe(true);
    expect(Object.hasOwn(bConfig.materials, "stone")).toBe(true);
    expect(bConfig.materials.ore.cutRadiusMm).toBe(mining.oreCutRadiusMm);
    expect(bConfig.materials.pillar.cutRadiusMm).toBe(mining.pillarCutRadiusMm);
  });

  test("rejects invalid mining balance records", () => {
    const invalidInputs: unknown[] = [
      null,
      {},
      [],
      { ...mining, version: 2 },
      { ...mining, extra: 1 },
      { ...mining, windupTicks: 0 },
      { ...mining, strikeTicks: 0 },
      { ...mining, recoverTicks: 0 },
      { ...mining, windupTicks: 3600 },
      { ...mining, reachMetres: 0 },
      { ...mining, reachMetres: 21 },
      { ...mining, strikeHeightMetres: -0.1 },
      { ...mining, pickaxeCutRadiusMm: 0 },
      { ...mining, pickaxeCutRadiusMm: 81 },
      { ...mining, pickaxeCutRadiusMm: 96 },
      { ...mining, oreCutRadiusMm: 81 },
      { ...mining, pillarCutRadiusMm: 81 },
      { ...mining, thrownCutRadiusMm: 0 },
      { ...mining, thrownCutRadiusMm: 49 },
      { ...mining, aimHelpReachMetres: -0.1 },
      { ...mining, aimHelpReachMetres: 21 },
      { ...mining, aimHelpArcDegrees: -1 },
      { ...mining, aimHelpArcDegrees: 361 },
      { ...mining, rootTicksAfterPress: -1 },
      {
        ...mining,
        rootTicksAfterPress:
          mining.windupTicks + mining.strikeTicks + mining.recoverTicks + 1,
      },
      { ...mining, oreSizeMm: 4097 },
      { ...mining, pillarSizeMm: 0 },
      { ...mining, oreIntegrityLossPerHit: mining.oreMaxIntegrity + 1 },
      { ...mining, pillarIntegrityLossPerHit: mining.pillarMaxIntegrity + 1 },
      { ...mining, goldPerOreCut: 0 },
      { ...mining, oreBreakBonusGold: -1 },
      { ...mining, pillarCoverRadiusMetres: 0 },
      { ...mining, pillarCoverHeightMetres: 0 },
    ];

    for (const invalid of invalidInputs) {
      expect(() => readMining(invalid)).toThrow();
    }
  });
});

describe("createMining, stepMining, resetMining, and replayMining", () => {
  test("executes swing timing (windup -> strike on windupTicks -> recover -> idle), enforces one swing at a time, and deduplicates swingId", () => {
    const p1FacingOre = minerAt(1, 0, -0.3, 0, -1, {
      swingPressed: true,
      swingId: "swing-1",
    });
    let state = createMining(ROOM_PROPS);

    // Tick 0: press starts windup
    const tick0 = stepMining(state, ROOM_PROPS, [p1FacingOre]);
    state = tick0.state;
    expect(state.swings[0].phase).toBe("windup");
    expect(state.swings[0].age).toBe(0);
    expect(state.swings[0].aimTargetPropId).toBe("ore-1");
    expect(tick0.events).toEqual([
      {
        type: "swingStarted",
        slot: 1,
        swingId: "swing-1",
        aimTargetPropId: "ore-1",
      },
    ]);

    // Tick 1 with another press while swinging -> rejected as already_swinging
    const busyPress = stepMining(state, ROOM_PROPS, [
      minerAt(1, 0, -0.3, 0, -1, { swingPressed: true, swingId: "swing-busy" }),
    ]);
    state = busyPress.state;
    expect(busyPress.events).toEqual([
      {
        type: "swingRejected",
        slot: 1,
        swingId: "swing-busy",
        reason: "already_swinging",
      },
    ]);

    // Advance through remaining windup ticks (2..windupTicks - 1): no strike yet
    for (let age = 2; age < mining.windupTicks; age++) {
      const step = stepMining(state, ROOM_PROPS, [minerAt(1, 0, -0.3, 0, -1)]);
      state = step.state;
      expect(state.swings[0].phase).toBe("windup");
      expect(state.swings[0].age).toBe(age);
      expect(step.contacts).toEqual([]);
      expect(step.events).toEqual([]);
    }

    // Exact strike tick (age === windupTicks, 18 under default data): hits ore via real stepPropContacts!
    const strikeStep = stepMining(state, ROOM_PROPS, [minerAt(1, 0, -0.3, 0, -1)]);
    state = strikeStep.state;
    expect(state.swings[0].phase).toBe("strike");
    expect(state.swings[0].age).toBe(mining.windupTicks);
    expect(strikeStep.contacts).toHaveLength(1);
    expect(strikeStep.contacts[0].propId).toBe("ore-1");
    expect(strikeStep.contacts[0].attackId).toBe("swing-1");
    expect(strikeStep.events).toContainEqual(
      expect.objectContaining({
        type: "carve",
        propId: "ore-1",
        hitId: "swing-1",
        material: "ore",
        cutRadiusMm: mining.pickaxeCutRadiusMm,
      }),
    );
    expect(strikeStep.events).toContainEqual(
      expect.objectContaining({
        type: "goldGained",
        slot: 1,
        amount: mining.goldPerOreCut,
        reason: "ore_cut",
        propId: "ore-1",
        hitId: "swing-1",
        playerGold: mining.goldPerOreCut,
        partyGold: mining.goldPerOreCut,
      }),
    );

    // Advance through remaining strike/recover ticks until back to idle
    const remainingTicks = mining.strikeTicks + mining.recoverTicks;
    for (let i = 1; i < remainingTicks; i++) {
      const step = stepMining(state, ROOM_PROPS, [minerAt(1, 0, -0.3, 0, -1)]);
      state = step.state;
      expect(state.swings[0].phase).toBe(
        i < mining.strikeTicks ? "strike" : "recover",
      );
    }
    const backIdle = stepMining(state, ROOM_PROPS, [minerAt(1, 0, -0.3, 0, -1)]);
    state = backIdle.state;
    expect(state.swings[0].phase).toBe("idle");

    // Reusing the same swingId "swing-1" is rejected as duplicate_swing
    const dup = stepMining(state, ROOM_PROPS, [
      minerAt(1, 0, -0.3, 0, -1, { swingPressed: true, swingId: "swing-1" }),
    ]);
    expect(dup.state.swings[0].phase).toBe("idle");
    expect(dup.events).toEqual([
      {
        type: "swingRejected",
        slot: 1,
        swingId: "swing-1",
        reason: "duplicate_swing",
      },
    ]);

    // Swinging without pickaxe is rejected as no_pickaxe
    const noPick = stepMining(state, ROOM_PROPS, [
      minerAt(2, 0, -0.3, 0, -1, {
        hasPickaxe: false,
        swingPressed: true,
        swingId: "no-pick-1",
      }),
    ]);
    expect(noPick.events).toEqual([
      {
        type: "swingRejected",
        slot: 2,
        swingId: "no-pick-1",
        reason: "no_pickaxe",
      },
    ]);
  });

  test("cancels swing on dodge or hit before the strike tick, and does not undo a strike after the strike tick", () => {
    // 1. Cancel via dodge on tick windupTicks - 1 (last windup tick before strike) -> no strike, no gold
    let dodgeState = createMining(ROOM_PROPS);
    dodgeState = stepMining(dodgeState, ROOM_PROPS, [
      minerAt(1, 0, -0.3, 0, -1, { swingPressed: true, swingId: "cancel-dodge" }),
    ]).state;
    for (let age = 1; age < mining.windupTicks - 1; age++) {
      dodgeState = stepMining(dodgeState, ROOM_PROPS, [
        minerAt(1, 0, -0.3, 0, -1),
      ]).state;
    }
    const dodgeCancel = stepMining(dodgeState, ROOM_PROPS, [
      minerAt(1, 0, -0.3, 0, -1, { dodging: true }),
    ]);
    expect(dodgeCancel.state.swings[0].phase).toBe("idle");
    expect(dodgeCancel.state.partyGold).toBe(0);
    expect(dodgeCancel.events).toEqual([
      {
        type: "swingCancelled",
        slot: 1,
        swingId: "cancel-dodge",
        reason: "dodge",
        age: mining.windupTicks - 1,
      },
    ]);

    // 2. Cancel via hit mid-windup -> cancelled, no strike on windupTicks
    let hitState = createMining(ROOM_PROPS);
    hitState = stepMining(hitState, ROOM_PROPS, [
      minerAt(2, 0, -0.3, 0, -1, { swingPressed: true, swingId: "cancel-hit" }),
    ]).state;
    const hitCancel = stepMining(hitState, ROOM_PROPS, [
      minerAt(2, 0, -0.3, 0, -1, { hit: true }),
    ]);
    expect(hitCancel.state.swings[1].phase).toBe("idle");
    expect(hitCancel.events).toEqual([
      {
        type: "swingCancelled",
        slot: 2,
        swingId: "cancel-hit",
        reason: "hit",
        age: 1,
      },
    ]);

    // 3. Hit/dodge AFTER the strike tick (during recover) does NOT undo the strike or cancel
    let afterState = createMining(ROOM_PROPS);
    afterState = stepMining(afterState, ROOM_PROPS, [
      minerAt(1, 0, -0.3, 0, -1, { swingPressed: true, swingId: "after-strike" }),
    ]).state;
    for (let age = 1; age <= mining.windupTicks; age++) {
      afterState = stepMining(afterState, ROOM_PROPS, [
        minerAt(1, 0, -0.3, 0, -1),
      ]).state;
    }
    expect(afterState.partyGold).toBe(mining.goldPerOreCut);
    const recoverWithHit = stepMining(afterState, ROOM_PROPS, [
      minerAt(1, 0, -0.3, 0, -1, { hit: true, dodging: true }),
    ]);
    expect(recoverWithHit.events.filter((e) => e.type === "swingCancelled")).toEqual([]);
    expect(recoverWithHit.state.partyGold).toBe(mining.goldPerOreCut);
  });

  test("handles a swing miss cleanly and blocks thrown shots on ore while allowing thrown shots on non-ore materials", () => {
    // Swing facing +Z (away from ore at z = -1.2) -> miss
    const missRun = runFullSwing(createMining(ROOM_PROPS), ROOM_PROPS, [
      minerAt(1, 0, -0.3, 0, 1, { swingPressed: true, swingId: "miss-1" }),
    ]);
    expect(missRun.strikeTickEvents).toEqual([
      expect.objectContaining({
        type: "swingStruck",
        slot: 1,
        swingId: "miss-1",
        hitPropId: null,
      }),
    ]);
    expect(missRun.state.partyGold).toBe(0);
    expect(missRun.state.breakables.props[0].integrity).toBe(
      mining.oreMaxIntegrity,
    );

    // Thrown shot aimed straight through ore-1 -> blocked (ore_requires_pickaxe), ore intact, 0 gold
    const oreShot: PropStrikeSegment = {
      attackId: "thrown-ore-1",
      slot: 1,
      startMm: { x: 0, y: 800, z: 0 },
      endMm: { x: 0, y: 800, z: -2000 },
    };
    // Thrown shot aimed straight through stone-1 -> accepted and damages stone!
    const stoneShot: PropStrikeSegment = {
      attackId: "thrown-stone-1",
      slot: 2,
      startMm: { x: -2000, y: 800, z: 0 },
      endMm: { x: -2000, y: 800, z: -2000 },
    };

    const shotStep = stepMining(
      createMining(ROOM_PROPS),
      ROOM_PROPS,
      [],
      [oreShot, stoneShot],
    );
    expect(shotStep.events).toContainEqual({
      type: "shotBlocked",
      attackId: "thrown-ore-1",
      slot: 1,
      propId: "ore-1",
      material: "ore",
      reason: "ore_requires_pickaxe",
    });
    expect(shotStep.events).toContainEqual(
      expect.objectContaining({
        type: "carve",
        propId: "stone-1",
        hitId: "thrown-stone-1",
        material: "stone",
      }),
    );
    expect(
      shotStep.state.breakables.props.find((p) => p.propId === "ore-1")!
        .integrity,
    ).toBe(mining.oreMaxIntegrity);
    expect(
      shotStep.state.breakables.props.find((p) => p.propId === "stone-1")!
        .integrity,
    ).toBeLessThan(100);
    expect(shotStep.state.partyGold).toBe(0);

    // Pickaxe ALSO damages stone-1 (damages every material)
    const pickStone = runFullSwing(createMining(ROOM_PROPS), ROOM_PROPS, [
      minerAt(1, -2, -0.3, 0, -1, { swingPressed: true, swingId: "pick-stone" }),
    ]);
    expect(pickStone.strikeTickEvents).toContainEqual(
      expect.objectContaining({
        type: "carve",
        propId: "stone-1",
        hitId: "pick-stone",
        material: "stone",
      }),
    );
  });

  test("tracks per-player and party gold when two players mine the same ore cube on the same tick and awards break bonus once", () => {
    // 2-hit ore config so both players striking on the same tick break the cube together
    const cfg = readMining({
      ...mining,
      windupTicks: 4,
      strikeTicks: 1,
      recoverTicks: 3,
      rootTicksAfterPress: 5,
      oreMaxIntegrity: 50,
      oreIntegrityLossPerHit: 25,
      goldPerOreCut: 10,
      oreBreakBonusGold: 25,
    });

    const p1 = minerAt(1, 0, -0.3, 0, -1, {
      swingPressed: true,
      swingId: "cut-a",
    });
    const p2 = minerAt(2, 0, -2.1, 0, 1, {
      swingPressed: true,
      swingId: "cut-b",
    });

    const run = runFullSwing(createMining(ROOM_PROPS, cfg), ROOM_PROPS, [p2, p1], cfg);

    // cut-a (slot 1) cuts 50 -> 25 (+10 gold), cut-b (slot 2) cuts 25 -> 0 (+10 gold + 25 bonus = 35 gold)
    expect(run.state.goldBySlot).toEqual({ 1: 10, 2: 35 });
    expect(run.state.partyGold).toBe(45);
    expect(
      run.state.breakables.props.find((p) => p.propId === "ore-1")!.broken,
    ).toBe(true);

    const bonusEvents = run.events.filter(
      (e) => e.type === "goldGained" && e.reason === "ore_break_bonus",
    );
    expect(bonusEvents).toHaveLength(1);
    expect(bonusEvents[0]).toEqual(
      expect.objectContaining({
        type: "goldGained",
        slot: 2,
        amount: 25,
        reason: "ore_break_bonus",
        propId: "ore-1",
        hitId: "cut-b",
      }),
    );

    // Swinging again at the already-broken ore cube awards zero gold and no second bonus
    const postBreak = runFullSwing(
      run.state,
      ROOM_PROPS,
      [minerAt(1, 0, -0.3, 0, -1, { swingPressed: true, swingId: "after-break" })],
      cfg,
    );
    expect(postBreak.state.partyGold).toBe(45);
    expect(postBreak.events.filter((e) => e.type === "goldGained")).toEqual([]);
  });

  test("collapses a pillar once and publishes its low cover record (centre, radius, height)", () => {
    const hitsToBreakPillar = Math.ceil(
      mining.pillarMaxIntegrity / mining.pillarIntegrityLossPerHit,
    );
    let state = createMining(ROOM_PROPS);
    const allEvents: MiningEvent[] = [];

    // Stand at (2.8, -3.1) facing -Z toward pillar-1 at minMm (2544, 550, -4256), size 512 mm -> centre (2.8, -4.0)
    for (let i = 1; i <= hitsToBreakPillar + 1; i++) {
      const run = runFullSwing(state, ROOM_PROPS, [
        minerAt(1, 2.8, -3.1, 0, -1, {
          swingPressed: true,
          swingId: `pillar-hit-${i}`,
        }),
      ]);
      state = run.state;
      allEvents.push(...run.events);
    }

    const collapsed = allEvents.filter((e) => e.type === "collapsed");
    expect(collapsed).toHaveLength(1);
    expect(collapsed[0]).toEqual({
      type: "collapsed",
      propId: "pillar-1",
      hitId: `pillar-hit-${hitsToBreakPillar}`,
      cover: {
        propId: "pillar-1",
        centre: {
          x: (2544 + mining.pillarSizeMm / 2) / 1000,
          z: (-4256 + mining.pillarSizeMm / 2) / 1000,
        },
        radius: mining.pillarCoverRadiusMetres,
        height: mining.pillarCoverHeightMetres,
      },
    });
    expect(state.covers).toEqual([collapsed[0].cover]);
    expect(state.partyGold).toBe(0);
  });

  test("resetMining returns exact initial state, replayMining reproduces identical state, and frozen inputs are never mutated", () => {
    const initial = createMining(ROOM_PROPS);
    const recorded: MiningTickInput[] = [];
    let liveState = initial;
    const liveEvents: MiningEvent[] = [];

    const totalTicks =
      mining.windupTicks + mining.strikeTicks + mining.recoverTicks;

    // Record a full swing on ore + a blocked thrown shot + a cancelled swing
    for (let tick = 0; tick <= totalTicks; tick++) {
      const players: readonly MiningPlayerInput[] = [
        minerAt(1, 0, -0.3, 0, -1, {
          swingPressed: tick === 0,
          swingId: tick === 0 ? "rec-1" : undefined,
        }),
        minerAt(2, 2.8, -3.1, 0, -1, {
          swingPressed: tick === 0,
          swingId: tick === 0 ? "rec-cancel" : undefined,
          dodging: tick === 1,
        }),
      ];
      const thrown: readonly PropStrikeSegment[] =
        tick === 2
          ? [
              {
                attackId: "rec-shot",
                slot: 2,
                startMm: { x: 0, y: 800, z: 0 },
                endMm: { x: 0, y: 800, z: -2000 },
              },
            ]
          : [];

      recorded.push({ players, thrownShots: thrown });
      const step = stepMining(liveState, ROOM_PROPS, players, thrown);
      liveState = step.state;
      liveEvents.push(...step.events);
    }

    // Replay equivalence
    const replayed = replayMining(ROOM_PROPS, recorded);
    expect(replayed.state).toEqual(liveState);
    expect(replayed.events).toEqual(liveEvents);

    // Reset returns exact initial state
    expect(resetMining(ROOM_PROPS)).toEqual(initial);

    // Immutability check on frozen inputs
    const frozenState = Object.freeze({
      ...initial,
      swings: Object.freeze(initial.swings.map((s) => Object.freeze({ ...s }))),
      goldBySlot: Object.freeze({ ...initial.goldBySlot }),
      covers: Object.freeze([...initial.covers]),
      seenSwingIds: Object.freeze([...initial.seenSwingIds]),
    });
    const frozenPlayers = Object.freeze([
      Object.freeze(
        minerAt(1, 0, -0.3, 0, -1, { swingPressed: true, swingId: "frozen-1" }),
      ),
    ]);
    const step = stepMining(frozenState, ROOM_PROPS, frozenPlayers);
    expect(step.state).not.toBe(frozenState);
    expect(frozenState.swings[0].phase).toBe("idle");
    expect(frozenState.seenSwingIds).toEqual([]);
  });

  test("honors an alternate validated balance profile without code changes", () => {
    const altConfig = readMining({
      version: 1,
      windupTicks: 6,
      strikeTicks: 1,
      recoverTicks: 5,
      reachMetres: 2.0,
      strikeHeightMetres: 0.75,
      pickaxeCutRadiusMm: 20,
      thrownCutRadiusMm: 20,
      aimHelpReachMetres: 2.0,
      aimHelpArcDegrees: 54,
      rootTicksAfterPress: 7,
      oreSizeMm: 512,
      oreCutRadiusMm: 20,
      oreMaxIntegrity: 50,
      oreIntegrityLossPerHit: 50, // 1-hit ore break
      goldPerOreCut: 15,
      oreBreakBonusGold: 40,
      pillarSizeMm: 512,
      pillarCutRadiusMm: 20,
      pillarMaxIntegrity: 50,
      pillarIntegrityLossPerHit: 50, // 1-hit pillar collapse
      pillarCoverRadiusMetres: 1.3,
      pillarCoverHeightMetres: 1.2,
    });

    // Player stands 1.7 m from ore-1 (out of default 1.45 m reach, inside alt 2.0 m reach!)
    const oreRun = runFullSwing(
      createMining(ROOM_PROPS, altConfig),
      ROOM_PROPS,
      [minerAt(1, 0, 0.5, 0, -1, { swingPressed: true, swingId: "alt-ore" })],
      altConfig,
    );
    expect(oreRun.state.goldBySlot[1]).toBe(55); // 15 cut + 40 bonus
    expect(oreRun.state.partyGold).toBe(55);
    expect(
      oreRun.state.breakables.props.find((p) => p.propId === "ore-1")!.broken,
    ).toBe(true);

    // 1-hit pillar collapse with alt cover dimensions (radius 1.3, height 1.2)
    const pillarRun = runFullSwing(
      oreRun.state,
      ROOM_PROPS,
      [
        minerAt(2, 2.8, -2.5, 0, -1, {
          swingPressed: true,
          swingId: "alt-pillar",
        }),
      ],
      altConfig,
    );
    expect(pillarRun.state.covers).toEqual([
      {
        propId: "pillar-1",
        centre: { x: 2.8, z: -4 },
        radius: 1.3,
        height: 1.2,
      },
    ]);
  });

  test("each of the four pickaxe hits carves a visible ~150 mm hole along the swing path and breaks on hit 4", () => {
    const stone = new Stone();
    const oreProps: readonly MiningPropSpec[] = [
      { propId: "ore-1", material: "ore", minMm: { x: -256, y: 550, z: -1456 } },
    ];
    const sizeMm = {
      x: mining.oreSizeMm,
      y: mining.oreSizeMm,
      z: mining.oreSizeMm,
    };

    let state = createMining(oreProps);
    const hitVolumesMm3: number[] = [];
    const hitDepthsMm: number[] = [];

    for (let hit = 1; hit <= 4; hit++) {
      const prevRemoved = stone.removed;
      const run = runFullSwing(state, oreProps, [
        minerAt(1, 0, -0.3, 0, -1, {
          swingPressed: true,
          swingId: `vol-hit-${hit}`,
        }),
      ]);
      state = run.state;

      const struck = run.strikeTickEvents.find((e) => e.type === "swingStruck");
      const carve = run.strikeTickEvents.find((e) => e.type === "carve");
      expect(struck?.type).toBe("swingStruck");
      expect(carve?.type).toBe("carve");
      if (struck?.type !== "swingStruck" || carve?.type !== "carve") {
        throw new Error("Expected swingStruck and carve on strike tick");
      }

      expect(carve.cutRadiusMm).toBe(mining.pickaxeCutRadiusMm);
      expect(carve.cutRadiusMm * 2).toBe(150);

      const cell = resolveCarvePoint(
        carve.pointMm,
        {
          x: struck.segment.endMm.x - struck.segment.startMm.x,
          y: struck.segment.endMm.y - struck.segment.startMm.y,
          z: struck.segment.endMm.z - struck.segment.startMm.z,
        },
        sizeMm,
        (x, y, z) => stone.solid(x, y, z),
      );
      expect(cell).not.toBeNull();
      stone.cut(cell!.x, cell!.y, cell!.z, carve.cutRadiusMm);

      const deltaRemoved = stone.removed - prevRemoved;
      hitVolumesMm3.push(deltaRemoved);
      hitDepthsMm.push(cell!.z);
    }

    // Hit 1 cuts a hemisphere of radius 75 mm (~883,573 mm³), hits 2-4 cut deeper along the swing path.
    expect(hitVolumesMm3[0]).toBeGreaterThan(800_000);
    for (let i = 1; i < 4; i++) {
      expect(hitVolumesMm3[i]).toBeGreaterThan(800_000);
      expect(hitDepthsMm[i]).toBeLessThan(hitDepthsMm[i - 1]);
    }
    expect(state.breakables.props[0].broken).toBe(true);
  });

  test("aim help turns a 60 cm off-centre strike inside the arc onto the prop, publishes target on wind-up, and misses outside the arc", () => {
    const pillarOnly: readonly MiningPropSpec[] = [
      { propId: "pillar-a", material: "pillar", minMm: { x: -256, y: 550, z: -1456 } },
    ];

    // 60 cm off-centre (x = 0.60, z = 0.0) facing straight -Z (0, -1):
    // without aim help x = 0.60 misses [-0.256, +0.256] by 34.4 cm; nearest point is (0.256, -0.944) at 20.0 deg (inside 54 deg arc).
    let state = createMining(pillarOnly);
    const press = stepMining(state, pillarOnly, [
      minerAt(1, 0.6, 0, 0, -1, {
        swingPressed: true,
        swingId: "aim-in-arc",
      }),
    ]);
    state = press.state;
    expect(state.swings[0].aimTargetPropId).toBe("pillar-a");
    expect(press.events).toContainEqual({
      type: "swingStarted",
      slot: 1,
      swingId: "aim-in-arc",
      aimTargetPropId: "pillar-a",
    });

    let struckEvent: MiningEvent | undefined;
    let carveEvent: MiningEvent | undefined;
    for (let tick = 1; tick <= mining.windupTicks; tick++) {
      const step = stepMining(state, pillarOnly, [
        minerAt(1, 0.6, 0, 0, -1),
      ]);
      state = step.state;
      if (tick === mining.windupTicks) {
        struckEvent = step.events.find((e) => e.type === "swingStruck");
        carveEvent = step.events.find((e) => e.type === "carve");
      }
    }

    expect(struckEvent?.type).toBe("swingStruck");
    if (struckEvent?.type === "swingStruck") {
      expect(struckEvent.hitPropId).toBe("pillar-a");
      // Returned segment is already turned inward toward the prop (-X from startMm.x = 600)
      expect(struckEvent.segment.endMm.x).toBeLessThan(struckEvent.segment.startMm.x);
    }
    expect(carveEvent).toEqual(
      expect.objectContaining({ type: "carve", propId: "pillar-a", hitId: "aim-in-arc" }),
    );

    // Outside the 54 deg arc: facing (+0.65, -0.76) is ~40.5 deg away from -Z (> 27 deg half-arc) -> misses!
    const outsideRun = runFullSwing(createMining(pillarOnly), pillarOnly, [
      minerAt(1, 0.6, 0, 0.65, -0.76, {
        swingPressed: true,
        swingId: "aim-out-arc",
      }),
    ]);
    expect(outsideRun.events).toContainEqual({
      type: "swingStarted",
      slot: 1,
      swingId: "aim-out-arc",
      aimTargetPropId: null,
    });
    expect(outsideRun.strikeTickEvents).toContainEqual(
      expect.objectContaining({
        type: "swingStruck",
        swingId: "aim-out-arc",
        hitPropId: null,
      }),
    );
    expect(outsideRun.strikeTickEvents.filter((e) => e.type === "carve")).toEqual([]);
  });

  test("with two props in the arc, aim help picks the nearer prop and breaks ties by lower propId", () => {
    // Nearer wins: pillar-b is closer (z min = -1.256) than pillar-a (z min = -1.656)
    const nearerProps: readonly MiningPropSpec[] = [
      { propId: "pillar-a", material: "pillar", minMm: { x: -756, y: 550, z: -1656 } },
      { propId: "pillar-b", material: "pillar", minMm: { x: 244, y: 550, z: -1256 } },
    ];
    const nearRun = runFullSwing(createMining(nearerProps), nearerProps, [
      minerAt(1, 0, 0, 0, -1, { swingPressed: true, swingId: "aim-near" }),
    ]);
    expect(nearRun.events).toContainEqual(
      expect.objectContaining({ type: "swingStarted", aimTargetPropId: "pillar-b" }),
    );
    expect(nearRun.strikeTickEvents).toContainEqual(
      expect.objectContaining({ type: "swingStruck", hitPropId: "pillar-b" }),
    );

    // Exact distance tie: pillar-b listed first, symmetric about x = 0 -> lower propId ("pillar-a") wins!
    const tieProps: readonly MiningPropSpec[] = [
      { propId: "pillar-b", material: "pillar", minMm: { x: 244, y: 550, z: -1456 } },
      { propId: "pillar-a", material: "pillar", minMm: { x: -756, y: 550, z: -1456 } },
    ];
    const tieRun = runFullSwing(createMining(tieProps), tieProps, [
      minerAt(1, 0, 0, 0, -1, { swingPressed: true, swingId: "aim-tie" }),
    ]);
    expect(tieRun.events).toContainEqual(
      expect.objectContaining({ type: "swingStarted", aimTargetPropId: "pillar-a" }),
    );
    expect(tieRun.strikeTickEvents).toContainEqual(
      expect.objectContaining({ type: "swingStruck", hitPropId: "pillar-a" }),
    );
  });

  test("roots the hero from press through strike tick, frees movement after strike, and dodge cancel frees immediately", () => {
    let state = createMining(ROOM_PROPS);
    const totalTicks =
      mining.windupTicks + mining.strikeTicks + mining.recoverTicks;

    for (let tick = 0; tick <= totalTicks; tick++) {
      const step = stepMining(state, ROOM_PROPS, [
        minerAt(1, 0, -0.3, 0, -1, {
          moveX: 1,
          moveZ: 0,
          swingPressed: tick === 0,
          swingId: "root-swing",
        }),
      ]);
      state = step.state;
      const shouldBeRooted = tick < mining.rootTicksAfterPress;
      expect(state.swings[0].rooted).toBe(shouldBeRooted);
      expect(step.rootedBySlot[1]).toBe(shouldBeRooted);
      expect(step.movementIgnoredBySlot[1]).toBe(shouldBeRooted);
      expect(step.rootedBySlot[2]).toBe(false);
      expect(step.movementIgnoredBySlot[2]).toBe(false);
    }

    // Dodge before strike cancels swing and immediately releases root
    let dodgeState = createMining(ROOM_PROPS);
    const press = stepMining(dodgeState, ROOM_PROPS, [
      minerAt(1, 0, -0.3, 0, -1, {
        moveX: 1,
        swingPressed: true,
        swingId: "root-dodge",
      }),
    ]);
    dodgeState = press.state;
    expect(press.rootedBySlot[1]).toBe(true);
    expect(press.movementIgnoredBySlot[1]).toBe(true);

    const cancel = stepMining(dodgeState, ROOM_PROPS, [
      minerAt(1, 0, -0.3, 0, -1, {
        moveX: 1,
        dodging: true,
      }),
    ]);
    expect(cancel.state.swings[0].phase).toBe("idle");
    expect(cancel.state.swings[0].rooted).toBe(false);
    expect(cancel.rootedBySlot[1]).toBe(false);
    expect(cancel.movementIgnoredBySlot[1]).toBe(false);
    expect(cancel.events).toContainEqual(
      expect.objectContaining({
        type: "swingCancelled",
        slot: 1,
        swingId: "root-dodge",
        reason: "dodge",
      }),
    );
  });

  test("an alternate validated data profile turns aim help off", () => {
    const noAimConfig = readMining({
      ...mining,
      aimHelpArcDegrees: 0,
    });
    const pillarOnly: readonly MiningPropSpec[] = [
      { propId: "pillar-a", material: "pillar", minMm: { x: -256, y: 550, z: -1456 } },
    ];
    const run = runFullSwing(
      createMining(pillarOnly, noAimConfig),
      pillarOnly,
      [
        minerAt(1, 0.6, 0, 0, -1, {
          swingPressed: true,
          swingId: "no-aim-1",
        }),
      ],
      noAimConfig,
    );
    expect(run.events).toContainEqual({
      type: "swingStarted",
      slot: 1,
      swingId: "no-aim-1",
      aimTargetPropId: null,
    });
    expect(run.strikeTickEvents).toContainEqual(
      expect.objectContaining({
        type: "swingStruck",
        swingId: "no-aim-1",
        hitPropId: null,
      }),
    );
    expect(run.strikeTickEvents.filter((e) => e.type === "carve")).toEqual([]);
  });

  test("thrown shots use their own small thrownCutRadiusMm (28 mm), not pickaxeCutRadiusMm (75 mm)", () => {
    const pillarOnly: readonly MiningPropSpec[] = [
      { propId: "pillar-1", material: "pillar", minMm: { x: -256, y: 550, z: -1456 } },
    ];
    const shot: PropStrikeSegment = {
      attackId: "ball-1",
      slot: 1,
      startMm: { x: 0, y: 750, z: 0 },
      endMm: { x: 0, y: 750, z: -1500 },
    };
    const res = stepMining(createMining(pillarOnly), pillarOnly, [], [shot]);
    const carve = res.events.find((e) => e.type === "carve");
    expect(carve).toEqual(
      expect.objectContaining({
        type: "carve",
        propId: "pillar-1",
        hitId: "ball-1",
        cutRadiusMm: mining.thrownCutRadiusMm,
      }),
    );
    expect(mining.thrownCutRadiusMm).toBeLessThan(mining.pickaxeCutRadiusMm);
    expect(carve && carve.type === "carve" ? carve.cutRadiusMm : 999).toBe(28);
  });

  test("validator rejects 96 mm page-budget overflow, and the review example (0.483, 0.550) facing 3.928 rad succeeds across 4 hits at max valid radius (80 mm) and default (75 mm)", () => {
    expect(() =>
      readMining({
        ...mining,
        pickaxeCutRadiusMm: 96,
        oreCutRadiusMm: 96,
        pillarCutRadiusMm: 96,
      }),
    ).toThrow();

    const originPillar: readonly MiningPropSpec[] = [
      { propId: "p0", material: "pillar", minMm: { x: -256, y: 550, z: -256 } },
    ];
    const sizeMm = { x: 512, y: 512, z: 512 };

    for (const radius of [mining.pickaxeCutRadiusMm, 80]) {
      const cfg = readMining({
        ...mining,
        pickaxeCutRadiusMm: radius,
        oreCutRadiusMm: radius,
        pillarCutRadiusMm: radius,
      });
      const stone = new Stone();
      let state = createMining(originPillar, cfg);

      for (let hit = 1; hit <= 4; hit++) {
        const before = stone.removed;
        const run = runFullSwing(
          state,
          originPillar,
          [
            minerAt(1, 0.483, 0.55, Math.sin(3.928), Math.cos(3.928), {
              swingPressed: true,
              swingId: `budget-${radius}-${hit}`,
            }),
          ],
          cfg,
        );
        state = run.state;
        const struck = run.strikeTickEvents.find((e) => e.type === "swingStruck");
        const carve = run.strikeTickEvents.find((e) => e.type === "carve");
        expect(struck?.type).toBe("swingStruck");
        expect(carve?.type).toBe("carve");
        if (struck?.type === "swingStruck" && carve?.type === "carve") {
          const cell = resolveCarvePoint(
            carve.pointMm,
            {
              x: struck.segment.endMm.x - struck.segment.startMm.x,
              y: struck.segment.endMm.y - struck.segment.startMm.y,
              z: struck.segment.endMm.z - struck.segment.startMm.z,
            },
            sizeMm,
            (x, y, z) => stone.solid(x, y, z),
          );
          expect(cell).not.toBeNull();
          stone.cut(cell!.x, cell!.y, cell!.z, carve.cutRadiusMm);
          expect(stone.removed).toBeGreaterThan(before);
        }
      }
      expect(stone.used).toBeLessThanOrEqual(512);
      expect(state.breakables.props[0].broken).toBe(true);
    }
  });

  test("aim help ignores props beyond aimHelpReachMetres and skips already-broken props", () => {
    // 1. Beyond aimHelpReachMetres (straight ahead at 0 deg, nearest point at 2.0 m > 1.45 m) -> null
    const farPillar: readonly MiningPropSpec[] = [
      { propId: "pillar-far", material: "pillar", minMm: { x: -256, y: 550, z: -2512 } },
    ];
    const farPress = stepMining(createMining(farPillar), farPillar, [
      minerAt(1, 0, 0, 0, -1, { swingPressed: true, swingId: "far-reach" }),
    ]);
    expect(farPress.state.swings[0].aimTargetPropId).toBeNull();
    expect(farPress.events).toContainEqual({
      type: "swingStarted",
      slot: 1,
      swingId: "far-reach",
      aimTargetPropId: null,
    });

    // 2. Broken prop nearer than intact prop -> skips broken prop and picks intact prop
    const oneHitCfg = readMining({
      ...mining,
      pillarIntegrityLossPerHit: mining.pillarMaxIntegrity,
    });
    const twoProps: readonly MiningPropSpec[] = [
      { propId: "pillar-near", material: "pillar", minMm: { x: -256, y: 550, z: -1256 } },
      { propId: "pillar-back", material: "pillar", minMm: { x: 244, y: 550, z: -1556 } },
    ];
    let state = createMining(twoProps, oneHitCfg);
    // Break pillar-near in 1 hit
    state = runFullSwing(
      state,
      twoProps,
      [minerAt(1, 0, 0, 0, -1, { swingPressed: true, swingId: "break-near" })],
      oneHitCfg,
    ).state;
    expect(state.breakables.props[0].broken).toBe(true);
    expect(state.breakables.props[1].broken).toBe(false);

    // Next press must skip broken pillar-near and target intact pillar-back
    const nextPress = stepMining(
      state,
      twoProps,
      [minerAt(1, 0, 0, 0, -1, { swingPressed: true, swingId: "skip-broken" })],
      [],
      oneHitCfg,
    );
    expect(nextPress.state.swings[0].aimTargetPropId).toBe("pillar-back");
  });

  test("issue #146 (1): aimed swing near end of reach (0.81884, -1.57888) facing 6.03633 hits pillar at origin", () => {
    const originPillar: readonly MiningPropSpec[] = [
      { propId: "p", material: "pillar", minMm: { x: -256, y: 550, z: -256 } },
    ];
    const run = runFullSwing(createMining(originPillar), originPillar, [
      minerAt(1, 0.81884, -1.57888, Math.sin(6.03633), Math.cos(6.03633), {
        swingPressed: true,
        swingId: "end-of-reach",
      }),
    ]);
    expect(run.events).toContainEqual({
      type: "swingStarted",
      slot: 1,
      swingId: "end-of-reach",
      aimTargetPropId: "p",
    });
    expect(run.strikeTickEvents).toContainEqual(
      expect.objectContaining({
        type: "swingStruck",
        swingId: "end-of-reach",
        hitPropId: "p",
      }),
    );
  });

  test("issue #146 (2): unaimed corner graze (0.707, 0.092) facing 4.091 removes real voxels on every hit (1 to 4)", () => {
    const originPillar: readonly MiningPropSpec[] = [
      { propId: "p", material: "pillar", minMm: { x: -256, y: 550, z: -256 } },
    ];
    const sizeMm = { x: 512, y: 512, z: 512 };
    const stone = new Stone();
    let state = createMining(originPillar);

    for (let hit = 1; hit <= 4; hit++) {
      const before = stone.removed;
      const run = runFullSwing(state, originPillar, [
        minerAt(1, 0.707, 0.092, Math.sin(4.091), Math.cos(4.091), {
          swingPressed: true,
          swingId: `graze-hit-${hit}`,
        }),
      ]);
      state = run.state;

      const struck = run.strikeTickEvents.find((e) => e.type === "swingStruck");
      const carve = run.strikeTickEvents.find((e) => e.type === "carve");
      expect(struck?.type).toBe("swingStruck");
      expect(carve?.type).toBe("carve");
      if (struck?.type === "swingStruck" && carve?.type === "carve") {
        const cell = resolveCarvePoint(
          carve.pointMm,
          {
            x: struck.segment.endMm.x - struck.segment.startMm.x,
            y: struck.segment.endMm.y - struck.segment.startMm.y,
            z: struck.segment.endMm.z - struck.segment.startMm.z,
          },
          sizeMm,
          (x, y, z) => stone.solid(x, y, z),
        );
        expect(cell).not.toBeNull();
        stone.cut(cell!.x, cell!.y, cell!.z, carve.cutRadiusMm);
        expect(stone.removed).toBeGreaterThan(before);
      }
    }
    expect(state.breakables.props[0].broken).toBe(true);
  });

  test("issue #146 (3): on four touching ore cubes, state.swings[0].aimTargetPropId matches strike hitPropId on every tick from press to strike", () => {
    // Four 512 mm ore cubes touching along shared faces (2x2 wall or 4-cube seam)
    const fourOre: readonly MiningPropSpec[] = [
      { propId: "ore-0", material: "ore", minMm: { x: -1024, y: 550, z: -512 } },
      { propId: "ore-1", material: "ore", minMm: { x: -512, y: 550, z: -512 } },
      { propId: "ore-2", material: "ore", minMm: { x: 0, y: 550, z: -512 } },
      { propId: "ore-3", material: "ore", minMm: { x: 512, y: 550, z: -512 } },
    ];

    let seed = 146;
    const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

    let hitsChecked = 0;
    for (let i = 0; i < 120; i++) {
      const x = -1.6 + rand() * 3.2;
      const z = 0.05 + rand() * 1.4;
      const angle = (rand() - 0.5) * Math.PI * 1.5;
      const fx = Math.sin(angle);
      const fz = -Math.cos(angle);
      let state = createMining(fourOre);
      const aimByTick: (string | null)[] = [];

      // Press tick (age 0)
      const press = stepMining(state, fourOre, [
        minerAt(1, x, z, fx, fz, { swingPressed: true, swingId: `touch-${i}` }),
      ]);
      state = press.state;
      const started = press.events.find((e) => e.type === "swingStarted");
      expect(started?.type).toBe("swingStarted");
      aimByTick.push(state.swings[0].aimTargetPropId);

      // Windup ticks (age 1 .. windupTicks - 1) and strike tick (age = windupTicks)
      let strikeEvents: readonly MiningEvent[] = [];
      for (let t = 1; t <= mining.windupTicks; t++) {
        const step = stepMining(state, fourOre, [minerAt(1, x, z, fx, fz)]);
        state = step.state;
        aimByTick.push(state.swings[0].aimTargetPropId);
        if (t === mining.windupTicks) strikeEvents = step.events;
      }

      const struck = strikeEvents.find((e) => e.type === "swingStruck");
      expect(struck?.type).toBe("swingStruck");
      if (started?.type === "swingStarted" && struck?.type === "swingStruck") {
        expect(started.aimTargetPropId).toBe(struck.hitPropId);
        for (const aim of aimByTick) {
          expect(aim).toBe(struck.hitPropId);
        }
        if (struck.hitPropId !== null) hitsChecked += 1;
      }
    }
    expect(hitsChecked).toBeGreaterThan(20);
  });

  test("PR #153 review (2 & 4): seam repro (0.137, -9.229) facing (-0.994, -0.109) and max-reach fallback on touching cubes stay on aimed cube, within reach, within 27° half-arc, and carve solid voxels", () => {
    // 1. Room ore seam from layout.js: cores at x = -1.768, -1.256, -0.744, -0.232, y = 0.806, z = -9.95, coreSize = 0.512
    const seam: readonly MiningPropSpec[] = [
      { propId: "ore-0", material: "ore", minMm: { x: -2024, y: 550, z: -10206 } },
      { propId: "ore-1", material: "ore", minMm: { x: -1512, y: 550, z: -10206 } },
      { propId: "ore-2", material: "ore", minMm: { x: -1000, y: 550, z: -10206 } },
      { propId: "ore-3", material: "ore", minMm: { x: -488, y: 550, z: -10206 } },
    ];
    const sizeMm = { x: 512, y: 512, z: 512 };
    const reachMm = Math.round(mining.reachMetres * 1000);
    const halfArcRad = ((mining.aimHelpArcDegrees * Math.PI) / 180) / 2;

    const assertFourHits = (
      props: readonly MiningPropSpec[],
      heroX: number,
      heroZ: number,
      fx: number,
      fz: number,
      idPrefix: string,
      checkArc: boolean,
    ): boolean => {
      const stones = new Map(props.map((p) => [p.propId, new Stone()]));
      const heroMmX = Math.round(heroX * 1000);
      const heroMmZ = Math.round(heroZ * 1000);
      const fLen = Math.hypot(fx, fz);
      const nfx = fx / fLen;
      const nfz = fz / fLen;
      let state = createMining(props);
      let enteredFallback = false;

      for (let hit = 1; hit <= 4; hit++) {
        const run = runFullSwing(state, props, [
          minerAt(1, heroX, heroZ, fx, fz, {
            swingPressed: true,
            swingId: `${idPrefix}-${hit}`,
          }),
        ]);
        state = run.state;
        const started = run.events.find((e) => e.type === "swingStarted");
        const struck = run.strikeTickEvents.find((e) => e.type === "swingStruck");
        const carve = run.strikeTickEvents.find((e) => e.type === "carve");
        expect(started?.type).toBe("swingStarted");
        expect(struck?.type).toBe("swingStruck");
        expect(carve?.type).toBe("carve");
        if (
          started?.type === "swingStarted" &&
          struck?.type === "swingStruck" &&
          carve?.type === "carve"
        ) {
          // Must never flip to a neighbour cube
          expect(struck.hitPropId).toBe(started.aimTargetPropId);
          expect(carve.propId).toBe(started.aimTargetPropId);

          // Segment endpoints must stay within reachMetres of hero (1 mm integer rounding tolerance)
          expect(
            Math.hypot(struck.segment.startMm.x - heroMmX, struck.segment.startMm.z - heroMmZ),
          ).toBeLessThanOrEqual(reachMm + 1);
          expect(
            Math.hypot(struck.segment.endMm.x - heroMmX, struck.segment.endMm.z - heroMmZ),
          ).toBeLessThanOrEqual(reachMm + 1);

          const sdx = struck.segment.endMm.x - struck.segment.startMm.x;
          const sdz = struck.segment.endMm.z - struck.segment.startMm.z;
          if (checkArc) {
            // Candidate 1 redirected swings stay within aimHelpArcDegrees / 2 (27°) of hero facing
            const slen = Math.hypot(sdx, sdz);
            const angle = Math.acos(
              Math.max(-1, Math.min(1, (sdx * nfx + sdz * nfz) / slen)),
            );
            expect(angle).toBeLessThanOrEqual(halfArcRad + 0.01);
          }

          if (
            struck.segment.startMm.x !== heroMmX ||
            struck.segment.startMm.z !== heroMmZ
          ) {
            enteredFallback = true;
          }

          // Real voxels must be removed on the targeted cube
          const stone = stones.get(carve.propId)!;
          const before = stone.removed;
          const cell = resolveCarvePoint(
            carve.pointMm,
            { x: sdx, y: struck.segment.endMm.y - struck.segment.startMm.y, z: sdz },
            sizeMm,
            (x, y, z) => stone.solid(x, y, z),
          );
          expect(cell).not.toBeNull();
          stone.cut(cell!.x, cell!.y, cell!.z, carve.cutRadiusMm);
          expect(stone.removed).toBeGreaterThan(before);
        }
      }
      return enteredFallback;
    };

    // Review repro on full room ore seam: stays on ore-2, within reach, within 27° half-arc
    assertFourHits(seam, 0.137, -9.229, -0.994, -0.109, "seam-repro", true);

    // Fallback guard 1 (inset + propId check): walkable seam pose hitting shared face x = -1512
    // between ore-0 and ore-1. Removing the 1 mm inset and propId check flips hit 2 to ore-0.
    const usedFallbackSharedFace = assertFourHits(
      seam,
      -0.2869,
      -9.057,
      -0.9999,
      -0.0156,
      "fallback-shared-face",
      false,
    );
    expect(usedFallbackSharedFace).toBe(true);
  });

  test("PR #153 round-2 (1): fallback reach clamp keeps walkable seam pose (-1.497, -9.129) facing (0.999, -0.048) inside reachMetres", () => {
    const seam: readonly MiningPropSpec[] = [
      { propId: "ore-0", material: "ore", minMm: { x: -2024, y: 550, z: -10206 } },
      { propId: "ore-1", material: "ore", minMm: { x: -1512, y: 550, z: -10206 } },
      { propId: "ore-2", material: "ore", minMm: { x: -1000, y: 550, z: -10206 } },
      { propId: "ore-3", material: "ore", minMm: { x: -488, y: 550, z: -10206 } },
    ];
    const heroX = -1.497;
    const heroZ = -9.129;
    const fx = 0.999;
    const fz = -0.048;
    const heroMmX = Math.round(heroX * 1000);
    const heroMmZ = Math.round(heroZ * 1000);
    const reachMm = Math.round(mining.reachMetres * 1000);

    let state = createMining(seam);
    let enteredFallback = false;
    for (let hit = 1; hit <= 4; hit++) {
      const run = runFullSwing(state, seam, [
        minerAt(1, heroX, heroZ, fx, fz, {
          swingPressed: true,
          swingId: `reach-guard-${hit}`,
        }),
      ]);
      state = run.state;
      const started = run.events.find((e) => e.type === "swingStarted");
      const struck = run.strikeTickEvents.find((e) => e.type === "swingStruck");
      expect(started?.type).toBe("swingStarted");
      expect(struck?.type).toBe("swingStruck");
      if (started?.type === "swingStarted" && struck?.type === "swingStruck") {
        expect(struck.hitPropId).toBe(started.aimTargetPropId);
        expect(
          Math.hypot(struck.segment.startMm.x - heroMmX, struck.segment.startMm.z - heroMmZ),
        ).toBeLessThanOrEqual(reachMm + 1);
        expect(
          Math.hypot(struck.segment.endMm.x - heroMmX, struck.segment.endMm.z - heroMmZ),
        ).toBeLessThanOrEqual(reachMm + 1);
        if (
          struck.segment.startMm.x !== heroMmX ||
          struck.segment.startMm.z !== heroMmZ
        ) {
          enteredFallback = true;
        }
      }
    }
    expect(enteredFallback).toBe(true);
  });

  test("PR #153 round-2 (2): side stances at 0.3 m and 0.5 m remove at least 90% of head-on voxels over 4 swings", () => {
    const pillar: readonly MiningPropSpec[] = [
      { propId: "p", material: "pillar", minMm: { x: -256, y: 550, z: -256 } },
    ];
    const sizeMm = { x: 512, y: 512, z: 512 };
    const measureFourSwings = (x: number): number => {
      let state = createMining(pillar);
      const stone = new Stone();
      for (let hit = 1; hit <= 4; hit++) {
        const run = runFullSwing(state, pillar, [
          minerAt(1, x, 0.8, 0, -1, {
            swingPressed: true,
            swingId: `side-${x}-${hit}`,
          }),
        ]);
        state = run.state;
        const struck = run.strikeTickEvents.find((e) => e.type === "swingStruck");
        const carve = run.strikeTickEvents.find((e) => e.type === "carve");
        expect(struck?.type).toBe("swingStruck");
        expect(carve?.type).toBe("carve");
        if (struck?.type === "swingStruck" && carve?.type === "carve") {
          const cell = resolveCarvePoint(
            carve.pointMm,
            {
              x: struck.segment.endMm.x - struck.segment.startMm.x,
              y: struck.segment.endMm.y - struck.segment.startMm.y,
              z: struck.segment.endMm.z - struck.segment.startMm.z,
            },
            sizeMm,
            (cx, cy, cz) => stone.solid(cx, cy, cz),
          );
          expect(cell).not.toBeNull();
          stone.cut(cell!.x, cell!.y, cell!.z, carve.cutRadiusMm);
        }
      }
      return stone.removed;
    };

    const headOn = measureFourSwings(0);
    const side03 = measureFourSwings(0.3);
    const side05 = measureFourSwings(0.5);
    expect(side03).toBeGreaterThanOrEqual(headOn * 0.9);
    expect(side05).toBeGreaterThanOrEqual(headOn * 0.9);
  });

  test("PR #153 round-2 (4): turning the hero during windup updates state.swings[0].aimTargetPropId before the strike tick", () => {
    const twoOre: readonly MiningPropSpec[] = [
      { propId: "ore-left", material: "ore", minMm: { x: -1024, y: 550, z: -256 } },
      { propId: "ore-right", material: "ore", minMm: { x: 512, y: 550, z: -256 } },
    ];
    let state = createMining(twoOre);

    // Press tick (age 0): face left toward ore-left
    state = stepMining(state, twoOre, [
      minerAt(1, 0, 0, -1, 0, { swingPressed: true, swingId: "turn-windup" }),
    ]).state;
    expect(state.swings[0].phase).toBe("windup");
    expect(state.swings[0].aimTargetPropId).toBe("ore-left");

    // Turn right toward ore-right on windup tick (age = 1)
    state = stepMining(state, twoOre, [minerAt(1, 0, 0, 1, 0)]).state;
    expect(state.swings[0].phase).toBe("windup");
    expect(state.swings[0].aimTargetPropId).toBe("ore-right");

    // Finish windup to strike tick -> hits ore-right
    let struckHit: string | null = null;
    for (let t = 2; t <= mining.windupTicks; t++) {
      const step = stepMining(state, twoOre, [minerAt(1, 0, 0, 1, 0)]);
      state = step.state;
      expect(state.swings[0].aimTargetPropId).toBe("ore-right");
      const struck = step.events.find((e) => e.type === "swingStruck");
      if (struck?.type === "swingStruck") struckHit = struck.hitPropId;
    }
    expect(struckHit).toBe("ore-right");
  });

  test("PR #153 review (3): two heroes striking the same corner on the same tick both remove real voxels", () => {
    const originPillar: readonly MiningPropSpec[] = [
      { propId: "p", material: "pillar", minMm: { x: -256, y: 550, z: -256 } },
    ];
    const sizeMm = { x: 512, y: 512, z: 512 };
    const stone = new Stone();
    const fx = Math.sin(4.091);
    const fz = Math.cos(4.091);
    const run = runFullSwing(createMining(originPillar), originPillar, [
      minerAt(1, 0.707, 0.092, fx, fz, { swingPressed: true, swingId: "dual-1" }),
      minerAt(2, 0.707, 0.092, fx, fz, { swingPressed: true, swingId: "dual-2" }),
    ]);

    const struckEvents = run.strikeTickEvents.filter((e) => e.type === "swingStruck");
    const carveEvents = run.strikeTickEvents.filter((e) => e.type === "carve");
    expect(struckEvents).toHaveLength(2);
    expect(carveEvents).toHaveLength(2);

    for (const carve of carveEvents) {
      if (carve.type !== "carve") continue;
      const struck = struckEvents.find(
        (e) => e.type === "swingStruck" && e.swingId === carve.hitId,
      );
      expect(struck?.type).toBe("swingStruck");
      if (struck?.type === "swingStruck") {
        const before = stone.removed;
        const cell = resolveCarvePoint(
          carve.pointMm,
          {
            x: struck.segment.endMm.x - struck.segment.startMm.x,
            y: struck.segment.endMm.y - struck.segment.startMm.y,
            z: struck.segment.endMm.z - struck.segment.startMm.z,
          },
          sizeMm,
          (x, y, z) => stone.solid(x, y, z),
        );
        expect(cell).not.toBeNull();
        stone.cut(cell!.x, cell!.y, cell!.z, carve.cutRadiusMm);
        expect(stone.removed).toBeGreaterThan(before);
      }
    }
  });
});

test("automatic swing IDs skip explicit reservations and blank IDs advance", () => {
  let state = createMining(ROOM_PROPS);
  for (const [i, swingId] of ["pick-1-1", undefined, " ", undefined].entries()) {
    const run = runFullSwing(state, ROOM_PROPS, [
      minerAt(1, 0, 0, 0, -1, { swingPressed: true, swingId }),
    ]);
    expect(run.events).toContainEqual(expect.objectContaining({
      type: "swingStarted", swingId: "pick-1-" + (i + 1),
    }));
    state = run.state;
  }
});

test("the tool and material both limit a mining cut", () => {
  for (const radius of [16, 32]) {
    const cfg = readMining({ ...mining, pickaxeCutRadiusMm: radius });
    const run = runFullSwing(createMining(ROOM_PROPS, cfg), ROOM_PROPS, [
      minerAt(1, 2.8, -3, 0, -1, { swingPressed: true }),
    ], cfg);
    expect(run.strikeTickEvents).toContainEqual(expect.objectContaining({
      type: "carve", propId: "pillar-1", cutRadiusMm: Math.min(radius, cfg.pillarCutRadiusMm),
    }));
  }
});

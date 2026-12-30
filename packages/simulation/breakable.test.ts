import { describe, expect, test } from "bun:test";
import {
  breakableConfig,
  createBreakables,
  exportReplay,
  readBreakable,
  readReplay,
  replayBreakables,
  resetBreakables,
  stepBreakables,
  type BreakableConfig,
  type BreakableEvent,
  type BreakableHit,
  type BreakablePropSpec,
} from "./src/breakable";

describe("breakable JSON material table and record validation", () => {
  test("loads and deep-freezes packages/simulation/src/breakable.json", () => {
    expect(Object.isFrozen(breakableConfig)).toBe(true);
    expect(Object.isFrozen(breakableConfig.materials)).toBe(true);
    expect(breakableConfig.version).toBe(1);
    expect(breakableConfig.maxCutRadiusMm).toBeGreaterThanOrEqual(1);
    expect(breakableConfig.maxReplaysPerProp).toBeGreaterThanOrEqual(1);

    const materialNames = Object.keys(breakableConfig.materials);
    expect(materialNames.length).toBeGreaterThanOrEqual(1);
    for (const name of materialNames) {
      const mat = breakableConfig.materials[name];
      expect(Object.isFrozen(mat)).toBe(true);
      expect(Object.isFrozen(mat.sizeMm)).toBe(true);
      expect(mat.cutRadiusMm).toBeGreaterThanOrEqual(1);
      expect(mat.cutRadiusMm).toBeLessThanOrEqual(
        breakableConfig.maxCutRadiusMm,
      );
      expect(mat.integrityLossPerHit).toBeGreaterThanOrEqual(1);
      expect(mat.integrityLossPerHit).toBeLessThanOrEqual(mat.maxIntegrity);
    }
  });

  test("rejects malformed config, prop spec, and replay records", () => {
    const firstMaterialName = Object.keys(breakableConfig.materials)[0];
    const validMat = breakableConfig.materials[firstMaterialName];

    const invalidConfigs: unknown[] = [
      null,
      {},
      [],
      { ...breakableConfig, version: 2 },
      { ...breakableConfig, extra: true },
      { ...breakableConfig, maxCutRadiusMm: 0 },
      { ...breakableConfig, maxCutRadiusMm: 12.5 },
      { ...breakableConfig, maxReplaysPerProp: 0 },
      { ...breakableConfig, materials: {} },
      { ...breakableConfig, materials: [] },
      {
        ...breakableConfig,
        materials: {
          [firstMaterialName]: {
            ...validMat,
            cutRadiusMm: breakableConfig.maxCutRadiusMm + 1,
          },
        },
      },
      {
        ...breakableConfig,
        materials: {
          [firstMaterialName]: {
            ...validMat,
            integrityLossPerHit: validMat.maxIntegrity + 1,
          },
        },
      },
      {
        ...breakableConfig,
        materials: {
          [firstMaterialName]: {
            ...validMat,
            sizeMm: { x: 0, y: 512, z: 512 },
          },
        },
      },
      {
        ...breakableConfig,
        materials: {
          [firstMaterialName]: {
            ...validMat,
            sizeMm: { x: 512.5, y: 512, z: 512 },
          },
        },
      },
      {
        ...breakableConfig,
        materials: {
          [firstMaterialName]: { ...validMat, unknownField: 1 },
        },
      },
    ];

    for (const invalid of invalidConfigs) {
      expect(() => readBreakable(invalid)).toThrow();
    }

    // Malformed prop specs
    expect(() =>
      createBreakables([{ propId: "", material: firstMaterialName }]),
    ).toThrow();
    expect(() =>
      createBreakables([{ propId: "p1", material: "nonexistent-material" }]),
    ).toThrow();
    expect(() =>
      createBreakables([
        { propId: "dup", material: firstMaterialName },
        { propId: "dup", material: firstMaterialName },
      ]),
    ).toThrow();

    // Malformed replay records
    const invalidReplays: unknown[] = [
      null,
      {},
      { version: 2, carves: [] },
      { version: 1, carves: [], extra: 1 },
      { version: 1, carves: "not-an-array" },
      { version: 1, carves: [["p1", "h1", 10, 10, 10]] }, // wrong tuple length
      { version: 1, carves: [["", "h1", 10, 10, 10, 12]] },
      { version: 1, carves: [["p1", "h1", 10.5, 10, 10, 12]] },
      { version: 1, carves: [["p1", "h1", -1, 10, 10, 12]] },
      {
        version: 1,
        carves: [["p1", "h1", 10, 10, 10, breakableConfig.maxCutRadiusMm + 1]],
      },
    ];
    for (const invalid of invalidReplays) {
      expect(() => readReplay(invalid)).toThrow();
    }
  });

  test("rejects malformed hit records safely without mutating state or replay", () => {
    const materialName = Object.keys(breakableConfig.materials)[0];
    const initial = createBreakables([
      { propId: "rune-stone", material: materialName },
    ]);

    const malformedHits = [
      null,
      undefined,
      {},
      { propId: "", hitId: "h1", pointMm: { x: 10, y: 10, z: 10 } },
      { propId: "rune-stone", hitId: "   ", pointMm: { x: 10, y: 10, z: 10 } },
      { propId: "rune-stone", hitId: "h2", pointMm: { x: 10.2, y: 10, z: 10 } },
      {
        propId: "rune-stone",
        hitId: "h3",
        pointMm: { x: Number.NaN, y: 10, z: 10 },
      },
      {
        propId: "rune-stone",
        hitId: "h4",
        pointMm: { x: 10, y: 10, z: 10 },
        slot: 3,
      },
      { propId: "missing-prop", hitId: "h5", pointMm: { x: 10, y: 10, z: 10 } },
      {
        propId: "rune-stone",
        hitId: "h6",
        pointMm: { x: 10, y: 10, z: 10 },
        cutRadiusMm: 0,
      },
      {
        propId: "rune-stone",
        hitId: "h7",
        pointMm: { x: 10, y: 10, z: 10 },
        cutRadiusMm: breakableConfig.maxCutRadiusMm + 1,
      },
    ] as unknown as readonly BreakableHit[];

    const step = stepBreakables(initial, malformedHits);

    expect(step.events).toEqual([]);
    expect(step.rejected).toHaveLength(malformedHits.length);
    expect(step.rejected.filter((r) => r.reason === "malformed_hit")).toHaveLength(8);
    expect(step.rejected.filter((r) => r.reason === "unknown_prop")).toHaveLength(1);
    expect(step.rejected.filter((r) => r.reason === "invalid_radius")).toHaveLength(2);
    expect(step.state).toEqual(initial);
  });
});

describe("createBreakables, stepBreakables, resetBreakables, and replayBreakables", () => {
  test("never counts the same hitId twice on a prop, even with two players or across ticks", () => {
    const materialName = Object.keys(breakableConfig.materials)[0];
    const mat = breakableConfig.materials[materialName];
    const specs: readonly BreakablePropSpec[] = [
      { propId: "stone-a", material: materialName },
      { propId: "stone-b", material: materialName },
    ];
    let state = createBreakables(specs);

    // Same hitId reported by BOTH players on the same tick (even with different points)
    const tick1 = stepBreakables(state, [
      {
        propId: "stone-a",
        hitId: "cast-1-impact",
        pointMm: { x: 100, y: 100, z: 100 },
        slot: 2,
      },
      {
        propId: "stone-a",
        hitId: "cast-1-impact",
        pointMm: { x: 120, y: 120, z: 120 },
        slot: 1,
      },
      // Same hitId on a DIFFERENT prop is still accepted once for that prop
      {
        propId: "stone-b",
        hitId: "cast-1-impact",
        pointMm: { x: 50, y: 50, z: 50 },
        slot: 1,
      },
    ]);
    state = tick1.state;

    const stoneA = state.props.find((p) => p.propId === "stone-a")!;
    const stoneB = state.props.find((p) => p.propId === "stone-b")!;
    expect(stoneA.carveCount).toBe(1);
    expect(stoneA.integrity).toBe(
      Math.max(0, mat.maxIntegrity - mat.integrityLossPerHit),
    );
    expect(stoneB.carveCount).toBe(1);

    // Canonical slot 1 won for stone-a, slot 2 rejected as duplicate_hit
    const stoneACarve = tick1.events.find(
      (e) => e.type === "carve" && e.propId === "stone-a",
    );
    expect(stoneACarve).toEqual(
      expect.objectContaining({
        type: "carve",
        propId: "stone-a",
        hitId: "cast-1-impact",
        pointMm: { x: 120, y: 120, z: 120 },
        cutRadiusMm: mat.cutRadiusMm,
      }),
    );
    expect(tick1.rejected).toEqual([
      {
        propId: "stone-a",
        hitId: "cast-1-impact",
        reason: "duplicate_hit",
      },
    ]);

    // Re-sending the same hitId on a later tick is also rejected as duplicate_hit
    const tick2 = stepBreakables(state, [
      {
        propId: "stone-a",
        hitId: "cast-1-impact",
        pointMm: { x: 10, y: 10, z: 10 },
        slot: 2,
      },
    ]);
    expect(tick2.events).toEqual([]);
    expect(tick2.rejected).toEqual([
      {
        propId: "stone-a",
        hitId: "cast-1-impact",
        reason: "duplicate_hit",
      },
    ]);
  });

  test("resolves simultaneous hits from two players deterministically regardless of array order and emits broken once only", () => {
    const config = readBreakable({
      version: 1,
      maxCutRadiusMm: 48,
      maxReplaysPerProp: 64,
      materials: {
        stone: {
          sizeMm: { x: 512, y: 512, z: 512 },
          cutRadiusMm: 24,
          maxIntegrity: 50,
          integrityLossPerHit: 25,
        },
      },
    });
    const specs: readonly BreakablePropSpec[] = [
      { propId: "obelisk", material: "stone" },
    ];
    const initial = createBreakables(specs, config);

    const hitP1: BreakableHit = {
      propId: "obelisk",
      hitId: "hit-a",
      pointMm: { x: 100, y: 200, z: 300 },
      slot: 1,
    };
    const hitP2: BreakableHit = {
      propId: "obelisk",
      hitId: "hit-b",
      pointMm: { x: 300, y: 200, z: 100 },
      slot: 2,
    };
    const hitExtra: BreakableHit = {
      propId: "obelisk",
      hitId: "hit-c",
      pointMm: { x: 250, y: 250, z: 250 },
      slot: 1,
    };

    // Pass all 3 simultaneous hits in two opposite orders
    const orderForward = stepBreakables(
      initial,
      [hitP1, hitP2, hitExtra],
      config,
    );
    const orderReversed = stepBreakables(
      initial,
      [hitExtra, hitP2, hitP1],
      config,
    );

    expect(orderReversed).toEqual(orderForward);
    expect(orderForward.state.props[0].integrity).toBe(0);
    expect(orderForward.state.props[0].integrityRatio).toBe(0);
    expect(orderForward.state.props[0].broken).toBe(true);
    expect(orderForward.state.props[0].carveCount).toBe(2);

    // Exactly 2 carves + 1 once-only broken event; 3rd simultaneous hit rejected as already_broken
    expect(orderForward.events.map((e) => e.type)).toEqual([
      "carve",
      "carve",
      "broken",
    ]);
    expect(orderForward.events[2]).toEqual({
      type: "broken",
      propId: "obelisk",
      hitId: "hit-b",
      material: "stone",
      pointMm: { x: 300, y: 200, z: 100 },
      carveCount: 2,
    });
    expect(orderForward.rejected).toEqual([
      { propId: "obelisk", hitId: "hit-c", reason: "already_broken" },
    ]);

    // Subsequent tick after breaking emits nothing and rejects as already_broken
    const postBreak = stepBreakables(
      orderForward.state,
      [
        {
          propId: "obelisk",
          hitId: "hit-d",
          pointMm: { x: 10, y: 10, z: 10 },
          slot: 2,
        },
      ],
      config,
    );
    expect(postBreak.events).toEqual([]);
    expect(postBreak.rejected).toEqual([
      { propId: "obelisk", hitId: "hit-d", reason: "already_broken" },
    ]);
  });

  test("rejects out-of-bounds local mm points while accepting exact [0, sizeMm - 1] edges", () => {
    const materialName = Object.keys(breakableConfig.materials)[0];
    const mat = breakableConfig.materials[materialName];
    const initial = createBreakables([
      { propId: "block", material: materialName },
    ]);

    const oobStep = stepBreakables(initial, [
      { propId: "block", hitId: "neg-x", pointMm: { x: -1, y: 0, z: 0 } },
      { propId: "block", hitId: "neg-y", pointMm: { x: 0, y: -1, z: 0 } },
      { propId: "block", hitId: "neg-z", pointMm: { x: 0, y: 0, z: -1 } },
      {
        propId: "block",
        hitId: "max-x",
        pointMm: { x: mat.sizeMm.x, y: 0, z: 0 },
      },
      {
        propId: "block",
        hitId: "max-y",
        pointMm: { x: 0, y: mat.sizeMm.y, z: 0 },
      },
      {
        propId: "block",
        hitId: "max-z",
        pointMm: { x: 0, y: 0, z: mat.sizeMm.z },
      },
    ]);

    expect(oobStep.events).toEqual([]);
    expect(oobStep.rejected).toHaveLength(6);
    expect(oobStep.rejected.every((r) => r.reason === "out_of_bounds")).toBe(
      true,
    );
    expect(oobStep.state.props[0].integrity).toBe(mat.maxIntegrity);

    // Exact min (0,0,0) and exact max (sizeMm - 1) corners are accepted
    const edgeStep = stepBreakables(initial, [
      { propId: "block", hitId: "min-corner", pointMm: { x: 0, y: 0, z: 0 } },
      {
        propId: "block",
        hitId: "max-corner",
        pointMm: {
          x: mat.sizeMm.x - 1,
          y: mat.sizeMm.y - 1,
          z: mat.sizeMm.z - 1,
        },
      },
    ]);
    const carveEvents = edgeStep.events.filter((e) => e.type === "carve");
    const expectedAccepted = Math.min(
      2,
      Math.ceil(mat.maxIntegrity / mat.integrityLossPerHit),
    );
    expect(carveEvents).toHaveLength(expectedAccepted);
  });

  test("honors alternative validated material data including custom radius, bounds, integrity, and replay capacity", () => {
    const altConfig: BreakableConfig = readBreakable({
      version: 1,
      maxCutRadiusMm: 20,
      maxReplaysPerProp: 2,
      materials: {
        crystal: {
          sizeMm: { x: 128, y: 256, z: 128 },
          cutRadiusMm: 12,
          maxIntegrity: 60,
          integrityLossPerHit: 20,
        },
      },
    });

    let state = createBreakables(
      [{ propId: "shard-1", material: "crystal" }],
      altConfig,
    );
    expect(state.props[0].sizeMm).toEqual({ x: 128, y: 256, z: 128 });
    expect(state.props[0].cutRadiusMm).toBe(12);
    expect(state.props[0].maxIntegrity).toBe(60);

    // x = 128 is out of bounds for crystal (even though inside default 512 stone)
    const oob = stepBreakables(
      state,
      [{ propId: "shard-1", hitId: "h-oob", pointMm: { x: 128, y: 10, z: 10 } }],
      altConfig,
    );
    expect(oob.rejected).toEqual([
      { propId: "shard-1", hitId: "h-oob", reason: "out_of_bounds" },
    ]);

    // cutRadiusMm = 24 exceeds alt maxCutRadiusMm (20) -> invalid_radius
    const badRadius = stepBreakables(
      state,
      [
        {
          propId: "shard-1",
          hitId: "h-rad",
          pointMm: { x: 10, y: 10, z: 10 },
          cutRadiusMm: 24,
        },
      ],
      altConfig,
    );
    expect(badRadius.rejected).toEqual([
      { propId: "shard-1", hitId: "h-rad", reason: "invalid_radius" },
    ]);

    // 2 valid hits reach maxReplaysPerProp (2); 3rd hit is rejected as capacity_reached
    const step = stepBreakables(
      state,
      [
        { propId: "shard-1", hitId: "c1", pointMm: { x: 10, y: 200, z: 10 } },
        {
          propId: "shard-1",
          hitId: "c2",
          pointMm: { x: 20, y: 200, z: 20 },
          cutRadiusMm: 16,
        },
        { propId: "shard-1", hitId: "c3", pointMm: { x: 30, y: 200, z: 30 } },
      ],
      altConfig,
    );
    state = step.state;
    expect(step.events).toHaveLength(2);
    expect(step.events[0]).toEqual(
      expect.objectContaining({
        type: "carve",
        hitId: "c1",
        cutRadiusMm: 12,
        integrity: 40,
      }),
    );
    expect(step.events[1]).toEqual(
      expect.objectContaining({
        type: "carve",
        hitId: "c2",
        cutRadiusMm: 16,
        integrity: 20,
      }),
    );
    expect(step.rejected).toEqual([
      { propId: "shard-1", hitId: "c3", reason: "capacity_reached" },
    ]);
  });

  test("resetBreakables restores full integrity and clears hit history and replay", () => {
    const materialName = Object.keys(breakableConfig.materials)[0];
    const mat = breakableConfig.materials[materialName];
    const initial = createBreakables([
      { propId: "pillar-1", material: materialName },
    ]);

    const hitsToBreak = Math.ceil(mat.maxIntegrity / mat.integrityLossPerHit);
    let state = initial;
    for (let i = 0; i < hitsToBreak; i++) {
      state = stepBreakables(state, [
        {
          propId: "pillar-1",
          hitId: `hit-${i}`,
          pointMm: { x: 20 + i, y: 20, z: 20 },
        },
      ]).state;
    }

    expect(state.props[0].broken).toBe(true);
    expect(state.props[0].integrity).toBe(0);
    expect(exportReplay(state).carves.length).toBe(hitsToBreak);

    const reset = resetBreakables(state);
    expect(reset).toEqual(initial);
    expect(reset.props[0].broken).toBe(false);
    expect(reset.props[0].integrity).toBe(mat.maxIntegrity);
    expect(reset.props[0].seenHitIds).toEqual([]);
    expect(exportReplay(reset)).toEqual({ version: 1, carves: [] });

    // Previously used hitId ("hit-0") is accepted cleanly after reset
    const afterReset = stepBreakables(reset, [
      { propId: "pillar-1", hitId: "hit-0", pointMm: { x: 20, y: 20, z: 20 } },
    ]);
    expect(afterReset.events[0]).toEqual(
      expect.objectContaining({
        type: "carve",
        propId: "pillar-1",
        hitId: "hit-0",
      }),
    );
  });

  test("compact JSON replay reconstructs identical state and events (replay equivalence)", () => {
    const materialNames = Object.keys(breakableConfig.materials);
    const matA = materialNames[0];
    const matB = materialNames[materialNames.length - 1];
    const specs: readonly BreakablePropSpec[] = [
      { propId: "scenery-1", material: matA },
      { propId: "scenery-2", material: matB },
    ];

    let liveState = createBreakables(specs);
    const liveEvents: BreakableEvent[] = [];

    const matBConfig = breakableConfig.materials[matB];
    const hitsToBreakB = Math.ceil(
      matBConfig.maxIntegrity / matBConfig.integrityLossPerHit,
    );

    // Tick 1: simultaneous hits + duplicate + out-of-bounds + malformed
    const tick1 = stepBreakables(liveState, [
      {
        propId: "scenery-1",
        hitId: "t1-p2",
        pointMm: { x: 40, y: 50, z: 60 },
        slot: 2,
      },
      {
        propId: "scenery-1",
        hitId: "t1-p1",
        pointMm: { x: 10, y: 20, z: 30 },
        slot: 1,
        cutRadiusMm: Math.min(16, breakableConfig.maxCutRadiusMm),
      },
      // Duplicate of t1-p1 by slot 2
      {
        propId: "scenery-1",
        hitId: "t1-p1",
        pointMm: { x: 99, y: 99, z: 99 },
        slot: 2,
      },
      // Out of bounds
      {
        propId: "scenery-2",
        hitId: "t1-oob",
        pointMm: { x: -5, y: 10, z: 10 },
        slot: 1,
      },
    ]);
    liveState = tick1.state;
    liveEvents.push(...tick1.events);

    // Break scenery-2 across subsequent ticks, plus an extra post-break hit
    for (let i = 0; i <= hitsToBreakB; i++) {
      const step = stepBreakables(liveState, [
        {
          propId: "scenery-2",
          hitId: `break-b-${i}`,
          pointMm: { x: 15 + i, y: 25, z: 35 },
          slot: i % 2 === 0 ? 1 : 2,
        },
      ]);
      liveState = step.state;
      liveEvents.push(...step.events);
    }

    // Export compact replay, serialize through JSON, and replay from scratch
    const compact = exportReplay(liveState);
    const serialized = JSON.stringify(compact);
    const parsed = JSON.parse(serialized);
    const replayed = replayBreakables(specs, parsed);

    expect(replayed.rejected).toEqual([]);
    expect(replayed.state).toEqual(liveState);
    expect(replayed.events).toEqual(liveEvents);
    expect(exportReplay(replayed.state)).toEqual(compact);
  });

  test("does not mutate frozen input state or hits array", () => {
    const materialName = Object.keys(breakableConfig.materials)[0];
    const initial = createBreakables([
      { propId: "stone-1", material: materialName },
    ]);
    const frozenState = Object.freeze({
      props: Object.freeze(
        initial.props.map((p) =>
          Object.freeze({
            ...p,
            sizeMm: Object.freeze({ ...p.sizeMm }),
            seenHitIds: Object.freeze([...p.seenHitIds]),
          }),
        ),
      ),
      replay: Object.freeze({
        version: 1 as const,
        carves: Object.freeze([...initial.replay.carves]),
      }),
    });
    const hit = Object.freeze({
      propId: "stone-1",
      hitId: "h1",
      pointMm: Object.freeze({ x: 25, y: 25, z: 25 }),
      slot: 1 as const,
    });
    const frozenHits = Object.freeze([hit]);

    const res = stepBreakables(frozenState, frozenHits);
    expect(res.state).not.toBe(frozenState);
    expect(frozenState.props[0].carveCount).toBe(0);
    expect(res.state.props[0].carveCount).toBe(1);
    expect(frozenHits[0].pointMm).toEqual({ x: 25, y: 25, z: 25 });
  });
});

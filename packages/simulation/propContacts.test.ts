import { describe, expect, test } from "bun:test";
import {
  createBreakables,
  exportReplay,
  replayBreakables,
  type BreakableEvent,
  type BreakablePropSpec,
} from "./src/breakable";
import {
  resolvePropContacts,
  stepPropContacts,
  type PropBoundsMm,
  type PropStrikeSegment,
} from "./src/propContacts";

const STONE_SIZE = { x: 512, y: 512, z: 512 } as const;

describe("resolvePropContacts and stepPropContacts", () => {
  test("selects nearest prop along a swept segment and forwards stable attackId, slot, and cutRadiusMm", () => {
    const props: readonly PropBoundsMm[] = [
      { propId: "stone-far", minMm: { x: 2000, y: 0, z: 0 }, sizeMm: STONE_SIZE },
      { propId: "stone-near", minMm: { x: 500, y: 0, z: 0 }, sizeMm: STONE_SIZE },
    ];
    const strike: PropStrikeSegment = {
      attackId: "p1-shot-1",
      slot: 1,
      startMm: { x: 0, y: 256, z: 128 },
      endMm: { x: 3000, y: 256, z: 128 },
      cutRadiusMm: 20,
    };

    const result = resolvePropContacts([strike], props);
    expect(result.contacts).toHaveLength(1);
    expect(result.contacts[0]).toEqual({
      attackId: "p1-shot-1",
      slot: 1,
      propId: "stone-near",
      pointMm: { x: 0, y: 256, z: 128 },
      worldPointMm: { x: 500, y: 256, z: 128 },
      startedInside: false,
      tNumerator: 500n,
      tDenominator: 3000n,
      hit: {
        propId: "stone-near",
        hitId: "p1-shot-1",
        pointMm: { x: 0, y: 256, z: 128 },
        slot: 1,
        cutRadiusMm: 20,
      },
    });
    expect(result.hits).toEqual([result.contacts[0].hit]);
  });

  test("breaks exact distance ties deterministically by propId regardless of props array order", () => {
    // Two props sharing the exact same entry plane x = 1000 and overlapping along y/z
    const propA: PropBoundsMm = {
      propId: "alpha-stone",
      minMm: { x: 1000, y: 0, z: 0 },
      sizeMm: STONE_SIZE,
    };
    const propB: PropBoundsMm = {
      propId: "beta-stone",
      minMm: { x: 1000, y: 0, z: 0 },
      sizeMm: STONE_SIZE,
    };
    const strike: PropStrikeSegment = {
      attackId: "tie-shot",
      slot: 2,
      startMm: { x: 0, y: 200, z: 200 },
      endMm: { x: 2000, y: 200, z: 200 },
    };

    const resAB = resolvePropContacts([strike], [propA, propB]);
    const resBA = resolvePropContacts([strike], [propB, propA]);

    expect(resAB).toEqual(resBA);
    expect(resAB.contacts).toHaveLength(1);
    expect(resAB.contacts[0].propId).toBe("alpha-stone");
    expect(resAB.hits[0].propId).toBe("alpha-stone");
  });

  test("handles start inside a prop at t = 0 with local coordinates at startMm", () => {
    const props: readonly PropBoundsMm[] = [
      { propId: "stone-1", minMm: { x: 100, y: 200, z: 300 }, sizeMm: STONE_SIZE },
    ];
    const strike: PropStrikeSegment = {
      attackId: "inside-strike",
      slot: 1,
      startMm: { x: 250, y: 350, z: 450 },
      endMm: { x: 900, y: 900, z: 900 },
    };

    const result = resolvePropContacts([strike], props);
    expect(result.contacts).toHaveLength(1);
    expect(result.contacts[0].startedInside).toBe(true);
    expect(result.contacts[0].tNumerator).toBe(0n);
    expect(result.contacts[0].tDenominator).toBe(1n);
    expect(result.contacts[0].pointMm).toEqual({ x: 150, y: 150, z: 150 });
    expect(result.contacts[0].worldPointMm).toEqual({ x: 250, y: 350, z: 450 });
  });

  test("handles exact face, edge, and corner grazing and rejects 1 mm near-misses", () => {
    const props: readonly PropBoundsMm[] = [
      { propId: "stone-1", minMm: { x: 0, y: 0, z: 0 }, sizeMm: STONE_SIZE },
    ];

    // 1. Grazing along top max face (y = 512) -> hits at x = 0, y clamped to 511, z = 100
    const faceGraze = resolvePropContacts(
      [
        {
          attackId: "face-graze",
          slot: 1,
          startMm: { x: -100, y: 512, z: 100 },
          endMm: { x: 600, y: 512, z: 100 },
        },
      ],
      props,
    );
    expect(faceGraze.contacts).toHaveLength(1);
    expect(faceGraze.contacts[0].pointMm).toEqual({ x: 0, y: 511, z: 100 });

    // 2. Grazing an exact edge (x = 512, y = 512) diagonally -> hits at (511, 511, 200)
    const edgeGraze = resolvePropContacts(
      [
        {
          attackId: "edge-graze",
          slot: 2,
          startMm: { x: 612, y: 412, z: 200 },
          endMm: { x: 412, y: 612, z: 200 },
        },
      ],
      props,
    );
    expect(edgeGraze.contacts).toHaveLength(1);
    expect(edgeGraze.contacts[0].pointMm).toEqual({ x: 511, y: 511, z: 200 });

    // 3. Grazing an exact corner (0, 0, 0) diagonally -> hits at (0, 0, 0)
    const cornerGraze = resolvePropContacts(
      [
        {
          attackId: "corner-graze",
          slot: 1,
          startMm: { x: -100, y: 100, z: 0 },
          endMm: { x: 100, y: -100, z: 0 },
        },
      ],
      props,
    );
    expect(cornerGraze.contacts).toHaveLength(1);
    expect(cornerGraze.contacts[0].pointMm).toEqual({ x: 0, y: 0, z: 0 });

    // 4. Missing by 1 mm (y = 513) -> no contact
    const nearMiss = resolvePropContacts(
      [
        {
          attackId: "near-miss",
          slot: 1,
          startMm: { x: -100, y: 513, z: 100 },
          endMm: { x: 600, y: 513, z: 100 },
        },
      ],
      props,
    );
    expect(nearMiss.contacts).toEqual([]);
    expect(nearMiss.hits).toEqual([]);
  });

  test("handles zero-length segments inside, on exact max corner, and outside", () => {
    const props: readonly PropBoundsMm[] = [
      { propId: "stone-1", minMm: { x: 100, y: 100, z: 100 }, sizeMm: STONE_SIZE },
    ];

    const zeroInside = resolvePropContacts(
      [
        {
          attackId: "zero-in",
          slot: 1,
          startMm: { x: 200, y: 250, z: 300 },
          endMm: { x: 200, y: 250, z: 300 },
        },
      ],
      props,
    );
    expect(zeroInside.contacts).toHaveLength(1);
    expect(zeroInside.contacts[0].startedInside).toBe(true);
    expect(zeroInside.contacts[0].pointMm).toEqual({ x: 100, y: 150, z: 200 });

    // Exact max corner (612, 612, 612) clamps to (511, 511, 511)
    const zeroMaxCorner = resolvePropContacts(
      [
        {
          attackId: "zero-max",
          slot: 2,
          startMm: { x: 612, y: 612, z: 612 },
          endMm: { x: 612, y: 612, z: 612 },
        },
      ],
      props,
    );
    expect(zeroMaxCorner.contacts).toHaveLength(1);
    expect(zeroMaxCorner.contacts[0].pointMm).toEqual({ x: 511, y: 511, z: 511 });

    // 1 mm outside -> miss
    const zeroOutside = resolvePropContacts(
      [
        {
          attackId: "zero-out",
          slot: 1,
          startMm: { x: 613, y: 200, z: 200 },
          endMm: { x: 613, y: 200, z: 200 },
        },
      ],
      props,
    );
    expect(zeroOutside.contacts).toEqual([]);
  });

  test("skips already-broken props (both via PropBoundsMm.broken and via #58 BreakableState)", () => {
    const props: readonly PropBoundsMm[] = [
      {
        propId: "stone-near",
        minMm: { x: 500, y: 0, z: 0 },
        sizeMm: STONE_SIZE,
        broken: true,
      },
      {
        propId: "stone-far",
        minMm: { x: 1500, y: 0, z: 0 },
        sizeMm: STONE_SIZE,
      },
    ];
    const strike: PropStrikeSegment = {
      attackId: "pass-through-1",
      slot: 1,
      startMm: { x: 0, y: 256, z: 256 },
      endMm: { x: 2500, y: 256, z: 256 },
    };

    // Flagged broken on PropBoundsMm -> skips stone-near, hits stone-far
    const viaFlag = resolvePropContacts([strike], props);
    expect(viaFlag.contacts).toHaveLength(1);
    expect(viaFlag.contacts[0].propId).toBe("stone-far");

    // Broken via #58 BreakableState (even when PropBoundsMm.broken is omitted/false)
    const unflaggedProps: readonly PropBoundsMm[] = [
      { propId: "stone-near", minMm: { x: 500, y: 0, z: 0 }, sizeMm: STONE_SIZE },
      { propId: "stone-far", minMm: { x: 1500, y: 0, z: 0 }, sizeMm: STONE_SIZE },
    ];
    let state = createBreakables([
      { propId: "stone-near", material: "clay" }, // 2 hits to break (50 / 25)
      { propId: "stone-far", material: "stone" },
    ]);
    state = stepPropContacts(
      state,
      [
        { ...strike, attackId: "break-1" },
        { ...strike, attackId: "break-2", slot: 2 },
      ],
      unflaggedProps,
    ).state;
    expect(state.props.find((p) => p.propId === "stone-near")!.broken).toBe(true);

    const nextStep = stepPropContacts(
      state,
      [{ ...strike, attackId: "pass-through-2" }],
      unflaggedProps,
    );
    expect(nextStep.contacts).toHaveLength(1);
    expect(nextStep.contacts[0].propId).toBe("stone-far");
    expect(nextStep.events).toEqual([
      expect.objectContaining({
        type: "carve",
        propId: "stone-far",
        hitId: "pass-through-2",
      }),
    ]);
  });

  test("deduplicates duplicate attackIds within the same tick and across ticks via #58", () => {
    const props: readonly PropBoundsMm[] = [
      { propId: "stone-1", minMm: { x: 0, y: 0, z: 0 }, sizeMm: STONE_SIZE },
    ];
    const strikeA: PropStrikeSegment = {
      attackId: "dup-attack",
      slot: 1,
      startMm: { x: -200, y: 100, z: 100 },
      endMm: { x: 200, y: 100, z: 100 },
    };
    const strikeB: PropStrikeSegment = {
      attackId: "dup-attack",
      slot: 2,
      startMm: { x: -200, y: 300, z: 300 },
      endMm: { x: 200, y: 300, z: 300 },
    };

    // Duplicate attackId in same tick (in either order) emits exactly 1 canonical contact/hit
    const sameTickAB = resolvePropContacts([strikeA, strikeB], props);
    const sameTickBA = resolvePropContacts([strikeB, strikeA], props);
    expect(sameTickAB).toEqual(sameTickBA);
    expect(sameTickAB.hits).toHaveLength(1);
    expect(sameTickAB.hits[0].slot).toBe(1);
    expect(sameTickAB.hits[0].pointMm).toEqual({ x: 0, y: 100, z: 100 });

    // Running the same attackId again on tick 2 is rejected as duplicate_hit by #58
    const initial = createBreakables([{ propId: "stone-1", material: "stone" }]);
    const tick1 = stepPropContacts(initial, [strikeA, strikeB], props);
    expect(tick1.events).toHaveLength(1);
    expect(tick1.state.props[0].carveCount).toBe(1);

    const tick2 = stepPropContacts(tick1.state, [strikeA], props);
    expect(tick2.events).toEqual([]);
    expect(tick2.rejected).toEqual([
      { propId: "stone-1", hitId: "dup-attack", reason: "duplicate_hit" },
    ]);
    expect(tick2.state.props[0].carveCount).toBe(1);
  });

  test("handles negative world coordinates and clamps exact max faces to size - 1", () => {
    const props: readonly PropBoundsMm[] = [
      {
        propId: "neg-stone",
        minMm: { x: -2000, y: -512, z: -1500 },
        sizeMm: STONE_SIZE, // max face at (-1488, 0, -988)
      },
    ];

    // Approach from +X onto exact max X face (-1488) while on exact max Y (0) and max Z (-988)
    const maxFaceRes = resolvePropContacts(
      [
        {
          attackId: "neg-max-face",
          slot: 1,
          startMm: { x: -1000, y: 0, z: -988 },
          endMm: { x: -1600, y: 0, z: -988 },
        },
      ],
      props,
    );
    expect(maxFaceRes.contacts).toHaveLength(1);
    expect(maxFaceRes.contacts[0].pointMm).toEqual({ x: 511, y: 511, z: 511 });
    expect(maxFaceRes.contacts[0].worldPointMm).toEqual({
      x: -1489,
      y: -1,
      z: -989,
    });

    // Approach from -X onto exact min X face (-2000)
    const minFaceRes = resolvePropContacts(
      [
        {
          attackId: "neg-min-face",
          slot: 2,
          startMm: { x: -2500, y: -256, z: -1244 },
          endMm: { x: -1800, y: -256, z: -1244 },
        },
      ],
      props,
    );
    expect(minFaceRes.contacts).toHaveLength(1);
    expect(minFaceRes.contacts[0].pointMm).toEqual({ x: 0, y: 256, z: 256 });

    // Both hits are accepted cleanly by #58 stepBreakables (no out_of_bounds!)
    const initial = createBreakables([{ propId: "neg-stone", material: "stone" }]);
    const step = stepPropContacts(
      initial,
      [
        {
          attackId: "neg-max-face",
          slot: 1,
          startMm: { x: -1000, y: 0, z: -988 },
          endMm: { x: -1600, y: 0, z: -988 },
        },
        {
          attackId: "neg-min-face",
          slot: 2,
          startMm: { x: -2500, y: -256, z: -1244 },
          endMm: { x: -1800, y: -256, z: -1244 },
        },
      ],
      props,
    );
    expect(step.rejected).toEqual([]);
    expect(step.events).toHaveLength(2);
    expect(step.state.props[0].carveCount).toBe(2);
  });

  test("produces identical state, events, and #58 replay under shuffled strikes and props", () => {
    const specs: readonly BreakablePropSpec[] = [
      { propId: "pillar-a", material: "stone" },
      { propId: "pot-b", material: "clay" },
      { propId: "crate-c", material: "wood" },
    ];
    const propsOrdered: readonly PropBoundsMm[] = [
      { propId: "pillar-a", minMm: { x: -1000, y: 0, z: 0 }, sizeMm: STONE_SIZE },
      {
        propId: "pot-b",
        minMm: { x: 500, y: 0, z: -500 },
        sizeMm: { x: 384, y: 384, z: 384 },
      },
      { propId: "crate-c", minMm: { x: 1500, y: 0, z: 500 }, sizeMm: STONE_SIZE },
    ];
    const propsShuffled: readonly PropBoundsMm[] = [
      propsOrdered[2],
      propsOrdered[0],
      propsOrdered[1],
    ];

    const tick1Ordered: readonly PropStrikeSegment[] = [
      {
        attackId: "t1-p1",
        slot: 1,
        startMm: { x: -1200, y: 200, z: 200 },
        endMm: { x: -400, y: 200, z: 200 },
      },
      {
        attackId: "t1-p2",
        slot: 2,
        startMm: { x: 200, y: 100, z: -300 },
        endMm: { x: 900, y: 100, z: -300 },
      },
    ];
    const tick1Shuffled: readonly PropStrikeSegment[] = [
      tick1Ordered[1],
      tick1Ordered[0],
    ];

    const tick2Ordered: readonly PropStrikeSegment[] = [
      {
        attackId: "t2-p1-break-pot",
        slot: 1,
        startMm: { x: 650, y: 500, z: -300 },
        endMm: { x: 650, y: 0, z: -300 },
      },
      {
        attackId: "t2-p2-crate",
        slot: 2,
        startMm: { x: 2200, y: 256, z: 756 },
        endMm: { x: 1400, y: 256, z: 756 },
      },
      // Duplicate from tick 1
      tick1Ordered[0],
    ];
    const tick2Shuffled: readonly PropStrikeSegment[] = [
      tick2Ordered[2],
      tick2Ordered[1],
      tick2Ordered[0],
    ];

    function runSequence(
      props: readonly PropBoundsMm[],
      t1: readonly PropStrikeSegment[],
      t2: readonly PropStrikeSegment[],
    ) {
      let state = createBreakables(specs);
      const events: BreakableEvent[] = [];

      const s1 = stepPropContacts(state, t1, props);
      state = s1.state;
      events.push(...s1.events);

      const s2 = stepPropContacts(state, t2, props);
      state = s2.state;
      events.push(...s2.events);

      return { state, events };
    }

    const orderedRun = runSequence(propsOrdered, tick1Ordered, tick2Ordered);
    const shuffledRun = runSequence(propsShuffled, tick1Shuffled, tick2Shuffled);

    expect(shuffledRun.state).toEqual(orderedRun.state);
    expect(shuffledRun.events).toEqual(orderedRun.events);
    expect(orderedRun.state.props.find((p) => p.propId === "pot-b")!.broken).toBe(
      true,
    );

    // Compact #58 replay round-trip reconstructs identical state and events
    const replay = exportReplay(orderedRun.state);
    const roundTripped = JSON.parse(JSON.stringify(replay));
    const replayed = replayBreakables(specs, roundTripped);

    expect(replayed.rejected).toEqual([]);
    expect(replayed.state).toEqual(orderedRun.state);
    expect(replayed.events).toEqual(orderedRun.events);
    expect(exportReplay(replayed.state)).toEqual(replay);
  });

  test("safely ignores malformed strikes/props and does not mutate frozen inputs", () => {
    const validProp = Object.freeze({
      propId: "stone-1",
      minMm: Object.freeze({ x: 0, y: 0, z: 0 }),
      sizeMm: Object.freeze({ x: 512, y: 512, z: 512 }),
    });
    const validStrike = Object.freeze({
      attackId: "clean-hit",
      slot: 1 as const,
      startMm: Object.freeze({ x: -100, y: 100, z: 100 }),
      endMm: Object.freeze({ x: 200, y: 100, z: 100 }),
    });

    const malformedStrikes = Object.freeze([
      null,
      {},
      { ...validStrike, attackId: "" },
      { ...validStrike, slot: 3 },
      { ...validStrike, startMm: { x: 1.5, y: 0, z: 0 } },
      { ...validStrike, endMm: { x: Number.NaN, y: 0, z: 0 } },
      validStrike,
    ]) as unknown as readonly PropStrikeSegment[];

    const malformedProps = Object.freeze([
      null,
      {},
      { propId: "", minMm: { x: 0, y: 0, z: 0 }, sizeMm: STONE_SIZE },
      { propId: "bad-size", minMm: { x: 0, y: 0, z: 0 }, sizeMm: { x: 0, y: 512, z: 512 } },
      { propId: "bad-min", minMm: { x: 0.5, y: 0, z: 0 }, sizeMm: STONE_SIZE },
      validProp,
    ]) as unknown as readonly PropBoundsMm[];

    const res = resolvePropContacts(malformedStrikes, malformedProps);
    expect(res.contacts).toHaveLength(1);
    expect(res.hits).toEqual([
      {
        propId: "stone-1",
        hitId: "clean-hit",
        pointMm: { x: 0, y: 100, z: 100 },
        slot: 1,
      },
    ]);
  });
});

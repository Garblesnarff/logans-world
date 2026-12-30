import { describe, expect, test } from "bun:test";
import type { Vec3Mm } from "./src/breakable";
import {
  MAX_CARVE_EXTENT_MM,
  maxCarveTraversalCells,
  resolveCarvePoint,
  type SolidPredicate,
  type Vec3Direction,
} from "./src/carvePoint";

const CUBE_512: Vec3Mm = { x: 512, y: 512, z: 512 };

function makeSphericalCavityField(
  cavities: ReadonlyArray<{ center: Vec3Mm; radius: number }>,
): SolidPredicate {
  return (x, y, z) => {
    for (const c of cavities) {
      const dx = x - c.center.x;
      const dy = y - c.center.y;
      const dz = z - c.center.z;
      if (dx * dx + dy * dy + dz * dz <= c.radius * c.radius) {
        return false;
      }
    }
    return true;
  };
}

describe("resolveCarvePoint and maxCarveTraversalCells", () => {
  test("returns the contact cell immediately when intact and marches past prior cavities on repeated cuts", () => {
    const cavities: Array<{ center: Vec3Mm; radius: number }> = [];
    const solid = makeSphericalCavityField(cavities);
    const contact: Vec3Mm = { x: 0, y: 256, z: 256 };
    const dir: Vec3Direction = { x: 1, y: 0, z: 0 };

    // First hit: surface cell (0, 256, 256) is intact
    let calls = 0;
    const hit1 = resolveCarvePoint(contact, dir, CUBE_512, (x, y, z) => {
      calls += 1;
      return solid(x, y, z);
    });
    expect(hit1).toEqual({ x: 0, y: 256, z: 256 });
    expect(calls).toBe(1);

    // Carve radius 24 mm at hit1 -> cells x = 0..24 along y=256, z=256 are now empty
    cavities.push({ center: hit1!, radius: 24 });

    // Second hit along the same ray marches through the cavity to x = 25
    const hit2 = resolveCarvePoint(contact, dir, CUBE_512, solid);
    expect(hit2).toEqual({ x: 25, y: 256, z: 256 });

    // Carve radius 24 mm at hit2 -> cells up to x = 49 are now empty
    cavities.push({ center: hit2!, radius: 24 });

    // Third hit marches through both cavities to x = 50
    const hit3 = resolveCarvePoint(contact, dir, CUBE_512, solid);
    expect(hit3).toEqual({ x: 50, y: 256, z: 256 });
  });

  test("returns null when marching through a full tunnel (axial and diagonal)", () => {
    // Full tunnel along X at y = 256, z = 256
    const axialTunnel: SolidPredicate = (_x, y, z) => !(y === 256 && z === 256);
    expect(
      resolveCarvePoint(
        { x: 0, y: 256, z: 256 },
        { x: 1, y: 0, z: 0 },
        CUBE_512,
        axialTunnel,
      ),
    ).toBeNull();

    // Full diagonal tunnel where every cell with |x - y| <= 1 and z === 10 is empty
    const small: Vec3Mm = { x: 32, y: 32, z: 32 };
    const diagTunnel: SolidPredicate = (x, y, z) =>
      !(z === 10 && Math.abs(x - y) <= 1);
    expect(
      resolveCarvePoint(
        { x: 0, y: 0, z: 10 },
        { x: 1, y: 1, z: 0 },
        small,
        diagTunnel,
      ),
    ).toBeNull();
  });

  test("handles edge and face grazes accurately without stepping out prematurely", () => {
    // Grazing along exact max edge (x = 511, y = 511) marching +Z with first 20 cells carved
    const edgeSolid: SolidPredicate = (x, y, z) =>
      !(x === 511 && y === 511 && z < 20);
    expect(
      resolveCarvePoint(
        { x: 511, y: 511, z: 0 },
        { x: 0, y: 0, z: 1 },
        CUBE_512,
        edgeSolid,
      ),
    ).toEqual({ x: 511, y: 511, z: 20 });

    // Grazing along min face (x = 0, y = 0) marching +Z when entire edge is empty -> null
    const emptyEdge: SolidPredicate = (x, y) => !(x === 0 && y === 0);
    expect(
      resolveCarvePoint(
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 1 },
        CUBE_512,
        emptyEdge,
      ),
    ).toBeNull();

    // Contact on max X face pointing outward (+X) when contact cell is carved -> exits after 1 check
    let outwardCalls = 0;
    const outwardHit = resolveCarvePoint(
      { x: 511, y: 100, z: 100 },
      { x: 1, y: 0, z: 0 },
      CUBE_512,
      () => {
        outwardCalls += 1;
        return false;
      },
    );
    expect(outwardHit).toBeNull();
    expect(outwardCalls).toBe(1);
  });

  test("breaks exact 2-way and 3-way diagonal ties deterministically (X < Y < Z) and never leaks through diagonal corners", () => {
    const grid: Vec3Mm = { x: 8, y: 8, z: 8 };

    // 2-way XY diagonal tie: both (1, 0, 0) and (0, 1, 0) are solid -> X wins deterministically
    const xyWall: SolidPredicate = (x, y, z) =>
      z === 0 && ((x === 1 && y === 0) || (x === 0 && y === 1));
    expect(
      resolveCarvePoint({ x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 0 }, grid, xyWall),
    ).toEqual({ x: 1, y: 0, z: 0 });
    // Floating-point normalized diagonal gives the exact same tie-break
    expect(
      resolveCarvePoint(
        { x: 0, y: 0, z: 0 },
        { x: Math.SQRT1_2, y: Math.SQRT1_2, z: 0 },
        grid,
        xyWall,
      ),
    ).toEqual({ x: 1, y: 0, z: 0 });

    // 2-way YZ diagonal tie: (0, 1, 0) and (0, 0, 1) are solid -> Y wins over Z
    const yzWall: SolidPredicate = (x, y, z) =>
      x === 0 && ((y === 1 && z === 0) || (y === 0 && z === 1));
    expect(
      resolveCarvePoint({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 1 }, grid, yzWall),
    ).toEqual({ x: 0, y: 1, z: 0 });

    // 3-way XYZ diagonal tie: record exact visitation sequence for first 6 cells
    const visited: Vec3Mm[] = [];
    resolveCarvePoint(
      { x: 0, y: 0, z: 0 },
      { x: 1, y: 1, z: 1 },
      { x: 3, y: 3, z: 3 },
      (x, y, z) => {
        visited.push({ x, y, z });
        return false;
      },
    );
    expect(visited).toEqual([
      { x: 0, y: 0, z: 0 },
      { x: 1, y: 0, z: 0 },
      { x: 1, y: 1, z: 0 },
      { x: 1, y: 1, z: 1 },
      { x: 2, y: 1, z: 1 },
      { x: 2, y: 2, z: 1 },
      { x: 2, y: 2, z: 2 },
    ]);

    // Normalized 3D float diagonal produces the exact same visitation sequence
    const invSqrt3 = 1 / Math.sqrt(3);
    const visitedFloat: Vec3Mm[] = [];
    resolveCarvePoint(
      { x: 0, y: 0, z: 0 },
      { x: invSqrt3, y: invSqrt3, z: invSqrt3 },
      { x: 3, y: 3, z: 3 },
      (x, y, z) => {
        visitedFloat.push({ x, y, z });
        return false;
      },
    );
    expect(visitedFloat).toEqual(visited);
  });

  test("resolves opposite travel directions onto their respective near intact faces", () => {
    const grid: Vec3Mm = { x: 64, y: 64, z: 64 };
    // Solid slab occupying x in [20, 40], empty on both sides
    const slab: SolidPredicate = (x) => x >= 20 && x <= 40;

    expect(
      resolveCarvePoint({ x: 0, y: 32, z: 32 }, { x: 1, y: 0, z: 0 }, grid, slab),
    ).toEqual({ x: 20, y: 32, z: 32 });

    expect(
      resolveCarvePoint(
        { x: 63, y: 32, z: 32 },
        { x: -1, y: 0, z: 0 },
        grid,
        slab,
      ),
    ).toEqual({ x: 40, y: 32, z: 32 });

    // Opposite diagonal directions hitting an interior solid cube [10..20]^3
    const innerCube: SolidPredicate = (x, y, z) =>
      x >= 10 && x <= 20 && y >= 10 && y <= 20 && z >= 10 && z <= 20;

    expect(
      resolveCarvePoint(
        { x: 0, y: 0, z: 0 },
        { x: 1, y: 1, z: 1 },
        grid,
        innerCube,
      ),
    ).toEqual({ x: 10, y: 10, z: 10 });

    expect(
      resolveCarvePoint(
        { x: 30, y: 30, z: 30 },
        { x: -1, y: -1, z: -1 },
        grid,
        innerCube,
      ),
    ).toEqual({ x: 20, y: 20, z: 20 });
  });

  test("handles zero direction by checking only the contact cell once", () => {
    let solidCalls = 0;
    const hit = resolveCarvePoint(
      { x: 10, y: 20, z: 30 },
      { x: 0, y: 0, z: 0 },
      CUBE_512,
      () => {
        solidCalls += 1;
        return true;
      },
    );
    expect(hit).toEqual({ x: 10, y: 20, z: 30 });
    expect(solidCalls).toBe(1);

    let emptyCalls = 0;
    const miss = resolveCarvePoint(
      { x: 10, y: 20, z: 30 },
      { x: 0, y: 0, z: 0 },
      CUBE_512,
      () => {
        emptyCalls += 1;
        return false;
      },
    );
    expect(miss).toBeNull();
    expect(emptyCalls).toBe(1);
  });

  test("returns null safely on invalid contact, direction, size, or predicate without calling solid out of bounds", () => {
    let called = false;
    const trap: SolidPredicate = () => {
      called = true;
      return true;
    };

    const badCases: Array<() => Vec3Mm | null> = [
      () =>
        resolveCarvePoint(
          null as unknown as Vec3Mm,
          { x: 1, y: 0, z: 0 },
          CUBE_512,
          trap,
        ),
      () =>
        resolveCarvePoint(
          { x: -1, y: 0, z: 0 },
          { x: 1, y: 0, z: 0 },
          CUBE_512,
          trap,
        ),
      () =>
        resolveCarvePoint(
          { x: 512, y: 0, z: 0 },
          { x: -1, y: 0, z: 0 },
          CUBE_512,
          trap,
        ),
      () =>
        resolveCarvePoint(
          { x: 1.5, y: 0, z: 0 },
          { x: 1, y: 0, z: 0 },
          CUBE_512,
          trap,
        ),
      () =>
        resolveCarvePoint(
          { x: 0, y: 0, z: 0 },
          { x: Number.NaN, y: 0, z: 0 },
          CUBE_512,
          trap,
        ),
      () =>
        resolveCarvePoint(
          { x: 0, y: 0, z: 0 },
          { x: Number.POSITIVE_INFINITY, y: 0, z: 0 },
          CUBE_512,
          trap,
        ),
      () =>
        resolveCarvePoint(
          { x: 0, y: 0, z: 0 },
          { x: 1, y: 0, z: 0 },
          { x: 0, y: 512, z: 512 },
          trap,
        ),
      () =>
        resolveCarvePoint(
          { x: 0, y: 0, z: 0 },
          { x: 1, y: 0, z: 0 },
          { x: 512.5, y: 512, z: 512 },
          trap,
        ),
      () =>
        resolveCarvePoint(
          { x: 0, y: 0, z: 0 },
          { x: 1, y: 0, z: 0 },
          CUBE_512,
          null as unknown as SolidPredicate,
        ),
    ];

    for (const run of badCases) {
      expect(run()).toBeNull();
    }
    expect(called).toBe(false);
    expect(maxCarveTraversalCells({ x: 0, y: 10, z: 10 })).toBe(0);
  });

  test("produces identical results across shuffled repetitions of mixed rays", () => {
    const field = makeSphericalCavityField([
      { center: { x: 0, y: 256, z: 256 }, radius: 24 },
      { center: { x: 511, y: 256, z: 256 }, radius: 30 },
      { center: { x: 10, y: 10, z: 10 }, radius: 15 },
    ]);

    const queries: ReadonlyArray<{
      id: string;
      contact: Vec3Mm;
      dir: Vec3Direction;
    }> = [
      { id: "from-min-x", contact: { x: 0, y: 256, z: 256 }, dir: { x: 1, y: 0, z: 0 } },
      { id: "from-max-x", contact: { x: 511, y: 256, z: 256 }, dir: { x: -1, y: 0, z: 0 } },
      { id: "diag", contact: { x: 0, y: 0, z: 0 }, dir: { x: 3, y: 2, z: 1 } },
      { id: "zero-empty", contact: { x: 0, y: 256, z: 256 }, dir: { x: 0, y: 0, z: 0 } },
      { id: "zero-solid", contact: { x: 256, y: 256, z: 256 }, dir: { x: 0, y: 0, z: 0 } },
    ];

    const baseline = new Map<string, Vec3Mm | null>();
    for (const q of queries) {
      baseline.set(q.id, resolveCarvePoint(q.contact, q.dir, CUBE_512, field));
    }

    const permutations = [
      [queries[4], queries[2], queries[0], queries[3], queries[1]],
      [queries[1], queries[3], queries[4], queries[0], queries[2]],
      [queries[2], queries[1], queries[4], queries[3], queries[0]],
    ];

    for (const order of permutations) {
      for (const q of order) {
        expect(resolveCarvePoint(q.contact, q.dir, CUBE_512, field)).toEqual(
          baseline.get(q.id) ?? null,
        );
      }
    }
  });

  test("enforces strict traversal cost bound (<= size.x + size.y + size.z - 2) and never queries out of bounds", () => {
    // 512^3 worst-case full empty diagonal traversal: exact bound is 1534 cells
    expect(maxCarveTraversalCells(CUBE_512)).toBe(1534);
    let cubeCalls = 0;
    const cubeRes = resolveCarvePoint(
      { x: 0, y: 0, z: 0 },
      { x: 1, y: 1, z: 1 },
      CUBE_512,
      (x, y, z) => {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThan(512);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThan(512);
        expect(z).toBeGreaterThanOrEqual(0);
        expect(z).toBeLessThan(512);
        cubeCalls += 1;
        return false;
      },
    );
    expect(cubeRes).toBeNull();
    expect(cubeCalls).toBeLessThanOrEqual(maxCarveTraversalCells(CUBE_512));
    expect(cubeCalls).toBe(1534);

    // Non-cubic grid (10 x 20 x 30): bound is 58 cells across arbitrary non-axis-aligned angles
    const rect: Vec3Mm = { x: 10, y: 20, z: 30 };
    expect(maxCarveTraversalCells(rect)).toBe(58);
    const directions: readonly Vec3Direction[] = [
      { x: 1, y: 2, z: 3 },
      { x: 7, y: 13, z: 19 },
      { x: 0.37, y: 0.81, z: 0.45 },
      { x: 1000, y: 1, z: 1 },
    ];
    for (const dir of directions) {
      let calls = 0;
      const res = resolveCarvePoint({ x: 0, y: 0, z: 0 }, dir, rect, (x, y, z) => {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThan(rect.x);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThan(rect.y);
        expect(z).toBeGreaterThanOrEqual(0);
        expect(z).toBeLessThan(rect.z);
        calls += 1;
        return false;
      });
      expect(res).toBeNull();
      expect(calls).toBeLessThanOrEqual(maxCarveTraversalCells(rect));
    }

    // 1x1x1 grid bound is 1
    expect(maxCarveTraversalCells({ x: 1, y: 1, z: 1 })).toBe(1);
    let unitCalls = 0;
    expect(
      resolveCarvePoint(
        { x: 0, y: 0, z: 0 },
        { x: 1, y: 1, z: 1 },
        { x: 1, y: 1, z: 1 },
        () => {
          unitCalls += 1;
          return false;
        },
      ),
    ).toBeNull();
    expect(unitCalls).toBe(1);
  });

  test("applies one X < Y < Z tie rule to integer and exact-multiple float directions ({1,3,0}, {0.5,1.5,0}, {1/sqrt(10),3/sqrt(10),0})", () => {
    const size: Vec3Mm = { x: 8, y: 16, z: 8 };
    const contact: Vec3Mm = { x: 0, y: 0, z: 0 };
    const onlyCell110: SolidPredicate = (x, y, z) =>
      x === 1 && y === 1 && z === 0;

    const invSqrt10 = 1 / Math.sqrt(10);
    const directions: readonly Vec3Direction[] = [
      { x: 1, y: 3, z: 0 },
      { x: 0.5, y: 1.5, z: 0 },
      { x: invSqrt10, y: 3 * invSqrt10, z: 0 },
      { x: 1 / Math.sqrt(10), y: 3 / Math.sqrt(10), z: 0 },
      { x: 0.125, y: 0.375, z: 0 },
    ];

    for (const dir of directions) {
      expect(resolveCarvePoint(contact, dir, size, onlyCell110)).toEqual({
        x: 1,
        y: 1,
        z: 0,
      });
    }
  });

  test("preserves X < Y < Z tie-breaking for negative components and non-unit float ratios", () => {
    const size: Vec3Mm = { x: 8, y: 16, z: 16 };
    const invSqrt10 = 1 / Math.sqrt(10);

    // Negative {-1, -3, 0} from (7, 15, 0): first steps Y to (7, 14, 0), then exact tie X vs Y -> X wins -> (6, 14, 0)
    const onlyCell6140: SolidPredicate = (x, y, z) =>
      x === 6 && y === 14 && z === 0;
    for (const dir of [
      { x: -1, y: -3, z: 0 },
      { x: -0.5, y: -1.5, z: 0 },
      { x: -invSqrt10, y: -3 * invSqrt10, z: 0 },
    ]) {
      expect(
        resolveCarvePoint({ x: 7, y: 15, z: 0 }, dir, size, onlyCell6140),
      ).toEqual({ x: 6, y: 14, z: 0 });
    }

    // Mixed signs {-1, 3, 0} from (7, 0, 0): steps Y to (7, 1, 0), then exact tie X vs Y -> X wins -> (6, 1, 0)
    const onlyCell610: SolidPredicate = (x, y, z) =>
      x === 6 && y === 1 && z === 0;
    for (const dir of [
      { x: -1, y: 3, z: 0 },
      { x: -0.25, y: 0.75, z: 0 },
      { x: -invSqrt10, y: 3 * invSqrt10, z: 0 },
    ]) {
      expect(
        resolveCarvePoint({ x: 7, y: 0, z: 0 }, dir, size, onlyCell610),
      ).toEqual({ x: 6, y: 1, z: 0 });
    }

    // Non-unit 3D float ratios: {1, 3, 5} vs {0.25, 0.75, 1.25} and {3, 5, 0} vs {1.5, 2.5, 0}
    function recordPath(
      contact: Vec3Mm,
      dir: Vec3Direction,
      bounds: Vec3Mm,
    ): Vec3Mm[] {
      const cells: Vec3Mm[] = [];
      resolveCarvePoint(contact, dir, bounds, (x, y, z) => {
        cells.push({ x, y, z });
        return false;
      });
      return cells;
    }

    expect(recordPath({ x: 0, y: 0, z: 0 }, { x: 0.25, y: 0.75, z: 1.25 }, size)).toEqual(
      recordPath({ x: 0, y: 0, z: 0 }, { x: 1, y: 3, z: 5 }, size),
    );
    expect(recordPath({ x: 0, y: 0, z: 0 }, { x: 1.5, y: 2.5, z: 0 }, size)).toEqual(
      recordPath({ x: 0, y: 0, z: 0 }, { x: 3, y: 5, z: 0 }, size),
    );
    expect(
      recordPath({ x: 7, y: 15, z: 15 }, { x: -1.5, y: -2.5, z: -3.5 }, size),
    ).toEqual(
      recordPath({ x: 7, y: 15, z: 15 }, { x: -3, y: -5, z: -7 }, size),
    );
  });

  test("caps sizeMm at MAX_CARVE_EXTENT_MM (4096) on every axis", () => {
    expect(MAX_CARVE_EXTENT_MM).toBe(4096);
    expect(maxCarveTraversalCells({ x: 4096, y: 1, z: 1 })).toBe(4096);
    expect(maxCarveTraversalCells({ x: 4096, y: 4096, z: 4096 })).toBe(12286);

    // Exact cap 4096 succeeds
    expect(
      resolveCarvePoint(
        { x: 0, y: 0, z: 0 },
        { x: 1, y: 0, z: 0 },
        { x: 4096, y: 1, z: 1 },
        (x) => x === 4095,
      ),
    ).toEqual({ x: 4095, y: 0, z: 0 });

    // Above 4096 on any axis returns null immediately without calling solid
    let calls = 0;
    const trap: SolidPredicate = () => {
      calls += 1;
      return false;
    };
    const oversized: readonly Vec3Mm[] = [
      { x: 4097, y: 1, z: 1 },
      { x: 1, y: 4097, z: 1 },
      { x: 1, y: 1, z: 4097 },
      { x: 2_000_000, y: 1, z: 1 },
    ];
    for (const size of oversized) {
      expect(maxCarveTraversalCells(size)).toBe(0);
      expect(
        resolveCarvePoint({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, size, trap),
      ).toBeNull();
    }
    expect(calls).toBe(0);
  });

  test("does not mutate frozen input objects", () => {
    const contact = Object.freeze({ x: 0, y: 0, z: 0 });
    const dir = Object.freeze({ x: 0.5, y: 1.5, z: 0 });
    const size = Object.freeze({ x: 8, y: 16, z: 8 });

    const hit = resolveCarvePoint(
      contact,
      dir,
      size,
      (x, y, z) => x === 1 && y === 1 && z === 0,
    );
    expect(hit).toEqual({ x: 1, y: 1, z: 0 });
    expect(contact).toEqual({ x: 0, y: 0, z: 0 });
    expect(dir).toEqual({ x: 0.5, y: 1.5, z: 0 });
    expect(size).toEqual({ x: 8, y: 16, z: 8 });
  });

  test("agrees with an independent slow exact-rational reference traversal across 5,000 seeded random rays", () => {
    // Independent exact float64 -> BigInt (mantissa, exponent) converter for reference oracle
    const buf = new ArrayBuffer(8);
    const dv = new DataView(buf);
    function exactFloatParts(v: number): { m: bigint; e: number } | null {
      const a = Math.abs(v);
      if (a === 0 || !Number.isFinite(a)) return null;
      dv.setFloat64(0, a, false);
      const bits = dv.getBigUint64(0, false);
      const expBits = Number((bits >> 52n) & 0x7ffn);
      const frac = bits & ((1n << 52n) - 1n);
      if (expBits === 0) return { m: frac, e: -1074 };
      return { m: (1n << 52n) | frac, e: expBits - 1075 };
    }

    /**
     * Slow independent reference oracle: enumerates EVERY axis plane crossing inside the grid,
     * sorts all crossing events by exact rational t = (2*k + 1) / (2*|d|) with X < Y < Z ties,
     * and walks the grid cells in that exact sorted order.
     */
    function referenceResolve(
      contact: Vec3Mm,
      dir: Vec3Direction,
      size: Vec3Mm,
      solid: SolidPredicate,
    ): Vec3Mm | null {
      let x = contact.x;
      let y = contact.y;
      let z = contact.z;
      if (solid(x, y, z)) return { x, y, z };

      const parts = [
        exactFloatParts(dir.x),
        exactFloatParts(dir.y),
        exactFloatParts(dir.z),
      ] as const;
      const signs = [
        dir.x > 0 ? 1 : dir.x < 0 ? -1 : 0,
        dir.y > 0 ? 1 : dir.y < 0 ? -1 : 0,
        dir.z > 0 ? 1 : dir.z < 0 ? -1 : 0,
      ] as const;

      let minExp = Number.POSITIVE_INFINITY;
      for (const p of parts) {
        if (p !== null && p.e < minExp) minExp = p.e;
      }
      if (!Number.isFinite(minExp)) return null;

      const denoms = parts.map((p) =>
        p === null ? 0n : p.m << BigInt(p.e - minExp),
      );
      const extents = [size.x, size.y, size.z] as const;
      const starts = [contact.x, contact.y, contact.z] as const;

      const crossings: Array<{ axis: 0 | 1 | 2; num: bigint; den: bigint }> = [];
      for (const axis of [0, 1, 2] as const) {
        const s = signs[axis];
        if (s === 0) continue;
        const stepsToExit = s > 0 ? extents[axis] - starts[axis] : starts[axis] + 1;
        const den = denoms[axis];
        for (let k = 0; k < stepsToExit; k++) {
          crossings.push({ axis, num: BigInt(2 * k + 1), den });
        }
      }

      crossings.sort((a, b) => {
        const lhs = a.num * b.den;
        const rhs = b.num * a.den;
        if (lhs < rhs) return -1;
        if (lhs > rhs) return 1;
        return a.axis - b.axis;
      });

      for (const ev of crossings) {
        if (ev.axis === 0) x += signs[0];
        else if (ev.axis === 1) y += signs[1];
        else z += signs[2];

        if (
          x < 0 ||
          x >= size.x ||
          y < 0 ||
          y >= size.y ||
          z < 0 ||
          z >= size.z
        ) {
          return null;
        }
        if (solid(x, y, z)) {
          return { x, y, z };
        }
      }
      return null;
    }

    // Deterministic Mulberry32 PRNG
    let seed = 0x517cc1b7;
    function rand(): number {
      seed = (seed + 0x6d2b79f5) >>> 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    function randInt(min: number, max: number): number {
      return min + Math.floor(rand() * (max - min + 1));
    }

    const RAY_COUNT = 5000;
    const scales = [1, 0.5, 0.25, 1 / Math.sqrt(10), 1 / Math.sqrt(2), 1 / 3];

    for (let i = 0; i < RAY_COUNT; i++) {
      const size: Vec3Mm = {
        x: randInt(2, 16),
        y: randInt(2, 16),
        z: randInt(2, 16),
      };
      const contact: Vec3Mm = {
        x: randInt(0, size.x - 1),
        y: randInt(0, size.y - 1),
        z: randInt(0, size.z - 1),
      };

      // Mix exact small integer directions (many exact ties), scaled float directions, and arbitrary floats
      const mode = i % 3;
      let dir: Vec3Direction;
      if (mode === 0) {
        dir = { x: randInt(-5, 5), y: randInt(-5, 5), z: randInt(-5, 5) };
      } else if (mode === 1) {
        const s = scales[randInt(0, scales.length - 1)];
        dir = {
          x: randInt(-5, 5) * s,
          y: randInt(-5, 5) * s,
          z: randInt(-5, 5) * s,
        };
      } else {
        dir = {
          x: rand() * 2 - 1,
          y: rand() * 2 - 1,
          z: rand() * 2 - 1,
        };
      }

      // Deterministic sparse solid predicate (~12% solid cells)
      const salt = randInt(1, 1_000_000);
      const solid: SolidPredicate = (x, y, z) => {
        const h =
          Math.imul(x + 1, 73856093) ^
          Math.imul(y + 1, 19349663) ^
          Math.imul(z + 1, 83492791) ^
          salt;
        return (h & 7) === 0;
      };

      const expected = referenceResolve(contact, dir, size, solid);
      const actual = resolveCarvePoint(contact, dir, size, solid);
      expect(actual).toEqual(expected);
    }
  });
});


import { describe, expect, test } from "bun:test";
import type { Vec3Mm } from "./src/breakable";
import {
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
});

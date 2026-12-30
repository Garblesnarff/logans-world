import type { Vec3Mm } from "./breakable";

export interface Vec3Direction {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export type SolidPredicate = (x: number, y: number, z: number) => boolean;

// Fixed-point scale used only when a caller passes non-integer floating-point direction components.
const FLOAT_DIRECTION_SCALE = 1 << 24;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isSafeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

function isValidVec3Int(value: unknown): value is Vec3Mm {
  return (
    isPlainObject(value) &&
    isSafeInt(value.x) &&
    isSafeInt(value.y) &&
    isSafeInt(value.z)
  );
}

function isValidPositiveSize(value: unknown): value is Vec3Mm {
  return (
    isValidVec3Int(value) && value.x >= 1 && value.y >= 1 && value.z >= 1
  );
}

function isValidDirection(value: unknown): value is Vec3Direction {
  return (
    isPlainObject(value) &&
    typeof value.x === "number" &&
    Number.isFinite(value.x) &&
    typeof value.y === "number" &&
    Number.isFinite(value.y) &&
    typeof value.z === "number" &&
    Number.isFinite(value.z)
  );
}

function quantizeDirectionMagnitudes(direction: Vec3Direction): {
  ax: bigint;
  ay: bigint;
  az: bigint;
} {
  if (
    Number.isSafeInteger(direction.x) &&
    Number.isSafeInteger(direction.y) &&
    Number.isSafeInteger(direction.z)
  ) {
    return {
      ax: BigInt(Math.abs(direction.x)),
      ay: BigInt(Math.abs(direction.y)),
      az: BigInt(Math.abs(direction.z)),
    };
  }

  const maxAbs = Math.max(
    Math.abs(direction.x),
    Math.abs(direction.y),
    Math.abs(direction.z),
  );
  if (maxAbs === 0 || !Number.isFinite(maxAbs)) {
    return { ax: 0n, ay: 0n, az: 0n };
  }

  return {
    ax: BigInt(Math.round((Math.abs(direction.x) / maxAbs) * FLOAT_DIRECTION_SCALE)),
    ay: BigInt(Math.round((Math.abs(direction.y) / maxAbs) * FLOAT_DIRECTION_SCALE)),
    az: BigInt(Math.round((Math.abs(direction.z) / maxAbs) * FLOAT_DIRECTION_SCALE)),
  };
}

/**
 * Exact upper bound on the number of cells visited by bounded 6-connected integer
 * grid traversal across a grid of dimensions `sizeMm`:
 * (sizeMm.x - 1) + (sizeMm.y - 1) + (sizeMm.z - 1) + 1 = sizeMm.x + sizeMm.y + sizeMm.z - 2.
 * Returns 0 for invalid sizes.
 */
export function maxCarveTraversalCells(sizeMm: Vec3Mm): number {
  if (!isValidPositiveSize(sizeMm)) {
    return 0;
  }
  return sizeMm.x + sizeMm.y + sizeMm.z - 2;
}

/**
 * Given an accepted local contact cell in [0, sizeMm - 1], actual travel direction,
 * prop grid size in integer mm, and a `solid(x, y, z)` occupancy predicate, marches
 * along the ray using bounded exact-integer 3D DDA traversal and returns the first
 * intact cell where `solid(x, y, z)` is true, or `null` if none is hit or inputs are invalid.
 *
 * Exact diagonal ties break deterministically in axis order X, then Y, then Z,
 * preserving 6-connected traversal so rays never leak through diagonal corners.
 */
export function resolveCarvePoint(
  contactMm: Vec3Mm,
  direction: Vec3Direction,
  sizeMm: Vec3Mm,
  solid: SolidPredicate,
): Vec3Mm | null {
  if (
    !isValidVec3Int(contactMm) ||
    !isValidDirection(direction) ||
    !isValidPositiveSize(sizeMm) ||
    typeof solid !== "function"
  ) {
    return null;
  }

  let x = contactMm.x;
  let y = contactMm.y;
  let z = contactMm.z;

  if (
    x < 0 ||
    x >= sizeMm.x ||
    y < 0 ||
    y >= sizeMm.y ||
    z < 0 ||
    z >= sizeMm.z
  ) {
    return null;
  }

  if (Boolean(solid(x, y, z))) {
    return { x, y, z };
  }

  const { ax, ay, az } = quantizeDirectionMagnitudes(direction);
  const sx = ax === 0n ? 0 : direction.x > 0 ? 1 : -1;
  const sy = ay === 0n ? 0 : direction.y > 0 ? 1 : -1;
  const sz = az === 0n ? 0 : direction.z > 0 ? 1 : -1;

  if (sx === 0 && sy === 0 && sz === 0) {
    return null;
  }

  // Next boundary crossing along active axis a is proportional to (2*k_a + 1) / a.
  let numX = 1n;
  let numY = 1n;
  let numZ = 1n;

  const maxSteps = maxCarveTraversalCells(sizeMm) - 1;

  for (let step = 0; step < maxSteps; step++) {
    // Pick the active axis with minimum exact rational num_a / a.
    // Exact ties break deterministically: X (0) < Y (1) < Z (2).
    let chosenAxis = -1;
    let bestNum = 0n;
    let bestDen = 1n;

    if (sx !== 0) {
      chosenAxis = 0;
      bestNum = numX;
      bestDen = ax;
    }

    if (sy !== 0) {
      if (chosenAxis === -1 || numY * bestDen < bestNum * ay) {
        chosenAxis = 1;
        bestNum = numY;
        bestDen = ay;
      }
    }

    if (sz !== 0) {
      if (chosenAxis === -1 || numZ * bestDen < bestNum * az) {
        chosenAxis = 2;
      }
    }

    if (chosenAxis === 0) {
      x += sx;
      if (x < 0 || x >= sizeMm.x) return null;
      numX += 2n;
    } else if (chosenAxis === 1) {
      y += sy;
      if (y < 0 || y >= sizeMm.y) return null;
      numY += 2n;
    } else if (chosenAxis === 2) {
      z += sz;
      if (z < 0 || z >= sizeMm.z) return null;
      numZ += 2n;
    } else {
      return null;
    }

    if (Boolean(solid(x, y, z))) {
      return { x, y, z };
    }
  }

  return null;
}

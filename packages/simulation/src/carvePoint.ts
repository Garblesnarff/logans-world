import type { Vec3Mm } from "./breakable";

export interface Vec3Direction {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export type SolidPredicate = (x: number, y: number, z: number) => boolean;

/** Upper bound per axis matching breakable.ts (MAX_EXTENT_MM = 4096). */
export const MAX_CARVE_EXTENT_MM = 4096;

// Reusable 8-byte buffer for lossless IEEE-754 float64 bit decomposition.
const FLOAT64_VIEW = new DataView(new ArrayBuffer(8));
// Inside a <= 4096 grid, max numerator is 2 * 4095 + 1 = 8191 < 2^13.
// Any axis smaller than 2^-20 of the dominant axis can never step before exit.
const MAX_EFFECTIVE_EXP_GAP = 20;

interface DyadicMagnitude {
  readonly mantissa: bigint;
  readonly exponent: number;
  readonly effectiveExponent: number;
}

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
    isValidVec3Int(value) &&
    value.x >= 1 &&
    value.x <= MAX_CARVE_EXTENT_MM &&
    value.y >= 1 &&
    value.y <= MAX_CARVE_EXTENT_MM &&
    value.z >= 1 &&
    value.z <= MAX_CARVE_EXTENT_MM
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

/**
 * Losslessly decomposes a finite non-zero IEEE-754 float64 magnitude into an exact
 * dyadic rational `mantissa * 2^exponent` with `mantissa > 0n`.
 */
function decomposeFloat64Magnitude(absValue: number): DyadicMagnitude | null {
  if (absValue === 0 || !Number.isFinite(absValue)) {
    return null;
  }

  FLOAT64_VIEW.setFloat64(0, absValue, false);
  const bits = FLOAT64_VIEW.getBigUint64(0, false);
  const expBits = Number((bits >> 52n) & 0x7ffn);
  const fracBits = bits & ((1n << 52n) - 1n);

  let mantissa: bigint;
  let exponent: number;

  if (expBits === 0) {
    // Subnormal: value = fracBits * 2^-1074
    mantissa = fracBits;
    exponent = -1074;
  } else {
    // Normal: value = (2^52 + fracBits) * 2^(expBits - 1023 - 52)
    mantissa = (1n << 52n) | fracBits;
    exponent = expBits - 1075;
  }

  const bitLength = mantissa.toString(2).length;
  return {
    mantissa,
    exponent,
    effectiveExponent: exponent + bitLength - 1,
  };
}

/**
 * Converts finite float64 direction components into exact scaled BigInt magnitudes
 * sharing a common power-of-two denominator, preserving exact IEEE-754 ratios with
 * zero quantization error.
 */
function exactDirectionMagnitudes(direction: Vec3Direction): {
  ax: bigint;
  ay: bigint;
  az: bigint;
} {
  const dx = decomposeFloat64Magnitude(Math.abs(direction.x));
  const dy = decomposeFloat64Magnitude(Math.abs(direction.y));
  const dz = decomposeFloat64Magnitude(Math.abs(direction.z));

  const active = [dx, dy, dz].filter(
    (entry): entry is DyadicMagnitude => entry !== null,
  );
  if (active.length === 0) {
    return { ax: 0n, ay: 0n, az: 0n };
  }

  let maxEffectiveExp = active[0].effectiveExponent;
  for (let i = 1; i < active.length; i++) {
    if (active[i].effectiveExponent > maxEffectiveExp) {
      maxEffectiveExp = active[i].effectiveExponent;
    }
  }

  const keep = (entry: DyadicMagnitude | null): DyadicMagnitude | null =>
    entry !== null &&
    maxEffectiveExp - entry.effectiveExponent <= MAX_EFFECTIVE_EXP_GAP
      ? entry
      : null;

  const kx = keep(dx);
  const ky = keep(dy);
  const kz = keep(dz);

  let minExp = Number.POSITIVE_INFINITY;
  for (const entry of [kx, ky, kz]) {
    if (entry !== null && entry.exponent < minExp) {
      minExp = entry.exponent;
    }
  }

  const scale = (entry: DyadicMagnitude | null): bigint =>
    entry === null ? 0n : entry.mantissa << BigInt(entry.exponent - minExp);

  return {
    ax: scale(kx),
    ay: scale(ky),
    az: scale(kz),
  };
}

/**
 * Exact upper bound on the number of cells visited by bounded 6-connected integer
 * grid traversal across a grid of dimensions `sizeMm` (capped at MAX_CARVE_EXTENT_MM = 4096
 * per axis):
 * (sizeMm.x - 1) + (sizeMm.y - 1) + (sizeMm.z - 1) + 1 = sizeMm.x + sizeMm.y + sizeMm.z - 2.
 * Returns 0 for invalid or oversized grids.
 */
export function maxCarveTraversalCells(sizeMm: Vec3Mm): number {
  if (!isValidPositiveSize(sizeMm)) {
    return 0;
  }
  return sizeMm.x + sizeMm.y + sizeMm.z - 2;
}

/**
 * Given an accepted local contact cell in [0, sizeMm - 1], actual travel direction,
 * prop grid size in integer mm (capped at MAX_CARVE_EXTENT_MM = 4096 per axis), and
 * a `solid(x, y, z)` occupancy predicate, marches along the ray from the contact cell
 * center using exact-rational 3D DDA traversal and returns the first intact cell where
 * `solid(x, y, z)` is true, or `null` if none is hit or inputs are invalid.
 *
 * Tie-breaking and float guarantees:
 * - Each direction component is decomposed losslessly from its IEEE-754 float64 value
 *   into an exact dyadic rational (no quantization), and boundary crossings are compared
 *   exactly in BigInt arithmetic.
 * - Exact crossing ties always break deterministically in axis order X < Y < Z,
 *   preserving 6-connected traversal so rays never leak through diagonal corners.
 * - Any two directions whose IEEE-754 float64 components are exact positive multiples of
 *   each other (e.g. `{1, 3, 0}`, `{0.5, 1.5, 0}`, `{1/√10, 3/√10, 0}`) have identical
 *   exact ratios and are guaranteed to take the exact same path.
 * - For float directions whose components are not exact multiples due to IEEE-754 rounding
 *   (e.g. `0.1` vs `0.3`, where `3 * 0.1 !== 0.3` in float64), traversal follows the exact
 *   mathematical ray of the supplied IEEE-754 values without any epsilon tolerance.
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

  const { ax, ay, az } = exactDirectionMagnitudes(direction);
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

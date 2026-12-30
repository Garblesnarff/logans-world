import {
  breakableConfig,
  stepBreakables,
  type BreakableConfig,
  type BreakableHit,
  type BreakableState,
  type BreakableStepResult,
  type Vec3Mm,
} from "./breakable";
import type { Slot } from "./world";

export interface PropStrikeSegment {
  /** Stable attack identifier mapped to #58 BreakableHit.hitId. */
  readonly attackId: string;
  /** Attacking player slot (1 or 2). */
  readonly slot: Slot;
  /** Swept segment start in integer world millimetres (may be negative). */
  readonly startMm: Vec3Mm;
  /** Swept segment end in integer world millimetres (may be negative). */
  readonly endMm: Vec3Mm;
  /** Optional per-strike cut radius override in integer mm (forwarded to #58). */
  readonly cutRadiusMm?: number;
}

export interface PropBoundsMm {
  readonly propId: string;
  /** Axis-aligned bounding box minimum corner in integer world millimetres (may be negative). */
  readonly minMm: Vec3Mm;
  /** Axis-aligned bounding box extent in positive integer millimetres (matches #58 sizeMm). */
  readonly sizeMm: Vec3Mm;
  /** Optional broken flag; already-broken props are skipped. */
  readonly broken?: boolean;
}

export interface PropContact {
  readonly attackId: string;
  readonly slot: Slot;
  readonly propId: string;
  /** Local impact point in integer mm, clamped to [0, sizeMm[axis] - 1]. */
  readonly pointMm: Vec3Mm;
  /** World impact point in integer mm. */
  readonly worldPointMm: Vec3Mm;
  /** True when startMm was already inside or on the boundary of the prop bounds. */
  readonly startedInside: boolean;
  /** Exact rational hit parameter t = tNumerator / tDenominator in [0, 1]. */
  readonly tNumerator: bigint;
  readonly tDenominator: bigint;
  /** Ready-to-consume #58 BreakableHit. */
  readonly hit: BreakableHit;
}

export interface PropContactsResult {
  readonly hits: readonly BreakableHit[];
  readonly contacts: readonly PropContact[];
}

export interface PropContactsStepResult extends BreakableStepResult {
  readonly hits: readonly BreakableHit[];
  readonly contacts: readonly PropContact[];
}

interface ExactHit {
  readonly tNum: bigint;
  readonly tDen: bigint;
  readonly startedInside: boolean;
  readonly pointMm: Vec3Mm;
  readonly worldPointMm: Vec3Mm;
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
    isValidVec3Int(value) && value.x >= 1 && value.y >= 1 && value.z >= 1
  );
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Compares two rationals aNum/aDen and bNum/bDen where aDen > 0n and bDen > 0n.
 */
function compareRational(
  aNum: bigint,
  aDen: bigint,
  bNum: bigint,
  bDen: bigint,
): number {
  const lhs = aNum * bDen;
  const rhs = bNum * aDen;
  return lhs < rhs ? -1 : lhs > rhs ? 1 : 0;
}

/**
 * Rounds an exact non-negative rational num/den (den > 0n) to the nearest integer (half-up)
 * and clamps to [0, size - 1].
 */
function roundAndClampLocalCoord(
  localNum: bigint,
  den: bigint,
  size: number,
): number {
  const rounded =
    localNum <= 0n ? 0 : Number((localNum * 2n + den) / (den * 2n));
  if (rounded < 0) return 0;
  if (rounded >= size) return size - 1;
  return rounded;
}

/**
 * Exact integer-rational slab intersection between segment [startMm, endMm] and
 * axis-aligned box [minMm, minMm + sizeMm]. Handles start-inside, grazing faces/edges/corners,
 * zero-length segments, negative world coordinates, and clamps exact max-face hits to size - 1.
 */
function intersectSegmentWithBox(
  startMm: Vec3Mm,
  endMm: Vec3Mm,
  minMm: Vec3Mm,
  sizeMm: Vec3Mm,
): ExactHit | null {
  let tMinNum = 0n;
  let tMinDen = 1n;
  let tMaxNum = 1n;
  let tMaxDen = 1n;

  const axes: readonly [number, number, number, number][] = [
    [startMm.x, endMm.x, minMm.x, sizeMm.x],
    [startMm.y, endMm.y, minMm.y, sizeMm.y],
    [startMm.z, endMm.z, minMm.z, sizeMm.z],
  ];

  let startedInside = true;

  for (const [s, e, bMin, size] of axes) {
    const bMax = bMin + size;
    if (s < bMin || s > bMax) {
      startedInside = false;
    }

    const d = e - s;
    if (d === 0) {
      if (s < bMin || s > bMax) {
        return null;
      }
      continue;
    }

    let enterNum: bigint;
    let exitNum: bigint;
    let den: bigint;

    if (d > 0) {
      enterNum = BigInt(bMin - s);
      exitNum = BigInt(bMax - s);
      den = BigInt(d);
    } else {
      enterNum = BigInt(s - bMax);
      exitNum = BigInt(s - bMin);
      den = BigInt(-d);
    }

    if (compareRational(enterNum, den, tMinNum, tMinDen) > 0) {
      tMinNum = enterNum;
      tMinDen = den;
    }
    if (compareRational(exitNum, den, tMaxNum, tMaxDen) < 0) {
      tMaxNum = exitNum;
      tMaxDen = den;
    }

    if (compareRational(tMinNum, tMinDen, tMaxNum, tMaxDen) > 0) {
      return null;
    }
  }

  // Exact local coordinates at t = tMinNum / tMinDen, rounded and clamped to [0, size - 1].
  const localX = roundAndClampLocalCoord(
    BigInt(startMm.x - minMm.x) * tMinDen + tMinNum * BigInt(endMm.x - startMm.x),
    tMinDen,
    sizeMm.x,
  );
  const localY = roundAndClampLocalCoord(
    BigInt(startMm.y - minMm.y) * tMinDen + tMinNum * BigInt(endMm.y - startMm.y),
    tMinDen,
    sizeMm.y,
  );
  const localZ = roundAndClampLocalCoord(
    BigInt(startMm.z - minMm.z) * tMinDen + tMinNum * BigInt(endMm.z - startMm.z),
    tMinDen,
    sizeMm.z,
  );

  const pointMm: Vec3Mm = { x: localX, y: localY, z: localZ };
  const worldPointMm: Vec3Mm = {
    x: minMm.x + localX,
    y: minMm.y + localY,
    z: minMm.z + localZ,
  };

  return {
    tNum: tMinNum,
    tDen: tMinDen,
    startedInside,
    pointMm,
    worldPointMm,
  };
}

function isValidStrike(strike: unknown): strike is PropStrikeSegment {
  if (!isPlainObject(strike)) return false;
  if (typeof strike.attackId !== "string" || strike.attackId.trim().length === 0) {
    return false;
  }
  if (strike.slot !== 1 && strike.slot !== 2) {
    return false;
  }
  if (!isValidVec3Int(strike.startMm) || !isValidVec3Int(strike.endMm)) {
    return false;
  }
  return true;
}

function isValidPropBounds(prop: unknown): prop is PropBoundsMm {
  if (!isPlainObject(prop)) return false;
  if (typeof prop.propId !== "string" || prop.propId.trim().length === 0) {
    return false;
  }
  if (!isValidVec3Int(prop.minMm) || !isValidPositiveSize(prop.sizeMm)) {
    return false;
  }
  return true;
}

/**
 * Pure adapter from swept integer world-mm strike segments and axis-aligned prop bounds
 * to #58 BreakableHit records.
 * - Selects the nearest intact prop along each segment (deterministic tie-break by propId).
 * - Skips already-broken props (from PropBoundsMm.broken or optional BreakableState).
 * - Deduplicates repeated attackIds within the same tick and produces order-independent
 *   results even when strikes or props are shuffled.
 * - Clamps exact max-face hits to [0, sizeMm - 1] in local integer mm.
 */
export function resolvePropContacts(
  strikes: readonly PropStrikeSegment[],
  props: readonly PropBoundsMm[],
  state?: BreakableState,
): PropContactsResult {
  if (!Array.isArray(strikes) || !Array.isArray(props)) {
    return { hits: [], contacts: [] };
  }

  const brokenPropIds = new Set<string>();
  if (state) {
    for (const propState of state.props) {
      if (propState.broken) {
        brokenPropIds.add(propState.propId);
      }
    }
  }

  const intactProps: PropBoundsMm[] = [];
  for (const prop of props) {
    if (!isValidPropBounds(prop)) continue;
    if (prop.broken === true || brokenPropIds.has(prop.propId)) continue;
    intactProps.push(prop);
  }

  if (intactProps.length === 0) {
    return { hits: [], contacts: [] };
  }

  // Canonical prop ordering ensures tie-breaking is completely independent of input order.
  intactProps.sort((a, b) => compareStrings(a.propId, b.propId));

  const validStrikes: PropStrikeSegment[] = [];
  for (const strike of strikes) {
    if (isValidStrike(strike)) {
      validStrikes.push(strike);
    }
  }

  // Canonical strike ordering ensures shuffled strike arrays produce identical hits.
  validStrikes.sort((a, b) => {
    return (
      compareStrings(a.attackId, b.attackId) ||
      a.slot - b.slot ||
      a.startMm.x - b.startMm.x ||
      a.startMm.y - b.startMm.y ||
      a.startMm.z - b.startMm.z ||
      a.endMm.x - b.endMm.x ||
      a.endMm.y - b.endMm.y ||
      a.endMm.z - b.endMm.z ||
      (a.cutRadiusMm ?? -1) - (b.cutRadiusMm ?? -1)
    );
  });

  const seenAttackIds = new Set<string>();
  const contacts: PropContact[] = [];
  const hits: BreakableHit[] = [];

  for (const strike of validStrikes) {
    if (seenAttackIds.has(strike.attackId)) {
      continue;
    }

    let bestProp: PropBoundsMm | null = null;
    let bestHit: ExactHit | null = null;

    for (const prop of intactProps) {
      const candidate = intersectSegmentWithBox(
        strike.startMm,
        strike.endMm,
        prop.minMm,
        prop.sizeMm,
      );
      if (candidate === null) continue;

      if (bestHit === null || bestProp === null) {
        bestProp = prop;
        bestHit = candidate;
        continue;
      }

      const cmp = compareRational(
        candidate.tNum,
        candidate.tDen,
        bestHit.tNum,
        bestHit.tDen,
      );
      if (
        cmp < 0 ||
        (cmp === 0 && compareStrings(prop.propId, bestProp.propId) < 0)
      ) {
        bestProp = prop;
        bestHit = candidate;
      }
    }

    if (bestProp === null || bestHit === null) {
      continue;
    }

    seenAttackIds.add(strike.attackId);

    const hit: BreakableHit =
      strike.cutRadiusMm !== undefined
        ? {
            propId: bestProp.propId,
            hitId: strike.attackId,
            pointMm: bestHit.pointMm,
            slot: strike.slot,
            cutRadiusMm: strike.cutRadiusMm,
          }
        : {
            propId: bestProp.propId,
            hitId: strike.attackId,
            pointMm: bestHit.pointMm,
            slot: strike.slot,
          };

    hits.push(hit);
    contacts.push({
      attackId: strike.attackId,
      slot: strike.slot,
      propId: bestProp.propId,
      pointMm: bestHit.pointMm,
      worldPointMm: bestHit.worldPointMm,
      startedInside: bestHit.startedInside,
      tNumerator: bestHit.tNum,
      tDenominator: bestHit.tDen,
      hit,
    });
  }

  return { hits, contacts };
}

/**
 * Convenience composition: resolves swept strike segments against prop bounds
 * and feeds the resulting #58 BreakableHits into stepBreakables.
 */
export function stepPropContacts(
  state: BreakableState,
  strikes: readonly PropStrikeSegment[],
  props: readonly PropBoundsMm[],
  config: BreakableConfig = breakableConfig,
): PropContactsStepResult {
  const { hits, contacts } = resolvePropContacts(strikes, props, state);
  const step = stepBreakables(state, hits, config);
  return {
    ...step,
    hits,
    contacts,
  };
}

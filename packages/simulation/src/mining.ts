import { mining } from "@logans-world/content";
import {
  breakableConfig,
  createBreakables,
  readBreakable,
  type BreakableConfig,
  type BreakableEvent,
  type BreakablePropSpec,
  type BreakableState,
  type Vec3Mm,
} from "./breakable";
import { resolveCarvePoint } from "./carvePoint";
import type { Vec2XZ } from "./caster";
import {
  resolvePropContacts,
  stepPropContacts,
  type PropBoundsMm,
  type PropContact,
  type PropStrikeSegment,
} from "./propContacts";
import type { Slot } from "./world";

const SLOTS: readonly Slot[] = [1, 2];
const DEFAULT_FACING: Vec2XZ = { x: 0, z: -1 };

export type MiningConfig = typeof mining;

export type SwingPhase = "idle" | "windup" | "strike" | "recover";

export interface MiningPropSpec extends BreakablePropSpec {
  /** Axis-aligned world minimum corner in integer millimetres. */
  readonly minMm: Vec3Mm;
}

export interface MiningPlayerInput {
  readonly slot: Slot;
  /** World foot position in metres (Y up, -Z forward). */
  readonly x: number;
  readonly y?: number;
  readonly z: number;
  /** Facing direction on the world XZ plane (normalized defensively). */
  readonly facingX: number;
  readonly facingZ: number;
  /** Optional movement input on the XZ plane; ignored and reported while rooted. */
  readonly moveX?: number;
  readonly moveZ?: number;
  /** Whether this player currently holds the golden pickaxe. */
  readonly hasPickaxe: boolean;
  /** Rising edge to start a pickaxe swing. */
  readonly swingPressed?: boolean;
  /** Stable swing identifier for deduplication; defaults to deterministic per-slot ID. */
  readonly swingId?: string;
  /** True while dodging; cancels an active swing before the strike tick. */
  readonly dodging?: boolean;
  /** True if hit on this tick; cancels an active swing before the strike tick. */
  readonly hit?: boolean;
}

export interface SlotSwingState {
  readonly slot: Slot;
  readonly phase: SwingPhase;
  readonly swingId: string | null;
  /** Zero-based tick age within the active swing, or -1 when idle. */
  readonly age: number;
  /** Next auto-generated swing sequence number for this slot. */
  readonly nextSeq: number;
  /** Prop ID that the strike will hit, published on wind-up so the view can turn the hero, or null. */
  readonly aimTargetPropId: string | null;
  /** True while the hero is rooted by an active swing (from press through strike tick). */
  readonly rooted: boolean;
}

export interface PillarCoverRecord {
  readonly propId: string;
  readonly centre: Vec2XZ;
  readonly radius: number;
  readonly height: number;
}

export interface CarvedSphereRecord {
  readonly propId: string;
  readonly xMm: number;
  readonly yMm: number;
  readonly zMm: number;
  readonly radiusMm: number;
}

export interface MiningState {
  readonly breakables: BreakableState;
  readonly swings: readonly SlotSwingState[];
  readonly goldBySlot: Readonly<Record<Slot, number>>;
  readonly partyGold: number;
  readonly covers: readonly PillarCoverRecord[];
  readonly seenSwingIds: readonly string[];
  readonly carvedSpheres: readonly CarvedSphereRecord[];
}

export interface MiningSwingStartedEvent {
  readonly type: "swingStarted";
  readonly slot: Slot;
  readonly swingId: string;
  readonly aimTargetPropId: string | null;
}

export interface MiningSwingCancelledEvent {
  readonly type: "swingCancelled";
  readonly slot: Slot;
  readonly swingId: string;
  readonly reason: "dodge" | "hit";
  readonly age: number;
}

export interface MiningSwingRejectedEvent {
  readonly type: "swingRejected";
  readonly slot: Slot;
  readonly swingId: string | null;
  readonly reason: "no_pickaxe" | "already_swinging" | "duplicate_swing";
}

export interface MiningSwingStruckEvent {
  readonly type: "swingStruck";
  readonly slot: Slot;
  readonly swingId: string;
  readonly segment: PropStrikeSegment;
  readonly hitPropId: string | null;
}

export interface MiningShotBlockedEvent {
  readonly type: "shotBlocked";
  readonly attackId: string;
  readonly slot: Slot;
  readonly propId: string;
  readonly material: "ore";
  readonly reason: "ore_requires_pickaxe";
}

export interface MiningGoldGainedEvent {
  readonly type: "goldGained";
  readonly slot: Slot;
  readonly amount: number;
  readonly reason: "ore_cut" | "ore_break_bonus";
  readonly propId: string;
  readonly hitId: string;
  readonly playerGold: number;
  readonly partyGold: number;
}

export interface MiningPillarCollapsedEvent {
  readonly type: "collapsed";
  readonly propId: string;
  readonly hitId: string;
  readonly cover: PillarCoverRecord;
}

export type MiningEvent =
  | BreakableEvent
  | MiningSwingStartedEvent
  | MiningSwingCancelledEvent
  | MiningSwingRejectedEvent
  | MiningSwingStruckEvent
  | MiningShotBlockedEvent
  | MiningGoldGainedEvent
  | MiningPillarCollapsedEvent;

export interface MiningStepResult {
  readonly state: MiningState;
  readonly events: readonly MiningEvent[];
  /** Raw contacts returned by propContacts.ts on this tick. */
  readonly contacts: readonly PropContact[];
  /** Whether each hero slot is rooted on this tick (from press until after strike). */
  readonly rootedBySlot: Readonly<Record<Slot, boolean>>;
  /** Whether non-zero movement input was ignored on this tick due to being rooted. */
  readonly movementIgnoredBySlot: Readonly<Record<Slot, boolean>>;
}

export interface MiningTickInput {
  readonly players: readonly MiningPlayerInput[];
  readonly thrownShots?: readonly PropStrikeSegment[];
}

/**
 * Builds the combined BreakableConfig containing the default breakable materials
 * plus data-driven `ore` and `pillar` materials from mining.json.
 */
export function buildMiningBreakableConfig(
  config: MiningConfig = mining,
): BreakableConfig {
  const oreSize = {
    x: config.oreSizeMm,
    y: config.oreSizeMm,
    z: config.oreSizeMm,
  };
  const pillarSize = {
    x: config.pillarSizeMm,
    y: config.pillarSizeMm,
    z: config.pillarSizeMm,
  };

  return readBreakable({
    version: 1,
    maxCutRadiusMm: Math.max(
      breakableConfig.maxCutRadiusMm,
      config.pickaxeCutRadiusMm,
      config.oreCutRadiusMm,
      config.pillarCutRadiusMm,
    ),
    maxReplaysPerProp: breakableConfig.maxReplaysPerProp,
    materials: {
      ...breakableConfig.materials,
      ore: {
        sizeMm: oreSize,
        cutRadiusMm: config.oreCutRadiusMm,
        maxIntegrity: config.oreMaxIntegrity,
        integrityLossPerHit: config.oreIntegrityLossPerHit,
      },
      pillar: {
        sizeMm: pillarSize,
        cutRadiusMm: config.pillarCutRadiusMm,
        maxIntegrity: config.pillarMaxIntegrity,
        integrityLossPerHit: config.pillarIntegrityLossPerHit,
      },
    },
  });
}

export const miningBreakableConfig: BreakableConfig =
  buildMiningBreakableConfig(mining);

const AIM_EPSILON = 1e-9;
const DEG_TO_RAD = Math.PI / 180;

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function normalizeFacing(fx: number, fz: number): Vec2XZ {
  if (!Number.isFinite(fx) || !Number.isFinite(fz)) {
    return DEFAULT_FACING;
  }
  const len = Math.hypot(fx, fz);
  if (len <= 0 || !Number.isFinite(len)) {
    return DEFAULT_FACING;
  }
  return { x: fx / len, z: fz / len };
}

function buildPropBounds(
  props: readonly MiningPropSpec[],
  breakables: BreakableState,
  bConfig: BreakableConfig,
): PropBoundsMm[] {
  const brokenIds = new Set<string>();
  for (const p of breakables.props) {
    if (p.broken) brokenIds.add(p.propId);
  }

  return props.map((prop) => {
    const mat = bConfig.materials[prop.material];
    const sizeMm = mat
      ? { x: mat.sizeMm.x, y: mat.sizeMm.y, z: mat.sizeMm.z }
      : { x: 512, y: 512, z: 512 };
    return {
      propId: prop.propId,
      minMm: { x: prop.minMm.x, y: prop.minMm.y, z: prop.minMm.z },
      sizeMm,
      broken: brokenIds.has(prop.propId),
    };
  });
}

interface AimHelpTarget {
  readonly propId: string;
  readonly aimFacing: Vec2XZ;
}

function segmentHitsPropXZ(
  px: number,
  pz: number,
  dirX: number,
  dirZ: number,
  reach: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): boolean {
  let tMin = 0;
  let tMax = reach;
  for (const [o, d, lo, hi] of [
    [px, dirX, minX, maxX],
    [pz, dirZ, minZ, maxZ],
  ] as const) {
    if (Math.abs(d) <= AIM_EPSILON) {
      if (o < lo || o > hi) return false;
    } else {
      let t1 = (lo - o) / d;
      let t2 = (hi - o) / d;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return false;
    }
  }
  return tMax >= 0 && tMin <= reach;
}

function clampDirectionToArc(
  ux: number,
  uz: number,
  fx: number,
  fz: number,
  halfArcRad: number,
): { readonly x: number; readonly z: number } {
  const cross = fx * uz - fz * ux;
  const dot = fx * ux + fz * uz;
  const delta = Math.atan2(cross, dot);
  if (Math.abs(delta) <= halfArcRad) {
    return { x: ux, z: uz };
  }
  const clamped = Math.sign(delta) * halfArcRad;
  const c = Math.cos(clamped);
  const s = Math.sin(clamped);
  return {
    x: fx * c - fz * s,
    z: fx * s + fz * c,
  };
}

/**
 * Selects the nearest unbroken mineable prop inside `aimHelpReachMetres` and
 * `aimHelpArcDegrees` in front of the hero. Ties in distance go to the lower propId.
 * Hit testing uses the 1 mm surface inset so strikes near max reach never miss; when
 * deeper inside reach, aim-help steers up to `pickaxeCutRadiusMm` inside the prop
 * (clamped to `aimHelpArcDegrees / 2`) so side hits carve a full-size hole.
 */
function findAimHelpTarget(
  player: MiningPlayerInput,
  propBounds: readonly PropBoundsMm[],
  config: MiningConfig,
): AimHelpTarget | null {
  if (config.aimHelpReachMetres <= 0 || config.aimHelpArcDegrees <= 0) {
    return null;
  }
  const px = Number.isFinite(player.x) ? player.x : 0;
  const py =
    player.y !== undefined && Number.isFinite(player.y) ? player.y : 0;
  const pz = Number.isFinite(player.z) ? player.z : 0;
  const startY = Math.round((py + config.strikeHeightMetres) * 1000);
  const facing = normalizeFacing(player.facingX, player.facingZ);
  const halfArcRad = (config.aimHelpArcDegrees * DEG_TO_RAD) / 2;
  const minDot = Math.cos(halfArcRad) - AIM_EPSILON;

  let bestPropId: string | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  let bestAimFacing: Vec2XZ = facing;

  for (const prop of propBounds) {
    if (prop.broken) continue;
    const minY = prop.minMm.y;
    const maxY = prop.minMm.y + prop.sizeMm.y;
    if (startY < minY || startY > maxY) continue;

    const minX = prop.minMm.x / 1000;
    const maxX = (prop.minMm.x + prop.sizeMm.x) / 1000;
    const minZ = prop.minMm.z / 1000;
    const maxZ = (prop.minMm.z + prop.sizeMm.z) / 1000;

    const nearX = clamp(px, minX, maxX);
    const nearZ = clamp(pz, minZ, maxZ);
    const dx = nearX - px;
    const dz = nearZ - pz;
    const dist = Math.hypot(dx, dz);

    if (dist > config.aimHelpReachMetres + AIM_EPSILON) continue;

    if (dist > AIM_EPSILON && config.aimHelpArcDegrees < 360) {
      const dot = (dx / dist) * facing.x + (dz / dist) * facing.z;
      if (dot < minDot) continue;
    }

    const isCloser = dist < bestDist - AIM_EPSILON;
    const isTieWithLowerId =
      Math.abs(dist - bestDist) <= AIM_EPSILON &&
      bestPropId !== null &&
      prop.propId < bestPropId;

    if (bestPropId === null || isCloser || isTieWithLowerId) {
      bestPropId = prop.propId;
      bestDist = dist;

      // Try aiming deeper inside the prop (up to cut radius) so side hits cut full-size holes,
      // clamped to aimHelpArcDegrees / 2 and verified to still hit the prop within reach.
      const cutInset = config.pickaxeCutRadiusMm / 1000;
      const deepInsetX = Math.min(cutInset, (maxX - minX) * 0.25);
      const deepInsetZ = Math.min(cutInset, (maxZ - minZ) * 0.25);
      const deepAimX = clamp(px, minX + deepInsetX, maxX - deepInsetX);
      const deepAimZ = clamp(pz, minZ + deepInsetZ, maxZ - deepInsetZ);
      const ddx = deepAimX - px;
      const ddz = deepAimZ - pz;
      const dlen = Math.hypot(ddx, ddz);

      let chosen: Vec2XZ | null = null;
      if (dlen > AIM_EPSILON && dlen <= config.reachMetres - 0.002) {
        let dir: Vec2XZ = { x: ddx / dlen, z: ddz / dlen };
        if (config.aimHelpArcDegrees < 360) {
          dir = clampDirectionToArc(dir.x, dir.z, facing.x, facing.z, halfArcRad);
        }
        if (
          segmentHitsPropXZ(
            px,
            pz,
            dir.x,
            dir.z,
            config.reachMetres - 0.002,
            minX + 0.001,
            maxX - 0.001,
            minZ + 0.001,
            maxZ - 0.001,
          )
        ) {
          chosen = dir;
        }
      }

      if (chosen !== null) {
        bestAimFacing = chosen;
      } else {
        // Fallback near max reach: nudge 1 mm inside the box face/corner without losing reach.
        const insetX = Math.min(0.001, (maxX - minX) * 0.25);
        const insetZ = Math.min(0.001, (maxZ - minZ) * 0.25);
        const aimX = clamp(px, minX + insetX, maxX - insetX);
        const aimZ = clamp(pz, minZ + insetZ, maxZ - insetZ);
        const adx = aimX - px;
        const adz = aimZ - pz;
        const alen = Math.hypot(adx, adz);
        if (alen > AIM_EPSILON) {
          bestAimFacing = { x: adx / alen, z: adz / alen };
        } else {
          const cx = (minX + maxX) * 0.5 - px;
          const cz = (minZ + maxZ) * 0.5 - pz;
          const clen = Math.hypot(cx, cz);
          bestAimFacing =
            clen > AIM_EPSILON ? { x: cx / clen, z: cz / clen } : facing;
        }
      }
    }
  }

  return bestPropId === null
    ? null
    : { propId: bestPropId, aimFacing: bestAimFacing };
}

function buildPickaxeStrikeSegment(
  player: MiningPlayerInput,
  swingId: string,
  config: MiningConfig,
  facingOverride?: Vec2XZ,
): PropStrikeSegment {
  const px = Number.isFinite(player.x) ? player.x : 0;
  const py =
    player.y !== undefined && Number.isFinite(player.y) ? player.y : 0;
  const pz = Number.isFinite(player.z) ? player.z : 0;
  const facing = facingOverride ?? normalizeFacing(player.facingX, player.facingZ);

  const startY = Math.round((py + config.strikeHeightMetres) * 1000);
  return {
    attackId: swingId,
    slot: player.slot,
    startMm: {
      x: Math.round(px * 1000),
      y: startY,
      z: Math.round(pz * 1000),
    },
    endMm: {
      x: Math.round((px + facing.x * config.reachMetres) * 1000),
      y: startY,
      z: Math.round((pz + facing.z * config.reachMetres) * 1000),
    },
    cutRadiusMm: config.pickaxeCutRadiusMm,
  };
}

/**
 * Returns the exact prop ID that a pickaxe strike from `player` will hit
 * (using the same aim-help facing and `resolvePropContacts` sweep as the strike tick).
 */
function previewStrikeHitPropId(
  player: MiningPlayerInput,
  propBounds: readonly PropBoundsMm[],
  breakables: BreakableState,
  config: MiningConfig,
): string | null {
  const aimTarget = findAimHelpTarget(player, propBounds, config);
  const previewSeg = buildPickaxeStrikeSegment(
    player,
    "__aim_preview__",
    config,
    aimTarget?.aimFacing,
  );
  const preview = resolvePropContacts([previewSeg], propBounds, breakables);
  return preview.contacts[0]?.propId ?? null;
}

function isVoxelSolid(
  x: number,
  y: number,
  z: number,
  spheres: readonly CarvedSphereRecord[],
): boolean {
  for (let i = 0; i < spheres.length; i++) {
    const s = spheres[i];
    const dx = x - s.xMm;
    const dy = y - s.yMm;
    const dz = z - s.zMm;
    if (dx * dx + dy * dy + dz * dz <= s.radiusMm * s.radiusMm) {
      return false;
    }
  }
  return true;
}

function resolveSegmentCarvePoint(
  pointMm: Vec3Mm,
  segment: PropStrikeSegment,
  sizeMm: Vec3Mm,
  propSpheres: readonly CarvedSphereRecord[],
): Vec3Mm | null {
  return resolveCarvePoint(
    pointMm,
    {
      x: segment.endMm.x - segment.startMm.x,
      y: segment.endMm.y - segment.startMm.y,
      z: segment.endMm.z - segment.startMm.z,
    },
    sizeMm,
    (x, y, z) => isVoxelSolid(x, y, z, propSpheres),
  );
}

/**
 * Ensures an accepted pickaxe strike will find a remaining solid voxel along its path.
 * 1. If an oblique corner graze passes through an earlier hole with no solid cells left
 *    along the original ray, redirects the segment toward the prop's centre clamped to
 *    `aimHelpArcDegrees / 2` and `reachMetres`, verified to hit the same `propId`.
 * 2. Fallback: starts strictly inside the target prop (never on a shared face with a
 *    neighbour) and marches toward the prop centre within `reachMetres`, verified to hit
 *    the same `propId`. This fallback may point outside `aimHelpArcDegrees / 2` and start
 *    away from the hero (within `reachMetres`) when the arc-clamped cone is empty.
 */
function ensureSolidCarveSegment(
  segment: PropStrikeSegment,
  contact: PropContact,
  propBounds: readonly PropBoundsMm[],
  propBoundsById: ReadonlyMap<string, PropBoundsMm>,
  breakables: BreakableState,
  propSpheres: readonly CarvedSphereRecord[],
  config: MiningConfig,
  facing?: { readonly x: number; readonly z: number },
): PropStrikeSegment {
  if (propSpheres.length === 0) return segment;
  const bounds = propBoundsById.get(contact.propId);
  if (!bounds) return segment;

  const origCell = resolveSegmentCarvePoint(
    contact.pointMm,
    segment,
    bounds.sizeMm,
    propSpheres,
  );
  if (origCell !== null) return segment;

  const centreX = bounds.minMm.x + Math.floor(bounds.sizeMm.x / 2);
  const centreZ = bounds.minMm.z + Math.floor(bounds.sizeMm.z / 2);
  const reachMm = Math.max(1, Math.round(config.reachMetres * 1000));
  const halfArcRad =
    config.aimHelpArcDegrees > 0
      ? ((config.aimHelpArcDegrees * Math.PI) / 180) / 2
      : 0;

  // 1. Original ray passed through an already-carved corner: aim toward prop centre within aim arc.
  const dx1 = centreX - segment.startMm.x;
  const dz1 = centreZ - segment.startMm.z;
  const len1 = Math.hypot(dx1, dz1);
  if (len1 > AIM_EPSILON) {
    let dir1 = { x: dx1 / len1, z: dz1 / len1 };
    if (facing && halfArcRad > 0) {
      dir1 = clampDirectionToArc(dir1.x, dir1.z, facing.x, facing.z, halfArcRad);
    }
    const cand: PropStrikeSegment = {
      ...segment,
      endMm: {
        x: Math.round(segment.startMm.x + dir1.x * reachMm),
        y: segment.startMm.y,
        z: Math.round(segment.startMm.z + dir1.z * reachMm),
      },
    };
    const check = resolvePropContacts([cand], propBounds, breakables);
    const hit = check.contacts[0];
    if (hit && hit.propId === contact.propId) {
      const cell = resolveSegmentCarvePoint(
        hit.pointMm,
        cand,
        bounds.sizeMm,
        propSpheres,
      );
      if (cell !== null) return cand;
    }
  }

  // 2. Fallback: start strictly inside the target prop (never on a shared face with a neighbour)
  //    and march toward prop centre while keeping both endpoints inside reachMetres.
  //    Note: this fallback can start away from the hero (up to reachMetres) and point outside
  //    aimHelpArcDegrees / 2 when the clamped cone contains no remaining solid voxels.
  const inX = Math.max(
    bounds.minMm.x + 1,
    Math.min(bounds.minMm.x + bounds.sizeMm.x - 1, contact.worldPointMm.x),
  );
  const inY = Math.max(
    bounds.minMm.y + 1,
    Math.min(bounds.minMm.y + bounds.sizeMm.y - 1, contact.worldPointMm.y),
  );
  const inZ = Math.max(
    bounds.minMm.z + 1,
    Math.min(bounds.minMm.z + bounds.sizeMm.z - 1, contact.worldPointMm.z),
  );

  const dx2 = centreX - inX;
  const dz2 = centreZ - inZ;
  const len2 = Math.hypot(dx2, dz2);
  if (len2 > AIM_EPSILON) {
    const dir2 = { x: dx2 / len2, z: dz2 / len2 };
    const rx = inX - segment.startMm.x;
    const rz = inZ - segment.startMm.z;
    const c = rx * rx + rz * rz - reachMm * reachMm;
    if (c <= 0) {
      const b = rx * dir2.x + rz * dir2.z;
      const tMax = -b + Math.sqrt(Math.max(0, b * b - c));
      let stepLen = Math.floor(Math.min(reachMm, tMax));
      while (stepLen >= 1) {
        const endX = Math.round(inX + dir2.x * stepLen);
        const endZ = Math.round(inZ + dir2.z * stepLen);
        if (Math.hypot(endX - segment.startMm.x, endZ - segment.startMm.z) <= reachMm) {
          const fallbackCand: PropStrikeSegment = {
            ...segment,
            startMm: { x: inX, y: inY, z: inZ },
            endMm: { x: endX, y: inY, z: endZ },
          };
          const fbCheck = resolvePropContacts([fallbackCand], propBounds, breakables);
          const fbHit = fbCheck.contacts[0];
          if (fbHit && fbHit.propId === contact.propId) {
            const fbCell = resolveSegmentCarvePoint(
              fbHit.pointMm,
              fallbackCand,
              bounds.sizeMm,
              propSpheres,
            );
            if (fbCell !== null) return fallbackCand;
          }
          break;
        }
        stepLen -= 1;
      }
    }
  }

  return segment;
}

/**
 * Creates the initial mining state for the given room props and validated balance config.
 */
export function createMining(
  props: readonly MiningPropSpec[],
  config: MiningConfig = mining,
): MiningState {
  const bConfig =
    config === mining
      ? miningBreakableConfig
      : buildMiningBreakableConfig(config);

  const breakables = createBreakables(
    props.map((p) => ({ propId: p.propId, material: p.material })),
    bConfig,
  );

  return {
    breakables,
    swings: SLOTS.map((slot) => ({
      slot,
      phase: "idle",
      swingId: null,
      age: -1,
      nextSeq: 1,
      aimTargetPropId: null,
      rooted: false,
    })),
    goldBySlot: { 1: 0, 2: 0 },
    partyGold: 0,
    covers: [],
    seenSwingIds: [],
    carvedSpheres: [],
  };
}

/**
 * Resets the mining state back to the exact initial state.
 */
export function resetMining(
  props: readonly MiningPropSpec[],
  config: MiningConfig = mining,
): MiningState {
  return createMining(props, config);
}

/**
 * Advances golden pickaxe swings, strike segments (via stepPropContacts), thrown-shot
 * ore protection, ore gold/bonus accounting, and pillar collapse cover publishing by one 60 Hz tick.
 */
export function stepMining(
  state: MiningState,
  props: readonly MiningPropSpec[],
  players: readonly MiningPlayerInput[],
  thrownShots: readonly PropStrikeSegment[] = [],
  config: MiningConfig = mining,
): MiningStepResult {
  const bConfig =
    config === mining
      ? miningBreakableConfig
      : buildMiningBreakableConfig(config);

  const totalSwingTicks =
    config.windupTicks + config.strikeTicks + config.recoverTicks;

  const propBounds = buildPropBounds(props, state.breakables, bConfig);
  const propSpecById = new Map<string, MiningPropSpec>(
    props.map((p) => [p.propId, p]),
  );
  const propBoundsById = new Map<string, PropBoundsMm>(
    propBounds.map((p) => [p.propId, p]),
  );

  const playerBySlot = new Map<Slot, MiningPlayerInput>();
  for (const player of players) {
    if (player.slot === 1 || player.slot === 2) {
      playerBySlot.set(player.slot, player);
    }
  }

  const prevSwingBySlot = new Map<Slot, SlotSwingState>();
  for (const s of state.swings) {
    prevSwingBySlot.set(s.slot, s);
  }

  const seenSwingIds: string[] = [...state.seenSwingIds];
  const seenSwingSet = new Set<string>(seenSwingIds);
  const events: MiningEvent[] = [];
  const nextSwings: SlotSwingState[] = [];
  const pickaxeStrikes: PropStrikeSegment[] = [];
  const strikeFacingById = new Map<string, { readonly x: number; readonly z: number }>();
  const rootedBySlot: Record<Slot, boolean> = { 1: false, 2: false };
  const movementIgnoredBySlot: Record<Slot, boolean> = { 1: false, 2: false };

  // 1. Advance per-slot swing state machines in deterministic slot order [1, 2].
  for (const slot of SLOTS) {
    const prev = prevSwingBySlot.get(slot) ?? {
      slot,
      phase: "idle" as const,
      swingId: null,
      age: -1,
      nextSeq: 1,
      aimTargetPropId: null,
      rooted: false,
    };
    const input = playerBySlot.get(slot);

    let phase: SwingPhase = prev.phase;
    let swingId: string | null = prev.swingId;
    let age = prev.age;
    let nextSeq = prev.nextSeq;
    let aimTargetPropId: string | null = prev.aimTargetPropId ?? null;

    if (phase !== "idle") {
      const nextAge = age + 1;

      if (nextAge >= totalSwingTicks) {
        phase = "idle";
        swingId = null;
        age = -1;
        aimTargetPropId = null;
      } else if (nextAge < config.windupTicks) {
        // Still in wind-up (before strike tick): dodge or hit cancels the swing.
        if (input?.hit === true || input?.dodging === true) {
          events.push({
            type: "swingCancelled",
            slot,
            swingId: swingId!,
            reason: input.hit === true ? "hit" : "dodge",
            age: nextAge,
          });
          phase = "idle";
          swingId = null;
          age = -1;
          aimTargetPropId = null;
        } else {
          age = nextAge;
          phase = "windup";
          if (input) {
            aimTargetPropId = previewStrikeHitPropId(
              input,
              propBounds,
              state.breakables,
              config,
            );
          }
        }
      } else if (nextAge === config.windupTicks) {
        // Strike tick! Produce a PropStrikeSegment (aim-assisted if a prop is in arc/reach).
        age = nextAge;
        phase = "strike";
        if (input && swingId !== null) {
          const aimTarget = findAimHelpTarget(input, propBounds, config);
          const seg = buildPickaxeStrikeSegment(
            input,
            swingId,
            config,
            aimTarget?.aimFacing,
          );
          const hitPreview = resolvePropContacts([seg], propBounds, state.breakables);
          aimTargetPropId = hitPreview.contacts[0]?.propId ?? null;
          pickaxeStrikes.push(seg);
          strikeFacingById.set(swingId, normalizeFacing(input.facingX, input.facingZ));
        }
      } else if (nextAge < config.windupTicks + config.strikeTicks) {
        age = nextAge;
        phase = "strike";
      } else {
        age = nextAge;
        phase = "recover";
        aimTargetPropId = null;
      }
    }

    // Handle new swing press if slot is idle (or reject if busy/no pickaxe/duplicate).
    if (input?.swingPressed === true) {
      const explicit = typeof input.swingId === "string" && input.swingId.trim().length > 0;
      // Explicit IDs can occupy a future generated sequence number.
      if (!explicit) {
        while (seenSwingSet.has(`pick-${slot}-${nextSeq}`)) nextSeq++;
      }
      const requestedId = explicit ? input.swingId! : `pick-${slot}-${nextSeq}`;

      if (!input.hasPickaxe) {
        events.push({
          type: "swingRejected",
          slot,
          swingId: requestedId,
          reason: "no_pickaxe",
        });
      } else if (phase !== "idle") {
        events.push({
          type: "swingRejected",
          slot,
          swingId: requestedId,
          reason: "already_swinging",
        });
      } else if (seenSwingSet.has(requestedId)) {
        events.push({
          type: "swingRejected",
          slot,
          swingId: requestedId,
          reason: "duplicate_swing",
        });
      } else if (input.hit === true || input.dodging === true) {
        // Cancelled immediately before strike tick on press tick if dodging/hit
        seenSwingSet.add(requestedId);
        seenSwingIds.push(requestedId);
        if (!explicit) nextSeq += 1;
        events.push({
          type: "swingCancelled",
          slot,
          swingId: requestedId,
          reason: input.hit === true ? "hit" : "dodge",
          age: 0,
        });
      } else {
        seenSwingSet.add(requestedId);
        seenSwingIds.push(requestedId);
        if (!explicit) nextSeq += 1;
        phase = "windup";
        swingId = requestedId;
        age = 0;
        aimTargetPropId = previewStrikeHitPropId(
          input,
          propBounds,
          state.breakables,
          config,
        );
        events.push({
          type: "swingStarted",
          slot,
          swingId: requestedId,
          aimTargetPropId,
        });
      }
    }

    const rooted =
      phase !== "idle" && age >= 0 && age < config.rootTicksAfterPress;
    rootedBySlot[slot] = rooted;
    const hasMoveInput =
      input !== undefined &&
      ((typeof input.moveX === "number" &&
        Number.isFinite(input.moveX) &&
        Math.abs(input.moveX) > AIM_EPSILON) ||
        (typeof input.moveZ === "number" &&
          Number.isFinite(input.moveZ) &&
          Math.abs(input.moveZ) > AIM_EPSILON));
    movementIgnoredBySlot[slot] = rooted && hasMoveInput;

    nextSwings.push({
      slot,
      phase,
      swingId,
      age,
      nextSeq,
      aimTargetPropId,
      rooted,
    });
  }

  // 2. Filter thrown shots against ore (thrown shots cannot damage ore; pickaxe damages all materials).

  const allowedThrownShots: PropStrikeSegment[] = [];
  if (Array.isArray(thrownShots) && thrownShots.length > 0) {
    const thrownPreview = resolvePropContacts(
      thrownShots,
      propBounds,
      state.breakables,
    );
    const blockedAttackIds = new Set<string>();

    const thrownMaterialById = new Map<string, string>();
    for (const contact of thrownPreview.contacts) {
      const spec = propSpecById.get(contact.propId);
      if (spec) {
        thrownMaterialById.set(contact.attackId, spec.material);
      }
      if (spec?.material === "ore") {
        blockedAttackIds.add(contact.attackId);
        events.push({
          type: "shotBlocked",
          attackId: contact.attackId,
          slot: contact.slot,
          propId: contact.propId,
          material: "ore",
          reason: "ore_requires_pickaxe",
        });
      }
    }

    for (const shot of thrownShots) {
      if (blockedAttackIds.has(shot.attackId)) continue;
      const material = thrownMaterialById.get(shot.attackId);
      const matCap = material ? bConfig.materials[material]?.cutRadiusMm : undefined;
      const baseThrown = Math.min(
        shot.cutRadiusMm ?? config.thrownCutRadiusMm,
        config.thrownCutRadiusMm,
      );
      const cutRadiusMm =
        matCap !== undefined ? Math.min(baseThrown, matCap) : baseThrown;
      allowedThrownShots.push({ ...shot, cutRadiusMm });
    }
  }

  const carvedSpheres: CarvedSphereRecord[] = state.carvedSpheres.map(
    (s) => ({ ...s }),
  );

  // Cap the tool radius by the material and ensure each accepted pickaxe hit reaches solid voxels.
  // Same-tick strikes resolve sequentially against workingSpheres so a second hero sees the first hero's hole.
  if (pickaxeStrikes.length) {
    const workingSpheres: CarvedSphereRecord[] = carvedSpheres.map((s) => ({ ...s }));
    const preview = resolvePropContacts(pickaxeStrikes, propBounds, state.breakables);
    for (const contact of preview.contacts) {
      const index = pickaxeStrikes.findIndex((s) => s.attackId === contact.attackId);
      if (index < 0) continue;
      const propSpheres = workingSpheres.filter((s) => s.propId === contact.propId);
      let seg = ensureSolidCarveSegment(
        pickaxeStrikes[index],
        contact,
        propBounds,
        propBoundsById,
        state.breakables,
        propSpheres,
        config,
        strikeFacingById.get(contact.attackId),
      );
      const material = propSpecById.get(contact.propId)?.material;
      if (material === "ore" || material === "pillar") {
        seg = {
          ...seg,
          cutRadiusMm: Math.min(
            config.pickaxeCutRadiusMm,
            bConfig.materials[material].cutRadiusMm,
          ),
        };
      }
      pickaxeStrikes[index] = seg;

      // Record this strike's planned carve sphere so a second same-tick strike on the same prop sees it.
      const bounds = propBoundsById.get(contact.propId);
      if (bounds) {
        const segCheck = resolvePropContacts([seg], propBounds, state.breakables);
        const segContact = segCheck.contacts[0];
        if (segContact && segContact.propId === contact.propId) {
          const cell = resolveSegmentCarvePoint(
            segContact.pointMm,
            seg,
            bounds.sizeMm,
            propSpheres,
          );
          if (cell) {
            workingSpheres.push({
              propId: contact.propId,
              xMm: cell.x,
              yMm: cell.y,
              zMm: cell.z,
              radiusMm: seg.cutRadiusMm ?? config.pickaxeCutRadiusMm,
            });
          }
        }
      }
    }
  }

  // Resolve simultaneous strikes together so only one hit earns the break bonus.
  const combinedStrikes = [...pickaxeStrikes, ...allowedThrownShots];
  const strikeById = new Map<string, PropStrikeSegment>(
    combinedStrikes.map((s) => [s.attackId, s]),
  );
  const propStep = stepPropContacts(
    state.breakables,
    combinedStrikes,
    propBounds,
    bConfig,
  );

  const contactByHitId = new Map<string, PropContact>(
    propStep.contacts.map((c) => [c.attackId, c]),
  );

  // Emit swingStruck for each pickaxe strike segment produced on this tick.
  for (const segment of pickaxeStrikes) {
    const contact = contactByHitId.get(segment.attackId);
    events.push({
      type: "swingStruck",
      slot: segment.slot,
      swingId: segment.attackId,
      segment,
      hitPropId: contact ? contact.propId : null,
    });
  }

  // 4. Process raw breakable events from stepPropContacts: award ore gold/bonus, record carved spheres, publish pillar cover.
  const goldBySlot: Record<Slot, number> = {
    1: state.goldBySlot[1],
    2: state.goldBySlot[2],
  };
  let partyGold = state.partyGold;
  const covers: PillarCoverRecord[] = state.covers.map((c) => ({
    propId: c.propId,
    centre: { x: c.centre.x, z: c.centre.z },
    radius: c.radius,
    height: c.height,
  }));
  const collapsedIds = new Set<string>(covers.map((c) => c.propId));

  for (const ev of propStep.events) {
    events.push(ev);

    if (ev.type === "carve") {
      const bounds = propBoundsById.get(ev.propId);
      const strike = strikeById.get(ev.hitId);
      if (bounds && strike) {
        const propSpheres = carvedSpheres.filter((s) => s.propId === ev.propId);
        const cell = resolveSegmentCarvePoint(
          ev.pointMm,
          strike,
          bounds.sizeMm,
          propSpheres,
        );
        if (cell !== null) {
          carvedSpheres.push({
            propId: ev.propId,
            xMm: cell.x,
            yMm: cell.y,
            zMm: cell.z,
            radiusMm: ev.cutRadiusMm,
          });
        }
      }
    }

    if (ev.type === "carve" && ev.material === "ore") {
      const contact = contactByHitId.get(ev.hitId);
      if (contact) {
        const slot = contact.slot;
        goldBySlot[slot] += config.goldPerOreCut;
        partyGold += config.goldPerOreCut;
        events.push({
          type: "goldGained",
          slot,
          amount: config.goldPerOreCut,
          reason: "ore_cut",
          propId: ev.propId,
          hitId: ev.hitId,
          playerGold: goldBySlot[slot],
          partyGold,
        });
      }
    } else if (ev.type === "broken" && ev.material === "ore") {
      const contact = contactByHitId.get(ev.hitId);
      if (contact && config.oreBreakBonusGold > 0) {
        const slot = contact.slot;
        goldBySlot[slot] += config.oreBreakBonusGold;
        partyGold += config.oreBreakBonusGold;
        events.push({
          type: "goldGained",
          slot,
          amount: config.oreBreakBonusGold,
          reason: "ore_break_bonus",
          propId: ev.propId,
          hitId: ev.hitId,
          playerGold: goldBySlot[slot],
          partyGold,
        });
      }
    } else if (ev.type === "broken" && ev.material === "pillar") {
      if (!collapsedIds.has(ev.propId)) {
        collapsedIds.add(ev.propId);
        const bounds = propBoundsById.get(ev.propId);
        const centre: Vec2XZ = bounds
          ? {
              x: (bounds.minMm.x + bounds.sizeMm.x / 2) / 1000,
              z: (bounds.minMm.z + bounds.sizeMm.z / 2) / 1000,
            }
          : { x: 0, z: 0 };
        const cover: PillarCoverRecord = {
          propId: ev.propId,
          centre,
          radius: config.pillarCoverRadiusMetres,
          height: config.pillarCoverHeightMetres,
        };
        covers.push(cover);
        events.push({
          type: "collapsed",
          propId: ev.propId,
          hitId: ev.hitId,
          cover,
        });
      }
    }
  }

  return {
    state: {
      breakables: propStep.state,
      swings: nextSwings,
      goldBySlot,
      partyGold,
      covers,
      seenSwingIds,
      carvedSpheres,
    },
    events,
    contacts: propStep.contacts,
    rootedBySlot,
    movementIgnoredBySlot,
  };
}

/**
 * Replays a recorded sequence of per-tick inputs from the initial mining state,
 * returning the resulting state and full event log.
 */
export function replayMining(
  props: readonly MiningPropSpec[],
  ticks: readonly MiningTickInput[],
  config: MiningConfig = mining,
): { readonly state: MiningState; readonly events: readonly MiningEvent[] } {
  let state = createMining(props, config);
  const allEvents: MiningEvent[] = [];

  for (const tick of ticks) {
    const step = stepMining(
      state,
      props,
      tick.players,
      tick.thrownShots ?? [],
      config,
    );
    state = step.state;
    allEvents.push(...step.events);
  }

  return {
    state,
    events: allEvents,
  };
}

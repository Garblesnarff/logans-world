import { slime } from "@logans-world/content";
import type { Vec2XZ } from "./caster";
import type { MiningEvent } from "./mining";
import {
  resolvePropContacts,
  type PropBoundsMm,
  type PropContact,
  type PropStrikeSegment,
} from "./propContacts";
import type { Player, Slot } from "./world";

const GEOMETRY_EPSILON = 1e-9;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const TARGET_HYSTERESIS_METRES = 0.25;

export const SLIME_PROP_ID = "secret-slime";

export type SlimeConfig = typeof slime;

export type SlimePhase =
  | "hidden"
  | "waking"
  | "idle"
  | "hopWindup"
  | "hopAir"
  | "hopLand"
  | "safeHit"
  | "redHit"
  | "exploded";

export interface WalkableBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export interface SlimeAllyStrike {
  readonly kind: "ally";
  readonly segment: PropStrikeSegment;
}

export type SlimeStrikeInput = PropStrikeSegment | MiningEvent | SlimeAllyStrike;

export interface SlimeRedHitSource {
  readonly slot: Slot;
  readonly hitId: string;
}

export interface SlimeState {
  readonly phase: SlimePhase;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Published body radius in metres for callers to keep players out of the slime (0 once exploded). */
  readonly bodyRadius: number;
  /** Yaw in radians around +Y; yaw = 0 faces -Z (`facing = (-sin(yaw), -cos(yaw))`). */
  readonly yaw: number;
  /** Unit XZ facing vector (green face). The red side is centered at `-facing`. */
  readonly facing: Vec2XZ;
  /** Currently tracked player slot (with distance hysteresis to prevent yaw jitter), or null. */
  readonly targetSlot: Slot | null;
  /** Remaining ticks in the current timed phase, or 0. */
  readonly phaseTicksRemaining: number;
  /** 0-based elapsed ticks in the current phase. */
  readonly phaseAge: number;
  /** Remaining idle ticks before the slime starts its next hop. */
  readonly hopCooldown: number;
  /** Locked hop start XZ while hopping, or null. */
  readonly hopStart: Vec2XZ | null;
  /** Locked clamped hop landing XZ while hopping, or null. */
  readonly hopTarget: Vec2XZ | null;
  /** Consumed hit IDs for deduplication. */
  readonly seenHitIds: readonly string[];
  /** Slot and hitId of the redHit that triggered explosion, or null. */
  readonly redHitBy: SlimeRedHitSource | null;
  /** True once the slime has exploded (guards once-only explosion and drop). */
  readonly exploded: boolean;
  /** Silver that this slime gave to the party. Gold comes only from mining. */
  readonly partySilver: number;
  /** Consecutive safe hits landed by each hero while fighting alone (ally hits never count). */
  readonly loneSafeHitsBySlot: Readonly<Record<Slot, number>>;
}

export interface SlimeWokeEvent {
  readonly type: "woke";
  readonly triggeredBy: Slot;
  readonly position: Vec2XZ;
}

export interface SlimePhaseEvent {
  readonly type: "phase";
  readonly phase: SlimePhase;
  readonly position: Vec2XZ;
  readonly y: number;
  readonly yaw: number;
}

export interface SlimeSafeHitEvent {
  readonly type: "safeHit";
  readonly hitId: string;
  readonly slot: Slot;
  /** True when the hit came from an ally (e.g. Nubby); ally hits never count as a hero try. */
  readonly isAlly: boolean;
  readonly position: Vec2XZ;
  readonly y: number;
  readonly angleFromFaceDeg: number;
}

export interface SlimeNeedsFriendEvent {
  readonly type: "needsFriend";
  readonly hitId: string;
  readonly slot: Slot;
  readonly position: Vec2XZ;
  readonly y: number;
  readonly angleFromFaceDeg: number;
}

export interface SlimeRedHitEvent {
  readonly type: "redHit";
  readonly hitId: string;
  readonly slot: Slot;
  readonly position: Vec2XZ;
  readonly y: number;
  readonly angleFromFaceDeg: number;
}

export interface SlimeExplodedEvent {
  readonly type: "exploded";
  readonly position: Vec2XZ;
  readonly yaw: number;
}

export interface SlimeSilverGainedEvent {
  readonly type: "silverGained";
  readonly slot: Slot;
  readonly hitId: string;
  readonly amount: number;
  readonly reason: "slime_drop";
  /** The silver of the party after this drop. */
  readonly partySilver: number;
  readonly position: Vec2XZ;
}

export type SlimeEvent =
  | SlimeWokeEvent
  | SlimePhaseEvent
  | SlimeSafeHitEvent
  | SlimeNeedsFriendEvent
  | SlimeRedHitEvent
  | SlimeExplodedEvent
  | SlimeSilverGainedEvent;

export interface SlimeStepResult {
  readonly state: SlimeState;
  readonly events: readonly SlimeEvent[];
  /** Raw contacts returned by propContacts.ts on this tick. */
  readonly contacts: readonly PropContact[];
}

export interface SlimeTickInput {
  readonly players: readonly Player[];
  readonly strikes?: readonly SlimeStrikeInput[];
  readonly bounds?: WalkableBounds;
}

function wrapAngleRadians(angle: number): number {
  let wrapped = angle;
  while (wrapped > Math.PI) wrapped -= 2 * Math.PI;
  while (wrapped <= -Math.PI) wrapped += 2 * Math.PI;
  return wrapped;
}

function facingFromYaw(yaw: number): Vec2XZ {
  return {
    x: -Math.sin(yaw),
    z: -Math.cos(yaw),
  };
}

function clamp(value: number, min: number, max: number): number {
  if (min > max) return value;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function validateAndInsetBounds(
  bounds: WalkableBounds,
  radius: number,
): WalkableBounds {
  if (
    !Number.isFinite(bounds.minX) ||
    !Number.isFinite(bounds.maxX) ||
    !Number.isFinite(bounds.minZ) ||
    !Number.isFinite(bounds.maxZ) ||
    bounds.minX > bounds.maxX ||
    bounds.minZ > bounds.maxZ
  ) {
    throw new RangeError(
      "Walkable bounds must be finite and satisfy minX <= maxX and minZ <= maxZ",
    );
  }

  const insetMinX = bounds.minX + radius;
  const insetMaxX = bounds.maxX - radius;
  const insetMinZ = bounds.minZ + radius;
  const insetMaxZ = bounds.maxZ - radius;

  const midX = (bounds.minX + bounds.maxX) * 0.5;
  const midZ = (bounds.minZ + bounds.maxZ) * 0.5;

  return {
    minX: insetMinX <= insetMaxX ? insetMinX : midX,
    maxX: insetMinX <= insetMaxX ? insetMaxX : midX,
    minZ: insetMinZ <= insetMaxZ ? insetMinZ : midZ,
    maxZ: insetMinZ <= insetMaxZ ? insetMaxZ : midZ,
  };
}

function isValidPlayer(player: Player): boolean {
  return (
    (player.slot === 1 || player.slot === 2) &&
    Number.isFinite(player.x) &&
    Number.isFinite(player.z)
  );
}

function findNearestPlayer(
  x: number,
  z: number,
  players: readonly Player[],
): { player: Player; distance: number } | null {
  let best: Player | null = null;
  let bestDistSq = Number.POSITIVE_INFINITY;

  for (const player of players) {
    if (!isValidPlayer(player)) continue;
    const dx = player.x - x;
    const dz = player.z - z;
    const distSq = dx * dx + dz * dz;
    if (
      best === null ||
      distSq < bestDistSq ||
      (distSq === bestDistSq && player.slot < best.slot)
    ) {
      best = player;
      bestDistSq = distSq;
    }
  }

  return best === null
    ? null
    : { player: best, distance: Math.sqrt(bestDistSq) };
}

/**
 * Selects the player to track using distance hysteresis so two players at nearly
 * equal distances on opposite sides do not make the slime flip yaw every tick.
 */
function selectTrackedPlayer(
  x: number,
  z: number,
  players: readonly Player[],
  currentTargetSlot: Slot | null,
): { player: Player; distance: number } | null {
  const nearest = findNearestPlayer(x, z, players);
  if (nearest === null) return null;

  if (currentTargetSlot !== null && nearest.player.slot !== currentTargetSlot) {
    for (const player of players) {
      if (player.slot === currentTargetSlot && isValidPlayer(player)) {
        const currentDist = Math.hypot(player.x - x, player.z - z);
        if (currentDist <= nearest.distance + TARGET_HYSTERESIS_METRES) {
          return { player, distance: currentDist };
        }
        break;
      }
    }
  }

  return nearest;
}

function isAllyStrike(input: SlimeStrikeInput): input is SlimeAllyStrike {
  return (
    typeof (input as SlimeAllyStrike).kind === "string" &&
    (input as SlimeAllyStrike).kind === "ally" &&
    (input as SlimeAllyStrike).segment !== undefined
  );
}

function isStrikeSegment(input: SlimeStrikeInput): input is PropStrikeSegment {
  return (
    typeof (input as PropStrikeSegment).attackId === "string" &&
    (input as PropStrikeSegment).startMm !== undefined &&
    (input as PropStrikeSegment).endMm !== undefined
  );
}

/**
 * Extracts PropStrikeSegments from raw PropStrikeSegment inputs, raw MiningEvent
 * arrays (consuming `swingStruck.segment`), and `SlimeAllyStrike` inputs.
 */
export function extractSlimeStrikes(
  inputs: readonly SlimeStrikeInput[],
): PropStrikeSegment[] {
  const segments: PropStrikeSegment[] = [];
  for (const item of inputs) {
    if (!item || typeof item !== "object") continue;
    if (isAllyStrike(item)) {
      segments.push(item.segment);
    } else if (isStrikeSegment(item)) {
      segments.push(item);
    } else if (item.type === "swingStruck") {
      segments.push(item.segment);
    }
  }
  return segments;
}

function collectAllyAttackIds(inputs: readonly SlimeStrikeInput[]): Set<string> {
  const ids = new Set<string>();
  for (const item of inputs) {
    if (!item || typeof item !== "object") continue;
    if (isAllyStrike(item) && typeof item.segment.attackId === "string") {
      ids.add(item.segment.attackId);
    }
  }
  return ids;
}

/**
 * Computes the slime's current world-space axis-aligned bounds in integer mm
 * for use with propContacts.ts (including vertical elevation `y` during hopAir).
 */
export function getSlimeBoundsMm(
  state: Pick<SlimeState, "x" | "y" | "z" | "exploded">,
  config: SlimeConfig = slime,
): PropBoundsMm {
  const radiusMm = Math.max(1, Math.round(config.bodyRadiusMetres * 1000));
  const heightMm = Math.max(1, Math.round(config.bodyHeightMetres * 1000));
  const cx = Math.round(state.x * 1000);
  const cy = Math.round(state.y * 1000);
  const cz = Math.round(state.z * 1000);

  return {
    propId: SLIME_PROP_ID,
    minMm: { x: cx - radiusMm, y: cy, z: cz - radiusMm },
    sizeMm: { x: radiusMm * 2, y: heightMm, z: radiusMm * 2 },
    broken: state.exploded,
  };
}

/**
 * Classifies a strike contact against the slime's red side.
 * The red side is `config.redArcDegrees` wide (default 150°) centered directly
 * behind `facing` (180° from the green face).
 *
 * Exact arc edge rule: the **red side wins** on the exact boundary (inclusive),
 * i.e. `redDot >= cos(redArcDegrees / 2) - 1e-9` counts as a red hit.
 */
export function classifySlimeHit(
  slimePos: Vec2XZ,
  facing: Vec2XZ,
  contact: PropContact,
  config: SlimeConfig = slime,
): { readonly isRedSide: boolean; readonly angleFromFaceDeg: number } {
  // Use the selected contact. A glancing strike can start behind the slime
  // but touch its green flank, and duplicate IDs can have different origins.
  const dx = contact.worldPointMm.x / 1000 - slimePos.x;
  const dz = contact.worldPointMm.z / 1000 - slimePos.z;
  const len = Math.hypot(dx, dz);

  if (len <= GEOMETRY_EPSILON) {
    return { isRedSide: false, angleFromFaceDeg: 0 };
  }

  const nx = dx / len;
  const nz = dz / len;
  const faceDot = clamp(nx * facing.x + nz * facing.z, -1, 1);
  const angleFromFaceDeg = Math.acos(faceDot) * RAD_TO_DEG;

  // Red side is centered at -facing; inclusive boundary means red side wins on the exact edge.
  const redDot = -faceDot;
  const minRedDot =
    Math.cos((config.redArcDegrees * DEG_TO_RAD) / 2) - GEOMETRY_EPSILON;
  const isRedSide = config.redArcDegrees >= 360 || redDot >= minRedDot;

  return { isRedSide, angleFromFaceDeg };
}

/**
 * Returns the slime's published body radius in metres so callers can keep
 * players out of the slime body without this module moving players directly.
 * Returns 0 once the slime has exploded.
 */
export function getSlimeBodyRadius(
  state: Pick<SlimeState, "exploded">,
  config: SlimeConfig = slime,
): number {
  return state.exploded ? 0 : config.bodyRadiusMetres;
}

/**
 * Creates the initial hidden secret slime state from validated @logans-world/content data.
 */
export function createSlime(config: SlimeConfig = slime): SlimeState {
  const yaw = 0;
  return {
    phase: "hidden",
    x: config.spawnXMetres,
    y: 0,
    z: config.spawnZMetres,
    bodyRadius: config.bodyRadiusMetres,
    yaw,
    facing: facingFromYaw(yaw),
    targetSlot: null,
    phaseTicksRemaining: 0,
    phaseAge: 0,
    hopCooldown: config.hopCooldownTicks,
    hopStart: null,
    hopTarget: null,
    seenHitIds: [],
    redHitBy: null,
    exploded: false,
    partySilver: 0,
    loneSafeHitsBySlot: { 1: 0, 2: 0 },
  };
}

/**
 * Resets the secret slime back to the exact initial state.
 */
export function resetSlime(config: SlimeConfig = slime): SlimeState {
  return createSlime(config);
}

/**
 * Advances the secret slime state machine by one 60 Hz tick without mutating any inputs.
 * - Starts hidden; wakes when a valid player enters `wakeRadiusMetres` (emits `woke` once).
 * - Turns at `turnRateDegPerTick` in every phase except `hidden`, `redHit`, and `exploded`
 *   (with target distance hysteresis) so one player can never out-turn the slime alone.
 * - Hops away from the nearest valid player across `hopWindup` -> `hopAir` -> `hopLand`,
 *   inset by `bodyRadiusMetres` inside optional `bounds` (rejecting inverted bounds).
 * - Resolves strike segments (raw PropStrikeSegments or raw MiningEvents) via `resolvePropContacts`.
 */
export function stepSlime(
  state: SlimeState,
  players: readonly Player[],
  strikes: readonly SlimeStrikeInput[] = [],
  bounds?: WalkableBounds,
  config: SlimeConfig = slime,
): SlimeStepResult {
  const insetBounds =
    bounds !== undefined
      ? validateAndInsetBounds(bounds, config.bodyRadiusMetres)
      : undefined;

  let phase: SlimePhase = state.phase;
  let x = state.x;
  let y = state.y;
  let z = state.z;
  let yaw = state.yaw;
  let targetSlot: Slot | null = state.targetSlot;
  let phaseTicksRemaining = state.phaseTicksRemaining;
  let phaseAge = state.phaseAge;
  let hopCooldown = state.hopCooldown;
  let hopStart: Vec2XZ | null = state.hopStart
    ? { x: state.hopStart.x, z: state.hopStart.z }
    : null;
  const loneSafeHitsBySlot: Record<Slot, number> = {
    1: state.loneSafeHitsBySlot[1],
    2: state.loneSafeHitsBySlot[2],
  };
  let hopTarget: Vec2XZ | null = state.hopTarget
    ? { x: state.hopTarget.x, z: state.hopTarget.z }
    : null;
  const seenHitIds: string[] = [...state.seenHitIds];
  const seenHitSet = new Set<string>(seenHitIds);
  let redHitBy: SlimeRedHitSource | null = state.redHitBy
    ? { slot: state.redHitBy.slot, hitId: state.redHitBy.hitId }
    : null;
  let exploded = state.exploded;
  let partySilver = state.partySilver;

  const events: SlimeEvent[] = [];
  const nearest = findNearestPlayer(x, z, players);

  // 1. Advance state machine phases and timers.
  if (phase === "hidden") {
    phaseAge += 1;
    if (
      nearest !== null &&
      nearest.distance <= config.wakeRadiusMetres + GEOMETRY_EPSILON
    ) {
      phase = "waking";
      phaseTicksRemaining = config.wakeTicks;
      phaseAge = 0;
      targetSlot = nearest.player.slot;
      events.push({
        type: "woke",
        triggeredBy: nearest.player.slot,
        position: { x, z },
      });
      events.push({
        type: "phase",
        phase,
        position: { x, z },
        y,
        yaw,
      });
    }
  } else if (phase === "waking") {
    phaseTicksRemaining = Math.max(0, phaseTicksRemaining - 1);
    phaseAge += 1;
    if (phaseTicksRemaining === 0) {
      phase = "idle";
      phaseAge = 0;
      hopCooldown = config.hopCooldownTicks;
      events.push({
        type: "phase",
        phase,
        position: { x, z },
        y,
        yaw,
      });
    }
  } else if (phase === "safeHit") {
    phaseTicksRemaining = Math.max(0, phaseTicksRemaining - 1);
    phaseAge += 1;
    if (phaseTicksRemaining === 0) {
      phase = "idle";
      phaseAge = 0;
      y = 0;
      events.push({
        type: "phase",
        phase,
        position: { x, z },
        y,
        yaw,
      });
    }
  } else if (phase === "redHit") {
    phaseTicksRemaining = Math.max(0, phaseTicksRemaining - 1);
    phaseAge += 1;
    if (phaseTicksRemaining === 0 && !exploded) {
      phase = "exploded";
      phaseAge = 0;
      exploded = true;
      events.push({
        type: "exploded",
        position: { x, z },
        yaw,
      });
      if (config.dropSilver > 0 && redHitBy !== null) {
        partySilver += config.dropSilver;
        events.push({
          type: "silverGained",
          slot: redHitBy.slot,
          hitId: redHitBy.hitId,
          amount: config.dropSilver,
          reason: "slime_drop",
          partySilver,
          position: { x, z },
        });
      }
      events.push({
        type: "phase",
        phase,
        position: { x, z },
        y,
        yaw,
      });
    }
  } else if (phase === "hopWindup") {
    phaseTicksRemaining = Math.max(0, phaseTicksRemaining - 1);
    phaseAge += 1;
    if (phaseTicksRemaining === 0) {
      phase = "hopAir";
      phaseTicksRemaining = config.hopAirTicks;
      phaseAge = 0;
      events.push({
        type: "phase",
        phase,
        position: { x, z },
        y,
        yaw,
      });
    }
  } else if (phase === "hopAir") {
    phaseTicksRemaining = Math.max(0, phaseTicksRemaining - 1);
    phaseAge += 1;
    const u = Math.min(1, phaseAge / config.hopAirTicks);
    if (hopStart !== null && hopTarget !== null) {
      x = hopStart.x + (hopTarget.x - hopStart.x) * u;
      z = hopStart.z + (hopTarget.z - hopStart.z) * u;
    }
    y = 4 * u * (1 - u) * config.hopHeightMetres;
    if (phaseTicksRemaining === 0) {
      if (hopTarget !== null) {
        x = hopTarget.x;
        z = hopTarget.z;
      }
      y = 0;
      phase = "hopLand";
      phaseTicksRemaining = config.hopLandTicks;
      phaseAge = 0;
      events.push({
        type: "phase",
        phase,
        position: { x, z },
        y,
        yaw,
      });
    }
  } else if (phase === "hopLand") {
    phaseTicksRemaining = Math.max(0, phaseTicksRemaining - 1);
    phaseAge += 1;
    y = 0;
    if (phaseTicksRemaining === 0) {
      phase = "idle";
      phaseAge = 0;
      hopCooldown = config.hopCooldownTicks;
      hopStart = null;
      hopTarget = null;
      events.push({
        type: "phase",
        phase,
        position: { x, z },
        y,
        yaw,
      });
    }
  } else if (phase === "idle") {
    phaseAge += 1;
    if (hopCooldown > 0) {
      hopCooldown -= 1;
    }
  }

  // 2. Turn toward tracked player in every phase except hidden, redHit, and exploded
  //    so one player can never out-turn the slime alone.
  const canTurn =
    phase !== "hidden" && phase !== "redHit" && phase !== "exploded";
  const tracked = canTurn
    ? selectTrackedPlayer(x, z, players, targetSlot)
    : null;

  if (canTurn) {
    targetSlot = tracked ? tracked.player.slot : null;
    if (tracked !== null) {
      const dx = tracked.player.x - x;
      const dz = tracked.player.z - z;
      if (Math.hypot(dx, dz) > GEOMETRY_EPSILON) {
        const targetYaw = Math.atan2(-dx, -dz);
        const delta = wrapAngleRadians(targetYaw - yaw);
        const maxTurnRad = config.turnRateDegPerTick * DEG_TO_RAD;
        const stepYaw = clamp(delta, -maxTurnRad, maxTurnRad);
        yaw = wrapAngleRadians(yaw + stepYaw);
      }
    }
  } else if (phase === "hidden") {
    targetSlot = null;
  }

  // 3. Initiate a hop away from the tracked player when idle cooldown reaches 0.
  if (
    phase === "idle" &&
    hopCooldown === 0 &&
    tracked !== null &&
    config.hopDistanceMetres > 0
  ) {
    const awayX = x - tracked.player.x;
    const awayZ = z - tracked.player.z;
    const awayLen = Math.hypot(awayX, awayZ);
    const currentFacing = facingFromYaw(yaw);
    const dirX = awayLen > GEOMETRY_EPSILON ? awayX / awayLen : -currentFacing.x;
    const dirZ = awayLen > GEOMETRY_EPSILON ? awayZ / awayLen : -currentFacing.z;

    let targetX = x + dirX * config.hopDistanceMetres;
    let targetZ = z + dirZ * config.hopDistanceMetres;
    if (insetBounds !== undefined) {
      targetX = clamp(targetX, insetBounds.minX, insetBounds.maxX);
      targetZ = clamp(targetZ, insetBounds.minZ, insetBounds.maxZ);
    }

    hopStart = { x, z };
    hopTarget = { x: targetX, z: targetZ };
    phase = "hopWindup";
    phaseTicksRemaining = config.hopWindupTicks;
    phaseAge = 0;
    events.push({
      type: "phase",
      phase,
      position: { x, z },
      y,
      yaw,
    });
  }

  const facing = facingFromYaw(yaw);

  // 4. Resolve incoming strikes via propContacts.ts when awake and not yet popping/exploded.
  let contacts: readonly PropContact[] = [];
  const targetable =
    phase === "idle" ||
    phase === "hopWindup" ||
    phase === "hopAir" ||
    phase === "hopLand" ||
    phase === "safeHit";

  if (targetable && Array.isArray(strikes) && strikes.length > 0) {
    const validSlots = new Set<Slot>();
    for (const player of players) {
      if (isValidPlayer(player)) {
        validSlots.add(player.slot);
      }
    }
    const isLonePlayer = validSlots.size === 1;

    const segments = extractSlimeStrikes(strikes);
    const allyAttackIds = collectAllyAttackIds(strikes);
    if (segments.length > 0) {
      const slimeBounds = getSlimeBoundsMm({ x, y, z, exploded }, config);
      const resolved = resolvePropContacts(segments, [slimeBounds]);
      contacts = resolved.contacts;

      for (const contact of contacts) {
        if (seenHitSet.has(contact.attackId)) {
          continue;
        }
        seenHitSet.add(contact.attackId);
        seenHitIds.push(contact.attackId);

        // Once a red hit triggers swelling on this tick, ignore further hits (at most one explosion).
        if (phase === "redHit" || phase === "exploded") {
          continue;
        }

        const isAlly = allyAttackIds.has(contact.attackId);
        const classification = classifySlimeHit(
          { x, z },
          facing,
          contact,
          config,
        );

        // Structural co-op rule: the slime watches one hero (`targetSlot`), and
        // only the *other* hero can score a red hit. Ally strikes (e.g. Nubby)
        // can never be red and never count as the second hero.
        const canScoreRedHit =
          !isAlly &&
          classification.isRedSide &&
          targetSlot !== null &&
          contact.slot !== targetSlot;

        if (canScoreRedHit) {
          phase = "redHit";
          phaseTicksRemaining = config.redHitCueTicks;
          phaseAge = 0;
          hopStart = null;
          hopTarget = null;
          redHitBy = { slot: contact.slot, hitId: contact.attackId };
          events.push({
            type: "redHit",
            hitId: contact.attackId,
            slot: contact.slot,
            position: { x, z },
            y,
            angleFromFaceDeg: classification.angleFromFaceDeg,
          });
          events.push({
            type: "phase",
            phase,
            position: { x, z },
            y,
            yaw,
          });
        } else {
          phase = "safeHit";
          phaseTicksRemaining = config.safeHitTicks;
          phaseAge = 0;
          hopStart = null;
          hopTarget = null;
          y = 0;
          events.push({
            type: "safeHit",
            hitId: contact.attackId,
            slot: contact.slot,
            isAlly,
            position: { x, z },
            y,
            angleFromFaceDeg: classification.angleFromFaceDeg,
          });
          if (!isAlly) {
            loneSafeHitsBySlot[contact.slot] = isLonePlayer
              ? loneSafeHitsBySlot[contact.slot] + 1
              : 0;
          }
          if (!isAlly && classification.isRedSide && isLonePlayer) {
            events.push({
              type: "needsFriend",
              hitId: contact.attackId,
              slot: contact.slot,
              position: { x, z },
              y,
              angleFromFaceDeg: classification.angleFromFaceDeg,
            });
          }
          events.push({
            type: "phase",
            phase,
            position: { x, z },
            y,
            yaw,
          });
        }
      }
    }
  }

  return {
    state: {
      phase,
      x,
      y,
      z,
      bodyRadius: exploded ? 0 : config.bodyRadiusMetres,
      yaw,
      facing,
      targetSlot,
      phaseTicksRemaining,
      phaseAge,
      hopCooldown,
      hopStart,
      hopTarget,
      seenHitIds,
      redHitBy,
      exploded,
      partySilver,
      loneSafeHitsBySlot,
    },
    events,
    contacts,
  };
}

/**
 * Replays a recorded sequence of per-tick inputs from the initial hidden state,
 * returning the resulting state and full event log.
 */
export function replaySlime(
  ticks: readonly SlimeTickInput[],
  config: SlimeConfig = slime,
): { readonly state: SlimeState; readonly events: readonly SlimeEvent[] } {
  let state = createSlime(config);
  const allEvents: SlimeEvent[] = [];

  for (const tick of ticks) {
    const step = stepSlime(
      state,
      tick.players,
      tick.strikes ?? [],
      tick.bounds,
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

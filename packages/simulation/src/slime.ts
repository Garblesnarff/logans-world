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

export type SlimeStrikeInput = PropStrikeSegment | MiningEvent;

export interface SlimeState {
  readonly phase: SlimePhase;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Yaw in radians around +Y; yaw = 0 faces -Z (`facing = (-sin(yaw), -cos(yaw))`). */
  readonly yaw: number;
  /** Unit XZ facing vector (green face). The red side is centered at `-facing`. */
  readonly facing: Vec2XZ;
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
  /** True once the slime has exploded (guards once-only explosion and drop). */
  readonly exploded: boolean;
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

export interface SlimeGoldDroppedEvent {
  readonly type: "goldGained";
  readonly amount: number;
  readonly reason: "slime_drop";
  readonly position: Vec2XZ;
}

export type SlimeEvent =
  | SlimeWokeEvent
  | SlimePhaseEvent
  | SlimeSafeHitEvent
  | SlimeRedHitEvent
  | SlimeExplodedEvent
  | SlimeGoldDroppedEvent;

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

  return best === null ? null : { player: best, distance: Math.sqrt(bestDistSq) };
}

function isStrikeSegment(input: SlimeStrikeInput): input is PropStrikeSegment {
  return (
    typeof (input as PropStrikeSegment).attackId === "string" &&
    (input as PropStrikeSegment).startMm !== undefined &&
    (input as PropStrikeSegment).endMm !== undefined
  );
}

/**
 * Extracts PropStrikeSegments from raw PropStrikeSegment inputs and raw MiningEvent
 * arrays (consuming `swingStruck.segment` directly without hand-made events).
 */
export function extractSlimeStrikes(
  inputs: readonly SlimeStrikeInput[],
): PropStrikeSegment[] {
  const segments: PropStrikeSegment[] = [];
  for (const item of inputs) {
    if (!item || typeof item !== "object") continue;
    if (isStrikeSegment(item)) {
      segments.push(item);
    } else if (item.type === "swingStruck") {
      segments.push(item.segment);
    }
  }
  return segments;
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
  segment: PropStrikeSegment,
  contact: PropContact,
  config: SlimeConfig = slime,
): { readonly isRedSide: boolean; readonly angleFromFaceDeg: number } {
  let dx = segment.startMm.x / 1000 - slimePos.x;
  let dz = segment.startMm.z / 1000 - slimePos.z;
  let len = Math.hypot(dx, dz);

  if (len <= GEOMETRY_EPSILON) {
    dx = contact.worldPointMm.x / 1000 - slimePos.x;
    dz = contact.worldPointMm.z / 1000 - slimePos.z;
    len = Math.hypot(dx, dz);
  }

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
 * Creates the initial hidden secret slime state from validated @logans-world/content data.
 */
export function createSlime(config: SlimeConfig = slime): SlimeState {
  const yaw = 0;
  return {
    phase: "hidden",
    x: config.spawnXMetres,
    y: 0,
    z: config.spawnZMetres,
    yaw,
    facing: facingFromYaw(yaw),
    phaseTicksRemaining: 0,
    phaseAge: 0,
    hopCooldown: config.hopCooldownTicks,
    hopStart: null,
    hopTarget: null,
    seenHitIds: [],
    exploded: false,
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
 * - Turns at `turnRateDegPerTick` to keep its red side away from the nearest valid player.
 * - Hops away from the nearest valid player across `hopWindup` -> `hopAir` -> `hopLand`,
 *   clamped inside optional `bounds`.
 * - Resolves strike segments (raw PropStrikeSegments or raw MiningEvents) via `resolvePropContacts`.
 */
export function stepSlime(
  state: SlimeState,
  players: readonly Player[],
  strikes: readonly SlimeStrikeInput[] = [],
  bounds?: WalkableBounds,
  config: SlimeConfig = slime,
): SlimeStepResult {
  let phase: SlimePhase = state.phase;
  let x = state.x;
  let y = state.y;
  let z = state.z;
  let yaw = state.yaw;
  let phaseTicksRemaining = state.phaseTicksRemaining;
  let phaseAge = state.phaseAge;
  let hopCooldown = state.hopCooldown;
  let hopStart: Vec2XZ | null = state.hopStart
    ? { x: state.hopStart.x, z: state.hopStart.z }
    : null;
  let hopTarget: Vec2XZ | null = state.hopTarget
    ? { x: state.hopTarget.x, z: state.hopTarget.z }
    : null;
  const seenHitIds: string[] = [...state.seenHitIds];
  const seenHitSet = new Set<string>(seenHitIds);
  let exploded = state.exploded;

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
      if (config.dropGold > 0) {
        events.push({
          type: "goldGained",
          amount: config.dropGold,
          reason: "slime_drop",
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

  // 2. Turn toward nearest valid player to keep the red side away (while idle or hopWindup).
  if ((phase === "idle" || phase === "hopWindup") && nearest !== null) {
    const dx = nearest.player.x - x;
    const dz = nearest.player.z - z;
    if (Math.hypot(dx, dz) > GEOMETRY_EPSILON) {
      const targetYaw = Math.atan2(-dx, -dz);
      const delta = wrapAngleRadians(targetYaw - yaw);
      const maxTurnRad = config.turnRateDegPerTick * DEG_TO_RAD;
      const stepYaw = clamp(delta, -maxTurnRad, maxTurnRad);
      yaw = wrapAngleRadians(yaw + stepYaw);
    }
  }

  // 3. Initiate a hop away from the nearest valid player when idle cooldown reaches 0.
  if (
    phase === "idle" &&
    hopCooldown === 0 &&
    nearest !== null &&
    config.hopDistanceMetres > 0
  ) {
    const awayX = x - nearest.player.x;
    const awayZ = z - nearest.player.z;
    const awayLen = Math.hypot(awayX, awayZ);
    const currentFacing = facingFromYaw(yaw);
    const dirX = awayLen > GEOMETRY_EPSILON ? awayX / awayLen : -currentFacing.x;
    const dirZ = awayLen > GEOMETRY_EPSILON ? awayZ / awayLen : -currentFacing.z;

    let targetX = x + dirX * config.hopDistanceMetres;
    let targetZ = z + dirZ * config.hopDistanceMetres;
    if (
      bounds &&
      Number.isFinite(bounds.minX) &&
      Number.isFinite(bounds.maxX) &&
      Number.isFinite(bounds.minZ) &&
      Number.isFinite(bounds.maxZ)
    ) {
      targetX = clamp(targetX, bounds.minX, bounds.maxX);
      targetZ = clamp(targetZ, bounds.minZ, bounds.maxZ);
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
    const segments = extractSlimeStrikes(strikes);
    if (segments.length > 0) {
      const slimeBounds = getSlimeBoundsMm({ x, y, z, exploded }, config);
      const resolved = resolvePropContacts(segments, [slimeBounds]);
      contacts = resolved.contacts;

      const segmentByAttackId = new Map<string, PropStrikeSegment>();
      for (const seg of segments) {
        if (!segmentByAttackId.has(seg.attackId)) {
          segmentByAttackId.set(seg.attackId, seg);
        }
      }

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

        const seg = segmentByAttackId.get(contact.attackId);
        if (!seg) continue;

        const classification = classifySlimeHit(
          { x, z },
          facing,
          seg,
          contact,
          config,
        );

        if (classification.isRedSide) {
          phase = "redHit";
          phaseTicksRemaining = config.redHitCueTicks;
          phaseAge = 0;
          hopStart = null;
          hopTarget = null;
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
      yaw,
      facing,
      phaseTicksRemaining,
      phaseAge,
      hopCooldown,
      hopStart,
      hopTarget,
      seenHitIds,
      exploded,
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

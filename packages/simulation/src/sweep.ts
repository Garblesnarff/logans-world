import { movement, trainerSweep } from "@logans-world/content";
import type { Player, Slot } from "./index";

export type SweepConfig = typeof trainerSweep;
export type MovementConfig = typeof movement;

export const SWEEP_WINDUP_START = 0;
export const SWEEP_WINDUP_END = trainerSweep.windupTicks - 1;
export const SWEEP_ACTIVE_START = trainerSweep.windupTicks;
export const SWEEP_ACTIVE_END =
  trainerSweep.windupTicks + trainerSweep.activeTicks - 1;
export const SWEEP_RECOVERY_START =
  trainerSweep.windupTicks + trainerSweep.activeTicks;
export const SWEEP_RECOVERY_END =
  trainerSweep.windupTicks +
  trainerSweep.activeTicks +
  trainerSweep.recoveryTicks -
  1;
export const SWEEP_CYCLE_TICKS =
  trainerSweep.windupTicks +
  trainerSweep.activeTicks +
  trainerSweep.recoveryTicks;

export const SWEEP_RADIUS_METRES = trainerSweep.radiusMetres;
export const SWEEP_SECTOR_DEGREES = trainerSweep.arcDegrees;
export const SWEEP_DAMAGE_PIPS = trainerSweep.damagePips;

export const DODGE_IMMUNITY_START_AGE = movement.immuneFrom;
export const DODGE_IMMUNITY_END_AGE = movement.immuneThrough;

const GEOMETRY_EPSILON = 1e-9;
const DEFAULT_DIRECTION: Vec2XZ = { x: 0, z: -1 };

export type SweepPhase = "windup" | "active" | "recovery";

export interface Vec2XZ {
  readonly x: number;
  readonly z: number;
}

export interface SweepStepConfig {
  readonly sweep?: SweepConfig;
  readonly movement?: MovementConfig;
}

export interface SweepState {
  /** Trainer foot position in world metres (XZ plane). */
  readonly origin: Vec2XZ;
  /** Phase of the most recently evaluated tick (defaults to "windup" before first step). */
  readonly phase: SweepPhase;
  /** Evaluated age within the configured sweep cycle (0..cycleTicks - 1), or -1 before the first step. */
  readonly age: number;
  /** 1-based swing index incremented each time a new windup starts at age 0 (0 before first step). */
  readonly swing: number;
  /** Locked unit direction vector on the world XZ plane. */
  readonly direction: Vec2XZ;
  /** Sweep radius in metres. */
  readonly radius: number;
  /** Total sweep sector arc in degrees, centered on direction. */
  readonly sectorDegrees: number;
  /** Damage pips dealt per hit during this swing. */
  readonly damagePips: number;
  /** Player slots already damaged during the current swing. */
  readonly hitSlots: readonly Slot[];
}

export interface SweepPhaseEvent {
  readonly type: "phase";
  readonly swing: number;
  readonly phase: SweepPhase;
  readonly age: number;
  readonly origin: Vec2XZ;
  readonly direction: Vec2XZ;
  readonly radius: number;
  readonly sectorDegrees: number;
}

export interface SweepHitEvent {
  readonly type: "hit";
  readonly swing: number;
  readonly phase: "active";
  readonly age: number;
  readonly slot: Slot;
  readonly damagePips: number;
  readonly origin: Vec2XZ;
  readonly direction: Vec2XZ;
  readonly dodgeAge: number | null;
}

export interface SweepDodgedEvent {
  readonly type: "dodged";
  readonly swing: number;
  readonly phase: "active";
  readonly age: number;
  readonly slot: Slot;
  readonly origin: Vec2XZ;
  readonly direction: Vec2XZ;
  readonly dodgeAge: number;
}

export type SweepEvent = SweepPhaseEvent | SweepHitEvent | SweepDodgedEvent;

export interface SweepStepResult {
  readonly sweep: SweepState;
  readonly events: readonly SweepEvent[];
}

/**
 * Derives zero-based dodge age from remaining boosted movement ticks after stepMovement.
 * Age equals movement.dodgeTicks - 1 - dodgeTicks while dodgeTicks is in [1, dodgeTicks - 1];
 * 0 or out-of-range timers return null (no immunity).
 */
export function getDodgeAge(
  dodgeTicks: number,
  movementConfig: MovementConfig = movement,
): number | null {
  if (
    !Number.isFinite(dodgeTicks) ||
    dodgeTicks <= 0 ||
    dodgeTicks >= movementConfig.dodgeTicks
  ) {
    return null;
  }
  return movementConfig.dodgeTicks - 1 - dodgeTicks;
}

/**
 * Returns true when remaining boosted ticks fall within the configured inclusive dodge immunity window.
 */
export function isDodgeImmune(
  dodgeTicks: number,
  movementConfig: MovementConfig = movement,
): boolean {
  const dodgeAge = getDodgeAge(dodgeTicks, movementConfig);
  return (
    dodgeAge !== null &&
    dodgeAge >= movementConfig.immuneFrom &&
    dodgeAge <= movementConfig.immuneThrough
  );
}

function getPhaseBounds(sweepConfig: SweepConfig) {
  const windupStart = 0;
  const windupEnd = sweepConfig.windupTicks - 1;
  const activeStart = sweepConfig.windupTicks;
  const activeEnd = sweepConfig.windupTicks + sweepConfig.activeTicks - 1;
  const recoveryStart = sweepConfig.windupTicks + sweepConfig.activeTicks;
  const recoveryEnd =
    sweepConfig.windupTicks +
    sweepConfig.activeTicks +
    sweepConfig.recoveryTicks -
    1;

  return {
    windupStart,
    windupEnd,
    activeStart,
    activeEnd,
    recoveryStart,
    recoveryEnd,
  };
}

function phaseForAge(age: number, sweepConfig: SweepConfig): SweepPhase {
  const { windupEnd, activeEnd } = getPhaseBounds(sweepConfig);
  if (age <= windupEnd) {
    return "windup";
  }
  if (age <= activeEnd) {
    return "active";
  }
  return "recovery";
}

function lockDirectionToNearestPlayer(
  origin: Vec2XZ,
  players: readonly Player[],
  fallback: Vec2XZ,
): Vec2XZ {
  let nearest: Player | null = null;
  let nearestDistSq = Number.POSITIVE_INFINITY;

  for (const player of players) {
    const dx = player.x - origin.x;
    const dz = player.z - origin.z;
    const distSq = dx * dx + dz * dz;

    if (
      nearest === null ||
      distSq < nearestDistSq ||
      (distSq === nearestDistSq && player.slot < nearest.slot)
    ) {
      nearest = player;
      nearestDistSq = distSq;
    }
  }

  if (nearest === null) {
    return { x: fallback.x, z: fallback.z };
  }

  const dx = nearest.x - origin.x;
  const dz = nearest.z - origin.z;
  const dist = Math.hypot(dx, dz);

  if (dist === 0 || !Number.isFinite(dist)) {
    return { x: fallback.x, z: fallback.z };
  }

  return { x: dx / dist, z: dz / dist };
}

function isInsideSweepSector(
  origin: Vec2XZ,
  direction: Vec2XZ,
  radius: number,
  sectorDegrees: number,
  player: Player,
): boolean {
  const dx = player.x - origin.x;
  const dz = player.z - origin.z;
  const dist = Math.hypot(dx, dz);

  if (!Number.isFinite(dist)) {
    return false;
  }

  if (dist === 0) {
    return true;
  }

  if (dist > radius + GEOMETRY_EPSILON) {
    return false;
  }

  if (sectorDegrees >= 360) {
    return true;
  }

  const nx = dx / dist;
  const nz = dz / dist;
  const dot = nx * direction.x + nz * direction.z;
  const minDot = Math.cos((sectorDegrees * Math.PI) / 360) - GEOMETRY_EPSILON;

  return dot >= minDot;
}

/**
 * Creates a practice trainer sweep anchored at world XZ (x, z) using the validated
 * trainer sweep configuration from @logans-world/content by default.
 * The first call to stepSweep evaluates windup tick 0 and locks onto the nearest target.
 */
export function createSweep(
  x: number,
  z: number,
  sweepConfig: SweepConfig = trainerSweep,
): SweepState {
  return {
    origin: {
      x: Number.isFinite(x) ? x : 0,
      z: Number.isFinite(z) ? z : 0,
    },
    phase: "windup",
    age: -1,
    swing: 0,
    direction: { ...DEFAULT_DIRECTION },
    radius: sweepConfig.radiusMetres,
    sectorDegrees: sweepConfig.arcDegrees,
    damagePips: sweepConfig.damagePips,
    hitSlots: [],
  };
}

/**
 * Advances the practice trainer sweep by one 60 Hz tick using post-movement player states.
 * Evaluates tick 0 on the first call, derives phase boundaries, geometry, damagePips, and
 * dodge immunity from @logans-world/content (or optional config overrides), and returns a
 * fresh SweepState plus overlay/feedback events without mutating inputs.
 */
export function stepSweep(
  sweep: SweepState,
  players: readonly Player[],
  config?: SweepStepConfig,
): SweepStepResult {
  const sweepConfig = config?.sweep ?? trainerSweep;
  const movementConfig = config?.movement ?? movement;
  const bounds = getPhaseBounds(sweepConfig);

  const startingNewSwing = sweep.age < 0 || sweep.age >= bounds.recoveryEnd;
  const age = startingNewSwing ? bounds.windupStart : sweep.age + 1;
  const swing = startingNewSwing ? sweep.swing + 1 : sweep.swing;
  const phase = phaseForAge(age, sweepConfig);

  const radius = config?.sweep ? sweepConfig.radiusMetres : sweep.radius;
  const sectorDegrees = config?.sweep
    ? sweepConfig.arcDegrees
    : sweep.sectorDegrees;
  const damagePips = config?.sweep ? sweepConfig.damagePips : sweep.damagePips;

  const origin: Vec2XZ = { x: sweep.origin.x, z: sweep.origin.z };
  const direction: Vec2XZ = startingNewSwing
    ? lockDirectionToNearestPlayer(origin, players, sweep.direction)
    : { x: sweep.direction.x, z: sweep.direction.z };

  const hitSlots: Slot[] = startingNewSwing ? [] : [...sweep.hitSlots];
  const hitSet = new Set<Slot>(hitSlots);
  const events: SweepEvent[] = [];

  if (
    age === bounds.windupStart ||
    age === bounds.activeStart ||
    age === bounds.recoveryStart
  ) {
    events.push({
      type: "phase",
      swing,
      phase,
      age,
      origin,
      direction,
      radius,
      sectorDegrees,
    });
  }

  if (phase === "active") {
    const orderedPlayers = [...players].sort((a, b) => a.slot - b.slot);

    for (const player of orderedPlayers) {
      if (hitSet.has(player.slot)) {
        continue;
      }

      if (
        !isInsideSweepSector(origin, direction, radius, sectorDegrees, player)
      ) {
        continue;
      }

      const dodgeAge = getDodgeAge(player.dodgeTicks, movementConfig);
      if (
        dodgeAge !== null &&
        dodgeAge >= movementConfig.immuneFrom &&
        dodgeAge <= movementConfig.immuneThrough
      ) {
        events.push({
          type: "dodged",
          swing,
          phase: "active",
          age,
          slot: player.slot,
          origin,
          direction,
          dodgeAge,
        });
      } else {
        hitSet.add(player.slot);
        hitSlots.push(player.slot);
        events.push({
          type: "hit",
          swing,
          phase: "active",
          age,
          slot: player.slot,
          damagePips,
          origin,
          direction,
          dodgeAge,
        });
      }
    }
  }

  return {
    sweep: {
      origin,
      phase,
      age,
      swing,
      direction,
      radius,
      sectorDegrees,
      damagePips,
      hitSlots,
    },
    events,
  };
}

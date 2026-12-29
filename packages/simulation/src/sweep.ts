import type { Player, Slot } from "./index";
import { DODGE_DURATION_TICKS } from "./movement";

export const SWEEP_WINDUP_START = 0;
export const SWEEP_WINDUP_END = 44;
export const SWEEP_ACTIVE_START = 45;
export const SWEEP_ACTIVE_END = 50;
export const SWEEP_RECOVERY_START = 51;
export const SWEEP_RECOVERY_END = 86;
export const SWEEP_CYCLE_TICKS = SWEEP_RECOVERY_END + 1;

export const SWEEP_RADIUS_METRES = 3;
export const SWEEP_SECTOR_DEGREES = 120;

export const DODGE_IMMUNITY_START_AGE = 3;
export const DODGE_IMMUNITY_END_AGE = 11;

const GEOMETRY_EPSILON = 1e-9;
const DEFAULT_DIRECTION: Vec2XZ = { x: 0, z: -1 };

export type SweepPhase = "windup" | "active" | "recovery";

export interface Vec2XZ {
  readonly x: number;
  readonly z: number;
}

export interface SweepState {
  /** Trainer foot position in world metres (XZ plane). */
  readonly origin: Vec2XZ;
  /** Phase of the most recently evaluated tick (defaults to "windup" before first step). */
  readonly phase: SweepPhase;
  /** Evaluated age within the 87-tick cycle (0–86), or -1 before the first step. */
  readonly age: number;
  /** 1-based swing index incremented each time a new windup starts at age 0 (0 before first step). */
  readonly swing: number;
  /** Locked unit direction vector on the world XZ plane. */
  readonly direction: Vec2XZ;
  /** Sweep radius in metres. */
  readonly radius: number;
  /** Total sweep sector arc in degrees, centered on direction. */
  readonly sectorDegrees: number;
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
 * A fresh 18-tick dodge leaves 17 remaining ticks (age 0); 14 -> age 3; 6 -> age 11; 0 -> null.
 */
export function getDodgeAge(dodgeTicks: number): number | null {
  if (
    !Number.isFinite(dodgeTicks) ||
    dodgeTicks <= 0 ||
    dodgeTicks >= DODGE_DURATION_TICKS
  ) {
    return null;
  }
  return DODGE_DURATION_TICKS - 1 - dodgeTicks;
}

/**
 * Returns true when remaining boosted ticks correspond to dodge immunity ages 3–11 inclusive.
 */
export function isDodgeImmune(dodgeTicks: number): boolean {
  const dodgeAge = getDodgeAge(dodgeTicks);
  return (
    dodgeAge !== null &&
    dodgeAge >= DODGE_IMMUNITY_START_AGE &&
    dodgeAge <= DODGE_IMMUNITY_END_AGE
  );
}

function phaseForAge(age: number): SweepPhase {
  if (age <= SWEEP_WINDUP_END) {
    return "windup";
  }
  if (age <= SWEEP_ACTIVE_END) {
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

  const nx = dx / dist;
  const nz = dz / dist;
  const dot = nx * direction.x + nz * direction.z;
  const minDot = Math.cos((sectorDegrees * Math.PI) / 360) - GEOMETRY_EPSILON;

  return dot >= minDot;
}

/**
 * Creates a practice trainer sweep anchored at world XZ (x, z).
 * The first call to stepSweep evaluates windup tick 0 and locks onto the nearest target.
 */
export function createSweep(x: number, z: number): SweepState {
  return {
    origin: {
      x: Number.isFinite(x) ? x : 0,
      z: Number.isFinite(z) ? z : 0,
    },
    phase: "windup",
    age: -1,
    swing: 0,
    direction: { ...DEFAULT_DIRECTION },
    radius: SWEEP_RADIUS_METRES,
    sectorDegrees: SWEEP_SECTOR_DEGREES,
    hitSlots: [],
  };
}

/**
 * Advances the practice trainer sweep by one 60 Hz tick using post-movement player states.
 * Evaluates tick 0 on the first call, cycles 0–86 (windup 0–44, active 45–50, recovery 51–86),
 * and returns a fresh SweepState plus overlay/feedback events without mutating inputs.
 */
export function stepSweep(
  sweep: SweepState,
  players: readonly Player[],
): SweepStepResult {
  const startingNewSwing = sweep.age < 0 || sweep.age >= SWEEP_RECOVERY_END;
  const age = startingNewSwing ? SWEEP_WINDUP_START : sweep.age + 1;
  const swing = startingNewSwing ? sweep.swing + 1 : sweep.swing;
  const phase = phaseForAge(age);

  const origin: Vec2XZ = { x: sweep.origin.x, z: sweep.origin.z };
  const direction: Vec2XZ = startingNewSwing
    ? lockDirectionToNearestPlayer(origin, players, sweep.direction)
    : { x: sweep.direction.x, z: sweep.direction.z };

  const hitSlots: Slot[] = startingNewSwing ? [] : [...sweep.hitSlots];
  const hitSet = new Set<Slot>(hitSlots);
  const events: SweepEvent[] = [];

  if (
    age === SWEEP_WINDUP_START ||
    age === SWEEP_ACTIVE_START ||
    age === SWEEP_RECOVERY_START
  ) {
    events.push({
      type: "phase",
      swing,
      phase,
      age,
      origin,
      direction,
      radius: sweep.radius,
      sectorDegrees: sweep.sectorDegrees,
    });
  }

  if (phase === "active") {
    const orderedPlayers = [...players].sort((a, b) => a.slot - b.slot);

    for (const player of orderedPlayers) {
      if (hitSet.has(player.slot)) {
        continue;
      }

      if (
        !isInsideSweepSector(
          origin,
          direction,
          sweep.radius,
          sweep.sectorDegrees,
          player,
        )
      ) {
        continue;
      }

      const dodgeAge = getDodgeAge(player.dodgeTicks);
      if (
        dodgeAge !== null &&
        dodgeAge >= DODGE_IMMUNITY_START_AGE &&
        dodgeAge <= DODGE_IMMUNITY_END_AGE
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
      radius: sweep.radius,
      sectorDegrees: sweep.sectorDegrees,
      hitSlots,
    },
    events,
  };
}

import { movement } from "@logans-world/content";
import { TICKS_PER_SECOND } from "./timing";

export const WALK_SPEED_MPS = movement.walkMps;
export const DODGE_SPEED_MPS = movement.dodgeMps;
export const DODGE_DURATION_TICKS = movement.dodgeTicks;
export const TICK_DURATION_SECONDS = 1 / TICKS_PER_SECOND;

export type MovementSlot = 1 | 2;

export interface MovementPlayer {
  readonly slot: MovementSlot;
  readonly x: number;
  readonly z: number;
  readonly dodgeTicks: number;
}

export interface MovementState {
  readonly tick: number;
  readonly players: readonly MovementPlayer[];
}

export interface MovementInput {
  readonly slot: MovementSlot;
  readonly x: number;
  readonly z: number;
  readonly dodgePressed: boolean;
}

function clampMovementVector(
  x: number,
  z: number,
): { x: number; z: number; moving: boolean } {
  const safeX = Number.isFinite(x) ? x : 0;
  const safeZ = Number.isFinite(z) ? z : 0;
  const magnitude = Math.hypot(safeX, safeZ);

  if (magnitude === 0) {
    return { x: 0, z: 0, moving: false };
  }

  if (magnitude > 1) {
    return {
      x: safeX / magnitude,
      z: safeZ / magnitude,
      moving: true,
    };
  }

  return { x: safeX, z: safeZ, moving: true };
}

function stepPlayer<TPlayer extends MovementPlayer>(
  player: TPlayer,
  input: MovementInput | undefined,
): TPlayer {
  const move = input
    ? clampMovementVector(input.x, input.z)
    : { x: 0, z: 0, moving: false };
  const dodgePressed = input?.dodgePressed === true;

  const activeDodge = player.dodgeTicks > 0;
  const startingDodge = !activeDodge && dodgePressed && move.moving;
  const isDodging = activeDodge || startingDodge;

  const speedMps = isDodging ? DODGE_SPEED_MPS : WALK_SPEED_MPS;
  const stepDistance = speedMps * TICK_DURATION_SECONDS;

  const nextDodgeTicks = activeDodge
    ? Math.max(0, player.dodgeTicks - 1)
    : startingDodge
      ? DODGE_DURATION_TICKS - 1
      : 0;

  return {
    ...player,
    x: player.x + move.x * stepDistance,
    z: player.z + move.z * stepDistance,
    dodgeTicks: nextDodgeTicks,
  };
}

/**
 * Advances two-player world-space XZ movement and dodge timers by one 60 Hz tick.
 * Returns a new state without mutating the input state or inputs array, preserving
 * extra fields on both state and player objects.
 */
export function stepMovement<TState extends MovementState>(
  state: TState,
  inputs: readonly MovementInput[],
): TState {
  const inputBySlot = new Map<MovementSlot, MovementInput>();
  for (const input of inputs) {
    inputBySlot.set(input.slot, input);
  }

  const players = state.players.map((player) =>
    stepPlayer(player, inputBySlot.get(player.slot)),
  );

  return {
    ...state,
    tick: state.tick + 1,
    players,
  };
}

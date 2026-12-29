export { TICKS_PER_SECOND } from "./timing";

export type Slot = 1 | 2;

export interface MovementInput {
  slot: Slot;
  /** World-space XZ intent, clamped to unit length by movement. */
  x: number;
  z: number;
  /** Rising edge, consumed on one tick only. */
  dodgePressed: boolean;
}

export interface Player {
  slot: Slot;
  /** Foot position in metres, with terrain height resolved separately. */
  x: number;
  z: number;
  /** Remaining boosted movement ticks after the last completed step. */
  dodgeTicks: number;
}

export interface WorldState {
  tick: number;
  players: Player[];
}

export function createSession(): WorldState {
  return {
    tick: 0,
    players: [
      { slot: 1, x: -1, z: 0, dodgeTicks: 0 },
      { slot: 2, x: 1, z: 0, dodgeTicks: 0 },
    ],
  };
}
export { stepMovement } from "./movement";

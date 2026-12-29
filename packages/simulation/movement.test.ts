import { describe, expect, test } from "bun:test";
import {
  DODGE_DURATION_TICKS,
  DODGE_SPEED_MPS,
  stepMovement,
  TICK_DURATION_SECONDS,
  WALK_SPEED_MPS,
  type MovementInput,
  type MovementState,
} from "./src/movement";

const WALK_STEP = WALK_SPEED_MPS * TICK_DURATION_SECONDS;
const DODGE_STEP = DODGE_SPEED_MPS * TICK_DURATION_SECONDS;

function makeState(): MovementState {
  return {
    tick: 0,
    players: [
      { slot: 1, x: -1, z: 0, dodgeTicks: 0 },
      { slot: 2, x: 1, z: 0, dodgeTicks: 0 },
    ],
  };
}

describe("stepMovement", () => {
  test("advances both players simultaneously in opposite directions at the configured speed", () => {
    const initial = makeState();
    const inputs: readonly MovementInput[] = [
      { slot: 1, x: 0, z: -1, dodgePressed: false }, // forward (-Z)
      { slot: 2, x: 0, z: 1, dodgePressed: false }, // backward (+Z)
    ];

    const next = stepMovement(initial, inputs);

    expect(next.tick).toBe(1);
    expect(next.players[0].slot).toBe(1);
    expect(next.players[0].x).toBeCloseTo(-1, 10);
    expect(next.players[0].z).toBeCloseTo(-WALK_STEP, 10);
    expect(next.players[0].dodgeTicks).toBe(0);

    expect(next.players[1].slot).toBe(2);
    expect(next.players[1].x).toBeCloseTo(1, 10);
    expect(next.players[1].z).toBeCloseTo(WALK_STEP, 10);
    expect(next.players[1].dodgeTicks).toBe(0);

    // 60 ticks = 1 second = travel in opposite X directions
    let state = makeState();
    for (let i = 0; i < 60; i++) {
      state = stepMovement(state, [
        { slot: 1, x: -1, z: 0, dodgePressed: false },
        { slot: 2, x: 1, z: 0, dodgePressed: false },
      ]);
    }
    expect(state.tick).toBe(60);
    expect(state.players[0].x).toBeCloseTo(-1 - WALK_SPEED_MPS, 10);
    expect(state.players[1].x).toBeCloseTo(1 + WALK_SPEED_MPS, 10);
  });

  test("produces identical results regardless of input ordering", () => {
    const initial = makeState();
    const slot1Input: MovementInput = {
      slot: 1,
      x: 1,
      z: -1,
      dodgePressed: true,
    };
    const slot2Input: MovementInput = {
      slot: 2,
      x: -0.5,
      z: 0.25,
      dodgePressed: false,
    };

    const forwardOrder = stepMovement(initial, [slot1Input, slot2Input]);
    const reversedOrder = stepMovement(initial, [slot2Input, slot1Input]);

    expect(reversedOrder).toEqual(forwardOrder);
    expect(reversedOrder.players.map((player) => player.slot)).toEqual([1, 2]);
  });

  test("treats missing slots as neutral input", () => {
    const initial = makeState();

    const onlySlot1 = stepMovement(initial, [
      { slot: 1, x: 0, z: -1, dodgePressed: false },
    ]);
    expect(onlySlot1.tick).toBe(1);
    expect(onlySlot1.players[0].z).toBeCloseTo(-WALK_STEP, 10);
    expect(onlySlot1.players[1]).toEqual(initial.players[1]);

    const emptyInputs = stepMovement(initial, []);
    expect(emptyInputs.tick).toBe(1);
    expect(emptyInputs.players).toEqual(initial.players);

    // Active dodge timer still decrements on a neutral/missing-input tick
    const dodging = stepMovement(initial, [
      { slot: 1, x: 0, z: -1, dodgePressed: true },
    ]);
    expect(dodging.players[0].dodgeTicks).toBe(DODGE_DURATION_TICKS - 1);

    const afterMissing = stepMovement(dodging, []);
    expect(afterMissing.tick).toBe(2);
    expect(afterMissing.players[0].x).toBeCloseTo(dodging.players[0].x, 10);
    expect(afterMissing.players[0].z).toBeCloseTo(dodging.players[0].z, 10);
    expect(afterMissing.players[0].dodgeTicks).toBe(DODGE_DURATION_TICKS - 2);
  });

  test("clamps diagonal and over-unit input to unit length while preserving sub-unit analog input", () => {
    const initial = makeState();

    const diagonalWalk = stepMovement(initial, [
      { slot: 1, x: 1, z: -1, dodgePressed: false },
      { slot: 2, x: 2, z: 0, dodgePressed: false },
    ]);
    const dx1 = diagonalWalk.players[0].x - initial.players[0].x;
    const dz1 = diagonalWalk.players[0].z - initial.players[0].z;
    expect(dx1).toBeCloseTo(WALK_STEP / Math.SQRT2, 10);
    expect(dz1).toBeCloseTo(-WALK_STEP / Math.SQRT2, 10);
    expect(Math.hypot(dx1, dz1)).toBeCloseTo(WALK_STEP, 10);

    // Over-unit cardinal input is also clamped to unit length
    expect(diagonalWalk.players[1].x - initial.players[1].x).toBeCloseTo(
      WALK_STEP,
      10,
    );

    // Diagonal dodge is clamped to the configured speed
    const diagonalDodge = stepMovement(initial, [
      { slot: 1, x: -1, z: -1, dodgePressed: true },
    ]);
    const ddx = diagonalDodge.players[0].x - initial.players[0].x;
    const ddz = diagonalDodge.players[0].z - initial.players[0].z;
    expect(Math.hypot(ddx, ddz)).toBeCloseTo(DODGE_STEP, 10);
    expect(diagonalDodge.players[0].dodgeTicks).toBe(DODGE_DURATION_TICKS - 1);

    // Sub-unit analog stick input scales linearly without being normalized up
    const halfStick = stepMovement(initial, [
      { slot: 1, x: 0.5, z: 0, dodgePressed: false },
    ]);
    expect(halfStick.players[0].x - initial.players[0].x).toBeCloseTo(
      WALK_STEP * 0.5,
      10,
    );
  });

  test("supports simultaneous independent dodges, steering, and ignores stationary dodge presses", () => {
    const initial = makeState();

    // Stationary dodge press does not start a dodge
    const stationary = stepMovement(initial, [
      { slot: 1, x: 0, z: 0, dodgePressed: true },
      { slot: 2, x: 0, z: -1, dodgePressed: false },
    ]);
    expect(stationary.players[0].dodgeTicks).toBe(0);
    expect(stationary.players[0].x).toBe(initial.players[0].x);
    expect(stationary.players[0].z).toBe(initial.players[0].z);
    expect(stationary.players[1].z).toBeCloseTo(-WALK_STEP, 10);
    expect(stationary.players[1].dodgeTicks).toBe(0);

    // Simultaneous dodges in opposite directions
    const tick1 = stepMovement(initial, [
      { slot: 1, x: 0, z: -1, dodgePressed: true },
      { slot: 2, x: 0, z: 1, dodgePressed: true },
    ]);
    expect(tick1.players[0].z).toBeCloseTo(-DODGE_STEP, 10);
    expect(tick1.players[0].dodgeTicks).toBe(DODGE_DURATION_TICKS - 1);
    expect(tick1.players[1].z).toBeCloseTo(DODGE_STEP, 10);
    expect(tick1.players[1].dodgeTicks).toBe(DODGE_DURATION_TICKS - 1);

    // Both players can steer independently while dodging
    const tick2 = stepMovement(tick1, [
      { slot: 1, x: 1, z: 0, dodgePressed: false },
      { slot: 2, x: -1, z: 0, dodgePressed: false },
    ]);
    expect(tick2.players[0].x - tick1.players[0].x).toBeCloseTo(DODGE_STEP, 10);
    expect(tick2.players[0].z).toBeCloseTo(tick1.players[0].z, 10);
    expect(tick2.players[0].dodgeTicks).toBe(DODGE_DURATION_TICKS - 2);

    expect(tick2.players[1].x - tick1.players[1].x).toBeCloseTo(
      -DODGE_STEP,
      10,
    );
    expect(tick2.players[1].z).toBeCloseTo(tick1.players[1].z, 10);
    expect(tick2.players[1].dodgeTicks).toBe(DODGE_DURATION_TICKS - 2);
  });

  test("enforces exact configured dodge duration boundary and ignores retriggers while active", () => {
    let state = makeState();

    // Tick 1: trigger moving dodge for slot 1; slot 2 walks
    state = stepMovement(state, [
      { slot: 1, x: 0, z: -1, dodgePressed: true },
      { slot: 2, x: 0, z: -1, dodgePressed: false },
    ]);
    expect(state.tick).toBe(1);
    expect(state.players[0].dodgeTicks).toBe(DODGE_DURATION_TICKS - 1);
    expect(state.players[0].z).toBeCloseTo(-DODGE_STEP, 10);
    expect(state.players[1].dodgeTicks).toBe(0);
    expect(state.players[1].z).toBeCloseTo(-WALK_STEP, 10);

    // Remaining ticks: keep pressing dodgePressed: true to prove retriggers are ignored,
    // including on the final active tick (when entering with dodgeTicks === 1).
    for (let tick = 2; tick <= DODGE_DURATION_TICKS; tick++) {
      const prevZ = state.players[0].z;
      state = stepMovement(state, [
        { slot: 1, x: 0, z: -1, dodgePressed: true },
        { slot: 2, x: 0, z: -1, dodgePressed: false },
      ]);
      expect(state.tick).toBe(tick);
      expect(state.players[0].z - prevZ).toBeCloseTo(-DODGE_STEP, 10);
      expect(state.players[0].dodgeTicks).toBe(DODGE_DURATION_TICKS - tick);
    }

    // After all boosted steps, dodgeTicks === 0
    expect(state.players[0].dodgeTicks).toBe(0);
    expect(state.players[0].z).toBeCloseTo(-DODGE_DURATION_TICKS * DODGE_STEP, 10);
    expect(state.players[1].z).toBeCloseTo(-DODGE_DURATION_TICKS * WALK_STEP, 10);

    // Next tick without dodge press: returns to walking speed
    const nextWalk = stepMovement(state, [
      { slot: 1, x: 0, z: -1, dodgePressed: false },
    ]);
    expect(nextWalk.tick).toBe(DODGE_DURATION_TICKS + 1);
    expect(nextWalk.players[0].dodgeTicks).toBe(0);
    expect(nextWalk.players[0].z - state.players[0].z).toBeCloseTo(
      -WALK_STEP,
      10,
    );

    // Next tick with a new moving dodge press: starts a fresh dodge
    const nextRedodge = stepMovement(state, [
      { slot: 1, x: 0, z: -1, dodgePressed: true },
    ]);
    expect(nextRedodge.tick).toBe(DODGE_DURATION_TICKS + 1);
    expect(nextRedodge.players[0].dodgeTicks).toBe(DODGE_DURATION_TICKS - 1);
    expect(nextRedodge.players[0].z - state.players[0].z).toBeCloseTo(
      -DODGE_STEP,
      10,
    );
  });

  test("does not mutate input state or inputs and preserves extra fields", () => {
    const player1 = Object.freeze({
      slot: 1 as const,
      x: -1,
      z: 0,
      dodgeTicks: 0,
      hp: 100,
      name: "Logan",
    });
    const player2 = Object.freeze({
      slot: 2 as const,
      x: 1,
      z: 0,
      dodgeTicks: 0,
      hp: 90,
      name: "Rob",
    });
    const initial = Object.freeze({
      tick: 5,
      arena: "mars-test",
      players: Object.freeze([player1, player2]),
    });

    const input1 = Object.freeze({
      slot: 1 as const,
      x: 1,
      z: 0,
      dodgePressed: true,
    });
    const inputs = Object.freeze([input1]);

    const next = stepMovement(initial, inputs);

    // New references returned at every level
    expect(next).not.toBe(initial);
    expect(next.players).not.toBe(initial.players);
    expect(next.players[0]).not.toBe(player1);
    expect(next.players[1]).not.toBe(player2);

    // Original frozen state and inputs remain untouched
    expect(initial.tick).toBe(5);
    expect(initial.players[0].x).toBe(-1);
    expect(initial.players[0].dodgeTicks).toBe(0);
    expect(inputs[0]).toEqual({ slot: 1, x: 1, z: 0, dodgePressed: true });

    // Extra fields preserved on both state and player objects
    expect(next.tick).toBe(6);
    expect(next.arena).toBe("mars-test");
    expect(next.players[0].hp).toBe(100);
    expect(next.players[0].name).toBe("Logan");
    expect(next.players[1].hp).toBe(90);
    expect(next.players[1].name).toBe("Rob");
  });
});

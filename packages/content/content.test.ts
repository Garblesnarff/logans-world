import { expect, test } from "bun:test";
import { movement, trainerSweep, readMovement, readSweep } from "./src";

test("separate experiments cannot mutate the default balance", () => {
  const input = { ...movement, walkMps: 2.75 };
  const trial = readMovement(input);
  input.walkMps = 10;
  expect(trial.walkMps).toBe(2.75);
  expect(Object.isFrozen(trial)).toBe(true);
  expect(Object.isFrozen(trainerSweep)).toBe(true);
});

test("invalid movement data fails before play", () => {
  for (const input of [null, {}, [], { ...movement, walkMps: "4" },
    { ...movement, walkMps: Infinity }, { ...movement, dodgeTicks: 1.5 },
    { ...movement, immuneFrom: movement.immuneThrough + 1 },
    { ...movement, immuneThrough: movement.dodgeTicks - 1 },
    { ...movement, version: 2 }, { ...movement, walkSpeed: 5 }]) {
    expect(() => readMovement(input)).toThrow();
  }
});

test("invalid sweeps cannot produce broken attack windows", () => {
  for (const patch of [{ activeTicks: 0 }, { radiusMetres: -1 }, { damagePips: 0.5 },
    { arcDegrees: 361 }, { recoveryTicks: NaN }, { windupTicks: undefined }]) {
    expect(() => readSweep({ ...trainerSweep, ...patch })).toThrow();
  }
});

test("oversized actions are rejected before simulation", () => {
  expect(() => readMovement({ ...movement, dodgeTicks: Number.MAX_SAFE_INTEGER })).toThrow();
  expect(() => readSweep({ ...trainerSweep, windupTicks: 3599 })).toThrow();
});

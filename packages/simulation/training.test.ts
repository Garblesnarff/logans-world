import { expect, test } from "bun:test";
import { createTraining, stepTraining, stepMovement } from "./src";
import { trainerSweep, movement } from "@logans-world/content";

test("each player loses one hit per swing and restarting restores both", () => {
  let round = createTraining();
  const start = round;
  for (let i = 0; i < trainerSweep.windupTicks + trainerSweep.activeTicks; i++)
    round = stepTraining(round, round.world);
  expect(round.health).toEqual(
    start.health.map((h) => Math.max(0, h - trainerSweep.damagePips)),
  );
  expect(round.sweep.hitSlots).toEqual([1, 2]);
  expect(createTraining()).toEqual(start);
});

test("two moving dodges escape the locked sweep", () => {
  let round = createTraining();
  for (
    let i = 0;
    i < trainerSweep.windupTicks + trainerSweep.activeTicks;
    i++
  ) {
    const inputs = round.world.players.map(({ slot }) => ({
      slot,
      x: 0,
      z: i >= trainerSweep.windupTicks - movement.immuneFrom ? 1 : 0,
      dodgePressed: i === trainerSweep.windupTicks - movement.immuneFrom,
    }));
    round = stepTraining(round, stepMovement(round.world, inputs));
  }
  expect(round.health).toEqual(createTraining().health);
  expect(round.sweep.hitSlots).toEqual([]);
  expect(round.feedback.map((f) => f?.kind)).toEqual(["dodged", "dodged"]);
});

test("a shared knockout freezes the drill until a joint reset", () => {
  let round = createTraining();
  for (
    let i = 0;
    i <
    3 *
      (trainerSweep.windupTicks +
        trainerSweep.activeTicks +
        trainerSweep.recoveryTicks);
    i++
  ) {
    if (round.finished) break;
    round = stepTraining(round, stepMovement(round.world, []));
  }
  expect(round.finished).toBe(true);
  expect(round.health).toEqual([0, 0]);
  expect(stepTraining(round, stepMovement(round.world, []))).toBe(round);
  expect(createTraining().world.tick).toBe(0);
});

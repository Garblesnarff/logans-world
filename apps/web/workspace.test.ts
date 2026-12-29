import { expect, test } from "bun:test";
import { createSession, stepMovement, TICKS_PER_SECOND } from "./src";

test("the browser workspace starts independent two-player sessions", () => {
  const first = createSession();
  expect(first.players.map(player => player.slot)).toEqual([1, 2]);
  first.tick += TICKS_PER_SECOND;
  expect(first.tick).toBe(60);
  expect(createSession().tick).toBe(0);
});


test("movement works through the public package on the first tick", () => {
  const next = stepMovement(createSession(), [
    { slot: 1, x: 1, z: 0, dodgePressed: false },
  ]);
  expect(next.players[0].x).toBeCloseTo(-1 + 4 / 60);
  expect(next.players[0].z).toBe(0);
  expect(next.players[1].x).toBe(1);
});

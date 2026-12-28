import { expect, test } from "bun:test";
import { createSession } from "./src";

test("players spawn on opposite sides with independent movement state", () => {
  const session = createSession();
  expect(session.players).toEqual([
    { slot: 1, x: -1, z: 0, dodgeTicks: 0 },
    { slot: 2, x: 1, z: 0, dodgeTicks: 0 },
  ]);
  session.players[0].dodgeTicks = 18;
  expect(session.players[1].dodgeTicks).toBe(0);
  expect(createSession().players[0].dodgeTicks).toBe(0);
});

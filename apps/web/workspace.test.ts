import { expect, test } from "bun:test";
import { createSession, TICKS_PER_SECOND } from "./src";

test("the browser workspace starts independent two-player sessions", () => {
  const first = createSession();
  expect(first.players.map(player => player.slot)).toEqual([1, 2]);
  first.tick += TICKS_PER_SECOND;
  expect(first.tick).toBe(60);
  expect(createSession().tick).toBe(0);
});

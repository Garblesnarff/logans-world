import { test, expect } from "bun:test";
import { escapeCue, treeRound } from "./src/treeRound";
import { createSession, casterConfig } from "@logans-world/simulation";
import { tree } from "./src/arena";
for (const both of [false, true])
  test("tree drill tracks one runner and freezes for two: " + both, () => {
    const game = treeRound(),
      { players } = createSession();
    for (let tick = 0; tick < casterConfig.windupTicks + 30; tick++) {
      players.forEach((p, i) => {
        p.x = i ? 2 : -2;
        p.z = tree.z + 1.6 - (i && !both ? 0 : Math.min(tick, 64) / 15);
      });
      game.step(players);
    }
    expect(game.frame.caster.aim.lost).toBe(both);
    expect(game.frame.impactAge).toBeGreaterThan(casterConfig.windupTicks);
    expect(game.frame.outcomes).toContain("Hit");
    expect(treeRound().frame.impactAge).toBe(-1);
  });
test("frozen target prompts only the players still inside or on the rim", () => {
  const point = { x: -2, z: -7 };
  expect(
    [point, { x: -1, z: -7 }, { x: -2, z: -8.01 }].map((p) =>
      escapeCue(p, point, 1),
    ),
  ).toEqual(["Move", "Move", "Clear"]);
});

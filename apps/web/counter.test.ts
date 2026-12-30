import { test, expect } from "bun:test";
import { treeRound } from "./src/treeRound";
import { tree, constrain } from "./src/arena";
import { createSession, stepMovement } from "@logans-world/simulation";
import { treeFight } from "../../packages/content/src/index";
import { Controls } from "./src/input";
import { timing } from "./src/shot";

test("keyboard and pad edges are independent and consumed once", () => {
  const c = new Controls();
  c.pressed.add("KeyF");
  c.pressed.add("KeyL");
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false }));
  const p = {
    index: 0,
    connected: true,
    mapping: "standard",
    buttons,
    axes: [0, 0, 0, 0],
  } as Gamepad;
  const fire = () => c.sample([p]).map((x) => x.shootPressed);
  expect(fire()).toEqual([true, true]);
  expect(fire()).toEqual([false, false]);
  buttons[0].pressed = buttons[2].pressed = true;
  expect(fire()).toEqual([false, false]);
  buttons[0].pressed = buttons[2].pressed = false;
  fire();
  c.pressed.add("KeyL");
  expect(fire()).toEqual([false, false]);
  buttons[2].pressed = true;
  expect(fire()).toEqual([false, true]);
  expect(fire()).toEqual([false, false]);
});
test("early shot misses, dodge cancels a later throw before release", () => {
  const game = treeRound(),
    { players } = createSession();
  for (let i = 1; i <= timing[0].duration; i++) {
    game.step(players, [i === 1]);
    if (i <= timing[0].release)
      expect(game.frame.counter?.flights[0]).toBeNull();
    if (i === 1 + timing[0].release)
      expect(game.frame.counter?.flights[0]?.hit).toBe(false);
  }
  for (let i = 0; i < 40; i++) game.step(players, [i === 10], [i === 15]);
  expect(game.frame.counter?.score).toBe(0);
  expect(game.frame.counter?.age[0]).toBe(0);
  expect(game.frame.counter?.flights[0]).toBeNull();
});
for (const shooter of [0, 1])
  test(
    "P" + (shooter + 1) + " can shoot with the partner behind, on foot",
    () => {
      const game = treeRound();
      let world = createSession();
      world.players.forEach((p, i) => {
        p.x = i ? 2 : -2;
        p.z = tree.z + 1.6;
      });
      let ready = -1,
        hit = -1;
      // The team hit stops the cast for the stagger. The spell comes after it.
      for (let n = 0; n < 180 + treeFight.staggerTicks; n++) {
        const lost = game.frame.caster.aim.lost;
        const old = world;
        world = stepMovement(
          world,
          world.players.map(({ slot }, i) => ({
            slot,
            x: lost && i === shooter && n < 92 ? (i ? -1 : 1) : 0,
            z: !lost
              ? n < 2 + (i === shooter ? 5 : 0)
                ? 0
                : -1
              : i === shooter
                ? 0
                : 1,
            dodgePressed: false,
          })),
        );
        world.players.forEach((p, i) => {
          const prev = old.players[i];
          Object.assign(p, constrain(prev.x, prev.z, p.x, p.z));
        });
        game.step(
          world.players,
          [0, 1].map((i) => i === shooter && ready >= 0 && n === ready + 1),
        );
        const f = game.frame.counter!;
        if (f.eligible[shooter] && ready < 0) ready = n;
        if (f.won && hit < 0) hit = n;
      }
      console.log({
        shooter: shooter + 1,
        lost: game.frame.lostAge,
        ready,
        hit,
        outcomes: game.frame.outcomes,
      });
      expect(ready).toBeGreaterThan(0);
      expect(hit).toBe(ready + 1 + timing[shooter].release);
      expect(game.frame.outcomes).toEqual(["Safe", "Safe"]);
      expect(game.frame.counter?.score).toBe(1);
    },
  );
// Simulation timing boundary with real caster state. Hold each player in place
// after reaching the arc, then change only the input tick.
for (const press of [139, 140]) {
  test("trigger tick " + press + " resolves against the release tick", () => {
    const game = treeRound(),
      { players } = createSession();
    for (let n = 0; n < 206; n++) {
      players.forEach((p, i) => {
        p.x = i ? 2 : -2;
        p.z = tree.z + 1.6 - Math.min(64, n) / 15;
        if (i && n > 70) p.z = Math.min(tree.z + 1.6, p.z + (n - 70) / 15);
      });
      game.step(players, [n === press]);
      if (n === 138) expect(game.frame.counter?.eligible[0]).toBe(true);
      if (n === 140) expect(game.frame.counter?.eligible[0]).toBe(false);
    }
    const result = game.frame.counter!;
    expect(result.score).toBe(press === 139 ? 1 : 0);
    expect(result.feedback).toContain(press === 139 ? "Team hit" : "Too late");
  });
}

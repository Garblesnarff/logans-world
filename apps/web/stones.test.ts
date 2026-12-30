import { test, expect } from "bun:test";
import { stones } from "./src/stones";
import { createSession } from "@logans-world/simulation";
import { Scene } from "three";
test("arena throws cancel, carve independently, deepen, break and reset across drills", () => {
  const s = stones(new Scene(), false),
    w = createSession();
  const step = (p = false, q = false, d = false) => {
    w.tick++;
    s.step(w, [p, q], [d, false]);
  };
  function settle() {
    for (let i = 0; i < 80; i++) step();
  }
  step(true);
  step(false, false, true);
  settle();
  expect(s.debug()?.[0].hp).toBe(100);
  let removed = 0;
  for (let i = 1; i <= 4; i++) {
    step(true, i === 1);
    settle();
    const [a, b] = s.debug()!;
    expect(a.hp).toBe(100 - i * 25);
    expect(a.removed).toBeGreaterThan(removed);
    removed = a.removed;
    expect(b.hp).toBe(75);
  }
  s.reset(false);
  step(true);
  settle();
  expect(s.debug()).toBeNull();
  s.reset(true);
  expect(s.debug()?.map((p) => p.removed)).toEqual([0, 0]);
  w.players[0].z = 5;
  step(true);
  settle();
  expect(s.debug()?.[0].hp).toBe(100);
});

import { sameIntent } from "./src/arena";
import { test, expect } from "bun:test";
import { constrain, height, relative, obstacle } from "./src/arena";

test("slope and upper terrace share endpoints and path limits", () => {
  expect([height(-2), height(-3.5), height(-5)]).toEqual([0, 0.75, 1.5]);
  expect(constrain(2, -2, 2, -2.1).z).toBe(-2);
  expect(constrain(1, -2, 1, -2.1).z).toBe(-2.1);
  expect(constrain(1.2, -3, 1.4, -3).x).toBeCloseTo(1.25);
  expect(constrain(8.7, 4, 9, 4).x).toBeCloseTo(8.7);
});
test("player cannot enter the pillar", () => {
  expect(constrain(obstacle.x - 1.1, 0, obstacle.x - 1, 0).x).toBeLessThan(
    obstacle.x - 1,
  );
});
test("camera-relative travel follows yaw", () => {
  expect(relative(0, -1, Math.PI / 2).x).toBeCloseTo(-1);
});

test("a gradual stick turn releases the heading held across a lock", () => {
  const held = { x: 0, z: -1 };
  expect(
    [0, 10, 20, 40].map((deg) =>
      sameIntent(held, relative(0, -1, (deg * Math.PI) / 180)),
    ),
  ).toEqual([true, true, true, false]);
  expect(sameIntent(held, { x: 0, z: 0 })).toBe(false);
});

import { expect, test } from "bun:test";
import * as T from "three";
import { bindMotion } from "./src/motion";
function setup(duration = 18) {
  const model = new T.Group();
  const clips = [
    ["Idle", 2],
    ["Walk", 0.5],
    ["Dodge", 0.3],
    ["Shoot", 0.5],
  ].map(
    ([name, d]) =>
      new T.AnimationClip(String(name), Number(d), [
        new T.NumberKeyframeTrack(".position[y]", [0, Number(d)], [0, 1]),
      ]),
  );
  return bindMotion(model, clips, 4, duration);
}
test("walk follows actual displacement and idle resumes when blocked", () => {
  const a = setup();
  for (let i = 0; i < 12; i++) a.step(2 / 60, 0, 0);
  expect(a.name).toBe("Walk");
  expect(a.time).toBeCloseTo(0.1);
  a.step(0, 0, 0);
  expect(a.name).toBe("Idle");
});
test("dodge owns its final step and uses configured duration", () => {
  for (const n of [12, 18, 24]) {
    const a = setup(n);
    for (let remaining = n - 1; remaining >= 0; remaining--)
      a.step(0.1, remaining + 1, remaining);
    expect(a.name).toBe("Dodge");
    expect(a.time).toBeCloseTo(0.3);
    a.step(0.1, 0, 0);
    expect(a.name).toBe("Walk");
    a.reset();
    expect(a.name).toBe("Idle");
    expect(a.time).toBe(0);
  }
});
test("shot reaches its release pose on 12 ticks after input and yields to dodge", () => {
  const a = setup();
  for (let age = 1; age <= 13; age++) a.step(0, 0, 0, age);
  expect(a.name).toBe("Shoot");
  expect(a.time).toBeCloseTo(0.2);
  a.step(0.1, 0, 17, 13);
  expect(a.name).toBe("Dodge");
  a.reset();
  expect(a.name).toBe("Idle");
});

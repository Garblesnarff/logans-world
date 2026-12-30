import { test, expect } from "bun:test";
import { group } from "./group.js";
import { Stone } from "./field.js";
test("independent props, simultaneous damage and reset", () => {
  const g = group(2, () => ({ mesh: { position: { set() {} } }, upload() {} }));
  g.impact([0, 3, 0], 31, 32, 127, 0);
  expect(g.props.map((p) => p.stone.removed)).toEqual([1, 0, 0, 1]);
  g.reset();
  expect(g.total("removed")).toBe(0);
  expect(g.total("used")).toBe(0);
  for (const w of [0, 5, -1, 1.5, Infinity]) expect(() => group(w)).toThrow();
});
test("packed overlapping spheres agree with integer distance across full words and edges", () => {
  const s = new Stone();
  const cuts = [
    [32, 40, 40, 40],
    [63, 40, 40, 32],
    [0, 0, 0, 12],
  ];
  for (const c of cuts) s.cut(...c);
  let count = 0;
  for (let x = 0; x < 100; x++)
    for (let y = 0; y < 82; y++)
      for (let z = 0; z < 82; z++) {
        const hit = cuts.some(
          ([a, b, c, r]) => (x - a) ** 2 + (y - b) ** 2 + (z - c) ** 2 <= r * r,
        );
        if (hit) count++;
        if (s.solid(x, y, z) === hit) throw Error([x, y, z].join());
      }
  expect(s.removed).toBe(count);
});
test("simulation deduplicates hits, hides one broken stone and resets it", () => {
  const g = group(2, () => ({ mesh: { position: { set() {} } }, upload() {} }));
  for (const i of [1, 1, 2, 3, 4, 5])
    g.impact([2], 50 * i, 256, 511, 24, String(i));
  expect(g.state.replay.carves.length).toBe(4);
  expect(g.props[2].mesh.visible).toBe(false);
  expect(g.props[1].stone.removed).toBe(0);
  g.reset();
  expect(g.props[2].mesh.visible).toBe(true);
  expect(g.state.replay.carves).toEqual([]);
});

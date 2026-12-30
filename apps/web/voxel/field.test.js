import { test, expect } from "bun:test";
import { Stone } from "./field";
test("one cubic millimetre at the page boundary, repeat and reset", () => {
  const s = new Stone();
  s.cut(31, 32, 511, 0);
  expect(s.removed).toBe(1);
  expect(s.solid(31, 32, 511)).toBe(false);
  for (const p of [
    [30, 32, 511],
    [32, 32, 511],
    [31, 32, 510],
    [31, 31, 511],
  ])
    expect(s.solid(...p)).toBe(true);
  expect(s.cut(31, 32, 511, 0).size).toBe(0);
  s.reset();
  expect(s.solid(31, 32, 511)).toBe(true);
  s.cut(12, 34, 56, 0);
  expect(s.removed).toBe(1);
});
test("spherical internal cavity crosses eight pages and replays exactly", () => {
  const s = new Stone();
  s.cut(128, 128, 128, 3);
  expect(s.used).toBe(8);
  expect(s.removed).toBe(123);
  const before = s.words.slice();
  s.reset();
  s.cut(128, 128, 128, 3);
  expect(s.words).toEqual(before);
  expect(s.solid(128, 128, 132)).toBe(true);
});
test("reject invalid edits and exhausted pages before writing", () => {
  const s = new Stone();
  for (const x of [-1, 512, NaN, 0.4, Infinity])
    expect(() => s.cut(x, 0, 0, 1)).toThrow();
  s.used = 512;
  expect(() => s.cut(0, 0, 0, 1)).toThrow();
  expect(s.removed).toBe(0);
});
test("through-cut opens both faces and preserves neighboring columns", () => {
  const s = new Stone();
  for (let i = 0; i < 22; i++) s.cut(8, 320, 511 - 24 * i, 40);
  for (let z = 0; z < 512; z++) {
    expect(s.solid(8, 320, z)).toBe(false);
    expect(s.solid(49, 320, z)).toBe(true);
  }
});

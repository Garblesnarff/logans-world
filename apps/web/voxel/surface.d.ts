import type { Stone } from "./field";
export function surface(stone: Stone): {
  mesh: import("three").Mesh;
  upload(rows: Set<number>): void;
};

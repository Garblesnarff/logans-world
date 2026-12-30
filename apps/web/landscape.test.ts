import { expect, test } from "bun:test";
import { detailFor } from "./src/landscape";
test("software and unknown graphics start low, hardware can use full", () => {
  for (const name of [
    "",
    "ANGLE (SwiftShader Device)",
    "Mesa llvmpipe",
    "Software Renderer",
  ])
    expect(detailFor(name, null)).toBe("low");
  expect(detailFor("Apple M4", null)).toBe("full");
  expect(detailFor("Apple M4", "low")).toBe("low");
  expect(detailFor("SwiftShader", "full")).toBe("full");
  expect(detailFor("SwiftShader", "invalid")).toBe("low");
});

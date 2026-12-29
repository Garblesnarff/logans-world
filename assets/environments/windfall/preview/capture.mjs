// Renders the evidence frames as PNG. captures.py runs this and assembles the sheets and loops.
//   node capture.mjs OUT_DIR
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { open } from "./browser.mjs";

const out = resolve(process.argv[2]);
const PI = Math.PI;
export const stills = {
  low: ["meadow", 0, { mode: "low" }],
  high: ["meadow", 0, { mode: "high" }],
  flight: ["cast", 143, { mode: "low" }],
  terrace: ["terrace", 116, { mode: "low" }],
  rear: ["terrace", 116, { mode: "free", yaw: PI, pitch: 0.35, distance: 11 }],
  bridge: ["bridge", 78, { mode: "free", yaw: -1.2, pitch: 0.2, distance: 6 }],
  close: ["terrace", 116, { mode: "free", yaw: 0.5, pitch: 0.25, distance: 6 }],
  wide: ["meadow", 0, { mode: "free", yaw: 0.6, pitch: 0.3, distance: 24 }],
  back: ["meadow", 0, { mode: "free", yaw: -2.3, pitch: 0.22, distance: 22 }],
  portrait: ["terrace", 116, { mode: "low" }, [390, 844]],
};
const moods = [["terrace", 0], ["terrace", 48], ["terrace", 116], ["confuse", 100], ["confuse", 116], ["confuse", 158]];
const b = await open();
const save = (name, data) => writeFileSync(join(out, name + ".png"), Buffer.from(data.split(",")[1], "base64"));
const shot = (scenario, tick, view, size) => b.page.evaluate(([s, t, v, z]) => (stage.seek(s, t), shot(v, z)), [scenario, tick, view, size]);
try {
  for (const variant of ["meadow", "windfall"]) {
    await b.page.evaluate(async (variant) => {
      window.stage?.dispose();
      window.stage = await lib.createStage(renderer, { variant });
      await new Promise((r) => setTimeout(r, 400)); // bolt and burst
    }, variant);
    for (const [name, spec] of Object.entries(stills)) save(`${variant}-${name}`, await shot(...spec));
  }
  for (const [i, [s, t]] of moods.entries()) save(`mood-${i}`, await shot(s, t, { mode: "free", yaw: 0.45, pitch: 0.62, distance: 9.5, focus: [{ x: -1, z: -7.6, y: 1.5 }, { x: 1, z: -7.6, y: 1.5 }] }));
  const loops = {
    cast: [50, 4, (i) => ["cast", i * 4, { mode: "low" }]],
    confuse: [45, 4, (i) => ["confuse", i * 4, { mode: "low" }]],
    orbit: [100, 12, (i) => ["cast", i * 12, { mode: "free", yaw: (i / 100) * 2 * PI, pitch: 0.35, distance: 14 }, [480, 270]]],
  };
  for (const [name, [count, , at]] of Object.entries(loops)) for (let i = 0; i < count; i++) save(`${name}-${String(i).padStart(3, "0")}`, await shot(...at(i)));
  if (b.problems.length) throw new Error(b.problems.join("\n"));
} finally {
  await b.close();
}

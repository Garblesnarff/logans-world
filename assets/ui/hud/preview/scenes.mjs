// The scenes behind the HUD: the real heroes, sets and camera solver of the game, at its internal resolution. node scenes.mjs
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { open } from "../../../environments/first-room/preview/browser.mjs";
const here = join(dirname(fileURLToPath(import.meta.url)), "scenes"), SIZES = { wide: [640, 360], tall: [195, 422] };
const JOBS = {
  meadow: ["../../../models/tree-defeat/preview/stage.js", [[-2.2, -3.0], [2.3, -4.9]]],
  stairs: ["../../../environments/blue-entrance/preview/stage.js", [[-0.9, -6.4], [0.8, -7.6]]],
  room: ["../../../environments/first-room/preview/stage.js", [[-1.6, -4.6], [1.5, -5.4]]],
};
const map = {};
await Promise.all(Object.entries(JOBS).map(async ([name, [module, at]]) => {
  const b = await open(module), shots = await b.page.evaluate(async ({ name, at, SIZES }) => {
    const { T } = lib, stage = await lib.createStage(renderer), out = {}, P = at.map(([x, z]) => ({ x, z })), g = stage.actors.map((a) => a.g);
    if (name === "meadow") stage.players = P; else if (name === "stairs") stage.put(P, 7.2, [Math.PI, Math.PI]); else stage.reset(P, [2.2, -2.4]);
    stage.tick = 30; const paint = (mode, size) => { renderer.setSize(...size, false); name === "stairs" ? stage.draw({ mode }, { size }) : stage.draw({ mode }); };
    paint("low", SIZES.wide); await new Promise((r) => setTimeout(r, 900));
    for (const [shape, size] of Object.entries(SIZES)) for (const mode of ["low", "high"]) {
      paint(mode, size); const camera = stage.camera, box = (list) => { const p = list.map((v) => v.clone().project(camera)), x = p.map((v) => (v.x + 1) / 2), y = p.map((v) => (1 - v.y) / 2); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)].map((v) => +v.toFixed(3)); };
      const body = (o, r, h, from = 0) => box([-r, r].flatMap((x) => [-r, r].flatMap((z) => [from, h].map((y) => new T.Vector3(o.x + x, o.y + y, o.z + z)))));
      out[`${name}-${mode}-${shape}`] = { picture: renderer.domElement.toDataURL("image/webp", 0.92), heroes: g.map((n) => body(n.position, 0.5, 1.73)), tree: name === "meadow" ? body(stage.boss.position, 0.9, 2.9, 1.2) : null };
    } return out;
  }, { name, at, SIZES });
  for (const [n, s] of Object.entries(shots)) { writeFileSync(join(here, n + ".webp"), Buffer.from(s.picture.split(",")[1], "base64")); map[n] = { heroes: s.heroes, tree: s.tree }; }
  if (b.problems.length) { console.log(name, b.problems.slice(0, 3)); process.exitCode = 1; } await b.close();
}));
writeFileSync(join(here, "scenes.json"), JSON.stringify(Object.fromEntries(Object.entries(map).sort()), null, 1) + "\n"); console.log(Object.keys(map).length, "scenes");

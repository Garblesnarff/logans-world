// Takes the pictures of the real models: node plates.mjs [NAME ...]. Needed only when a model changes.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { open } from "../../../environments/first-room/preview/browser.mjs";
const here = dirname(fileURLToPath(import.meta.url)), b = await open("../../../ui/hud/source/plates.js"), front = (y, tall) => ({ eye: [0, y, -6], target: [0, y, 0], tall }), side = { eye: [4, 1.7, -3], target: [0, 0.86, 0], tall: 2.1 };
const jobs = {
  head1: { model: "p1", only: ["Head"], ...front(1.33, 0.95) }, head2: { model: "p2", only: ["Head"], ...front(1.36, 0.95) },
  tree: { model: "tree", ...front(2.08, 4.7) }, face: { model: "tree", ...front(1.98, 2.0), only: ["Aim", "Body_1", "Body_3", "Brow"] }, bald: { model: "tree", ...front(2.08, 4.7), hide: ["Leaves"] },
  pick: { model: "pick", only: ["Pickaxe"], eye: [-5, 0.1, 0], target: [0, 0.1, 0], tall: 1.3 }, shot: { model: "shot", eye: [3, 1.2, 0], target: [0, 0, 0], tall: 1.0 },
  slime: { model: "slime", clip: "Idle", at: 0, eye: [5, 2.2, -2.6], target: [0, 0.5, 0], tall: 2 },
};
for (const n of [1, 2]) Object.assign(jobs, { ["swing" + n]: { model: "p" + n, swing: 12, hide: ["Pickaxe"], eye: [-4, 1.7, -2], target: [0, 1, -0.2], tall: 3 }, ["walk" + n]: { model: "p" + n, clip: "Walk", at: 0.1, ...side }, ["dodge" + n]: { model: "p" + n, clip: "Dodge", at: 0.15, ...side }, ["shoot" + n]: { model: "p" + n, clip: "Shoot", at: 0.25, ...side }, ["stand" + n]: { model: "p" + n, clip: "Idle", at: 0, eye: [1.5, 2, -6], target: [0, 0.86, 0], tall: 2.1 }, ["back" + n]: { model: "p" + n, clip: "Idle", at: 0, eye: [0, 3, 5], target: [0, 0.86, 0], tall: 2.1 } });
const some = process.argv.slice(2);
for (const [n, j] of Object.entries(jobs)) if (!some.length || some.includes(n)) writeFileSync(join(here, "plates", n + ".png"), Buffer.from((await b.page.evaluate((j) => lib.plate(renderer, j), j)).split(",")[1], "base64"));
console.log(Object.keys(jobs).length, "plates", b.problems); await b.close();

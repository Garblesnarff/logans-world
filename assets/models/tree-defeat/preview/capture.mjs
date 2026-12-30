// Raw pictures and frames: node capture.mjs OUT [--ideas ideas.glb] [--film] [--reduced]. captures.py makes the sheets.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { open } from "./browser.mjs";
const out = process.argv[2], has = (n) => process.argv.includes(n), ideas = has("--ideas") ? "data:model/gltf-binary;base64," + readFileSync(process.argv[process.argv.indexOf("--ideas") + 1]).toString("base64") : null;
mkdirSync(out, { recursive: true });
const near = { mode: "free", yaw: 0, pitch: 0.2, distance: 8, focus: [{ x: -1, z: -6.6, y: 1.7 }, { x: 1, z: -6.6, y: 1.7 }] }, low = { mode: "low" }, high = { mode: "high" }, small = [400, 360], wide = [640, 360];
const jobs = [];
if (has("--ideas")) for (const idea of ["dizzy", "sneeze", "nap"]) for (const t of [8, 46, 92, 104, 226]) jobs.push({ name: `idea-${idea}-${t}`, idea, t, view: near, size: small });
else if (has("--reduced")) { for (const t of [20, 104, 150, 230]) jobs.push({ name: "calm-defeat-" + t, act: "defeat", t, view: near, size: small }); for (const [act, t] of [["leave", 30], ["leave", 90], ["return", 30], ["return", 80]]) jobs.push({ name: `calm-${act}-${t}`, act, t, view: near, size: small }); }
else if (!has("--film")) {
  for (const t of [4, 24, 46, 92, 101, 124, 152, 166, 185, 230]) jobs.push({ name: "defeat-" + t, act: "defeat", t, view: near, size: small });
  for (const side of ["front", "behind"]) for (const [m, view] of [["low", low], ["high", high]]) for (const t of [92, 104, 150, 232]) jobs.push({ name: `game-${side}-${m}-${t}`, act: "defeat", side, t, view, size: wide });
  for (const [act, ts] of [["leave", [44, 88, 100, 112, 140]], ["return", [26, 54, 76, 85, 97]]]) for (const t of ts) jobs.push({ name: `${act}-${t}`, act, t, view: near, size: small });
  const hero = [{ x: 2.3, z: -5.7 }, { x: -1.2, z: -4.4 }];
  for (const t of [114, 128, 142]) jobs.push({ name: "reward-" + t, act: "defeat", t, view: near, size: small });
  for (const t of [272, 287, 292]) jobs.push({ name: "reward-" + t, act: "defeat", pick: 260, players: hero, t, view: near, size: small });
  const far = [{ x: -7.3, z: 4.8 }, { x: -6.3, z: 5.5 }], ahead = [{ x: 0.4, z: 1.9 }, { x: 1.5, z: 2.4 }];
  jobs.push({ name: "far-low", act: "defeat", t: 260, players: far, view: low, size: wide }, { name: "far-high", act: "defeat", t: 260, players: ahead, view: high, size: wide });
}
const b = await open(), reducedMotion = has("--reduced"), save = (n, d) => writeFileSync(join(out, n + ".png"), Buffer.from(d.split(",")[1], "base64"));
await b.page.evaluate(async (o) => {
  window.stage = await lib.createStage(renderer, o); stage.draw(); await new Promise((r) => setTimeout(r, 500));
  window.show = (j) => { const T0 = 1000, { kit } = stage; stage.side(j.side ?? "front"); stage.players = (j.players ?? lib.PLACES.front).map((p) => ({ ...p })); if (j.idea) lib.play(kit, j.idea, T0); if (j.act !== "return" && !j.idea) kit.defeat({ tick: j.act === "leave" ? T0 - 260 : T0 }); if (j.act === "leave") { kit.leave({ tick: T0 }); kit.pickup({ tick: T0 - 100, by: { x: 0, y: 0, z: 0 } }); } if (j.act === "return") kit.comeBack({ tick: T0, role: j.role }); if (j.pick) kit.pickup({ tick: T0 + j.pick, by: { ...j.players[0], y: 1.5 } }); stage.tick = T0 + j.t; };
}, { ideas, reducedMotion });
for (const j of jobs) save(j.name, await b.page.evaluate((j) => { show(j); return shot(j.view, j.size); }, j));
if (has("--film")) { // one take: hit, sneeze, rest, pickup, goodbye, and the return in the healer role
  const n = 660, frames = await b.page.evaluate(({ n, near }) => { stage.still = true; const { kit } = stage, list = [], T0 = 1000; stage.side("front"); const P = (stage.players = [{ x: 1.5, z: -3.3 }, { x: -1.5, z: -3.1 }]); kit.defeat({ tick: T0 });
    for (let t = 0; t < n; t++) { stage.tick = T0 + t; if (t === 296) kit.pickup({ tick: T0 + t, by: { ...P[0], y: 1.5 } }); if (t === 350) kit.leave({ tick: T0 + t }); if (t === 528) kit.comeBack({ tick: T0 + t, role: "healer" });
      const go = t > 225 && t < 292; P[0].walk = go; if (go) { const u = (t - 225) / 67; P[0].x = 1.5 + (u > 0.55 ? (u - 0.55) / 0.45 : 0) * 0.55; P[0].z = -3.3 - Math.min(1, u / 0.55) * 1.9; P[0].look = u < 0.55 ? Math.PI : Math.PI / 2; } else if (t >= 292) P[0].look = undefined;
      if (t % 7 === 0) list.push(shot(near, [340, 260])); }
    return list; }, { n, near });
  frames.forEach((d, i) => save("film-" + String(i).padStart(3, "0"), d));
}
if (b.problems.length) { console.log(b.problems.slice(0, 5)); process.exitCode = 1; }
await b.close();

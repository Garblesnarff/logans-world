// Makes the raw pictures for captures.py: node capture.mjs OUT
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { repo } from "./server.mjs";
import { open } from "./browser.mjs";
const out = process.argv[2], save = (n, d) => writeFileSync(join(out, n + ".png"), Buffer.from(d.split(",")[1], "base64"));
mkdirSync(out, { recursive: true });
const at = (path) => "/@fs" + repo + "/assets/environments/first-room/preview/" + path;
const I = ["intact", "intact", "intact", "intact"], here = [{ x: -1.2, z: -5.0 }, { x: 0.9, z: -5.2 }];
const stills = {
  hero: { size: [1120, 630], players: [{ x: -1.0, z: -2.4 }, { x: 0.7, z: -2.1 }] },
  "arrival-low": {}, "arrival-high": { mode: "high" },
  "intact-low": { players: here }, "intact-high": { players: here, mode: "high" },
  "damaged-low": { players: here, pillars: I.map(() => "damaged") }, "damaged-high": { players: here, pillars: I.map(() => "damaged"), mode: "high" },
  "collapsed-low": { players: here, pillars: I.map(() => "collapsed") }, "collapsed-high": { players: here, pillars: I.map(() => "collapsed"), mode: "high" },
  "seam-low": { players: [{ x: -1.9, z: -8.6 }, { x: 0.4, z: -8.4 }] }, "seam-high": { players: [{ x: -1.9, z: -8.6 }, { x: 0.4, z: -8.4 }], mode: "high" }, "seam-close": { view: { eye: [-0.2, 1.7, -6.6], target: [-0.9, 1.1, -10], alone: true } },
  "found-low": { players: here, door: "found" }, "found-high": { players: here, door: "found", mode: "high" },
  "open-low": { players: here, door: "open" }, "open-high": { players: here, door: "open", mode: "high" },
  // a hero behind each of two fallen pillars, and one in front
  "cover-low": { players: [{ x: -2.75, z: -5.0 }, { x: 2.8, z: -5.1 }], pillars: I.map(() => "collapsed") }, "cover-high": { players: [{ x: -2.75, z: -5.0 }, { x: 2.8, z: -5.1 }], pillars: I.map(() => "collapsed"), mode: "high" },
  "wall-low": { size: [960, 540], players: [{ x: 0.2, z: -7.4 }, { x: 3.6, z: -8.2 }] }, "wall-high": { size: [960, 540], players: [{ x: 0.2, z: -7.4 }, { x: 3.6, z: -8.2 }], mode: "high" },
  "pillar-close": { view: { eye: [-0.6, 1.9, -1.4], target: [-2.75, 0.8, -3.9], alone: true } },
  "back": { view: { eye: [0.6, 2.2, -8.6], target: [0, 2.2, 1] }, facing: [2.9, -2.9] },
  "reduced-0": { opt: { reducedMotion: true }, players: here, door: "open", age: 0 }, "reduced-1": { opt: { reducedMotion: true }, players: here, door: "open", age: 24, pillars: ["collapsed", "intact", "intact", "intact"] }, "reduced-2": { opt: { reducedMotion: true }, players: here, door: "open", age: 60, pillars: ["collapsed", "intact", "intact", "intact"] },
};
const b = await open();
await b.page.evaluate(() => { window.pose = async (s) => {
  const key = JSON.stringify(s.opt ?? {});
  if (window.made !== key) { window.stage?.dispose(); window.stage = await lib.createStage(renderer, s.opt ?? {}); window.made = key; }
  stage.tick = 105; stage.reset(s.players, s.facing); (s.pillars ?? ["intact", "intact", "intact", "intact"]).forEach((p, i) => stage.dress(i, p));
  stage.room.door(s.door ?? "hidden", s.age == null ? {} : { tick: stage.tick - s.age });
  return window.shot(s.view ?? { mode: s.mode ?? "low" }, s.size ?? [640, 360]);
}; });
for (const [n, s] of Object.entries(stills)) save(n, await b.page.evaluate((s) => window.pose(s), s));
for (const [n, d] of await b.page.evaluate(async (p) => { stage.dispose(); const c = await import(p), list = []; for (const n of c.names) { const s = await c.createConcept(renderer, n); for (const mode of ["low", "high"]) list.push([`shape-${n}-${mode}`, s.draw(mode, [{ x: -0.8, z: -1.5 }, { x: 0.8, z: -1.4 }])]); } return list; }, at("concepts.js"))) save(n, d);
for (const [n, d] of await b.page.evaluate(async (p) => { const j = await (await import(p)).createJoin(renderer); renderer.setSize(640, 360, false); return [["join-side", j.draw([7, 3.5, -3], [0, -3, -13], [{ x: -0.5, z: -11 }, { x: 0.5, z: -14 }])], ["join-down", j.draw([0, 2.2, 1], [0, -3.2, -14], [{ x: -0.6, z: -10.4 }, { x: 0.7, z: -13.4 }])], ["join-seam", j.draw([1.6, -2.9, -11.4], [-0.6, -3.9, -12.9], [{ x: -4, z: -4 }, { x: 4, z: -4 }])]]; }, at("join.js"))) save(n, d);
// From the terrace, with the camera of the game: is there anything beside the gate that belongs to the room?
for (const [n, d] of await b.page.evaluate(async (p) => { const j = await (await import(p + "join.js")).createJoin(renderer), { solveCamera } = await import(p + "../../../../apps/web/src/camera/index.ts"); renderer.setSize(960, 540, false); j.stage.room.ambience({ lights: 0.5, cave: 0 }); return [["gate-far", 5], ["gate-near", 2]].map(([n, z]) => { const heroes = [{ x: -1, z }, { x: 1, z: z + 0.4 }], { eye, target } = solveCamera({ players: heroes.map((h) => ({ ...h, y: 0 })), mode: "low", aspect: 16 / 9, yaw: 0, pitch: 0, distance: 12 }); return [n, j.draw([eye.x, eye.y, eye.z], [target.x, target.y, target.z], heroes)]; }); }, at(""))) save(n, d);
if (b.problems.length) console.log(b.problems);
await b.close();

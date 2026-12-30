// Raw pictures for captures.py: node capture.mjs OUT [--film | --reduced | --ideas FILE.glb]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { open } from "./browser.mjs";
const out = process.argv[2], has = (f) => process.argv.includes(f), b = await open(); mkdirSync(out, { recursive: true });
const save = (n, d) => writeFileSync(join(out, n + ".png"), Buffer.from(d.split(",")[1], "base64"));
let list;
if (has("--film")) list = await b.page.evaluate(async () => {
  window.stage = await lib.createStage(renderer); stage.tick = 0; const next = lib.story(stage), out = [];
  for (let t = 0; t < 566; t++) { next(); if (t >= 42 && t % 7 === 0) out.push(["film-" + String(t).padStart(3, "0"), shot({ eye: [0.1, 3.3, -1.4], target: [0, 0.35, -6.7] }, [340, 250])]); } return out; });
else if (has("--ideas")) list = await b.page.evaluate(async (data) => {
  window.stage = await lib.createStage(renderer); const T = lib.T, { scene } = await new lib.GLTFLoader().parseAsync(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer, ""), out = [];
  const made = [["Drop", 0.5, -0.25], ["Snail", 0.5625, -0.25], ["Cube", 0.78, -0.2]].map(([n, y, z]) => { const h = new T.Group(), m = scene.getObjectByName(n).clone(); h.add(m); for (const x of [-0.22, 0.2]) { const e = scene.getObjectByName("Eye").clone(); e.position.set(x, y, z); h.add(e); } stage.scene.add(h); h.traverse((o) => o.layers.set(1)); return h; });
  stage.reset([{ x: -2.9, z: -5.4 }, { x: 2.9, z: -5.4 }]);
  for (const [n, yaw] of [["front", 205], ["side", 90], ["back", 20]]) { made.forEach((h, i) => { h.position.set((i - 1) * 1.7, 0, -5.6); h.rotation.y = yaw * Math.PI / 180; }); out.push(["idea-" + n, shot({ eye: [0, 2.3, -1.6], target: [0, 0.4, -5.7] }, [640, 360])], ["idea-high-" + n, shot({ mode: "high" }, [1280, 720])]); }
  return out; }, readFileSync(process.argv[process.argv.indexOf("--ideas") + 1]).toString("base64"));
else list = await b.page.evaluate(async (calm) => {
  window.stage = await lib.createStage(renderer, { reducedMotion: calm }); const out = [], r = Math.PI / 180, near = { eye: [0, 2.0, -2.9], target: [0, 0.55, -6.2] }, mates = [{ x: -2.1, z: -5.2 }, { x: 2.1, z: -5.2 }];
  const one = (name, clip, t, yaw, view = near, size = [480, 330], at = mates) => { stage.kit.clear(); stage.reset(at); stage.tick = 900; stage.kit.place(0, { x: 0, z: -6, yaw: yaw * r }); stage.kit.play(0, clip, { tick: 900 - t }); out.push([name, shot(view, size)]); };
  const C = [["Hidden", [20, 176], 180], ["Wake", [12, 20, 46], 200], ["Idle", [0, 62], 200], ["Hop", [12, 18, 24, 34], 235], ["Turn", [5, 11], 200], ["SafeHit", [3, 9], 180], ["RedHit", [4, 14, 28, 33, 48, 75, 150, 285], 130]];
  if (calm) { for (const [c, t] of [["Hidden", 170], ["Wake", 30], ["Hop", 20], ["SafeHit", 5], ["RedHit", 28], ["RedHit", 38], ["RedHit", 60], ["RedHit", 200]]) one(`calm-${c}-${t}`, c, t, c === "RedHit" ? 130 : 200); return out; }
  for (const [c, ticks, yaw] of C) for (const t of ticks) one(`${c}-${t}`, c, t, yaw);
  const pair = [{ x: -1.3, z: -4.3 }, { x: 1.4, z: -4.2 }];
  for (const mode of ["low", "high"]) { for (let k = 0; k < 8; k++) one(`angle-${mode}-${k}`, "Idle", 0, 180 + k * 45, { mode }, [1280, 720], pair); for (const [c, t, y] of [["Hidden", 20, 180], ["Hidden", 176, 180], ["Idle", 0, 180], ["Idle", 0, 0], ["RedHit", 48, 0], ["RedHit", 150, 0]]) one(`game-${mode}-${c}-${t}-${y}`, c, t, y, { mode }, [1280, 720], pair); }
  return out; }, has("--reduced"));
for (const [n, d] of list) save(n, d);
if (b.problems.length) console.log(b.problems.slice(0, 4));
await b.close();

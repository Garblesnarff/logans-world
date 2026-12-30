// Raw pictures for captures.py: node capture.mjs OUT [--film | --shapes DIR]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { repo } from "../../../environments/first-room/preview/server.mjs";
import { open } from "./browser.mjs";
const out = process.argv[2], film = process.argv.includes("--film"), shapes = process.argv[process.argv.indexOf("--shapes") + 1], b = await open();
const save = (n, d) => writeFileSync(join(out, n + ".png"), Buffer.from(d.split(",")[1], "base64"));
mkdirSync(out, { recursive: true });
if (film) {
  const [frames, holes] = await b.page.evaluate(async (path) => {
    const { play } = await import(path), list = [], holes = [];
    for (const [place, cubes, yaw, from, to, eye, target] of [["meadow", [0, 1], [0, 0], 8, 112, [-0.5, 2.3, 2.9], [0.1, 0.85, -2.4]], ["room", [4, 5], [-0.5, 0.15], 36, 170, [-0.1, 2.5, -5.2], [-0.95, 0.9, -9.6]]]) {
      window.stage?.dispose(); window.stage = await lib.createStage(renderer, { place }); stage.tick = 90; stage.reset([0, 1].map((i) => stage.stand(i, cubes[i], yaw[i])), yaw);
      for (let t = 0; t < to; t++) { stage.tick++; play(stage, t, cubes); if (t >= from && t % 4 === 0) list.push(window.shot({ eye, target }, [416, 234])); }
      const back = [{ x: -4, z: -4 }, { x: 4, z: -4 }]; for (let t = to; t < 220; t++) { stage.tick++; play(stage, t, cubes); } stage.reset(back);
      holes.push([place + "-hole", window.shot(place === "room" ? { eye: [-0.4, 1.4, -7.6], target: [-1, 0.8, -10] } : { eye: [-0.6, 1.4, -0.6], target: [-1.1, 0.8, -3] }, [640, 360])]);
    }
    window.stage.dispose(); window.stage = await lib.createStage(renderer, { place: "meadow" }); stage.tick = 0; stage.reset([{ x: -1.5, z: -1.2 }, { x: 1.5, z: -1.2 }]); stage.kit.pickup(0, { x: 0, z: -1.4 }); [0, 1].forEach((i) => stage.act(i, null));
    for (let t = 0; t < 88; t++) { stage.tick++; [0, 1].forEach((i) => stage.actors[i].motion.step(0, 0, 0)); if (t % 4 === 0) list.push(window.shot({ eye: [0.5, 1.7, 1.8], target: [0, 0.75, -1.6] }, [416, 234])); }
    return [list, holes];
  }, "/@fs" + repo + "/assets/models/golden-pickaxe/preview/show.js");
  for (const [n, d] of holes) save(n, d);
  frames.forEach((d, i) => save(String(i).padStart(3, "0"), d));
} else if (process.argv.includes("--shapes")) {
  const data = ["classic", "curl", "sun"].map((n) => [n, readFileSync(join(shapes, n + ".glb")).toString("base64")]);
  for (const [n, d] of await b.page.evaluate(async (data) => {
    window.stage = await lib.createStage(renderer, { place: "meadow" }); const list = [], at = [{ x: -0.9, z: -1.4 }, { x: 0.9, z: -1.4 }];
    for (const [n, d] of data) {
      const { scene } = await new lib.GLTFLoader().parseAsync(Uint8Array.from(atob(d), (c) => c.charCodeAt(0)).buffer, ""), mesh = scene.children[0];
      stage.tick = 100; stage.reset(at); stage.hands.forEach(({ hand }, i) => { stage.act(i, "MineHold", 0); hand.pickaxe.geometry = mesh.geometry; hand.pickaxe.material = mesh.material; });
      list.push([`shape-${n}`, shot({ eye: [-0.3, 2.0, 1.6], target: [-0.1, 0.95, -1.8] })], [`shape-${n}-high`, shot({ mode: "high" }, [1280, 720])]);
    }
    return list;
  }, data)) save(n, d);
} else {
  const close = { eye: [-0.4, 2.2, 2.6], target: [0.1, 0.8, -2.4] }, mates = [{ x: -1.5, z: -1.2 }, { x: 1.5, z: -1.2 }], prize = { x: 0, z: -1.4 }, list = {};
  for (const [place, cubes, yaw] of [["meadow", [0, 1], [0, 0]], ["room", [4, 5], [-0.5, 0.15]]]) for (const mode of ["low", "high"]) for (const k of [14, 17, 20]) list[`${place}-${mode}-${k}`] = { place, cubes, yaw, clip: "MineSwing", k, view: { mode } };
  for (const k of [0, 13, 17, 18, 21, 28]) list["swing-" + k] = { place: "meadow", cubes: [0, 1], clip: "MineSwing", k, view: close };
  for (const k of [6, 10, 13, 17, 24]) list["out-" + k] = { place: "meadow", cubes: [0, 1], clip: "MineOut", k, view: close };
  for (const k of [4, 10, 16]) list["away-" + k] = { place: "meadow", cubes: [0, 1], clip: "MineAway", k, view: close };
  for (const [n, view] of [["close", { eye: [0.5, 1.7, 1.6], target: [0, 0.75, -1.6] }], ["low", { mode: "low" }], ["high", { mode: "high" }]]) list["reward-" + n] = { place: "meadow", at: mates, prize, tick: 9, view };
  list["still-swing"] = { place: "meadow", cubes: [0, 1], clip: "MineSwing", k: 20, view: close, opt: { reducedMotion: true } };
  list["still-reward"] = { place: "meadow", at: mates, prize, tick: 9, view: list["reward-close"].view, opt: { reducedMotion: true } };
  const all = Object.entries(list).sort(([, a], [, c]) => (a.place + !!a.opt).localeCompare(c.place + !!c.opt));
  for (const [n, s] of all) save(n, await b.page.evaluate(async (s) => {
    const key = s.place + !!s.opt; if (window.made !== key) { window.stage?.dispose(); window.stage = await lib.createStage(renderer, { place: s.place, ...s.opt }); window.made = key; }
    const yaw = s.yaw ?? [0, 0]; stage.kit.clear(); stage.tick = s.tick ?? 200; stage.reset(s.at ?? [0, 1].map((i) => stage.stand(i, s.cubes[i], yaw[i])), yaw);
    [0, 1].forEach((i) => { stage.act(i, s.clip ?? null, s.k); if (s.clip === "MineSwing" && s.k >= 18) stage.hit(i, s.cubes[i], stage.tick - s.k + 18); });
    if (s.prize) stage.kit.pickup(0, s.prize);
    return window.shot(s.view, s.view.mode ? [960, 540] : [640, 360]);
  }, s));
}
if (b.problems.length) console.log(b.problems.slice(0, 4));
await b.close();

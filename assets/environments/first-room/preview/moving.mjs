// Raw frames for the film: node moving.mjs OUT. 10 pictures a second, one tick at a time, all from the same calls that a game makes.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { open } from "./browser.mjs";
const out = process.argv[2]; mkdirSync(out, { recursive: true });
const b = await open();
const frames = await b.page.evaluate(async () => {
  window.stage = await lib.createStage(renderer); const list = [], { room } = stage;
  stage.tick = 0; stage.reset([{ x: -0.8, z: -0.6 }, { x: 0.7, z: -0.4 }]);
  const go = (p, x, z) => { const dx = x - p.x, dz = z - p.z, l = Math.hypot(dx, dz); return l < 0.08 ? { x: 0, z: 0 } : { x: dx / l, z: dz / l }; };
  const cues = { 95: () => { stage.dress(0, "damaged", { tick: stage.tick }); room.burst(0, { tick: stage.tick, pointMm: { x: 300, y: 300, z: 511 }, seed: 2 }); }, 150: () => stage.dress(0, "collapsed", { tick: stage.tick }),
    250: () => room.burst("ore-1", { tick: stage.tick, pointMm: { x: 260, y: 280, z: 511 }, seed: 3 }), 285: () => room.burst("ore-2", { tick: stage.tick, pointMm: { x: 260, y: 280, z: 511 }, seed: 5 }), 320: () => room.door("found", { tick: stage.tick }), 375: () => room.door("open", { tick: stage.tick }) };
  const way = (t) => t < 190 ? [[-0.7, -4.9], [1.3, -4.7]] : t < 330 ? [[-0.9, -8.5], [1.2, -7.4]] : [[0.6, -7.6], [1.9, -7.9]];
  for (let t = 0; t < 520; t++) {
    cues[t]?.(); const w = way(t);
    stage.step(stage.players.map((p, i) => go(p, ...w[i])));
    if (t % 6 === 0) list.push(window.shot({ mode: "low" }, [448, 252]));
  }
  return list;
});
frames.forEach((d, i) => writeFileSync(join(out, String(i).padStart(3, "0") + ".png"), Buffer.from(d.split(",")[1], "base64")));
if (b.problems.length) console.log(b.problems);
await b.close();

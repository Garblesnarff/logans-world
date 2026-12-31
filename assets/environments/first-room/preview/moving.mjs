// Raw frames for the film: node moving.mjs OUT. 10 pictures a second, one tick at a time, all from the same calls that a game makes.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { open } from "./browser.mjs";
import { repo } from "./server.mjs";
const out = process.argv[2]; mkdirSync(out, { recursive: true });
const b = await open();
const far = "/@fs" + repo + "/assets/environments/first-room/preview/far.js";
const frames = await b.page.evaluate(async (far) => {
  window.stage = await lib.createStage(renderer); const list = [], { room } = stage;
  stage.tick = 0; stage.reset([{ x: -0.8, z: -0.6 }, { x: 0.7, z: -0.4 }]);
  const go = (p, x, z) => { const dx = x - p.x, dz = z - p.z, l = Math.hypot(dx, dz); return l < 0.08 ? { x: 0, z: 0 } : { x: dx / l, z: dz / l }; }, now = () => ({ tick: stage.tick });
  const cues = { 30: () => room.portal("tree", "awake", now()), 48: () => room.portal("dragon", "awake", now()), 66: () => room.portal("ice", "awake", now()), 236: () => room.portal("dragon", "chosen", { ...now(), leader: 0 }), 380: () => room.portal("dragon", "entering", now()), 610: () => room.portal("dragon", "beaten", now()), 650: () => room.mark("dragon", true, now()) };
  const way = (t) => t < 90 ? [[-0.7, -2.2], [0.8, -2.0]] : t < 300 ? [[1.08, -8.8], [0.9, -6.2]] : t < 384 ? [[1.08, -8.8], [1.92, -8.8]] : [[-0.6, -6.4], [0.8, -6.2]];
  const draw = (view = {}) => list.push(window.shot({ mode: "low", ...view }, [448, 252]));
  for (let t = 0; t < 470; t++) { cues[t]?.(); const w = way(t); if (t < 384) stage.step(stage.players.map((p, i) => go(p, ...w[i]))); else stage.tick++; if (t % 6 === 0) draw({ gone: [t >= 404, t >= 424] }); }
  const old = renderer.shadowMap.enabled, f = await (await import(far)).createFar(renderer, "dragon"); 
  for (let t = 0; t < 120; t += 6) { renderer.setSize(448, 252, false); const z = 1.4 + Math.min(2.2, t * 0.022); f.draw({ mode: "low", tick: 470 + t, at: [{ x: -0.65, z }, { x: 0.65, z: z - 0.2 }] }); list.push(renderer.domElement.toDataURL()); }
  f.dispose(); renderer.shadowMap.enabled = old; stage.tick = 600; stage.reset([{ x: -0.6, z: -6.4 }, { x: 0.8, z: -6.2 }]);
  for (let t = 600; t < 740; t++) { cues[t]?.(); stage.step([]); if (t % 6 === 0) draw(); }
  return list;
}, far);
frames.forEach((d, i) => writeFileSync(join(out, String(i).padStart(3, "0") + ".png"), Buffer.from(d.split(",")[1], "base64")));
if (b.problems.length) console.log(b.problems);
await b.close();

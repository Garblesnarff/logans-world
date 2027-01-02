// The pictures of the README: node capture.mjs OUT_DIR, then sheets.py OUT_DIR.
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { openHud } from "./open.mjs";
import { VIEW_STATE } from "./states.js";
const out = resolve(process.argv[2]), b = await openHud(), save = async (p, n) => writeFileSync(join(out, n + ".png"), await p.screenshot());
await Promise.all([["wide", 1280, 720, 1], ["tall", 390, 844, 2]].map(async ([shape, w, h, dpr]) => {
  const p = await b.page(w, h, dpr);
  for (const [place, two] of Object.entries(VIEW_STATE)) for (const [i, mode] of ["low", "high"].entries()) { await p.scene(`${place}-${mode}-${shape}`); await p.state(two[i]); await save(p, `${place}-${mode}-${shape}`); }
  for (const [n, scene, state] of [["leader1-low", "room-low", "leader1"], ["leader2-low", "room-low", "leader2"], ["leader1-high", "room-high", "leader1"], ["leader2-high", "room-high", "leader2"], ["alone-low", "room-low", "alone"], ["alone-high", "room-high", "alone"]]) { await p.scene(`${scene}-${shape}`); await p.state(state); await save(p, `${n}-${shape}`); }
  if (shape === "wide") { await p.scene("meadow-high-wide"); await p.state("beaten"); await save(p, "beaten"); await p.scene("room-high-wide"); await p.state("reward"); await save(p, "reward"); }
}).concat((async () => { // the film: animations stand still and get their time by hand, so each frame is exact
  const p = await b.page(640, 360, 1.5), acts = {
    0: ["meadow-high-wide", { heroes: [{ health: "full", hint: "behind" }, { health: "full", hint: "friend" }], tree: { health: 3, phase: "fight" } }],
    10: [null, { tree: { health: 2, phase: "stagger" } }, ["tree"]], 26: [null, { tree: { health: 2, phase: "fight" } }], 30: [null, { heroes: [{ health: "hurt" }] }, ["hero-1"]],
    42: [null, { tree: { health: 1, phase: "stagger" } }, ["tree"]], 58: [null, { tree: { health: 0, phase: "beaten" }, heroes: [{ hint: null }, { hint: null }] }, ["tree"]],
    76: ["room-low-wide", { tree: null, gold: 0, heroes: [{ health: "full", pickaxe: true, hint: "swing" }, { hint: "move", input: "pad" }] }, ["pickaxe-1"]],
    86: [null, { gold: 10 }, ["gold", { x: 330, y: 150, amount: 10 }]], 94: [null, { gold: 20 }, ["gold", { x: 330, y: 150, amount: 10 }]], 102: [null, { gold: 45 }, ["gold", { x: 330, y: 150, amount: 25 }]],
  };
  for (let f = 0; f < 122; f++) {
    if (acts[f]) { const [scene, state, pulse] = acts[f]; if (scene) await p.scene(scene); await p.state(state); if (pulse) await p.evaluate((a) => hud.pulse(...a), pulse); }
    await p.evaluate((f) => { for (const a of document.getAnimations()) { a.at ??= f; a.pause(); const t = (f - a.at) * (1000 / 12); if (t >= a.effect.getComputedTiming().endTime) a.finish(); else a.currentTime = t; } return new Promise((r) => setTimeout(r)); }, f);
    await save(p, `film-${String(f).padStart(3, "0")}`);
  }
})()));
console.log("problems:", b.problems); await b.close();

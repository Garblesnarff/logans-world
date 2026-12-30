// Renders raw evidence frames.   node capture.mjs OUT_DIR stills | reduced | film
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { open } from "./browser.mjs";

const [dir, job] = process.argv.slice(2), out = resolve(dir), b = await open();
const near = { eye: [1.5, 1.9, 4.6], target: [0.1, 0.58, 1.6], fov: 34 }, back = { eye: [-1.5, 1.7, -1.2], target: [0.1, 0.6, 1.6], fov: 36 };
const row = { eye: [0, 2.3, 7.2], target: [0, 0.5, 1.6], fov: 32 };
const stage = (o) => b.page.evaluate(async (o) => { window.stage?.dispose(); window.stage = await lib.createStage(renderer, o); stage.draw({ mode: "low" }); await new Promise((r) => setTimeout(r, 300)); }, o);
/** dressing: one state for all, or "mix" for a third of each. The cube stands only on intact stones, as after a real break. */
const save = async (name, view, { base = "kit", dressing = "intact", tick = 0, burst = null, size = [640, 360] } = {}) =>
  writeFileSync(join(out, name + ".png"), Buffer.from((await b.page.evaluate(([view, base, dressing, tick, burst, size]) => {
    stage.show(base); stage.seek(tick); stage.kit.clear();
    if (base === "kit") stage.ids.forEach((id, i) => {
      const d = dressing === "mix" ? lib.facts.states[i % 3] : dressing;
      stage.kit.dress(id, d); stage.cubes[i].mesh.visible = d === "intact";
      if (burst) stage.kit.burst(id, { tick: 0, seed: i + 5, pointMm: burst === "cube" ? { x: 300, y: 260, z: 511 } : null });
    });
    return shot(view, size);
  }, [view, base, dressing, tick, burst, size])).split(",")[1], "base64"));
try {
  await stage({ count: 1, reducedMotion: job === "reduced" });
  if (job === "stills") {
    for (const mode of ["low", "high"]) for (const base of ["plinth", "kit"]) await save(`one-${mode}-${base}`, { mode }, { base });
    for (const base of ["plinth", "kit"]) await save(`near-${base}`, near, { base });
    for (const d of ["intact", "empty", "broken"]) { await save(`state-${d}`, near, { dressing: d }); await save(`back-${d}`, back, { dressing: d }); for (const mode of ["low", "high"]) await save(`game-${mode}-${d}`, { mode }, { dressing: d }); }
    await stage({ count: 2 });
    for (const mode of ["low", "high"]) { for (const base of ["plinth", "kit"]) await save(`two-${mode}-${base}`, { mode }, { base }); await save(`two-${mode}-broken`, { mode }, { dressing: "broken" }); }
    await stage({ count: 16 });
    for (const mode of ["low", "high"]) { for (const base of ["plinth", "kit"]) await save(`field-${mode}-${base}`, { mode }, { base }); await save(`field-${mode}-mix`, { mode }, { dressing: "mix" }); }
    for (const [i, seeds] of [[2], [3], [1], [4], [15], [7]].entries()) { await stage({ count: 1, seeds }); for (const d of ["intact", "broken"]) await save(`seed-${d}-${i}`, near, { dressing: d }); }
  } else if (job === "reduced") for (const t of [0, 30, 60, 80]) await save(`reduced-${String(t).padStart(3, "0")}`, near, { dressing: "broken", tick: t, burst: "base" });
  else {
    const f = (t) => String(t).padStart(3, "0");
    for (let t = 0; t < 66; t += 3) await save(`film-0-${f(t)}`, near, { tick: t, burst: "cube" });
    for (let t = 0; t < 186; t += 3) await save(`film-1-${f(t)}`, near, { dressing: "broken", tick: t, burst: "base" });
    await stage({ count: 16 });
    for (let t = 0; t < 66; t += 3) await save(`film-2-${f(t)}`, { mode: "low" }, { dressing: "broken", tick: t, burst: "base" });
  }
  if (b.problems.length) throw new Error(b.problems.join("\n"));
} finally { await b.close(); }

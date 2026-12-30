// Renders raw evidence frames.   node capture.mjs OUT_DIR stills | reduced | film PART PARTS
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { open } from "./browser.mjs";

const [dir, job, part = 0, parts = 1] = process.argv.slice(2), out = resolve(dir);
const VIEWS = { low: { mode: "low" }, high: { mode: "high" }, rear: { mode: "free", yaw: Math.PI, pitch: 0.35, distance: 12 } };
const focus = [{ x: -1, z: -6.6, y: 1.9 }, { x: 1, z: -6.6, y: 1.9 }];
const close = { mode: "free", yaw: 0.62, pitch: 0.22, distance: 7, solid: true, focus };
/** The film: [caption is added by captures.py] outcome, side of the shooter, view, first tick, last tick, ticks per frame. */
const FILM = [["none", "front", "low", 40, 150], ["miss", "front", "low", 40, 120], ["glance", "front", "low", 40, 130], ["hit", "front", "low", 20, 184], ["hit", "front", "high", 40, 184], ["hit", "front", "rear", 40, 184], ["hit", "behind", "low", 40, 184]];
const b = await open();
const stage = (options) => b.page.evaluate(async (o) => { window.stage?.dispose(); window.stage = await lib.createStage(renderer, o); stage.draw({ mode: "low" }); await new Promise((r) => setTimeout(r, 400)); }, options);
const save = async (name, outcome, from, tick, view, size) => writeFileSync(join(out, name + ".png"), Buffer.from((await b.page.evaluate(([o, f, t, v, s]) => (stage.seek(t, { outcome: o, from: f }), shot(v, s)), [outcome, from, tick, view, size])).split(",")[1], "base64"));
try {
  await stage({ reduced: job === "reduced" });
  if (job === "stills") {
    for (const [n, v] of Object.entries(VIEWS)) for (const [k, o, t] of [["miss", "miss", 84], ["glance", "glance", 80], ["hit", "hit", 81], ["dazed", "hit", 112]]) await save(`${n}-${k}`, o, "front", t, v);
    for (const o of ["none", "hit"]) for (const [i, t] of [79, 86, 112, 148].entries()) await save(`pose-${o}-${i}`, o, "front", t, close);
    for (const [i, t] of [79, 86, 112].entries()) await save(`behind-${i}`, "hit", "behind", t, close);
    for (const [i, t] of [79, 86, 112].entries()) for (const faded of [true, false]) await save(`fade-${faded}-${i}`, "hit", "front", t, { mode: "low", faded });
    await save("portrait-0", "hit", "front", 82, { mode: "low" }, [390, 844]); await save("portrait-1", "hit", "front", 112, { mode: "high" }, [390, 844]);
  } else if (job === "reduced") for (const [i, t] of [79, 95, 112, 136].entries()) await save(`reduced-${i}`, "hit", "front", t, { mode: "low" });
  else {
    let k = 0;
    for (const [s, [o, f, v, a, z]] of FILM.entries()) for (let t = a; t <= z; t += 2, k++) if (k % parts === +part) await save(`film-${s}-${String(t).padStart(3, "0")}`, o, f, t, VIEWS[v]);
  }
  if (b.problems.length) throw new Error(b.problems.join("\n"));
} finally { await b.close(); }

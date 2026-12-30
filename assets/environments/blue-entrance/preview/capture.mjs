// Renders the evidence frames. captures.py runs this and assembles the sheets and the film.
//   node capture.mjs OUT_DIR [film FROM TO | crossing FROM TO | descent | stills]
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const out = resolve(process.argv[2]), job = process.argv[3], PI = Math.PI;
const near = [{ x: -0.9, z: 5 }, { x: 0.9, z: 4.4 }], mouth = [{ x: -0.9, z: 3 }, { x: 0.9, z: 2.4 }], inside = [{ x: -1, z: -14.8 }, { x: 1.1, z: -14.4 }], bridge = [{ x: -0.7, z: -3 }, { x: 0.7, z: -2.4 }];
const orbit = (yaw, pitch, distance) => ({ mode: "free", yaw, pitch, distance }), low = { mode: "low" }, high = { mode: "high" };
export const stills = {
  hero: [mouth, 7.2, orbit(-0.4, 0.175, 12.5), [960, 540]],
  approach: [near, 0, low], approachHigh: [near, 0, high], open: [mouth, 7.2, low], bridge: [bridge, 7.2, low], bridgeHigh: [bridge, 7.2, high],
  arrival: [inside, 7.2, low], arrivalHigh: [inside, 7.2, high], reverse: [[{ x: -0.7, z: -10 }, { x: 0.7, z: -9.4 }], 7.2, orbit(PI, 0.25, 10)],
  behind: [near, 0, orbit(2.75, 0.3, 24)], close: [[{ x: -0.8, z: 2.4 }, { x: 0.8, z: 2 }], 0, orbit(0.5, 0.18, 5.5)], split: [[{ x: -0.7, z: 6 }, { x: 0.7, z: -12.8 }], 7.2, low], wide: [near, 0, orbit(0.6, 0.25, 28)],
  portrait0: [near, 0, low, [390, 844]], portrait1: [bridge, 7.2, high, [390, 844]], portrait2: [inside, 7.2, low, [390, 844]],
  through: [[{ x: -0.7, z: 2.6 }, { x: 0.7, z: 2.2 }], 7.2, low], threshold: [[{ x: -0.9, z: 1 }, { x: 0.9, z: 0.8 }], 7.2, high], bridge270: [bridge, 7.2, low, [480, 270]],
  detailFull: [mouth, 7.2, low], detailLow: [mouth, 7.2, low],
};
[0, 1.5, 3.4, 4.4, 5.4, 7.2, 10.2, 12.8].forEach((t, i) => { stills["state" + i] = [mouth, t, orbit(-0.42, 0.175, 13)]; });
const pair = (a, b) => [{ x: -0.7, z: a }, { x: 0.7, z: b }], tall = [390, 844], places = { step: pair(-1.6, -0.8), middle: pair(-6.6, -5.8), landing: pair(-14.6, -14), lag: pair(-12, -2) };
const descent = Object.fromEntries(Object.entries(places).flatMap(([n, at]) => [[`${n}-low`, [at, 7.2, low]], [`${n}-high`, [at, 7.2, high]], [`${n}-portrait`, [at, 7.2, low, tall]]]));
descent.side = [places.middle, 7.2, orbit(-1.25, 0.2, 21)]; descent.home = [pair(-11, -8), 7.2, orbit(2.9, 0.24, 12)];
const { open } = await import((process.env.KIT ?? "..") + "/preview/browser.mjs"), b = await open();
const save = (name, data) => writeFileSync(join(out, name), Buffer.from(data.split(",")[1], "base64"));
const stage = (o) => b.page.evaluate(async (o) => { window.stage?.dispose(); window.stage = await lib.createStage(renderer, o); }, o);
const shot = ([at, t, view, size = [640, 360]]) => b.page.evaluate(([at, t, view, size]) => { stage.put(at, t); stage.draw(view, { size, seconds: 6 + t }); return renderer.domElement.toDataURL(); }, [at, t, view, size]);
try {
  if (job === "film") {
    await stage({});
    for (let f = +process.argv[4]; f < +process.argv[5]; f++) // 8 frames a second
      save(`film-${String(f).padStart(4, "0")}.png`, await b.page.evaluate((s) => { stage.show(Math.round(s * 60)); stage.draw(lib.showCamera(s), { size: [640, 360] }); return renderer.domElement.toDataURL(); }, f / 8));
  } else if (job === "crossing") { // the locked low camera, from the threshold to the landing and home, 12 frames a second
    await stage({});
    for (let f = +process.argv[4]; f < +process.argv[5]; f++)
      save(`crossing-${String(f).padStart(4, "0")}.png`, await b.page.evaluate((s) => { stage.show(Math.round(s * 60)); stage.draw({ mode: "low" }, { size: [640, 360] }); return renderer.domElement.toDataURL(); }, f < 72 ? 9.5 + f / 12 : 28 + (f - 72) / 12));
  } else if (job === "descent") { // also runs on an older kit, for the comparison: KIT=/path/to/blue-entrance
    await stage({});
    for (const [n, s] of Object.entries(descent)) save(n + ".png", await shot(s));
  } else {
    await stage({});
    for (const [n, s] of Object.entries(stills)) if (n !== "detailLow") save(n + ".png", await shot(s));
    await stage({ detail: "low" });
    save("detailLow.png", await shot(stills.detailLow));
  }
  if (b.problems.length) throw new Error(b.problems.join("\n"));
} finally { await b.close(); }

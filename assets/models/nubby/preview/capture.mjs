// Raw pictures for captures.py: node capture.mjs OUT_DIR. The jobs run at the same time.
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { open } from "./browser.mjs";
const out = resolve(process.argv[2]), save = (n, d) => writeFileSync(join(out, n + ".png"), Buffer.from(d.split(",")[1], "base64"));
const scene = async (name) => {
  const b = await open(), r = await b.page.evaluate(async (name) => {
    const stage = await lib.createStage(renderer, name), { nubby: k, slime } = stage, out = {}, z = name === "meadow" ? 1.6 : -4.6; renderer.setSize(1280, 720, false);
    stage.stand([{ x: -1.7, z: z - 0.4, look: -2.4 }, { x: 1.9, z: z - 0.2, look: 2.5 }]); stage.tick = 100; stage.draw({ mode: "low" }); await new Promise((r) => setTimeout(r, 900));
    if (slime) { slime.place(0, { x: 0.6, z: z - 1.7, yaw: Math.PI }); slime.play(0, "Idle", { tick: 0 }); }
    for (const [n, clip, t, yaw] of [["face", "Idle", 20, Math.PI], ["back", "Idle", 20, 0], ["punch", "Punch", 18, 0.35], ["drop", "Drop", 32, Math.PI]]) {
      k.clear(); k.place(0, { x: 0, z, yaw }); k.play(0, clip, { tick: 100 - t }); for (const mode of ["low", "high"]) { stage.draw({ mode }); out[`${name}-${n}-${mode}`] = renderer.domElement.toDataURL(); }
    }
    if (name === "room") { // on the dark floor, without and with his light edge
      const mats = new Set(); k.root.traverse((n) => { if (n.isMesh && n.material.isMeshStandardMaterial) mats.add(n.material); }); slime.remove?.(0); slime.root.visible = false;
      stage.stand([{ x: -0.6, z: -3 }, { x: 0.5, z: -3.3 }]); const own = [...mats][0].onBeforeCompile;
      for (const [look, f] of [["without", () => {}], ["with", own]]) { for (const m of mats) { m.onBeforeCompile = f; m.customProgramCacheKey = () => look; m.needsUpdate = true; } for (const [side, yaw] of [["face", Math.PI], ["back", 0]]) { k.clear(); k.place(0, { x: 1.9, z: -2.6, yaw }); k.play(0, "Idle", { tick: 80 }); for (const [shape, w, h] of [["wide", 1280, 720], ["tall", 780, 1688]]) for (const mode of ["low", "high"]) { renderer.setSize(w, h, false); stage.draw({ mode }); out[`dark-${look}-${side}-${shape}-${mode}`] = renderer.domElement.toDataURL(); } } }
    }
    return out;
  }, name); for (const [n, d] of Object.entries(r)) save(n, d); if (b.problems.length) console.log(name, b.problems); await b.close();
};
const clips = async () => {
  const b = await open(), r = await b.page.evaluate(async () => {
    const { T, facts } = lib, s = new T.Scene(), out = {}, sun = new T.DirectionalLight(0xffefc6, 2.35), c = new T.PerspectiveCamera(26, 1, 0.1, 50); s.background = new T.Color(0x4f7480); sun.position.set(-3, 6, 4); s.add(sun, new T.HemisphereLight(0xfff7ee, 0x8c90bd, 1.28)); c.position.set(0, 1.7, 4.2); c.lookAt(0, 0.62, 0); renderer.setSize(300, 300, false);
    const TICKS = { Idle: [0, 26, 74, 100], Walk: [0, 6, 12, 18], Run: [0, 4, 8, 12], Punch: [13, 16, 19, 30], Drop: [9, 18, 24, 34], Cheer: [0, 8, 22, 34], Scared: [0, 6, 12, 18], Sit: [0, 30, 60, 90] };
    for (const calm of [false, true]) { const k = await lib.createNubby(T, lib.GLTFLoader, { reducedMotion: calm }); s.add(k.root); for (const [n, ticks] of Object.entries(TICKS)) for (const [i, t] of ticks.entries()) { k.clear(); k.place(0, { x: 0, y: 0, z: 0, yaw: Math.PI + (n === "Drop" ? 0 : n === "Run" ? -1 : 0.5) }); k.play(0, n, { tick: 0, to: { x: 0.8, z: 0.5 } }); k.view(c); k.sample(t); renderer.render(s, c); out[`${calm ? "calm" : "clip"}-${n}-${i}`] = [renderer.domElement.toDataURL(), t]; } k.dispose(); }
    return out;
  }); for (const [n, [d]] of Object.entries(r)) save(n, d); await b.close();
};
const film = async (from, to) => { // near the low camera of the game, but closer. Each job plays the story from the start and draws only its part
  const b = await open(), r = await b.page.evaluate(async ([from, to]) => {
    const stage = await lib.createStage(renderer), view = lib.FILM, out = {}; renderer.setSize(640, 360, false);
    const next = lib.story(stage); next(); stage.draw(view); await new Promise((r) => setTimeout(r, 900));
    for (let t = 1; t < to; t++) { next(); if (t >= from && t % 6 === 0) { stage.draw(view); out["film-" + String(t).padStart(3, "0")] = renderer.domElement.toDataURL(); } }
    return out;
  }, [from, to]); for (const [n, d] of Object.entries(r)) save(n, d); if (b.problems.length) console.log("film", b.problems); await b.close();
};
await Promise.all([scene("meadow"), scene("room"), clips(), film(1, 145), film(145, 290), film(290, 431)]);

// The preview page. The clock is here and not in the kit.
import { createStage, END, facts, motion, story, T } from "./stage.js";
const all = (q) => [...document.querySelectorAll(q)], renderer = new T.WebGLRenderer({ canvas: document.querySelector("canvas"), antialias: false }), views = { near: { eye: [0.1, 3.3, -1.4], target: [0, 0.35, -6.7] }, low: { mode: "low" }, high: { mode: "high" } };
let stage, view = "near", next = null, act = null, left = 0, last = 0, calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const press = () => { for (const b of all("[data-view]")) b.ariaPressed = b.dataset.view === view; document.querySelector("[data-calm]").ariaPressed = calm; };
const place = (t) => { const yaw = Math.PI * 1.15 + (act.name === "Turn" ? 1.6 * motion("Turn", t) : 0), f = facts.hop.distance * (act.name === "Hop" ? motion("Hop", t) : 0); stage.kit.place(0, { x: -Math.sin(yaw) * f, z: -6 - Math.cos(yaw) * f, yaw }); };
async function make() { stage?.dispose(); stage = null; stage = await createStage(renderer, { reducedMotion: calm }); next = story(stage); act = null; press(); }
for (const b of all("[data-clip]")) b.onclick = () => { if (!stage) return; next = null; stage.kit.clear(); stage.ball.visible = false; stage.reset([{ x: -1.7, z: -4.6 }, { x: 1.8, z: -4.6 }]); act = { name: b.dataset.clip, tick: stage.tick }; place(0); stage.kit.play(0, act.name, { tick: stage.tick }); };
for (const b of all("[data-view]")) b.onclick = () => { view = b.dataset.view; press(); };
document.querySelector("[data-story]").onclick = () => { if (stage) { act = null; next = story(stage); } };
document.querySelector("[data-calm]").onclick = () => { if (stage) { calm = !calm; make(); } };
renderer.setAnimationLoop((time) => {
  left = Math.min(6, left + (time - last) * 0.06); last = time; if (!stage) return;
  for (; left >= 1; left--) if (next) { if (next() > END + 160) next = story(stage); } else { stage.step(); place(stage.tick - act.tick); }
  renderer.setSize(Math.ceil(innerWidth / 2), Math.ceil(innerHeight / 2), false); stage.draw(views[view]);
});
await make();

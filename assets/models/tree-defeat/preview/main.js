// The preview page. The clock is here and not in the kit.
import { createStage, T } from "./stage.js";
const canvas = document.querySelector("canvas"), slider = document.querySelector("input"), label = document.querySelector("output"), all = (q) => [...document.querySelectorAll(q)];
const renderer = new T.WebGLRenderer({ canvas, antialias: false }), views = { low: { mode: "low" }, high: { mode: "high" }, near: { mode: "free", yaw: 0, pitch: 0.2, distance: 8, focus: [{ x: -1, z: -6.6, y: 1.7 }, { x: 1, z: -6.6, y: 1.7 }] } };
let stage, view = "near", behind = false, run = true, began = 0, last = 0, calm = matchMedia("(prefers-reduced-motion: reduce)").matches, now = 0, slot = null;
const press = () => { for (const b of all("[data-view]")) b.ariaPressed = b.dataset.view === view; document.querySelector("[data-side]").ariaPressed = behind; document.querySelector("[data-calm]").ariaPressed = calm; document.querySelector("[data-run]").ariaPressed = run; };
function act(name) {
  if (name === "pickup") { if (slot !== null) stage.kit.pickup({ tick: now, by: { ...stage.players[0], y: stage.players[0].y ?? 0.6 }, slot }); return; }
  began = now; slider.value = 0;
  if (name === "defeat") { stage.kit.clear(); slot = stage.kit.defeat({ tick: now }).slot; } else if (name === "leave") stage.kit.leave({ tick: now }); else stage.kit.comeBack({ tick: now, role: name });
}
async function make() { stage?.dispose(); stage = null; stage = await createStage(renderer, { reducedMotion: calm }); stage.side(behind ? "behind" : "front"); act("defeat"); press(); }
for (const b of all("[data-act]")) b.onclick = () => stage && act(b.dataset.act);
for (const b of all("[data-view]")) b.onclick = () => { view = b.dataset.view; press(); };
document.querySelector("[data-side]").onclick = () => { if (!stage) return; behind = !behind; stage.side(behind ? "behind" : "front"); act("defeat"); press(); };
document.querySelector("[data-calm]").onclick = () => { if (!stage) return; calm = !calm; make(); };
document.querySelector("[data-run]").onclick = () => { run = !run; press(); };
slider.oninput = () => { run = false; now = began + +slider.value; press(); };
renderer.setAnimationLoop((time) => {
  const passed = Math.min(100, time - last); last = time; if (!stage) return;
  if (run) { now += passed * 0.06; slider.value = now - began; }
  label.textContent = "Tick " + Math.round(now - began); renderer.setSize(Math.ceil(innerWidth / 2), Math.ceil(innerHeight / 2), false); stage.tick = now; stage.draw(views[view]);
});
await make();

// The hut by hand: walk in, warm up, look at the moths. The page has the clock, the kit has none.
import { T, createStage, free, layout, story } from "./stage.js";
const canvas = document.querySelector("canvas"), renderer = new T.WebGLRenderer({ canvas, antialias: false }), keys = new Set(), calm = new URLSearchParams(location.search).has("calm");
const stage = await createStage(renderer, { reducedMotion: calm }), at = [{ x: -0.7, z: 5.5, look: 0 }, { x: 0.7, z: 5.7, look: 0 }]; let mode = "low", next = null, within = false, open = false;
const add = (text, run) => { const b = document.createElement("button"); b.textContent = text; b.onclick = () => { run(); b.blur(); }; document.querySelector("#buttons").append(b); };
add("Low camera", () => (mode = "low")); add("High camera", () => (mode = "high")); add("Get well", () => { for (const i of [0, 1]) stage.hut.heal(i, { tick: stage.tick, at: at[i] }); }); add("Story", () => (next = story(stage))); add(calm ? "Full motion" : "Less motion", () => (location.search = calm ? "" : "?calm"));
addEventListener("keydown", (e) => { keys.add(e.code); if (e.code.startsWith("Arrow")) e.preventDefault(); }); addEventListener("keyup", (e) => keys.delete(e.code)); addEventListener("blur", () => keys.clear());
const PADS = [["KeyA", "KeyD", "KeyW", "KeyS"], ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]];
function step() {
  if (next) { const v = next(); if (stage.tick % 2000 > 1999) next = null; return v; }
  stage.tick++;
  at.forEach((p, i) => { const [l, r, u, d] = PADS[i].map((k) => +keys.has(k)), x = r - l, z = d - u, n = Math.hypot(x, z); p.act = n ? "Walk" : "Idle"; if (!n) return; p.look = Math.atan2(-x, -z); for (const [dx, dz] of [[x, 0], [0, z]]) { const q = { x: p.x + (dx / n) * 0.066, z: p.z + (dz / n) * 0.066 }; if (free(q)) Object.assign(p, q); } });
  const near = at.some((p) => Math.abs(p.x) < 2 && p.z < 3 && p.z > -8), all = at.some((p) => Math.abs(p.x) < 3.6 && p.z < -0.2 && p.z > -7.6);
  if (near !== open) { open = near; stage.hut.door(near ? "open" : "closed", { tick: stage.tick }); } if (all !== within) { within = all; stage.hut.show(all ? "inside" : "outside", { tick: stage.tick }); }
  stage.stand(...at); return { mode, pitch: mode === "high" ? 0.96 : 0.35 };
}
let last = performance.now(), rest = 0, view = {}, stop = 0;
function frame(now) { rest = Math.min(rest + (now - last) * 0.06, 6); last = now; while (rest >= 1) { rest--; view = step(); if (next && ++stop > 660) { next = null; stop = 0; stage.hut.clear(); open = within = false; } } const s = Math.max(1, Math.round(innerHeight / 480)); renderer.setSize(Math.round(innerWidth / s), Math.round(innerHeight / s), false); stage.draw(view); requestAnimationFrame(frame); }
requestAnimationFrame(frame);

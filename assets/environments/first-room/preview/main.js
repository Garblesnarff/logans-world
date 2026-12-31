// The walkthrough page. All rules here are only for this page.
import { createStage, R, T } from "./stage.js";

const canvas = document.querySelector("canvas"), renderer = new T.WebGLRenderer({ canvas, antialias: false }), $ = (s) => document.querySelector(s);
let stage, mode = "low", yaw = 0, orbit = null, reduced = matchMedia("(prefers-reduced-motion: reduce)").matches, detail = "full", seed = 1, paused = false;
const keys = new Set();
async function build() { const old = stage; stage = null; old?.dispose(); stage = await createStage(renderer, { reducedMotion: reduced, detail, seed }); stage.tick = 0; }
const near = () => { // the pillar that is closest to a hero
  const d = R.layout.pillars.map((p, i) => [Math.min(...stage.players.map((h) => Math.hypot(h.x - p.x, h.z - p.z))), i]); return d.sort((a, b) => a[0] - b[0])[0][1];
};
const next = (list, now) => list[(list.indexOf(now) + 1) % list.length];
const actions = {
  "Camera (C)": () => { mode = mode === "low" ? "high" : "low"; orbit = null; },
  "Hit the nearest pillar (E)": () => { const i = near(), now = stage.room.read().pillars[i].state; stage.dress(i, next(R.layout.pillar.states, now), { tick: stage.tick }); },
  "Door (O)": () => stage.room.door(next(R.layout.door.states, stage.room.read().door), { tick: stage.tick }),
  "Portals (T)": () => { const s = R.layout.portals.states, now = stage.room.read().portals[0].state; for (const { id } of R.layout.portals.list) stage.room.portal(id, next(s, now), { tick: stage.tick, leader: stage.tick % 2 }); },
  "Marks (M)": () => { const m = stage.room.read().marks, i = m.indexOf(false); if (i < 0) for (const { id } of R.layout.portals.list) stage.room.mark(id, false); else stage.room.mark(R.layout.portals.list[i].id, true, { tick: stage.tick }); },
  "Ore chips (G)": () => stage.room.burst("ore-" + (stage.tick % 4), { tick: stage.tick, pointMm: { x: 250, y: 260, z: 511 }, seed: stage.tick }),
  "Reduced motion": () => { reduced = !reduced; build(); },
  "Detail": () => { detail = detail === "full" ? "low" : "full"; build(); },
  "Other seed": () => { seed++; build(); },
  "Pause (P)": () => { paused = !paused; },
  "Restart (Enter)": () => build(),
};
for (const [name, run] of Object.entries(actions)) { const b = document.createElement("button"); b.textContent = name; b.onclick = () => { if (stage) run(); b.blur(); }; $("#buttons").append(b); }
addEventListener("keydown", (e) => {
  keys.add(e.code);
  if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
  if (e.repeat || !stage || e.target.tagName === "BUTTON") return;
  const key = { KeyC: "Camera (C)", KeyE: "Hit the nearest pillar (E)", KeyO: "Door (O)", KeyT: "Portals (T)", KeyM: "Marks (M)", KeyG: "Ore chips (G)", KeyP: "Pause (P)", Enter: "Restart (Enter)" }[e.code];
  if (key) actions[key](); if (e.code === "KeyH") $("#panel").hidden = !$("#panel").hidden;
});
addEventListener("keyup", (e) => keys.delete(e.code)); addEventListener("blur", () => keys.clear());
canvas.onpointerdown = (e) => { canvas.setPointerCapture(e.pointerId); orbit ??= { a: 0, b: 0.45 }; };
canvas.onpointermove = (e) => { if (e.buttons && orbit) { orbit.a -= e.movementX * 0.006; orbit.b = Math.min(1.4, Math.max(0.05, orbit.b + e.movementY * 0.005)); } };
const axis = (a, b) => (keys.has(a) ? 1 : 0) - (keys.has(b) ? 1 : 0);
let last = performance.now(), rest = 0;
function frame(now) {
  requestAnimationFrame(frame);
  rest = Math.min(0.1, rest + (now - last) / 1000); last = now;
  if (!stage) return;
  while (rest >= 1 / 60) {
    rest -= 1 / 60;
    if (!paused) stage.step([{ x: axis("KeyD", "KeyA"), z: axis("KeyS", "KeyW"), dodge: keys.has("Space") }, { x: axis("ArrowRight", "ArrowLeft"), z: axis("ArrowDown", "ArrowUp"), dodge: keys.has("ShiftRight") }]);
  }
  const h = 360, w = Math.max(200, Math.round(h * innerWidth / innerHeight));
  renderer.setSize(w, h, false);
  const p = stage.players, x = (p[0].x + p[1].x) / 2, z = (p[0].z + p[1].z) / 2;
  const view = orbit ? { eye: [x + Math.sin(orbit.a) * Math.cos(orbit.b) * 9, 1 + Math.sin(orbit.b) * 9, z + Math.cos(orbit.a) * Math.cos(orbit.b) * 9], target: [x, 1, z] } : { mode };
  const cost = stage.draw(view), s = stage.room.read();
  $("#info").textContent = `${cost.all} draw calls, door ${s.door}, pillars ${s.pillars.map((q) => q.state).join(", ")}${reduced ? ", reduced motion" : ""}${detail === "low" ? ", low detail" : ""}`;
}
build().then(() => requestAnimationFrame(frame));

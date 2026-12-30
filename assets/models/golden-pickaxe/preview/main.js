// The preview page. It decides everything here; the kit decides nothing.
import { createStage, T } from "./stage.js";
import { play, SHOW } from "./show.js";

const canvas = document.querySelector("canvas"), renderer = new T.WebGLRenderer({ canvas, antialias: false }), $ = (s) => document.querySelector(s);
let stage, place = "meadow", mode = "behind", reduced = matchMedia("(prefers-reduced-motion: reduce)").matches, slow = false, reward = false, orbit = null, t = 0;
async function build() {
  const old = stage; stage = null; old?.dispose(); const s = await createStage(renderer, { place, reducedMotion: reduced });
  const yaw = place === "room" ? [-0.5, 0.15] : [0, 0]; s.cubesNow = place === "room" ? [4, 5] : [0, 1];
  s.tick = 0; s.reset([0, 1].map((i) => s.stand(i, s.cubesNow[i], yaw[i])), yaw); t = 0; stage = s; show();
}
const show = () => stage?.kit.pickup(0, reward ? { x: place === "room" ? 0.9 : 0.1, z: place === "room" ? -6.6 : -0.2 } : null);
const actions = {
  "Camera": () => { mode = { behind: "low", low: "high", high: "behind" }[mode]; orbit = null; },
  "Meadow or first room": () => { place = place === "room" ? "meadow" : "room"; build(); },
  "Reward on the ground": () => { reward = !reward; show(); },
  "Slow motion": () => { slow = !slow; },
  "Reduced motion": () => { reduced = !reduced; build(); },
  "Restart": () => build(),
};
for (const [name, run] of Object.entries(actions)) { const b = document.createElement("button"); b.textContent = name; b.onclick = () => stage && run(); $("#buttons").append(b); }
canvas.onpointerdown = (e) => { canvas.setPointerCapture(e.pointerId); orbit ??= { a: 0, b: 0.35 }; };
canvas.onpointermove = (e) => { if (e.buttons && orbit) { orbit.a -= e.movementX * 0.006; orbit.b = Math.min(1.4, Math.max(0.05, orbit.b + e.movementY * 0.005)); } };
let last = performance.now(), rest = 0;
function frame(now) {
  requestAnimationFrame(frame);
  rest = Math.min(0.1, rest + (now - last) / 1000 * (slow ? 0.2 : 1)); last = now;
  if (!stage) return;
  while (rest >= 1 / 60) { rest -= 1 / 60; stage.tick++; if (++t >= SHOW) { t = 0; stage.stones.forEach((s) => { s.stone.reset(); s.upload(new Set()); }); } play(stage, t, stage.cubesNow); }
  const h = 360, w = Math.max(200, Math.round(h * innerWidth / innerHeight)), p = stage.players, x = (p[0].x + p[1].x) / 2, z = (p[0].z + p[1].z) / 2;
  renderer.setSize(w, h, false);
  const a = orbit?.a ?? 0.2, b = orbit?.b ?? 0.35, view = orbit || mode === "behind" ? { eye: [x + Math.sin(a) * Math.cos(b) * 4.6, 0.8 + Math.sin(b) * 4.6, z + Math.cos(a) * Math.cos(b) * 4.6], target: [x, 0.9, z - 0.8] } : { mode };
  const cost = stage.draw(view);
  $("#info").textContent = `${cost.all} draw calls, ${place}, ${orbit ? "free" : mode} camera${reduced ? ", reduced motion" : ""}`;
}
build().then(() => requestAnimationFrame(frame));

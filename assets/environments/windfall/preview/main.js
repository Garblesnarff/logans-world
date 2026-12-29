// Interactive preview. Drag to orbit, scroll to zoom, space to pause.
import { createStage, scenarios, T } from "./stage.js";

const canvas = document.querySelector("canvas"), stats = document.querySelector("#stats"), bar = document.querySelector("#bar");
const renderer = new T.WebGLRenderer({ canvas, antialias: false });
const state = { scene: "windfall", players: "meadow", mood: "play", camera: "low", height: 360, gray: false, paused: false, reduced: matchMedia("(prefers-reduced-motion: reduce)").matches, low: false };
const view = { yaw: 0.5, pitch: 0.35, distance: 14 };
// A mood button plays the scenario that shows it and holds one tick.
const moods = { calm: ["terrace", 0], windup: ["terrace", 92], lost: ["confuse", 116], release: ["terrace", 128], recovery: ["confuse", 152] };
let stage = null, orbit = -1, busy = false;

async function load() {
  busy = true;
  stage?.dispose();
  stage = await createStage(renderer, { variant: state.scene, reducedMotion: state.reduced, detail: state.low ? "low" : "full" });
  busy = false;
  apply();
}
function apply() {
  renderer.setSize(Math.round((state.height * innerWidth) / innerHeight), state.height, false);
  canvas.className = state.gray ? "gray" : "";
  if (state.mood === "play") stage.reset(state.players);
  else stage.seek(...moods[state.mood]);
  for (const b of bar.querySelectorAll("button[data-key]")) b.setAttribute("aria-pressed", String(state[b.dataset.key]) === b.dataset.value);
}
function group(title, key, values, after = apply) {
  const f = document.createElement("fieldset");
  f.innerHTML = `<legend>${title}</legend>`;
  for (const [label, value] of Object.entries(values)) {
    const b = document.createElement("button");
    b.textContent = label;
    b.dataset.key = key;
    b.dataset.value = value;
    b.onclick = () => { if (!busy) { state[key] = value; after(); } };
    f.append(b);
  }
  bar.append(f);
}
const all = (o) => Object.fromEntries(Object.keys(o).map((k) => [k, k]));
group("Scene", "scene", { "Before": "meadow", "Windfall": "windfall" }, load);
group("Players", "players", all(scenarios), () => { state.mood = "play"; apply(); });
group("Mood", "mood", { play: "play", ...all(moods) });
group("Camera", "camera", { low: "low", high: "high", free: "free" });
group("Pixels", "height", { "640×360": 360, "480×270": 270 });
group("Grayscale", "gray", { off: false, on: true });
group("Reduced motion", "reduced", { off: false, on: true }, load);
group("Detail", "low", { full: false, low: true }, load);
const replay = document.createElement("button");
replay.textContent = "Replay 20 s orbit";
replay.onclick = () => { state.mood = "play"; state.players = "cast"; state.camera = "free"; apply(); orbit = 0; };
bar.append(replay);

let drag = null;
canvas.onpointerdown = (e) => { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); };
canvas.onpointerup = () => (drag = null);
canvas.onpointermove = (e) => {
  if (!drag) return;
  orbit = -1;
  if (state.camera !== "free") { state.camera = "free"; for (const b of bar.querySelectorAll('[data-key="camera"]')) b.setAttribute("aria-pressed", b.dataset.value === "free"); }
  view.yaw -= (e.clientX - drag[0]) * 0.006;
  view.pitch = Math.min(1.22, Math.max(0.17, view.pitch + (e.clientY - drag[1]) * 0.005));
  drag = [e.clientX, e.clientY];
};
canvas.onwheel = (e) => { view.distance = Math.min(28, Math.max(5, view.distance * Math.exp(e.deltaY * 0.001))); e.preventDefault(); };
onkeydown = (e) => { if (e.code === "Space") { state.paused = !state.paused; e.preventDefault(); } };
onresize = () => stage && apply();

let last = 0, acc = 0, times = [];
function frame(now) {
  requestAnimationFrame(frame);
  acc = Math.min(acc + (now - last) / 1000, 0.1);
  times.push(now - last);
  if (times.length > 60) times.shift();
  last = now;
  if (busy || !stage) return;
  while (acc >= 1 / 60) {
    acc -= 1 / 60;
    if (state.paused || state.mood !== "play") continue;
    stage.step();
    if (orbit >= 0) { orbit += 1; if (orbit >= 1200) orbit = -1; }
  }
  const free = orbit >= 0 ? { yaw: (orbit / 1200) * Math.PI * 2, pitch: 0.35, distance: 14 } : view;
  const n = stage.draw({ mode: state.camera, ...free });
  const mid = times.slice().sort((a, b) => a - b)[times.length >> 1];
  stats.textContent = `${n.calls} draw calls  ${n.triangles.toLocaleString()} triangles\n${mid.toFixed(1)} ms between frames  ${stage.env?.mood.state ?? "old meadow"}${state.paused ? "  paused" : ""}`;
}
await load();
requestAnimationFrame(frame);

// Interactive preview. Outcomes, paths and controls here are for demonstration only.
import { LENGTH, T, createStage } from "./stage.js";

const canvas = document.querySelector("canvas"), info = document.querySelector("#info"), bar = document.querySelector("#bar");
const renderer = new T.WebGLRenderer({ canvas, antialias: false });
const view = { mode: "low", yaw: 0.5, pitch: 0.3, distance: 10, faded: false };
const show = { outcome: "hit", from: "front" }, NAMES = { none: "no reaction", miss: "miss", glance: "glancing shot", hit: "partner hit" };
let reduced = matchMedia("(prefers-reduced-motion: reduce)").matches, paused = false, slow = false, tick = 0, before = 0, stage = null, busy = false;

async function build() {
  if (busy) return;
  busy = true;
  for (let made = null; made !== reduced; ) { made = reduced; stage?.dispose(); stage = null; stage = await createStage(renderer, { reduced }); }
  window.stage = stage;
  busy = false;
}
const resize = () => renderer.setSize(Math.round((360 * innerWidth) / innerHeight), 360, false);
addEventListener("resize", resize);
const buttons = [];
function group(...items) {
  const div = document.createElement("div");
  for (const [text, act, on] of items) {
    const b = document.createElement("button");
    b.textContent = text;
    b.onclick = () => { act(); canvas.focus(); };
    div.append(b); buttons.push([b, on]);
  }
  bar.append(div);
  return div;
}
const pick = (o) => [() => { show.outcome = o; tick = 50; paused = false; }, () => show.outcome === o];
group(["No reaction", ...pick("none")], ["Miss", ...pick("miss")], ["Glance", ...pick("glance")], ["Partner hit", ...pick("hit")]);
group(["Shot from behind", () => { show.from = show.from === "front" ? "behind" : "front"; tick = 50; }, () => show.from === "behind"]);
const look = (name, set, on) => [name, () => Object.assign(view, set), on];
group(look("Low", { mode: "low" }, () => view.mode === "low"), look("High", { mode: "high" }, () => view.mode === "high"), look("Rear", { mode: "free", yaw: Math.PI, pitch: 0.35, distance: 12 }, () => view.mode === "free" && view.yaw === Math.PI));
group(["Pause", () => (paused = !paused), () => paused], ["Step", () => { paused = true; tick += 1; }], ["Slow", () => (slow = !slow), () => slow]);
group(["Grey", () => canvas.classList.toggle("gray"), () => canvas.classList.contains("gray")], ["Reduced motion", () => { reduced = !reduced; build(); }, () => reduced], ["Fade like the game", () => (view.faded = !view.faded), () => view.faded]);
const line = group();
line.className = "wide";
line.innerHTML = `<label for="scrub">Tick</label><input id="scrub" type="range" min="0" max="${LENGTH}" step="1" value="0"><output>0</output>`;
const scrub = line.querySelector("input"), out = line.querySelector("output");
scrub.oninput = () => { paused = true; tick = +scrub.value; };
canvas.onpointerdown = (e) => canvas.setPointerCapture(e.pointerId);
canvas.onpointermove = (e) => {
  if (!canvas.hasPointerCapture(e.pointerId)) return;
  view.mode = "free"; view.yaw -= e.movementX * 0.006; view.pitch = Math.max(0.175, Math.min(1.22, view.pitch + e.movementY * 0.006));
};
canvas.addEventListener("wheel", (e) => { e.preventDefault(); view.mode = "free"; view.distance = Math.max(5, Math.min(28, view.distance + e.deltaY * 0.01)); }, { passive: false });
addEventListener("keydown", (e) => { if (e.code === "KeyH") document.body.classList.toggle("clean"); });

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - before) / 1000 || 0);
  before = now;
  if (!stage || busy) return;
  if (!paused) tick += dt * 60 * (slow ? 0.25 : 1);
  if (tick > LENGTH) tick = 0;
  stage.seek(Math.floor(tick), show);
  stage.draw(view);
  scrub.value = tick; out.value = Math.floor(tick);
  for (const [b, on] of buttons) if (on) b.setAttribute("aria-pressed", String(!!on()));
  const text = `Showing: ${NAMES[show.outcome]}\nDrag: orbit   |   H: hide`;
  if (info.textContent !== text) info.textContent = text;
}
resize();
await build();
requestAnimationFrame(frame);

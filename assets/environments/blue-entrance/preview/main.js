// Interactive preview. All triggers and controls here are for demonstration only.
import { SECONDS, T, createStage, showCamera, tourCamera, track } from "./stage.js";
import { TIME } from "../gate.js";

const canvas = document.querySelector("canvas"), info = document.querySelector("#info"), bar = document.querySelector("#bar");
const renderer = new T.WebGLRenderer({ canvas, antialias: false });
const query = new URLSearchParams(location.search);
const view = { mode: "low", yaw: 0.35, pitch: 0.35, distance: 13 };
const keys = new Set();
let dodge = [false, false];
let reduced = query.has("reduced") || matchMedia("(prefers-reduced-motion: reduce)").matches, low = query.has("low");
let way = query.has("up") ? "up" : "down", rows = 360, paused = false, playing = null, stage = null, clock = 0, spare = 0, before = 0, busy = false;

async function build() {
  if (busy) return; // the running build looks again when it is done
  busy = true;
  for (let made = ""; made !== `${reduced} ${low} ${way}`; ) {
    made = `${reduced} ${low} ${way}`;
    stage?.dispose();
    stage = null;
    stage = await createStage(renderer, { reducedMotion: reduced, detail: low ? "low" : "full", way });
  }
  window.stage = stage;
  busy = false;
}
const resize = () => renderer.setSize(Math.round((rows * innerWidth) / innerHeight), rows, false);
addEventListener("resize", resize);

const buttons = [];
function group(...items) {
  const div = document.createElement("div");
  for (const [text, act, on, key] of items) {
    const b = document.createElement("button");
    b.textContent = text; if (key) b.title = "Key " + key;
    b.onclick = () => { act(); canvas.focus(); };
    div.append(b); buttons.push([b, on]);
  }
  bar.append(div);
  return div;
}
const restart = () => { playing = null; paused = false; clock = 0; stage?.reset(); };
const trigger = () => { if (!stage) return; const { gate } = stage; if (gate.t >= TIME.open && gate.t <= TIME.hold) gate.close(stage.players); else gate.wake(); };
const play = (what) => () => { const again = playing === what; restart(); playing = again ? null : what; if (playing === "tour") stage.gate.seek(TIME.open); };
group(["Wake / close", trigger, null, "E"], ["Restart", restart, null, "Enter"], ["Pause", () => (paused = !paused), () => paused, "P"]);
group(...["low", "high", "free"].map((m) => [m === "free" ? "Orbit" : m[0].toUpperCase() + m.slice(1), () => (view.mode = m), () => view.mode === m && !playing, "C"]));
group(["Walkthrough", play("show"), () => playing === "show"], ["Tour", play("tour"), () => playing === "tour"]);
group(["Road goes down", () => ((way = "down"), build()), () => way === "down"], ["Road goes up", () => ((way = "up"), build()), () => way === "up"]);
group(["360", () => ((rows = 360), resize()), () => rows === 360], ["270", () => ((rows = 270), resize()), () => rows === 270], ["Low detail", () => ((low = !low), build()), () => low],
  ["Reduced motion", () => ((reduced = !reduced), build()), () => reduced], ["Grey", () => canvas.classList.toggle("gray"), () => canvas.classList.contains("gray"), "G"]);
const line = group();
line.className = "wide";
line.innerHTML = `<label for="scrub">Gate</label><input id="scrub" type="range" min="0" max="${TIME.end}" step="0.05" value="0"><output>dormant</output>`;
const scrub = line.querySelector("input"), out = line.querySelector("output");
scrub.oninput = () => { playing = null; stage?.scrub(+scrub.value); };

addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.target === scrub) return;
  if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (/^(Key[WASD]|Arrow)/.test(e.code) && playing) playing = null;
  if (e.code === "Space") dodge[0] = true;
  if (e.code === "ShiftRight") dodge[1] = true;
  if (e.code === "KeyE") trigger();
  if (e.code === "Enter" && e.target.tagName !== "BUTTON") restart();
  if (e.code === "KeyP") paused = !paused;
  if (e.code === "KeyC") view.mode = { low: "high", high: "free", free: "low" }[view.mode];
  if (e.code === "KeyG") canvas.classList.toggle("gray");
  if (e.code === "KeyH") document.body.classList.toggle("clean");
});
addEventListener("keyup", (e) => keys.delete(e.code));
addEventListener("blur", () => keys.clear());
canvas.onpointerdown = (e) => canvas.setPointerCapture(e.pointerId);
canvas.onpointermove = (e) => {
  if (!canvas.hasPointerCapture(e.pointerId)) return;
  playing = null; view.mode = "free";
  view.yaw -= e.movementX * 0.006;
  view.pitch = Math.max(0.175, Math.min(1.22, view.pitch + e.movementY * 0.006));
};
canvas.addEventListener("wheel", (e) => { e.preventDefault(); view.mode = "free"; view.distance = Math.max(5, Math.min(28, view.distance + e.deltaY * 0.01)); }, { passive: false });

function inputs() {
  const yaw = view.mode === "free" ? view.yaw : 0, c = Math.cos(yaw), s = Math.sin(yaw);
  return [["KeyA", "KeyD", "KeyW", "KeyS"], ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]].map(([l, r, u, d], i) => {
    const x = +keys.has(r) - +keys.has(l), z = +keys.has(d) - +keys.has(u), dodgePressed = dodge[i];
    dodge[i] = false;
    return { slot: i + 1, x: x * c + z * s, z: z * c - x * s, dodgePressed };
  });
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - before) / 1000 || 0);
  before = now;
  if (!stage || busy) return;
  if (!paused) {
    clock += dt; spare += dt;
    while (spare >= 1 / 60) {
      spare -= 1 / 60;
      if (playing === "show") stage.showStep(); else stage.step(playing ? [] : inputs());
    }
  }
  if (playing === "show" && clock > SECONDS || playing === "tour" && clock > 24) playing = null;
  stage.draw(playing === "show" ? showCamera(clock) : playing === "tour" ? tourCamera(clock / 24) : view, { seconds: clock, blend: paused ? 1 : spare * 60 });
  const { gate } = stage, state = track(gate.t).state;
  if (document.activeElement !== scrub) scrub.value = gate.t;
  out.value = gate.held ? "held: hero" : state;
  for (const [b, on] of buttons) if (on) b.setAttribute("aria-pressed", String(!!on()));
  const text = "P1: WASD, Space   |   P2: arrows, right Shift\nE: wake or close   |   Drag: orbit   |   H: hide";
  if (info.textContent !== text) info.textContent = text;
}
resize();
await build();
requestAnimationFrame(frame);

import { T, createStage, facts, look } from "./stage.js";

const canvas = document.querySelector("canvas"), info = document.getElementById("info"), bar = document.querySelector("#bar > div");
const renderer = new T.WebGLRenderer({ canvas, antialias: false });
const VIEWS = { "Low camera": { mode: "low" }, "High camera": { mode: "high" }, Close: { eye: [1.5, 1.9, 4.6], target: [0.1, 0.68, 1.6], fov: 36 } };
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
let stage = null, view = "Close", dressing = "intact", base = "kit", count = 1, seed = 3, start = performance.now(), busy = false;
const tick = () => Math.floor((performance.now() - start) * 0.06);

async function build() {
  busy = true;
  stage?.dispose();
  stage = await createStage(renderer, { count, reducedMotion: reduced, seeds: count === 1 ? [seed] : null });
  dress(dressing);
  busy = false;
}
function dress(next) {
  dressing = next;
  stage.show(base);
  stage.ids.forEach((id, i) => { stage.kit.dress(id, next); if (base === "kit") stage.cubes[i].mesh.visible = next === "intact"; });
}
const burst = (pointMm) => stage.ids.forEach((id) => stage.kit.burst(id, { tick: tick(), pointMm }));
const button = (text, act) => { const b = document.createElement("button"); b.textContent = text; b.onclick = () => { if (!busy) act(b); }; bar.append(b); };
for (const name of Object.keys(VIEWS)) button(name, () => (view = name));
for (const d of facts.states) button(d, () => { if (d === "broken" && dressing !== d) burst(null); dress(d); });
button("Hit the cube", () => {
  dress("intact");
  for (const c of stage.cubes) { const x = 100 + Math.floor(Math.random() * 312), y = 100 + Math.floor(Math.random() * 312); c.upload(c.stone.cut(x, y, 511, 24)); }
  burst({ x: 256, y: 256, z: 511 });
});
button("1 / 16 stones", () => { count = count === 1 ? 16 : 1; if (count === 16 && view === "Close") view = "Low camera"; build(); });
button("Next seed", () => { seed++; count = 1; build(); });
button("Before / after", () => { base = base === "kit" ? "plinth" : "kit"; dress("intact"); });
await build();
renderer.setAnimationLoop(() => {
  if (busy) return;
  renderer.setSize(Math.round((360 * innerWidth) / innerHeight), 360, false);
  stage.seek(tick());
  const { all } = stage.draw(VIEWS[view]);
  const l = look(seed);
  info.textContent = `${base === "kit" ? dressing : "before"} · ${count === 1 ? `seed ${seed}, ${facts.designs[l.variant]}` : "16 seeds"}\n${all} draw calls`;
});

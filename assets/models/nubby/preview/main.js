// Look at every clip by hand. ?place=meadow shows the meadow.
import * as T from "three";
import { createStage, facts } from "./stage.js";
import { END, story } from "./story.js";
const canvas = document.querySelector("canvas"), bar = document.querySelector("#bar"), q = new URLSearchParams(location.search), name = q.get("place") === "meadow" ? "meadow" : "room", still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const renderer = new T.WebGLRenderer({ canvas, antialias: false }), stage = await createStage(renderer, name, { reducedMotion: still }), { nubby } = stage, z = name === "room" ? -4.6 : 1.6;
let view = "low", yaw = Math.PI, next = null, t = 0;
const stand = () => { next = null; stage.stand([{ x: -1.7, z: z - 0.4, look: -2.4 }, { x: 1.9, z: z - 0.2, look: 2.5 }]); }, press = (text, go) => { const b = document.createElement("button"); b.textContent = text; b.onclick = go; bar.append(b); };
for (const c of Object.keys(facts.clips)) press(c, () => { if (next) stand(); nubby.play(0, c, { tick: stage.tick }); });
press("Turn", () => { yaw += Math.PI / 4; }); press("Camera", () => { view = view === "low" ? "high" : "low"; });
if (name === "room") press("Story", () => { next = story(stage); t = 0; });
press(name === "room" ? "Meadow" : "Room", () => { location.search = name === "room" ? "?place=meadow" : ""; });
stand(); nubby.play(0, "Idle", { tick: 0 });
let last = performance.now(), rest = 0; // only this page has a clock
renderer.setAnimationLoop((at) => {
  rest = Math.min(rest + at - last, 100); last = at;
  while (rest >= 1000 / 60) { rest -= 1000 / 60; if (next && t < END) t = next(); else { stage.tick++; if (!next) nubby.place(0, { x: 0, z, yaw }); } }
  const h = 360, w = Math.round((h * canvas.clientWidth) / canvas.clientHeight); if (canvas.width !== w) renderer.setSize(w, h, false);
  stage.draw({ mode: view });
});

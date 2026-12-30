// Look at every clip by hand, or press Story.
import { createStage, DRAGON, END, facts, FILM, HEROES, POOL, SPRING, story, T } from "./stage.js";
const canvas = document.querySelector("canvas"), bar = document.querySelector("#bar"), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const renderer = new T.WebGLRenderer({ canvas, antialias: false }), stage = await createStage(renderer, { reducedMotion: still }), { dragon, mars } = stage;
let view = "low", turn = 0, next = null, t = 0, wet = false;
const stand = () => { next = null; mars.clear(); wet = false; stage.heroes.forEach((h, i) => { h.at = { ...HEROES[i] }; }); }, press = (text, go) => { const b = document.createElement("button"); b.textContent = text; b.onclick = go; bar.append(b); };
const place = () => { const stuck = dragon.read().act?.name === "Stuck"; dragon.place({ ...(stuck ? POOL : DRAGON), yaw: DRAGON.yaw + turn }); };
press("Story", () => { next = story(stage); t = 0; });
for (const c of Object.keys(facts.clips)) press(c, () => { if (next) stand(); if (c === "Stuck") mars.mix(0, { tick: stage.tick - 200 }); if (c === "Healed") dragon.heal({ tick: stage.tick - facts.heal.travel, from: stage.HEAL }); dragon.play(c, { tick: stage.tick }); });
press("Water", () => { if (next) stand(); wet = !wet; if (wet) mars.mix(0, { tick: mars.pour({ tick: stage.tick, from: { x: SPRING.x - 0.5, y: 0.6, z: SPRING.z + 0.8 }, to: { ...POOL, y: 0.2 } }) }); else mars.lava(0); });
press("Turn", () => { turn += Math.PI / 4; }); press("Camera", () => { view = view === "low" ? "high" : "low"; });
stand(); dragon.play("Idle", { tick: 0 });
let last = performance.now(), rest = 0; // only this page has a clock
renderer.setAnimationLoop((at) => {
  rest = Math.min(rest + at - last, 100); last = at;
  while (rest >= 1000 / 60) { rest -= 1000 / 60; if (next && t < END) t = next(); else { stage.tick++; if (!next) place(); } }
  const h = 360, w = Math.round((h * canvas.clientWidth) / canvas.clientHeight); if (canvas.width !== w) renderer.setSize(w, h, false);
  stage.draw(next ? FILM : { mode: view });
});

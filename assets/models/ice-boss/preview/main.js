// Look at every clip by hand, or press Story.
import { BOSS, createStage, CRACK, END, facts, FILM, HEROES, SPRING, slideAt, story, T } from "./stage.js";
const canvas = document.querySelector("canvas"), bar = document.querySelector("#bar"), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const renderer = new T.WebGLRenderer({ canvas, antialias: false }), stage = await createStage(renderer, { reducedMotion: still }), { boss, floor, grotto } = stage;
let view = "low", turn = 0, next = null, t = 0, wet = false, slam = null;
const stand = () => { next = null; slam = null; stage.clear(); wet = false; stage.heroes.forEach((h, i) => { h.at = { ...HEROES[i] }; }); }, press = (text, go) => { const b = document.createElement("button"); b.textContent = text; b.onclick = go; bar.append(b); };
const place = () => { const act = boss.read().act, yaw = BOSS.yaw + turn, d = act?.name === "Slide" ? facts.attacks.Slide.length * slideAt(stage.tick - act.tick) : 0, home = act?.name === "Stuck" ? CRACK : BOSS; boss.place({ x: home.x - Math.sin(yaw) * d, z: home.z - Math.cos(yaw) * d, yaw }); if (slam === stage.tick) floor.freeze({ tick: slam, x: BOSS.x, z: BOSS.z }); };
press("Story", () => { next = story(stage); t = 0; });
for (const c of Object.keys(facts.clips)) press(c, () => { if (next) stand(); if (c === "Stuck") { grotto.mix(0, { tick: stage.tick - 200 }); floor.holes(grotto.holes()); } if (c === "Freeze") slam = stage.tick + facts.cues.Freeze.slam; if (c === "Healed") boss.heal({ tick: stage.tick - facts.heal.travel, from: stage.HEAL }); boss.play(c, { tick: stage.tick }); });
press("Water", () => { if (next) stand(); wet = !wet; if (wet) grotto.mix(0, { tick: grotto.pour({ tick: stage.tick, from: { x: SPRING.x - 0.5, y: 0.6, z: SPRING.z + 0.8 }, to: { x: CRACK.x, y: 0.2, z: CRACK.z } }) }); else grotto.lava(0); floor.holes(grotto.holes()); });
press("Turn", () => { turn += Math.PI / 4; }); press("Camera", () => { view = view === "low" ? "high" : "low"; });
stand(); boss.play("Idle", { tick: 0 });
let last = performance.now(), rest = 0; // only this page has a clock
renderer.setAnimationLoop((at) => {
  rest = Math.min(rest + at - last, 100); last = at;
  while (rest >= 1000 / 60) { rest -= 1000 / 60; if (next && t < END) t = next(); else { stage.tick++; if (!next) place(); } }
  const h = 360, w = Math.round((h * canvas.clientWidth) / canvas.clientHeight); if (canvas.width !== w) renderer.setSize(w, h, false);
  stage.draw(next ? FILM : { mode: view });
});

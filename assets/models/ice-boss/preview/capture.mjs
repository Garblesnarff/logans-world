// Raw pictures for captures.py: node capture.mjs OUT_DIR. The jobs run at the same time.
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { open } from "./browser.mjs";
const out = resolve(process.argv[2]), save = (n, d) => writeFileSync(join(out, n + ".png"), Buffer.from(d.split(",")[1], "base64"));
const job = async (name, f, arg, file) => { const b = await open(file), r = await b.page.evaluate(f, arg); for (const [n, d] of Object.entries(r)) save(n, d); if (b.problems.length) console.log(name, b.problems); await b.close(); };
const ideas = () => job("ideas", async () => { const k = await lib.createIdeas(renderer), o = {}; renderer.setSize(640, 480, false); k.draw("Top"); await new Promise((r) => setTimeout(r, 300)); for (const n of ["Top", "Sledge", "Giant", "Dragon"]) { o["idea-flat-" + n] = k.draw(n, { flat: true, yaw: 0.5 }); o["idea-low-" + n] = k.draw(n, { yaw: 0.5 }); o["idea-high-" + n] = k.draw(n, { mode: "high", yaw: 0.5 }); o["idea-back-" + n] = k.draw(n, { yaw: 3.6 }); } return o; }, null, "ideas.js");
const scenes = () => job("scenes", async () => {
  const s = await lib.createStage(renderer), calm = await lib.createStage(renderer, { reducedMotion: true }), bare = await lib.createStage(renderer, { cracks: [] }), out = {}, { HEROES, CRACK, holdAt } = lib, mid = { x: 0, z: -2.2 };
  for (const q of [s, calm, bare]) { q.tick = 1000; renderer.setSize(960, 540, false); q.draw({ mode: "low" }); } await new Promise((r) => setTimeout(r, 400));
  const shot = (name, clip, t, { at = mid, yaw = 0, size = [960, 540], modes = ["low", "high"], ice, mixed, held = false, tree = lib.TREE, dragon, heroes = HEROES, view, on = s, before } = {}) => {
    on.clear(); on.tick = 1000; on.tree.position.set(tree.x, 0, tree.z); on.dragon.visible = !!dragon; if (dragon) on.dragon.position.set(dragon.x, 0, dragon.z); on.heroes.forEach((h, i) => { h.at = { ...heroes[i] }; });
    if (mixed) { on.grotto.mix(0, { tick: 700 }); on.floor.holes(on.grotto.holes()); } if (ice !== undefined) on.floor.freeze({ tick: 1000 - ice, x: mid.x, z: mid.z }); on.boss.place({ ...at, yaw: Math.PI + yaw });
    if (held) { on.boss.play("Stuck", { tick: 800 }); } if (clip !== "Stuck" || !held) on.boss.play(clip, { tick: 1000 - t }); before?.(on); renderer.setSize(...size, false); for (const mode of modes) { on.draw(view ?? { mode }); out[`${name}-${mode}`] = renderer.domElement.toDataURL(); }
  };
  const row = { on: bare, tree: { x: -4.6, z: -2.9 }, dragon: { x: 4.9, z: -2.9 } }; // all three bosses of the first fight, side by side
  shot("front", "Idle", 10, row); shot("side", "Idle", 10, { ...row, yaw: Math.PI / 2 }); shot("behind", "Idle", 10, { ...row, yaw: Math.PI });
  shot("tall", "Idle", 10, { on: bare, size: [540, 960], tree: { x: -2.3, z: -4.9 }, dragon: { x: 2.9, z: -7 }, at: { x: 0, z: -1.9 } });
  for (const [n, c, t] of [["freeze44", "Freeze", 44], ["twirl40", "Twirl", 40], ["slide40", "Slide", 40]]) { shot(n, c, t); shot(n + "back", c, t, { yaw: Math.PI }); } shot("slam", "Freeze", 66, { ice: 6 });
  for (const [n, t] of [["ice10", 10], ["ice90", 90], ["ice560", 590]]) shot(n, "Idle", 10, { ice: t }); shot("icemix", "Idle", 10, { ice: 90, mixed: true }); shot("icetall", "Idle", 10, { ice: 90, size: [540, 960] });
  const close = { eye: [3.4, 3.4, 2.6], target: [2.6, 0.2, -1.9] }; shot("edgelava", "Idle", 10, { ice: 90, view: close, modes: ["low"], at: { x: -1.6, z: -3 } }); shot("edgemix", "Idle", 10, { ice: 90, mixed: true, view: close, modes: ["low"], at: { x: -1.6, z: -3 } });
  const near = (k, angle = 20, spin = true) => { const h = holdAt(Math.min(112, Math.max(66, k)), { angle: angle || 20, reducedMotion: !spin }); return { x: mid.x - h.x, y: h.y, z: mid.z - h.z, look: h.yaw + Math.PI, act: "IceSpun" }; };
  for (const [n, k] of [["spun70", 70], ["spun84", 84], ["spun88", 88]]) shot(n, "Twirl", k, { ice: 300, heroes: [near(k), { ...HEROES[1], act: "IceSlide" }] }); shot("calmspun", "Twirl", 88, { on: calm, ice: 300, heroes: [near(88, 20, false), near(88, -60, false)] });
  for (const [n, k] of [["both", 92]]) shot(n, "Twirl", k, { ice: 300, heroes: [near(k, 20), near(k, 200)] });
  shot("dizzy", "Twirl", 156, { ice: 300, heroes: [{ x: -1.2, z: 2.3, act: "IceDizzy", from: 980, look: 0.3 }, HEROES[1]], before: (q) => q.boss.daze({ tick: 980, x: -1.2, z: 2.3 }) });
  for (const [n, eye, target] of [["ground1", [-4, 7, 9], [2, 0, -3]], ["ground2", [4.6, 4.4, 4.4], [6.8, 0.2, -3.2]]]) { const o = { view: { eye, target }, modes: ["low"], heroes: [{ x: -1.4, z: -0.4 }, { x: 0.4, z: 0.4 }], at: { x: 0, z: 60 } }; shot(n, "Idle", 10, n === "ground2" ? { ...o, mixed: true } : o); }
  shot("stuck", "Stuck", 34, { at: CRACK, mixed: true, held: true, yaw: 0.2 }); shot("fall", "Defeat", 88, { ice: 90 }); shot("beaten", "Beaten", 52, { ice: 90 });
  shot("healing", "Idle", 20, { before: (q) => q.boss.heal({ tick: 968, from: q.HEAL }) });
  const face = { eye: [0, 3.3, 3.4], target: [0, 2.5, -2.2] }; for (const [n, c, t] of [["face1", "Idle", 10], ["face2", "Freeze", 44], ["face3", "Healed", 44], ["face6", "Twirl", 156]]) shot(n, c, t, { view: face, modes: ["low"] });
  for (const [n, c, t] of [["eyeswide", "Stuck", 2], ["eyesdizzy", "Twirl", 160]]) { shot(n, c, t); shot(n + "tall", c, t, { size: [540, 960] }); shot(n + "near", c, n === "eyeswide" ? 104 : t, { view: { eye: [0, 3.1, 1.2], target: [0, 2.3, -2.2] }, modes: ["low"], size: [540, 540] }); }
  const fell = { eye: [-0.8, 2.9, 3.0], target: [-0.8, 1.7, -2.2] }; for (const [n, c, t] of [["face4", "Beaten", 20], ["face5", "Beaten", 60]]) shot(n, c, t, { view: fell, modes: ["low"] });
  return out;
});
const TICKS = { Idle: [0, 40, 66, 102], Glide: [0, 18, 36, 54], TurnL: [7, 14, 20, 27], Freeze: [14, 44, 54, 64], Twirl: [34, 47, 84, 150], Slide: [20, 42, 60, 80], Hurt: [2, 6, 14, 24], Healed: [18, 30, 42, 60], Stuck: [6, 34, 45, 82], Defeat: [30, 74, 104, 130], Beaten: [10, 42, 60, 86], Exit: [16, 34, 54, 70], Return: [26, 36, 42, 62] };
const clips = (calm) => job("clips", async ([ticks, calm]) => {
  const { T } = lib, s = new T.Scene(), out = {}, sun = new T.DirectionalLight(0xffefc6, 2.35), c = new T.PerspectiveCamera(36, 1, 0.1, 50); s.background = new T.Color(0x3a448f); sun.position.set(-3, 9, 7); s.add(sun, new T.HemisphereLight(0xfff7ee, 0x8c90bd, 1.28), new T.Mesh(new T.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new T.MeshLambertMaterial({ color: 0x4a55a4 }))); c.position.set(0, 4.6, 9.6); c.lookAt(0, 2.1, 0); renderer.setSize(300, 300, false);
  const k = await lib.createIceBoss(T, lib.GLTFLoader, { reducedMotion: calm }); s.add(k.root); for (const [n, list] of Object.entries(ticks)) list.forEach((t, i) => { k.clear(); k.place({ x: n === "Beaten" || (n === "Defeat" && i > 1) ? 0.9 : 0, y: 0, z: 0, yaw: Math.PI + 0.45 }); k.play(n, { tick: 0 }); k.view(c); k.sample(t); renderer.render(s, c); out[`${calm ? "calm" : "clip"}-${n}-${i}`] = renderer.domElement.toDataURL(); });
  return out;
}, [TICKS, calm]);
const heroes = () => job("heroes", async () => { // the clips of the two heroes, close
  const s = await lib.createStage(renderer), out = {}; renderer.setSize(300, 300, false); s.boss.root.visible = false; s.tree.visible = false; s.tick = 1000; s.draw({ mode: "low" }); await new Promise((r) => setTimeout(r, 300));
  for (const [i, who] of ["one", "two"].entries()) for (const [clip, list] of [["IceSlide", [0, 12, 24, 36]], ["IceSpun", [0, 8, 16, 24]], ["IceDizzy", [8, 18, 30, 44]]]) list.forEach((t, k) => { s.clear(); s.floor.freeze({ tick: 800, x: 0, z: 0 }); s.heroes[1 - i].at = { x: 0, z: 30, hidden: true }; s.heroes[i].at = { x: 0, z: 0, y: clip === "IceSpun" ? 0.45 : 0, look: Math.PI - 0.6, act: clip, from: 1000 - t }; if (clip === "IceDizzy") s.boss.daze({ tick: 1000 - t, x: 0, z: 0 }); s.draw({ eye: [0, 1.9, 3.7], target: [0, 1.0, 0] }); out[`hero-${who}-${clip}-${k}`] = renderer.domElement.toDataURL(); });
  return out;
});
const film = (from, to) => job("film", async ([from, to]) => { // each job plays the story from the start and draws only its part
  const stage = await lib.createStage(renderer), out = {}; renderer.setSize(480, 270, false); const next = lib.story(stage); next(); stage.draw(lib.FILM); await new Promise((r) => setTimeout(r, 400));
  for (let t = 1; t < to; t++) { next(); if (t >= from && t % 10 === 0) { stage.draw(lib.FILM); out["film-" + String(t).padStart(4, "0")] = renderer.domElement.toDataURL(); } } return out;
}, [from, to]);
await Promise.all([ideas(), scenes(), clips(false), clips(true)]); await Promise.all([heroes(), film(1, 400), film(400, 800), film(800, 1200)]);

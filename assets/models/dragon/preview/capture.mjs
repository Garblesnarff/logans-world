// Raw pictures for captures.py: node capture.mjs OUT_DIR. The jobs run at the same time.
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { open } from "./browser.mjs";
const out = resolve(process.argv[2]), save = (n, d) => writeFileSync(join(out, n + ".png"), Buffer.from(d.split(",")[1], "base64"));
const job = async (name, f, arg) => { const b = await open(), r = await b.page.evaluate(f, arg); for (const [n, d] of Object.entries(r)) save(n, d); if (b.problems.length) console.log(name, b.problems); await b.close(); };
const scenes = () => job("scenes", async () => {
  const stage = await lib.createStage(renderer), { dragon: d, mars: m } = stage, { POOL } = lib, out = {}, near = 5, z = 2.3 - near, mid = { x: 0, z };
  stage.tick = 1000; renderer.setSize(1280, 720, false); stage.draw({ mode: "low" }); await new Promise((r) => setTimeout(r, 400));
  const shot = (name, clip, t, { at = mid, yaw = 0, modes = ["low", "high"], size = [1280, 720], before, view, tree = lib.TREE } = {}) => { stage.boss.position.set(tree.x, 0, tree.z); d.clear(); m.clear(); d.place({ ...at, yaw: Math.PI + yaw }); d.play(clip, { tick: 1000 - t }); before?.(); renderer.setSize(...size, false); for (const mode of modes) { stage.draw(view ?? { mode }); out[`${name}-${mode}`] = renderer.domElement.toDataURL(); } };
  const beside = { x: -5, z: z - 0.4 }, narrow = { x: -1.55, z: z - 0.5 }, right = { x: 1.75, z }; // the tree stands next to him, so that both are in one picture
  shot("front", "Idle", 10, { tree: beside }); shot("side", "Idle", 10, { yaw: Math.PI / 2, tree: beside }); shot("behind", "Idle", 10, { yaw: Math.PI, tree: beside }); shot("tall", "Idle", 10, { size: [540, 960], tree: narrow, at: right }); shot("tallfire", "Breath", 50, { size: [540, 960], tree: narrow, at: right });
  for (const [n, c, t] of [["breath20", "Breath", 20], ["breath50", "Breath", 50], ["breath92", "Breath", 92], ["tail30", "Tail", 30], ["tail42", "Tail", 42], ["tail54", "Tail", 54]]) shot(n, c, t);
  shot("breathback", "Breath", 50, { yaw: Math.PI }); shot("tailback", "Tail", 30, { yaw: Math.PI });
  const pour = (age) => () => m.mix(0, { tick: m.pour({ tick: 1000 - age, from: { x: 8.1, y: 0.6, z: -2.8 }, to: { ...POOL, y: 0.2 }, ticks: 70 }) });
  shot("lava", "Idle", 10); shot("pouring", "Idle", 10, { before: pour(20) }); shot("mixing", "Idle", 10, { before: pour(62) }); for (const [n, c, t] of [["stuck", "Stuck", 35], ["puff", "Defeat", 92], ["beaten", "Beaten", 7]]) shot(n, c, t, { at: POOL, yaw: 0.2, before: () => { m.mix(0, { tick: 700 }); if (c !== "Stuck") { d.play("Stuck", { tick: 800 }); d.play(c, { tick: 1000 - t }); } } });
  shot("healing", "Idle", 20, { before: () => d.heal({ tick: 1000 - 32, from: stage.HEAL }) });
  return out;
});
const review = () => job("review", async () => { // issue #123. The same calls ran on the old kit for the pictures with BEFORE
  const out = {}, { POOL } = lib, stages = [await lib.createStage(renderer), await lib.createStage(renderer, { reducedMotion: true })]; renderer.setSize(960, 540, false); for (const s of stages) { s.tick = 1000; s.draw({ mode: "low" }); } await new Promise((r) => setTimeout(r, 600));
  const shot = (name, clip, t, { calm = 0, at = { x: 0, z: -2.7 }, yaw = 0, mode = "high", size = [960, 540], tree, heroes = lib.HEROES, before } = {}) => { const s = stages[calm], { dragon: d, mars: m } = s; d.clear(); m.clear(); d.place({ ...at, yaw: Math.PI + yaw }); if (before) before(d, m); d.play(clip, { tick: 1000 - t }); s.boss.position.set(tree?.x ?? lib.TREE.x, 0, tree?.z ?? lib.TREE.z); s.heroes.forEach((h, i) => Object.assign(h.at, heroes[i])); renderer.setSize(...size, false); s.draw({ mode }); out["review-" + name] = renderer.domElement.toDataURL(); };
  for (const t of [44, 50, 57, 63]) shot("tail" + t, "Tail", t, { calm: 1 });
  for (const t of [100, 115, 118, 127]) shot("fire" + t, "Breath", t);
  const held = (hurt) => (d, m) => { m.mix(0, { tick: 700 }); d.play("Stuck", { tick: 800 }); if (hurt) d.play("Hurt", { tick: 1000 - hurt }); };
  shot("goo1", "Stuck", 35, { at: POOL, yaw: 0.2, mode: "low", before: (d, m) => m.mix(0, { tick: 700 }) }); shot("goo2", "Hurt", 12, { at: POOL, yaw: 0.2, mode: "low", before: held() }); shot("goo3", "Defeat", 54, { at: POOL, yaw: 0.2, mode: "low", before: held(70) }); shot("goo4", "Defeat", 126, { at: POOL, yaw: 0.2, mode: "low", before: held(142) });
  for (const mode of ["low", "high"]) for (const t of [20, 50]) shot(`behind${t}-${mode}`, "Breath", t, { yaw: Math.PI, mode });
  return out;
});
export const TICKS = { Idle: [0, 35, 62, 110], Stomp: [0, 14, 28, 42], TurnL: [8, 16, 24, 32], Breath: [12, 50, 80, 133], Tail: [22, 42, 54, 80], Hurt: [2, 6, 14, 24], Healed: [18, 30, 42, 60], Stuck: [6, 34, 44, 82], Defeat: [10, 54, 90, 126], Beaten: [7, 14, 42, 51], Exit: [18, 28, 44, 60], Return: [20, 37, 42, 60] };
const clips = (calm) => job("clips", async ([ticks, calm]) => {
  const { T } = lib, s = new T.Scene(), out = {}, sun = new T.DirectionalLight(0xffefc6, 2.35), c = new T.PerspectiveCamera(34, 1, 0.1, 50); s.background = new T.Color(0xc98a66); sun.position.set(-3, 9, 7); s.add(sun, new T.HemisphereLight(0xfff7ee, 0x8c90bd, 1.28), new T.Mesh(new T.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new T.MeshLambertMaterial({ color: 0xb9583a }))); c.position.set(0, 4.6, 9.4); c.lookAt(0, 1.95, 0); renderer.setSize(300, 300, false);
  const k = await lib.createDragon(T, lib.GLTFLoader, { reducedMotion: calm }); s.add(k.root); for (const [n, list] of Object.entries(ticks)) list.forEach((t, i) => { k.clear(); k.place({ x: 0, y: 0, z: 0, yaw: Math.PI + 0.55 }); k.play(n, { tick: 0 }); k.view(c); k.sample(t); renderer.render(s, c); out[`${calm ? "calm" : "clip"}-${n}-${i}`] = renderer.domElement.toDataURL(); });
  return out;
}, [TICKS, calm]);
const colours = () => job("colours", async () => { // three skins for Logan to point at. Only A is in the model
  const stage = await lib.createStage(renderer), { dragon: d } = stage, out = {}, c = new lib.T.Color(), h = {}; renderer.setSize(640, 480, false); stage.heroes[1].at.hidden = true; stage.heroes[0].at = { x: 2.1, z: -2.6, look: Math.PI }; stage.tick = 1000; d.place({ x: 0, z: -3.6, yaw: Math.PI + 0.45 }); d.play("Idle", { tick: 914 }); const view = { eye: [-1.2, 3.5, 4.2], target: [0.35, 1.9, -3.6] }; stage.draw(view); await new Promise((r) => setTimeout(r, 300));
  const all = []; d.root.traverse((n) => { if (n.isMesh && !n.isInstancedMesh && n.geometry.attributes.color && !n.name.startsWith("Eyes")) all.push([n.geometry.attributes.color, n.geometry.attributes.color.clone()]); });
  for (const [name, hue, more] of [["a", null], ["b", 0.33, 0.95], ["c", 0.78, 1.05]]) { for (const [now, was] of all) { for (let i = 0; i < was.count; i++) { c.fromBufferAttribute(was, i); c.getHSL(h); if (hue !== null && h.h > 0.45 && h.h < 0.62 && h.s > 0.3) c.setHSL(hue, Math.min(1, h.s * more * 0.8), h.l); now.setXYZ(i, c.r, c.g, c.b); } now.needsUpdate = true; } stage.draw(view); out["colour-" + name] = renderer.domElement.toDataURL(); }
  return out;
});
const film = (from, to) => job("film", async ([from, to]) => { // each job plays the story from the start and draws only its part
  const stage = await lib.createStage(renderer), out = {}; renderer.setSize(512, 288, false); const next = lib.story(stage); next(); stage.draw(lib.FILM); await new Promise((r) => setTimeout(r, 400));
  for (let t = 1; t < to; t++) { next(); if (t >= from && t % 8 === 0) { stage.draw(lib.FILM); out["film-" + String(t).padStart(4, "0")] = renderer.domElement.toDataURL(); } } return out;
}, [from, to]);
if (process.argv[3] === "review") await review(); else await Promise.all([review(), scenes(), colours(), clips(false), clips(true), film(1, 340), film(340, 680), film(680, 1024)]);

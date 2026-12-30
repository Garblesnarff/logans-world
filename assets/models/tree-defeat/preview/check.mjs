// node check.mjs [--bench]. Parts run at the same time, each in its own process.
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { repo } from "../../../environments/first-room/preview/server.mjs";
import { open } from "./browser.mjs";

const here = fileURLToPath(new URL("..", import.meta.url)), PARTS = ["numbers", "picture", "reward", "production"], part = process.argv.includes("--part") ? process.argv[process.argv.indexOf("--part") + 1] : null;
const ok = (yes, text) => { console.log((yes ? "ok  " : "BAD ") + text); if (!yes) process.exitCode = 1; };
const glb = (file) => { const b = readFileSync(join(here, file)), n = b.readUInt32LE(12), doc = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n); const get = (i) => { const a = doc.accessors[i], v = doc.bufferViews[a.bufferView], w = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type], from = bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0), f = new Float32Array(bin.buffer.slice(from, from + a.count * w * 4)); return Array.from({ length: a.count }, (_, k) => [...f.subarray(k * w, k * w + w)]); }; return { doc, get }; };
if (!part) {
  const codes = await Promise.all([...PARTS, ...(process.argv.includes("--bench") ? ["bench"] : [])].map((name) => new Promise((done) => { const p = spawn(process.execPath, ["--no-warnings", fileURLToPath(import.meta.url), "--part", name]); let t = ""; p.stdout.on("data", (d) => (t += d)); p.stderr.on("data", (d) => (t += d)); p.on("close", (c) => { process.stdout.write(t); done(c); }); })));
  if (codes.some(Boolean)) process.exitCode = 1;
  console.log(process.exitCode ? "FAILED" : "all checks passed");
} else if (part === "numbers") {
  const { facts, planLeaves, rewardAt, drawDefeat } = await import("../acts.js"), poses = JSON.parse(readFileSync(join(here, "../tree/poses.json"))), body = glb("defeat.glb"), tree = glb("../tree/tree.glb");
  const names = tree.doc.nodes.map((n) => n.name), D = facts.acts.defeat;
  ok(facts.clipOwns.every((n) => names.includes(n)) && !facts.clipOwns.includes("Tree"), "all eight nodes that move are nodes of tree.glb. The Tree node is never moved");
  const pose = (clip, end) => { const c = body.doc.animations.find((a) => a.name === clip), out = {}; for (const ch of c.channels) { const rows = body.get(c.samplers[ch.sampler].output); (out[body.doc.nodes[ch.target.node].name] ??= {})[ch.target.path] = rows[end ? rows.length - 1 : 0]; } return out; };
  const far = (a, b, turns = true) => Math.max(...Object.keys(a).flatMap((n) => Object.keys(a[n]).map((p) => p === "rotation" ? 1 - Math.abs(a[n][p].reduce((s, v, i) => s + v * b[n][p][i], 0)) : Math.max(...a[n][p].map((v, i) => Math.abs(v - b[n][p][i]))))));
  const caster = Object.fromEntries(Object.entries(poses.caster).map(([n, q]) => [n, { rotation: q }])), only = (p) => Object.fromEntries(Object.keys(caster).map((n) => [n, { rotation: p[n].rotation }]));
  for (const c of ["", "Calm"]) {
    ok(far(only(pose("Defeat" + c)), caster) < 1e-4 && far(only(pose("Return" + c, true)), caster) < 1e-4, `Defeat${c} starts and Return${c} ends in the caster pose of the merged tree`);
    ok(Math.max(far(pose("Defeat" + c, true), pose("Rest" + c)), far(pose("Rest" + c, true), pose("Rest" + c)), far(pose("Leave" + c), pose("Rest" + c))) < 1e-3, `Defeat${c}, Rest${c} and Leave${c} join without a jump, and the rest loops`);
  }
  const speed = (clip) => { const c = body.doc.animations.find((a) => a.name === clip); let turn = 0, move = 0; for (const ch of c.channels) { if (body.doc.nodes[ch.target.node].name !== "Body") continue; const rows = body.get(c.samplers[ch.sampler].output); for (let i = 1; i < rows.length; i++) { if (ch.target.path === "rotation") turn = Math.max(turn, 2 * Math.acos(Math.min(1, Math.abs(rows[i].reduce((s, v, k) => s + v * rows[i - 1][k], 0)))) * 180 / Math.PI * 60); if (ch.target.path === "translation") move = Math.max(move, Math.hypot(...rows[i].map((v, k) => v - rows[i - 1][k])) * 60); } } return [Math.round(turn), +move.toFixed(1)]; };
  const calm = ["DefeatCalm", "RestCalm", "LeaveCalm", "ReturnCalm"].map(speed), wild = ["Defeat", "Leave", "Return"].map(speed);
  ok(calm.every(([t]) => t <= 20), `reduced motion: the trunk turns at most ${Math.max(...calm.map((c) => c[0]))} degrees a second, against ${Math.max(...wild.map((c) => c[0]))}`);
  ok(D.cues.defeatHit === 0 && D.cues.rewardOut < D.cues.rewardLanded && D.cues.rewardLanded < D.cues.rest && D.cues.rewardLanded - D.cues.rewardOut === facts.reward.flight, "cues " + JSON.stringify(D.cues));
  const foot = { x: 0, y: 1.5, z: -7 }, plan = planLeaves(7, foot, Math.PI, () => 1.5), from = { x: 0, y: 4.6, z: -7 }, to = { x: 2.3, y: 1.5, z: -5.7 }, land = rewardAt(facts.reward.flight, from, to, -1, to, false), out = rewardAt(0, from, to, -1, to, false);
  ok(JSON.stringify(plan) === JSON.stringify(planLeaves(7, foot, Math.PI, () => 1.5)) && JSON.stringify(plan) !== JSON.stringify(planLeaves(8, foot, Math.PI, () => 1.5)), "the same seed gives the same leaves");
  ok(Math.hypot(land.x - to.x, land.z - to.z) < 1e-9 && Math.hypot(out.x - from.x, out.z - from.z) < 1e-9, "the reward leaves the crown on rewardOut and is at the landing place on rewardLanded");
  { let top = 0, low = 0; for (const t of [150, 232]) drawDefeat((p, s, x, y, z) => { if (p === "Leaf" && s === "world") { low = Math.min(low, y - 1.5); top++; } }, { leaves: plan, foot, yaw: Math.PI }, t, false); ok(low >= 0 && top === 180, "no leaf goes below the ground"); }
  { const l = facts.reward.landing.position; ok(Math.hypot(l[0], l[2]) > 0.8 + 0.3 + 0.5, `the default landing place is ${Math.hypot(l[0], l[2]).toFixed(1)} m from the tree, outside the circle that blocks a hero`); }
  const code = ["tree-defeat.js", "acts.js"].map((f) => readFileSync(join(here, f), "utf8")).join("\n");
  ok(!/Date\.|performance\.|Math\.random|requestAnimationFrame|setTimeout|localStorage/.test(code), "the kit reads no clock and no random number");
  const files = readdirSync(join(here, "captures")).map((f) => [f, statSync(join(here, "captures", f)).size]), all = files.reduce((a, [, s]) => a + s, 0);
  ok(files.every(([, s]) => s < 600 * 1024) && all < 2 * 1024 * 1024, `captures: ${Math.round(all / 1024)} KB, none above 600 KB`);
} else if (part === "production") {
  const { build, preview } = await import(pathToFileURL(join(repo, "apps/web/node_modules/vite/dist/node/index.js")).href);
  const out = mkdtempSync(join(tmpdir(), "defeat-")), root = mkdtempSync(join(repo, "apps/web/.defeat-"));
  try {
    writeFileSync(join(root, "index.html"), '<link rel="icon" href="data:,"><script type="module" src="./main.js"></script>');
    writeFileSync(join(root, "main.js"), `import * as T from "three"; import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js"; import { createTreeDefeat } from ${JSON.stringify(join(here, "tree-defeat.js"))};
      const tree = (await new GLTFLoader().loadAsync(new URL(${JSON.stringify(join(here, "../tree/tree.glb"))}, import.meta.url).href)).scene, kit = await createTreeDefeat(T, GLTFLoader), r = new T.WebGLRenderer(), s = new T.Scene(), c = new T.PerspectiveCamera(50, 1, .1, 50); c.position.set(0, 2, -9); c.lookAt(0, 2, 0); s.add(kit.root, tree, new T.HemisphereLight(0xffffff, 0x888888, 3));
      kit.bind(tree); kit.defeat({ tick: 0 }); kit.view(c); kit.sample(230); r.render(s, c); document.title = "drawn " + r.info.render.triangles + " " + Object.keys(kit.read().shown).length;`);
    await build({ root, configFile: false, logLevel: "error", build: { outDir: out, emptyOutDir: true, target: "esnext" } });
    const files = readdirSync(join(out, "assets")).filter((f) => f.endsWith(".glb"));
    const server = await preview({ root, configFile: false, logLevel: "error", build: { outDir: out }, preview: { port: 0, host: "127.0.0.1" } });
    const b = await open(), page = await b.page.context().browser().newPage();
    await page.goto("http://127.0.0.1:" + server.httpServer.address().port); await page.waitForFunction(() => document.title.startsWith("drawn"), null, { timeout: 30000 });
    const title = await page.title(); ok(["defeat", "props", "pickaxe"].every((n) => files.some((f) => f.startsWith(n))) && +title.split(" ")[1] > 5000 && +title.split(" ")[2] >= 6, `a Vite production build emits ${files.join(", ")} and the built page draws (${title.split(" ")[1]} triangles)`);
    await b.close(); await server.close();
  } finally { rmSync(out, { recursive: true, force: true }); rmSync(root, { recursive: true, force: true }); }
} else {
  const b = await open(), ask = (f, a) => b.page.evaluate(f, a);
  if (part === "picture") {
    const r = await ask(async () => {
      window.stage = await lib.createStage(renderer); const { kit, boss } = stage, view = { mode: "low" }, out = {}; stage.tick = 0; stage.still = true; stage.draw(); await new Promise((r) => setTimeout(r, 400));
      const at = (t) => { stage.tick = t; return shot(view, [320, 180]); }, before = at(1000);
      kit.defeat({ tick: 1000 }); const ticks = [4, 60, 101, 130, 190, 240, 330], a = ticks.map((t) => at(1000 + t)), c = [...ticks].reverse().map((t) => at(1000 + t)).reverse(); out.order = a.every((x, i) => x === c[i]) && new Set(a).size === ticks.length;
      out.cost = {}; for (const t of [101, 152, 240]) { stage.tick = 1000 + t; const w = stage.draw(view); kit.root.visible = false; const n = renderer.info.render; const sample = kit.sample; kit.sample = () => {}; const o = stage.draw(view); kit.sample = sample; kit.root.visible = true; out.cost[t] = [w.calls - o.calls, w.triangles - o.triangles]; }
      kit.leave({ tick: 1300 }); at(1460); out.gone = !boss.visible; at(1300 + 60); out.wave = boss.visible;
      out.roles = {}; for (const role of ["caster", "healer"]) { kit.comeBack({ tick: 1500, role }); at(1500 + 40); const hidden = !boss.visible; stage.tick = 1500 + 138; const busy = kit.sample(stage.tick); const g = (n) => boss.getObjectByName(n), P = kit.facts.rest; let worst = 0; for (const n of kit.facts.clipOwns) worst = Math.max(worst, g(n).position.distanceTo(new lib.T.Vector3(...P[n])), Math.abs(g(n).scale.x - 1)); out.roles[role] = [hidden, busy, +worst.toFixed(5), +Math.abs(g("ArmL").quaternion.w).toFixed(3)]; }
      const hand = boss.getObjectByName("ArmL"), keep = hand.quaternion.clone(); hand.quaternion.set(0, 0, 0, 1); kit.sample(1700); out.back = hand.quaternion.w === 1 && boss.visible; hand.quaternion.copy(keep);
      kit.clear(); out.clear = at(1000) === before;
      out.bad = 0; for (const f of [() => kit.comeBack({ tick: 0, role: "king" }), () => kit.defeat({}), () => kit.pickup({ tick: 0, by: { x: 0, z: 0 } })]) try { f(); } catch { out.bad++; } kit.clear();
      const T = lib.T, gone = []; for (let i = 0; i < 4; i++) { const s = new T.Scene(), g = new T.Group(); g.add((await new lib.GLTFLoader().loadAsync(new URL("../../tree/tree.glb", lib.here).href)).scene); s.add(g); const r2 = window.r2 ??= new T.WebGLRenderer(), cam = new T.PerspectiveCamera(50, 1, 0.1, 50); cam.position.set(0, 2, -9); cam.lookAt(0, 2, 0); const k = await lib.createTreeDefeat(T, lib.GLTFLoader); s.add(k.root); k.bind(g); k.defeat({ tick: 0 }); for (const t of [50, 101, 160, 230]) { k.sample(t); r2.render(s, cam); } k.dispose(); g.traverse((n) => { n.geometry?.dispose(); n.material?.dispose(); }); r2.renderLists.dispose(); gone.push([r2.info.memory.geometries, r2.info.memory.textures]); } out.freed = gone;
      return out;
    });
    ok(r.order, "seven ticks give seven pictures, and the same pictures in the other order"); ok(r.clear, "clear() gives back the picture from before the first call, pixel for pixel");
    ok(r.gone && r.wave, "the tree is hidden after it is gone, and an earlier tick brings it back"); ok(r.back, "after the return the kit does not write the tree any more");
    ok(Object.values(r.roles).every(([h, busy, w]) => h && !busy && w < 1e-4) && r.roles.healer[3] === 1 && r.roles.caster[3] < 0.9, "the return ends exactly in the pose of the role " + JSON.stringify(r.roles)); ok(r.bad === 3, "a wrong role, a missing tick and a pickup without a reward are refused");
    ok(r.freed.every((g) => g[0] === 0 && g[1] === r.freed[0][1]), "four builds and teardowns leave " + JSON.stringify(r.freed) + " geometries and textures");
    ok(Object.values(r.cost).every(([c]) => c <= 16), "draw calls and triangles that the kit adds, by tick " + JSON.stringify(r.cost));
  } else if (part === "reward") {
    const r = await ask(async () => {
      window.stage = await lib.createStage(renderer); const { kit } = stage, gl = renderer.getContext(), size = [640, 360], out = {}; stage.draw(); await new Promise((r) => setTimeout(r, 400)); renderer.setSize(...size, false); stage.still = true;
      const pixels = () => { const p = new Uint8Array(size[0] * size[1] * 4); gl.readPixels(0, 0, ...size, gl.RGBA, gl.UNSIGNED_BYTE, p); return p; };
      const seen = (view) => { stage.draw(view); const a = pixels(); kit.root.visible = false; stage.draw(view); const b = pixels(); kit.root.visible = true; let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 48) n++; return n; };
      const light = (d, side) => { kit.clear(); const x = side ? -6 : -4.5, z = side ? 4 : 5, up = side || d < 9 ? 0 : 1.5; kit.reward({ tick: 0, from: { x: x + (side ? d : 0), y: 5, z: z - (side ? 0 : d) }, to: { x: x + (side ? d : 0), y: up, z: z - (side ? 0 : d) } }); stage.players = [{ x: x - 0.7, z }, { x: x + 0.7, z }]; stage.tick = 200; };
      for (const mode of ["low", "high"]) for (const side of [false, true]) { const row = {}; for (const d of [4, 6, 8, 9, 10, 11, 12, 15]) { light(d, side); row[d] = seen({ mode }); } out[mode + (side ? " beside" : " ahead")] = row; }
      { light(6, false); const c = {}; for (const mode of ["low", "high"]) { stage.draw({ mode }); c[mode] = +Math.hypot(stage.camera.position.x, stage.camera.position.y - 0.5, stage.camera.position.z + 1).toFixed(1); } out.eye = c; }
      kit.clear(); for (let i = 0; i < 9; i++) kit.reward({ tick: 0, from: { x: 0, y: 3, z: 0 }, to: { x: i - 4, y: 0, z: 2 } }); stage.tick = 100; kit.sample(100); out.pool = [kit.read().rewards, kit.read().shown.Reward];
      kit.clear(); const s = kit.reward({ tick: 0, from: { x: 0, y: 3, z: 0 }, to: { x: 0, y: 0, z: 2 } }); kit.pickup({ tick: 100, by: { x: 1, y: 0, z: 2 }, slot: s }); kit.sample(100 + 28); out.burst = kit.read().shown; kit.sample(148); out.after = Object.keys(kit.read().shown).length; return out;
    });
    console.log("    pixels of the light at 640 x 360, by metres from the heroes", JSON.stringify(Object.fromEntries(Object.entries(r).filter(([k]) => /low|high/.test(k)))));
    ok(r["low ahead"][15] > 400, "low camera: the light shows with the heroes 15 m away"); ok(r.eye.high >= 14 && r["high ahead"][6] > 400, `high camera: the light shows at ${r.eye.high} m from the camera, 6 m ahead of the heroes`);
    ok(r.pool[0] === 4 && r.pool[1] === 4, "nine rewards use the four places of the pool"); ok(r.burst.Spark >= 7 && r.after === 0, "the pickup bursts, and nothing stays on tick 48");
  } else { // bench
    const r = await ask(async () => { window.stage = await lib.createStage(renderer); const { kit } = stage, gl = renderer.getContext(), px = new Uint8Array(4), out = {}; renderer.setSize(640, 360, false); stage.draw(); await new Promise((r) => setTimeout(r, 400));
      const run = (n, f) => { const list = []; for (let k = 0; k < n; k++) { const t = performance.now(); f(k); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); list.push(performance.now() - t); } list.sort((a, b) => a - b); return { median: +list[n >> 1].toFixed(1), p95: +list[Math.floor(n * 0.95)].toFixed(1) }; };
      run(10, () => stage.draw({ mode: "low" })); out.without = run(50, (k) => { stage.tick = k; stage.draw({ mode: "low" }); }); kit.defeat({ tick: 0 }); stage.tick = 101; run(10, () => stage.draw({ mode: "low" })); out.with = run(50, (k) => { stage.tick = 97 + k * 2; stage.draw({ mode: "low" }); }); out.sampleOnly = run(300, (k) => kit.sample(k)); return out; });
    console.log("    ms per frame, SwiftShader, 640 x 360", JSON.stringify(r)); writeFileSync(join(here, "captures/bench.json"), JSON.stringify({ renderer: "SwiftShader", size: [640, 360], ms: r }, null, 1) + "\n");
  }
  ok(!b.problems.length, part + ": no console error, warning or failed request" + (b.problems.length ? " " + b.problems.slice(0, 3) : "")); await b.close();
}

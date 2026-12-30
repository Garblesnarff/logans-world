// The one verify command: node assets/environments/first-room/preview/check.mjs [--python PATH] [--bench]
// The parts run side by side. --part NAME runs one of them. The speed test runs alone at the end.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { open } from "./browser.mjs";
import { repo } from "./server.mjs";
import * as R from "../room.js";
import { STEPS, WALK, foot } from "../../blue-entrance/gate.js";

const here = fileURLToPath(new URL("..", import.meta.url)), arg = (n) => { const i = process.argv.indexOf(n); return i < 0 ? null : process.argv[i + 1] ?? true; };
const pass = (t) => console.log("ok  " + t);
const PARTS = ["numbers", ...(arg("--python") ? ["rebuild"] : []), "production", "visible", "room"], part = arg("--part");
if (!part) {
  const run = (name) => new Promise((done) => {
    const p = spawn(process.execPath, ["--no-warnings", fileURLToPath(import.meta.url), ...process.argv.slice(2), "--part", name]); let text = "";
    p.stdout.on("data", (d) => (text += d)); p.stderr.on("data", (d) => (text += d)); p.on("close", (code) => { console.log(text.trimEnd()); done(code); });
  });
  const codes = await Promise.all(PARTS.map(run));
  if (process.argv.includes("--bench")) codes.push(await run("bench"));
  console.log(codes.every((c) => c === 0) ? "all checks passed" : "CHECKS FAILED");
  process.exit(codes.every((c) => c === 0) ? 0 : 1);
}
const facts = JSON.parse(readFileSync(here + "first-room.json")), L = R.layout;

if (part === "numbers") {
// --- Numbers --------------------------------------------------------------------------
{ const { meshes, ...rest } = facts; assert.deepEqual(rest, L); pass("first-room.json and layout.js hold the same numbers"); }
{ // the join with the blue entrance
  assert.deepEqual(L.join.position, [0, WALK.low, WALK.ramp[1]]);
  assert.equal(L.stairs.count, STEPS.count); assert.equal(L.stairs.rise, STEPS.rise); assert.equal(L.stairs.depth, STEPS.depth);
  for (let j = 0; j < STEPS.count; j++) { const z = L.stairs.depth * (j + 0.5); assert.ok(Math.abs(L.stairs.rise * (j + 0.5) - (foot(z + WALK.ramp[1]) - WALK.low)) < 1e-9); }
  assert.ok(Math.abs(foot(WALK.ramp[1] - 0.3) - WALK.low) < 1e-9);
  pass("the 18 steps and the landing are at the heights of the blue entrance");
}
for (const [name, m] of Object.entries(facts.meshes)) if (/^(floor|road)/.test(name)) assert.ok(m.max[1] <= 0.02, name);
pass("floor and road are flat: nothing stands more than 2 cm above y 0");
{
  const items = R.plan(1), names = new Set(Object.keys(facts.meshes));
  for (const i of items) assert.ok(names.has(i.mesh), i.mesh);
  assert.deepEqual(R.plan(7), R.plan(7)); assert.notDeepEqual(R.plan(7), R.plan(8));
  for (const s of [1, 2, 3, 99]) { const p = R.plan(s); for (const re of [/^floor-[a-d]$/, /^floor-half/, /^wall-[abc]$/, /^wall-slope/]) assert.ok(new Set(p.filter((i) => re.test(i.mesh)).map((i) => i.mesh)).size >= 3, s + " " + re); }
  // The floor has no hole: every point inside the walls lies on a cell.
  let on = 0;
  for (let x = -4.95; x < 5; x += 0.1) for (let z = -9.95; z < 0; z += 0.1) if (R.wallDistance(x, z) > 0.02) {
    on++;
    assert.ok(L.floor.cells.some(([cx, cz, half]) => { const u = x - cx, w = z - cz; if (Math.abs(u) > 0.5 || Math.abs(w) > 0.5) return false; if (half === null) return true; const [sx, sz] = [[-1, -1], [1, -1], [1, 1], [-1, 1]][half]; return u * sx + w * sz <= 1e-6; }), `${x} ${z}`);
  }
  pass(`${items.length} pieces from ${names.size} meshes, same seed same room, at least 3 variants of each floor and wall piece in view; ${on} floor points without a hole`);
}
{ // where feet can go
  const r = R.random(5), states = ["intact", "collapsed", "intact", "collapsed"];
  for (let i = 0; i < 40000; i++) {
    const p = R.constrain({ x: (r() - 0.5) * 16, z: 2 - r() * 15 }, states);
    assert.ok(p.z <= 0 && R.wallDistance(p.x, p.z) >= 0.36, JSON.stringify(p));
    L.pillars.forEach((o, k) => assert.ok(Math.hypot(p.x - o.x, p.z - o.z) > (k % 2 ? o.rubbleStop : o.stop) - 0.02));
  }
  // Every free place can be reached: flood fill with steps of 10 cm, all pillars standing and all pillars down.
  for (const s of [["intact", "intact", "intact", "intact"], ["collapsed", "collapsed", "collapsed", "collapsed"]]) {
    const free = new Set(), key = (i, j) => i + "," + j;
    for (let i = -50; i <= 50; i++) for (let j = -100; j <= 0; j++) { const p = R.constrain({ x: i / 10, z: j / 10 }, s); if (Math.hypot(p.x - i / 10, p.z - j / 10) < 1e-6) free.add(key(i, j)); }
    const seen = new Set([key(0, -5)]), todo = [[0, -5]];
    while (todo.length) { const [i, j] = todo.pop(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = key(i + a, j + b); if (free.has(k) && !seen.has(k)) { seen.add(k); todo.push([i + a, j + b]); } } }
    assert.equal(seen.size, free.size);
  }
  pass("nobody gets stuck: 40,000 random places end on the floor, and every free place can be reached");
}
{ // movement in numbers
  let last = R.doorAt("open", 0);
  for (let t = 1; t <= R.doorTime.open; t++) { const d = R.doorAt("open", t); assert.ok(d.drop >= last.drop && d.sink >= last.sink && d.drop - last.drop < 0.06); last = d; }
  assert.equal(last.drop, L.door.height); assert.equal(last.sink, R.doorAt("open", 999).sink);
  for (let t = 0; t < 300; t++) { const d = R.doorAt("open", t, true); assert.ok(d.drop === 0 && d.sink === 0 && d.shake === 0); }
  assert.equal(R.crownAt(5, true), null);
  pass("the door only goes back and down, ends level with the floor, and does not move at all with reduced motion");
}
assert.doesNotMatch(readFileSync(here + "first-room.js", "utf8") + readFileSync(here + "room.js", "utf8"), /Date\.now|performance\.now|Math\.random|requestAnimationFrame|setTimeout/);
pass("the kit reads no clock and no random number");
}
// --- Same input, same files ---------------------------------------------------------------
if (part === "rebuild") {
  const out = mkdtempSync(join(tmpdir(), "first-room-build-"));
  const run = spawnSync(arg("--python"), [here + "source/build.py", "--out", out], { encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  for (const f of ["first-room.glb", "first-room.json", "layout.js"]) assert.ok(readFileSync(join(out, f)).equals(readFileSync(here + f)), f);
  rmSync(out, { recursive: true });
  pass("a fresh build gives identical files");
}

// --- Production build ------------------------------------------------------------------------
if (part === "production") {
  const dir = mkdtempSync(join(tmpdir(), "first-room-app-"));
  writeFileSync(join(dir, "index.html"), '<!doctype html><script type="module" src="./main.js"></script>');
  writeFileSync(join(dir, "main.js"), `import * as T from "three"; import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js"; import { createFirstRoom } from ${JSON.stringify(here + "first-room.js")};
createFirstRoom(T, GLTFLoader).then((r) => { const s = new T.Scene(); s.add(r.root); r.sample(1); const g = new T.WebGLRenderer(); g.setSize(320, 180); const c = new T.PerspectiveCamera(50, 16 / 9, .1, 100); c.position.set(0, 6, 8); c.lookAt(0, 0, -5); g.render(s, c); window.done = g.info.render.triangles; }, (e) => { window.done = String(e); });`);
  const { build, preview } = await import(pathToFileURL(join(repo, "apps/web/node_modules/vite/dist/node/index.js")).href), three = join(repo, "apps/web/node_modules/three");
  const config = { root: dir, configFile: false, logLevel: "error", resolve: { alias: { three } }, build: { outDir: join(dir, "dist") } };
  await build(config);
  const made = readdirSync(join(dir, "dist/assets")), glb = made.filter((f) => f.endsWith(".glb"));
  assert.ok(glb.some((f) => /^first-room-/.test(f)), made.join());
  const site = await preview({ ...config, preview: { host: "127.0.0.1", port: 0 } }), b = await open();
  const tab = await b.page.context().browser().newPage(), bad = [];
  tab.on("response", (r) => { if (r.status() >= 400 && !r.url().endsWith("favicon.ico")) bad.push(r.url()); });
  await tab.goto("http://127.0.0.1:" + site.httpServer.address().port);
  await tab.waitForFunction("window.done");
  const done = await tab.evaluate("window.done");
  assert.ok(done > 50000, "built page: " + done); assert.deepEqual(bad, []);
  await b.close(); await new Promise((r) => site.httpServer.close(r)); rmSync(dir, { recursive: true });
  pass(`a Vite production build emits ${glb.join(", ")} and the built page draws the room (${done} triangles)`);
}

if (!["visible", "room", "bench"].includes(part)) process.exit(0);
// --- In the browser ----------------------------------------------------------------------------
const b = await open();
await b.page.evaluate(async () => { window.stage = await lib.createStage(renderer); });
if (part === "visible") { // both heroes stay visible everywhere: real models, one drawing pass, so stone can hide them
  const out = await b.page.evaluate(async () => {
    const { T, R } = lib, gl = renderer.getContext(), result = {};
    const flat = [0, 1].map((i) => new T.MeshBasicMaterial({ color: i ? 0x00ff00 : 0xff0000, toneMapped: false, fog: false }));
    const size = [320, 180], px = new Uint8Array(size[0] * size[1] * 4);
    renderer.setSize(...size, false);
    stage.actors.forEach((a, i) => a.g.traverse((n) => { if (n.isMesh) n.userData.was = n.material, (n.parent === a.g ? (n.visible = false) : (n.material = flat[i])); }));
    const count = () => { gl.readPixels(0, 0, ...size, gl.RGBA, gl.UNSIGNED_BYTE, px); const n = [0, 0]; for (let i = 0; i < px.length; i += 4) { if (px[i] > 250 && px[i + 1] < 5 && px[i + 2] < 5) n[0]++; if (px[i] < 5 && px[i + 1] > 250 && px[i + 2] < 5) n[1]++; } return n; };
    const spots = [], states = ["intact", "intact", "intact", "intact"];
    for (let x = -4.6; x <= 4.6; x += 0.575) for (let z = -9.6; z <= -0.1; z += 0.59) { const p = R.constrain({ x, z }, states); if (!spots.some((s) => Math.hypot(s.x - p.x, s.z - p.z) < 0.3)) spots.push(p); }
    const far = (p) => spots.reduce((a, s) => (Math.abs(Math.hypot(s.x - p.x, s.z - p.z) - 2.5) < Math.abs(Math.hypot(a.x - p.x, a.z - p.z) - 2.5) ? s : a));
    for (const mode of ["low", "high"]) for (const pillars of ["intact", "collapsed"]) {
      const seen = [];
      for (let i = 0; i < 4; i++) stage.dress(i, pillars);
      for (const p of spots) {
        const q = far(p);
        stage.reset([p, q]);
        stage.draw({ mode, one: true }); const with_ = count();
        stage.room.root.visible = false; for (const c of stage.cubes) c.mesh.visible = false;
        stage.draw({ mode, one: true }); const free = count();
        stage.room.root.visible = true; stage.cubes.forEach((c, i) => { c.mesh.visible = i > 3 || pillars !== "collapsed"; });
        for (const i of [0, 1]) seen.push([free[i] ? with_[i] / free[i] : -1, i ? q : p, i + 1]);
      }
      seen.sort((a, b) => a[0] - b[0]);
      result[mode + " " + pillars] = { places: seen.length, worst: seen[0], tenth: seen[Math.floor(seen.length / 10)][0], median: seen[seen.length >> 1][0] };
    }
    stage.actors.forEach((a) => a.g.traverse((n) => { if (n.isMesh) n.material = n.userData.was, n.visible = true; }));
    for (let i = 0; i < 4; i++) stage.dress(i, "intact");
    flat.forEach((m) => m.dispose());
    return result;
  });
  for (const [k, r] of Object.entries(out)) { console.log("    " + k, JSON.stringify(r)); assert.ok(r.worst[0] >= 0.4, "a hero is hidden: " + k + JSON.stringify(r.worst)); }
  pass("both real heroes stay visible at every place on the floor, in both game cameras, with pillars up and down");
}
if (part === "room") {
{ // the cubes: exposed, where coreMatrix says, removable
  const out = await b.page.evaluate(() => {
    const { T } = lib, m = new T.Matrix4(), v = new T.Vector3(), box = new T.Box3(), half = 0.256, hits = [];
    const body = stage.room.root.getObjectByName("RoomStone"), mat = new T.Matrix4(), tri = new T.Triangle(), g = body.geometry, at = g.attributes.position, ix = g.index;
    const cores = [0, 1, 2, 3].map((i) => stage.room.coreMatrix(i)).concat([0, 1].map((i) => stage.room.seamMatrix(i))).map((k) => new T.Vector3().setFromMatrixPosition(k));
    const boxes = cores.map((c) => new T.Box3(c.clone().subScalar(half - 0.0005), c.clone().addScalar(half - 0.0005)));
    let n = 0;
    for (let id = 0; id < body.instanceCount; id++) {
      if (!body.getVisibleAt(id)) continue;
      const range = body.getGeometryRangeAt(body.getGeometryIdAt(id)); body.getMatrixAt(id, mat);
      body.getBoundingBoxAt(body.getGeometryIdAt(id), box).applyMatrix4(mat);
      const near = boxes.map((b, i) => [b, i]).filter(([b]) => b.intersectsBox(box));
      if (!near.length) continue;
      for (let i = range.start; i < range.start + range.count; i += 3) {
        for (const [k, p] of [["a", 0], ["b", 1], ["c", 2]]) tri[k].fromBufferAttribute(at, ix.getX(i + p)).applyMatrix4(mat);
        n++;
        for (const [b, i2] of near) if (b.intersectsTriangle(tri)) hits.push(i2);
      }
    }
    return { cores: cores.map((c) => c.toArray().map((x) => +x.toFixed(3))), n, hits: [...new Set(hits)], count: hits.length };
  });
  assert.deepEqual(out.cores, [...L.pillars.map((p) => p.core), ...L.seam.cores]);
  assert.equal(out.count, 0, JSON.stringify(out));
  pass(`all six cubes stand clear: 0 of ${out.n} nearby triangles touch them`);
}
{ // states, bursts, clear and determinism
  const out = await b.page.evaluate(() => {
    const { room } = stage, r = {}, shot = (t) => { stage.tick = t; return window.shot({ mode: "low" }); };
    stage.reset(); const start = shot(400);
    room.pillar(1, "damaged", { tick: 400 }); room.pillar(2, "collapsed", { tick: 400 }); room.door("open", { tick: 400 });
    room.burst(0, { tick: 400, pointMm: { x: 200, y: 300, z: 511 }, seed: 3 }); room.burst("ore-1", { tick: 400, pointMm: { x: 200, y: 300, z: 511 }, seed: 4 });
    const a = shot(412); r.chips = room.activeChips; const mid = shot(470); shot(500); r.same = shot(412) !== start && shot(470) === mid;
    shot(400 + 17 + 6 + 180); r.after = room.activeChips; r.read = room.read();
    room.pillar(0, "collapsed", { tick: 700 }); shot(705); room.clear(); r.cleared = room.activeChips;
    for (let i = 0; i < 4; i++) room.pillar(i, "intact"); room.door("hidden"); r.home = shot(400) === start;
    for (const f of [() => room.pillar(9, "intact"), () => room.pillar(0, "gone"), () => room.door("ajar"), () => room.burst(0, {}), () => room.seamMatrix(2)]) { try { f(); r.bad = String(f); } catch (e) { if (!(e instanceof RangeError)) r.bad = String(e); } }
    return r;
  });
  assert.ok(out.chips > 50 && out.after === 0 && out.cleared === 0 && out.same && out.home && !out.bad, JSON.stringify(out));
  assert.deepEqual(out.read.pillars.map((p) => p.state), ["intact", "damaged", "collapsed", "intact"]);
  pass(`states change in any order, ${out.chips} chips fly and clear, the same tick gives the same picture, and the room goes back to its first picture`);
}
{ // cost
  const cost = await b.page.evaluate(() => { const o = {}; renderer.setSize(640, 360, false); for (const mode of ["low", "high"]) { stage.tick = 10; stage.reset(); stage.draw({ mode }); o[mode] = stage.draw({ mode }); stage.room.door("open", { tick: -60 }); o[mode + ", shadow redraw"] = stage.draw({ mode }); stage.room.door("hidden"); stage.draw({ mode }); } return o; });
  for (const [k, c] of Object.entries(cost)) console.log("    " + k, JSON.stringify(c));
  assert.ok(cost.low.calls <= 20 && cost.high.calls <= 20);
  pass("draw calls stay under 20 for the room with its 6 cubes. The heroes come on top");
}
{ // teardown
  const out = await b.page.evaluate(async () => {
    stage.dispose(); const list = [];
    for (let i = 0; i < 5; i++) { const s = await lib.createStage(renderer, { seed: i, reducedMotion: i % 2 === 1, detail: i === 2 ? "low" : "full" }); s.room.door("open"); s.draw({ mode: "low" }); const up = { ...renderer.info.memory }; s.room.dispose(); s.dispose(); list.push([up.geometries, up.textures, renderer.info.memory.geometries, renderer.info.memory.textures]); }
    return list;
  });
  console.log("    [geometries, textures while up, after]", JSON.stringify(out));
  for (const o of out) assert.ok(o[2] === out[0][2] && o[3] === out[0][3], JSON.stringify(out));
  assert.equal(out[0][2], 0);
  pass("five builds and teardowns leave no geometry behind, and the texture count does not grow");
}
}
assert.deepEqual(b.problems, []);
if (part === "room") pass("no console error, warning or failed request");
if (part === "bench") {
  const out = await b.page.evaluate(async () => {
    const run = {}, gl = renderer.getContext(), px = new Uint8Array(4), modes = { empty: { empty: true }, full: {}, low: { detail: "low" } }, stages = {}, times = {};
    renderer.setSize(640, 360, false);
    for (const [k, o] of Object.entries(modes)) { stages[k] = await lib.createStage(renderer, o); times[k] = []; }
    for (let i = 0; i < 66; i++) for (const k in stages) { // in turns, so a slow moment of the machine hits all of them
      const s = stages[k], a = i / 66 * 6.28; s.tick = i * 4; s.reset([{ x: Math.sin(a) * 2 - 0.6, z: -5 + Math.cos(a) * 3 }, { x: Math.sin(a) * 2 + 0.6, z: -5 + Math.cos(a) * 3 }]);
      const t = performance.now(); s.draw({ mode: i % 2 ? "low" : "high" }); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (i > 5) times[k].push(performance.now() - t);
    }
    for (const k in times) { times[k].sort((a, b) => a - b); run[k] = { median: +times[k][30].toFixed(1), p95: +times[k][57].toFixed(1) }; stages[k].dispose(); }
    return run;
  });
  console.log("    ms per frame, SwiftShader, 640 x 360, 60 frames each", JSON.stringify(out));
  writeFileSync(here + "captures/bench.json", JSON.stringify({ renderer: "SwiftShader", size: [640, 360], frames: 60, ms: out }, null, 1) + "\n");
}
await b.close();
if (part === "room") { let total = 0; for (const f of readdirSync(here + "captures")) { const n = statSync(here + "captures/" + f).size; total += n; if (/moving/.test(f)) assert.ok(n <= 600 * 1024, f); } assert.ok(total <= 2 * 1024 * 1024, total); pass(`captures: ${(total / 1024).toFixed(0)} KB`); }

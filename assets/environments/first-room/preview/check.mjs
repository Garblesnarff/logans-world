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
const PARTS = ["numbers", "portals", ...(arg("--python") ? ["rebuild"] : []), "production", "visible", "room", "join"], part = arg("--part");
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
  for (const [i, o] of L.pillars.entries()) for (const q of L.pillars.slice(i + 1)) assert.ok(Math.hypot(o.x - q.x, o.z - q.z) >= 2, `pillars ${o.id} and ${q.id} are too near: a hero walks through the rubble`);
  for (const o of L.pillars) { const side = Math.min(...[0, Math.PI].map((a) => R.wallDistance(o.x + Math.cos(a) * o.rubbleStop, o.z))) - L.walk.margin; assert.ok(side >= 0.2, `pillar ${o.id}: only ${side.toFixed(2)} m to pass beside the rubble`); }
  for (const o of L.pillars) for (let a = 0; a < 48; a++) { const p = { x: o.x + Math.cos(a / 24 * Math.PI) * (o.rubbleStop + 0.01), z: o.z + Math.sin(a / 24 * Math.PI) * (o.rubbleStop + 0.01) }; assert.ok(R.wallDistance(p.x, p.z) >= L.walk.margin, "a hero cannot walk round fallen pillar " + o.id); }
  pass("nobody gets stuck: 40,000 random places end on the floor, and every free place can be reached");
}
{ // movement in numbers
  let last = R.doorAt("open", 0);
  for (let t = 1; t <= R.doorTime.open; t++) { const d = R.doorAt("open", t); assert.ok(d.drop >= last.drop && d.sink >= last.sink && d.drop - last.drop < 0.06); last = d; }
  assert.equal(last.drop, L.door.height); assert.equal(last.sink, R.doorAt("open", 999).sink);
  for (let t = 0; t < 300; t++) { const d = R.doorAt("open", t, true); assert.ok(d.drop === 0 && d.sink === 0 && d.shake === 0); }
  for (const n of ["foot-", "foot-cracked-"]) for (const k of "abc") assert.ok(facts.meshes[n + k].max[1] <= L.pillar.seat, n + k);
  for (const k of "abc") { const h = facts.meshes["rubble-" + k].max[1]; assert.ok(Math.abs(h - 1) < 1e-4, "rubble " + h); }
  assert.equal(L.pillar.coverHeight, JSON.parse(readFileSync(join(repo, "packages/content/data/mining.json"), "utf8")).pillarCoverHeightMetres, "the height of the rule");
  pass(`a pillar ends at ${L.pillar.seat} m, the underside of its cube: five faces are free. Rubble is ${L.pillar.coverHeight} m high, the height of the rule`);
  for (const age of [-1e9, -5, 0]) { const c = R.collapseAt(age); assert.equal(c.foot.tilt, 0); assert.equal(c.foot.drop, 0); }
  assert.equal(R.collapseAt(5, true).foot, null); assert.equal(R.collapseAt(R.fall.land).foot, null); assert.equal(R.collapseAt(99).cover.drop, 0);
  { const d = R.doorAt("hidden", 50); assert.ok(d.glow === 0 && d.ghost === 0 && d.sink === 0); }
  for (let t = 0; t < 4; t++) assert.ok(new Set(Object.keys(facts.meshes).filter((n) => new RegExp(`^course-${t}`).test(n))).size === 3);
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
  for (const f of ["first-room.glb", "first-room.json", "layout.js", "portals.glb", "arrival.glb", "portal-art.png"]) assert.ok(readFileSync(join(out, f)).equals(readFileSync(here + f)), f);
  rmSync(out, { recursive: true });
  pass("a fresh build gives identical files");
}

// --- Production build ------------------------------------------------------------------------
if (part === "portals") {
  const { portalAt } = await import("../portals.js"), list = L.portals.list, C = L.portals.cues, all = ["intact", "collapsed"], S = Math.hypot, clear = [];
  const raw = readFileSync(here + "portals.glb"), size = raw.readUInt32LE(12), doc = JSON.parse(raw.subarray(20, 20 + size)), bin = raw.subarray(28 + size);
  const frameOf = (p) => { const a = doc.accessors[doc.meshes.find((m) => m.name === "portal-" + p.id).primitives[0].attributes.POSITION], o = doc.bufferViews[a.bufferView].byteOffset ?? 0, c = Math.cos(p.yaw), s = Math.sin(p.yaw); return Array.from({ length: a.count }, (_, i) => { const [x, y, z] = [0, 4, 8].map((k) => bin.readFloatLE(o + i * 12 + k)), out = z + L.portals.gate.out; return [p.x + c * x + s * out, y, p.z - s * x + c * out]; }); };
  for (const p of list) {
    assert.ok(Math.abs(R.wallDistance(p.x, p.z)) < 1e-6, p.id + " is in the wall");
    assert.ok(R.wallDistance(p.go.x, p.go.z) < 0, "go");
    for (const s of p.stand) for (const st of all) { const c = R.constrain(s, L.pillars.map(() => st)); assert.ok(S(c.x - s.x, c.z - s.z) < 1e-6, p.id + " stand " + st + JSON.stringify(c)); assert.ok(S(s.x - p.mat.x, s.z - p.mat.z) + 0.38 < p.mat.r); }
    for (const o of L.pillars) assert.ok(S(o.x - p.mat.x, o.z - p.mat.z) > p.mat.r + 0.5, "a pillar stands on the mat of " + p.id);
    assert.ok(p.solid.every((o) => S(p.x - o.x, p.z - o.z) - o.stop > 0.42), "both heroes fit between the feet of " + p.id);
    { // the real corners of the frame: clear of the door and of the gold, and inside the published feet
      const v = frameOf(p); let door = 9, gold = 9;
      for (const [x, y, z] of v) {
        if (Math.abs(x + 5) < 1.5 && y < L.door.height) door = Math.min(door, Math.abs(z - L.door.z) - L.door.width / 2);
        if (z > -10.3) gold = Math.min(gold, Math.abs(x + 1) - 1.024);
        if (y < 1.6 && R.wallDistance(x, z) > 0) assert.ok(p.solid.some((o) => S(x - o.x, z - o.z) <= o.stop - 0.05), p.id + " solid " + [x, y, z]);
      }
      assert.ok(door > 0 && gold > 0, `${p.id} covers the door or the gold: ${door} ${gold}`); clear.push(p.id, +door.toFixed(2), +gold.toFixed(2));
    }
    for (const o of list) if (o !== p) assert.ok(S(o.mat.x - p.mat.x, o.mat.z - p.mat.z) > p.mat.r * 2 - 0.02, "mats meet " + o.id + p.id + S(o.mat.x - p.mat.x, o.mat.z - p.mat.z));
  }
  for (const reduced of [false, true]) for (const a of L.portals.states) for (const b of L.portals.states) {
    const start = portalAt(b, 0, a, reduced), before = portalAt(a, 1e6, a, reduced); for (const k of ["awake", "chosen", "beaten"]) assert.ok(Math.abs(start[k] - before[k]) < 1e-9, a + b + k);
    assert.deepEqual(portalAt(b, 1e6, a, reduced), portalAt(b, 1e6, "asleep", reduced));
  }
  assert.equal(portalAt("awake", C.wake.lit).awake, 1); assert.equal(portalAt("chosen", C.choose.ring, "awake").chosen, 1); assert.equal(portalAt("entering", C.enter.first).first, 1); assert.equal(portalAt("entering", C.enter.second).second, 1); assert.equal(portalAt("entering", C.enter.white).white, 1); assert.equal(portalAt("beaten", C.beat.star, "awake").beaten, 1);
  assert.doesNotMatch(readFileSync(here + "portals.js", "utf8"), /Date\.now|performance\.now|Math\.random|requestAnimationFrame|setTimeout/);
  console.log("    metres from each frame to the door and to the gold (9: not near)", clear.join(" "));
  pass("three portals in the wall, clear of the door and the gold; both heroes fit on each mat with all pillars up or down; each cue comes at its published tick");
}
if (part === "production") {
  const dir = mkdtempSync(join(tmpdir(), "first-room-app-"));
  writeFileSync(join(dir, "index.html"), '<!doctype html><script type="module" src="./main.js"></script>');
  writeFileSync(join(dir, "main.js"), `import * as T from "three"; import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js"; import { createFirstRoom } from ${JSON.stringify(here + "first-room.js")};
createFirstRoom(T, GLTFLoader).then((r) => { const s = new T.Scene(); s.add(r.root); r.sample(1); const g = new T.WebGLRenderer(); g.setSize(320, 180); const c = new T.PerspectiveCamera(50, 16 / 9, .1, 100); c.position.set(0, 6, 8); c.lookAt(0, 0, -5); g.render(s, c); window.done = g.info.render.triangles; }, (e) => { window.done = String(e); });`);
  const { build, preview } = await import(pathToFileURL(join(repo, "apps/web/node_modules/vite/dist/node/index.js")).href), three = join(repo, "apps/web/node_modules/three");
  const config = { root: dir, configFile: false, logLevel: "error", resolve: { alias: { three } }, build: { outDir: join(dir, "dist") } };
  await build(config);
  const made = readdirSync(join(dir, "dist/assets")), glb = made.filter((f) => f.endsWith(".glb"));
  assert.ok(glb.some((f) => /^first-room-/.test(f)) && glb.some((f) => /^portals-/.test(f)), made.join()); // the picture of the portals is small: Vite writes it into the script
  assert.ok(made.some((f) => /^portal-art-.*png$/.test(f)) || made.some((f) => f.endsWith(".js") && readFileSync(join(dir, "dist/assets", f), "utf8").includes("data:image/png;base64")), "portal-art");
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

if (!["portals", "visible", "room", "join", "bench"].includes(part)) process.exit(0);
// --- In the browser ----------------------------------------------------------------------------
const b = await open();
await b.page.evaluate(async () => { window.stage = await lib.createStage(renderer); });
if (part === "portals") {
  const out = await b.page.evaluate(async (far) => {
    const { T, R } = lib, gl = renderer.getContext(), G = R.layout.portals, ids = G.list.map((p) => p.id), r = { seen: {}, apart: {}, still: {} }, foot = [{ x: -0.8, z: -1.0 }, { x: 0.8, z: -0.9 }];
    const grab = (view, size) => { renderer.setSize(...size, false); stage.draw(view); const px = new Uint8Array(size[0] * size[1] * 4); gl.readPixels(0, 0, ...size, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; };
    /** Points of the opening of a portal on the screen. */
    const points = (p, size) => { const list = [], v = new T.Vector3(); for (let i = -7; i <= 7; i++) for (let j = 1; j <= 21; j++) { const x = i * 0.1, y = j * 0.1; if (y > 1.5 && Math.hypot(x, y - 1.5) > 0.7) continue; v.set(p.x + Math.cos(p.yaw) * x + Math.sin(p.yaw) * 0.2, y, p.z - Math.sin(p.yaw) * x + Math.cos(p.yaw) * 0.2).project(stage.camera); list.push([Math.floor((v.x + 1) / 2 * size[0]), Math.floor((v.y + 1) / 2 * size[1])]); } return list; };
    const diff = (a, b, at) => Math.abs(a[at] - b[at]) + Math.abs(a[at + 1] - b[at + 1]) + Math.abs(a[at + 2] - b[at + 2]);
    stage.tick = 300; stage.reset(foot);
    for (const [name, view, size] of [["low", { mode: "low" }, [640, 360]], ["high", { mode: "high" }, [640, 360]], ["tall low", { mode: "low" }, [390, 844]], ["tall high", { mode: "high" }, [390, 844]], ["tall low, look", { mode: "low", look: true }, [390, 844]], ["tall high, look", { mode: "high", look: true }, [390, 844]]]) {
      stage.gates({ p: ["awake", "awake", "awake"] }); const on = grab(view, size); stage.gates({ p: ["asleep", "asleep", "asleep"] }); const off = grab(view, size);
      if (name === "low") r.hues = G.list.map((p) => { const l = points(p, size), s = [0, 0, 0]; for (const [x, y] of l) for (let k = 0; k < 3; k++) s[k] += off[(y * size[0] + x) * 4 + k] / l.length; return s.map(Math.round); });
      r.seen[name] = G.list.map((p) => { const l = points(p, size); return Math.round(100 * l.filter(([x, y]) => x >= 0 && y >= 0 && x < size[0] && y < size[1] && diff(on, off, (y * size[0] + x) * 4) > 24).length / l.length); });
    }
    const size = [640, 360], view = { mode: "low" }, mid = [{ x: -0.6, z: -6.6 }, { x: 1.5, z: -6.9 }]; stage.reset(mid);
    const shots = async (to) => { const s = {}; for (const [k, g] of [["asleep", {}], ["awake", {}], ["chosen", {}], ["entering", { from: "chosen", age: G.cues.enter.white }], ["beaten", {}]]) { stage.gates({ p: [k, k, k], ...g }); s[k] = grab(view, size); } for (const a of G.states) for (const c of G.states) if (a < c) { let n = 0; for (let i = 0; i < s[a].length; i += 4) n += diff(s[a], s[c], i) > 60; to[a + " " + c] = n; } };
    await shots(r.apart);
    // the door: nothing before the first mark, then more with each mark
    const near = [{ x: -1.4, z: -5.6 }, { x: 0.2, z: -5.3 }]; stage.reset(near); stage.gates(); const wall = grab(view, size), changed = (px) => { let n = 0; for (let i = 0; i < px.length; i += 4) n += diff(px, wall, i) > 40; return n; };
    r.marks = [1, 2, 3].map((n) => { stage.gates({ marks: [0, 1, 2].map((i) => i < n) }); return changed(grab(view, size)); });
    stage.gates(); r.back = changed(grab(view, size));
    // the same tick gives the same picture, and clear ends a movement
    stage.room.portal("ice", "entering", { tick: 280 }); const one = grab(view, size); stage.tick = 420; grab(view, size); stage.tick = 300; r.same = grab(view, size).every((x, i) => x === one[i]);
    stage.room.clear(); r.read = stage.room.read(); stage.room.pillar(1, "collapsed"); stage.room.door("open"); stage.room.mark("ice"); stage.room.reset(); r.reset = stage.room.read(); r.fresh = grab(view, size); stage.gates({ p: ["asleep", "asleep", "asleep"] }); r.fresh = grab(view, size).every((x, i) => x === r.fresh[i]);
    r.bad = []; for (const f of [() => stage.room.portal("fire", "awake"), () => stage.room.portal("ice", "open"), () => stage.room.portal("ice", "chosen", { leader: 2 }), () => stage.room.portal("ice", "chosen", { heroes: 3 }), () => stage.room.portal("ice", "awake", { tick: NaN }), () => stage.room.mark("fire")]) { try { f(); r.bad.push(String(f)); } catch (e) { if (!(e instanceof RangeError)) r.bad.push(String(e)); } }
    stage.dispose(); window.stage = await lib.createStage(renderer, { reducedMotion: true }); stage.tick = 300; stage.reset(mid); await shots(r.still);
    stage.gates({ p: ["awake", "awake", "awake"] }); const a = grab(view, size); stage.tick = 900; r.calm = grab(view, size).every((x, i) => x === a[i]);
    stage.dispose(); r.left = []; const { createFar } = await import(far);
    r.soon = {}; r.signs = {}; const lum = (p, i) => { const f = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * f(p[i]) + 0.7152 * f(p[i + 1]) + 0.0722 * f(p[i + 2]); };
    for (const k of ids) { // the stones, and the sign of a hero alone
      const f = await createFar(renderer, k), at = [{ x: -0.65, z: 4.2 }, { x: 0.65, z: 4.2 }], stones = f.far.root.getObjectByName("MoreSoon");
      const pic = (o, [w, h] = [640, 360]) => { renderer.setSize(w, h, false); f.draw({ at, ...o }); const px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; };
      r.soon[k] = [["low", [640, 360]], ["high", [640, 360]], ["low", [390, 844]], ["high", [390, 844]]].map(([mode, size]) => { const on = pic({ mode }, size); stones.visible = false; const off = pic({ mode }, size); stones.visible = true; const tones = []; for (let i = 0; i < on.length; i += 4) if (diff(on, off, i) > 24) tones.push(lum(on, i)); tones.sort((a, c) => a - c); const q = (x) => tones[Math.floor(tones.length * x)] + 0.05; return [tones.length, +(q(0.9) / q(0.1)).toFixed(1)]; });
      r.signs[k] = [2, 1].map((heroes) => { f.far.portal("awake", { heroes, leader: 0 }); const idle = pic({ tick: 300 }); f.far.portal("chosen", { heroes, leader: 0 }); const same = () => { const [a, c] = [300, 330].map((tick) => pic({ tick })); let n = 0; const sign = f.sign(640, 360); for (let y = sign[1]; y < sign[3]; y++) for (let x = sign[0]; x < sign[2]; x++) n += diff(a, c, (y * 640 + x) * 4) > 60; return n; }; const on = pic({ tick: 300 }); let n = 0; for (let i = 0; i < on.length; i += 4) n += diff(on, idle, i) > 60; return [n, same()]; });
      f.dispose();
    }
    for (const k of ids) { const f = await createFar(renderer, k); f.draw({}); const up = f.far.read(); f.far.portal("chosen", { tick: 0, leader: 1 }); f.draw({ tick: 40 }); f.dispose(); r.left.push([up.state, renderer.info.memory.geometries, renderer.info.memory.textures]); }
    try { await (await import(far.replace("preview/far.js", "portals.js"))).createArrival(T, lib.GLTFLoader, "fire"); r.bad.push("arrival"); } catch (e) { if (!(e instanceof RangeError)) r.bad.push(String(e)); }
    return r;
  }, "/@fs" + repo + "/assets/environments/first-room/preview/far.js");
  console.log("    % of each portal in view from the foot of the stairs [tree, dragon, ice]", JSON.stringify(out.seen));
  console.log("    the stones of more-soon: [pixels, light against dark] low, high, tall low, tall high", JSON.stringify(out.soon));
  for (const s of Object.values(out.soon)) for (const [n, c] of s) assert.ok(n > 700 && c >= 4, "soon " + JSON.stringify(out.soon));
  pass("the stones that say \"more comes soon\" show in both cameras and in portrait, and carry their own light and dark");
  console.log("    the sign: [pixels from awake to chosen, pixels that blink] with two heroes, with one", JSON.stringify(out.signs));
  for (const [two, one] of Object.values(out.signs)) assert.ok(one[0] > 100 && one[1] < 10 && two[1] > 60, "signs " + JSON.stringify(out.signs));
  pass("the sign: for two heroes the other one blinks on the sign. For a hero alone nothing blinks (a few pixels are the lava behind the sign)");
  for (const k of ["low", "high", "tall low, look", "tall high, look"]) for (const n of out.seen[k]) assert.ok(n >= 60, k + n);
  pass("both cameras see all three portals from the foot of the stairs, over the heads of the heroes. In a tall window with layout.portals.look");
  console.log("    pixels that differ between two states", JSON.stringify(out.apart), "reduced motion", JSON.stringify(out.still));
  for (const s of [out.apart, out.still]) for (const [k, n] of Object.entries(s)) assert.ok(n > 900, k + " " + n);
  assert.ok(out.same && out.calm, "same picture");
  pass("each pair of states looks different, also with reduced motion. The same tick gives the same picture. With reduced motion an awake portal is a still picture");
  console.log("    pixels of the marks on the door: 1, 2, 3 marks", JSON.stringify(out.marks));
  assert.ok(out.back === 0 && out.marks[0] > 40 && out.marks[1] > out.marks[0] && out.marks[2] > out.marks[1], JSON.stringify(out.marks) + out.back);
  pass("the secret door has no mark at all before the first boss is beaten. Then the marks light one by one");
  assert.ok(out.fresh && out.reset.portals.every((p) => p.state === "asleep") && !out.reset.marks.includes(true) && out.reset.door === "hidden" && out.reset.pillars.every((p) => p.state === "intact"), JSON.stringify(out.reset));
  console.log("    average colour of each sleeping portal, 0 to 255 [red, green, blue]", JSON.stringify(out.hues));
  { const [t, d, i] = out.hues; assert.ok(t[1] > t[0] * 1.2 && t[1] > t[2] * 1.2 && d[0] > d[1] * 1.3 && d[0] > d[2] * 1.3 && i[2] > i[0] * 1.3 && i[2] > i[1], "hues"); }
  pass("asleep, the tree is green, the dragon is red and the ice is blue. reset() gives the first picture");
  assert.deepEqual(out.bad, []); assert.deepEqual(out.left[2], out.left[0]); assert.equal(out.left[0][1], 0, JSON.stringify(out.left));
  pass("wrong names are refused. The three far sides leave no geometry behind");
}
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
    const cores = [0, 1, 2, 3].map((i) => stage.room.coreMatrix(i)).concat([0, 1, 2, 3].map((i) => stage.room.seamMatrix(i))).map((k) => new T.Vector3().setFromMatrixPosition(k));
    const boxes = cores.map((c) => new T.Box3(c.clone().subScalar(half - 0.0005), c.clone().addScalar(half - 0.0005)));
    boxes[4].min.x += 0.03; boxes[7].max.x -= 0.03; // four cubes are 48 mm wider than the opening: the outer two go 24 mm into the wall beside it, and a stone of that wall leans up to 6 mm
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
  pass(`all eight cubes stand clear: 0 of ${out.n} nearby triangles touch them`);
}
{ // states, bursts, clear and determinism
  const out = await b.page.evaluate(() => {
    const { room } = stage, r = {}, shot = (t) => { stage.tick = t; return window.shot({ mode: "low" }); };
    stage.reset(); const start = shot(400);
    room.pillar(1, "damaged", { tick: 400 }); room.pillar(2, "collapsed", { tick: 400 }); room.door("open", { tick: 400 });
    room.burst(0, { tick: 400, pointMm: { x: 200, y: 300, z: 511 }, seed: 3 }); room.burst("ore-1", { tick: 400, pointMm: { x: 200, y: 300, z: 511 }, seed: 4 });
    const a = shot(412); r.chips = room.activeChips; const mid = shot(470); shot(500); r.same = shot(412) !== start && shot(470) === mid;
    shot(400 + 17 + 6 + 180); r.after = room.activeChips; r.read = room.read(); r.cover = room.cover.children.map((n) => n.visible && !n.material.colorWrite);
    room.pillar(0, "collapsed", { tick: 700 }); shot(705); room.clear(); r.cleared = room.activeChips;
    for (let i = 0; i < 4; i++) room.pillar(i, "intact"); room.door("hidden"); r.home = shot(400) === start;
    for (const f of [() => room.pillar(9, "intact"), () => room.pillar(0, "gone"), () => room.door("ajar"), () => room.burst(0, {}), () => room.seamMatrix(4)]) { try { f(); r.bad = String(f); } catch (e) { if (!(e instanceof RangeError)) r.bad = String(e); } }
    return r;
  });
  assert.ok(out.chips > 50 && out.after === 0 && out.cleared === 0 && out.same && out.home && !out.bad, JSON.stringify(out));
  assert.deepEqual(out.read.pillars.map((p) => p.state), ["intact", "damaged", "collapsed", "intact"]);
  assert.deepEqual(out.cover, [false, false, true, false]); // only fallen pillars hide the feet of a hero behind them
  pass(`states change in any order, ${out.chips} chips fly and clear, the same tick gives the same picture, and the room goes back to its first picture`);
}
{ // the door is wall until reveal() or a state shows it, and the ore is the brightest thing
  const out = await b.page.evaluate(() => {
    const { room } = stage, r = {}, frame = room.root.getObjectByName("DoorFrame"), gl = renderer.getContext(), { T } = lib;
    room.door("hidden"); room.reveal(0); for (let i = 0; i < 4; i++) room.pillar(i, "intact"); stage.reset([{ x: -4, z: -4 }, { x: 4, z: -4 }]); stage.tick = 300;
    const a = window.shot({ mode: "low" }); r.hidden = !frame.visible; stage.tick = 301; stage.draw({ mode: "low" }); r.still = !frame.visible;
    room.reveal(0.5); stage.tick = 300; r.changed = window.shot({ mode: "low" }) !== a && frame.visible; room.reveal(0); r.back = window.shot({ mode: "low" }) === a;
    const size = [1280, 720], px = new Uint8Array(size[0] * size[1] * 4), p = new T.Vector3(), L = lib.R.layout, lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    renderer.setSize(...size, false);
    for (const mode of ["low", "high"]) {
      stage.reset([{ x: -0.6, z: -3 }, { x: 0.6, z: -3 }]); stage.actors.forEach((x) => (x.g.visible = false)); stage.draw({ mode }); gl.readPixels(0, 0, ...size, gl.RGBA, gl.UNSIGNED_BYTE, px); stage.actors.forEach((x) => (x.g.visible = true));
      const top = (points, half) => { const list = []; for (const at of points) { p.set(...at).project(stage.camera); const cx = Math.round((p.x + 1) / 2 * size[0]), cy = Math.round((p.y + 1) / 2 * size[1]); for (let y = cy - half; y < cy + half; y++) for (let x = cx - half; x < cx + half; x++) if (x >= 0 && y >= 0 && x < size[0] && y < size[1]) { const i = (y * size[0] + x) * 4; list.push(0.2126 * lin(px[i]) + 0.7152 * lin(px[i + 1]) + 0.0722 * lin(px[i + 2])); } } list.sort((m, n) => n - m); const k = list.slice(0, 150); return +(k.reduce((m, n) => m + n, 0) / k.length).toFixed(2); };
      r[mode] = { ore: top([[-1.5, 0.8, -9.7], [-0.5, 0.8, -9.7]], 40), lamps: top(L.lanterns.map(([x, y, z, , s]) => [x, y + 0.29 * s, z]), 16), door: top([[1.5, 1, -9.95], [2, 1.8, -9.95]], 26), moon: top([[-0.5, 0, -1]], 30), road: top([[1.3, 0, -5]], 30) };
    }
    return r;
  });
  assert.ok(out.hidden && out.still && out.changed && out.back, JSON.stringify(out));
  pass("the hidden door has no light and no frame at any tick. reveal() shows it and takes it back");
  for (const mode of ["low", "high"]) { console.log("    brightest 150 pixels, " + mode, JSON.stringify(out[mode])); for (const k of ["lamps", "door", "moon", "road"]) assert.ok(out[mode][k] > 0 && out[mode].ore > 1.3 * out[mode][k], mode + " " + k); }
  pass("the ore is the brightest thing in both cameras: at least 1.3 times the lamps, the door, the moon and the road");
}
{ // switches
  const out = await b.page.evaluate(() => { const { room } = stage, cave = room.root.getObjectByName("Cave"), r = {}; room.ambience({ lights: 0, cave: 0 }); r.off = room.lights.every((l) => !l.visible && l.intensity === 0) && !cave.visible; room.ambience({ cave: 0.5 }); r.half = cave.visible && cave.material.opacity === 0.5 && !room.lights[0].visible; room.ambience({ lights: 1, cave: 1 }); r.on = room.lights.every((l) => l.visible && l.intensity > 0); try { room.ambience({ lights: 2 }); r.bad = true; } catch (e) { r.bad = !(e instanceof RangeError); } return r; });
  assert.ok(out.off && out.half && out.on && !out.bad, JSON.stringify(out)); pass("lights and cave switch off, blend and come back");
}
{ // cost
  const cost = await b.page.evaluate(() => { const o = {}; renderer.setSize(640, 360, false); for (const mode of ["low", "high"]) { stage.tick = 10; stage.reset(); stage.draw({ mode }); o[mode] = stage.draw({ mode }); stage.room.door("open", { tick: -60 }); o[mode + ", shadow redraw"] = stage.draw({ mode }); stage.room.door("hidden"); stage.draw({ mode }); } return o; });
  for (const [k, c] of Object.entries(cost)) console.log("    " + k, JSON.stringify(c));
  assert.ok(cost.low.calls <= 20 && cost.high.calls <= 20);
  pass("draw calls stay under 20 for the room with its 8 cubes. The heroes come on top");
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
if (part === "join") { // the entrance gives up its place, and nothing of it stands in the room
  const out = await b.page.evaluate(async (path) => {
    stage.dispose(); const { T, R } = lib, j = await (await import(path)).createJoin(renderer), at = R.layout.join.position, v = new T.Vector3(), m = new T.Matrix4(), k = new T.Matrix4(), r = {};
    j.draw([0, 1, 1], [0, -3, -14], [{ x: 0, z: -11 }, { x: 0.5, z: -14 }]);
    const inside = () => { const hit = {}; j.env.root.updateMatrixWorld(true); for (const n of j.env.root.children) {
      if (!n.isMesh || !n.visible || /^(sky|mist|lamp-light|drift-flake)$/.test(n.name) || n.material.isShaderMaterial) continue;
      const g = n.geometry, p = g.attributes.position, ix = g.index, count = ix ? ix.count : p.count;
      for (let c = 0; c < (n.isInstancedMesh ? n.count : 1); c++) { m.copy(n.matrixWorld); if (n.isInstancedMesh) { n.getMatrixAt(c, k); m.multiply(k); }
        for (let i = 0; i < count; i++) { v.fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(m); const x = v.x - at[0], y = v.y - at[1], z = v.z - at[2]; if (z < -0.05 && y > -0.03 && y < 6 && R.wallDistance(x, z) > 0.05) hit[n.name] = (hit[n.name] ?? 0) + 1; } } } return hit; };
    r.cleared = inside(); j.restore(); r.before = inside(); return r;
  }, "/@fs" + repo + "/assets/environments/first-room/preview/join.js");
  console.log("    points of the entrance inside the room without clearEntrance", JSON.stringify(out.before));
  assert.deepEqual(out.cleared, {}); assert.ok(Object.keys(out.before).length > 0);
  pass("clearEntrance leaves 0 points of the blue entrance inside the room, apart from petals that drift in the air, and can be undone");
}
assert.deepEqual(b.problems, []);
if (part === "room" || part === "portals") pass("no console error, warning or failed request");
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

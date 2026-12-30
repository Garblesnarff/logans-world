// Executable checks for the blue entrance.
//   node check.mjs [--python PATH] [--bench] [--logic | --browser]
// --logic and --browser run one half each, so both can run side by side.
// --python rebuilds the kit in a temporary folder and compares content. --bench also times the 20-second route.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { cpus, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { solveCamera } from "../../../../apps/web/src/camera/index.ts";
import { DECK, END, ROLL, SLOPE, STEPS, STRANDS, TIME, WALK, constrain, createGate, foot, halfWidth, height, hub, pose, side, slab, track } from "../gate.js";
import { open } from "./browser.mjs";

const mix = (a, b, t) => a + (b - a) * t;
const root = fileURLToPath(new URL("..", import.meta.url));
const arg = (n) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : null);
const FILES = ["gate.glb", "land.glb", "life.glb", "manifest.json"];
const manifest = JSON.parse(readFileSync(root + "manifest.json"));

// --- Files -----------------------------------------------------------------------
const geometry = {};
for (const f of FILES.slice(0, 3)) {
  const raw = readFileSync(root + f), length = raw.readUInt32LE(12), doc = JSON.parse(raw.subarray(20, 20 + length)), bin = raw.subarray(28 + length);
  assert.equal(raw.readUInt32LE(8), raw.length);
  for (const n of doc.nodes) {
    const p = doc.meshes[n.mesh].primitives[0], a = doc.accessors[p.attributes.POSITION], v = doc.bufferViews[a.bufferView];
    const points = new Float32Array(bin.buffer.slice(bin.byteOffset + v.byteOffset, bin.byteOffset + v.byteOffset + a.count * 12));
    geometry[n.name] = { file: f, triangles: doc.accessors[p.indices].count / 3, points };
    for (const k of ["translation", "rotation", "scale"]) assert(!(k in n), n.name + " must rest at identity");
  }
  for (const i of doc.images ?? []) assert(!i.uri, "images are embedded");
}
const names = Object.keys(manifest.meshes);
assert.deepEqual(Object.keys(geometry).sort(), names.slice().sort());
for (const n of names) assert.equal(geometry[n].triangles, manifest.meshes[n].triangles, n);
assert(names.length >= 20, "at least 20 authored shapes");
for (const b of manifest.batches) { assert(geometry[b.mesh], b.id); assert.equal(b.transforms.length, b.count * 5); }
const sizes = [...FILES, "blue-entrance.js", "gate.js"].map((f) => gzipSync(readFileSync(root + f), { level: 9 }).length);
const total = sizes.reduce((a, b) => a + b);
assert(total < 3 * 1024 * 1024);
console.log(`files: ${names.length} authored meshes, runtime files ${(total / 1024 / 1024).toFixed(2)} MiB with gzip`);

// --- Shared numbers ------------------------------------------------------------------
assert(Math.abs(manifest.sockets.bridgeEnd[2] - END) < 1e-9);
for (const [z, y] of manifest.walk.line) assert(Math.abs(height(z) - y) < 1e-9);
for (const [k, v] of [["south", WALK.south], ["north", WALK.north], ["lane", WALK.lane]]) assert.equal(manifest.walk[k], v);
assert(Math.abs(manifest.collision[1].min[2] - WALK.far) < 1e-9 && manifest.collision[0].max[2] === WALK.mouth);
let feet = 0;
const flat = geometry.ground.points;
let level = 0; // the ground lies on the path line, and up to 12 cm under it beside the stairs
for (let i = 0; i < flat.length; i += 3) { const d = flat[i + 1] - height(flat[i + 2]); assert(d < 1e-3, "ground never stands above the path"); if (d > -0.3) level = Math.max(level, -d); }
assert(level < 0.121, "ground follows the path");

const half = (n) => !process.argv.includes(n === "--logic" ? "--browser" : "--logic");
if (half("--logic")) {
// --- Room for two heroes ----------------------------------------------------------------
// A hero is 1.28 m wide and 1.73 m tall. The lane holds their middle, so stone must stay out of lane + 0.64.
const BODY = 0.64, TALL = 1.85, inBody = (x, y, z) => y - height(z) > 0.06 && y - height(z) < TALL && Math.abs(x) < halfWidth(z) + (y - height(z) < 0.45 ? 0.35 : BODY) - 0.02 && z < WALK.south && z > WALK.north;
function blocks(p, each) {
  const variants = { pale: ["ribbon-a", "ribbon-b", "ribbon-c"], blue: ["slate-a", "slate-b"] };
  for (const [name, strand] of Object.entries(STRANDS)) pose(strand, p).forEach((b, i) => {
    const pts = geometry[variants[name][i % variants[name].length]].points, wide = strand[i].width / 1.5, c = Math.cos(b.angle), s = Math.sin(b.angle);
    const slope = (ROLL.pitch / (2 * Math.PI * ROLL.radius)) * p.stretch, k = 1 / Math.hypot(1, slope);
    const X = [-s * k, c * k, -slope * k], Y = [-c, -s, 0], Z = [X[1] * Y[2] - X[2] * Y[1], X[2] * Y[0] - X[0] * Y[2], X[0] * Y[1] - X[1] * Y[0]].map((v) => v * wide);
    for (let j = 0; j < pts.length; j += 3) {
      const [x, y, z] = [0, 1, 2].map((a) => X[a] * pts[j] + Y[a] * pts[j + 1] + Z[a] * pts[j + 2] + [c * b.r, ROLL.centre + s * b.r, b.z][a]);
      each(x, y + SLOPE * p.stretch * z, z); // the same lean as the renderer
    }
  });
}
const above = (y, z) => y - height(z) > 0.06 && y - height(z) < TALL;
const treads = new Set();
const tread = ({ y, z }) => { // the stone under the feet, against the height of the feet
  treads.add(z.toFixed(2));
  for (const d of [-0.2, 0, 0.2]) feet = Math.max(feet, Math.abs(foot(z + d) - y));
};
let gap = 9;
for (const t of [TIME.open, TIME.hold, TIME.warn - 0.01]) for (const reduced of [false, true]) {
  const p = track(t, reduced);
  assert.equal(p.deck, 1); assert.equal(p.ghost, 0);
  blocks(p, (x, y, z) => { if (above(y, z)) gap = Math.min(gap, Math.abs(x) - WALK.lane); assert(!inBody(x, y, z), `roll in the lane at ${x}, ${y}, ${z}`); });
  assert(hub(p).y - 0.7 - height(hub(p).z) > TALL + 0.5, "the hub hangs above the heads");
  for (let i = 0; i < DECK.count; i++) tread(slab(i, p.deck));
}
for (const b of manifest.batches.filter((b) => /^stair/.test(b.id))) for (let i = 0; i < b.count; i++) tread({ y: b.transforms[i * 5 + 1], z: b.transforms[i * 5 + 2] });
assert(treads.size === STEPS.count, "every step of the staircase is there");
for (const n of ["deck-a", "deck-b"]) assert(Math.abs(Math.max(...geometry[n].points.filter((_, i) => i % 3 === 1))) < 0.012, n + " top is the walk line");
const intruders = new Set();
const place = (id, pts, f) => { for (let j = 0; j < pts.length; j += 3) { const q = f(pts[j], pts[j + 1], pts[j + 2]); if (inBody(...q)) intruders.add(`${id} ${q.map((v) => v.toFixed(2))}`); } };
for (const b of manifest.batches) {
  if (/^stair/.test(b.id)) continue; // the floor itself, checked above
  if (["foliage", "far"].includes(manifest.meshes[b.mesh].material)) continue;
  for (let i = 0; i < b.count; i++) {
    const [x, y, z, yaw, s] = b.transforms.slice(i * 5, i * 5 + 5), c = Math.cos(yaw), n = Math.sin(yaw);
    place(b.id, geometry[b.mesh].points, (a, h, d) => [x + (a * c + d * n) * s, y + h * s, z + (d * c - a * n) * s]);
  }
}
for (const [x, y, z] of manifest.ferns) assert(Math.abs(x) - 0.3 > halfWidth(z) + 0.35 && Math.abs(y - height(z)) < 0.002, "guard fern stands clear");
for (const s of manifest.sprays) { const m = s.matrix; place("spray", geometry[s.mesh].points, (a, h, d) => [0, 1, 2].map((k) => m[k] * a + m[4 + k] * h + m[8 + k] * d + m[12 + k])); }
assert.deepEqual([...new Map([...intruders].map((x) => [x.split(" ")[0], x])).values()], [], "nothing solid stands where a hero walks");
// While blocks travel, the bridge is shut. Show that they really do cross it, so the rule is needed.
let crossing = 0;
for (let t = TIME.awake; t < TIME.open; t += 0.1) blocks(track(t), (x, y, z) => { if (z < WALK.mouth && z > WALK.far && Math.abs(x) < 1.2 && above(y, z)) crossing++; });
assert(crossing > 0);
for (let t = 0; t <= TIME.end; t += 0.05) blocks(track(t), (x, y, z) => assert(!((z > WALK.mouth - 0.55 || z < WALK.far + 0.55 && above(y, z) && Math.abs(x) < 1.8)), `moving stone leaves the closed zone at t ${t.toFixed(2)}: ${[x, y, z]}`));
console.log(`passage: ${(gap * 100).toFixed(0)} cm from the middle of the outer hero to the nearest stone, half a hero is ${BODY * 100} cm; ground at most ${(level * 100).toFixed(0)} cm under the path line`);

assert(feet < 0.001, "treads carry the feet: " + feet);
for (let z = WALK.south; z > WALK.north; z -= 0.01) { assert(Math.abs(foot(z) - height(z)) < 0.106); assert(foot(z - 0.01) <= foot(z) + 1e-9, "never up on the way down"); assert(foot(z) - foot(z - 0.067) < 0.13, "no jump at walking speed"); }
// --- The descent ---------------------------------------------------------------------------
assert(height(0) === 0); assert(height(-1) < -0.25, "it falls from the threshold");
for (let z = 0; z > WALK.ramp[1] + 0.01; z -= 0.1) assert(Math.abs(height(z) - height(z - 0.1) - 0.1 * SLOPE) < 0.03, "one even slope");
assert.equal(height(WALK.north), WALK.low); assert(WALK.ramp[1] - WALK.north > 2.9, "a level landing");
// Every pair of places on the way, down and up, both locked cameras, wide and portrait: the ground never covers a hero and the lens stays above the path.
let lens = 9, sight = 9, pairs = 0;
for (const mode of ["low", "high"]) for (const aspect of [16 / 9, 390 / 844]) for (let a = WALK.south; a >= WALK.north; a -= 0.6) for (let b = a; b >= WALK.north; b -= 0.6) {
  const players = [{ x: -0.7, y: height(a), z: a }, { x: 0.7, y: height(b), z: b }], { eye } = solveCamera({ players, mode, yaw: 0, pitch: 0, distance: 0, aspect });
  lens = Math.min(lens, eye.y - height(eye.z)); pairs++;
  for (const p of players) for (let k = 0.05; k < 1; k += 0.05) sight = Math.min(sight, mix(p.y + 0.4, eye.y, k) - height(mix(p.z, eye.z, k)));
}
assert(lens > 1 && sight > 0.3, `lens ${lens}, sight ${sight}`);
console.log(`descent: ${(Math.atan(SLOPE) * 57.2958).toFixed(1)} degrees from the threshold, ${-WALK.low} m down to a ${(WALK.ramp[1] - WALK.north).toFixed(1)} m landing; ${STEPS.count} level treads, feet on the stone within ${(feet * 1000).toFixed(1)} mm; ${pairs} camera cases: the lens stays ${lens.toFixed(2)} m above the path and the ground never covers a hero`);

// --- Timing ------------------------------------------------------------------------------
for (const reduced of [false, true]) {
  let last = track(0, reduced);
  for (let t = 1 / 60; t <= TIME.end; t += 1 / 60) {
    const p = track(t, reduced);
    for (const k of ["fern", "deck", "twist", ...(reduced ? [] : ["stretch", "flare"])]) assert(Math.abs(p[k] - last[k]) < (reduced && k === "deck" ? 0.7 : 0.06), `${k} pops at ${t}`);
    if (reduced && p.stretch !== last.stretch) assert(p.ghost > 0.98, "reduced motion swaps only while hidden");
    last = p;
  }
}
const seen = []; for (let t = 0; t <= TIME.end; t += 0.1) { const { state } = track(t); if (seen.at(-1) !== state) seen.push(state); }
assert.deepEqual(seen, ["dormant", "awakening", "opening", "open", "closing"]);

// --- Rules: 60 random parties, walking and dodging, with requests at any moment ----------------
let seed = 7, held = 0, turned = 0, closed = 0;
const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
for (let run = 0; run < 60; run++) {
  const g = createGate({ reduced: run % 5 === 4 });
  let players = [{ x: -0.8, z: 5 }, { x: 0.8, z: 4 }], aim = [-1, -1], old = g.pose, went = g.t;
  for (let tick = 0; tick < 60 * 60; tick++) {
    if (rand() < 0.012) aim[0] = rand() < 0.5 ? -1 : 1;
    if (rand() < 0.012) aim[1] = rand() < 0.5 ? -1 : 1;
    if (rand() < 0.006) g.wake();
    if (rand() < 0.012 && g.t >= TIME.open && g.t <= TIME.hold) g.close(players) ? closed++ : held++;
    players = players.map((p, i) => constrain(p, { x: p.x + (rand() - 0.5) * 0.2, z: p.z + aim[i] * (rand() < 0.1 ? 8 : 4) / 60 }, g.passable));
    g.step(1 / 60, players);
    if (went > TIME.hold && g.t < TIME.hold && g.t > 0) turned++;
    went = g.t;
    const zones = players.map((p) => side(p.z)), p = g.pose;
    if (!g.passable) { assert(!zones.includes("tunnel"), "a hero is on the bridge while it moves"); assert.equal(zones[0], zones[1], "the party is cut in two"); }
    for (const q of players) assert(Math.abs(q.x) <= halfWidth(q.z) + 1e-9 && Number.isFinite(q.z));
    for (const k of ["fern", "stretch", "flare", "deck"]) if (run % 5 !== 4) assert(Math.abs(p[k] - old[k]) < 0.09, `${k} jumps on interruption`);
    old = p;
  }
  g.wake(); for (let i = 0; i < 60 * 25 && !g.passable; i++) { g.wake(); g.step(1 / 60, players); }
  assert(g.passable, "the way can always be opened again");
  g.reset(); assert.equal(g.t, 0); assert.equal(g.moving, false); assert.equal(g.pose.state, "dormant"); assert.equal(g.pose.held, 0);
}
assert(held > 10 && turned > 5 && closed > 10);
console.log(`rules: 60 parties, 1 hour of play: ${closed} closings, ${held} refused, ${turned} turned back for a hero, nobody caught or cut off`);

// --- Rebuild --------------------------------------------------------------------------------
if (arg("--python")) {
  const out = mkdtempSync(join(tmpdir(), "blue-entrance-"));
  try {
    execFileSync(arg("--python"), [root + "source/build.py", "--out", out], { stdio: ["ignore", "ignore", "inherit"] });
    const changed = FILES.filter((f) => !readFileSync(join(out, f)).equals(readFileSync(root + f)));
    if (changed.length) execFileSync(arg("--python"), ["-B", root + "source/compare.py", root, out, ...FILES], { stdio: "inherit" });
    console.log(changed.length ? "rebuild: same content, other PNG compression in " + changed.join(", ") : "rebuild: all files identical");
  } finally { rmSync(out, { recursive: true }); }
}

}
if (!half("--browser")) { console.log("Checks passed (logic half)"); process.exit(0); }

// --- Browser ----------------------------------------------------------------------------------
const b = await open();
try {
  const cycles = await b.page.evaluate(async () => {
    const { T, GLTFLoader, createBlueEntrance } = lib, rows = [], scene = new T.Scene(), camera = new T.PerspectiveCamera(50, 16 / 9, 0.05, 220);
    camera.position.set(0, 4, 14); renderer.shadowMap.enabled = true;
    for (let i = 0; i < 5; i++) {
      const env = await createBlueEntrance(T, GLTFLoader);
      env.mount(scene); env.view(camera, [{ x: 0, y: 0, z: 5 }]); renderer.render(scene, camera);
      const live = { ...renderer.info.memory };
      env.dispose(); renderer.render(scene, camera);
      rows.push({ live, after: { ...renderer.info.memory }, children: scene.children.length, fog: scene.fog });
    }
    return rows;
  });
  for (const c of cycles) { assert.deepEqual(c.after, cycles[0].after); assert.equal(c.children, 0); assert.equal(c.fog, null); assert(c.live.geometries > 20); }
  console.log("mount: five cycles, memory after each " + JSON.stringify(cycles[0].after));
  // The scripted walk, on the real movement code: it must tell the whole story and repeat exactly.
  const story = await b.page.evaluate(async () => {
    window.stage = await lib.createStage(renderer);
    const run = () => { const log = []; stage.reset(); let was = ""; for (let i = 0; i < lib.SECONDS * 60; i++) { stage.showStep(); const p = stage.gate.pose, s = p.state + (p.held > 0.95 ? "+held" : ""); if (s !== was) log.push([(i / 60).toFixed(1), s, ...stage.players.map((q) => q.z.toFixed(1))]); was = s; } return log; };
    const a = run(), again = run();
    return { a, same: JSON.stringify(a) === JSON.stringify(again), end: stage.gate.pose.state };
  });
  assert(story.same);
  const states = story.a.map((r) => r[1]);
  assert(states.filter((s) => s === "open").length >= 2 && states.some((s) => s.includes("held")) && states.filter((s) => s === "closing").length >= 2, JSON.stringify(story.a));
  assert.equal(story.end, "dormant");
  console.log("walkthrough: " + story.a.map((r) => `${r[0]}s ${r[1]}`).join(", "));
  const cost = await b.page.evaluate(async () => {
    const out = {};
    for (const detail of ["full", "low"]) {
      stage.dispose(); window.stage = await lib.createStage(renderer, { detail });
      let calls = 0, triangles = 0, seen = 0;
      const views = [...Array(23).keys()].map((i) => ["show", i * 2]).concat([...Array(12).keys()].map((i) => ["tour", i / 12]), [["low"], ["high"]]);
      for (const pass of ["all", "visible"]) {
        if (pass === "visible") stage.scene.traverse((n) => { if (n.isLight) n.castShadow = false; });
        stage.reset();
        for (const [k, v] of views) {
          if (k === "show") stage.show(v * 60); else if (k === "low") stage.put([{ x: -0.9, z: 5 }, { x: 0.9, z: 4 }], 0);
          const r = stage.draw(k === "show" ? lib.showCamera(v) : k === "tour" ? lib.tourCamera(v) : { mode: k }, { size: [320, 180] });
          if (pass === "all") { calls = Math.max(calls, r.calls); triangles = Math.max(triangles, r.triangles); } else seen = Math.max(seen, r.triangles);
        }
      }
      out[detail] = { calls, triangles, seen };
    }
    return out;
  });
  for (const [k, c] of Object.entries(cost)) {
    console.log(`cost, ${k}: at most ${c.calls} draw calls with shadows and heroes, ${c.seen} visible triangles, ${c.triangles} with the shadow pass`);
    assert(c.calls <= 160 && c.seen <= 180000);
  }
  if (process.argv.includes("--bench")) {
    const result = await b.page.evaluate(async () => {
      const gl = renderer.getContext(), px = new Uint8Array(4), info = gl.getExtension("WEBGL_debug_renderer_info"), rows = {};
      for (const detail of ["full", "low"]) {
        stage.dispose(); window.stage = await lib.createStage(renderer, { detail });
        for (const size of [[640, 360], [480, 270]]) {
          const ms = [];
          for (let i = -3; i < 80; i++) { // 20 seconds of the walk, 4 samples a second
            stage.show(Math.max(0, 480 + i * 15));
            const t = performance.now();
            stage.draw(lib.showCamera(8 + i / 4), { size }); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
            if (i >= 0) ms.push(performance.now() - t);
          }
          ms.sort((a, b) => a - b);
          rows[`${detail} ${size.join("x")}`] = { median: +ms[40].toFixed(1), p95: +ms[76].toFixed(1) };
        }
      }
      return { renderer: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "unknown", rows };
    });
    Object.assign(result, { cpu: cpus()[0].model, cores: cpus().length, note: "Software rendering. Compare rows with each other only." });
    writeFileSync(root + "captures/bench.json", JSON.stringify(result, null, 1) + "\n");
    console.log(JSON.stringify(result));
  }
  // The page itself, with real keys.
  await b.page.setViewportSize({ width: 640, height: 360 });
  await b.page.goto(b.index); await b.page.waitForFunction(() => window.stage);
  await b.page.keyboard.press("KeyE");
  await b.page.keyboard.down("KeyW"); await b.page.waitForTimeout(700); await b.page.keyboard.up("KeyW");
  const moved = await b.page.evaluate(() => [stage.gate.t, ...stage.players.map((p) => p.z)]);
  assert(moved[0] > 0 && moved[1] < 10.5 && Math.abs(moved[2] - 10.4) < 1e-6, "each player has their own keys: " + moved);
  await b.page.keyboard.press("Enter");
  await b.page.waitForFunction(() => stage.gate.t === 0 && stage.players[0].z > 10.8);
  // Every control on the page.
  const { page } = b, state = (f) => page.evaluate(f), until = (f) => page.waitForFunction(f, null, { timeout: 20000 });
  const press = (name) => page.getByRole("button", { name, exact: true }).click(), on = (name) => page.getByRole("button", { name, exact: true }).getAttribute("aria-pressed");
  await page.keyboard.press("KeyE"); await until(() => stage.gate.t > 0.3);
  await page.keyboard.press("KeyP"); await page.waitForTimeout(150);
  const still = await state(() => stage.gate.t); await page.waitForTimeout(300);
  assert.equal(await state(() => stage.gate.t), still, "pause holds the gate");
  await page.keyboard.press("KeyP"); await until((t) => stage.gate.t > 1);
  for (const [t, name] of [[0, "dormant"], [1, "awakening"], [4, "opening"], [8, "open"], [12, "closing"]]) {
    await state(`{ const s = document.querySelector("#scrub"); s.value = ${t}; s.dispatchEvent(new Event("input")); }`);
    assert.equal(await state(() => stage.gate.pose.state), name, "slider reaches " + name);
  }
  // Pull the slider shut on two heroes who stand on the bridge.
  await state(() => { stage.put([{ x: -0.7, z: -3 }, { x: 0.7, z: -5 }], 7.2); const s = document.querySelector("#scrub"); s.value = 4; s.dispatchEvent(new Event("input")); });
  assert(await state(() => stage.players.every((p) => p.z > 0.7 || p.z < -8.6)), "the slider never leaves a hero inside moving stone");
  await press("High"); await until(() => document.querySelector('[aria-pressed="true"]')); await page.waitForTimeout(200); assert.equal(await on("High"), "true");
  await press("270"); await until(() => document.querySelector("canvas").height === 270);
  await page.keyboard.press("KeyG"); assert(await state(() => document.querySelector("canvas").classList.contains("gray")));
  await state(() => { window.stage = null; });
  await press("Low detail"); await press("Reduced motion"); // faster than one rebuild
  await until(() => window.stage); await page.waitForTimeout(300);
  assert.equal(await page.getByRole("button", { name: /road goes/i }).count(), 0, "the direction is decided");
  for (const name of ["Low detail", "Reduced motion"]) assert.equal(await on(name), "true", name);
  await press("Tour"); await until(() => stage.gate.pose.state === "open");
  await press("Walkthrough"); await until(() => stage.players[0].z < 10.5);
  await press("Restart"); await until(() => stage.gate.t === 0 && stage.players[0].z > 10.8);
  console.log("controls: pause, slider, camera, resolution, grayscale, detail, reduced motion, tour, walkthrough and restart");
  assert.deepEqual(b.problems, [], "no console errors, warnings or missing requests");
  console.log("page: own keys for each hero, restart works, no console errors or missing requests");
} finally { await b.close(); }
console.log("Checks passed");

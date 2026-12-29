// Executable checks for the Windfall kit.
//   node check.mjs [--python PATH] [--bench]
// --python rebuilds the kit in a temporary folder and compares content. Add --strict-bytes to require identical compression. --bench also times the 20-second orbit.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { cpus, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { open } from "./browser.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const arg = (n) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : null);
const FILES = ["terrain.glb", "structures.glb", "life.glb", "sky.png", "manifest.json"];
const manifest = JSON.parse(readFileSync(root + "manifest.json"));
const height = (z) => Math.max(0, Math.min(1.5, (-z - 2) / 2));

// --- Files ---------------------------------------------------------------------
const geometry = {};
for (const f of FILES.slice(0, 3)) {
  const raw = readFileSync(root + f), length = raw.readUInt32LE(12);
  const doc = JSON.parse(raw.subarray(20, 20 + length)), bin = raw.subarray(28 + length);
  assert.equal(raw.readUInt32LE(8), raw.length);
  for (const n of doc.nodes) {
    const p = doc.meshes[n.mesh].primitives[0], a = doc.accessors[p.attributes.POSITION], v = doc.bufferViews[a.bufferView];
    const points = new Float32Array(bin.buffer.slice(bin.byteOffset + v.byteOffset, bin.byteOffset + v.byteOffset + a.count * 12));
    geometry[n.name] = { file: f, triangles: doc.accessors[p.indices].count / 3, points, min: a.min, max: a.max };
    for (const k of ["translation", "rotation", "scale"]) assert(!(k in n), n.name + " must rest at identity");
  }
  for (const i of doc.images ?? []) assert(!i.uri, "images are embedded");
}
const names = Object.keys(manifest.meshes);
assert(names.length >= 18, "at least 18 meshes");
assert.deepEqual(new Set(names), new Set(Object.keys(geometry)));
for (const [n, m] of Object.entries(manifest.meshes)) {
  assert.equal(geometry[n].file, m.file);
  assert.equal(geometry[n].triangles, m.triangles, n);
  for (const i of [0, 1, 2]) assert(Math.abs(geometry[n].min[i] - m.min[i]) < 0.002 && Math.abs(geometry[n].max[i] - m.max[i]) < 0.002, n + " bounds");
}
// Different shapes, not tints: no two meshes share their points.
assert.equal(new Set(Object.values(geometry).map((g) => g.points.join())).size, names.length);
const bytes = FILES.reduce((n, f) => n + readFileSync(root + f).length, 0);
const zipped = FILES.reduce((n, f) => n + gzipSync(readFileSync(root + f)).length, 0);
assert(zipped < 3 * 1024 ** 2);
console.log(`files: ${names.length} meshes, ${bytes} bytes, ${zipped} gzipped`);

// --- Placement -----------------------------------------------------------------
const ids = new Set(), used = new Set();
let instances = 0, burying = [], deck = [], tallest = 0;
const solid = (m) => ["kit", "stone"].includes(m);
for (const b of manifest.batches) {
  assert(!ids.has(b.id), "stable ids are unique");
  ids.add(b.id);
  assert(manifest.meshes[b.mesh], "missing mesh " + b.mesh);
  used.add(b.mesh);
  assert.equal(b.transforms.length, b.count * 5, b.id);
  if (b.tints) assert.equal(b.tints.length, b.count, b.id);
  assert(b.transforms.every(Number.isFinite));
  instances += b.count;
  if (b.zone === "horizon") continue;
  const { points } = geometry[b.mesh], { material } = manifest.meshes[b.mesh];
  for (let i = 0; i < b.count; i++) {
    const [x, y, z, yaw, s] = b.transforms.slice(i * 5, i * 5 + 5);
    assert(s > 0.4 && s < 1.7, b.id + " scale");
    const c = Math.cos(yaw), n = Math.sin(yaw);
    for (let k = 0; k < points.length; k += 3) {
      const [a, h, d] = [points[k] * s, points[k + 1] * s, points[k + 2] * s];
      const X = x + a * c + d * n, Y = y + h, Z = z - a * n + d * c;
      assert(Math.abs(X) < 11.6 && Y > -4.6 && Y < 7.2 && Z > -13.6 && Z < 8.2, `${b.id} out of bounds ${[X, Y, Z]}`);
      if (b.mesh === "bridge-deck" || b.mesh === "bridge-repairs") if (Math.abs(X) <= 1.25) deck.push(Y - height(Z));
      // Everything a foot can reach: inside the movement limits and outside the two blocked circles.
      const onDeck = Z < -2 && Z > -5;
      const walk = Math.abs(X) <= 8.7 && Z >= -9.7 && Z <= 5.7 && (!onDeck || Math.abs(X) <= 1.25) && Math.hypot(X - 3.4, Z) > 1.1 && Math.hypot(X, Z + 7) > 1.1;
      const lift = Y - height(Z);
      if (walk && lift < 2.2) {
        if (solid(material) && lift > 0.03) burying.push(`${b.id}/${i} ${lift.toFixed(3)} at ${X.toFixed(2)}, ${Z.toFixed(2)}`);
        if (!solid(material) && Math.hypot(X, Z + 7) < 2.3) burying.push(`${b.id}/${i} grows in the circling lane`);
        if (!solid(material)) tallest = Math.max(tallest, lift);
      }
    }
  }
}
assert(tallest < 0.4, "no plant in reach may hide a leg: " + tallest);
assert.equal(used.size + 3, names.length, "every mesh is placed (three seed meshes use sockets)");
assert.deepEqual([...new Set(burying)], [], "nothing solid stands on the walk surface");
const top = Math.max(...deck);
assert(top <= 0.012 && top >= -0.012, "deck top " + top);
// The two flat walk surfaces.
const flat = geometry.ground.points;
for (let k = 0; k < flat.length; k += 3) assert([0, 1.5].includes(flat[k + 1]) && Math.abs(flat[k]) === 9);
// The shard fills its collision circle and does not reach past it at foot height.
const shard = geometry["fallen-shard"].points;
let reach = 0;
for (let k = 0; k < shard.length; k += 3) if (shard[k + 1] < 0.5) reach = Math.max(reach, Math.hypot(shard[k], shard[k + 2]));
assert(reach > 0.72 && reach < 0.95, "shard footprint " + reach);
for (const s of manifest.sockets.groundSeeds) assert(s.position[1] - 1.5 < 0.012 && Math.hypot(s.position[0], s.position[2] + 7) < 2.05);
assert.equal(manifest.sockets.groundSeeds.length, 9);
assert.equal(manifest.sockets.cradleSeeds.length, 9);
console.log(`placement: ${manifest.batches.length} batches, ${instances} instances, deck top ${(top * 1000).toFixed(1)} mm from the walk line, shard footprint ${reach.toFixed(2)} m, tallest plant in reach ${tallest.toFixed(2)} m`);

// --- Rebuild -------------------------------------------------------------------
if (arg("--python")) {
  const out = mkdtempSync(join(tmpdir(), "windfall-build-"));
  try {
    const build = (dir) => execFileSync(arg("--python"), [root + "source/build.py", "--out", dir], { stdio: ["ignore", "ignore", "inherit"] });
    build(out);
    const changed = FILES.filter((f) => !readFileSync(join(out, f)).equals(readFileSync(root + f)));
    if (changed.length) {
      assert(!process.argv.includes("--strict-bytes"), "Rebuild bytes differ: " + changed.join(", "));
      execFileSync(arg("--python"), [root + "source/compare.py", root, out, ...FILES], { stdio: "inherit" });
      const repeat = mkdtempSync(join(out, "repeat-"));
      build(repeat);
      for (const f of FILES) assert(readFileSync(join(out, f)).equals(readFileSync(join(repeat, f))), f + " is nondeterministic");
      console.log("rebuild: same content, byte-identical local repeats. PNG encoding differs in " + changed.join(", "));
    } else console.log("rebuild: all files identical");
  } finally {
    rmSync(out, { recursive: true });
  }
}

// --- Mood ----------------------------------------------------------------------
const { windfallMood } = await import("../windfall.js");
const timing = JSON.parse(readFileSync(root + "../../../packages/content/data/caster.json"));
const cast = (age, lostAge = -1) => ({ tick: 1000 + age, casting: { caster: { age, aim: { lost: lostAge >= 0 && age >= lostAge } }, lostAge } });
const at = (age, lost, reduced) => windfallMood(cast(age, lost), timing, reduced);
const cycle = timing.windupTicks + timing.releaseTicks + timing.recoveryTicks;
assert.equal(windfallMood({ tick: 5 }, timing).state, "calm");
let order = [];
for (let age = 0; age < timing.windupTicks; age++) at(age).seeds.forEach((s, i) => s.wake > 0.5 && !order.includes(i) && order.push(i));
assert.deepEqual(order, [0, 1, 2, 3, 4, 5, 6, 7, 8], "seeds wake in sequence");
assert(at(timing.windupTicks).seeds.every((s) => s.wake > 0.95 && s.twist === 0));
assert(at(110, 80).seeds.slice(0, 6).every((s) => Math.abs(s.twist) > 0.3), "lost aim turns the seeds off true");
assert(at(cycle - 1, 80).seeds.every((s) => s.wake < 0.2 && Math.abs(s.twist) < 0.1), "recovery ends asleep");
for (const lost of [-1, 80]) for (let age = 1; age < cycle; age++) {
  const a = at(age - 1, lost), b = at(age, lost);
  for (let i = 0; i < 9; i++) assert(Math.abs(a.seeds[i].wake - b.seeds[i].wake) < 0.16, "no popping");
  const c = at(age, lost, true);
  assert(c.pull === 0 && c.swirl === 0);
}
assert.deepEqual(at(60, 40), at(60, 40), "same tick, same mood");
console.log("mood: wakes in order, breaks when aim is lost, settles in recovery");

// --- Browser -------------------------------------------------------------------
const b = await open();
try {
  const cycles = await b.page.evaluate(async () => {
    const { T } = lib;
    const { createWindfall } = await import("/@fs" + new URL("../windfall.js", location.origin + performance.getEntriesByType("resource").find((r) => r.name.includes("preview/stage.js")).name.split(location.origin)[1]).pathname.replace("/@fs", ""));
    const { GLTFLoader } = await import(performance.getEntriesByType("resource").find((r) => /GLTFLoader/.test(r.name)).name);
    const scene = new T.Scene(), camera = new T.PerspectiveCamera(50, 16 / 9, 0.05, 160);
    camera.position.set(0, 4, 10);
    renderer.shadowMap.enabled = true;
    scene.fog = null;
    const rows = [];
    for (let i = 0; i < 5; i++) {
      const env = await createWindfall(T, GLTFLoader);
      env.mount(scene);
      env.sample({ tick: 40 });
      env.view(camera);
      renderer.render(scene, camera);
      const live = { ...renderer.info.memory };
      env.dispose();
      renderer.render(scene, camera);
      rows.push({ live, after: { ...renderer.info.memory }, programs: renderer.info.programs.length, children: scene.children.length, fog: scene.fog });
    }
    return rows;
  });
  for (const c of cycles) {
    assert.deepEqual(c.after, cycles[0].after, "memory returns to the same level");
    assert.deepEqual([c.after.geometries, c.after.textures, c.programs, c.children, c.fog], [0, cycles[0].after.textures, cycles[0].programs, 0, null]);
  }
  console.log(`cleanup: 5 cycles, live ${JSON.stringify(cycles[4].live)}, after ${JSON.stringify(cycles[4].after)}, programs ${cycles[4].programs}`);

  // Pause, light level and flashes.
  const light = await b.page.evaluate(async () => {
    window.stage = await lib.createStage(renderer, {});
    await new Promise((r) => setTimeout(r, 400));
    const gl = renderer.getContext(), px = new Uint8Array(640 * 360 * 4);
    const luma = () => {
      gl.readPixels(0, 0, 640, 360, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const out = new Float32Array(640 * 360);
      for (let i = 0; i < out.length; i++) out[i] = (px[i * 4] * 0.2126 + px[i * 4 + 1] * 0.7152 + px[i * 4 + 2] * 0.0722) / 255;
      return out;
    };
    const view = { mode: "low" };
    stage.seek("terrace", 90);
    const a = shot(view), same = a === shot(view);
    let worst = 0, share = 0, last = null;
    for (const s of ["terrace", "confuse"]) {
      last = null;
      for (let t = 0; t < 178; t += 6) {
        stage.seek(s, t);
        const visible = stage.boss.visible;
        stage.boss.visible = false; // the tree fades by the game's own rule, which is not measured here
        stage.draw(view);
        stage.boss.visible = visible;
        const now = luma();
        if (last) {
          let mean = 0, bright = 0; // brightness is compared in 20 px tiles, so waving grass does not count as a flash
          const tile = new Float32Array(32 * 18);
          for (let i = 0; i < now.length; i++) { mean += now[i] - last[i]; tile[Math.floor((i % 640) / 20) + 32 * Math.floor(i / 640 / 20)] += (now[i] - last[i]) / 400; }
          for (const d of tile) if (d > 0.1) bright++;
          worst = Math.max(worst, Math.abs(mean / now.length));
          share = Math.max(share, bright / tile.length);
        }
        last = now;
      }
    }
    return { same, worst, share };
  });
  assert(light.same, "a paused tick draws the same picture");
  assert(light.worst < 0.03, "no full-screen flash: " + light.worst);
  console.log(`light: paused frame identical, largest mean change in 0.1 s ${(light.worst * 100).toFixed(2)}% of full white, at most ${(light.share * 100).toFixed(1)}% of the screen gets clearly brighter`);

  // The interactive page opens and draws.
  await b.page.goto(b.index);
  await b.page.waitForFunction(() => document.querySelector("#stats").textContent.includes("draw calls"), null, { timeout: 20000 });
  assert.deepEqual(b.problems, [], "no console errors, warnings or missing files");
  console.log("browser: preview page runs, no console errors, no missing files");
} finally {
  await b.close();
}

// --- 20-second orbit -----------------------------------------------------------
if (process.argv.includes("--bench")) {
  const rows = [];
  for (const [variant, size, detail] of [["meadow", [640, 360]], ["windfall", [640, 360]], ["windfall", [640, 360], "low"], ["meadow", [480, 270]], ["windfall", [480, 270]], ["windfall", [480, 270], "low"]]) {
    const p = await open();
    rows.push(await p.page.evaluate(async ([variant, size, detail]) => {
      window.stage = await lib.createStage(renderer, { variant, detail });
      await new Promise((r) => setTimeout(r, 400));
      renderer.setSize(...size, false);
      const gl = renderer.getContext(), px = new Uint8Array(4), ms = [], calls = [], tris = [];
      const go = (i, n) => {
        stage.seek("cast", Math.round((i / n) * 1200));
        const t = performance.now();
        const c = stage.draw({ mode: "free", yaw: (i / n) * Math.PI * 2, pitch: 0.35, distance: 14 });
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // wait for the frame to finish
        return [performance.now() - t, c];
      };
      for (let i = 0; i < 8; i++) go(i, 200);
      for (let i = 0; i < 200; i++) { const [t, c] = go(i, 200); ms.push(t); calls.push(c.calls); tris.push(c.triangles); }
      const q = (a, f) => a.slice().sort((x, y) => x - y)[Math.floor(a.length * f)];
      const info = gl.getExtension("WEBGL_debug_renderer_info");
      return { variant, size: size.join("x"), detail: detail ?? "full", median: +q(ms, 0.5).toFixed(1), p95: +q(ms, 0.95).toFixed(1), calls: q(calls, 0.5), maxCalls: Math.max(...calls), triangles: q(tris, 0.5), maxTriangles: Math.max(...tris), renderer: gl.getParameter(info.UNMASKED_RENDERER_WEBGL) };
    }, [variant, size, detail]));
    await p.close();
  }
  console.log("device: " + cpus()[0].model + ", " + cpus().length + " threads, " + rows[0].renderer);
  console.table(rows.map(({ renderer, ...r }) => r));
}
console.log("All checks passed");

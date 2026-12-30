// Checks of the waystone kit.
//   node preview/check.mjs --logic [--python PATH]     files, clearance, seeds, chip flight, rebuild (python needs bpy, numpy, pillow)
//   node preview/check.mjs --browser                   draw calls, exposure, dressing, chips, reduced motion, teardown
//   node preview/check.mjs --bench                     timings of 1 and 16 stones, written to previews/bench.json
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { facts, look, planBurst, chipAt, chips } from "../waystone.js";

const here = fileURLToPath(new URL("..", import.meta.url)), has = (f) => process.argv.includes(f);
const ok = (text) => console.log("ok  " + text);

function glb(file) {
  const b = readFileSync(join(here, file)), n = b.readUInt32LE(12), doc = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n);
  return Object.fromEntries(doc.meshes.map((m) => {
    const a = doc.accessors[m.primitives[0].attributes.POSITION], v = doc.bufferViews[a.bufferView], out = [];
    for (let i = 0; i < a.count; i++) out.push([0, 4, 8].map((k) => bin.readFloatLE(v.byteOffset + i * 12 + k)));
    return [m.name, { points: out, triangles: doc.accessors[m.primitives[0].indices].count / 3 }];
  }));
}

function logic() {
  const meshes = { ...glb("stone.glb"), ...glb("grass.glb") }, { size, seat, centre, pins } = facts.core;
  assert.deepEqual(Object.keys(meshes).sort(), Object.keys(facts.meshes).sort());
  assert.ok(Math.abs(centre[1] - size / 2 - seat) < 1e-9);
  for (const [name, m] of Object.entries(meshes)) {
    const f = facts.meshes[name];
    for (let k = 0; k < 3; k++) {
      assert.ok(Math.abs(Math.min(...m.points.map((p) => p[k])) - f.min[k]) < 1e-3, name + " min");
      assert.ok(Math.abs(Math.max(...m.points.map((p) => p[k])) - f.max[k]) < 1e-3, name + " max");
    }
    assert.equal(m.triangles, f.triangles);
    assert.ok(name === "chip" || Math.max(...m.points.map((p) => p[1])) <= seat + 1e-4, name + " rises above the seat");
  }
  ok(`${Object.keys(meshes).length} meshes match waystone.json. No point of any base or blade is above the seat of the cube (${seat} m)`);
  for (const v of facts.variants) {
    const near = meshes["intact-" + v].points.filter((p) => p[1] > seat - 0.01);
    assert.ok(near.length && near.every((p) => [0, 2].every((k) => Math.abs(Math.abs(p[k]) - pins.at) <= pins.size / 2 + 1e-3)));
  }
  ok(`only four pins touch the cube: ${(400 * (pins.size / size) ** 2).toFixed(1)}% of its underside, 0% of the other five faces`);
  const seen = new Set(), all = Array.from({ length: 256 }, (_, i) => look(i));
  all.forEach((l, i) => { assert.deepEqual(l, look(i)); seen.add(l.variant + l.turn + l.grass); });
  assert.equal(seen.size, 64);
  ok("look(seed) repeats, and 256 seeds use all 64 combinations of body, quarter turn and grass");
  let highest = 0, farthest = 0;
  for (let seed = 0; seed < 200; seed++) for (const point of [null, { x: 0.05, y: 1.1, z: 0.256 }, { x: -0.256, y: 0.76, z: 0.2 }]) {
    const plan = planBurst(seed, point);
    assert.deepEqual(plan, planBurst(seed, point));
    for (const c of plan) {
      if (c.dust) { assert.ok(chipAt(c, 0) && !chipAt(c, chips.settled) && !chipAt(c, 0, true)); continue; }
      for (let t = 0; t < chips.end; t++) {
        const s = chipAt(c, t);
        assert.ok(s.y > -0.03 && s.scale >= 0, "below the ground");
        assert.ok(t < 5 || Math.max(Math.abs(s.x), Math.abs(s.z)) > 0.4 || s.y > facts.core.seat - 0.05, "inside the base");
        highest = Math.max(highest, s.y); farthest = Math.max(farthest, Math.hypot(s.x, s.z));
      }
      const rest = chipAt(c, chips.settled);
      for (let t = chips.settled; t <= chips.clear; t++) assert.deepEqual(chipAt(c, t), rest);
      assert.equal(chipAt(c, chips.end), null);
      assert.deepEqual(chipAt(c, 0, true), chipAt(c, chips.still - 1, true));
      assert.equal(chipAt(c, chips.still, true), null);
    }
  }
  ok(`600 bursts: still from tick ${chips.settled}, gone at tick ${chips.end}. Highest ${highest.toFixed(2)} m, farthest ${farthest.toFixed(2)} m. Reduced motion never moves a chip`);
  const python = process.argv[process.argv.indexOf("--python") + 1];
  if (!has("--python")) return console.log("--  rebuild not checked: pass --python PATH");
  const dirs = [mkdtempSync(join(tmpdir(), "waystone-")), mkdtempSync(join(tmpdir(), "waystone-"))];
  try {
    [facts.seed, facts.seed + 1].forEach((seed, i) => execFileSync(python, [join(here, "source/build.py"), "--seed", seed, "--out", dirs[i]], { env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" } }));
    for (const f of ["stone.glb", "grass.glb", "waystone.json"]) {
      assert.ok(readFileSync(join(dirs[0], f)).equals(readFileSync(join(here, f))), f + " differs from a fresh build");
      assert.ok(!readFileSync(join(dirs[1], f)).equals(readFileSync(join(here, f))), f + " ignores the seed");
    }
  } finally { dirs.forEach((d) => rmSync(d, { recursive: true })); }
  ok("a fresh build gives the same bytes, and another seed gives other bytes");
}

async function browser() {
  const { open } = await import("./browser.mjs");
  const b = await open();
  try {
    // The kit alone in a bare scene: every number below belongs to the kit only.
    const bare = await b.page.evaluate(async () => {
      const { T, createWaystones, GLTFLoader, chips, facts } = lib, out = {};
      const gl = renderer.getContext(), scene = new T.Scene(), camera = new T.PerspectiveCamera(50, 16 / 9, 0.05, 100);
      camera.position.set(1, 6, 10); camera.lookAt(0, 0.5, 0);
      renderer.shadowMap.enabled = true;
      const sun = new T.DirectionalLight(0xffffff, 2); sun.position.set(3, 8, 5); sun.castShadow = true;
      scene.add(sun, new T.HemisphereLight());
      const draw = () => { renderer.info.reset(); renderer.render(scene, camera); return renderer.info.render.calls; };
      const picture = () => { draw(); return renderer.domElement.toDataURL(); };
      const memory = () => { draw(); return [renderer.info.memory.geometries, renderer.info.memory.textures]; };
      const fill = (kit, n) => { for (let i = 0; i < n; i++) kit.add({ x: (i % 4) * 2 - 3, z: Math.floor(i / 4) * 1.6 - 3, seed: i }); };
      renderer.info.autoReset = false;
      out.multiDraw = !!gl.getExtension("WEBGL_multi_draw");
      const before = memory();
      for (const n of [1, 16]) {
        const kit = await createWaystones(T, GLTFLoader, { capacity: 16 });
        scene.add(kit.root); fill(kit, n); kit.sample(0);
        out["calls" + n] = draw();
        for (let i = 0; i < n; i++) kit.dress(i, facts.states[i % 3]);
        out["mixed" + n] = draw();
        kit.burst(0, { tick: 0 }); kit.sample(5);
        out["burst" + n] = draw();
        kit.dispose();
      }
      out.leak = []; // five rounds of build and teardown
      for (let i = 0; i < 5; i++) {
        const kit = await createWaystones(T, GLTFLoader, { capacity: 16 });
        scene.add(kit.root); fill(kit, 16); kit.burst(3, { tick: 0 }); kit.sample(4); draw();
        out.inUse = memory();
        kit.dispose(); kit.dispose();
        out.leak.push(...memory().map((x, k) => x - before[k]));
      }
      out.left = scene.children.length;

      const kit = await createWaystones(T, GLTFLoader, { capacity: 16 }), same = {};
      scene.add(kit.root); fill(kit, 16); kit.sample(0);
      const intact = picture();
      kit.dress(5, "empty"); same.empty = picture() === intact;
      const empty = picture();
      kit.dress(5, "broken"); same.broken = [intact, empty].includes(picture());
      kit.dress(5, "intact"); same.back = picture() === intact;
      kit.remove(5); same.gone = picture() === intact;
      const id = kit.add({ x: (5 % 4) * 2 - 3, z: 1 * 1.6 - 3, seed: 5 }); same.again = picture() === intact;
      let full = false; try { kit.add(); } catch { full = true; }
      same.full = full;
      kit.burst(id, { tick: 0, seed: 9 }); kit.burst(2, { tick: 0, pointMm: { x: 256, y: 256, z: 511 }, seed: 4 });
      const at = {}; for (const t of [30, 5, 90, 5, 30]) { kit.sample(t); const p = picture(); same["t" + t] = at[t] === undefined ? undefined : at[t] === p; at[t] = p; }
      same.moving = at[5] !== at[30];
      kit.sample(chips.end); out.cleared = [kit.activeChips, draw()];
      for (let i = 0; i < 40; i++) kit.burst(id, { tick: 200 + i });
      kit.sample(240); out.crowd = kit.activeChips; kit.clear(); out.afterClear = kit.activeChips;
      out.same = same;
      kit.dispose();
      const still = await createWaystones(T, GLTFLoader, { capacity: 1, reducedMotion: true });
      scene.add(still.root); still.add(); still.burst(0, { tick: 0 });
      const p = []; for (const t of [0, 20, chips.still - 1, chips.still, 400]) { still.sample(t); p.push(picture()); }
      out.reduced = { still: p[0] === p[1] && p[1] === p[2], shown: p[0] !== p[3], after: p[3] === p[4] };
      still.dispose();
      scene.remove(sun); sun.shadow.dispose();
      return out;
    });
    assert.deepEqual([bare.calls16, bare.mixed16, bare.burst16], [bare.calls1, bare.mixed1, bare.burst1]);
    assert.ok(bare.multiDraw && bare.calls16 === 3 && bare.burst16 === 4, JSON.stringify(bare));
    ok(`draw calls of the kit: ${bare.calls1} for 1 stone and ${bare.calls16} for 16 (stone, its shadow, grass), any mix of dressing. A burst adds ${bare.burst16 - bare.calls16}`);
    assert.ok(bare.leak.every((x) => x === 0), "leak " + bare.leak); assert.equal(bare.left, 2);
    ok(`five teardowns leave 0 geometries and 0 textures (in use: ${bare.inUse}), and dispose twice is safe`);
    const s = bare.same;
    assert.ok(!s.empty && !s.broken && s.back && !s.gone && s.again && s.full && s.t5 && s.t30 && s.moving, JSON.stringify(s));
    ok("each dressing looks different, undoing it gives the same pixels, a removed stone comes back the same, a full kit refuses");
    ok("the same tick gives the same pixels in any order");
    assert.deepEqual(bare.cleared, [0, 3]); assert.ok(bare.crowd > 0 && bare.crowd <= chips.bursts * chips.perBurst); assert.equal(bare.afterClear, 0);
    ok(`40 bursts at once stay in the pool of ${chips.bursts * chips.perBurst} pieces. After the end: 0 chips and no extra draw call`);
    assert.ok(bare.reduced.still && bare.reduced.shown && bare.reduced.after);
    ok("reduced motion: chips lie still, then go. No wind");

    // The real cubes on the real kit in the real meadow, through both game cameras.
    const real = await b.page.evaluate(async () => {
      const { T, facts } = lib, out = { blocked: 0, rays: 0, offset: 0, changed: {} };
      const stage = window.stage = await lib.createStage(renderer, { count: 16 });
      const ray = new T.Raycaster(), p = new T.Vector3();
      for (const dressing of facts.states) {
        stage.ids.forEach((id) => stage.kit.dress(id, dressing));
        for (const mode of ["low", "high"]) {
          stage.draw({ mode });
          stage.cubes.forEach(({ mesh }, i) => {
            const want = stage.places[i]; mesh.getWorldPosition(p);
            out.offset = Math.max(out.offset, Math.hypot(p.x - want.x, p.y - facts.core.centre[1], p.z - want.z));
            for (const face of [0, 1, 2, 3, 4, 5]) for (const u of [-0.25, 0, 0.25]) for (const v of [-0.25, 0, 0.25]) { // corners, edges and middle of each face
              const a = Math.floor(face / 2), q = [u, u, u]; q[a] = face % 2 ? 0.2561 : -0.2561; q[(a + 2) % 3] = v;
              p.fromArray(q).applyMatrix4(mesh.matrixWorld).sub(stage.camera.position);
              ray.far = p.length() - 1e-3; ray.set(stage.camera.position, p.normalize());
              const own = ray.intersectObject(mesh).length; // the far side of the cube hides behind the cube itself
              if (own) continue;
              out.rays++;
              out.blocked += ray.intersectObjects([stage.kit.root.children[0], stage.kit.root.children[1]]).length > 0;
            }
          });
        }
      }
      stage.ids.forEach((id) => stage.kit.dress(id, "intact"));
      const view = { mode: "low" };
      out.cut = out.reset = out.lifted = true;
      for (const cube of [stage.cubes[0], stage.cubes[3]]) { // two in the front row, where no hero stands before them
        const whole = shot(view);
        cube.upload(cube.stone.cut(256, 256, 511, 40)); out.cut &&= shot(view) !== whole && cube.stone.removed > 0;
        cube.stone.reset(); cube.upload(new Set()); out.reset &&= shot(view) === whole;
        cube.mesh.visible = false; out.lifted &&= shot(view) !== whole;
        cube.mesh.visible = true;
      }
      stage.dispose();
      return out;
    });
    assert.ok(real.rays > 500, "rays " + real.rays); assert.equal(real.blocked, 0); assert.ok(real.offset < 1e-6);
    ok(`${real.rays} sight lines from both game cameras to 16 cubes in every dressing: the kit blocks 0`);
    assert.ok(real.cut && real.reset && real.lifted);
    ok("the real cube can be cut, reset and taken away on the kit");
    assert.deepEqual(b.problems, []);
    ok("no console error, warning or failed request");
  } finally { await b.close(); }
}

async function bench() {
  const { open } = await import("./browser.mjs");
  const b = await open(), rows = [];
  try {
    for (const count of [1, 16]) {
      await b.page.evaluate(async (count) => { window.stage?.dispose(); window.stage = await lib.createStage(renderer, { count }); renderer.setSize(640, 360, false); }, count);
      for (const mode of ["low", "high"]) rows.push(...await b.page.evaluate(async ([count, mode]) => {
        const gl = renderer.getContext(), px = new Uint8Array(4), phases = ["none", "plinth", "kit", "kit + 16 bursts"], data = phases.map(() => []), info = [], cpu = [];
        for (let i = 0; i < 27; i++) for (const [k, phase] of phases.entries()) { // phases take turns, so a slow moment hits all of them
          stage.show(phase.split(" ")[0]);
          if (k === 3) for (let n = 0; n < 16; n++) stage.kit.burst(stage.ids[n % count], { tick: i });
          stage.seek(i + (k === 3 ? 12 : 0));
          const t = performance.now(), r = stage.draw({ mode });
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // waits for the picture
          if (i > 2) data[k].push(performance.now() - t);
          if (k === 3) { const c = performance.now(); for (let n = 0; n < 20; n++) stage.kit.sample(i + 12); cpu.push((performance.now() - c) / 20); stage.kit.clear(); }
          info[k] = r;
          if (i % 4 === 0) await new Promise((r) => setTimeout(r));
        }
        const q = (a, f) => +a.sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * f))].toFixed(1);
        return phases.map((phase, k) => ({ count, mode, phase, median: q(data[k], 0.5), p95: q(data[k], 0.95), calls: info[k].all, triangles: info[k].triangles, ...(k === 3 && { sampleMs: +cpu.sort((x, y) => x - y)[Math.floor(cpu.length / 2)].toFixed(3) }) }));
      }, [count, mode]));
    }
    const renderer = await b.page.evaluate(() => { const gl = window.renderer.getContext(), x = gl.getExtension("WEBGL_debug_renderer_info"); return gl.getParameter(x.UNMASKED_RENDERER_WEBGL); });
    console.table(rows);
    writeFileSync(join(here, "previews/bench.json"), JSON.stringify({ size: "640x360", frames: 24, renderer, rows }, null, 1) + "\n");
  } finally { await b.close(); }
}
const some = ["--logic", "--browser", "--bench"].some(has);
if (!some || has("--logic")) logic();
if (!some || has("--browser")) await browser();
if (has("--bench")) await bench();

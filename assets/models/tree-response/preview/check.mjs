// Checks the kit. Run one half or both:
//   node preview/check.mjs --logic [--python PATH]     files, poses, timing, rebuild (PATH needs bpy and numpy)
//   node preview/check.mjs --browser                   binding, hand-back, interruption, cleanup, legibility, page
//   node preview/check.mjs --bench                     cost. Run it alone.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { facts, plan, sample, staggerFor } from "../response.js";

const here = fileURLToPath(new URL("..", import.meta.url)), args = process.argv.slice(2), has = (n) => args.includes("--" + n);
const all = !["logic", "browser", "bench"].some(has), read = (f) => readFileSync(join(here, f));
const close = (a, b, e, what) => a.forEach((x, i) => assert(Math.abs(x - b[i]) <= e, `${what}: ${x} is not ${b[i]}`));

function glb(path) {
  const raw = read(path), size = raw.readUInt32LE(12), doc = JSON.parse(raw.subarray(20, 20 + size)), bin = raw.subarray(28 + size);
  const width = { SCALAR: 1, VEC3: 3, VEC4: 4 };
  const rows = (i) => { const a = doc.accessors[i], v = doc.bufferViews[a.bufferView], w = width[a.type]; return Array.from({ length: a.count }, (_, k) => Array.from({ length: w }, (_, c) => bin.readFloatLE(v.byteOffset + 4 * (k * w + c)))); };
  const clips = Object.fromEntries((doc.animations ?? []).map((a) => [a.name, a.channels.map((c) => ({ node: doc.nodes[c.target.node].name, path: c.target.path, times: rows(a.samplers[c.sampler].input).flat(), values: rows(a.samplers[c.sampler].output) }))]));
  return { doc, clips, bytes: raw.length };
}

function logic() {
  const kit = glb("response.glb"), tree = glb("../tree/tree.glb"), poses = JSON.parse(read("../tree/poses.json")).caster;
  const parents = (d) => Object.fromEntries(d.nodes.flatMap((n) => (n.children ?? []).map((k) => [d.nodes[k].name, n.name])));
  assert.deepEqual(parents(kit.doc), parents(tree.doc), "same joints and parents as tree.glb");
  for (const n of kit.doc.nodes) close(n.translation ?? [0, 0, 0], tree.doc.nodes.find((m) => m.name === n.name).translation ?? [0, 0, 0], 1e-6, "pivot of " + n.name);
  assert.deepEqual(Object.keys(kit.clips).sort(), Object.keys(facts.clips).sort());
  const taken = Object.keys(tree.clips);
  const rest = tree.clips.CastWindup.map((c) => [c.node + c.path, c.values[0]]), caster = Object.fromEntries(rest);
  for (const [name, q] of Object.entries(poses)) if (caster[name + "rotation"]) close(caster[name + "rotation"], q, 1e-4, "caster pose");
  let dazed = null, fastest = 0;
  const same = (a, b, what) => { for (const k of Object.keys(a)) { const s = k.endsWith("rotation") && a[k].reduce((t, x, i) => t + x * b[k][i], 0) < 0 ? -1 : 1; close(a[k].map((x) => x * s), b[k], 2e-4, what + " " + k); } };
  for (const [name, spec] of Object.entries(facts.clips)) {
    const clip = kit.clips[name], at = (t) => Object.fromEntries(clip.map((c) => [c.node + c.path, c.values.length === 2 ? c.values[0] : c.values[t]]));
    assert(!taken.includes(name), name + " must not replace a clip of tree.glb");
    assert.deepEqual([...new Set(clip.map((c) => c.node))].sort(), [...facts.clipOwns].sort(), name + " keys every joint it owns and no other");
    assert(clip.every((c) => c.path === "rotation" || !/^(Arm|Fore)/.test(c.node)), "arms only turn");
    assert(clip.every((c) => Math.abs(c.times.at(-1) * 60 - spec.ticks) < 1e-3), name + " length");
    const pose = { caster, get dazed() { return (dazed ??= Object.fromEntries(kit.clips.Dazed.map((c) => [c.node + c.path, c.values[0]]))); } };
    same(at(0), pose[spec.startPose], name + " start");
    same(at(spec.ticks), pose[spec.endPose], name + " end");
    if (spec.loop) for (let t = 0; t <= spec.ticks; t += spec.mayLeaveEvery) same(at(t), pose.dazed, name + " exit " + t);
    if (name !== "Slump") continue;
    for (const c of clip) if (c.path === "rotation") c.values.forEach((q, i) => i && (fastest = Math.max(fastest, 2 * Math.acos(Math.min(1, Math.abs(q.reduce((s, x, k) => s + x * c.values[i - 1][k], 0)))) * 180 / Math.PI)));
  }
  console.log(`clips: ${Object.keys(facts.clips).length} bind to tree.glb by name, all start and end poses match, Dazed is neutral every ${facts.clips.Dazed.mayLeaveEvery} ticks`);

  let checked = 0;
  for (const outcome of ["miss", "glance", "hit"]) for (const reduced of [false, true]) for (const stagger of ["StaggerBack", "StaggerForward"]) for (let within = 0; within <= 240; within++) {
    const p = plan(outcome, { within, reduced, stagger });
    if (outcome === "hit" && within >= facts.timing.minimumWin) assert(p.ticks <= within && p.endPose === "caster", "a win is over in time");
    p.body.forEach((b, i) => assert.equal(b.from, i ? p.body[i - 1].to : 0, "no gap and no overlap"));
    for (let t = 0; t <= p.end + 2; t += within % 24 ? 7 : 1) {
      const s = sample(p, t);
      assert.equal(s.done, t >= p.end);
      if (t < p.ticks) assert(s.clip && s.clip.time >= 0 && s.clip.time <= facts.clips[s.clip.name].ticks / 60 + 1e-9);
      for (const e of s.effects) assert(e.size > 0 && e.size <= 1 && e.time >= 0 && e.time <= facts.effects[e.effect].ticks / 60);
      if (t >= p.end) assert.equal(s.effects.length, 0, "no effect outlives the plan");
      checked++;
    }
  }
  assert.equal(plan("miss").body.length, 0, "a miss never moves the tree"); // in the browser table a miss shows the sway of the running search
  assert.throws(() => plan("win")); assert.throws(() => plan("hit", { stagger: "x" }));
  assert.equal(staggerFor({ x: 0, z: -1 }, { x: 0, z: 1 }), "StaggerBack");
  assert.equal(staggerFor({ x: 0, z: 1 }, { x: 0, z: 1 }), "StaggerForward");
  console.log(`timing: ${checked} moments of 1446 plans, no gaps, no late endings. Reduced motion turns no joint faster than ${fastest.toFixed(1)} degrees per tick`);

  const files = readdirSync(here).filter((f) => f.endsWith(".glb")), run = [...files, "response.js", "response.json"];
  let triangles = 0;
  for (const f of files) for (const m of glb(f).doc.meshes ?? []) for (const p of m.primitives) triangles += glb(f).doc.accessors[p.indices].count / 3;
  console.log(`files: ${(run.reduce((s, f) => s + read(f).length, 0) / 1024).toFixed(0)} KiB raw, ${(run.reduce((s, f) => s + gzipSync(read(f)).length, 0) / 1024).toFixed(0)} KiB with gzip, ${triangles} effect triangles`);
  const at = args.indexOf("--python");
  if (at < 0) return console.log("rebuild: not run, give --python PATH");
  const dir = mkdtempSync(join(tmpdir(), "response-"));
  try {
    for (const f of ["build_response.py", "cubes.py", "response_motion.py"]) cpSync(join(here, f), join(dir, "tree-response", f), { recursive: true });
    for (const f of ["tree.glb", "motion.py"]) cpSync(join(here, "../tree", f), join(dir, "tree", f));
    execFileSync(args[at + 1], ["-B", join(dir, "tree-response/build_response.py")], { stdio: "pipe" });
    for (const f of files) {
      const actual = readFileSync(join(dir, "tree-response", f)), expected = read(f);
      const doc = glb(f).doc, base = 28 + expected.readUInt32LE(12);
      // Platform math varies by a few float32 rounding steps. Normalize only
      // dense animation output samples, never timestamps, geometry or headers.
      for (const animation of doc.animations) for (const {output} of animation.samplers) {
        const a = doc.accessors[output], v = doc.bufferViews[a.bufferView];
        assert.equal(a.componentType, 5126);
        assert(!v.byteStride && !a.byteOffset && !a.sparse);
        assert.equal(v.byteLength, a.count * ({VEC3: 12, VEC4: 16})[a.type]);
        for (let i = base + v.byteOffset; i < base + v.byteOffset + v.byteLength; i += 4) {
          assert(Math.abs(actual.readFloatLE(i) - expected.readFloatLE(i)) <= 2e-7, f + " animation at " + i);
          expected.copy(actual, i, i, i + 4);
        }
      }
      assert(actual.equals(expected), f + " non-animation bytes differ");
    }
    assert(readFileSync(join(dir, "tree-response", "response.json")).equals(read("response.json")));
    console.log("rebuild: animation values within 2e-7, all other bytes identical");
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

const VIEWS = { low: { mode: "low" }, high: { mode: "high" }, rear: { mode: "free", yaw: Math.PI, pitch: 0.35, distance: 12 } };

async function browser() {
  const { open } = await import("./browser.mjs"), b = await open();
  try {
    const result = await b.page.evaluate(async ({ facts, VIEWS }) => {
      const need = (ok, what) => { if (!ok) throw new Error(what); };
      window.stage = await lib.createStage(renderer, {});
      stage.draw({ mode: "low" }); await new Promise((r) => setTimeout(r, 400));
      const joints = [...facts.clipOwns, "Aim"].map((n) => stage.boss.getObjectByName(n));
      const state = () => [stage.boss, ...joints].flatMap((j) => [...j.position.toArray(), ...j.quaternion.toArray(), ...j.scale.toArray()]);
      const gap = (a, b) => Math.max(...a.map((x, i) => Math.abs(x - b[i])));
      const caster = () => { const clip = stage.ghost.userData.clips.find((c) => c.name === "CastWindup"); return clip.tracks.map((t) => [t.name, t.createInterpolant().evaluate(0)]); };
      const r = stage.reaction, go = { flight: { x: 0, z: -1 }, end: { x: 0, y: 1, z: 0 } };
      stage.seek(0, { outcome: "none" }); stage.draw({ mode: "low" });
      const before = state();
      for (const outcome of ["miss", "glance", "hit"]) for (const reduced of [false, true]) for (const dz of [1, -1]) {
        const p = r.start(outcome, { ...go, flight: { x: 0, z: dz }, reduced });
        for (let t = 0; t <= p.end; t++) r.at(t);
        need(!r.at(p.end), "the end is reported");
        need(stage.scene.children.filter((o) => /^Tree(Hit|Glance|Miss|Daze)$/.test(o.children?.[0]?.name ?? o.name) && o.visible).length === 0, "effects are hidden at the end");
        if (p.body.length) for (const [name, want] of caster()) {
          const [node, prop] = name.split("."), got = stage.boss.getObjectByName(node)[prop].toArray(), s = prop === "quaternion" && got.reduce((q, x, i) => q + x * want[i], 0) < 0 ? -1 : 1;
          need(gap(got.map((x) => x * s), [...want]) < 1e-3, `${outcome}: ${name} ends in the caster pose`);
        }
        r.clear();
        need(gap(state(), before) < 1e-7, "clear() restores every joint");
        for (const cut of [0, 1, 5, 17, 40, 70]) { r.start(outcome, { ...go, reduced }); r.at(cut); r.clear(); need(gap(state(), before) < 1e-7, `interrupted at ${cut}`); }
        r.start("hit", go); r.at(9); r.start("glance", go); r.at(3); r.clear();
        need(gap(state(), before) < 1e-7, "a second shot during a reaction");
      }
      let threw = false; try { r.start("hit", { ...go, stagger: "nope" }); } catch { threw = true; } need(threw && gap(state(), before) < 1e-7, "a bad name changes nothing"); r.clear();

      // Any tick can be drawn in any order.
      const url = (t) => { stage.seek(t, { outcome: "hit", from: "front" }); return shot({ mode: "low" }); };
      const first = url(95); url(140); need(url(95) === first, "tick 95 draws the same after a rewind");

      // How much of each hero and of the danger ring stays visible, compared with the same tick without a reaction.
      const gl = renderer.getContext(), W = 640, H = 360;
      const grab = (view) => { renderer.setSize(W, H, false); stage.draw(view); const p = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, p); return p; };
      const diff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) n++; return n; };
      const ring = stage.scene.children.find((o) => o.renderOrder === 5 && o.geometry?.type === "RingGeometry");
      const seen = (view) => { const full = grab(view), out = []; for (const a of stage.actors) { a.g.traverse((n) => { n.userData.was = n.layers.mask; n.layers.mask = 0; }); out.push(diff(full, grab(view))); a.g.traverse((n) => { n.layers.mask = n.userData.was; }); } ring.material.visible = false; out.push(diff(full, grab(view))); ring.material.visible = true; return out; };
      const least = {}, change = {};
      for (const [name, view] of Object.entries(VIEWS)) for (const from of ["front", "behind"]) {
        stage.seek(60, { outcome: "hit", from }); const hit = stage.seek(80, { outcome: "hit", from }) ?? stage.contact;
        const times = [2, 5, 10, 18, 34, 54].map((t) => hit + t), base = [];
        for (const t of times) { stage.seek(t, { outcome: "none", from }); base.push(seen(view)); }
        for (const outcome of ["miss", "glance", "hit"]) {
          let area = 0, crown = 0;
          times.forEach((t, i) => { stage.seek(t, { outcome, from }); if (outcome === "hit") seen(view).forEach((n, k) => { const key = `${name} ${["player 1", "player 2", "ring"][k]}`; if (base[i][k] > 60) (least[key] ??= []).push(Math.round((100 * n) / base[i][k])); }); const on = grab(view), marks = stage.reaction.objects;
            for (const o of marks) o.traverse((n) => n.layers.set(9));
            area += diff(on, grab(view)) / times.length;
            for (const o of marks) o.traverse((n) => n.layers.set(0));
            const tip = joints[0].localToWorld(new lib.T.Vector3(0, 4, 0)).sub(stage.boss.position);
            if (t < stage.contact + (stage.reaction.plan?.ticks ?? 0)) crown = Math.max(crown, Math.hypot(tip.x, tip.z)); });
          const row = ((change[name] ??= {})[outcome] ??= { pixels: 0, crown: 0 });
          row.pixels = Math.max(row.pixels, Math.round(area)); row.crown = Math.max(row.crown, +crown.toFixed(2));
        }
      }
      stage.dispose();
      // Five mount cycles must leave nothing on the GPU.
      for (let i = 0; i < 5; i++) { window.stage = await lib.createStage(renderer, { windfall: false }); stage.seek(82, { outcome: "hit" }); stage.draw({ mode: "low" }); await new Promise((r) => setTimeout(r, 150)); stage.draw({ mode: "low" }); stage.dispose(); }
      const lone = await lib.kitOnly(), without = await lib.kitOnly(false);
      for (const k of ["geometries", "textures"]) lone[k] -= without[k]; // three.js keeps one texture of its own
      return { least: Object.fromEntries(Object.entries(least).map(([k, v]) => [k, [Math.min(...v), v.filter((x) => x < 60).length, v.length]])), change, lone };
    }, { facts, VIEWS });
    console.log("hand-back: 12 full runs, 72 interruptions and 12 second shots leave every joint clean");
    console.log("visible part of the heroes and the ring at 6 moments after a win, least %, moments under 60%, moments: " + JSON.stringify(result.least));
    console.log("size of the reaction: mean pixels of the effects at those 6 moments, and metres that the crown travels: " + JSON.stringify(result.change));
    assert.deepEqual(result.lone, { geometries: 0, textures: 0, joints: true }, "the kit leaves nothing behind");
    for (const [k, v] of Object.entries(result.least)) if (k.endsWith("ring")) assert(v[0] >= 90, k + " stays visible: " + v);
    for (const v of Object.values(result.change)) {
      assert(v.hit.pixels > 1.5 * v.glance.pixels && v.glance.pixels > v.miss.pixels * 0.5, "a win shows more than a glance: " + JSON.stringify(v));
      assert(v.hit.crown > 1.5 * v.glance.crown && v.glance.crown > 1.5 * v.miss.crown, "a win moves the tree more: " + JSON.stringify(v));
    }
    console.log("cleanup: 5 load and dispose cycles of the kit leave 0 geometries and 0 textures");

    await b.page.goto(b.index); // the page itself
    await b.page.waitForFunction(() => window.stage && document.querySelector("#info").textContent !== "Loading", null, { timeout: 60000 });
    for (const text of ["Miss", "Glance", "Partner hit", "No reaction", "Shot from behind", "High", "Rear", "Low", "Grey", "Reduced motion", "Fade like the game", "Pause", "Step"]) {
      await b.page.getByRole("button", { name: text, exact: true }).click();
      await b.page.waitForFunction(() => window.stage);
    }
    await b.page.waitForTimeout(500);
    assert.deepEqual(b.problems, []);
    console.log("page: every control works, no console errors, no missing files");
  } finally { await b.close(); }
}

async function bench() {
  const { open } = await import("./browser.mjs"), b = await open();
  try {
    const rows = await b.page.evaluate(async () => {
      window.stage = await lib.createStage(renderer, {});
      stage.draw({ mode: "low" }); await new Promise((r) => setTimeout(r, 400));
      const gl = renderer.getContext(), px = new Uint8Array(4), out = {}, mid = (a) => a.sort((x, y) => x - y)[a.length >> 1];
      const runs = Object.fromEntries(["none", "miss", "glance", "hit"].map((o) => [o, { ms: [], calls: 0, triangles: 0 }]));
      renderer.setSize(640, 360, false);
      const N = 16;
      for (let round = 0; round < 2; round++) for (const o of Object.keys(runs)) for (let k = 0; k < N; k++) { // in turn, so drift hits all of them
        stage.seek(76 + k * 4, { outcome: o, from: "front" });
        const t = performance.now(), info = stage.draw({ mode: "low", solid: true });
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        if (round || k) runs[o].ms.push(performance.now() - t);
        runs[o].calls = Math.max(runs[o].calls, info.calls); runs[o].triangles = Math.max(runs[o].triangles, info.triangles);
      }
      for (const [o, r] of Object.entries(runs)) out[o] = { median: +mid(r.ms).toFixed(1), calls: r.calls, triangles: r.triangles };
      stage.seek(80, { outcome: "hit" });
      const p = stage.reaction.plan, t = performance.now();
      for (let i = 0; i < 6000; i++) stage.reaction.at(i % p.end);
      out.helperMicroseconds = +((performance.now() - t) / 6).toFixed(1);
      return out;
    });
    console.log("cost at 640x360, low lock, software rendering: " + JSON.stringify(rows));
  } finally { await b.close(); }
}
if (all || has("logic")) logic();
if (all || has("browser")) await browser();
if (all || has("bench")) await bench();
console.log("Checks passed");

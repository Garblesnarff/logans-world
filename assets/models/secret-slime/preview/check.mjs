// node check.mjs [--bench]. Parts run at the same time, each in its own process.
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { repo } from "../../../environments/first-room/preview/server.mjs";
import { open } from "./browser.mjs";

const here = fileURLToPath(new URL("..", import.meta.url)), PARTS = ["numbers", "picture", "red", "production"], part = process.argv.includes("--part") ? process.argv[process.argv.indexOf("--part") + 1] : null;
const ok = (yes, text) => { console.log((yes ? "ok  " : "BAD ") + text); if (!yes) process.exitCode = 1; };
const glb = (file) => { const b = readFileSync(join(here, file)), n = b.readUInt32LE(12), doc = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n); const get = (i) => { const a = doc.accessors[i], v = doc.bufferViews[a.bufferView], w = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type], from = bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0), f = new Float32Array(bin.buffer.slice(from, from + a.count * w * 4)); return Array.from({ length: a.count }, (_, k) => [...f.subarray(k * w, k * w + w)]); }; return { doc, get }; };
if (!part) {
  const codes = await Promise.all([...PARTS, ...(process.argv.includes("--bench") ? ["bench"] : [])].map((name) => new Promise((done) => { const p = spawn(process.execPath, ["--no-warnings", fileURLToPath(import.meta.url), "--part", name]); let t = ""; p.stdout.on("data", (d) => (t += d)); p.stderr.on("data", (d) => (t += d)); p.on("close", (c) => { process.stdout.write(t); done(c); }); })));
  if (codes.some(Boolean)) process.exitCode = 1;
  console.log(process.exitCode ? "FAILED" : "all checks passed");
} else if (part === "numbers") {
  const { facts, planBurst, drawBurst } = await import("../burst.js"), { motion } = await import("../secret-slime.js"), model = glb("slime.glb"), names = Object.keys(facts.clips);
  const track = (clip, node, path) => { const c = model.doc.animations.find((a) => a.name === clip), ch = c.channels.find((x) => model.doc.nodes[x.target.node].name === node && x.target.path === path); return { times: model.get(c.samplers[ch.sampler].input).flat(), rows: model.get(c.samplers[ch.sampler].output) }; };
  const ends = (clip) => Object.fromEntries(["Body", "EyeL", "EyeR", "ShutL", "ShutR", "Mouth", "Lid"].map((n) => [n, ["translation", "rotation", "scale"].map((p) => { const { rows } = track(clip, n, p); return [rows[0], rows.at(-1)]; })]));
  const gap = (a, i, b, j, skip = []) => Math.max(...Object.keys(ends(a)).filter((n) => !skip.includes(n)).flatMap((n) => ends(a)[n].flatMap((r, p) => r[i].map((v, k) => Math.abs(v - ends(b)[n][p][j][k])))));
  ok(names.every((n) => ["", "Calm"].every((c) => Math.abs(track(n + c, "Body", "scale").times.at(-1) * 60 - facts.clips[n].ticks) < 1e-3 || (n === "Explode" && c))), "every clip has its reduced version, with the same length: " + names.map((n) => n + " " + facts.clips[n].ticks).join(", ") + ". Only ExplodeCalm is longer (16)");
  for (const c of ["", "Calm"]) ok(["Hidden", "Idle"].every((n) => gap(n + c, 0, n + c, 1) < 1e-3) && ["Wake", "Hop", "Turn", "SafeHit"].every((n) => gap(n + c, 1, "Idle" + c, 0, ["Lid"]) < 1e-3) && gap("Hidden" + c, 1, "Wake" + c, 0) < 1e-3 && gap("Hop" + c, 0, "Idle" + c, 0, ["Lid"]) < 1e-3, `clips${c} join without a jump, and the loops close`);
  { const { rows } = track("Hop", "Body", "translation"), high = rows.map((r) => r[1]), air = high.map((y, i) => (y > 0.02 ? i : -1)).filter((i) => i >= 0); ok(air[0] >= facts.hop.leave && air.at(-1) <= facts.hop.land && Math.abs(Math.max(...high) - facts.hop.height) < 0.01, `the hop is in the air from tick ${air[0]} to ${air.at(-1)}, inside the cues ${facts.hop.leave} and ${facts.hop.land}, ${Math.max(...high).toFixed(2)} m high`); }
  { const b = model.doc.nodes.find((n) => n.name === "Body"), prims = model.doc.meshes[b.mesh].primitives, red = [], green = []; for (const p of prims) { const at = model.get(p.attributes.POSITION), a = model.doc.accessors[p.attributes.COLOR_0]; const bytes = readFileSync(join(here, "slime.glb")), start = 28 + bytes.readUInt32LE(12) + (model.doc.bufferViews[a.bufferView].byteOffset ?? 0) + (a.byteOffset ?? 0), size = a.componentType === 5126 ? 4 : a.componentType === 5123 ? 2 : 1, wide = model.doc.bufferViews[a.bufferView].byteStride ?? size * { VEC3: 3, VEC4: 4 }[a.type], one = (i, k) => size === 4 ? bytes.readFloatLE(start + i * wide + k * 4) : size === 2 ? bytes.readUInt16LE(start + i * wide + k * 2) / 65535 : bytes[start + i * wide + k] / 255;
      at.forEach(([x, y, z], i) => { if (Math.hypot(x, z) < 0.3) return; const turn = Math.abs(Math.atan2(x, z) * 180 / Math.PI), [r, g, bl] = [0, 1, 2].map((k) => one(i, k)); if (r > 0.4 && g < 0.2) red.push(turn); else if (g > 0.25 && r < 0.4 && bl < 0.3) green.push(turn); }); }
    ok(red.length > 200 && green.length > 200 && Math.max(...red) <= facts.redSide.arc / 2 + 8 && Math.min(...green) >= facts.redSide.arc / 2 - 8, `outside the middle, red is within ${Math.max(...red).toFixed(0)} degrees of straight back and green starts at ${Math.min(...green).toFixed(0)}: the arc in the JSON is ${facts.redSide.arc / 2} to each side`); }
  ok(motion("Hop", 0) === 0 && motion("Hop", facts.hop.leave) === 0 && motion("Hop", facts.hop.land) === 1 && motion("Turn", facts.turn.to) === 1, "motion() stands still in the wind-up and is complete on the landing");
  { const at = { x: 1, y: 0.5, z: 2, yaw: 1 }, p = planBurst(7, at, 1, () => null); let low = 9; for (let t = 0; t < 300; t++) drawBurst((k, s, x, y, z, a, b, c, size) => { if (size > 0.002) low = Math.min(low, y); }, { at, drops: p, seed: 7 }, t, false); ok(JSON.stringify(p) === JSON.stringify(planBurst(7, at, 1, () => null)) && low >= 0.49 && Math.max(...p.map((d) => d.ticks)) <= facts.burst.dropsLand, `the same seed gives the same explosion. Lowest piece ${(low - 0.5).toFixed(2)} m from the floor`); }
  const code = ["secret-slime.js", "burst.js"].map((f) => readFileSync(join(here, f), "utf8")).join("\n");
  ok(!/Date\.|performance\.|Math\.random|requestAnimationFrame|setTimeout|localStorage/.test(code), "the kit reads no clock and no random number");
  const files = readdirSync(join(here, "captures")).map((f) => [f, statSync(join(here, "captures", f)).size]), all = files.reduce((a, [, s]) => a + s, 0);
  ok(files.every(([, s]) => s < 600 * 1024) && all < 2 * 1024 * 1024, `captures: ${Math.round(all / 1024)} KB, none above 600 KB`);
} else if (part === "production") {
  const { build, preview } = await import(pathToFileURL(join(repo, "apps/web/node_modules/vite/dist/node/index.js")).href);
  const out = mkdtempSync(join(tmpdir(), "slime-")), root = mkdtempSync(join(repo, "apps/web/.slime-"));
  try {
    writeFileSync(join(root, "index.html"), '<link rel="icon" href="data:,"><script type="module" src="./main.js"></script>');
    writeFileSync(join(root, "main.js"), `import * as T from "three"; import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js"; import { createSecretSlime } from ${JSON.stringify(join(here, "secret-slime.js"))};
      const kit = await createSecretSlime(T, GLTFLoader), r = new T.WebGLRenderer(), s = new T.Scene(), c = new T.PerspectiveCamera(50, 1, .1, 50); c.position.set(0, 2, -5); c.lookAt(0, .5, 0); s.add(kit.root, new T.HemisphereLight(0xffffff, 0x888888, 3));
      kit.place(0, { x: 0, z: 0 }); kit.play(0, "Idle", { tick: 0 }); kit.burst({ tick: 0, at: { x: 1, z: 0 } }); kit.view(c); kit.sample(20); r.render(s, c); document.title = "drawn " + r.info.render.triangles + " " + Object.keys(kit.read().shown).length;`);
    await build({ root, configFile: false, logLevel: "error", build: { outDir: out, emptyOutDir: true, target: "esnext" } });
    const files = readdirSync(join(out, "assets")).filter((f) => f.endsWith(".glb"));
    const server = await preview({ root, configFile: false, logLevel: "error", build: { outDir: out }, preview: { port: 0, host: "127.0.0.1" } });
    const b = await open(), page = await b.page.context().browser().newPage();
    await page.goto("http://127.0.0.1:" + server.httpServer.address().port); await page.waitForFunction(() => document.title.startsWith("drawn"), null, { timeout: 30000 });
    const title = await page.title(); ok(["slime", "effects"].every((n) => files.some((f) => f.startsWith(n))) && +title.split(" ")[1] > 5000 && +title.split(" ")[2] === 3, `a Vite production build emits ${files.join(", ")} and the built page draws (${title.split(" ")[1]} triangles)`);
    await b.close(); await server.close();
  } finally { rmSync(out, { recursive: true, force: true }); rmSync(root, { recursive: true, force: true }); }
} else {
  const b = await open(), ask = (f, a) => b.page.evaluate(f, a);
  if (part === "picture") {
    const r = await ask(async () => {
      window.stage = await lib.createStage(renderer); const { kit } = stage, view = { mode: "low" }, out = {}, put = (clip, t = 1000) => { kit.place(0, { x: 0, z: -6, yaw: 2 }); kit.play(0, clip, { tick: t }); }; stage.tick = 0; stage.draw(view); await new Promise((r) => setTimeout(r, 400));
      const at = (t) => { stage.tick = 1000; const s = kit.sample; kit.sample = () => s(t); const p = shot(view, [320, 180]); kit.sample = s; return p; }, before = at(1000);
      put("RedHit"); const ticks = [4, 20, 33, 45, 70, 200], a = ticks.map((t) => at(1000 + t)), c = [...ticks].reverse().map((t) => at(1000 + t)).reverse(); out.order = a.every((x, i) => x === c[i]) && new Set(a).size === ticks.length; out.after = at(1000 + 330) === before; kit.clear(); out.clear = at(1000) === before;
      put("Wake"); const w = at(1000 + 54 + 30); kit.clear(); put("Idle", 1054); out.chain = at(1084) === w; kit.clear();
      out.cost = {}; for (const [n, clip, t] of [["hidden", "Hidden", 20], ["idle", "Idle", 0], ["safe hit", "SafeHit", 4], ["explosion", "RedHit", 45]]) { kit.clear(); stage.tick = 1000 + t; const none = stage.draw(view); put(clip); const full = stage.draw(view); out.cost[n] = [full.all - none.all, full.allTriangles - none.allTriangles]; }
      kit.clear(); for (let i = 0; i < 5; i++) kit.burst({ tick: 0, at: { x: i - 2, z: -5 } }); kit.sample(20); out.pool = [kit.read().bursts, kit.read().shown.Goo]; kit.clear();
      out.bad = 0; for (const f of [() => kit.play(0, "Dance", { tick: 0 }), () => kit.play(0, "Idle", {}), () => kit.play(9, "Idle", { tick: 0 }), () => kit.place(0, { x: NaN, z: 0 }), () => kit.play(0, "Explode", { tick: 0 })]) try { f(); } catch { out.bad++; } kit.clear();
      const T = lib.T, r2 = new T.WebGLRenderer(), cam = new T.PerspectiveCamera(50, 1, 0.1, 50); cam.position.set(0, 2, -5); cam.lookAt(0, 0.5, 0); out.freed = []; for (let i = 0; i < 4; i++) { const s = new T.Scene(), k = await lib.createSecretSlime(T, lib.GLTFLoader); s.add(k.root, new T.HemisphereLight()); k.place(0, { x: 0, z: 0 }); k.place(1, { x: 1, z: 0 }); k.play(0, "Hidden", { tick: 0 }); k.play(1, "RedHit", { tick: 0 }); for (const t of [0, 20, 40, 170]) { k.sample(t); r2.render(s, cam); } k.dispose(); r2.renderLists.dispose(); out.freed.push([r2.info.memory.geometries, r2.info.memory.textures]); }
      return out;
    });
    ok(r.order, "six ticks give six pictures, and the same pictures in the other order"); ok(r.after && r.clear, "when the drops are gone, and after clear(), the room is as before, pixel for pixel"); ok(r.chain, "after Wake the slime idles by itself");
    ok(r.pool[0] === 2 && r.pool[1] === 48, "five explosions use the two places of the pool"); ok(r.bad === 5, "a wrong clip, a missing tick, a wrong slime, a wrong place and a direct Explode are refused");
    ok(r.freed.every((g) => g[0] === 0 && g[1] === r.freed[0][1]), "four builds and teardowns leave " + JSON.stringify(r.freed) + " geometries and textures"); ok(Object.values(r.cost).every(([c, t]) => c <= 14 && t < 22000), "draw calls and triangles that the kit adds " + JSON.stringify(r.cost));
  } else if (part === "red") {
    const r = await ask(async () => {
      window.stage = await lib.createStage(renderer); const { kit } = stage, gl = renderer.getContext(), size = [640, 360], out = {}; stage.reset([{ x: -1.3, z: -4.3 }, { x: 1.4, z: -4.2 }]); stage.tick = 50; stage.draw(); await new Promise((r) => setTimeout(r, 400)); renderer.setSize(...size, false);
      const pixels = (v) => { stage.draw(v); const p = new Uint8Array(size[0] * size[1] * 4); gl.readPixels(0, 0, ...size, gl.RGBA, gl.UNSIGNED_BYTE, p); return p; };
      for (const mode of ["low", "high"]) { kit.clear(); const none = pixels({ mode }), row = []; for (let k = 0; k < 8; k++) { kit.place(0, { x: 0, z: -6, yaw: Math.PI * (1 + k / 4) }); kit.play(0, "Idle", { tick: 50 }); const p = pixels({ mode }); let red = 0, all = 0; for (let i = 0; i < p.length; i += 4) { if (Math.abs(p[i] - none[i]) + Math.abs(p[i + 1] - none[i + 1]) + Math.abs(p[i + 2] - none[i + 2]) < 40) continue; all++; if (p[i] > 1.5 * p[i + 1] && p[i] > 1.5 * p[i + 2] && p[i] > 90) red++; } row.push([red, all]); } out[mode] = row; } return out; });
    const share = Object.fromEntries(Object.entries(r).map(([m, row]) => [m, row.map(([a, n]) => Math.round((100 * a) / n))]));
    console.log("    [red pixels, all pixels of the slime] at 640 x 360, from the face (0) in steps of 45 degrees", JSON.stringify(r)); console.log("    red in per cent", JSON.stringify(share));
    for (const m of ["low", "high"]) ok(r[m][4][0] > 3 * r[m][0][0] && r[m][3][0] > 2 * r[m][0][0] && r[m][4][0] > 100, `${m} camera: ${r[m][4][0]} red pixels from behind, ${r[m][0][0]} from the front`);
  } else { // bench
    const r = await ask(async () => { window.stage = await lib.createStage(renderer); const { kit } = stage, gl = renderer.getContext(), px = new Uint8Array(4), out = {}; renderer.setSize(640, 360, false); stage.draw(); await new Promise((r) => setTimeout(r, 400));
      const run = (n, f) => { const list = []; for (let k = 0; k < n; k++) { const t = performance.now(); f(k); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); list.push(performance.now() - t); } list.sort((a, b) => a - b); return { median: +list[n >> 1].toFixed(1), p95: +list[Math.floor(n * 0.95)].toFixed(1) }; };
      run(10, () => stage.draw({ mode: "low" })); out.without = run(50, (k) => { stage.tick = k; stage.draw({ mode: "low" }); }); for (const i of [0, 1]) { kit.place(i, { x: i * 2 - 1, z: -6 }); kit.play(i, "RedHit", { tick: 0 }); } run(10, (k) => { stage.tick = k * 5; stage.draw({ mode: "low" }); }); out.twoSlimesExplode = run(50, (k) => { stage.tick = k * 3; stage.draw({ mode: "low" }); }); out.sampleOnly = run(300, (k) => kit.sample(k)); return out; });
    console.log("    ms per frame, SwiftShader, 640 x 360", JSON.stringify(r)); writeFileSync(join(here, "captures/bench.json"), JSON.stringify({ renderer: "SwiftShader", size: [640, 360], ms: r }, null, 1) + "\n");
  }
  ok(!b.problems.length, part + ": no console error, warning or failed request" + (b.problems.length ? " " + b.problems.slice(0, 3) : "")); await b.close();
}

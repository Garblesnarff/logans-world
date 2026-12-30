// node check.mjs. The parts run at the same time, each in its own process. The frame time comes last, alone.
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { repo } from "../../../environments/first-room/preview/server.mjs";
import { open } from "./browser.mjs";

const here = fileURLToPath(new URL("..", import.meta.url)), PARTS = ["numbers", "picture", "seen", "production"], part = process.argv.includes("--part") ? process.argv.at(-1) : null;
const ok = (yes, text) => { console.log((yes ? "ok  " : "BAD ") + text); if (!yes) process.exitCode = 1; };
const run = (name) => new Promise((done) => { const p = spawn(process.execPath, ["--no-warnings", fileURLToPath(import.meta.url), "--part", name]); let t = ""; p.stdout.on("data", (d) => (t += d)); p.stderr.on("data", (d) => (t += d)); p.on("close", (c) => { process.stdout.write(t); done(c); }); });
if (!part) {
  const codes = [...(await Promise.all(PARTS.map(run))), await run("time")];
  if (codes.some(Boolean)) process.exitCode = 1;
  console.log(process.exitCode ? "FAILED" : "all checks passed");
} else if (part === "numbers") {
  const facts = JSON.parse(readFileSync(join(here, "dragon.json"), "utf8")), bytes = readFileSync(join(here, "dragon.glb")), n = bytes.readUInt32LE(12), doc = JSON.parse(bytes.subarray(20, 20 + n)), bin = bytes.subarray(28 + n), names = Object.keys(facts.clips);
  const get = (i) => { const a = doc.accessors[i], v = doc.bufferViews[a.bufferView], w = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type], from = bin.byteOffset + v.byteOffset, small = a.componentType === 5122, f = small ? Float32Array.from(new Int16Array(bin.buffer.slice(from, from + a.count * w * 2)), (x) => x / 32767) : new Float32Array(bin.buffer.slice(from, from + a.count * w * 4)); return Array.from({ length: a.count }, (_, k) => [...f.subarray(k * w, k * w + w)]); };
  const tracks = (clip) => { const c = doc.animations.find((a) => a.name === clip); return c.channels.map((ch) => ({ key: doc.nodes[ch.target.node].name + "." + ch.target.path, times: get(c.samplers[ch.sampler].input).flat(), rows: get(c.samplers[ch.sampler].output) })); };
  const apart = (a, b) => (a.length === 4 ? 1 - Math.abs(a.reduce((s, v, k) => s + v * b[k], 0)) : Math.max(...a.map((v, k) => Math.abs(v - b[k]))));
  ok(names.length === 13 && names.every((c) => ["", "Calm"].every((x) => { const all = tracks(c + x).flatMap((t) => t.times); return Math.abs(Math.max(...all) * 60 - facts.clips[c].ticks) < 1e-3; })), "13 clips, each with a reduced version of the same length: " + names.map((c) => c + " " + facts.clips[c].ticks).join(", "));
  const pose = (c, end) => Object.fromEntries(tracks(c).map((t) => [t.key, t.rows.at(end ? -1 : 0)])), same = (a, b) => Object.keys(a).every((k) => k.startsWith("Eyes") || apart(a[k], b[k]) < 2e-3);
  for (const x of ["", "Calm"]) ok(names.every((c) => { const f = facts.clips[c], next = f.loop ? c : f.next; return next === null || same(pose(c + x, true), pose(next + x, false)); }), `each clip${x} ends in the first pose of the loop after it`);
  ok(names.every((c) => { const stamps = new Set(tracks(c).flatMap((t) => t.times.map((s) => Math.round(s * 60)))); return Object.values(facts.cues[c]).every((t) => t <= facts.clips[c].ticks && stamps.has(t)); }), "every cue has a key of its own: " + JSON.stringify(facts.cues));
  const { Breath: b, Tail: t } = facts.attacks, c = facts.cues;
  ok(b.tell[1] === c.Breath.fire && b.strike[1] === c.Breath.stop && t.tell[1] === c.Tail.strike && t.strike[1] === c.Tail.stop && b.tell[1] >= 60 && t.tell[1] >= 40, `the tells and strikes are the cues: fire ${b.tell[1]} ticks of warning, tail ${t.tell[1]}`);
  ok(b.reach / (b.tell[1] / 60) < 8, `out of the fire in time: a hero who walks 4 m/s goes ${((4 * b.tell[1]) / 60).toFixed(1)} m in the tell. The half width of the fire at its end is ${(b.reach * Math.sin((b.arc / 2) * Math.PI / 180)).toFixed(1)} m`);
  ok(facts.bounds.min[1] === 0 && facts.bounds.height > 3 * 1.2 && facts.bounds.height < 4.2, `his soles are on the floor. He is ${facts.bounds.height} m high: ${(facts.bounds.height / 1.73).toFixed(1)} heroes`);
  ok(["dragon.js", "mars.js", "fx.js"].every((f) => !/Date\.|performance\.|Math\.random|requestAnimationFrame|setTimeout|localStorage/.test(readFileSync(join(here, f), "utf8"))), "the kits read no clock and no random number");
  const size = (f) => statSync(join(here, f)).size, files = readdirSync(join(here, "captures")).map((f) => [f, size("captures/" + f)]), sum = files.reduce((a, [, s]) => a + s, 0);
  ok(sum < 2 * 1024 ** 2 && files.every(([, s]) => s < 600 * 1024), `captures ${Math.round(sum / 1024)} KB, moving preview ${Math.round(files.find(([f]) => f === "moving.webp")[1] / 1024)} KB. Models: ${["dragon", "effects", "mars"].map((f) => f + " " + Math.round(size(f + ".glb") / 1024) + " KB").join(", ")}`);
} else if (part === "production") {
  const { build, preview } = await import(pathToFileURL(join(repo, "apps/web/node_modules/vite/dist/node/index.js")).href), out = mkdtempSync(join(tmpdir(), "dragon-")), root = mkdtempSync(join(repo, "apps/web/.dragon-"));
  try {
    writeFileSync(join(root, "index.html"), '<link rel="icon" href="data:,"><script type="module" src="./main.js"></script>');
    writeFileSync(join(root, "main.js"), `import * as T from "three"; import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js"; import { createDragon } from ${JSON.stringify(join(here, "dragon.js"))}; import { createMars } from ${JSON.stringify(join(here, "mars.js"))};
      const d = await createDragon(T, GLTFLoader), m = await createMars(T, GLTFLoader, { modules: [{ name: "FloorA", x: 0, z: 0 }], pools: [{ x: 3, z: 0 }], springs: [{ x: -3, z: 0 }] }), r = new T.WebGLRenderer(), s = new T.Scene(), c = new T.PerspectiveCamera(50, 1, .1, 50); c.position.set(0, 4, 10); c.lookAt(0, 1.5, 0); s.add(d.root, m.root, new T.HemisphereLight(0xffffff, 0x888888, 3));
      d.place({ x: 0, z: 0 }); d.play("Breath", { tick: 0 }); m.mix(0, { tick: 0 }); for (const k of [d, m]) { k.view(c); k.sample(80); } r.render(s, c); document.title = "drawn " + r.info.render.triangles;`);
    await build({ root, configFile: false, logLevel: "error", build: { outDir: out, emptyOutDir: true, target: "esnext" } });
    const files = readdirSync(join(out, "assets")).filter((f) => f.endsWith(".glb")), server = await preview({ root, configFile: false, logLevel: "error", build: { outDir: out }, preview: { port: 0, host: "127.0.0.1" } }), b = await open(), page = await b.page.context().browser().newPage();
    await page.goto("http://127.0.0.1:" + server.httpServer.address().port); await page.waitForFunction(() => document.title.startsWith("drawn"), null, { timeout: 30000 }); const n = +(await page.title()).split(" ")[1];
    ok(["dragon", "effects", "mars"].every((f) => files.some((x) => x.startsWith(f))) && n > 12000, `a Vite production build emits ${files.join(", ")} and the built page draws (${n} triangles)`); await b.close(); await server.close();
  } finally { rmSync(out, { recursive: true, force: true }); rmSync(root, { recursive: true, force: true }); }
} else {
  const b = await open();
  if (part === "picture") {
    const r = await b.page.evaluate(async () => {
      const stage = await lib.createStage(renderer), { dragon: d, mars: m } = stage, { T, facts, fireAt, turnAt } = lib, view = { mode: "low" }, out = {}; renderer.setSize(320, 180, false);
      const at = (t) => { const s = [d.sample, m.sample], tick = stage.tick; d.sample = () => s[0](t); m.sample = () => s[1](t); stage.draw(view); [d.sample, m.sample] = s; stage.tick = tick; return renderer.domElement.toDataURL(); }, before = at(0), put = () => d.place(lib.DRAGON);
      put(); d.play("Idle", { tick: 900 }); d.play("Breath", { tick: 1000 }); m.mix(0, { tick: m.pour({ tick: 1000, from: { x: 8, y: 0.6, z: -3 }, to: { x: 4.6, y: 0.2, z: -1.6 } }) }); d.heal({ tick: 1040, from: stage.HEAL });
      const ticks = [1003, 1030, 1064, 1090, 1131, 1170], a = ticks.map(at), c = [...ticks].reverse().map(at).reverse(); out.order = a.every((x, i) => x === c[i]) && new Set(a).size === ticks.length; d.clear(); m.clear(); out.clear = at(0) === before;
      const find = (n) => { let x; d.root.traverse((o) => { if (o.name === n) x = o; }); return x; };
      put(); d.play("Stomp", { tick: 0 }); d.sample(30); const leg = () => find("LegL").quaternion.x, x = leg(); d.play("Stomp", { tick: 30, rate: 1.6 }); d.sample(30); out.phase = Math.abs(leg() - x); d.clear();
      put(); d.play("Exit", { tick: 0 }); d.sample(99); const seen = find("Dragon").parent.visible; d.sample(101); out.exit = seen && !find("Dragon").parent.visible; d.clear();
      let tip = 0; { put(); d.play("Tail", { tick: -100 }); d.clear(); d.place({ x: 0, y: 0, z: 0 }); d.play("Tail", { tick: 0 }); const v = new T.Vector3(); for (let t = 44; t <= 64; t++) { d.sample(t); const n = find("Tail3"); n.updateWorldMatrix(true, false); const p = n.geometry.attributes.position; for (let i = 0; i < p.count; i += 4) { v.fromBufferAttribute(p, i).applyMatrix4(n.matrixWorld); tip = Math.max(tip, Math.hypot(v.x, v.z)); } } } out.tail = [tip, facts.attacks.Tail.reach]; d.clear();
      { let most = 0, far = 0; const o = new T.Matrix4(), v = new T.Vector3(); d.place({ x: 0, y: 0, z: 0 }); d.play("Breath", { tick: 0 }); for (let t = 60; t < 130; t++) { d.sample(t); const f = d.root.children.find((q) => q.name === "Blob"); for (let i = 0; i < f.count; i++) { f.getMatrixAt(i, o); v.setFromMatrixPosition(o); if (v.y > 0.5) continue; most = Math.max(most, Math.abs(Math.atan2(-v.x, -v.z)) * 180 / Math.PI); far = Math.max(far, Math.hypot(v.x, v.z)); } } out.fire = [most, far]; d.clear(); }
      out.pure = fireAt(60) === null && fireAt(82).angle === 22 && Math.abs(fireAt(128).angle + 22) < 1e-9 && fireAt(129) === null && turnAt(0) === 0 && turnAt(40) === 1;
      out.cost = {}; stage.tick = 1000; d.clear(); m.clear(); const none = stage.draw(view); for (const [n, clip, t] of [["idle", "Idle", 10], ["fire", "Breath", 95], ["tail", "Tail", 56], ["stuck", "Stuck", 20]]) { d.clear(); put(); d.play(clip, { tick: 1000 - t }); const f = stage.draw(view); out.cost[n] = [f.calls - none.calls, f.triangles - none.triangles]; } d.clear(); m.root.visible = false; const bare = stage.draw(view); m.root.visible = true; out.cost["Mars patch"] = [none.calls - bare.calls, none.triangles - bare.triangles];
      out.bad = 0; for (const f of [() => d.play("Dance", { tick: 0 }), () => d.play("Idle"), () => d.place({ x: NaN, z: 0 }), () => d.play("Stomp", { tick: 0, rate: 0 }), () => d.play("Hurt", { tick: 0, then: "Tail" }), () => d.heal({ tick: 0 }), () => m.mix(4, { tick: 0 }), () => m.pour({ tick: 0, from: {} })]) try { f(); } catch { out.bad++; }
      const r2 = new T.WebGLRenderer(), cam = new T.PerspectiveCamera(50, 1, 0.1, 50); cam.position.set(0, 4, 9); out.freed = []; for (let i = 0; i < 3; i++) { const s = new T.Scene(), k = await lib.createDragon(T, lib.GLTFLoader), q = await lib.createMars(T, lib.GLTFLoader, { modules: [{ name: "RockS", x: 1, z: 1 }], pools: [{ x: 0, z: 0 }], springs: [{ x: 2, z: 0 }] }); s.add(k.root, q.root, new T.HemisphereLight()); k.place({ x: 0, z: 0 }); k.play("Breath", { tick: 0 }); q.mix(0, { tick: 0 }); for (const t of [0, 40, 80]) { k.sample(t); q.sample(t); r2.render(s, cam); } k.dispose(); q.dispose(); out.freed.push([r2.info.memory.geometries, r2.info.memory.textures]); }
      return out;
    });
    ok(r.order && r.clear, "six ticks give six pictures, and the same pictures in the other order. After clear() the place is as before, pixel for pixel");
    ok(r.phase < 0.02 && r.exit && r.pure, "a new walking speed keeps the feet where they are, he is gone after Exit, and fireAt and turnAt give the numbers of the JSON");
    ok(Math.abs(r.tail[0] - r.tail[1]) < 0.15, `the tail reaches ${r.tail[0].toFixed(2)} m, the JSON says ${r.tail[1]} m`); ok(r.fire[0] <= 30.5 && r.fire[1] <= 5, `all fire near the floor is inside the warning: ${r.fire[0].toFixed(1)} of 30 degrees, ${r.fire[1].toFixed(2)} of 5 m`);
    ok(r.bad === 8, "eight wrong calls are refused"); ok(r.freed.every((f) => f[0] === 0), "three builds and teardowns leave no geometry"); ok(Object.values(r.cost).every(([c, t]) => c <= 60 && t < 60000), "draw calls and triangles that he adds, with shadows: " + JSON.stringify(r.cost));
  } else if (part === "time") {
    const r = await b.page.evaluate(async () => {
      const stage = await lib.createStage(renderer), { dragon: d, mars: m } = stage, gl = renderer.getContext(), px = new Uint8Array(4), ms = { empty: [], Mars: [], idle: [], fire: [] }; renderer.setSize(640, 360, false); stage.tick = 1000;
      const set = { empty() { d.clear(); m.root.visible = false; }, Mars() { d.clear(); m.root.visible = true; }, idle() { m.root.visible = true; d.clear(); d.place(lib.DRAGON); d.play("Idle", { tick: 990 }); }, fire() { d.clear(); d.place(lib.DRAGON); d.play("Breath", { tick: 905 }); } };
      for (let i = 0; i < 26; i++) for (const n of Object.keys(ms)) { set[n](); const t = performance.now(); stage.draw({ mode: "low" }); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (i > 5) ms[n].push(performance.now() - t); }
      return Object.fromEntries(Object.entries(ms).map(([n, l]) => [n, +l.sort((a, b) => a - b)[10].toFixed(1)]));
    });
    ok(r.fire > 0, "middle frame time in ms at 640 x 360, in turn on one machine without a graphics card. empty: heroes and tree without the Mars patch: " + JSON.stringify(r));
  } else { // seen: he fits in the picture, and his colours and his tells show
    const r = await b.page.evaluate(async () => {
      const stage = await lib.createStage(renderer), { dragon: d } = stage, { T } = lib, gl = renderer.getContext(), v = new T.Vector3(), out = { fit: {}, body: {}, tell: {} }, mid = (stage.heroes[0].at.z + stage.heroes[1].at.z) / 2, z = mid - lib.facts.attacks.Breath.reach; stage.tick = 1000;
      const pose = (c, t, yaw = Math.PI) => { d.clear(); if (!c) return; d.place({ x: 0, z, yaw }); d.play(c, { tick: 1000 - t }); };
      for (const [shape, w, h] of [["16:9", 640, 360], ["9:16", 360, 640], ["19:9", 760, 360]]) for (const mode of ["low", "high"]) for (const [c, t, yaw = Math.PI] of [["Idle", 10], ["Breath", 48], ["Breath", 54], ["Tail", 34], ["Healed", 42], ["Idle", 10, 0], ["Breath", 54, 0], ["Tail", 34, 0], ["Idle", 10, 1.57], ["Breath", 54, 1.57], ["Tail", 34, 1.57]]) {
        renderer.setSize(w, h, false); pose(c, t, yaw); stage.draw({ mode }); let top = -9, side = 0, all = 0, inside = 0; d.root.traverse((n) => { if (!n.isMesh || n.isInstancedMesh || !n.visible || !n.geometry.attributes.normal) return; const p = n.geometry.attributes.position; for (let i = 0; i < p.count; i += 2) { v.fromBufferAttribute(p, i).applyMatrix4(n.matrixWorld).project(stage.camera); top = Math.max(top, v.y); side = Math.max(side, Math.abs(v.x)); all++; if (v.y < 1 && Math.abs(v.x) < 1) inside++; } });
        out.fit[`${shape} ${mode} ${c} ${t} ${yaw === 0 ? "back" : yaw < 3 ? "side" : "front"}`] = [+top.toFixed(2), +side.toFixed(2), Math.round((1000 * inside) / all) / 10];
      }
      const w = 640, h = 360; renderer.setSize(w, h, false); const read = (mode) => { stage.draw({ mode }); const p = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, p); return p; }, diff = (p, q, i) => Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]);
      for (const mode of ["low", "high"]) for (const [side, yaw] of [["front", Math.PI], ["side", Math.PI / 2], ["behind", 0]]) {
        pose(null); const none = read(mode); pose("Idle", 10, yaw); const idle = read(mode); let all = 0, teal = 0, gold = 0, top = 0, low = h; for (let i = 0; i < idle.length; i += 4) if (diff(idle, none, i) > 60) { const [R, G, B] = [idle[i], idle[i + 1], idle[i + 2]]; if (B > R * 1.3) teal++; else if (R > 140 && G > 110) gold++; else continue; all++; const y = Math.floor(i / 4 / w); top = Math.max(top, y); low = Math.min(low, y); }
        out.body[`${mode} ${side}`] = { high: top - low + 1, pixels: all, teal, gold }; for (const [c, t] of [["Breath", 48], ["Tail", 34]]) { pose(c, t, yaw); const p = read(mode); let n = 0; for (let i = 0; i < p.length; i += 4) if (diff(p, idle, i) > 60) n++; out.tell[`${mode} ${side} ${c}`] = n; }
      }
      return out;
    });
    const fit = Object.entries(r.fit); console.log("    top, side (1 is the edge of the picture), percent of him inside:", JSON.stringify(r.fit));
    ok(fit.every(([n, [top, , inside]]) => top < 1 && inside > (n.startsWith("9:16") ? 90 : 99.9)), `when the heroes stand at the end of his fire, he is in the picture in both cameras, lying and standing. Highest point ${Math.max(...fit.map(([, f]) => f[0]))}`);
    console.log("    at 640 x 360:", JSON.stringify(r.body)); ok(Object.values(r.body).every((q) => q.high >= 60 && q.teal > 500 && q.gold > 200), "blue-green body and gold wings against the red ground, from three sides, in both cameras");
    ok(Object.values(r.tell).every((n) => n > 1500), "pixels that change between idle and the tell: " + JSON.stringify(r.tell));
  }
  ok(!b.problems.length, part + ": no console error, warning or failed request" + (b.problems.length ? " " + b.problems.slice(0, 3) : "")); await b.close();
}

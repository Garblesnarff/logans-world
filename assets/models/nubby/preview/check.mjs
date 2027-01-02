// node check.mjs. The parts run at the same time, each in its own process.
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { repo } from "../../../environments/first-room/preview/server.mjs";
import { open } from "./browser.mjs";

const here = fileURLToPath(new URL("..", import.meta.url)), PARTS = ["numbers", "picture", "seen", "production"], part = process.argv.includes("--part") ? process.argv.at(-1) : null;
const ok = (yes, text) => { console.log((yes ? "ok  " : "BAD ") + text); if (!yes) process.exitCode = 1; };
if (!part) {
  const codes = await Promise.all(PARTS.map((name) => new Promise((done) => { const p = spawn(process.execPath, ["--no-warnings", fileURLToPath(import.meta.url), "--part", name]); let t = ""; p.stdout.on("data", (d) => (t += d)); p.stderr.on("data", (d) => (t += d)); p.on("close", (c) => { process.stdout.write(t); done(c); }); })));
  if (codes.some(Boolean)) process.exitCode = 1;
  console.log(process.exitCode ? "FAILED" : "all checks passed");
} else if (part === "numbers") {
  const { coinAt, facts } = await import("../nubby.js"), bytes = readFileSync(join(here, "nubby.glb")), n = bytes.readUInt32LE(12), doc = JSON.parse(bytes.subarray(20, 20 + n)), bin = bytes.subarray(28 + n), names = Object.keys(facts.clips);
  const get = (i) => { const a = doc.accessors[i], v = doc.bufferViews[a.bufferView], w = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type], from = bin.byteOffset + v.byteOffset, f = new Float32Array(bin.buffer.slice(from, from + a.count * w * 4)); return Array.from({ length: a.count }, (_, k) => [...f.subarray(k * w, k * w + w)]); };
  const tracks = (clip) => { const c = doc.animations.find((a) => a.name === clip); return c.channels.map((ch) => ({ key: doc.nodes[ch.target.node].name + "." + ch.target.path, times: get(c.samplers[ch.sampler].input).flat(), rows: get(c.samplers[ch.sampler].output) })); };
  const apart = (a, b) => (a.length === 4 ? 1 - Math.abs(a.reduce((s, v, k) => s + v * b[k], 0)) : Math.max(...a.map((v, k) => Math.abs(v - b[k]))));
  ok(names.join() === "Idle,Walk,Run,Punch,Drop,Cheer,Scared,Sit" && names.every((c) => ["", "Calm"].every((x) => Math.abs(tracks(c + x)[0].times.at(-1) * 60 - facts.clips[c].ticks) < 1e-3)), "eight clips, each with a reduced version of the same length: " + names.map((c) => c + " " + facts.clips[c].ticks).join(", "));
  for (const x of ["", "Calm"]) { const idle = Object.fromEntries(tracks("Idle" + x).map((t) => [t.key, t.rows[0]])); ok(names.every((c) => tracks(c + x).every((t) => (facts.clips[c].loop ? apart(t.rows[0], t.rows.at(-1)) : /^(Eyes|Mouth)/.test(t.key) ? 0 : Math.max(apart(t.rows[0], idle[t.key]), apart(t.rows.at(-1), idle[t.key]))) < 2e-3)), `loops${x} close, and Punch${x} and Drop${x} start and end in the idle pose`); }
  for (const x of ["", "Calm"]) { const { times, rows } = tracks("Drop" + x).find((t) => t.key === "TailCoin.scale"), size = (tick) => { const k = times.findIndex((t) => t * 60 > tick - 0.01); return rows[k < 0 ? rows.length - 1 : k][0]; }; ok(size(facts.cues.Drop.coin - 1) > 0.9 && size(facts.cues.Drop.coin) < 0.05, `Drop${x}: the coin of the tail goes on tick ${facts.cues.Drop.coin}, when the thrown coin appears`); }
  ok(facts.bounds.min[1] === 0 && facts.bounds.height > 0.9 && facts.bounds.height < 1.1, `his soles are on the floor. He is ${facts.bounds.height} m high: ${Math.round((100 * facts.bounds.height) / 1.72)}% of a hero`);
  const c = { from: { x: 0, y: 0.5, z: 0 }, to: { x: 1, y: 0, z: 1 } }, path = Array.from({ length: 200 }, (_, t) => coinAt(c, t)), rest = facts.coin.radius + 0.04;
  ok(path.every((p) => p.y >= rest - 1e-6) && Math.abs(path[facts.coin.land].y - rest) < 1e-6 && path[facts.coin.rest].x === 1 && path.slice(1).every((p, i) => Math.hypot(p.x - path[i].x, p.y - path[i].y, p.z - path[i].z) < 0.2), `the coin touches the floor on tick ${facts.coin.land}, lies still on tick ${facts.coin.rest}, never goes into the floor and never jumps`);
  ok(!/Date\.|performance\.|Math\.random|requestAnimationFrame|setTimeout|localStorage/.test(readFileSync(join(here, "nubby.js"), "utf8")), "the kit reads no clock and no random number");
  const files = readdirSync(join(here, "captures")).map((f) => [f, statSync(join(here, "captures", f)).size]);
  ok(files.every(([, s]) => s < 600 * 1024), `captures ${Math.round(files.reduce((a, [, s]) => a + s, 0) / 1024)} KB, moving preview ${Math.round(files.find(([f]) => f === "moving.webp")[1] / 1024)} KB, none above 600 KB. Models: nubby ${Math.round(bytes.length / 1024)} KB, coin ${Math.round(statSync(join(here, "coin.glb")).size / 1024)} KB`);
} else if (part === "production") {
  const { build, preview } = await import(pathToFileURL(join(repo, "apps/web/node_modules/vite/dist/node/index.js")).href), out = mkdtempSync(join(tmpdir(), "nubby-")), root = mkdtempSync(join(repo, "apps/web/.nubby-"));
  try {
    writeFileSync(join(root, "index.html"), '<link rel="icon" href="data:,"><script type="module" src="./main.js"></script>');
    writeFileSync(join(root, "main.js"), `import * as T from "three"; import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js"; import { createNubby } from ${JSON.stringify(join(here, "nubby.js"))};
      const kit = await createNubby(T, GLTFLoader), r = new T.WebGLRenderer(), s = new T.Scene(), c = new T.PerspectiveCamera(50, 1, .1, 50); c.position.set(0, 2, 4); c.lookAt(0, .5, 0); s.add(kit.root, new T.HemisphereLight(0xffffff, 0x888888, 3));
      kit.place(0, { x: 0, z: 0 }); kit.play(0, "Drop", { tick: 0 }); kit.view(c); kit.sample(30); r.render(s, c); document.title = "drawn " + r.info.render.triangles + " " + kit.read().coins.length;`);
    await build({ root, configFile: false, logLevel: "error", build: { outDir: out, emptyOutDir: true, target: "esnext" } });
    const files = readdirSync(join(out, "assets")).filter((f) => f.endsWith(".glb")), server = await preview({ root, configFile: false, logLevel: "error", build: { outDir: out }, preview: { port: 0, host: "127.0.0.1" } }), b = await open(), page = await b.page.context().browser().newPage();
    await page.goto("http://127.0.0.1:" + server.httpServer.address().port); await page.waitForFunction(() => document.title.startsWith("drawn"), null, { timeout: 30000 }); const title = (await page.title()).split(" ");
    ok(["nubby", "coin"].every((n) => files.some((f) => f.startsWith(n))) && +title[1] > 2000 && title[2] === "1", `a Vite production build emits ${files.join(", ")} and the built page draws (${title[1]} triangles, 1 coin)`); await b.close(); await server.close();
  } finally { rmSync(out, { recursive: true, force: true }); rmSync(root, { recursive: true, force: true }); }
} else {
  const b = await open();
  if (part === "picture") {
    const r = await b.page.evaluate(async () => {
      const stage = await lib.createStage(renderer), { nubby: k } = stage, view = { mode: "low" }, out = {}; renderer.setSize(320, 180, false); stage.tick = 1000; stage.stand([{ x: -1.7, z: -5 }, { x: 1.9, z: -4.8 }]); stage.draw(view); await new Promise((r) => setTimeout(r, 500));
      const at = (t) => { const s = k.sample; k.sample = () => s(t); stage.draw(view); k.sample = s; return renderer.domElement.toDataURL(); }, before = at(0), put = () => k.place(0, { x: 0, z: -4.6, yaw: 2.8 });
      put(); k.play(0, "Idle", { tick: 900 }); const id = k.play(0, "Drop", { tick: 1000 }); k.take(id, { tick: 1100, to: { x: -1.7, y: 1, z: -5 } }); const ticks = [1002, 1012, 1024, 1040, 1070, 1110], a = ticks.map(at), c = [...ticks].reverse().map(at).reverse();
      out.order = a.every((x, i) => x === c[i]) && new Set(a).size === ticks.length; out.gone = (at(1130), k.read().coins.length === 0); out.twice = !k.take(id, { tick: 1200, to: { x: 0, z: 0 } }); k.clear(); out.clear = at(0) === before;
      put(); k.play(0, "Walk", { tick: 0 }); k.sample(30); const leg = () => { let q; k.root.traverse((n) => { if (n.name === "LegL") q = n.quaternion.x; }); return q; }, x = leg(); k.play(0, "Walk", { tick: 30, rate: 2 }); k.sample(30); out.phase = Math.abs(leg() - x); k.clear();
      { // the reach of the punch, from the corners of the drawn glove: his own space, so that he may look anywhere
        const { T } = lib, hit = lib.facts.cues.Punch.hit, v = new T.Vector3(), yaw = 0.7, at = { x: 1.5, z: -4 }, far = (t) => { k.sample(t); let most = 0; k.root.updateMatrixWorld(true); k.root.traverse((n) => { if (n.name !== "ArmR" || !n.geometry) return; const p = n.geometry.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(n.matrixWorld); most = Math.max(most, -(v.x - at.x) * Math.sin(yaw) - (v.z - at.z) * Math.cos(yaw)); } }); return most; };
        k.clear(); k.place(0, { ...at, yaw }); k.play(0, "Punch", { tick: 0 }); const ticks = Array.from({ length: 39 }, (_, t) => far(t)); out.punch = { hit, atHit: ticks[hit], tick: ticks.indexOf(Math.max(...ticks)), rest: ticks[0] }; k.clear(); }
      put(); k.play(0, "Run", { tick: 0 }); k.sample(20); const y = leg(); k.play(0, "Sit", { tick: 20 }); let most = 0, was = y; for (let t = 20; t < 40; t++) { k.sample(t); most = Math.max(most, Math.abs(leg() - was)); was = leg(); } out.blend = most; k.clear();
      out.cost = {}; const none = stage.draw(view); for (const [n, clip, t] of [["idle", "Idle", 0], ["punch", "Punch", 18], ["drop", "Drop", 40]]) { put(); k.clear(); put(); k.play(0, clip, { tick: 1000 - t }); const f = stage.draw(view); out.cost[n] = [f.all - none.all, f.allTriangles - none.allTriangles]; }
      for (let i = 0; i < 40; i++) k.coin({ tick: 900, from: { x: 0, y: 1, z: -4 }, to: { x: (i % 8) - 4, z: -4 } }); const many = stage.draw(view); out.cost["and 24 coins"] = [many.all - none.all, many.allTriangles - none.allTriangles]; out.pool = k.read().coins.length; k.clear();
      out.bad = 0; for (const f of [() => k.play(0, "Dance", { tick: 0 }), () => k.play(0, "Idle"), () => k.play(3, "Idle", { tick: 0 }), () => k.place(0, { x: NaN, z: 0 }), () => k.play(0, "Walk", { tick: 0, rate: 0 }), () => k.play(0, "Punch", { tick: 0, then: "Drop" })]) try { f(); } catch { out.bad++; }
      const { T } = lib; let loads = 0; class Count extends lib.GLTFLoader { loadAsync(u) { loads++; return super.loadAsync(u); } } // a loader of its own: the kit of the stage keeps the first load
      const r2 = new T.WebGLRenderer(), cam = new T.PerspectiveCamera(50, 1, 0.1, 50); cam.position.set(0, 2, 5); out.freed = []; for (let i = 0; i < 3; i++) { const s = new T.Scene(), kit = await lib.createNubby(T, Count, { nubbies: 2 }); s.add(kit.root, new T.HemisphereLight()); for (const j of [0, 1]) { kit.place(j, { x: j, z: 0 }); kit.play(j, j ? "Drop" : "Punch", { tick: 0 }); } for (const t of [0, 18, 30]) { kit.sample(t); r2.render(s, cam); } kit.dispose(); out.freed.push(r2.info.memory.geometries); }
      { loads = 0; const r3 = new T.WebGLRenderer(), s = new T.Scene(), kits = await Promise.all([{ coins: 1 }, {}].map((o) => lib.createNubby(T, Count, o))); out.one = { loads }; s.add(new T.HemisphereLight(), ...kits.map((k) => k.root)); for (const k of kits) { k.place(0, { x: 0, z: 0 }); k.play(0, "Idle", { tick: 0 }); k.sample(1); } r3.render(s, cam); kits[0].dispose(); kits[0].dispose(); r3.render(s, cam); out.one.first = r3.info.render.triangles > 500 ? 0 : 1;
        kits[1].dispose(); out.one.left = r3.info.memory.geometries; loads = 0; (await lib.createNubby(T, Count)).dispose(); out.one.again = loads; r3.dispose(); }
      return out;
    });
    const { punch } = JSON.parse(readFileSync(join(here, "nubby.json"), "utf8")), over = r.punch.atHit - punch.reach;
    ok(r.punch.hit === punch.hit && r.punch.tick === punch.hit && Math.abs(r.punch.atHit - punch.mesh.atHit) < 0.005 && over >= 0 && over < 0.08 && r.punch.atHit - r.punch.rest > 0.3, `the drawn glove is the farthest forward on tick ${r.punch.tick}, the hit: ${r.punch.atHit.toFixed(3)} m, measured on the mesh. The JSON says ${punch.mesh.atHit} m, and a reach of ${punch.reach} m to the middle of its front`);
    ok(r.order, "six ticks give six pictures, and the same pictures in the other order"); ok(r.gone && r.twice && r.clear, "a coin is taken once and is then gone; after clear() the room is as before, pixel for pixel");
    ok(r.phase < 0.02 && r.blend < 0.35, `a new walking speed keeps the feet where they are (${r.phase.toFixed(3)}), and one clip goes over into the next: at most ${r.blend.toFixed(2)} in one tick`); ok(r.pool === 24, "40 coins use the 24 places of the pool"); ok(r.bad === 6, "six wrong calls are refused");
    ok(r.freed.every((g) => g === 0), "three builds and teardowns leave no geometry"); ok(r.one.loads === 2 && r.one.first === 0 && r.one.again === 2 && r.one.left === 0, "two kits at one time need one load of nubby.glb and coin.glb. The second still draws when the first is gone, and the last one frees all"); ok(Object.values(r.cost).every(([c, t]) => c <= 40 && t < 30000), "draw calls and triangles that the kit adds, with shadows: " + JSON.stringify(r.cost));
  } else { // seen: how many pixels he has, and whether his colour stands out from the ground
    for (const place of ["meadow", "room"]) {
      const r = await b.page.evaluate(async (place) => {
        const stage = await lib.createStage(renderer, place), { nubby: k } = stage, gl = renderer.getContext(), w = 640, h = 360, z = place === "meadow" ? 1.6 : -4.6, out = {}; renderer.setSize(w, h, false); stage.stand([{ x: -1.7, z }, { x: 1.9, z }]); stage.tick = 100; stage.draw({ mode: "low" }); await new Promise((r) => setTimeout(r, 900));
        const read = (v) => { stage.draw(v); const p = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, p); return p; };
        for (const mode of ["low", "high"]) for (const [side, yaw] of [["front", Math.PI], ["back", 0]]) { k.clear(); const none = read({ mode }); k.place(0, { x: 0, z, yaw }); k.play(0, "Idle", { tick: 100 }); const p = read({ mode }); let all = 0, green = 0, black = 0, grey = 0, apart = 0, top = h, low = 0; for (let i = 0; i < p.length; i += 4) { const [R, G, B] = [p[i], p[i + 1], p[i + 2]], d = Math.abs(R - none[i]) + Math.abs(G - none[i + 1]) + Math.abs(B - none[i + 2]); if (d < 40) continue; all++; apart += d; const y = Math.floor(i / 4 / w), most = Math.max(R, G, B), least = Math.min(R, G, B); top = Math.min(top, y); low = Math.max(low, y); if (G > 1.25 * R && G > 1.25 * B && G > 70) green++; else if (most < 100) black++; else if (most - least < 60) grey++; } out[`${mode} ${side}`] = { height: low - top + 1, all, green: Math.round((100 * green) / all), black: Math.round((100 * black) / all), grey: Math.round((100 * grey) / all), apart: Math.round(apart / all) }; }
        stage.dispose(); return out;
      }, place);
      console.log(`    ${place} at 640 x 360`, JSON.stringify(r)); ok(Object.values(r).every((v) => v.green >= 10 && v.black >= 25 && v.height >= 24 && v.apart >= 90), `${place}: black (under 100 of 255) and green from the front and from behind, in both cameras, and clear of the ground`);
    }
  }
  ok(!b.problems.length, part + ": no console error, warning or failed request" + (b.problems.length ? " " + b.problems.slice(0, 3) : "")); await b.close();
}

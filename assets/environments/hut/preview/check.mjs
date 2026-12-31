// node check.mjs. The parts run at the same time, each in its own process.
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { repo } from "./server.mjs";
import { open } from "./browser.mjs";

const here = fileURLToPath(new URL("..", import.meta.url)), PARTS = ["numbers", "picture", "seen", "moths", "production"], part = process.argv.includes("--part") ? process.argv.at(-1) : null;
const ok = (yes, text) => { console.log((yes ? "ok  " : "BAD ") + text); if (!yes) process.exitCode = 1; };
const read = (f) => readFileSync(join(here, f));
if (!part) {
  const codes = await Promise.all(PARTS.map((name) => new Promise((done) => { const p = spawn(process.execPath, ["--no-warnings", fileURLToPath(import.meta.url), "--part", name]); let t = ""; p.stdout.on("data", (d) => (t += d)); p.stderr.on("data", (d) => (t += d)); p.on("close", (c) => { process.stdout.write(t); done(c); }); })));
  if (codes.some(Boolean)) process.exitCode = 1;
  console.log(process.exitCode ? "FAILED" : "all checks passed");
} else if (part === "numbers") {
  const L = JSON.parse(read("hut.json")), module = read("layout.js").toString().split("export default ")[1].trim().slice(0, -1), src = read("hut.js").toString(), code = src.slice(src.indexOf("export function free"), src.indexOf("export async function createHut")).replace("export ", "");
  ok(JSON.stringify(JSON.parse(module)) === JSON.stringify(L), "layout.js and hut.json hold the same numbers");
  const free = new Function("layout", code + "; return free;")(L), step = 0.1, key = (i, j) => i + "," + j, seen = new Set([key(0, 60)]), todo = [[0, 60]]; // walk from the gate over a grid
  while (todo.length) { const [i, j] = todo.pop(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = key(i + a, j + b); if (!seen.has(k) && free({ x: (i + a) * step, z: (j + b) * step })) { seen.add(k); todo.push([i + a, j + b]); } } }
  const reach = (p) => [[0, 0], [1, 0], [0, 1], [1, 1]].some(([a, b]) => seen.has(key(Math.floor(p.x / step) + a, Math.floor(p.z / step) + b))), near = (p, d) => [...Array(16)].some((_, k) => reach({ x: p.x + Math.cos(k * 0.3927) * d, z: p.z + Math.sin(k * 0.3927) * d }));
  const inside = [...seen].filter((k) => { const [i, j] = k.split(",").map((n) => n * step); return Math.abs(i) <= 3.3 && j < -0.35 && j > -7.4; }).length;
  ok(L.heal.every(reach) && L.beds.every((b) => near(b, 1.6)) && L.nubby.every((n) => near(n, 1.6)) && ["wood-pile", "trade", "golden-pickaxe"].every((s) => near(L.sockets[s], 2.1)), `a hero walks from the gate through the door to both places to heal, both beds, Nubby and all three sockets. Free floor inside: ${(inside * step * step).toFixed(1)} square metres`);
  ok(![...seen].some((k) => { const [i, j] = k.split(",").map((n) => n * step); return Math.hypot(i - L.yard.x, j - L.yard.z) > 12.5; }) && ![...seen].some((k) => { const [i, j] = k.split(",").map((n) => n * step); return Math.abs(j) < 0.1 && Math.abs(i) > 1.1 && Math.abs(i) < 4.4; }), "no hero walks through the front wall or out over the fence");
  ok(Math.hypot(L.heal[0].x - L.heal[1].x, L.heal[0].z - L.heal[1].z) >= 2 * 0.42, "both heroes can stand on the rug at the same time"); ok(L.door.width >= 2 * 2 * 0.42 + 0.4, `two heroes fit side by side in the door (${L.door.width} m)`);
  ok(["hut.js", "moths.js"].every((f) => !/Date\.|performance\.|Math\.random|requestAnimationFrame|setTimeout|localStorage/.test(read(f))), "the kit reads no clock and no random number");
  const files = readdirSync(join(here, "captures")).map((f) => [f, statSync(join(here, "captures", f)).size]), all = files.reduce((a, [, s]) => a + s, 0); ok(all < 2e6 && files.every(([, s]) => s < 600 * 1024), `captures ${Math.round(all / 1024)} KB, moving preview ${Math.round(files.find(([f]) => f === "moving.webp")[1] / 1024)} KB. Model ${Math.round(read("hut.glb").length / 1024)} KB`);
} else if (part === "production") {
  const { build, preview } = await import(pathToFileURL(join(repo, "apps/web/node_modules/vite/dist/node/index.js")).href), out = mkdtempSync(join(tmpdir(), "hut-")), root = mkdtempSync(join(repo, "apps/web/.hut-"));
  try {
    writeFileSync(join(root, "index.html"), '<link rel="icon" href="data:,"><script type="module" src="./main.js"></script>');
    writeFileSync(join(root, "main.js"), `import * as T from "three"; import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js"; import { createHut } from ${JSON.stringify(join(here, "hut.js"))};
      const hut = await createHut(T, GLTFLoader), r = new T.WebGLRenderer(), s = new T.Scene(), c = new T.PerspectiveCamera(50, 1, .1, 90); c.position.set(0, 6, 14); c.lookAt(0, 1, -3); s.add(hut.root, new T.HemisphereLight(0xffffff, 0x888888, 1)); hut.show("inside"); hut.view(c, [{ x: 0, z: -3 }]); hut.sample(30); r.render(s, c); document.title = "drawn " + r.info.render.triangles + " " + r.info.render.calls;`);
    await build({ root, configFile: false, logLevel: "error", build: { outDir: out, emptyOutDir: true, target: "esnext" } });
    const files = readdirSync(join(out, "assets")).filter((f) => f.endsWith(".glb")), server = await preview({ root, configFile: false, logLevel: "error", build: { outDir: out }, preview: { port: 0, host: "127.0.0.1" } }), b = await open(), page = await b.page.context().browser().newPage();
    await page.goto("http://127.0.0.1:" + server.httpServer.address().port); await page.waitForFunction(() => document.title.startsWith("drawn"), null, { timeout: 40000 }); const title = (await page.title()).split(" ");
    ok(files.length === 1 && files[0].startsWith("hut") && read("hut.glb").equals(readFileSync(join(out, "assets", files[0]))) && +title[1] > 20000, `a Vite production build emits ${files[0]} with the same bytes, and the built page draws it (${title[1]} triangles, ${title[2]} draw calls)`); await b.close(); await server.close();
  } finally { rmSync(out, { recursive: true, force: true }); rmSync(root, { recursive: true, force: true }); }
} else {
  const b = await open();
  if (part === "picture") {
    const r = await b.page.evaluate(async () => {
      const stage = await lib.createStage(renderer, { nubby: false }), { hut } = stage, out = {}, wait = (ms) => new Promise((r) => setTimeout(r, ms)); renderer.setSize(320, 180, false); stage.draw(); await wait(500);
      const at = (t) => { stage.tick = t; stage.draw(); return renderer.domElement.toDataURL(); }, before = at(1000); hut.door("open", { tick: 1000 }); const off = hut.show("inside", { tick: 1010 }), well = hut.heal(0, { tick: 1100 }); stage.stand({ x: -0.6, z: -4.9 }, { x: 0.6, z: -4.9 });
      const ticks = [1005, 1020, 1040, 1080, 1150, 1200, 1300], a = ticks.map(at), c = [...ticks].reverse().map(at).reverse(); out.order = a.every((x, i) => x === c[i]) && new Set(a).size === ticks.length; out.cues = [off - 1010, well - 1100]; hut.clear(); stage.stand({ x: -1.2, z: 3.6 }, { x: 1.2, z: 3.9 }); out.clear = at(1000) === before;
      hut.show("inside", { tick: 1000 }); at(1030); hut.show("outside", { tick: 1030 }); const x = at(1030); hut.clear(); hut.show("inside", { tick: 1000 }); out.turn = at(1030) === x; hut.clear();
      out.bad = 0; for (const f of [() => hut.show("roof"), () => hut.door("ajar"), () => hut.heal(2, { tick: 0 }), () => hut.heal(0, {}), () => hut.show("inside", { tick: NaN }), () => hut.view(null, [{ x: NaN, z: 0 }])]) try { f(); } catch { out.bad++; }
      const { T } = lib, r2 = new T.WebGLRenderer(), cam = new T.PerspectiveCamera(50, 1, 0.1, 50); cam.position.set(0, 5, 14); out.freed = []; for (let i = 0; i < 3; i++) { const s = new T.Scene(), kit = await lib.createHut(T, lib.GLTFLoader); s.add(kit.root); kit.show("inside"); kit.heal(0, { tick: 0 }); kit.sample(40); r2.render(s, cam); kit.dispose(); out.freed.push([r2.info.memory.geometries, r2.info.memory.textures]); }
      return out;
    });
    ok(r.order, "seven ticks give seven pictures, and the same pictures in the other order"); ok(r.clear, "after clear() the picture is as before, pixel for pixel"); ok(r.turn, "the roof turns round in the middle of its way with no jump"); ok(r.cues.join() === "48,90", "cues: the roof is off 48 ticks after the call, 'healed' comes 90 ticks after the call");
    ok(r.bad === 6, "six wrong calls are refused"); ok(r.freed.every(([g, t]) => g === 0 && t <= 1), "three builds and teardowns leave no geometry. Textures: " + r.freed.map(([, t]) => t)); // one is the empty texture of Three
  } else if (part === "seen") { // how much of each hero shows: the picture with the hut against the hero alone
    const r = await b.page.evaluate(async () => {
      const stage = await lib.createStage(renderer, { nubby: false }), { hut, scene, sky, heroes } = stage, gl = renderer.getContext(), { T } = lib, out = {}, flat = [new T.MeshBasicMaterial({ color: 0xff00ff }), new T.MeshBasicMaterial({ color: 0x00ffff })]; stage.draw(); await new Promise((r) => setTimeout(r, 500));
      heroes.forEach((h, i) => h.g.traverse((n) => { if (n.isMesh) { n.material = flat[i]; if (n.geometry.type === "RingGeometry") n.visible = false; } })); scene.fog = null;
      const count = (w, h) => { const p = new Uint8Array(w * h * 4), n = [0, 0]; gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, p); for (let i = 0; i < p.length; i += 4) { if (p[i] > 250 && p[i + 1] < 5 && p[i + 2] > 250) n[0]++; if (p[i] < 5 && p[i + 1] > 250 && p[i + 2] > 250) n[1]++; } return n; };
      const door = new T.Vector3(); let frames = 0;
      for (const [size, w, h] of [["wide", 640, 360], ["tall", 300, 640]]) for (const [cam, view] of [["low", {}], ["high", { mode: "high" }], ["low from behind", { yaw: Math.PI }], ["high from behind", { mode: "high", yaw: Math.PI }]]) { renderer.setSize(w, h, false); let worst = 1, sum = 0, n = 0, way = 0;
        for (const p of [[-0.6, -4.9, 0.6, -4.9], [-2.6, -1, 2.6, -1], [-1.6, -2.5, 1.2, -5], [-1.9, -6.2, 1.9, -3.9], [0, -0.8, -3, -3.6]]) { hut.clear(); hut.show("inside"); hut.door("open"); stage.tick = 1000 + 37 * n; stage.stand({ x: p[0], z: p[1] }, { x: p[2], z: p[3] });
          hut.root.visible = false; stage.draw(view); const alone = count(w, h); hut.root.visible = true; stage.draw(view); const real = count(w, h); real.forEach((v, i) => { const s = v / alone[i]; worst = Math.min(worst, s); sum += s; }); n++;
          door.set(0, 0, -0.2).project(stage.camera); if (Math.abs(door.x) < 1 && Math.abs(door.y) < 1) way++; }
        out[size + ", " + cam] = { worst: Math.round(100 * worst), mean: Math.round((50 * sum) / n), door: way + " of " + n }; }
      return out;
    });
    console.log("    share of a hero that shows, in %", JSON.stringify(r)); const front = Object.entries(r).filter(([k]) => !k.includes("behind")).map(([, v]) => v), back = Object.entries(r).filter(([k]) => k.includes("behind")).map(([, v]) => v);
    ok(front.every((v) => v.worst >= 60 && v.mean >= 80), "from the front, both heroes show in both cameras, wide and tall, at five pairs of places"); ok(back.every((v) => v.worst >= 40 && v.mean >= 65), "from behind, the back wall opens and both heroes show"); ok(Object.entries(r).filter(([k]) => k.startsWith("wide")).every(([, v]) => v.door === "5 of 5"), "the way out is in the picture at every place, on a wide screen");
  } else {
    const r = await b.page.evaluate(async () => {
      const stage = await lib.createStage(renderer, { nubby: false, moths: 1600, outside: false }), { hut, scene } = stage, { T } = lib, gl = renderer.getContext(), out = { cost: {} }; renderer.setSize(640, 360, false); hut.show("inside"); hut.door("open"); stage.stand({ x: -1.3, z: -3.4 }, { x: 1.2, z: -3.1 }); stage.draw(); await new Promise((r) => setTimeout(r, 500));
      const time = () => { const t = []; for (let i = 0; i < 14; i++) { stage.tick++; const a = performance.now(); stage.draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); t.push(performance.now() - a); } return t.sort((a, b) => a - b)[7]; };
      for (const n of [0, 100, 400, 1600, 400, 0]) { hut.moths.mesh.visible = n > 0; hut.moths.count = n || 1; const f = stage.draw(), ms = time(); (out.cost[n] ??= { calls: f.calls, triangles: f.triangles, ms: [] }).ms.push(+ms.toFixed(1)); }
      hut.moths.count = 400; hut.moths.mesh.visible = true; // only the moths, from the front and from above
      const own = new T.Scene(), front = new T.OrthographicCamera(-5, 5, 8, -2, 0.1, 40); own.background = new T.Color(0xffffff); front.position.set(0, 0, 20); own.add(hut.moths.mesh); renderer.setSize(500, 500, false);
      const pixels = (cam) => { const p = new Uint8Array(1e6), l = []; renderer.render(own, cam); gl.readPixels(0, 0, 500, 500, gl.RGBA, gl.UNSIGNED_BYTE, p); for (let i = 0; i < 250000; i++) if (p[4 * i] < 250 || p[4 * i + 1] < 250 || p[4 * i + 2] < 250) l.push([((i % 500) + 0.5) / 50 - 5, (Math.floor(i / 500) + 0.5) / 50]); return l; };
      const half = (y) => { const L = [[3.95, 0], [3.42, 1.2], [2.3, 2.75], [1.05, 4.75], [0, 6.5]]; for (let i = 1; i < 5; i++) if (y <= L[i][1]) return L[i - 1][0] + ((L[i][0] - L[i - 1][0]) * (y - L[i - 1][1])) / (L[i][1] - L[i - 1][1]); return 0; };
      let far = 0, all = 0, under = 0; for (let k = 0; k < 24; k++) { hut.view(null, []); hut.sample(k * 97); for (const [x, y] of pixels(front)) { all++; if (y - 2 < -0.03) under++; if (Math.abs(x) > half(Math.max(0, y - 2)) + 0.12) far++; } } out.walls = [far / all, under / all];
      const top = new T.OrthographicCamera(-5, 5, 9, -1, 0, 1.85); top.position.y = 1.9; top.rotation.x = -Math.PI / 2; // looks down from 1.9 m to just over the floor
      const close = (x, z) => { let n = 0; for (let k = 0; k < 12; k++) { hut.sample(500 + k * 61); n += pixels(top).filter(([a, b]) => Math.hypot(a - x, 1 - b - z) < 0.5).length; } return n; };
      out.near = []; for (const [x, z] of [[-2.7, -4.6], [2.7, -5.2], [0, -4]]) { hut.view(null, []); const none = close(x, z); hut.view(null, [{ x, z, ride: false }]); out.near.push([none, close(x, z)]); }
      return out;
    });
    console.log("    moths: draw calls, triangles and ms for one frame (software renderer, 640 x 360, two runs for 0 and 400)", JSON.stringify(r.cost));
    ok(r.cost[400].calls - r.cost[0].calls === 1 && r.cost[1600].calls === r.cost[400].calls, `400 moths are one draw call and ${r.cost[400].triangles - r.cost[0].triangles} triangles. 1,600 are one draw call too`); ok(r.walls[0] < 0.01 && r.walls[1] < 0.002, `the moths stay in the room: ${(100 * r.walls[0]).toFixed(2)}% of their pixels are outside the walls, ${(100 * r.walls[1]).toFixed(2)}% in the floor`);
    const [a, c] = r.near.reduce(([a, c], [x, y]) => [a + x, c + y], [0, 0]); ok(a > 200 && c < a * 0.25, `a hero comes and the moths go: moth pixels within 0.5 m of three places, ${a} before and ${c} after`);
  }
  ok(!b.problems.length, part + ": no console error, warning or failed request" + (b.problems.length ? " " + b.problems.slice(0, 3) : "")); await b.close();
}

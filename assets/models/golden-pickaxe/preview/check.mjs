// Checks for the golden pickaxe: node check.mjs [--bench]   The parts run side by side; the speed test runs alone at the end.
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { repo } from "../../../environments/first-room/preview/server.mjs";
import { open } from "./browser.mjs";

const here = fileURLToPath(new URL("..", import.meta.url)), PARTS = ["room", "meadow", "body", "production"], part = process.argv[process.argv.indexOf("--part") + 1];
const ok = (test, text) => { console.log((test ? "ok  " : "FAIL ") + text); if (!test) process.exitCode = 1; };
const run = (name) => new Promise((done) => { const p = spawn(process.execPath, ["--no-warnings", fileURLToPath(import.meta.url), "--part", name]); let t = ""; p.stdout.on("data", (d) => (t += d)); p.stderr.on("data", (d) => (t += d)); p.on("close", (c) => { process.stdout.write(t); done(c); }); });

if (!process.argv.includes("--part")) {
  const source = readFileSync(join(here, "golden-pickaxe.js"), "utf8");
  ok(!/Date|performance|Math\.random|requestAnimationFrame|setTimeout|clock\./.test(source), "the kit reads no clock and no random number");
  const { planStrike, chipAt, effects, mining } = await import("../golden-pickaxe.js");
  const chips = planStrike(9, 0).map((c) => [0, 10, 30, 50, 71].map((a) => chipAt(c, a, 0.75)));
  ok(chips.flat().every((p) => p && p.y > -0.75) && planStrike(9, 0).every((c) => chipAt(c, effects.end, 0.75) === null), "chips stay above the floor and all are gone after " + effects.end + " ticks");
  ok(JSON.stringify(planStrike(4, 1)) === JSON.stringify(planStrike(4, 1)) && JSON.stringify(planStrike(4, 1)) !== JSON.stringify(planStrike(5, 1)), "the seed decides the chips");
  { const s = JSON.parse(readFileSync(join(here, "pickaxe.json"))).strike; ok(Object.entries(mining.characters).every(([n, c]) => { const h = s.heroes[n], [x, y, z] = c.clips.MineSwing.strikePoint; return JSON.stringify(h.point) === JSON.stringify([x, y, z]) && Math.abs(x * Math.cos(h.turn) + z * Math.sin(h.turn)) < 0.002; }), "pickaxe.json holds the real hit point of each hero, and its turn brings the point straight in front"); }
  ok(Object.values(mining.characters).every((c) => c.clips.MineSwing.cues.strike === 18), "the strike cue is tick 18 for both heroes");
  const codes = await Promise.all(PARTS.map(run));
  if (process.argv.includes("--bench")) codes.push(await run("bench"));
  const files = readdirSync(join(here, "captures")).map((f) => [f, statSync(join(here, "captures", f)).size]);
  ok(files.every(([, s]) => s < 600 * 1024) && files.reduce((a, [, s]) => a + s, 0) < 2 * 1024 * 1024, "captures: " + Math.round(files.reduce((a, [, s]) => a + s, 0) / 1024) + " KB, none above 600 KB");
  if (codes.some(Boolean)) process.exitCode = 1;
  console.log(process.exitCode ? "FAILED" : "all checks passed");
} else if (part === "production") {
  const { build, preview } = await import(pathToFileURL(join(repo, "apps/web/node_modules/vite/dist/node/index.js")).href);
  const out = mkdtempSync(join(tmpdir(), "pickaxe-")), root = mkdtempSync(join(repo, "apps/web/.pickaxe-"));
  try {
    writeFileSync(join(root, "index.html"), '<link rel="icon" href="data:,"><script type="module" src="./main.js"></script>');
    writeFileSync(join(root, "main.js"), `import * as T from "three"; import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js"; import { createPickaxes } from ${JSON.stringify(join(here, "golden-pickaxe.js"))};
      const kit = await createPickaxes(T, GLTFLoader), r = new T.WebGLRenderer(), s = new T.Scene(), c = new T.PerspectiveCamera(50, 1, .1, 50); c.position.set(0, 1, 3); s.add(kit.root, new T.HemisphereLight(0xffffff, 0x888888, 3));
      kit.pickup(0, { x: 0, y: 0, z: 0 }); kit.sample(5); r.render(s, c); document.title = "drawn " + r.info.render.triangles;`);
    await build({ root, configFile: false, logLevel: "error", build: { outDir: out, emptyOutDir: true, target: "esnext" } });
    const glb = readdirSync(join(out, "assets")).filter((f) => f.endsWith(".glb"));
    const server = await preview({ root, configFile: false, logLevel: "error", build: { outDir: out }, preview: { port: 0, host: "127.0.0.1" } });
    const b = await open(), page = await b.page.context().browser().newPage();
    await page.goto("http://127.0.0.1:" + server.httpServer.address().port); await page.waitForFunction(() => document.title.startsWith("drawn"), null, { timeout: 30000 });
    ok(glb.length === 3 && +(await page.title()).split(" ")[1] > 428, `a Vite production build emits ${glb.join(", ")} and the built page draws (${await page.title()} triangles)`);
    await b.close(); await server.close();
  } finally { rmSync(out, { recursive: true, force: true }); rmSync(root, { recursive: true, force: true }); }
} else {
  const b = await open(), ask = (f, a) => b.page.evaluate(f, a);
  if (part === "bench") {
    const r = await ask(async () => {
      const gl = renderer.getContext(), px = new Uint8Array(4), out = {};
      for (const on of ["warm", "without", "with"]) {
        window.stage?.dispose(); window.stage = await lib.createStage(renderer, { place: "meadow" }); stage.reset([stage.stand(0, 0), stage.stand(1, 1)]); renderer.setSize(640, 360, false);
        if (on === "without") { stage.kit.root.visible = false; stage.hands.forEach((h) => (h.hand.socket.visible = false)); }
        const list = [];
        for (let k = 0; k < 108; k++) { stage.tick = 100 + k; const t = performance.now(); if (on !== "without") [0, 1].forEach((i) => { stage.act(i, "MineSwing", k % 36); if (k % 36 === 18) stage.hit(i, i); }); stage.draw({ mode: "low" }); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); list.push(performance.now() - t); }
        list.sort((a, c) => a - c); out[on] = { median: +list[54].toFixed(1), p95: +list[102].toFixed(1) };
      }
      delete out.warm; return out;
    });
    console.log("    ms per frame, SwiftShader, 640 x 360, 108 frames each", JSON.stringify(r));
    writeFileSync(join(here, "captures/bench.json"), JSON.stringify({ renderer: "SwiftShader", size: [640, 360], frames: 108, ms: r }, null, 1) + "\n");
  } else if (part === "body") {
    const r = await ask(async () => {
      window.stage = await lib.createStage(renderer, { place: "meadow" }); const { T } = lib, ray = new T.Raycaster(), dir = new T.Vector3(0.31, 0.12, 0.94).normalize(), out = {}; ray.layers.enableAll();
      for (const i of [0, 1]) for (const clip of ["MineOut", "MineHold", "MineSwing", "MineAway"]) {
        const { hand } = stage.hands[i], model = stage.actors[i].model, ticks = lib.P.mining.characters["player-" + (i + 1)].clips[clip].ticks, solid = ["Head", "Body"].map((n) => model.getObjectByName(n)); let worst = 0, at = 0;
        solid.forEach((m) => (m.material.side = T.DoubleSide));
        for (let k = 0; k <= ticks; k += clip === "MineHold" ? 10 : 1) {
          stage.act(i, clip, k); model.updateWorldMatrix(true, true); const q = hand.pickaxe.geometry.attributes.position, seen = new Set(); let inside = 0;
          for (let v = 0; v < q.count; v++) { const p = new T.Vector3().fromBufferAttribute(q, v), key = p.toArray().map((x) => x.toFixed(3)).join(); if (seen.has(key)) continue; seen.add(key); ray.set(p.applyMatrix4(hand.pickaxe.matrixWorld), dir); if (solid.some((m) => ray.intersectObject(m, false).length % 2)) inside++; }
          const share = inside / seen.size; if (share > worst) { worst = share; at = k; }
        }
        out[`player-${i + 1} ${clip}`] = [+(worst * 100).toFixed(1), at];
      }
      return out;
    });
    const shown = await ask(() => [0, 1].map((i) => { const h = stage.hands[i], see = () => { stage.kit.sample(5); return h.hand.pickaxe.visible; }, r = {}; stage.act(i, null); r.rest = see(); for (const c of ["MineOut", "MineHold", "MineSwing", "MineAway"]) { stage.act(i, c, 12); r[c] = see(); } stage.act(i, "MineAway", 20); r.gone = see(); h.mixer.stopAllAction(); r.stopped = see(); stage.actors[i].motion.step(0.05, 0, 0); r.walk = see(); return r; }));
    ok(shown.every((r) => !r.rest && r.MineOut && r.MineHold && r.MineSwing && r.MineAway && !r.gone && !r.stopped && !r.walk), "the pickaxe shows only while a mining clip plays: not after equip, not after MineAway stops, not while walking " + JSON.stringify(shown[0]));
    console.log("    percent of pickaxe corners inside head or body, worst tick", JSON.stringify(r));
    ok(Object.values(r).every(([w]) => w < 8), "the pickaxe stays out of heads and bodies");
  } else {
    const r = await ask(async (place) => {
      const { T, P } = lib, out = { gone: [] };
      const cubes = place === "room" ? [4, 5] : [0, 1], yaw = place === "room" ? [-0.5, 0.15] : [0, 0];
      const make = async (o) => { window.stage?.dispose(); window.stage = await lib.createStage(renderer, { place, ...o }); stage.tick = 100; stage.reset([0, 1].map((i) => stage.stand(i, cubes[i], yaw[i])), yaw); };
      await make();
      out.reach = [0, 1].map((i) => { stage.act(i, "MineSwing", 18); const real = stage.hands[i].hand.pickaxe.localToWorld(new T.Vector3(...P.facts.tip)), said = stage.point(i); stage.actors[i].model.updateWorldMatrix(true, true); const tip = stage.hands[i].hand.pickaxe.localToWorld(new T.Vector3(...P.facts.tip)); const q = tip.clone().applyMatrix4(stage.stones[cubes[i]].mesh.matrix.clone().invert()); return { off: tip.distanceTo(said), local: q.toArray() }; });
      const pose = (k) => { stage.tick = 100 + k; [0, 1].forEach((i) => stage.act(i, "MineSwing", k)); };
      stage.kit.clear(); pose(14); const calm = shot({ mode: "low" }); 
      pose(18); [0, 1].forEach((i) => stage.hit(i, cubes[i])); pose(20); const hit = shot({ mode: "low" }), again = shot({ mode: "low" }); out.same = hit === again;
      out.cost = {}; for (const mode of ["low", "high"]) out.cost[mode] = stage.draw({ mode });
      for (const h of stage.hands) h.hand.socket.visible = h.hand.arc.visible = false; stage.kit.root.visible = false; stage.hands.forEach((h) => h.hand.swing(null)); out.cost.without = stage.draw({ mode: "low" }); stage.kit.root.visible = true; stage.hands.forEach((h) => (h.hand.socket.visible = true));
      stage.kit.clear(); pose(14); out.back = shot({ mode: "low" }) === calm; out.read = stage.kit.read();
      for (let i = 0; i < 40; i++) stage.kit.strike({ tick: 100, point: new T.Vector3(0, 1, 0), seed: i }); stage.kit.sample(110); out.pool = stage.kit.read().strikes;
      for (let i = 0; i < 4; i++) { await make(); stage.draw(); stage.dispose(); window.stage = null; renderer.renderLists.dispose(); out.gone.push([renderer.info.memory.geometries, renderer.info.memory.textures]); }
      return out;
    }, part);
    ok(r.reach.every((h) => h.off < 0.004), `${part}: the point of the real pickaxe is on the published strike point on tick 18, ${r.reach.map((h) => (h.off * 1000).toFixed(1) + " mm")} off`);
    ok(r.reach.every(({ local: [x, y, z] }) => Math.abs(x) < 0.256 && Math.abs(y) < 0.256 && Math.abs(z) < 0.256), `${part}: both points are inside the front of their cube`);
    ok(r.same && r.back, `${part}: the same tick gives the same picture, and clear() goes back to the first one`);
    ok(r.pool === 8, `${part}: 40 strikes in one tick use the 8 places of the pool`);
    ok(r.gone.every((g) => g[0] === 0 && g[1] === r.gone[0][1]), `${part}: four builds and teardowns leave ${JSON.stringify(r.gone)} geometries and textures`);
    const d = (k) => r.cost.low[k] - r.cost.without[k];
    console.log(`    ${part}: draw calls ${r.cost.low.all}, ${d("all")} for two pickaxes, arcs, sparks and chips. Triangles ${r.cost.low.allTriangles}, ${d("allTriangles")} of them`);
  }
  ok(!b.problems.length, part + ": no console error, warning or failed request" + (b.problems.length ? " " + b.problems.slice(0, 3) : ""));
  await b.close();
}

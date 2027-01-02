// Proof for the HUD: node assets/ui/hud/preview/check.mjs
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { repo } from "../../../environments/first-room/preview/server.mjs";
import { here, openHud } from "./open.mjs";
import { STATES, VIEW_STATE } from "./states.js";

const kit = join(here, ".."), map = JSON.parse(readFileSync(join(kit, "hud.json"))), png = readFileSync(join(kit, "hud.png")), code = readFileSync(join(kit, "hud.js"), "utf8");
const scenes = JSON.parse(readFileSync(join(here, "scenes/scenes.json"))), report = {}, clone = (o) => JSON.parse(JSON.stringify(o));
const pow = (n) => Number.isInteger(Math.log2(n));

{ // the atlas
  const size = [png.readUInt32BE(16), png.readUInt32BE(20)], list = Object.entries(map.sprites);
  assert.deepEqual(size, map.size); assert(size.every(pow), "power of two");
  for (const [n, [x, y, w, h]] of list) {
    assert(x > 0 && y > 0 && x + w < size[0] && y + h < size[1], n);
    for (const [m, [a, b, c, d]] of list) if (m > n) assert(x + w < a || a + c < x || y + h < b || b + d < y, `${n} touches ${m}`);
  }
  for (const w of ["Date.", "performance", "requestAnimationFrame", "setTimeout", "setInterval", "Math.random", "localStorage"]) assert(!code.includes(w), w);
  report.atlas = `${size.join(" x ")}, ${list.length} pictures, ${(png.length / 1024).toFixed(1)} KB, ${(size[0] * size[1] * 4 / 1048576).toFixed(0)} MB in memory; runtime ${(code.length / 1024).toFixed(1)} KB`;
}
const b = await openHud();
/** Every visible picture with its box, and the group it belongs to. */
const boxes = (p) => p.evaluate(() => [...stage.querySelectorAll(".lw-hud i")].filter((n) => n.offsetParent && n.getBoundingClientRect().width).map((n) => { const r = n.getBoundingClientRect(); return { name: n.dataset.sprite, group: [...n.closest(".lw-hud").children].findIndex((c) => c.contains(n)), box: [r.left, r.top, r.right, r.bottom] }; }));
const shared = (a, c) => Math.max(0, Math.min(a[2], c[2]) - Math.max(a[0], c[0])) * Math.max(0, Math.min(a[3], c[3]) - Math.max(a[1], c[1]));

async function cover() { // no hero and no tree face under a picture, in both locks, wide and tall
  let views = 0, most = 0, closest = 1, low = 0;
  await Promise.all([["wide", 1280, 720], ["wide", 1920, 1080], ["tall", 390, 844]].map(async ([shape, w, h]) => {
    const p = await b.page(w, h, shape === "tall" ? 2 : 1);
    for (const [place, two] of Object.entries(VIEW_STATE)) for (const state of two) for (const mode of ["low", "high"]) {
      await p.state(state); const list = await boxes(p), { heroes, tree } = scenes[`${place}-${mode}-${shape}`];
      for (const [i, o] of [...heroes, tree].entries()) {
        if (!o) continue;
        const real = [o[0] * w, o[1] * h, o[2] * w, o[3] * h];
        for (const n of list) { assert.equal(shared(real, n.box), 0, `${n.name} covers ${i < 2 ? "player " + (i + 1) : "the tree"} in ${place} ${mode} ${w}x${h}`); closest = Math.min(closest, Math.max(real[0] - n.box[2], n.box[0] - real[2], real[1] - n.box[3], n.box[1] - real[3]) / h); }
      }
      const area = list.reduce((s, n) => s + shared(n.box, [0, 0, w, h]), 0) / (w * h); most = Math.max(most, area); views++;
      if (shape === 'tall') low = Math.max(low, list.reduce((s, n) => s + shared(n.box, [0, h * 0.6, w, h]), 0) / (w * h * 0.4));
    }
    await p.close();
  }));
  report.cover = `0 pictures over a hero or the tree in ${views} views; nearest gap ${(closest * 100).toFixed(1)}% of the height; the HUD takes at most ${(most * 100).toFixed(1)}% of the screen; in portrait at most ${(low * 100).toFixed(1)}% of the near ground (the lowest 40%)`;
}

async function fit() { // everything inside the screen, no group over another
  const sizes = [[390, 844, 3], [390, 844, 1], [360, 640, 2], [844, 390, 3], [768, 1024, 2], [1024, 768, 1], [1280, 720, 1], [1366, 650, 1], [1536, 730, 1.25], [1920, 1080, 1], [2560, 1440, 1]], out = [];
  await Promise.all(sizes.map(async ([w, h, dpr]) => {
    const p = await b.page(w, h, dpr);
    for (const [name, s] of Object.entries(STATES)) for (const input of ["keys", "pad"]) {
      const st = clone(s); st.heroes.forEach((x) => { x.input = input; if (name !== "reward" && name !== "below") x.hint ??= "move"; x.pickaxe = name !== "fight"; }); if (name !== "below") st.gold = 9999;
      await p.state(st); const list = await boxes(p);
      for (const n of list) {
        assert(n.box[0] >= 0 && n.box[1] >= 0 && n.box[2] <= w + 0.5 && n.box[3] <= h + 0.5, `${n.name} leaves ${w}x${h} in ${name}: ${n.box}`);
        if (name !== "reward") for (const m of list) if (m.group > n.group) assert(shared(n.box, m.box) < 1, `${n.name} meets ${m.name} at ${w}x${h} in ${name}`);
      }
    }
    const face = await p.evaluate(() => stage.querySelector(".lw-face i").getBoundingClientRect().width); out.push([w * h * 1000 + dpr, `${w}x${h}@${dpr}: face ${face.toFixed(0)} px`]);
    await p.close();
  }));
  report.fit = out.sort((x, y) => x[0] - y[0]).map((o) => o[1]).join(", ");
}

async function contrast() { // for each picture: on every ground one of its two outer tones stands out
  const p = await b.page(1280, 720), worst = { v: 99 }, light = {}; let count = 0;
  const pictures = async () => "data:image/png;base64," + (await p.screenshot()).toString("base64");
  for (const ground of ["white", "black", ...Object.keys(scenes).filter((n) => n.endsWith("wide"))]) {
    await p.scene(ground.includes("-") ? ground : null); await p.evaluate((g) => { stage.style.background = g; }, ground);
    await p.evaluate(() => { stage.querySelector(".lw-hud").style.visibility = "hidden"; }); const bare = await pictures(); await p.evaluate(() => { stage.querySelector(".lw-hud").style.visibility = ""; });
    light[ground] = 0;
    for (const s of Object.keys(STATES)) {
      if (!ground.includes("-") || VIEW_STATE[ground.split("-")[0]].includes(s) || s === "beaten") {
        await p.state(s); const list = await boxes(p), res = await p.evaluate(async ([bare, dressed, list]) => {
          const read = async (u) => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(i, 0, 0); return g.getImageData(0, 0, c.width, c.height); };
          const [A, B] = await Promise.all([read(bare), read(dressed)]), f = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), L = (d, i) => 0.2126 * f(d[i]) + 0.7152 * f(d[i + 1]) + 0.0722 * f(d[i + 2]), ratio = (a, c) => (Math.max(a, c) + 0.05) / (Math.min(a, c) + 0.05);
          let all = 0, n = 0; for (let i = 0; i < A.data.length; i += 404) { all += L(A.data, i); n++; }
          return { light: all / n, list: list.map(({ name, box }) => { const [x0, y0, x1, y1] = box.map(Math.round), tones = [], back = []; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * A.width + x) * 4; tones.push(L(B.data, i)); back.push(L(A.data, i)); } tones.sort((a, c) => a - c); const lo = tones[tones.length * 0.05 | 0], hi = tones[tones.length * 0.95 | 0]; return { name, v: back.reduce((m, g) => Math.min(m, Math.max(ratio(g, lo), ratio(g, hi))), 99) }; }) };
        }, [bare, await pictures(), list]);
        light[ground] = res.light; for (const r of res.list) { count++; if (r.v < worst.v) Object.assign(worst, r, { ground, s }); }
      }
    }
  }
  assert(worst.v >= 3, JSON.stringify(worst));
  const order = Object.entries(light).filter(([n]) => n.includes("-")).sort((a, c) => a[1] - c[1]);
  report.contrast = `${count} measurements, lowest ${worst.v.toFixed(1)}:1 (${worst.name}, ${worst.ground}); darkest scene ${order[0][0]}, brightest ${order.at(-1)[0]}, also on pure black and pure white`;
  report.states = await p.evaluate(async () => { // the states differ in light too, not only in colour
    const i = new Image(); i.src = kit.atlasUrl; await i.decode(); const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(i, 0, 0);
    const f = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), mid = (n) => { const [x, y, w, h] = kit.sprites[n], d = g.getImageData(x + w * 0.25, y + h * 0.3, w * 0.5, h * 0.4).data, l = []; for (let k = 0; k < d.length; k += 4) l.push(0.2126 * f(d[k]) + 0.7152 * f(d[k + 1]) + 0.0722 * f(d[k + 2])); return l.sort((a, z) => a - z)[l.length >> 1]; };
    const r = (a, z) => { const [p, q] = [mid(a), mid(z)].sort((m, n) => n - m); return (p + 0.05) / (q + 0.05); };
    return { heart: r("heart-full", "heart-empty"), leaf: r("leaf-full", "leaf-gone") };
  });
  assert(report.states.heart > 4 && report.states.leaf > 3, JSON.stringify(report.states));
  await p.close();
}

async function behave(still) {
  const p = await b.page(1280, 720, 1, { still }), r = await p.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms)), nodes = () => stage.querySelectorAll("*").length, out = {};
    hud.set(STATES.rich); const start = nodes(), before = stage.innerHTML; hud.set(STATES.rich); out.same = stage.innerHTML === before;
    for (const [x, y] of [[0, 0], [1280, 0], [0, 720], [1280, 720], [640, 360]]) hud.pulse("gold", { x, y, amount: 25 });
    for (let k = 0; k < 60; k++) hud.pulse("gold", { x: 300 + k, y: 300, amount: 10 });
    const leaves = () => [...stage.querySelectorAll('.lw-twig .leaf:not(.lw-fall)')].map((n) => n.dataset.sprite).join(), falls = () => stage.querySelectorAll('.lw-fall').length;
    hud.set({ tree: { health: 2 } }); hud.set({ tree: null }); hud.set({ tree: { health: 2 } }); const same = leaves(); hud.pulse('tree'); hud.pulse('tree'); out.noLeaf = falls() === 0 && leaves() === same; hud.set({ tree: { health: 3 } });
    hud.set({ tree: { health: 2, phase: "stagger" } }); hud.set({ gold: 9999 }); hud.pulse("tree"); hud.pulse("tree"); out.oneLeaf = falls() === 1; hud.pulse("hero-1"); hud.pulse("hero-2"); hud.pulse("pickaxe-1");
    out.gains = stage.querySelectorAll(".lw-gain").length; out.leaf = !!stage.querySelector(".lw-fall");
    out.moves = document.getAnimations().map((a) => a.animationName); await wait(150);
    out.outside = [...stage.querySelectorAll(".lw-gain")].slice(0, 5).filter((n) => { const q = n.getBoundingClientRect(); return q.left < -8 || q.top < -8 || q.right > 1288 || q.bottom > 728; }).length;
    await wait(1300); out.left = nodes() - start; out.running = document.getAnimations().length;
    out.throws = [() => hud.set({ heroes: [{ health: "dead" }] }), () => hud.set({ card: "x" }), () => hud.set({ gold: NaN }), () => hud.set({ tree: { health: 1, phase: "x" } }), () => hud.set({ heroes: [{ hint: "x" }] }), () => hud.pulse("boss"), () => hud.set({ leader: 2 })].filter((f) => { try { f(); return false; } catch { return true; } }).length;
    hud.set({ gold: 12.9, tree: { health: -4 }, heroes: [{}, { health: "out" }] }); out.keeps = stage.querySelector(".lw-gold").getAttribute("aria-label") + "|" + stage.querySelector(".lw-tree").getAttribute("aria-label") + "|" + stage.querySelector('.lw-hero[data-slot="1"]').getAttribute("aria-label");
    const crowns = () => [...stage.querySelectorAll(".lw-crown")].map((n) => +!!n.offsetParent).join(""); out.crowns = [0, 1, null, 0].map((leader) => { hud.set({ leader }); hud.pulse("leader"); return crowns(); }).join(" ");
    out.medals = [...stage.querySelectorAll(".lw-face")].map((n) => n.querySelectorAll(":scope > i").length).join(" "); // the game counts on it
    hud.set({ heroes: [{}, { here: false, hint: "join" }] }); out.alone = ["hero", "hint"].map((c) => !!stage.querySelector(`.lw-${c}[data-slot="2"]`).offsetParent).join(" ");
    out.text = stage.querySelector(".lw-hud").innerText.trim(); hud.dispose(); hud.dispose(); hud.set({ gold: 5 }); hud.pulse("gold"); out.after = stage.querySelectorAll(".lw-hud").length;
    return out;
  });
  assert(r.same && r.leaf && r.noLeaf && r.oneLeaf && r.gains === 65 && r.outside === 0 && r.left === 0 && r.running === 0 && r.throws === 7 && r.crowns === "10 01 00 10" && r.alone === "false true" && r.medals === "1 1" && r.after === 0 && r.text === "", JSON.stringify(r));
  assert.equal(r.keeps, "Gold: 12|Tree: 0 of 3, fight|Player 1: full, has the golden pickaxe");
  if (still) assert(r.moves.length && r.moves.every((n) => ["lw-flash", "lw-hold"].includes(n)), r.moves.join()); else assert(r.moves.includes("lw-hit") && r.moves.includes("lw-rise") && r.moves.includes("lw-fall"));
  report.leader = "one crown, on the face of the leader only, and none without a leader. A hero who is not there leaves the corner, and the hint to join stays";
  report[still ? "reduced" : "motion"] = `65 "+n" at one time, 0 nodes and 0 animations left; movements: ${[...new Set(r.moves)].join(", ")}`;
  await p.close();
}

async function production() { // the game's own bundler must emit the atlas and the picture must load
  const { build } = await import(pathToFileURL(join(repo, "apps/web/node_modules/vite/dist/node/index.js")).href), root = mkdtempSync(join(tmpdir(), "hud-build-"));
  try {
    writeFileSync(join(root, "index.html"), '<div id="a" style="position:relative;width:640px;height:360px"></div><script type="module" src="./m.js"></script>');
    writeFileSync(join(root, "m.js"), `import { createHud, atlasUrl } from ${JSON.stringify(join(kit, "hud.js"))}; createHud(document.querySelector("#a")).set({ gold: 10 }); window.atlas = atlasUrl;`);
    await build({ root, configFile: false, logLevel: "error", base: "./", build: { outDir: "out" } });
    const files = readdirSync(join(root, "out/assets")), file = files.find((f) => /^hud-.*\.png$/.test(f)); assert(file, files.join());
    assert.equal(statSync(join(root, "out/assets", file)).size, png.length);
    const js = readFileSync(join(root, "out/assets", files.find((f) => f.endsWith(".js"))), "utf8"); assert(js.includes(file));
    report.production = `assets/${file} emitted, ${png.length} bytes, same as the source; script ${(js.length / 1024).toFixed(1)} KB`;
  } finally { rmSync(root, { recursive: true, force: true }); }
}
try {
  await Promise.all([cover(), fit(), contrast(), behave(false), behave(true), production()]);
  assert.deepEqual(b.problems, []); console.log(JSON.stringify(report, null, 1)); console.log("all passed");
} finally { await b.close(); }

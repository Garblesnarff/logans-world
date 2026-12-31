// All checks: node check.mjs. The parts run at the same time.
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { open, PAGE, repo } from "./browser.mjs";
const here = dirname(fileURLToPath(import.meta.url)), kit = join(here, ".."), part = process.argv[2], facts = JSON.parse(readFileSync(join(kit, "sounds.json"), "utf8"));
const ok = (good, text) => { console.log((good ? "ok   " : "FAIL ") + text); if (!good) process.exitCode = 1; };
/** Seconds to the loudest 25 ms of a file. */
const peak = (name) => { const raw = spawnSync("ffmpeg", ["-v", "error", "-i", join(kit, "sounds", name + ".mp3"), "-f", "f32le", "-ac", "1", "-ar", "8000", "-"], { maxBuffer: 1e8 }).stdout, x = new Float32Array(raw.buffer, raw.byteOffset, raw.length >> 2); let best = 0, at = 0; for (let i = 0; i + 200 < x.length; i += 40) { let e = 0; for (let j = 0; j < 200; j++) e += x[i + j] ** 2; if (e > best) best = e, at = i + 100; } return at / 8000; };
if (!part) {
  const codes = await Promise.all(["files", "sound", "room", "rules", "page", "production"].map((p) => new Promise((done) => { const c = spawn(process.execPath, [fileURLToPath(import.meta.url), p]); let s = ""; c.stdout.on("data", (d) => (s += d)); c.stderr.on("data", (d) => (s += d)); c.on("close", (n) => { console.log("-- " + p + "\n" + s.trimEnd()); done(n); }); })));
  console.log(codes.every((c) => c === 0) ? "all passed" : "FAILED"); process.exitCode = codes.some(Boolean) ? 1 : 0;
} else if (part === "files") {
  const names = Object.keys(facts.sounds).sort(), files = readdirSync(join(kit, "sounds")).map((f) => f.slice(0, -4)).sort(), cues = new Set(Object.values(facts.acts).flatMap((a) => a.cues.flatMap((c) => c[1]))), size = files.reduce((n, f) => n + statSync(join(kit, "sounds", f + ".mp3")).size, 0);
  ok(names.join() === files.join() && names.every((n) => cues.has(n)) && [...cues].every((n) => names.includes(n)), `${names.length} sounds: each has a file and at least one cue, and each cue has a sound`);
  ok(size < 600 * 1024, `all sounds together: ${Math.round(size / 1024)} KB`); const takes = JSON.parse(readFileSync(join(kit, "source/takes.json"), "utf8")).takes;
  ok(Object.keys(takes).sort().join() === readdirSync(join(kit, "source/takes")).map((f) => f.slice(0, -4)).sort().join(), "takes.json names the origin of every take");
  // The models own the times. When their file is here, the cues must stand on its cues.
  const pairs = { "tree-defeat/defeat.json": (d) => [["defeat", 0, d.acts.defeat.cues.defeatHit], ["defeat", 97, d.acts.defeat.cues.sneeze], ["defeat", 145, d.acts.defeat.cues.rewardLanded], ["leave", 26, d.acts.leave.cues.wave], ["leave", 88, d.acts.leave.cues.dig], ["leave", 172, d.acts.leave.cues.sproutGone], ["return", 0, d.acts.return.cues.sprout], ["return", 84, d.acts.return.cues.landed]], "secret-slime/slime.json": (d) => [["Hidden", 144, d.cues.Hidden.peek], ["Hidden", 206, d.cues.Hidden.shut], ["Wake", 0, d.cues.Wake.rattle], ["Wake", 12, d.cues.Wake.jump], ["Wake", 34, d.cues.Wake.land], ["Wake", 42, d.cues.Wake.stoneBreaks], ["Hop", 13, d.cues.Hop.leave], ["Hop", 30, d.cues.Hop.land], ["Turn", 5, d.cues.Turn.turn], ["SafeHit", 0, d.cues.SafeHit.bounce], ["SafeHit", 8, d.cues.SafeHit.laugh], ["RedHit", 0, d.cues.RedHit.redHit], ["RedHit", 30, d.cues.RedHit.pop]] };
  // The pickaxe: hits start on the strike, and the loudest moment of the whoosh is on it.
  const { strike } = JSON.parse(readFileSync(join(repo, "assets/models/golden-pickaxe/pickaxe.json"), "utf8")), rules = JSON.parse(readFileSync(join(repo, "packages/content/data/mining.json"), "utf8")), first = (act) => facts.acts[act].cues[0][0], whoosh = first("swing") + 60 * peak("pick-swing");
  ok(strike.tick === rules.windupTicks && ["ore", "stone", "miss", "bonus"].every((a) => first(a) === 0) && Math.abs(whoosh - strike.tick) <= 2, `the strike is on tick ${strike.tick} in pickaxe.json and in mining.json: the hits start on it, and the whoosh is loudest on tick ${whoosh.toFixed(1)}`);
  for (const [file, list] of Object.entries(pairs)) { let d; try { d = JSON.parse(readFileSync(join(process.env.MODELS ?? join(repo, "assets/models"), file), "utf8")); } catch { console.log(`skip ${file} is not on this branch yet`); continue; } const all = list(d); ok(all.every(([act, at, model]) => at === model && facts.acts[act].cues.some((c) => c[0] === at)), `${all.length} cues stand on the ticks of ${file}`); }
} else if (part === "production") {
  const { build, preview } = await import(pathToFileURL(join(repo, "apps/web/node_modules/vite/dist/node/index.js")).href), out = mkdtempSync(join(tmpdir(), "sounds-")), root = mkdtempSync(join(repo, "apps/web/.sounds-"));
  try {
    writeFileSync(join(root, "index.html"), '<link rel="icon" href="data:,"><script type="module" src="./main.js"></script>');
    writeFileSync(join(root, "main.js"), `import { createFirstSounds } from ${JSON.stringify(join(kit, "first-sounds.js"))}; const c = new OfflineAudioContext(2, 44100, 44100), k = await createFirstSounds({ output: c.destination }); await k.unlock(); k.start("defeat", { id: 1, tick: 0 }); k.sample(0); const b = await c.startRendering(); document.title = "played " + Math.max(...b.getChannelData(0)).toFixed(2);`);
    await build({ root, configFile: false, logLevel: "error", build: { outDir: out, emptyOutDir: true, target: "esnext" } });
    const files = readdirSync(join(out, "assets")).filter((f) => f.endsWith(".mp3")), server = await preview({ root, configFile: false, logLevel: "error", build: { outDir: out }, preview: { port: 0, host: "127.0.0.1" } }), b = await open(), page = await b.browser.newPage();
    await page.goto("http://127.0.0.1:" + server.httpServer.address().port); await page.waitForFunction(() => document.title.startsWith("played"), null, { timeout: 30000 }); const top = +(await page.title()).split(" ")[1];
    // Vite puts files below 4 KB into the script itself.
    ok(files.length + Object.keys(facts.sounds).filter((n) => statSync(join(kit, "sounds", n + ".mp3")).size < 4096).length === Object.keys(facts.sounds).length && top > 0.1, `a Vite production build emits ${files.length} sound files and the built page plays (peak ${top})`); await b.close(); await server.close();
  } finally { rmSync(out, { recursive: true, force: true }); rmSync(root, { recursive: true, force: true }); }
} else {
  const b = await open(), { page } = b;
  if (part === "sound") {
    const r = await page.evaluate(async () => {
      const { facts } = lib, out = { late: {}, top: {} };
      // Each sound alone, on tick 6: where does the first loud sample stand?
      for (const name of Object.keys(facts.sounds).filter((n) => !facts.sounds[n].loop)) { facts.acts.one = { ticks: 1, cues: [[0, name]] }; const s = await lib.render((k, t) => { if (t === 6) k.start("one", { id: 1, tick: 6 }); return k.sample(t); }, 7, { tail: 3 }), x = s.left; let top = 0; for (const v of x) top = Math.max(top, Math.abs(v)); out.late[name] = 1000 * (x.findIndex((v) => Math.abs(v) > 0.02 * top) / s.rate - 0.1); out.top[name] = top; }
      for (const n of ["tree", "slime"]) { const s = await lib.story(n); out[n] = lib.pack(s).top; }
      // The worst moment: two slimes explode while the tree sneezes and the reward lands.
      const s = await lib.render((k, t) => { if (t === 0) for (const [i, a] of ["RedHit", "RedHit", "defeat", "pickup"].entries()) k.start(a, { id: i, tick: a === "defeat" ? -67 : 0 }); return k.sample(t); }, 90); out.worst = lib.pack(s).top; return out;
    });
    const late = Object.entries(r.late).sort((a, b) => b[1] - a[1]); console.log("    first loud sample after the cue, in ms:", late.map(([n, v]) => n + " " + v.toFixed(1)).join(", "));
    ok(late.every(([, v]) => v > -1 && v < 17), "every sound starts inside the frame of its cue (one frame is 16.7 ms)");
    ok(Math.max(...Object.values(r.top)) < 0.95 && r.tree < 0.95 && r.slime < 0.95, `no clipping: the loudest single sound ${Math.max(...Object.values(r.top)).toFixed(2)}, the tree ${r.tree.toFixed(2)}, the slime ${r.slime.toFixed(2)}`); ok(r.worst < 1, `two explosions, a sneeze and a reward at one time: peak ${r.worst.toFixed(2)}`);
  } else if (part === "room") { // the pickaxe and the first room
    const r = await page.evaluate(async () => {
      const { facts } = lib, out = {}, top = (s) => lib.pack(s).top, { loop } = facts.sounds["room-tone"];
      const s = await lib.story("room"), g = await lib.story("gold"); out.room = top(s); out.gold = top(g); out.coins = g.log.filter(([, n]) => n.startsWith("gold-")).map(([, n]) => n); out.ore = g.log.filter(([, n]) => n.startsWith("pick-ore")).map(([, n]) => n);
      // Four at one time: all the groups of four of the loud sounds, on one tick, over the room tone.
      const loud = ["ore", "stone", "gold", "bonus", "collapse", "swing"], fours = []; for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) for (let c = b + 1; c < 6; c++) for (let d = c + 1; d < 6; d++) fours.push([a, b, c, d].map((i) => loud[i])); fours.push(...loud.map((a) => [a, a, a, a]));
      out.four = 0; for (const f of fours) { const t = top(await lib.render((k, t) => { if (t === 0) { k.start("room", { id: "r", tick: 0 }); f.forEach((a, i) => k.start(a, { id: i, tick: -facts.acts[a].cues.at(-1)[0] })); } return k.sample(t); }, 30, { tail: 0.5 })); if (t > out.four) out.four = t, out.worst = f.join(" + "); } out.fours = fours.length;
      // The loop: one period later there are the same samples, also over the place where it starts again.
      const q = await lib.render((k, t) => { if (t === 0) k.start("room", { id: "r", tick: 0 }); const l = k.sample(t); out.live = k.read().sounding; return l; }, 60, { tail: loop * 2.2 }), n = Math.round(loop * q.rate), from = q.rate, a = q.left; let diff = 0, sum = 0, jump = 0, usual = 0;
      const seam = Math.round((loop + 0.1) * q.rate); for (let i = from; i < from + n; i++) { diff += (a[i] - a[i + n]) ** 2; sum += a[i] ** 2; const d = Math.abs(a[i + 1] - a[i]); if (Math.abs(i - seam) < 400) jump = Math.max(jump, d); else usual = Math.max(usual, d); }
      out.repeat = Math.sqrt(diff / sum); out.jump = jump; out.usual = usual; out.toneLog = q.log.length; out.tone = top(q);
      // It stays through a storm of other sounds, follows the volume, and ends with stop().
      const k = await lib.render((k, t) => { if (t === 0) k.start("room", { id: "r", tick: 0 }); for (let i = 0; i < 3; i++) k.start("ore", { id: t + "," + i, tick: t }); k.sample(t); if (t === 59) out.stays = k.read().sounding.includes("room-tone"), k.stop("r"), out.ends = !k.read().sounding.includes("room-tone"); return []; }, 60); out.storm = top(k);
      const late = await lib.createFirstSounds(); late.start("room", { id: 1, tick: 0 }); out.locked = late.sample(5).length; await late.dispose(); return out;
    });
    ok(r.coins.length === 10 && r.coins.every((n, i) => n !== r.coins[i - 1]) && new Set(r.coins).size === 4 && r.ore.every((n, i) => n !== r.ore[i - 1]), `ten gold hits: ${r.coins.map((n) => n.slice(5)).join(" ")}, never the same coin or the same hit two times in a row`);
    ok(r.room < 0.95 && r.gold < 0.95, `no clipping: the story of the room ${r.room.toFixed(2)}, ten gold hits ${r.gold.toFixed(2)}`); ok(r.four < 0.97, `${r.fours} groups of four sounds at one time over the room tone: the loudest peak is ${r.four.toFixed(2)} (${r.worst})`);
    ok(r.repeat < 0.02 && r.jump <= r.usual, `the room tone has no seam: the second round differs by ${(100 * r.repeat).toFixed(2)} per cent, and the largest step at the join (${r.jump.toFixed(4)}) is not above the usual (${r.usual.toFixed(4)}). Its peak is ${r.tone.toFixed(2)}`);
    ok(r.live.includes("room-tone") && r.toneLog === 1 && r.stays && r.ends && r.locked === 0, `the room tone starts one time, waits for the first tap, stays through 180 hits (peak ${r.storm.toFixed(2)}) and ends with stop()`);
  } else if (part === "rules") {
    const r = await page.evaluate(async () => {
      const out = {}, k = await lib.createFirstSounds(); out.locked = k.read().state;
      const go = (from, to, by = 1) => { const l = []; for (let t = from; t <= to; t += by) l.push(...k.sample(t).map((n) => t + n)); return l; };
      for (let id = 0; id <= 512; id++) { k.start("Hop", { id, tick: id }); k.stop(id); }
      out.replayed = k.start("Hop", { id: 0, tick: 520 });
      k.clear();
      out.newRound = k.start("Hop", { id: 0, tick: 0 });
      k.clear();
      out.first = k.start("Hop", { id: "a", tick: 10 }); out.again = k.start("Hop", { id: "a", tick: 10 }); out.once = go(0, 60).length; out.after = k.start("Hop", { id: "a", tick: 10 }); out.back = go(0, 60).length;
      k.clear(); k.start("Hop", { id: "a", tick: 10 }); out.steps = go(0, 60, 5).length; k.clear(); k.start("defeat", { id: "a", tick: 0 }); out.asleep = k.sample(200); k.clear();
      k.start("Hidden", { id: "h", tick: 0 }); out.loop = go(0, 719).length; k.stop("h"); out.stopped = go(720, 1200).length;
      out.bad = 0; for (const f of [() => k.start("Dance", { id: 1, tick: 0 }), () => k.start("Hop", { tick: 0 }), () => k.start("Hop", { id: 1 }), () => k.start("toString", { id: 1, tick: 0 }), () => k.sample(NaN), () => k.volume("bass", 1), () => k.volume("voice", 2), () => k.start("Hop", { id: 1, tick: 0, pan: NaN })]) try { f(); } catch { out.bad++; }
      await k.dispose(); await k.dispose(); out.dead = await k.unlock().then(() => false, () => true);
      const same = async () => { const s = await lib.render((q, t) => { if (t === 0) { q.start("Hop", { id: "x", tick: 0 }); q.start("Hop", { id: "y", tick: 0 }); } return q.sample(t); }, 60); return s.left; }, a = await same(), b = await same(); out.same = a.every((v, i) => Math.abs(v - b[i]) < 1e-5) && a.some((v) => v !== 0);
      const mute = await lib.render((q, t) => { if (t === 0) q.start("SafeHit", { id: 1, tick: 0 }); return q.sample(t); }, 60, { setup: (q) => ["voice", "effect", "music"].forEach((g) => q.volume(g, 0)) }); out.mute = mute.left.slice(22050).every((v) => Math.abs(v) < 1e-3);
      const many = await lib.render((q, t) => { for (let i = 0; i < 4; i++) q.start("RedHit", { id: t + "," + i, tick: t }); q.sample(t); out.most = Math.max(out.most ?? 0, q.read().sounding.length); return []; }, 40); out.top = lib.pack(many).top; return out;
    });
    ok(!r.replayed && r.newRound, "old event IDs stay consumed until the next round");
    ok(r.locked === "locked", "no AudioContext before unlock()"); ok(r.first && !r.again && r.once === 2 && !r.after && r.back === 0, "the same event ID sounds one time, also when the ticks go back"); ok(r.steps === 2, "a slow page that samples each fifth tick still plays each cue one time");
    ok(r.asleep.length === 1 && r.asleep[0] === "tree-flag", "after a sleep of 200 ticks only the cue of now sounds: " + r.asleep); ok(r.loop === 6 && r.stopped === 0, "a loop repeats its cues, and stop() ends it"); ok(r.bad === 8, "eight wrong calls are refused"); ok(r.dead, "dispose() is safe twice, and unlock() after it is refused");
    ok(r.same, "the same events give the same samples"); ok(r.mute, "volume 0 gives silence"); ok(r.most <= 16 && r.top < 1, `160 red hits in 40 ticks: ${r.most} voices, peak ${r.top.toFixed(2)}`);
  } else {
    await page.setViewportSize({ width: 390, height: 844 }); await page.goto(b.url + PAGE); await page.waitForFunction(() => document.title.endsWith("ready")); for (const n of ["sneezes", "slime", "pickaxe", "gold hits"]) { await page.getByRole("button", { name: n }).first().click(); await page.waitForFunction(() => document.getElementById("now").textContent, null, { timeout: 5000 }); }
    const n = await page.locator("#sounds button").count(); await page.locator("#sounds button").first().click(); ok(n === Object.keys(facts.sounds).length && (await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)), `the page has ${n} sound buttons, plays all four stories and fits a phone`);
    if (process.argv[3]) await page.screenshot({ path: process.argv[3], fullPage: true });
  }
  ok(!b.problems.length, part + ": no console error, warning or failed request" + (b.problems.length ? " " + b.problems.slice(0, 3) : "")); await b.close();
}

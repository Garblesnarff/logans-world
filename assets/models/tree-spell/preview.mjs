// Renders evidence frames of the spell in the real meadow at the game's 640 x 360.
//   node preview.mjs OUT_DIR      (needs `bun install` and Playwright with Chromium)
// check_spell.py runs this and turns the frames into the previews.
import { createRequire } from "node:module";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const repo = resolve(here, "../../..");
const out = resolve(process.argv[2]);
const { chromium } = createRequire(import.meta.url)("playwright");
const { createServer } = await import(pathToFileURL(join(repo, "apps/web/node_modules/vite/dist/node/index.js")).href);
const cacheDir = mkdtempSync(join(tmpdir(), "spell-"));
const server = await createServer({
  root: join(repo, "apps/web"), configFile: false, logLevel: "error", cacheDir,
  resolve: { dedupe: ["three"] }, server: { host: "127.0.0.1", port: 0, fs: { allow: [repo] } },
});
await server.listen();
const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => { throw e; });
  await page.route("**/spell-preview", (r) => r.fulfill({ contentType: "text/html", body: "<body></body>" }));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/spell-preview`);
  const info = await page.evaluate(async (f) => ((window.s = await (await import(f)).setup()), s.info()), `/@fs${here}preview.js`);
  const save = async (name, fn, arg) => writeFileSync(join(out, name + ".png"), Buffer.from((await page.evaluate(fn, arg)).split(",")[1], "base64"));

  // One cast per lock. Speed is a preview value, not a gameplay value.
  const from = [0, 3.0, -5.3], speed = 12, fps = 30;
  const casts = { low: { players: [[-1.5, 1.7], [1.6, 0.6]], to: [0, 0, 1.3] }, high: { players: [[-2.2, 1.8], [1.0, 1.0]], to: [1.0, 0, 1.0] } };
  for (const [mode, { players, to }] of Object.entries(casts)) {
    const flight = Math.hypot(...from.map((v, i) => to[i] - v)) / speed;
    const count = Math.ceil((0.3 + flight + 0.7) * fps);
    for (let f = 0; f < count; f++) {
      const t = f / fps - 0.3;
      await save(`${mode}-${String(f).padStart(3, "0")}`, ([mode, players, from, to, t, flight]) => {
        s.hide();
        s.face(players, [0, -7]);
        s.idle(); s.idle();
        if (t < -0.1) s.tree("CastWindup", 0.9 + t + 0.1);
        else s.tree("CastRelease", Math.min(0.699, t + 0.1));
        if (t >= 0 && t < flight) s.bolt(from, to, t / flight, t);
        if (t >= flight && t < flight + 0.5) s.impact(to, t - flight);
        return s.draw(mode, players);
      }, [mode, players, from, to, t, flight]);
    }
  }
  // The bolt over each kind of backdrop, with and without it.
  const players = [[-1.5, 1.7], [1.6, 0.6]];
  const backdrops = {
    low: { canopy: [0, 4.6, -6], sky: [-3.4, 4.4, -9], cliff: [-3, 0.5, -4.6], deck: [0, 0.7, -3.4], path: [0, 0, 1.6], grass: [-3.2, 0, 0.6] },
    high: { bark: [0, 2.2, -6.2], cliff: [-4, 0.7, -4.6], deck: [0, 0.8, -3.6], path: [0.1, 0, 2.2], grass: [-3.5, 0, 1], player: [1.6, 0.9, 0.6] },
  };
  for (const [mode, list] of Object.entries(backdrops))
    for (const [name, point] of Object.entries(list))
      for (const on of [0, 1])
        await save(`over-${mode}-${name}-${on}`, ([mode, players, point, on]) => {
          s.hide();
          s.face(players, [0, -7]);
          s.tree("CastRelease", 0.12);
          if (on) s.over(mode, players, point, 0.9);
          return s.draw(mode, players);
        }, [mode, players, point, on]);
  // Brightness of the impact at both locks and at the closest free zoom.
  for (const mode of ["low", "high", "free"])
    for (let f = -1; f <= 30; f++)
      await save(`flash-${mode}-${String(f + 1).padStart(2, "0")}`, ([mode, f]) => {
        const players = [[-0.6, 1.2], [0.6, 1.2]];
        s.hide();
        if (f >= 0) s.impact([0, 0, 1.6], f / 60);
        return s.draw(mode, players, { distance: 5, pitch: 0.35 });
      }, [mode, f]);
  writeFileSync(join(out, "info.json"), JSON.stringify(info));
} finally {
  await browser.close();
  await server.close();
  rmSync(cacheDir, { recursive: true, force: true });
}

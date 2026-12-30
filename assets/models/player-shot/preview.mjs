// Renders evidence frames of both throws in the real meadow at the game's 640 x 360.
//   node preview.mjs OUT_DIR      (needs `bun install` and Playwright with Chromium)
// check_shot.py runs this and turns the frames into the previews.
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
const cacheDir = mkdtempSync(join(tmpdir(), "shot-"));
const server = await createServer({
  root: join(repo, "apps/web"), configFile: false, logLevel: "error", cacheDir,
  resolve: { dedupe: ["three"] }, server: { host: "127.0.0.1", port: 0, fs: { allow: [repo] } },
});
await server.listen();
const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const problems = [];
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  await page.route("**/shot-preview", (r) => r.fulfill({ contentType: "text/html", body: '<link rel="icon" href="data:,"><body></body>' }));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/shot-preview`);
  const info = await page.evaluate(async (f) => ((window.s = await (await import(f)).setup()), s.info()), `/@fs${here}preview.js`);
  const save = async (name, fn, arg) => writeFileSync(join(out, name + ".png"), Buffer.from((await page.evaluate(fn, arg)).split(",")[1], "base64"));

  // Speed is a preview value, not a gameplay value.
  for (const [name, mode, seconds] of [["duo", "low", 1.7], ["duo", "high", 1.7], ["flank", "low", 1.9], ["flank", "high", 1.9]]) {
    await page.evaluate(() => s.restart());
    for (let f = 0; f < seconds * 30; f++)
      await save(`${name}-${mode}-${String(f).padStart(3, "0")}`, ([name, mode, t]) => (s[name](t, 14), s.draw(mode)), [name, mode, f / 30]);
  }
  const backdrops = {
    low: { canopy: [0, 4.6, -6], sky: [-3.4, 4.4, -9], cliff: [-3, 0.5, -4.6], deck: [0, 0.7, -3.4], path: [0, 0, 1.6], grass: [-3.2, 0, 0.6] },
    high: { bark: [0, 2.2, -6.2], cliff: [-4, 0.7, -4.6], deck: [0, 0.8, -3.6], path: [0.1, 0, 2.2], grass: [-3.5, 0, 1], player: [1.6, 0.9, 0.6] },
  };
  for (const [mode, list] of Object.entries(backdrops))
    for (const [name, point] of Object.entries(list))
      for (const kind of [0, 1, 2]) await save(`over-${mode}-${name}-${kind}`, (a) => s.over(...a), [mode, point, kind]);
  if (problems.length) throw new Error(problems.join("\n"));
  writeFileSync(join(out, "info.json"), JSON.stringify(info));
} finally {
  await browser.close();
  await server.close();
  rmSync(cacheDir, { recursive: true, force: true });
}

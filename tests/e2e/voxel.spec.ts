/**
 * Multi-stone voxel automation (issue #67): picking two different
 * stones, a single millimetre, four-hit break and reset, both
 * zoom levels, rotation, pointer cancel, count changes, console
 * and WebGL errors on the Vite dev route /voxel/?grid=2 and
 * ?grid=4. Owns tests/e2e/voxel.spec.ts with
 * docs/playtests/voxel-qa/. No production hooks: assertions go
 * through visible UI (#stats, button labels) and matched
 * captures. No timing thresholds.
 *
 * Playwright is a temporary install outside tracked manifests
 * (Codex owns package changes). The spec spawns the Vite dev
 * server itself, or uses ARENA_URL when set. Inert under Bun.
 */
const isBun = typeof (globalThis as { Bun?: unknown }).Bun !== "undefined";

if (!isBun) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { test, expect } = require("@playwright/test");
  const { spawn } = require("node:child_process");
  const { inflateSync } = require("node:zlib");
  const path = require("node:path");

  type Page = import("@playwright/test").Page;
  type TestInfo = import("@playwright/test").TestInfo;

  test.use({
    launchOptions: {
      executablePath: process.env.CHROME_PATH,
      args: process.env.ARENA_SWIFTSHADER
        ? [
            "--no-sandbox",
            "--disable-dev-shm-usage",
            "--use-gl=swiftshader",
            "--enable-unsafe-swiftshader",
          ]
        : ["--no-sandbox", "--disable-dev-shm-usage"],
    },
  });

  // Repo root from this file, not the process working directory.
  const repoRoot = path.resolve(__dirname, "..", "..");
  let server: ReturnType<typeof spawn> | null = null;
  let serverBase = "";
  const base = () => process.env.ARENA_URL ?? serverBase;

  // Serial: parallel workers each spawn a Vite dev server and
  // contend on its dependency cache; startup timed out in CI
  // (issue #142). Other files still run in parallel.
  test.describe.configure({ mode: "serial" });
  test.setTimeout(180_000);

  test.beforeAll(async ({ browser }, testInfo) => {
    testInfo.setTimeout(300_000);
    if (!process.env.ARENA_URL) {
      // Port 0: Vite picks a free port, so parallel workers and a
      // stale server on a fixed port cannot collide or be tested
      // by accident. The chosen URL is read from Vite's output.
      // Direct vite via bun: `bun run` startup under parallel
      // workers timed out before printing its URL (issue #142).
      server = spawn(
        "bun",
        [
          path.join(repoRoot, "apps", "web", "node_modules", "vite", "bin", "vite.js"),
          "--host",
          "127.0.0.1",
          "--port",
          "0",
        ],
        { cwd: path.join(repoRoot, "apps", "web") },
      );
      serverBase = await new Promise<string>((resolve, reject) => {
        let out = "";
        const timer = setTimeout(
          () => reject(new Error("vite dev server timeout: " + out)),
          60_000,
        );
        server.stdout.on("data", (d: Buffer) => {
          out += d.toString();
          const m = out.replace(/\u001b\[[0-9;]*m/g, "").match(/http:\/\/127\.0\.0\.1:(\d+)\//);
          if (m) {
            clearTimeout(timer);
            resolve(`http://127.0.0.1:${m[1]}`);
          }
        });
        server.on("error", reject);
      });
    }
    // Warm-up load (director review, PR #74): on a cold dev
    // server Vite optimizes dependencies (three, GLTFLoader)
    // when the voxel module graph is first requested and then
    // full-reloads the page ("optimized dependencies changed").
    // That reload destroyed the execution context mid-drag.
    // Loading once here forces optimization before any test;
    // gotoVoxel then waits for a stable page. No retry, no
    // fixed sleep: readiness is the visible #stats text.
    const warm = await browser.newPage();
    await warm.goto(`${base()}/voxel/?grid=2`);
    await warm.waitForFunction(
      () =>
        document.querySelector("#stats")?.textContent?.includes("0 broken"),
      undefined,
      { timeout: 120_000 },
    );
    await warm.close();
  });

  test.afterAll(async () => {
    server?.kill();
    server = null;
  });

  const errors = new WeakMap<Page, string[]>();

  async function gotoVoxel(page: Page, grid: 2 | 4) {
    const list: string[] = [];
    errors.set(page, list);
    page.on("pageerror", (e) => list.push(`pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error") list.push(`console: ${m.text()}`);
      if (/webgl/i.test(m.text()) && /error|fail/i.test(m.text()))
        list.push(`webgl: ${m.text()}`);
    });
    page.on("requestfailed", (r) =>
      list.push(`requestfailed: ${r.url()}`),
    );
    await page.setViewportSize({ width: 1120, height: 630 });
    await page.goto(`${base()}/voxel/?grid=${grid}`);
    // Wait until the page is stable: stats ready AND a marker
    // set in the page survives two animation frames. A Vite
    // dependency-optimization reload wipes the marker, in which
    // case we wait for the reloaded page to become ready again
    // instead of testing a half-loaded page.
    for (let attempt = 0; attempt < 4; attempt++) {
      await expect
        .poll(() => stats(page), { timeout: 60_000 })
        .toContain("0 broken");
      const stable = await page
        .evaluate(async () => {
          const w = window as unknown as { __voxelStable?: number };
          w.__voxelStable = 1;
          await new Promise((r) => requestAnimationFrame(r));
          await new Promise((r) => requestAnimationFrame(r));
          return w.__voxelStable === 1;
        })
        .catch(() => false);
      if (stable) return;
    }
    throw new Error("voxel page never became stable");
  }

  const stats = (page: Page) =>
    page.evaluate(() => document.querySelector("#stats")!.textContent!);
  const label = (page: Page, id: string) =>
    page.evaluate(
      (id) => document.querySelector(`#${id}`)!.textContent!,
      id,
    );
  const removed = async (page: Page) =>
    Number((await stats(page)).split(" ")[0].replaceAll(",", ""));
  const broken = async (page: Page) =>
    Number((await stats(page)).match(/(\d+) broken/)![1]);

  async function shot(page: Page, testInfo: TestInfo, name: string) {
    const path = testInfo.outputPath(`${name}.png`);
    await page.screenshot({ path });
    await testInfo.attach(name, { path, contentType: "image/png" });
  }

  async function expectNoErrors(page: Page) {
    expect(errors.get(page) ?? []).toEqual([]);
    // App errors are shown in #results (e.g. capacity refusal).
    const results = await page.evaluate(
      () => document.querySelector("#results")!.textContent!,
    );
    expect(results).toBe("");
  }

  // --- Matched-capture region comparison -----------------------
  // Minimal PNG decoder (8-bit RGB/RGBA, no interlace) so region
  // assertions need no new dependency. Mean absolute per-channel
  // difference over a clip region: animated background (water,
  // idle heroes) stays near 0; a carved/broken/rotated stone
  // moves it well past the thresholds used below.
  function decodePng(buf: Buffer) {
    let off = 8;
    let width = 0;
    let height = 0;
    let colorType = 6;
    const idat: Buffer[] = [];
    while (off < buf.length) {
      const len = buf.readUInt32BE(off);
      const type = buf.toString("ascii", off + 4, off + 8);
      const data = buf.subarray(off + 8, off + 8 + len);
      if (type === "IHDR") {
        width = data.readUInt32BE(0);
        height = data.readUInt32BE(4);
        colorType = data[9];
      } else if (type === "IDAT") idat.push(data);
      off += 12 + len;
    }
    const channels = colorType === 6 ? 4 : 3;
    const raw = inflateSync(Buffer.concat(idat));
    const stride = width * channels;
    const px = Buffer.alloc(height * stride);
    for (let y = 0; y < height; y++) {
      const filter = raw[y * (stride + 1)];
      const row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
      const prev = y ? px.subarray((y - 1) * stride, y * stride) : null;
      const out = px.subarray(y * stride, (y + 1) * stride);
      for (let x = 0; x < stride; x++) {
        const a = x >= channels ? out[x - channels] : 0;
        const b = prev ? prev[x] : 0;
        const c = prev && x >= channels ? prev[x - channels] : 0;
        let v = row[x];
        if (filter === 1) v += a;
        else if (filter === 2) v += b;
        else if (filter === 3) v += (a + b) >> 1;
        else if (filter === 4) {
          const p = a + b - c;
          const pa = Math.abs(p - a);
          const pb = Math.abs(p - b);
          const pc = Math.abs(p - c);
          v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        }
        out[x] = v & 0xff;
      }
    }
    return { width, height, channels, px };
  }

  type Region = { x: number; y: number; width: number; height: number };
  async function regionShot(page: Page, region: Region) {
    return decodePng(await page.screenshot({ clip: region }));
  }
  function regionDiff(
    a: ReturnType<typeof decodePng>,
    b: ReturnType<typeof decodePng>,
  ) {
    expect(b.width).toBe(a.width);
    expect(b.height).toBe(a.height);
    let sum = 0;
    const n = Math.min(a.px.length, b.px.length);
    for (let i = 0; i < n; i++) sum += Math.abs(a.px[i] - b.px[i]);
    return sum / n;
  }
  // Stone regions at 1120x630, grid=2.
  const REGION = {
    bottomLeft: { x: 466, y: 432, width: 92, height: 92 },
    bottomRight: { x: 564, y: 432, width: 92, height: 92 },
    topLeft: { x: 466, y: 334, width: 92, height: 92 },
    stones: { x: 460, y: 330, width: 200, height: 200 },
  };

  // Stone centres at 1120x630, grid=2 (matched captures in docs).
  const GRID2 = {
    bottomLeft: { x: 512, y: 478 },
    bottomRight: { x: 610, y: 478 },
    topLeft: { x: 512, y: 380 },
  };

  test("grid=2: picking two different stones carves each", async ({
    page,
  }, testInfo) => {
    await gotoVoxel(page, 2);
    expect(await label(page, "count")).toBe("4 stones");
    expect(await removed(page)).toBe(0);
    await shot(page, testInfo, "voxel-grid2-intact");
    const blIntact = await regionShot(page, REGION.bottomLeft);
    const tlIntact = await regionShot(page, REGION.topLeft);
    await page.mouse.click(GRID2.bottomLeft.x, GRID2.bottomLeft.y);
    await expect.poll(() => removed(page)).toBeGreaterThan(0);
    const afterFirst = await removed(page);
    // Only the clicked stone changes: forcing every carve onto
    // stone 0 (director mutation) fails the top-left check.
    const blCarved = await regionShot(page, REGION.bottomLeft);
    const tlAfterFirst = await regionShot(page, REGION.topLeft);
    // Measured: carved region ~0.33, untouched ~0.12 (idle
    // animation/shadow drift). Ratio separates them.
    const blDiff = regionDiff(blIntact, blCarved);
    const tlDrift = regionDiff(tlIntact, tlAfterFirst);
    expect(blDiff).toBeGreaterThan(0.15);
    expect(blDiff).toBeGreaterThan(2 * tlDrift);
    await page.mouse.click(GRID2.topLeft.x, GRID2.topLeft.y);
    await expect.poll(() => removed(page)).toBeGreaterThan(afterFirst);
    const tlCarved = await regionShot(page, REGION.topLeft);
    const blAfterSecond = await regionShot(page, REGION.bottomLeft);
    const tlDiff = regionDiff(tlAfterFirst, tlCarved);
    const blDrift = regionDiff(blCarved, blAfterSecond);
    expect(tlDiff).toBeGreaterThan(0.15);
    // 1.5x, not 2x: drift of the untouched stone ran 0.116 to 0.143 against a steady 0.3155.
    expect(tlDiff).toBeGreaterThan(1.5 * blDrift);
    expect(await broken(page)).toBe(0);
    testInfo.annotations.push({
      type: "two-stones",
      description: `removed after first ${afterFirst}, after second ${await removed(page)}`,
    });
    await shot(page, testInfo, "voxel-grid2-two-stones");
    await expectNoErrors(page);
  });

  test("single voxel removes exactly one cubic millimetre", async ({
    page,
  }, testInfo) => {
    await gotoVoxel(page, 2);
    await page.click("#brush");
    expect(await label(page, "brush")).toBe("Single voxel");
    await page.mouse.click(GRID2.bottomLeft.x, GRID2.bottomLeft.y);
    await expect.poll(() => removed(page)).toBe(1);
    expect(await broken(page)).toBe(0);
    await shot(page, testInfo, "voxel-single-mm");
    // Precision probe does not spend integrity: four more single
    // voxels still leave the stone unbroken.
    for (let i = 0; i < 4; i++)
      await page.mouse.click(
        GRID2.bottomLeft.x + 20 + i * 8,
        GRID2.bottomLeft.y,
      );
    await expect.poll(() => removed(page)).toBe(5);
    expect(await broken(page)).toBe(0);
    await expectNoErrors(page);
  });

  test("four normal hits break a stone, reset restores all", async ({
    page,
  }, testInfo) => {
    await gotoVoxel(page, 2);
    const brIntact = await regionShot(page, REGION.bottomRight);
    for (let hit = 1; hit <= 4; hit++) {
      await page.mouse.click(
        GRID2.bottomRight.x + (hit - 2) * 12,
        GRID2.bottomRight.y,
      );
      await expect
        .poll(() => broken(page), { timeout: 30_000 })
        .toBe(hit === 4 ? 1 : 0);
    }
    await shot(page, testInfo, "voxel-grid2-broken");
    // The broken mesh is actually gone from its region.
    const brBroken = await regionShot(page, REGION.bottomRight);
    expect(regionDiff(brIntact, brBroken)).toBeGreaterThan(5);
    await page.click("#reset");
    await expect.poll(() => removed(page)).toBe(0);
    expect(await broken(page)).toBe(0);
    await shot(page, testInfo, "voxel-grid2-reset");
    // Reset restores the mesh: region matches intact again.
    const brReset = await regionShot(page, REGION.bottomRight);
    expect(regionDiff(brIntact, brReset)).toBeLessThan(2);
    await expectNoErrors(page);
  });

  test("both zoom levels target and carve", async ({
    page,
  }, testInfo) => {
    await gotoVoxel(page, 2);
    expect(await label(page, "zoom")).toBe("Inspect");
    const inspectShot = await regionShot(page, REGION.stones);
    await page.click("#zoom"); // Magnify: bottom-left stone
    expect(await label(page, "zoom")).toBe("Magnify");
    await shot(page, testInfo, "voxel-zoom-magnify");
    // The camera actually moved.
    const magnifyShot = await regionShot(page, REGION.stones);
    expect(regionDiff(inspectShot, magnifyShot)).toBeGreaterThan(5);
    await page.mouse.click(560, 360);
    await expect.poll(() => removed(page)).toBeGreaterThan(0);
    const afterMagnify = await removed(page);
    await page.click("#zoom"); // Meadow
    expect(await label(page, "zoom")).toBe("Meadow");
    await shot(page, testInfo, "voxel-zoom-meadow");
    const meadowShot = await regionShot(page, REGION.stones);
    expect(regionDiff(magnifyShot, meadowShot)).toBeGreaterThan(5);
    expect(regionDiff(inspectShot, meadowShot)).toBeGreaterThan(2);
    // Carving works in Meadow too (stones are small/centred).
    await page.mouse.click(560, 330);
    await expect.poll(() => removed(page)).toBeGreaterThan(afterMagnify);
    await page.click("#zoom"); // back to Inspect
    expect(await label(page, "zoom")).toBe("Inspect");
    await expectNoErrors(page);
  });

  test("drag rotates without carving, pointer cancel leaves no stuck drag", async ({
    page,
  }, testInfo) => {
    await gotoVoxel(page, 2);
    const beforeRotate = await regionShot(page, REGION.stones);
    await page.mouse.move(512, 478);
    await page.mouse.down();
    await page.mouse.move(700, 478, { steps: 12 });
    await page.mouse.up();
    expect(await removed(page)).toBe(0);
    await shot(page, testInfo, "voxel-rotated");
    // Rotation actually changed the stones' appearance.
    const afterRotate = await regionShot(page, REGION.stones);
    expect(regionDiff(beforeRotate, afterRotate)).toBeGreaterThan(2);
    // Picking still works after rotation.
    await page.mouse.click(512, 478);
    await expect.poll(() => removed(page)).toBeGreaterThan(0);
    await page.click("#reset");
    await expect.poll(() => removed(page)).toBe(0);
    // Pointer cancel mid-drag: no carve on release, next tap works.
    await page.mouse.move(512, 478);
    await page.mouse.down();
    await page.mouse.move(640, 478, { steps: 6 });
    await page.evaluate(() => {
      const canvas = document.querySelector("canvas")!;
      canvas.dispatchEvent(
        new PointerEvent("pointercancel", {
          pointerId: 1,
          clientX: 640,
          clientY: 478,
          bubbles: true,
        }),
      );
    });
    // Release within 5 px of the press point: without the
    // onpointercancel handler this release would carve, so
    // removed staying 0 proves the cancel cleared the drag.
    await page.mouse.move(514, 478);
    await page.mouse.up();
    expect(await removed(page)).toBe(0);
    await page.mouse.click(512, 478);
    await expect.poll(() => removed(page)).toBeGreaterThan(0);
    await expectNoErrors(page);
  });

  test("grid=4 loads sixteen stones and count button cycles layouts", async ({
    page,
  }, testInfo) => {
    await gotoVoxel(page, 4);
    expect(await label(page, "count")).toBe("16 stones");
    expect(await stats(page)).toContain("/ 8192 blocks");
    await shot(page, testInfo, "voxel-grid4-intact");
    await page.mouse.click(560, 350);
    await expect.poll(() => removed(page)).toBeGreaterThan(0);
    await shot(page, testInfo, "voxel-grid4-carved");
    // Count cycles 16 -> free single -> 4 -> 9 -> 16.
    await page.click("#count");
    await expect
      .poll(() => label(page, "count"), { timeout: 60_000 })
      .toBe("1 stone");
    await page.click("#count");
    await expect
      .poll(() => label(page, "count"), { timeout: 60_000 })
      .toBe("4 stones");
    await page.click("#count");
    await expect
      .poll(() => label(page, "count"), { timeout: 60_000 })
      .toBe("9 stones");
    await page.click("#count");
    await expect
      .poll(() => label(page, "count"), { timeout: 60_000 })
      .toBe("16 stones");
    expect(await removed(page)).toBe(0);
    await expectNoErrors(page);
  });
}

/**
 * Waystone damage, rubble and reset in the playable arena
 * (issue #81), through the debug frame stones array
 * { hp, removed, dressing, chips }. Owns
 * tests/e2e/waystones.spec.ts with docs/playtests/waystones-qa/.
 * Production build, no production hooks beyond the debug frame,
 * no timing thresholds; chip waits are by simulation ticks.
 * Playwright temporary install outside tracked manifests;
 * ARENA_URL supported; inert under Bun.
 */
import { createServer, type Server } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

type Playwright = typeof import("@playwright/test");
type Page = import("@playwright/test").Page;
type TestInfo = import("@playwright/test").TestInfo;

interface DebugFrame {
  tick: number;
  training: {
    health: number[];
    sweep: {
      phase: "windup" | "active" | "recovery";
      age: number;
      swing: number;
      hitSlots: number[];
      origin: { x: number; z: number };
      radius: number;
      sectorDegrees: number;
    };
    feedback: ({ kind: "hit" | "dodged"; tick: number; swing: number } | null)[];
    finished: boolean;
  } | null;
  clips: [string | undefined, number | undefined][];
  casting?: {
    caster: {
      castId: number;
      phase: "windup" | "release" | "recovery";
      age: number;
      aim: {
        point: { x: number; z: number };
        direction: { x: number; z: number };
        targetSlot: number | null;
        lost: boolean;
      };
      circleProgress: { slot: number; signedArcDegrees: number }[];
    };
    bolt: { age: number; traveledMetres: number; totalDistanceMetres: number } | null;
    lostAge: number;
    impactAge: number;
    outcomes: string[];
  } | null;
  environment: { reducedMotion: boolean };
  stones: {
    hp: number;
    removed: number;
    dressing: string | null;
    chips: number;
  }[] | null;
  players: { slot: number; x: number; z: number; dodgeTicks: number }[];
  mode: "free" | "low" | "high";
  eye: [number, number, number];
  /** True when the pillar does NOT block either player. */
  pillar: boolean;
  /** True when the tree does NOT block either player. */
  tree: boolean;
  /** Projected head positions in NDC, per player. */
  heads: [number, number, number][];
}

const isBun =
  typeof (globalThis as { Bun?: unknown }).Bun !== "undefined";

if (!isBun) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const pw = require("@playwright/test") as Playwright;
  register(pw.test, pw.expect);
}

function register(test: Playwright["test"], expect: Playwright["expect"]) {
  test.setTimeout(180_000);
  if (process.env.CHROME_PATH) {
    test.use({
      launchOptions: {
        executablePath: process.env.CHROME_PATH,
        args:
          process.env.ARENA_SWIFTSHADER === "1"
            ? [
                "--no-sandbox",
                "--disable-dev-shm-usage",
                "--use-gl=swiftshader",
                "--enable-unsafe-swiftshader",
              ]
            : ["--no-sandbox"],
      },
    });
  }

  let server: Server | undefined;
  let baseUrl = process.env.ARENA_URL ?? "";

  test.beforeAll(async () => {
    if (baseUrl) return;
    const dist = join(__dirname, "..", "..", "apps", "web", "dist");
    const types: Record<string, string> = {
      ".html": "text/html",
      ".js": "text/javascript",
      ".css": "text/css",
      ".glb": "model/gltf-binary",
    };
    server = createServer(async (req, res) => {
      let path = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
      if (path === "/") path = "/index.html";
      try {
        const data = await readFile(join(dist, normalize(path)));
        res.writeHead(200, {
          "content-type": types[extname(path)] ?? "application/octet-stream",
        });
        res.end(data);
      } catch {
        res.writeHead(404);
        res.end(
          "not found — build first: bun install --frozen-lockfile && bun run build",
        );
      }
    });
    await new Promise<void>((resolve) =>
      server!.listen(0, "127.0.0.1", resolve),
    );
    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("could not start arena test server");
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  test.afterAll(async () => {
    if (!server) return; // ARENA_URL points to an externally managed server.
    await new Promise<void>((resolve) => server?.close(() => resolve()));
  });

  const errorsOf = (page: Page): string[] =>
    ((page as unknown as { __arenaErrors?: string[] }).__arenaErrors ??= []);

  async function gotoArena(
    page: Page,
    viewport = { width: 1120, height: 630 },
  ): Promise<DebugFrame> {
    await page.setViewportSize(viewport);
    if (!errorsOf(page).length) {
      page.on("pageerror", (e) => errorsOf(page).push(`pageerror: ${e.message}`));
      page.on("console", (m) => {
        if (m.type() === "error") errorsOf(page).push(`console: ${m.text()}`);
        // Collect WebGL warnings too; known-benign ones are the
        // SwiftShader ReadPixels stall and THREE's missing
        // KHR_parallel_shader_compile extension notice.
        if (
          /webgl/i.test(m.text()) &&
          !/GPU stall due to ReadPixels|KHR_parallel_shader_compile/.test(
            m.text(),
          )
        )
          errorsOf(page).push(`webgl-${m.type()}: ${m.text()}`);
      });
      page.on("requestfailed", (r) =>
        errorsOf(page).push(`requestfailed: ${r.url()}`),
      );
    }
    await page.goto(`${baseUrl}/?debug=1&start=meadow`);
    await page.waitForFunction(
      () => document.querySelector("canvas")?.dataset.frame,
      undefined,
      { timeout: 30_000 },
    );
    return waitForFrame(page, (f) => f.tick >= 5, "simulation ticking");
  }

  async function frame(page: Page): Promise<DebugFrame> {
    return JSON.parse(
      await page.evaluate(
        () => document.querySelector("canvas")!.dataset.frame!,
      ),
    ) as DebugFrame;
  }

  async function waitForFrame(
    page: Page,
    predicate: (f: DebugFrame) => boolean,
    description: string,
    timeoutMs = 60_000,
  ): Promise<DebugFrame> {
    const deadline = Date.now() + timeoutMs;
    let last = await frame(page);
    while (!predicate(last)) {
      if (Date.now() > deadline) {
        throw new Error(
          `timed out waiting for ${description}; last frame ${JSON.stringify(last)}`,
        );
      }
      await page.waitForTimeout(100);
      last = await frame(page);
    }
    return last;
  }

  async function pressCycleView(page: Page): Promise<DebugFrame> {
    const before = (await frame(page)).mode;
    await page.keyboard.press("KeyC");
    return waitForFrame(page, (f) => f.mode !== before, "view change");
  }

  function expectNoErrors(page: Page) {
    expect(errorsOf(page)).toEqual([]);
  }

  async function shot(page: Page, testInfo: TestInfo, name: string) {
    const path = testInfo.outputPath(`${name}.png`);
    await page.screenshot({ path });
    await testInfo.attach(name, { path, contentType: "image/png" });
  }

  async function waitStones(
    page: Page,
    predicate: (f: DebugFrame) => boolean,
    description: string,
  ): Promise<DebugFrame> {
    return waitForFrame(page, predicate, description, 120_000);
  }
  const intact = (f: DebugFrame) =>
    f.stones !== null &&
    f.stones.length === 2 &&
    f.stones.every(
      (s) => s.dressing === "intact" && s.hp === 100 && s.removed === 0,
    );

  /** Press a throw key and wait for the target stone's hp.
   * Waits until the thrower is idle first: hp changes while the
   * 30-tick throw is still in progress, and a press during it
   * is dropped by the game (director review flake). */
  async function throwAt(
    page: Page,
    key: "KeyF" | "KeyL",
    stone: number,
    hp: number,
  ): Promise<DebugFrame> {
    const slot = key === "KeyF" ? 0 : 1;
    await waitForFrame(
      page,
      (f) => f.clips[slot][0] !== "Shoot",
      `${key} thrower idle before press`,
      60_000,
    );
    await page.keyboard.press(key);
    return waitStones(
      page,
      (f) => f.stones !== null && f.stones[stone].hp === hp,
      `${key} brings stone ${stone} to hp ${hp}`,
    );
  }

  /** Record max chips and the tick chips return to 0, in-page. */
  async function recordChips(page: Page) {
    await page.evaluate(() => {
      const w = window as unknown as {
        __chips?: { max: number; firstTick: number; clearTick: number };
      };
      w.__chips = { max: 0, firstTick: -1, clearTick: -1 };
      const check = () => {
        const f = JSON.parse(
          document.querySelector("canvas")!.dataset.frame!,
        );
        const chips = f.stones?.[0]?.chips ?? 0;
        const rec = w.__chips!;
        if (chips > rec.max) rec.max = chips;
        if (chips > 0 && rec.firstTick < 0) rec.firstTick = f.tick;
        if (rec.firstTick >= 0 && chips === 0 && rec.clearTick < 0) {
          rec.clearTick = f.tick;
          return;
        }
        requestAnimationFrame(check);
      };
      check();
    });
  }
  const chipRecord = (page: Page) =>
    page.evaluate(
      () =>
        (
          window as unknown as {
            __chips: { max: number; firstTick: number; clearTick: number };
          }
        ).__chips,
    );

  test("both stones report intact after load, no request fails", async ({
    page,
  }, testInfo) => {
    await gotoArena(page);
    const f = await waitStones(page, intact, "both stones intact");
    expect(f.stones!.map((s) => s.hp)).toEqual([100, 100]);
    expect(f.stones!.map((s) => s.chips)).toEqual([0, 0]);
    await shot(page, testInfo, "waystones-intact-free");
    expectNoErrors(page);
  });

  test("P1 and P2 each damage only their nearest stone through 100-75-50-25-0", async ({
    page,
  }, testInfo) => {
    await gotoArena(page);
    await waitStones(page, intact, "intact before throws");
    const removedSeq: number[][] = [[], []];
    for (const hp of [75, 50, 25, 0]) {
      const f1 = await throwAt(page, "KeyF", 0, hp);
      // P1 damages only the left stone.
      expect(f1.stones![1].hp).toBe(hp === 75 ? 100 : hp + 25);
      removedSeq[0].push(f1.stones![0].removed);
      const f2 = await throwAt(page, "KeyL", 1, hp);
      expect(f2.stones![0].hp).toBe(hp);
      removedSeq[1].push(f2.stones![1].removed);
      if (hp === 75) await shot(page, testInfo, "waystones-hit-free");
    }
    for (const seq of removedSeq) {
      // removed rises on every hit; second hit removes more
      // than the first (continues down the hole).
      expect(seq[0]).toBeGreaterThan(0);
      expect(seq[1] - seq[0]).toBeGreaterThan(seq[0]);
      expect(seq[2]).toBeGreaterThan(seq[1]);
      expect(seq[3]).toBeGreaterThan(seq[2]);
    }
    testInfo.annotations.push({
      type: "removed-sequences",
      description: `left ${removedSeq[0]} right ${removedSeq[1]}`,
    });
    const broken = await frame(page);
    expect(broken.stones!.map((s) => s.dressing)).toEqual([
      "broken",
      "broken",
    ]);
    await shot(page, testInfo, "waystones-broken-free");
    expectNoErrors(page);
  });

  test("chips appear after a hit and clear by simulation ticks", async ({
    page,
  }, testInfo) => {
    await gotoArena(page);
    await waitStones(page, intact, "intact before chip hit");
    await recordChips(page);
    await throwAt(page, "KeyF", 0, 75);
    await expect
      .poll(async () => (await chipRecord(page)).clearTick, {
        timeout: 120_000,
      })
      .toBeGreaterThan(0);
    const rec = await chipRecord(page);
    expect(rec.max).toBeGreaterThan(0);
    expect(rec.clearTick).toBeGreaterThan(rec.firstTick);
    testInfo.annotations.push({
      type: "chips",
      description: `max ${rec.max} firstTick ${rec.firstTick} clearTick ${rec.clearTick} span ${rec.clearTick - rec.firstTick} ticks`,
    });
    const after = await frame(page);
    expect(after.stones![0].chips).toBe(0);
    expectNoErrors(page);
  });

  test("fourth hit breaks dressing, Enter restores intact", async ({
    page,
  }, testInfo) => {
    await gotoArena(page);
    await waitStones(page, intact, "intact before break");
    for (const hp of [75, 50, 25]) await throwAt(page, "KeyF", 0, hp);
    const mid = await frame(page);
    expect(mid.stones![0].dressing).toBe("intact");
    await throwAt(page, "KeyF", 0, 0);
    const broken = await waitStones(
      page,
      (f) => f.stones?.[0].dressing === "broken",
      "dressing broken on fourth hit",
    );
    expect(broken.stones![1].dressing).toBe("intact");
    await shot(page, testInfo, "waystones-broken-left");
    await page.keyboard.press("Enter");
    const restored = await waitStones(page, intact, "Enter restores stones");
    expect(restored.stones!.map((s) => s.chips)).toEqual([0, 0]);
    await shot(page, testInfo, "waystones-reset");
    expectNoErrors(page);
  });

  test("reduced motion: chips still appear and clear, break still happens", async ({
    page,
  }, testInfo) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await gotoArena(page);
    const reducedFrame = await waitStones(
      page,
      intact,
      "intact reduced motion",
    );
    expect(reducedFrame.environment.reducedMotion).toBe(true);
    await recordChips(page);
    for (const hp of [75, 50, 25, 0]) await throwAt(page, "KeyF", 0, hp);
    const broken = await waitStones(
      page,
      (f) => f.stones?.[0].dressing === "broken",
      "broken under reduced motion",
    );
    expect(broken.stones![0].hp).toBe(0);
    await expect
      .poll(async () => (await chipRecord(page)).clearTick, {
        timeout: 120_000,
      })
      .toBeGreaterThan(0);
    const rec = await chipRecord(page);
    expect(rec.max).toBeGreaterThan(0);
    testInfo.annotations.push({
      type: "chips-reduced",
      description: `max ${rec.max} span ${rec.clearTick - rec.firstTick} ticks`,
    });
    await shot(page, testInfo, "waystones-broken-reduced");
    expectNoErrors(page);
  });

  test("tree and sweep drills leave no chips and no broken stone", async ({
    page,
  }, testInfo) => {
    await gotoArena(page);
    await waitStones(page, intact, "intact before drills");
    for (const hp of [75, 50, 25, 0]) await throwAt(page, "KeyF", 0, hp);
    await waitStones(
      page,
      (f) => f.stones?.[0].dressing === "broken",
      "broken before B",
    );
    await page.keyboard.press("KeyB");
    await waitForFrame(
      page,
      (f) => f.casting != null && f.stones === null,
      "tree drill started",
      60_000,
    );
    await page.keyboard.press("KeyB");
    const afterTree = await waitStones(
      page,
      intact,
      "stones restored after tree drill",
    );
    expect(afterTree.stones!.map((s) => s.chips)).toEqual([0, 0]);
    for (const hp of [75, 50, 25, 0]) await throwAt(page, "KeyL", 1, hp);
    await waitStones(
      page,
      (f) => f.stones?.[1].dressing === "broken",
      "broken before T",
    );
    await page.keyboard.press("KeyT");
    await waitForFrame(
      page,
      (f) => f.training != null && f.stones === null,
      "sweep drill started",
      60_000,
    );
    await page.keyboard.press("KeyT");
    const afterSweep = await waitStones(
      page,
      intact,
      "stones restored after sweep drill",
    );
    expect(afterSweep.stones!.map((s) => s.chips)).toEqual([0, 0]);
    await shot(page, testInfo, "waystones-after-drills");
    expectNoErrors(page);
  });

  test("throw from more than 3.6 m does nothing, dodge cancels a throw", async ({
    page,
  }, testInfo) => {
    await gotoArena(page);
    await waitStones(page, intact, "intact before range test");
    // Walk P1 south, away from both stones, past 3.6 m.
    await page.keyboard.down("KeyS");
    const far = await waitForFrame(
      page,
      (f) =>
        Math.hypot(f.players[0].x + 2.25, f.players[0].z + 1.32) > 3.8 &&
        Math.hypot(f.players[0].x - 2.25, f.players[0].z + 1.32) > 3.8,
      "P1 beyond 3.6 m from both stones",
      120_000,
    );
    await page.keyboard.up("KeyS");
    testInfo.annotations.push({
      type: "range",
      description: `P1 at ${far.players[0].x.toFixed(2)},${far.players[0].z.toFixed(2)}`,
    });
    const tickBefore = (await frame(page)).tick;
    await page.keyboard.press("KeyF");
    await waitForFrame(
      page,
      (f) => f.tick > tickBefore + 90,
      "90 ticks after out-of-range throw",
      120_000,
    );
    const afterFar = await frame(page);
    expect(afterFar.stones!.map((s) => s.hp)).toEqual([100, 100]);
    expect(afterFar.stones!.map((s) => s.removed)).toEqual([0, 0]);
    // Back in range, dodge during windup cancels the throw.
    await page.keyboard.down("KeyW");
    await waitForFrame(
      page,
      (f) => Math.hypot(f.players[0].x + 2.25, f.players[0].z + 1.32) < 3.0,
      "P1 back in range",
      120_000,
    );
    await page.keyboard.up("KeyW");
    // Dodge two simulation ticks after the throw press, driven
    // by the debug frame tick, not animation frames.
    await page.evaluate(() => {
      const down = (code: string) =>
        window.dispatchEvent(
          new KeyboardEvent("keydown", { code, bubbles: true }),
        );
      const up = (code: string) =>
        window.dispatchEvent(
          new KeyboardEvent("keyup", { code, bubbles: true }),
        );
      const canvas = document.querySelector("canvas")!;
      const startTick = JSON.parse(canvas.dataset.frame!).tick;
      down("KeyF");
      up("KeyF");
      const observer = new MutationObserver(() => {
        const tick = JSON.parse(canvas.dataset.frame!).tick;
        if (tick >= startTick + 2) {
          observer.disconnect();
          down("KeyW");
          down("Space");
          up("Space");
        }
      });
      observer.observe(canvas, {
        attributes: true,
        attributeFilter: ["data-frame"],
      });
    });
    const tick2 = (await frame(page)).tick;
    await waitForFrame(
      page,
      (f) => f.tick > tick2 + 90,
      "90 ticks after dodge-cancelled throw",
      120_000,
    );
    await page.keyboard.up("KeyW");
    const afterDodge = await frame(page);
    expect(afterDodge.stones!.map((s) => s.hp)).toEqual([100, 100]);
    expect(afterDodge.stones!.map((s) => s.removed)).toEqual([0, 0]);
    await shot(page, testInfo, "waystones-range-dodge");
    expectNoErrors(page);
  });

  test("matched captures from low and high locks: intact, hit, broken", async ({
    page,
  }, testInfo) => {
    await gotoArena(page);
    await waitStones(page, intact, "intact for captures");
    for (const mode of ["low", "high"] as const) {
      // Enter resets the camera to free, so cycle until the
      // target lock rather than assuming one press.
      for (let i = 0; i < 3 && (await frame(page)).mode !== mode; i++)
        await pressCycleView(page);
      expect((await frame(page)).mode).toBe(mode);
      await shot(page, testInfo, `waystones-${mode}-intact`);
      await page.setViewportSize({ width: 390, height: 844 });
      await shot(page, testInfo, `waystones-portrait-${mode}-intact`);
      await page.setViewportSize({ width: 1120, height: 630 });
      await throwAt(page, "KeyF", 0, 75);
      await shot(page, testInfo, `waystones-${mode}-hit`);
      await page.setViewportSize({ width: 390, height: 844 });
      await shot(page, testInfo, `waystones-portrait-${mode}-hit`);
      await page.setViewportSize({ width: 1120, height: 630 });
      await throwAt(page, "KeyF", 0, 50);
      await throwAt(page, "KeyF", 0, 25);
      await throwAt(page, "KeyF", 0, 0);
      await waitStones(
        page,
        (f) => f.stones?.[0].dressing === "broken",
        `broken for ${mode} capture`,
      );
      await shot(page, testInfo, `waystones-${mode}-broken`);
      await page.setViewportSize({ width: 390, height: 844 });
      await shot(page, testInfo, `waystones-portrait-${mode}-broken`);
      await page.setViewportSize({ width: 1120, height: 630 });
      await page.keyboard.press("Enter");
      await waitStones(page, intact, `reset after ${mode} captures`);
    }
    for (let i = 0; i < 3 && (await frame(page)).mode !== "low"; i++)
      await pressCycleView(page);
    expect((await frame(page)).mode).toBe("low");
    await page.keyboard.down("KeyW");
    await page.keyboard.down("ArrowUp");
    await waitForFrame(
      page,
      (f) => f.players[0].z < -0.4 && f.players[1].z < -0.4,
      "heroes south of stones",
      60_000,
    );
    await page.keyboard.up("KeyW");
    await page.keyboard.up("ArrowUp");
    await shot(page, testInfo, "waystones-low-bridge");
    await page.setViewportSize({ width: 390, height: 844 });
    await shot(page, testInfo, "waystones-portrait-low");
    await pressCycleView(page);
    expect((await frame(page)).mode).toBe("high");
    await shot(page, testInfo, "waystones-portrait-high");

    // Align both heroes with their own stone, directly south at z = 0.
    // Observe rendered ticks inside the page so slow renderers can't overshoot
    // by a full Playwright polling interval. Five ticks cover at most 0.34 m.
    await page.setViewportSize({ width: 1120, height: 630 });
    await page.keyboard.press("Enter");
    await waitForFrame(page, (f) => f.mode === "free" && intact(f), "spawn reset");
    await pressCycleView(page);
    await page.evaluate(() => {
      const keys = ["KeyA", "ArrowRight"];
      const send = (type: string) => {
        for (const code of keys)
          window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
      };
      const canvas = document.querySelector("canvas")!;
      const observer = new MutationObserver(() => {
        const f: DebugFrame = JSON.parse(canvas.dataset.frame!);
        if (f.players[0].x <= -2.1 && f.players[1].x >= 2.1) {
          observer.disconnect();
          send("keyup");
        }
      });
      observer.observe(canvas, { attributes: true, attributeFilter: ["data-frame"] });
      send("keydown");
    });
    const aligned = await waitForFrame(
      page,
      (f) => f.players.every((p, i) =>
        Math.abs(p.x - (i ? 2.25 : -2.25)) < 0.2 && Math.abs(p.z) < 1e-6 && f.clips[i][0] === "Idle",
      ),
      "heroes directly south of both stones",
    );
    expect(aligned.mode).toBe("low");
    await shot(page, testInfo, "waystones-low-hero-south");
    await pressCycleView(page);
    expect((await frame(page)).mode).toBe("high");
    await shot(page, testInfo, "waystones-high-hero-south");
    expectNoErrors(page);
  });
}

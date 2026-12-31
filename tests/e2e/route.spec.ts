/**
 * Route end-to-end tests (issue #82): Windfall Meadow to the bottom of the
 * blue stairs, in the built game.
 *
 * Run like the other suites, see arena.spec.ts. Everything is driven through
 * /?debug=1 and canvas.dataset.frame, and waits count simulation ticks or
 * watch simulation state. No test measures wall-clock time.
 *
 * This file must stay inert under Bun, as the other suites do.
 */
import { createServer, type Server } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

type Playwright = typeof import("@playwright/test");
type Page = import("@playwright/test").Page;
type TestInfo = import("@playwright/test").TestInfo;

interface DebugFrame {
  tick: number;
  mode: "free" | "low" | "high";
  players: { slot: number; x: number; z: number; dodgeTicks: number }[];
  heads: [number, number, number][];
  feet: [number, number, number][];
  eye: [number, number, number];
  clips: [string | null, number][];
  stones: { hp: number; dressing: string | null }[] | null;
  route: {
    ready: boolean;
    gate: "dormant" | "awakening" | "opening" | "open" | "closing";
    night: number;
    zone: "meadow" | "road" | "terrace" | "stairs" | "landing" | "room";
    depth: number;
    progress: number;
    heights: number[];
    stop: boolean;
    entranceShown: boolean;
    moodApplied: number;
  };
  room: { ready: boolean };
}
/** What the page itself saw on every drawn frame. */
interface Log {
  frames: number;
  /** Largest |x| or |y| of any head, where 1 is the edge of the picture. */
  reach: number;
  behind: number;
  /** Lowest z of any player while the gate was not open. */
  shutZ: number;
  zones: string[];
}

const isBun = typeof (globalThis as { Bun?: unknown }).Bun !== "undefined";

if (!isBun) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const pw = require("@playwright/test") as Playwright;
  register(pw.test, pw.expect);
}

/** The curl stands here until it opens (threshold z -28, mouth 0.75 before it). */
const MOUTH_Z = -27.25;
const MEADOW_EDGE_Z = -9.7;
const ROAD = [6.8, 8] as const;

function register(test: Playwright["test"], expect: Playwright["expect"]) {
  test.setTimeout(300_000);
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
      throw new Error("could not start route test server");
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  test.afterAll(async () => {
    if (!server) return; // ARENA_URL points to an externally managed server.
    await new Promise<void>((resolve) => server?.close(() => resolve()));
  });

  const errors = new WeakMap<Page, string[]>();
  const frame = (page: Page) =>
    page.evaluate(
      () => JSON.parse(document.querySelector("canvas")!.dataset.frame!),
    ) as Promise<DebugFrame>;

  async function open(page: Page): Promise<DebugFrame> {
    const seen: string[] = [];
    errors.set(page, seen);
    page.on("pageerror", (e) => seen.push(`pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error") seen.push(`console: ${m.text()}`);
    });
    page.on("requestfailed", (r) => seen.push(`requestfailed: ${r.url()}`));
    await page.setViewportSize({ width: 1120, height: 630 });
    await page.goto(`${baseUrl}/?debug=1&start=meadow`);
    return until(
      page,
      "the route and the first room to load",
      (f) => f.route.ready && f.room.ready,
    );
  }

  async function until(
    page: Page,
    what: string,
    test: (f: DebugFrame) => boolean,
  ): Promise<DebugFrame> {
    const deadline = Date.now() + 90_000;
    let last: DebugFrame | null = null;
    while (Date.now() < deadline) {
      const raw = await page.evaluate(
        () => document.querySelector("canvas")?.dataset.frame,
      );
      last = raw ? (JSON.parse(raw) as DebugFrame) : null;
      if (last && test(last)) return last;
      await page.waitForTimeout(40);
    }
    throw new Error(`timed out waiting for ${what}: ${JSON.stringify(last)}`);
  }

  async function ticks(page: Page, n: number) {
    const start = (await frame(page)).tick;
    return until(page, `${n} ticks`, (f) => f.tick >= start + n);
  }

  /** Reads every drawn frame inside the page, so nothing slips between two polls. */
  async function record(page: Page) {
    await page.evaluate(() => {
      const w = window as unknown as { routeLog: Log };
      w.routeLog = { frames: 0, reach: 0, behind: 0, shutZ: 0, zones: [] };
      new MutationObserver(() => {
        const f = JSON.parse(
          document.querySelector("canvas")!.dataset.frame!,
        ) as DebugFrame;
        const log = w.routeLog;
        log.frames++;
        for (const [x, y, z] of f.heads) {
          log.reach = Math.max(log.reach, Math.abs(x), Math.abs(y));
          if (z >= 1) log.behind++;
        }
        if (f.route.gate !== "open")
          log.shutZ = Math.min(log.shutZ, ...f.players.map((p) => p.z));
        if (!log.zones.includes(f.route.zone)) log.zones.push(f.route.zone);
      }).observe(document.querySelector("canvas")!, {
        attributes: true,
        attributeFilter: ["data-frame"],
      });
    });
  }
  const log = (page: Page) =>
    page.evaluate(() => (window as unknown as { routeLog: Log }).routeLog);

  const KEYS = [
    { left: "KeyA", right: "KeyD", up: "KeyW", down: "KeyS" },
    { left: "ArrowLeft", right: "ArrowRight", up: "ArrowUp", down: "ArrowDown" },
  ] as const;

  /** Drives both players at once to their goals. null leaves a player alone. */
  async function drive(
    page: Page,
    goals: readonly (readonly [number, number] | null)[],
    near = 0.4,
  ): Promise<DebugFrame> {
    const down = new Set<string>();
    try {
      for (let turn = 0; turn < 1500; turn++) {
        const f = await frame(page);
        const want = new Set<string>();
        goals.forEach((goal, i) => {
          if (!goal) return;
          const dx = goal[0] - f.players[i].x,
            dz = goal[1] - f.players[i].z;
          if (Math.abs(dx) > near) want.add(dx > 0 ? KEYS[i].right : KEYS[i].left);
          if (Math.abs(dz) > near) want.add(dz > 0 ? KEYS[i].down : KEYS[i].up);
        });
        for (const key of [...down])
          if (!want.has(key)) {
            await page.keyboard.up(key);
            down.delete(key);
          }
        if (!want.size) return f;
        for (const key of want)
          if (!down.has(key)) {
            await page.keyboard.down(key);
            down.add(key);
          }
        const tick = f.tick;
        await until(page, "the next tick", (g) => g.tick > tick);
      }
    } finally {
      for (const key of down) await page.keyboard.up(key);
    }
    throw new Error(
      `did not reach ${JSON.stringify(goals)}: ${JSON.stringify(await frame(page))}`,
    );
  }
  const both = (z: number) => [
    [ROAD[0], z],
    [ROAD[1], z],
  ] as const;

  async function toRoad(page: Page) {
    await drive(page, [[-0.6, -1.9], [0.6, -1.9]]);
    await drive(page, [[-0.6, -5.4], [0.6, -5.4]]);
    return drive(page, both(-5.6));
  }
  async function view(page: Page, mode: DebugFrame["mode"]) {
    for (let i = 0; i < 3 && (await frame(page)).mode !== mode; i++) {
      const before = (await frame(page)).mode;
      await page.keyboard.press("KeyC");
      await until(page, "the view to change", (f) => f.mode !== before);
    }
    expect((await frame(page)).mode).toBe(mode);
  }
  async function shot(page: Page, info: TestInfo, name: string) {
    const path = info.outputPath(`${name}.png`);
    await page.screenshot({ path });
    await info.attach(name, { path, contentType: "image/png" });
  }
  async function expectFramed(page: Page) {
    const seen = await log(page);
    expect(seen.frames).toBeGreaterThan(20);
    // The camera promises 0.88. Heads may never pass it on any drawn frame.
    expect(seen.reach).toBeLessThanOrEqual(0.881);
    expect(seen.behind).toBe(0);
    return seen;
  }

  for (const mode of ["low", "high"] as const)
    test(`both players walk from the meadow to the bottom of the stairs, ${mode} view`, async ({
      page,
    }, info) => {
      const start = await open(page);
      expect(start.route).toMatchObject({
        zone: "meadow",
        gate: "dormant",
        night: 0,
        depth: 0,
        stop: false,
      });
      await view(page, mode);
      // The camera goes down with them: heads keep their place on the screen.
      const place = (await frame(page)).heads[0][1];
      const expectFollowed = (f: DebugFrame) => {
        for (const head of f.heads) {
          // High view blends toward low on the stairs (issue
          // #95), so heads move down-screen by design; they must
          // stay framed and the shift stays bounded.
          expect(Math.abs(head[1] - place)).toBeLessThan(0.35);
          expect(Math.abs(head[0])).toBeLessThanOrEqual(0.881);
          expect(Math.abs(head[1])).toBeLessThanOrEqual(0.881);
        }
      };
      await record(page);
      await shot(page, info, `${mode}-meadow`);
      const upper = await toRoad(page);
      expect(upper.route.zone).toBe("meadow");
      expect(upper.route.night).toBe(0);

      const threshold = await drive(page, both(MOUTH_Z + 0.5));
      expect(threshold.route.zone).toBe("terrace");
      expect(threshold.route.night).toBe(1);
      expect(threshold.route.heights).toEqual([1.5, 1.5]);
      await until(page, "the gate to open", (f) => f.route.gate === "open");
      await shot(page, info, `${mode}-threshold`);

      let last = threshold.route.heights;
      for (const z of [-31, -34.3, -38]) {
        const stairs = await drive(page, both(z));
        const { route } = stairs;
        expectFollowed(stairs);
        expect(route.zone).toBe("stairs");
        route.heights.forEach((h, i) => expect(h).toBeLessThan(last[i] - 0.5));
        last = route.heights;
        if (z === -34.3) {
          if (mode === "high") {
            // Browser proof of the stairs blend (issue #112):
            // reverted 55-degree/14 m high view puts the eye
            // ~12 m above mean foot elevation here; blended
            // 28-degree/9 m keeps it under 6.5 m.
            const meanHeight =
              stairs.route.heights.reduce((a, b) => a + b, 0) /
              stairs.route.heights.length;
            info.annotations.push({
              type: "high-stairs-eye",
              description: `eye y ${stairs.eye[1].toFixed(2)} mean height ${meanHeight.toFixed(2)}`,
            });
            expect(stairs.eye[1]).toBeLessThan(meanHeight + 6.5);
          }
          await shot(page, info, `${mode}-stairs`);
        }
      }
      await drive(page, both(-43.3));
      // Keep walking: the floor of the room goes on, as low as the landing was.
      await page.keyboard.down("KeyW");
      await page.keyboard.down("ArrowUp");
      const bottom = await ticks(page, 20);
      await page.keyboard.up("KeyW");
      await page.keyboard.up("ArrowUp");
      expect(bottom.route.zone).toBe("room");
      expect(bottom.route.stop).toBe(false);
      expectFollowed(bottom);
      await expect(page.locator("#hud .lw-card")).toBeHidden();
      for (const [i, p] of bottom.players.entries()) {
        expect(p.z).toBeLessThan(-43.6);
        expect(bottom.route.heights[i]).toBeCloseTo(1.5 - 3.78, 6);
      }
      await shot(page, info, `${mode}-bottom`);
      const seen = await expectFramed(page);
      expect(seen.zones).toEqual(["meadow", "road", "terrace", "stairs", "room"]);

      await page.keyboard.press("Enter");
      const home = await until(page, "the reset", (f) => f.route.zone === "meadow");
      expect(home.players.map((p) => [p.x, p.z])).toEqual([
        [-1, 0],
        [1, 0],
      ]);
      expect(home.route).toMatchObject({
        night: 0,
        gate: "dormant",
        depth: 0,
        heights: [0, 0],
        stop: false,
      });
      await expect(page.locator("#hud .lw-card")).toBeHidden();
      expect(errors.get(page)).toEqual([]);
    });

  test("the curl holds an early player until the way is open, and a split party stays in frame", async ({
    page,
  }, info) => {
    await open(page);
    await record(page);
    await drive(page, [[0, -1.9], null]);
    await drive(page, [[0, -5.4], null]);
    await drive(page, [[7.4, -5.6], null]);
    // Lean on the curl from the moment it can be reached.
    await page.keyboard.down("KeyW");
    const waiting = await until(
      page,
      "player 1 at the curl",
      (f) => f.players[0].z < MOUTH_Z + 0.01,
    );
    expect(waiting.route.gate).not.toBe("open");
    await until(page, "player 1 in the room", (f) => f.route.zone === "room");
    await page.keyboard.up("KeyW");
    // Player 2 never left the meadow. Both are still in the picture.
    const split = await ticks(page, 10);
    expect(split.players[1].z).toBe(0);
    expect(split.route.heights[1]).toBe(0);
    expect(split.route.heights[0]).toBeLessThan(-2);
    const seen = await expectFramed(page);
    expect(seen.shutZ).toBeGreaterThanOrEqual(MOUTH_Z - 1e-6);
    info.annotations.push({
      type: "split-party",
      description: `eye ${split.eye.map((v) => v.toFixed(1)).join(",")} heads ${JSON.stringify(split.heads.map((h) => h.map((v) => +v.toFixed(2))))} reach ${seen.reach.toFixed(3)}`,
    });
    await view(page, "high");
    await ticks(page, 5);
    await shot(page, info, "split-party");
    expect(errors.get(page)).toEqual([]);
  });

  test("the drills keep the old meadow edge, and free play opens the road again", async ({
    page,
  }) => {
    await open(page);
    await page.keyboard.press("KeyB");
    await until(page, "the tree drill", (f) => f.players[0].z < -5);
    await drive(page, [null, [7.4, -7]]);
    await page.keyboard.down("ArrowUp");
    const drill = await ticks(page, 90);
    expect(drill.players[1].z).toBe(MEADOW_EDGE_Z);
    expect(drill.route.zone).toBe("meadow");
    await page.keyboard.up("ArrowUp");
    await page.keyboard.press("KeyB");
    await until(page, "free play", (f) => f.players[0].z === 0);
    await drive(page, [null, [0, -1.9]]);
    await drive(page, [null, [0, -5.4]]);
    await drive(page, [null, [7.4, -5.6]]);
    const road = await drive(page, [null, [7.4, -13]]);
    expect(road.route.zone).toBe("road");
    expect(road.route.night).toBeGreaterThan(0);
    expect(errors.get(page)).toEqual([]);
  });

  test("the gate opens in 7.2 seconds of simulation ticks", async ({
    page,
  }, info) => {
    await open(page);
    await page.evaluate(() => {
      const w = window as unknown as {
        gateLog: { wakeTick: number; openTick: number };
      };
      w.gateLog = { wakeTick: -1, openTick: -1 };
      new MutationObserver(() => {
        const f = JSON.parse(
          document.querySelector("canvas")!.dataset.frame!,
        ) as DebugFrame;
        if (f.route.gate !== "dormant" && w.gateLog.wakeTick < 0)
          w.gateLog.wakeTick = f.tick;
        if (f.route.gate === "open" && w.gateLog.openTick < 0)
          w.gateLog.openTick = f.tick;
      }).observe(document.querySelector("canvas")!, {
        attributes: true,
        attributeFilter: ["data-frame"],
      });
    });
    await toRoad(page);
    await drive(page, both(MOUTH_Z + 0.5));
    await until(page, "the gate to open", (f) => f.route.gate === "open");
    const gateLog = await page.evaluate(
      () =>
        (window as unknown as { gateLog: { wakeTick: number; openTick: number } })
          .gateLog,
    );
    info.annotations.push({
      type: "gate-ticks",
      description: `wake ${gateLog.wakeTick} open ${gateLog.openTick} span ${gateLog.openTick - gateLog.wakeTick} ticks`,
    });
    // 7.2 s at 60 ticks/s = 432 ticks, small frame-batch slack.
    expect(gateLog.openTick - gateLog.wakeTick).toBeGreaterThanOrEqual(420);
    expect(gateLog.openTick - gateLog.wakeTick).toBeLessThanOrEqual(445);
    expect(errors.get(page)).toEqual([]);
  });

  test("B and T hide the entrance and restore day light, return restores the route", async ({
    page,
  }, info) => {
    await open(page);
    await toRoad(page);
    const night = await drive(page, both(-20));
    expect(night.route.night).toBeGreaterThan(0.5);
    // Picture state, not player position (issue #112).
    expect(night.route.entranceShown).toBe(true);
    expect(night.route.moodApplied).toBeGreaterThan(0.5);
    for (const key of ["KeyB", "KeyT"] as const) {
      await page.keyboard.press(key);
      const drill = await until(
        page,
        `${key} drill in day light`,
        (f) => f.route.night === 0 && f.route.zone === "meadow",
      );
      expect(drill.route.gate).toBe("dormant");
      expect(drill.route.entranceShown).toBe(false);
      expect(drill.route.moodApplied).toBe(0);
      await shot(page, info, `drill-${key}-daylight`);
      await page.keyboard.press(key);
      await until(
        page,
        "free play restored",
        (f) => f.players[0].z === 0 && f.route.ready,
      );
      await toRoad(page);
      const road = await drive(page, both(-13));
      expect(road.route.zone).toBe("road");
      expect(road.route.night).toBeGreaterThan(0);
      expect(road.route.entranceShown).toBe(true);
      expect(road.route.moodApplied).toBeGreaterThan(0);
      await page.keyboard.press("Enter");
      await until(page, "reset between drills", (f) => f.route.zone === "meadow");
    }
    expect(errors.get(page)).toEqual([]);
  });

  test("a throw at a waystone still works after a walk down and Enter", async ({
    page,
  }) => {
    await open(page);
    await toRoad(page);
    await drive(page, both(MOUTH_Z + 0.5));
    await until(page, "the gate to open", (f) => f.route.gate === "open");
    await drive(page, both(-43.3));
    await page.keyboard.press("Enter");
    const home = await until(
      page,
      "home after Enter",
      (f) => f.route.zone === "meadow" && f.stones?.[0].hp === 100,
    );
    expect(home.players.map((p) => [p.x, p.z])).toEqual([
      [-1, 0],
      [1, 0],
    ]);
    await until(page, "thrower idle", (f) => f.clips[0][0] !== "Shoot");
    await page.keyboard.press("KeyF");
    const hit = await until(
      page,
      "waystone hit after route",
      (f) => f.stones?.[0].hp === 75,
    );
    expect(hit.stones![1].hp).toBe(100);
    expect(errors.get(page)).toEqual([]);
  });

  test("free view near the landing keeps the eye out of the roof", async ({
    page,
  }, info) => {
    await open(page);
    await toRoad(page);
    await drive(page, both(MOUTH_Z + 0.5));
    await until(page, "the gate to open", (f) => f.route.gate === "open");
    const bottom = await drive(page, both(-43.3));
    expect(bottom.mode).toBe("free");
    // Zoom out and orbit up: the eye must stay under the roof
    // ceiling (mean foot elevation + 4.5 m).
    await page.mouse.move(560, 315);
    await page.mouse.wheel(0, 2400);
    await page.mouse.down();
    await page.mouse.move(560, 560, { steps: 12 });
    await page.mouse.up();
    const f = await ticks(page, 10);
    const meanHeight =
      f.route.heights.reduce((a, b) => a + b, 0) / f.route.heights.length;
    info.annotations.push({
      type: "free-eye",
      description: `eye y ${f.eye[1].toFixed(2)} ceiling ${(meanHeight + 4.5).toFixed(2)}`,
    });
    expect(f.eye[1]).toBeLessThanOrEqual(meanHeight + 4.5 + 1e-6);
    await shot(page, info, "free-landing-eye");
    expect(errors.get(page)).toEqual([]);
  });

  test("portrait: both heroes framed at each stop of the route", async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);
    await page.setViewportSize({ width: 390, height: 844 });
    const stops: [string, () => Promise<DebugFrame>][] = [
      ["meadow", async () => frame(page)],
      ["road", async () => { await toRoad(page); return drive(page, both(-13)); }],
      ["threshold", async () => drive(page, both(MOUTH_Z + 0.5))],
      ["stairs", async () => {
        await until(page, "gate open portrait", (f) => f.route.gate === "open");
        return drive(page, both(-34.3));
      }],
      ["landing", async () => drive(page, both(-43.3))],
    ];
    for (const [name, go] of stops) {
      const f = await go();
      for (const head of f.heads) {
        expect(Math.abs(head[0])).toBeLessThanOrEqual(0.881);
        expect(Math.abs(head[1])).toBeLessThanOrEqual(0.881);
        expect(head[2]).toBeLessThan(1);
      }
      for (const foot of f.feet) {
        expect(Math.abs(foot[0])).toBeLessThanOrEqual(0.881);
        expect(Math.abs(foot[1])).toBeLessThanOrEqual(0.881);
        expect(foot[2]).toBeLessThan(1);
      }
      await shot(page, info, `portrait-${name}`);
    }
    expect(errors.get(page)).toEqual([]);
  });
}

/**
 * Windfall Meadow arena end-to-end tests (issue #21).
 *
 * Run with Playwright, a root devDependency:
 *
 *   bun install --frozen-lockfile && bun run build
 *   bun run test:e2e tests/e2e/arena.spec.ts
 *
 * The spec serves apps/web/dist itself on an ephemeral port, or uses
 * ARENA_URL when set (e.g. a Vite dev server). Set CHROME_PATH to use
 * a specific Chromium binary; ARENA_SWIFTSHADER=1 adds the software
 * WebGL flags needed on GPU-less machines.
 *
 * Everything is driven through /?debug=1 and canvas.dataset.frame
 * ({ tick, players, mode, eye, pillar, tree, heads }), and movement
 * is held for a number of simulation ticks rather than wall-clock
 * time, so the tests mean the same thing at 60 fps on a GPU and at
 * software-rendering frame rates.
 *
 * NOTE: bunfig.toml excludes tests/e2e from `bun test`. As a second
 * guard this file stays inert under Bun: the suite registers only
 * when the Bun runtime is absent.
 */
import { createServer, type Server } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

type Playwright = typeof import("@playwright/test");
type Page = import("@playwright/test").Page;
type TestInfo = import("@playwright/test").TestInfo;

interface DebugFrame {
  tick: number;
  players: { slot: number; x: number; z: number; dodgeTicks: number }[];
  mode: "free" | "low" | "high";
  controls: { owner: number; pads: (number | null)[] };
  hud: { inputs: ("keys" | "pad")[] };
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


  const errorsOf = (page: Page): string[] =>
    ((page as unknown as { __arenaErrors?: string[] }).__arenaErrors ??= []);

  async function gotoArena(
    page: Page,
    viewport = { width: 1120, height: 630 },
    fullBuffer = false,
  ): Promise<DebugFrame> {
    await page.setViewportSize(viewport);
    // Slow-runner reproduction (issue #125): ARENA_CPU_THROTTLE=6
    // throttles the page CPU 6x via CDP.
    const throttle = Number(process.env.ARENA_CPU_THROTTLE ?? 0);
    if (throttle > 1) {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: throttle });
    }
    if (!errorsOf(page).length) {
      page.on("pageerror", (e) => errorsOf(page).push(`pageerror: ${e.message}`));
      page.on("console", (m) => {
        if (m.type() === "error") errorsOf(page).push(`console: ${m.text()}`);
      });
      page.on("requestfailed", (r) =>
        errorsOf(page).push(`requestfailed: ${r.url()}`),
      );
      // Simulated standard gamepads, mutated by setPad() below. The
      // game polls navigator.getGamepads() every frame.
      await page.addInitScript(() => {
        const w = window as unknown as { __arenaPads: unknown[] };
        w.__arenaPads = [null, null, null, null];
        Object.defineProperty(navigator, "getGamepads", {
          value: () => w.__arenaPads,
        });
      });
    }
    await page.goto(`${baseUrl}/?debug=1${fullBuffer ? "" : "&buffer=90"}&start=meadow`);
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

  /**
   * Hold keys in the page and release them in the page the
   * frame a condition holds, so release latency under load
   * cannot overshoot (PR #149 director review).
   */
  async function holdUntil(
    page: Page,
    keys: string[],
    predicate: string,
  ): Promise<DebugFrame> {
    await page.evaluate(
      ([codes, src]) => {
        const test = new Function("f", `return (${src})(f)`) as (
          f: unknown,
        ) => boolean;
        const canvas = document.querySelector("canvas")!;
        for (const code of codes as string[])
          window.dispatchEvent(new KeyboardEvent("keydown", { code }));
        const observer = new MutationObserver(() => {
          const f = JSON.parse(canvas.dataset.frame!);
          if (test(f)) {
            observer.disconnect();
            for (const code of codes as string[])
              window.dispatchEvent(new KeyboardEvent("keyup", { code }));
          }
        });
        observer.observe(canvas, {
          attributes: true,
          attributeFilter: ["data-frame"],
        });
      },
      [keys, predicate] as const,
    );
    return waitForFrame(
      page,
      new Function("f", `return (${predicate})(f)`) as never,
      "held condition",
    );
  }

  /** Hold keys until the simulation advances `ticks` ticks. */
  async function holdTicks(
    page: Page,
    keys: string[],
    ticks: number,
  ): Promise<DebugFrame> {
    const start = (await frame(page)).tick;
    for (const key of keys) await page.keyboard.down(key);
    try {
      await page.waitForFunction(
        (target) =>
          JSON.parse(document.querySelector("canvas")!.dataset.frame!).tick >=
          target,
        start + ticks,
        { timeout: 90_000 },
      );
    } finally {
      for (const key of keys) await page.keyboard.up(key);
    }
    await page.waitForTimeout(30);
    return frame(page);
  }

  const SLOT_KEYS = [
    { left: "KeyA", right: "KeyD", up: "KeyW", down: "KeyS" },
    {
      left: "ArrowLeft",
      right: "ArrowRight",
      up: "ArrowUp",
      down: "ArrowDown",
    },
  ] as const;

  /**
   * Closed-loop drive one player to (x, z) with keyboard input.
   * Assumes yaw 0 / locked heading, where W/Up is -Z and D/Right +X.
   */
  async function driveTo(
    page: Page,
    slot: 0 | 1,
    x: number,
    z: number,
    tolerance = 0.3,
  ): Promise<DebugFrame> {
    // Decide on every rendered frame. A driver round trip can keep a key
    // pressed for several extra frames, particularly on software WebGL.
    return page.evaluate(({ slot, x, z, tolerance, keys }) => new Promise<DebugFrame>((resolve, reject) => {
      const canvas = document.querySelector("canvas")!;
      let held = new Set<string>();
      let frames = 0;
      const send = (type: string, code: string) =>
        window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
      const observer = new MutationObserver(() => {
        const frame = JSON.parse(canvas.dataset.frame!) as DebugFrame;
        const p = frame.players[slot];
        const dx = x - p.x, dz = z - p.z;
        const arrived = Math.abs(dx) <= tolerance && Math.abs(dz) <= tolerance;
        if (arrived || ++frames >= 600) {
          observer.disconnect();
          for (const key of held) send("keyup", key);
          if (arrived) resolve(frame);
          else reject(new Error(`driveTo slot ${slot} -> (${x}, ${z}) stalled at ${JSON.stringify(p)}`));
          return;
        }
        const want = new Set<string>();
        if (Math.abs(dx) > tolerance) want.add(dx > 0 ? keys.right : keys.left);
        if (Math.abs(dz) > tolerance) want.add(dz > 0 ? keys.down : keys.up);
        for (const key of held) if (!want.has(key)) send("keyup", key);
        for (const key of want) if (!held.has(key)) send("keydown", key);
        held = want;
      });
      observer.observe(canvas, { attributes: true, attributeFilter: ["data-frame"] });
    }), { slot, x, z, tolerance, keys: SLOT_KEYS[slot] });
  }

  async function pressCycleView(page: Page): Promise<DebugFrame> {
    const before = (await frame(page)).mode;
    await page.keyboard.press("KeyC");
    return waitForFrame(page, (f) => f.mode !== before, "view change");
  }

  function expectHeadsFramed(f: DebugFrame) {
    for (const head of f.heads) {
      // Camera guarantee: |NDC| <= 0.88 (6% of viewport per edge).
      expect(Math.abs(head[0])).toBeLessThanOrEqual(0.881);
      expect(Math.abs(head[1])).toBeLessThanOrEqual(0.881);
      expect(head[2]).toBeLessThan(1);
    }
  }

  function expectNoErrors(page: Page) {
    expect(errorsOf(page)).toEqual([]);
  }

  async function shot(page: Page, testInfo: TestInfo, name: string) {
    const path = testInfo.outputPath(`${name}.png`);
    await page.screenshot({ path });
    await testInfo.attach(name, { path, contentType: "image/png" });
  }

  interface PadState {
    axes?: [number, number, number, number];
    pressed?: number[];
    connected?: boolean;
  }

  async function setPad(page: Page, index: number, state: PadState | null) {
    await page.evaluate(
      ({ index, state }) => {
        const w = window as unknown as { __arenaPads: unknown[] };
        if (state === null) {
          w.__arenaPads[index] = null;
          const event = new Event("gamepaddisconnected") as Event & {
            gamepad?: unknown;
          };
          event.gamepad = { index };
          window.dispatchEvent(event);
          return;
        }
        const pressed = new Set(state.pressed ?? []);
        w.__arenaPads[index] = {
          id: `Simulated standard pad ${index}`,
          index,
          connected: state.connected ?? true,
          mapping: "standard",
          timestamp: performance.now(),
          axes: state.axes ?? [0, 0, 0, 0],
          buttons: Array.from({ length: 17 }, (_, i) => ({
            pressed: pressed.has(i),
            touched: pressed.has(i),
            value: pressed.has(i) ? 1 : 0,
          })),
        };
      },
      { index, state },
    );
  }

  /** Press a pad button long enough for the sim to sample the edge. */
  async function pressPadButton(page: Page, index: number, button: number) {
    await setPad(page, index, { pressed: [button] });
    const start = (await frame(page)).tick;
    await page.waitForFunction(
      (target) =>
        JSON.parse(document.querySelector("canvas")!.dataset.frame!).tick >=
        target,
      start + 4,
      { timeout: 60_000 },
    );
    await setPad(page, index, {});
    await page.waitForTimeout(150);
  }

  /** Join a simulated pad with A. First pad takes P2, second P1. */
  async function joinPad(page: Page, index: number) {
    await setPad(page, index, {});
    await page.waitForTimeout(200);
    await pressPadButton(page, index, 0);
  }

  async function padStickTicks(
    page: Page,
    index: number,
    axes: [number, number, number, number],
    ticks: number,
  ): Promise<DebugFrame> {
    const start = (await frame(page)).tick;
    await setPad(page, index, { axes });
    try {
      await page.waitForFunction(
        (target) =>
          JSON.parse(document.querySelector("canvas")!.dataset.frame!).tick >=
          target,
        start + ticks,
        { timeout: 90_000 },
      );
    } finally {
      await setPad(page, index, {});
    }
    await page.waitForTimeout(150);
    return frame(page);
  }

  /** Whose camera it is and which view, for example "P1 · free". */
  const cameraLabel = async (page: Page) => {
    const { controls, mode } = await frame(page);
    return `P${controls.owner + 1} · ${mode}`;
  };
  /** What each player uses, and which pictures the HUD shows for it. */
  const devices = async (page: Page) => {
    const { controls, hud } = await frame(page);
    return controls.pads.map((id, i) => `${id === null ? "keys" : "pad " + (id + 1)}/${hud.inputs[i]}`);
  };
  const dialogOpen = (page: Page) =>
    page.evaluate(() => document.querySelector("dialog")!.open);

  test("loads, ticks, labels both keyboard players, internal buffer 640x360", async ({
    page,
  }, testInfo) => {
    const f = await gotoArena(page, undefined, true);
    expect(f.mode).toBe("free");
    expect(f.players.map((p) => [p.x, p.z])).toEqual([
      [-1, 0],
      [1, 0],
    ]);
    expectHeadsFramed(f);
    expect(await cameraLabel(page)).toBe("P1 · free");
    expect(await devices(page)).toEqual(["keys/keys", "keys/keys"]);
    const buffer = await page.evaluate(() => {
      const c = document.querySelector("canvas")!;
      return { width: c.width, height: c.height, ua: navigator.userAgent };
    });
    expect(buffer).toMatchObject({ width: 640, height: 360 });
    testInfo.annotations.push({ type: "browser", description: buffer.ua });
    await shot(page, testInfo, "initial-free");
    expectNoErrors(page);
    // The picture players get: no ?debug, still 640x360
    // (director review, PR #149).
    await page.goto(`${baseUrl}/?start=meadow`);
    await page.waitForFunction(
      () => document.querySelector("canvas")!.width !== 300,
    );
    const normal = await page.evaluate(() => {
      const c = document.querySelector("canvas")!;
      return { width: c.width, height: c.height };
    });
    expect(normal).toEqual({ width: 640, height: 360 });
  });

  test("two keyboards share the screen: move together, apart, both dodge", async ({
    page,
  }) => {
    await gotoArena(page);
    // Together toward the bridge, stopping on open ground:
    // on the bridge the rails cap separation at 2.5, and a
    // tick-count hold overshoots onto it under load (CI saw
    // 2.5 against the 2.6 limit, PR #149 review).
    let f = await holdUntil(
      page,
      ["KeyW", "ArrowUp"],
      "(f) => f.players[0].z < -1.2 && f.players[1].z < -1.2",
    );
    expect(f.players[0].z).toBeLessThan(-1.2);
    expect(f.players[1].z).toBeLessThan(-1.2);
    expect(Math.abs(f.players[0].x + 1)).toBeLessThan(0.3);
    expect(Math.abs(f.players[1].x - 1)).toBeLessThan(0.3);
    // Apart. Hold until the separation condition holds, not
    // for a tick count: key latency on a loaded runner ate
    // ticks and CI saw 2.5 against the 2.6 limit (PR #149
    // director review). Limit unchanged.
    f = await holdUntil(
      page,
      ["KeyA", "ArrowRight"],
      "(f) => f.players[1].x - f.players[0].x > 2.6",
    );
    expect(f.players[1].x - f.players[0].x).toBeGreaterThan(2.6);
    expectHeadsFramed(f);
    // Both dodge at once while moving apart: Space (P1) + right
    // Shift (P2). Dodge only triggers with movement input held.
    await page.keyboard.down("KeyA");
    await page.keyboard.down("ArrowRight");
    await page.keyboard.down("Space");
    await page.keyboard.down("ShiftRight");
    f = await waitForFrame(
      page,
      (fr) => fr.players[0].dodgeTicks > 0 && fr.players[1].dodgeTicks > 0,
      "both players dodging",
      30_000,
    );
    await page.keyboard.up("Space");
    await page.keyboard.up("ShiftRight");
    await page.keyboard.up("KeyA");
    await page.keyboard.up("ArrowRight");
    expect(f.players[0].dodgeTicks).toBeGreaterThan(0);
    expect(f.players[1].dodgeTicks).toBeGreaterThan(0);
    expectNoErrors(page);
  });

  test("Space after mouse Resume dodges instead of reopening Controls", async ({
    page,
  }) => {
    await gotoArena(page);
    await page.keyboard.press("KeyH");
    await expect.poll(() => dialogOpen(page)).toBe(true);
    await page.click("#resume");
    await expect.poll(() => dialogOpen(page)).toBe(false);
    // Focus must return to the canvas, not stay on the Resume button
    // (where Space would re-activate it and reopen the dialog).
    expect(
      await page.evaluate(() => document.activeElement?.tagName),
    ).toBe("CANVAS");
    // Dodge needs movement held, so hold W with Space.
    await page.keyboard.down("KeyW");
    await page.keyboard.down("Space");
    const f = await waitForFrame(
      page,
      (fr) => fr.players[0].dodgeTicks > 0,
      "P1 dodge after Resume",
      30_000,
    );
    await page.keyboard.up("Space");
    await page.keyboard.up("KeyW");
    expect(f.players[0].dodgeTicks).toBeGreaterThan(0);
    await page.waitForTimeout(500);
    expect(await dialogOpen(page)).toBe(false);
    expectNoErrors(page);
  });

  test("camera ownership passes with V and ten view changes stay framed", async ({
    page,
  }) => {
    await gotoArena(page);
    await page.keyboard.press("KeyV");
    await expect.poll(() => cameraLabel(page)).toBe("P2 · free");
    await page.keyboard.press("KeyV");
    await expect.poll(() => cameraLabel(page)).toBe("P1 · free");

    const sequence: DebugFrame["mode"][] = [
      "low", "high", "free", "low", "high",
      "free", "low", "high", "free", "low",
    ];
    const eyes: Record<string, number[]> = {};
    for (const expectedMode of sequence) {
      const f = await pressCycleView(page);
      expect(f.mode).toBe(expectedMode);
      expectHeadsFramed(f);
      eyes[f.mode] = f.eye;
      expect(await cameraLabel(page)).toBe(`P1 · ${expectedMode}`);
    }
    // Locked presets really are different angles: low eye below high.
    expect(eyes.low[1]).toBeLessThan(eyes.high[1]);
    // R recenters — and currently also exits the lock back to free.
    // Pinned as observed behaviour; see docs/playtests/arena.md.
    await page.keyboard.press("KeyR");
    const recentered = await waitForFrame(
      page,
      (f) => f.mode === "free",
      "R returns to free view",
    );
    expect(recentered.eye[0]).toBeCloseTo(0, 0);
    expectNoErrors(page);
  });

  test("held movement keeps its heading from rotated orbit through a lock and back", async ({
    page,
  }, info) => {
    await gotoArena(page);
    // Give P1 open ground to travel west across: south-east first,
    // away from the bridge walls and the pillar.
    await driveTo(page, 0, 2, 4, 0.7);
    const angleDiff = (a: number, b: number) =>
      Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

    // Orbit first (drag left, yaw positive, eye toward +X), then
    // hold W. Issue #125: holding W across Playwright waits made
    // travel distance depend on runner speed; on slow runners
    // the hero reached the bridge south edge (z = -2), slid
    // west along it, and the measured heading bent past 25
    // degrees. The whole held sequence now runs in-page on
    // simulation ticks: W held throughout, mode changes and
    // heading windows at fixed tick offsets, so total travel
    // is bounded however slow the runner is.
    await page.mouse.move(560, 315);
    await page.mouse.down();
    await page.mouse.move(310, 315, { steps: 5 });
    await page.mouse.up();
    const orbited = await frame(page);
    expect(orbited.eye[0]).toBeGreaterThan(2); // eye toward +X

    type Sample = { tick: number; x: number; z: number; mode: string };
    const samples = await page.evaluate(
      () =>
        new Promise<Record<string, Sample>>((resolve) => {
          const canvas = document.querySelector("canvas")!;
          const read = (): DebugFrame =>
            JSON.parse(canvas.dataset.frame!) as DebugFrame;
          const key = (code: string, type: "keydown" | "keyup") =>
            window.dispatchEvent(
              new KeyboardEvent(type, { code, bubbles: true }),
            );
          const out: Record<string, Sample> = {};
          let start = -1;
          const mark = (name: string, f: DebugFrame) => {
            out[name] = {
              tick: f.tick,
              x: f.players[0].x,
              z: f.players[0].z,
              mode: f.mode,
            };
          };
          const observer = new MutationObserver(() => {
            const f = read();
            if (start < 0) {
              start = f.tick;
              mark("orbitStart", f);
              key("KeyW", "keydown");
              return;
            }
            const t = f.tick - start;
            if (t >= 18 && !out.orbitEnd) {
              mark("orbitEnd", f);
              key("KeyC", "keydown");
              key("KeyC", "keyup");
            } else if (t >= 24 && !out.lockStart) mark("lockStart", f);
            else if (t >= 42 && !out.lockEnd) {
              mark("lockEnd", f);
              key("KeyC", "keydown");
              key("KeyC", "keyup");
            } else if (t >= 48 && !out.highSeen) {
              mark("highSeen", f);
              key("KeyC", "keydown");
              key("KeyC", "keyup");
            } else if (t >= 54 && !out.freeStart) mark("freeStart", f);
            else if (t >= 72 && !out.freeEnd) {
              mark("freeEnd", f);
              key("KeyW", "keyup");
              observer.disconnect();
              resolve(out);
            }
          });
          observer.observe(canvas, {
            attributes: true,
            attributeFilter: ["data-frame"],
          });
        }),
    );
    const direction = (a: Sample, b: Sample) => ({
      dx: b.x - a.x,
      dz: b.z - a.z,
      angle: Math.atan2(b.x - a.x, b.z - a.z),
    });
    info.annotations.push({
      type: "heading-samples",
      description: JSON.stringify(samples),
    });
    const orbitDir = direction(samples.orbitStart, samples.orbitEnd);
    expect(Math.hypot(orbitDir.dx, orbitDir.dz)).toBeGreaterThan(0.5);
    expect(samples.lockStart.mode).toBe("low");
    const lockDir = direction(samples.lockStart, samples.lockEnd);
    expect(angleDiff(lockDir.angle, orbitDir.angle)).toBeLessThan(
      (25 * Math.PI) / 180,
    );
    // And it is genuinely not lock-forward: -Z would be angle PI.
    expect(angleDiff(lockDir.angle, Math.PI)).toBeGreaterThan(
      (40 * Math.PI) / 180,
    );
    expect(samples.highSeen.mode).toBe("high");
    expect(samples.freeStart.mode).toBe("free");
    const freeDir = direction(samples.freeStart, samples.freeEnd);
    expect(angleDiff(freeDir.angle, orbitDir.angle)).toBeLessThan(
      (25 * Math.PI) / 180,
    );
    expectHeadsFramed(await frame(page));
    expectNoErrors(page);
  });

  test("keyboard plus simulated pad: pad takes P2, arrows go quiet, pad owns camera after V", async ({
    page,
  }) => {
    await gotoArena(page);
    await joinPad(page, 0);
    await expect.poll(() => devices(page)).toEqual(["keys/keys", "pad 1/pad"]);

    // Pad stick moves P2 only.
    let f = await padStickTicks(page, 0, [0, -1, 0, 0], 20);
    expect(f.players[1].z).toBeLessThan(-0.7);
    expect(Math.abs(f.players[0].z)).toBeLessThan(0.2);
    // Arrows no longer drive P2.
    const p2Before = (await frame(page)).players[1];
    f = await holdTicks(page, ["ArrowDown"], 15);
    expect(Math.abs(f.players[1].z - p2Before.z)).toBeLessThan(0.2);
    // WASD still drives P1; pad A dodges P2.
    f = await holdTicks(page, ["KeyW"], 15);
    expect(f.players[0].z).toBeLessThan(-0.5);
    // Pad dodge also needs the stick held.
    await setPad(page, 0, { axes: [0, -1, 0, 0], pressed: [0] });
    f = await waitForFrame(
      page,
      (fr) => fr.players[1].dodgeTicks > 0,
      "pad dodge",
      30_000,
    );
    await setPad(page, 0, {});
    expect(f.players[1].dodgeTicks).toBeGreaterThan(0);

    // Camera: P1 (keyboard) owns it, C works. Pass to P2 (pad):
    // keyboard C and mouse drag stop working, pad LB/right stick do.
    f = await pressCycleView(page);
    expect(f.mode).toBe("low");
    await page.keyboard.press("KeyV");
    await expect.poll(() => cameraLabel(page)).toBe("P2 · low");
    await page.keyboard.press("KeyC");
    await page.waitForTimeout(600);
    expect((await frame(page)).mode).toBe("low");
    await pressPadButton(page, 0, 4); // LB
    f = await waitForFrame(page, (fr) => fr.mode === "high", "pad LB cycle");
    await pressPadButton(page, 0, 4);
    f = await waitForFrame(page, (fr) => fr.mode === "free", "pad LB to free");
    const eyeBefore = (await frame(page)).eye;
    await page.mouse.move(560, 315);
    await page.mouse.down();
    await page.mouse.move(360, 315, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(400);
    const eyeAfterDrag = (await frame(page)).eye;
    expect(Math.abs(eyeAfterDrag[0] - eyeBefore[0])).toBeLessThan(0.5);
    f = await padStickTicks(page, 0, [0, 0, -1, 0], 30);
    expect(Math.abs(f.eye[0] - eyeAfterDrag[0])).toBeGreaterThan(1);
    expectHeadsFramed(f);
    expectNoErrors(page);
  });

  test("two simulated pads: join order, sticks, camera claim with RB", async ({
    page,
  }) => {
    await gotoArena(page);
    await joinPad(page, 0); // first pad -> P2
    await joinPad(page, 1); // second pad -> P1
    // Labels refresh on the animation frame; poll for them.
    await expect
      .poll(() => devices(page), { timeout: 10_000 })
      .toEqual(["pad 2/pad", "pad 1/pad"]);

    // Each stick moves only its player.
    let f = await padStickTicks(page, 1, [0, -1, 0, 0], 20);
    expect(f.players[0].z).toBeLessThan(-0.7);
    expect(Math.abs(f.players[1].z)).toBeLessThan(0.2);
    f = await padStickTicks(page, 0, [1, 0, 0, 0], 15);
    expect(f.players[1].x).toBeGreaterThan(1.5);

    // Owner is P1 (pad index 1). Non-owner LB must not cycle.
    expect(await cameraLabel(page)).toBe("P1 · free");
    await pressPadButton(page, 0, 4);
    await page.waitForTimeout(600);
    expect((await frame(page)).mode).toBe("free");
    // RB claims the camera for P2; then its LB cycles.
    await pressPadButton(page, 0, 5);
    await expect.poll(() => cameraLabel(page)).toBe("P2 · free");
    await pressPadButton(page, 0, 4);
    f = await waitForFrame(page, (fr) => fr.mode === "low", "owner LB cycle");
    expectHeadsFramed(f);
    expectNoErrors(page);
  });

  test("pad disconnect pauses, reconnect in same slot resumes, keyboards fallback works", async ({
    page,
  }) => {
    await gotoArena(page);
    await joinPad(page, 0);
    await padStickTicks(page, 0, [0, -1, 0, 0], 10);

    // Disconnect: dialog opens, notice shows, ticks freeze, and
    // Resume cannot bypass the pause while the pad is missing.
    await setPad(page, 0, null);
    await expect.poll(() => dialogOpen(page)).toBe(true);
    await expect
      .poll(() =>
        page.evaluate(() => document.querySelector("#notice")!.textContent),
      )
      .toContain("Controller disconnected");
    const frozenTick = (await frame(page)).tick;
    await page.waitForTimeout(800);
    expect((await frame(page)).tick).toBe(frozenTick);
    await page.click("#resume");
    await page.waitForTimeout(800);
    expect(await dialogOpen(page)).toBe(true);

    // Reconnect at the original index: notice updates, Resume works,
    // ticks and pad movement resume.
    await setPad(page, 0, {});
    await expect
      .poll(() =>
        page.evaluate(() => document.querySelector("#notice")!.textContent),
      )
      .toContain("Controller restored");
    await page.click("#resume");
    await expect.poll(() => dialogOpen(page)).toBe(false);
    await waitForFrame(
      page,
      (f) => f.tick > frozenTick + 5,
      "ticks resume after reconnect",
    );
    const zBefore = (await frame(page)).players[1].z;
    const f = await padStickTicks(page, 0, [0, -1, 0, 0], 15);
    expect(f.players[1].z).toBeLessThan(zBefore - 0.3);

    // Disconnect again and fall back to keyboards.
    await setPad(page, 0, null);
    await expect.poll(() => dialogOpen(page)).toBe(true);
    await page.click("#keys");
    await expect.poll(() => dialogOpen(page)).toBe(false);
    // The label refreshes on the animation frame after the click,
    // so wait for the actual keyboard label rather than reading it
    // immediately (Codex review on PR #25: dialog closed but the
    // label still showed the pad on a faster machine).
    await expect
      .poll(() => devices(page), { timeout: 10_000 })
      .toEqual(["keys/keys", "keys/keys"]);
    const z2 = (await frame(page)).players[1].z;
    const f2 = await holdTicks(page, ["ArrowUp"], 15);
    expect(f2.players[1].z).toBeLessThan(z2 - 0.3);
    expectNoErrors(page);
  });

  test("bridge presets keep heads framed with clearance; overlap is a known defect", async ({
    page,
  }, testInfo) => {
    await gotoArena(page);
    // Both up the bridge ramp together. Hold until both are
    // past z -2.8, not for a tick count: key-up/down latency
    // on slow runners ate ticks and CI saw P2 at -2.667
    // (issue #125 director review).
    await page.keyboard.down("KeyW");
    await page.keyboard.down("ArrowUp");
    let f: DebugFrame;
    try {
      f = await waitForFrame(
        page,
        (fr) => fr.players[0].z < -2.8 && fr.players[1].z < -2.8,
        "both heroes up the bridge ramp",
      );
    } finally {
      await page.keyboard.up("KeyW");
      await page.keyboard.up("ArrowUp");
    }
    expect(f.players[0].z).toBeLessThan(-2.8);
    expect(f.players[1].z).toBeLessThan(-2.8);
    for (const mode of ["low", "high"] as const) {
      f = await pressCycleView(page);
      expect(f.mode).toBe(mode);
      expectHeadsFramed(f);
      const clearancePx = Math.min(
        ...f.heads.map((h) => ((1 - Math.abs(h[1])) / 2) * 630),
      );
      testInfo.annotations.push({
        type: `bridge-${mode}`,
        description: `tick ${f.tick}, eye ${f.eye.map((v) => v.toFixed(2)).join(",")}, head top/bottom clearance ${clearancePx.toFixed(1)}px @630, heads ${JSON.stringify(f.heads)}`,
      });
      expect(clearancePx).toBeGreaterThan(0.06 * 630 - 1);
      await shot(page, testInfo, `bridge-${mode}`);
    }

    // Overlap: drive both to the same spot. There is no
    // player-player collision, so bodies interpenetrate. This pins
    // the known defect (see docs/playtests/arena.md); if collision
    // is added, update this test and the doc together.
    await page.keyboard.press("Enter");
    await waitForFrame(
      page,
      (fr) => fr.mode === "free" && Math.abs(fr.players[0].x + 1) < 0.2,
      "reset",
    );
    await driveTo(page, 0, 0, 0, 0.45);
    f = await driveTo(page, 1, 0, 0, 0.45);
    const separationPx = Math.hypot(
      (f.heads[1][0] - f.heads[0][0]) * 560,
      (f.heads[1][1] - f.heads[0][1]) * 315,
    );
    testInfo.annotations.push({
      type: "overlap",
      description: `head separation ${separationPx.toFixed(1)}px @1120x630 at coincident positions`,
    });
    expect(separationPx).toBeLessThan(40);
    expectHeadsFramed(f);
    f = await pressCycleView(page);
    expect(f.mode).toBe("low");
    await shot(page, testInfo, "overlap-low");
    expectNoErrors(page);
  });

  test("pillar: presets frame heads with P2 behind the pillar; obstruction flag recorded", async ({
    page,
  }, testInfo) => {
    await gotoArena(page);
    // Route P2 north of the pillar, then east behind it (pillar at
    // x 3.4, z 0). Direct east at z 0 is blocked by pillar collision.
    // Cross north of the waystone at (2.25, -1.32), beside the bridge rail.
    await driveTo(page, 1, 1.5, -2, 0.2);
    await driveTo(page, 1, 3.4, -2, 0.2);
    let f = await driveTo(page, 1, 3.4, -1.4, 0.45);
    // Same tolerance as the drive above: 3.4 - 0.45.
    expect(f.players[1].x).toBeGreaterThanOrEqual(2.95);
    for (const mode of ["low", "high"] as const) {
      f = await pressCycleView(page);
      expect(f.mode).toBe(mode);
      expectHeadsFramed(f);
      testInfo.annotations.push({
        type: `pillar-${mode}`,
        description: `tick ${f.tick}, pillarUnblocked=${f.pillar}, treeUnblocked=${f.tree}, eye ${f.eye.map((v) => v.toFixed(2)).join(",")}, heads ${JSON.stringify(f.heads)}`,
      });
      await shot(page, testInfo, `pillar-${mode}`);
    }
    // Orbit in free view toward +X and record whether the pillar
    // cutaway (translucency) engages.
    f = await pressCycleView(page);
    expect(f.mode).toBe("free");
    await page.mouse.move(560, 315);
    await page.mouse.down();
    await page.mouse.move(160, 315, { steps: 20 });
    await page.mouse.up();
    await page.waitForTimeout(500);
    f = await frame(page);
    testInfo.annotations.push({
      type: "pillar-orbit",
      description: `eye ${f.eye.map((v) => v.toFixed(2)).join(",")}, pillarUnblocked=${f.pillar}`,
    });
    expectHeadsFramed(f);
    await shot(page, testInfo, "pillar-orbit");
    expectNoErrors(page);
  });

  test("narrow portrait viewport: 10 m separation framed, dialog fits", async ({
    page,
  }, testInfo) => {
    await gotoArena(page, { width: 360, height: 640 });
    const buffer = await page.evaluate(() => {
      const c = document.querySelector("canvas")!;
      return { width: c.width, height: c.height };
    });
    testInfo.annotations.push({
      type: "narrow-buffer",
      description: `internal buffer ${buffer.width}x${buffer.height} at 360x640 viewport`,
    });
    // Tick holds are deterministic at any frame rate: 60 ticks at
    // 4 m/s is 4 m. P1 west to about x -5; P2 routes south around
    // the pillar (east at z 0 is blocked) to about x 5, z 0.
    await holdTicks(page, ["KeyA"], 60);
    await holdTicks(page, ["ArrowDown"], 27);
    await holdTicks(page, ["ArrowRight"], 60);
    let f = await holdTicks(page, ["ArrowUp"], 27);
    expect(f.players[1].x - f.players[0].x).toBeGreaterThan(8.5);
    f = await pressCycleView(page);
    expect(f.mode).toBe("low");
    expectHeadsFramed(f);
    // Head points sit at the 0.88 limit: 21.6 px from each side edge
    // at 360 wide. Body width extends past that and is clipped by
    // the screen edge — see the screenshot and the playtest doc.
    const sideClearancePx = Math.min(
      ...f.heads.map((h) => ((1 - Math.abs(h[0])) / 2) * 360),
    );
    testInfo.annotations.push({
      type: "narrow-low",
      description: `tick ${f.tick}, separation ${(f.players[1].x - f.players[0].x).toFixed(2)}m, head side clearance ${sideClearancePx.toFixed(1)}px @360, heads ${JSON.stringify(f.heads)}`,
    });
    expect(sideClearancePx).toBeGreaterThan(20);
    await shot(page, testInfo, "narrow-low");

    await page.keyboard.press("KeyH");
    await expect.poll(() => dialogOpen(page)).toBe(true);
    const box = await page.evaluate(() => {
      const r = document.querySelector("dialog")!.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    });
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(360);
    expect(box.y + box.height).toBeLessThanOrEqual(640);
    await shot(page, testInfo, "narrow-dialog");
    expectNoErrors(page);
  });

  test("frame pacing is recorded, not asserted (environment dependent)", async ({
    page,
  }, testInfo) => {
    const start = await gotoArena(page);
    const intervals = await page.evaluate(
      () =>
        new Promise<number[]>((resolve) => {
          const ts: number[] = [];
          let last = performance.now();
          const t0 = last;
          const loop = (now: number) => {
            ts.push(now - last);
            last = now;
            if (now - t0 < 3000) requestAnimationFrame(loop);
            else resolve(ts.slice(1));
          };
          requestAnimationFrame(loop);
        }),
    );
    const end = await frame(page);
    intervals.sort((a, b) => a - b);
    const median = intervals[Math.floor(intervals.length / 2)] ?? 0;
    const p95 = intervals[Math.floor(intervals.length * 0.95)] ?? 0;
    testInfo.annotations.push({
      type: "frame-pacing",
      description: `rAF intervals n=${intervals.length} median=${median.toFixed(1)}ms p95=${p95.toFixed(1)}ms max=${(intervals[intervals.length - 1] ?? 0).toFixed(1)}ms; sim ticks ${start.tick}->${end.tick} over the sample`,
    });
    expect(intervals.length).toBeGreaterThan(0);
    expect(end.tick).toBeGreaterThan(start.tick);
    expectNoErrors(page);
  });
}

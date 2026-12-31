/**
 * Casting tree drill proof (issue #43): B/T switching, restart,
 * pause, both camera locks, one runner versus two, frozen aim
 * through flight, leaving the ring versus standing in it, impact
 * outcomes, runner labels at crossings, and portrait.
 * Owns tests/e2e/tree.spec.ts with docs/playtests/tree-check.md.
 * No runtime changes.
 *
 * Same harness rules as arena.spec.ts / integrated.spec.ts:
 * the spec serves apps/web/dist
 * itself or uses ARENA_URL, and the file stays inert under Bun.
 * All timing waits on rendered debug-frame conditions
 * (canvas.dataset.frame), never sleeps: caster age/phase, aim
 * lost, bolt in flight, impactAge, outcomes, HUD text.
 *
 * Drill facts: B places players at (-2, -5.4) and (2, -5.4) south
 * of the tree at (0, -7). Windup 120 ticks, release 18, recovery
 * 42. Both players circling 90 degrees inside 1.5-8 m breaks aim
 * and freezes the stale point; the bolt then flies to that point
 * and impacts inside a 1.25 m ring. Running W + Up together from
 * the start breaks aim; turning inward (D + Left) leaves the ring.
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
  casting: {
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
    const keys = SLOT_KEYS[slot];
    for (let i = 0; i < 60; i++) {
      const f = await frame(page);
      const p = f.players[slot];
      const dx = x - p.x;
      const dz = z - p.z;
      if (Math.abs(dx) <= tolerance && Math.abs(dz) <= tolerance) return f;
      const held: string[] = [];
      if (dx > 0.15) held.push(keys.right);
      if (dx < -0.15) held.push(keys.left);
      if (dz > 0.15) held.push(keys.down);
      if (dz < -0.15) held.push(keys.up);
      // Hold in chunks sized to the remaining distance (walk speed
      // 4 m/s at 60 ticks/s; diagonals are normalised), then
      // re-evaluate. Aim at 70% of the remaining distance: key-up
      // latency at low frame rates adds extra ticks, and undershoot
      // converges where exact chunks oscillate around the target.
      const diagonal = held.length > 1 ? Math.SQRT2 : 1;
      const remaining = Math.max(Math.abs(dx), Math.abs(dz));
      const ticks = Math.max(
        2,
        Math.min(
          30,
          Math.round(
            ((remaining * diagonal) / (4 / 60)) *
              (remaining > 1.5 ? 0.7 : 0.45),
          ),
        ),
      );
      await holdTicks(page, held, ticks);
    }
    throw new Error(
      `driveTo slot ${slot} -> (${x}, ${z}) did not converge; last frame ${JSON.stringify(await frame(page))}`,
    );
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

  const dialogOpen = (page: Page) =>
    page.evaluate(() => document.querySelector("dialog")!.open);

  const castingHud = (page: Page) =>
    page.evaluate(() => {
      const el = document.querySelector<HTMLElement>("#casting")!;
      return el.hidden ? "" : (el.textContent ?? "");
    });
  const treeButton = (page: Page) =>
    page.evaluate(
      () => document.querySelector("#tree-drill")!.textContent,
    );
  const runnerTags = (page: Page) =>
    page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>(".runner")].map((el) => ({
        text: el.textContent,
        slot: el.dataset.slot,
        colour: getComputedStyle(el, "::after").backgroundColor,
        hidden: el.hidden,
        left: parseFloat(el.style.left),
        top: parseFloat(el.style.top),
        width: el.getBoundingClientRect().width,
      })),
    );

  async function startTree(page: Page): Promise<DebugFrame> {
    await page.keyboard.press("KeyB");
    return waitForFrame(
      page,
      (f) =>
        f.casting !== null &&
        Math.abs(f.players[0].x + 2) < 0.01 &&
        Math.abs(f.players[1].x - 2) < 0.01 &&
        Math.abs(f.players[0].z + 5.4) < 0.01,
      "tree drill started at drill positions",
    );
  }

  /** Pause in-page at a frame condition, capture, resume. */
  async function captureAt(
    page: Page,
    testInfo: TestInfo,
    name: string,
    condition: string,
  ) {
    await page.evaluate(
      (cond) =>
        new Promise<void>((resolve) => {
          const check = () => {
            const f = JSON.parse(
              document.querySelector("canvas")!.dataset.frame!,
            );
            // eslint-disable-next-line no-eval
            if (eval(cond)) {
              window.dispatchEvent(
                new KeyboardEvent("keydown", {
                  code: "KeyH",
                  bubbles: true,
                }),
              );
              resolve();
              return;
            }
            requestAnimationFrame(check);
          };
          check();
        }),
      condition,
    );
    await expect.poll(() => dialogOpen(page)).toBe(true);
    await page.evaluate(() => {
      document.querySelector("dialog")!.style.visibility = "hidden";
    });
    await shot(page, testInfo, name);
    await page.evaluate(() => {
      document.querySelector("dialog")!.style.visibility = "";
    });
    await page.click("#resume");
    await expect.poll(() => dialogOpen(page)).toBe(false);
  }

  /** Record every distinct aim point seen while a bolt is in flight. */
  async function installBoltAimRecorder(page: Page) {
    await page.evaluate(() => {
      const w = window as unknown as { __boltAims?: string[] };
      w.__boltAims = [];
      const canvas = document.querySelector("canvas")!;
      const check = () => {
        if (!canvas.dataset.frame) return;
        const f = JSON.parse(canvas.dataset.frame);
        if (f.casting?.bolt) {
          const key = JSON.stringify(f.casting.caster.aim.point);
          if (!w.__boltAims!.includes(key)) w.__boltAims!.push(key);
        }
      };
      new MutationObserver(check).observe(canvas, {
        attributes: true,
        attributeFilter: ["data-frame"],
      });
      check();
    });
  }

  async function cycleViewInPage(page: Page, times: number) {
    await page.evaluate((n) => {
      for (let i = 0; i < n; i++)
        window.dispatchEvent(
          new KeyboardEvent("keydown", { code: "KeyC", bubbles: true }),
        );
    }, times);
  }

  /**
   * Start the drill and run north immediately, cycling to the lock
   * in-page while running. Playwright press/poll latency before
   * moving eats windup ticks and the arc no longer completes.
   */
  async function startTreeAndRun(
    page: Page,
    cycles: number,
    escape: "outward" | "leave-other" | null = null,
  ): Promise<DebugFrame> {
    await page.keyboard.press("KeyB");
    await waitForFrame(page, (f) => f.casting !== null, "tree drill started");
    if (escape) {
      // Dispatch escape keys in-page the moment aim breaks;
      // Playwright key latency after the lost frame is enough to
      // miss the ring exit in high lock.
      await page.evaluate((mode) => {
        const check = () => {
          const f = JSON.parse(
            document.querySelector("canvas")!.dataset.frame!,
          );
          if (f.casting?.caster.aim.lost) {
            for (const code of ["KeyW", "ArrowUp"])
              window.dispatchEvent(
                new KeyboardEvent("keyup", { code, bubbles: true }),
              );
            // Outward escape: turning both inward can carry the
            // non-targeted player into the frozen ring.
            const aimX = f.casting.caster.aim.point.x;
            const codes =
              mode === "outward"
                ? ["KeyA", "ArrowRight"]
                : aimX > 0
                  ? ["KeyA"]
                  : ["ArrowRight"];
            for (const code of codes)
              window.dispatchEvent(
                new KeyboardEvent("keydown", { code, bubbles: true }),
              );
            return;
          }
          requestAnimationFrame(check);
        };
        check();
      }, escape);
    }
    await page.keyboard.down("KeyW");
    await page.keyboard.down("ArrowUp");
    await cycleViewInPage(page, cycles);
    try {
      return await waitForFrame(
        page,
        (f) => f.casting?.caster.aim.lost === true,
        "both runners break the tree's aim",
        120_000,
      );
    } finally {
      await page.keyboard.up("KeyW");
      await page.keyboard.up("ArrowUp");
    }
  }

  async function runNorthUntilLost(page: Page): Promise<DebugFrame> {
    await page.keyboard.down("KeyW");
    await page.keyboard.down("ArrowUp");
    try {
      return await waitForFrame(
        page,
        (f) => f.casting?.caster.aim.lost === true,
        "both runners break the tree's aim",
        120_000,
      );
    } finally {
      await page.keyboard.up("KeyW");
      await page.keyboard.up("ArrowUp");
    }
  }

  async function waitImpact(page: Page): Promise<DebugFrame> {
    return waitForFrame(
      page,
      (f) => f.casting !== null && f.casting.impactAge >= 0,
      "bolt impact",
      120_000,
    );
  }

  test("B and T switch drills, restart and pause hold, both locks frame", async ({
    page,
  }, testInfo) => {
    await gotoArena(page);
    const started = await startTree(page);
    expect(started.casting!.caster.phase).toBe("windup");
    await expect.poll(() => treeButton(page)).toBe("Leave tree drill · B");
    await expect
      .poll(() => castingHud(page), { timeout: 10_000 })
      .toContain("Circle the tree together");
    await pressCycleView(page); // low
    const low = await frame(page);
    expect(low.mode).toBe("low");
    expectHeadsFramed(low);
    await pressCycleView(page); // high
    const high = await frame(page);
    expect(high.mode).toBe("high");
    expectHeadsFramed(high);
    await shot(page, testInfo, "tree-high-windup");

    // Pause freezes tick and caster age.
    await page.keyboard.press("KeyH");
    await expect.poll(() => dialogOpen(page)).toBe(true);
    const paused = await frame(page);
    await waitForFrame(page, (f) => f.tick === paused.tick, "paused frame");
    const stillPaused = await frame(page);
    expect(stillPaused.casting!.caster.age).toBe(
      paused.casting!.caster.age,
    );
    await page.click("#resume");
    await expect.poll(() => dialogOpen(page)).toBe(false);
    await waitForFrame(
      page,
      (f) => f.tick > paused.tick + 3,
      "ticks resume after pause",
    );

    // Restart returns to drill positions with a fresh cast.
    await page.keyboard.press("Enter");
    const restarted = await waitForFrame(
      page,
      (f) =>
        f.casting !== null &&
        f.casting.caster.age < 30 &&
        Math.abs(f.players[0].x + 2) < 0.01 &&
        Math.abs(f.players[1].x - 2) < 0.01,
      "Enter restarts the tree drill",
    );
    expect(restarted.casting!.outcomes).toEqual(["", ""]);

    // T switches to the sweep drill; B switches back; B exits.
    await page.keyboard.press("KeyT");
    await waitForFrame(
      page,
      (f) => !f.casting && f.training !== null,
      "T switches to sweep drill",
    );
    await page.keyboard.press("KeyB");
    await waitForFrame(
      page,
      (f) => f.casting !== null && f.training === null,
      "B switches back to tree drill",
    );
    await page.keyboard.press("KeyB");
    await waitForFrame(page, (f) => !f.casting, "B exits tree drill");
    await expect.poll(() => castingHud(page)).toBe("");
    await expect.poll(() => treeButton(page)).toBe("Tree drill · B");
    expectNoErrors(page);
  });

  test("two runners break aim, aim stays frozen through flight, leaving the ring is Safe/Safe", async ({
    page,
  }, testInfo) => {
    await gotoArena(page);
    await installBoltAimRecorder(page);
    const lost = await startTreeAndRun(page, 1, "outward"); // low lock
    const frozenAim = lost.casting!.caster.aim.point;
    expect(lost.casting!.lostAge).toBeGreaterThan(0);
    expect(lost.casting!.lostAge).toBeLessThan(120);
    for (const progress of lost.casting!.caster.circleProgress) {
      expect(Math.abs(progress.signedArcDegrees)).toBeGreaterThanOrEqual(90);
    }
    await expect
      .poll(() => castingHud(page), { timeout: 10_000 })
      .toContain("Aim broken!");
    testInfo.annotations.push({
      type: "aim-lost",
      description: `tick ${lost.tick} age ${lost.casting!.caster.age} lostAge ${lost.casting!.lostAge} frozenAim ${JSON.stringify(frozenAim)} arcs ${lost.casting!.caster.circleProgress.map((p) => p.signedArcDegrees.toFixed(1))}`,
    });
    // Escape keys already dispatched in-page at aim break; capture
    // while escaping (pausing would clear held keys).
    await shot(page, testInfo, "tree-aim-broken-low");
    const impact = await waitImpact(page);
    await page.keyboard.up("KeyA");
    await page.keyboard.up("ArrowRight");
    expect(impact.casting!.outcomes).toEqual(["Safe", "Safe"]);
    expect(impact.casting!.caster.aim.point).toEqual(frozenAim);
    const boltAims = await page.evaluate(
      () =>
        (window as unknown as { __boltAims?: string[] }).__boltAims ?? [],
    );
    expect(boltAims.length).toBeGreaterThan(0);
    expect(boltAims).toEqual([JSON.stringify(frozenAim)]);
    await expect
      .poll(() => castingHud(page), { timeout: 10_000 })
      .toContain("P1 Safe");
    testInfo.annotations.push({
      type: "impact-two-runners",
      description: `tick ${impact.tick} impactAge ${impact.casting!.impactAge} outcomes ${impact.casting!.outcomes} boltAimPoints ${boltAims.length}`,
    });
    await shot(page, testInfo, "tree-impact-safe-safe");
    expectNoErrors(page);
  });

  test("standing in the ring after aim breaks is Hit for the targeted player who stays", async ({
    page,
  }, testInfo) => {
    await gotoArena(page);
    const lost = await startTreeAndRun(page, 2, "leave-other"); // high lock
    // Targeted player stays in the ring; the other leaves outward.
    const impact = await waitImpact(page);
    await page.keyboard.up("KeyA");
    await page.keyboard.up("ArrowRight");
    expect(impact.casting!.caster.aim.point).toEqual(
      lost.casting!.caster.aim.point,
    );
    const target = lost.casting!.caster.aim.point.x > 0 ? 1 : 0;
    expect(impact.casting!.outcomes[target]).toBe("Hit");
    expect(impact.casting!.outcomes[1 - target]).toBe("Safe");
    testInfo.annotations.push({
      type: "impact-stays-in-ring",
      description: `outcomes ${impact.casting!.outcomes} aim ${JSON.stringify(impact.casting!.caster.aim.point)} players ${JSON.stringify(impact.players.map((p) => [p.x.toFixed(2), p.z.toFixed(2)]))}`,
    });
    await shot(page, testInfo, "tree-impact-safe-hit-high");
    expectNoErrors(page);
  });

  test("one runner does not break aim; standing still is Hit/Safe", async ({
    page,
  }, testInfo) => {
    await gotoArena(page);
    await startTree(page);
    await pressCycleView(page); // low
    // Only P1 runs north; aim keeps tracking and settles on P2.
    await page.keyboard.down("KeyW");
    const impact = await waitImpact(page);
    await page.keyboard.up("KeyW");
    expect(impact.casting!.caster.aim.lost).toBe(false);
    expect(impact.casting!.caster.aim.targetSlot).toBe(2);
    expect(impact.casting!.outcomes).toEqual(["Safe", "Hit"]);
    const arcs = impact.casting!.caster.circleProgress.map(
      (p) => p.signedArcDegrees,
    );
    expect(Math.abs(arcs[0])).toBeGreaterThanOrEqual(90);
    expect(Math.abs(arcs[1])).toBeLessThan(1);
    testInfo.annotations.push({
      type: "one-runner",
      description: `outcomes ${impact.casting!.outcomes} arcs ${arcs.map((a) => a.toFixed(1))} aim ${JSON.stringify(impact.casting!.caster.aim.point)}`,
    });
    await shot(page, testInfo, "tree-one-runner-impact");

    // Restart and stand still: tracked player is hit.
    await page.keyboard.press("Enter");
    await waitForFrame(
      page,
      (f) => f.casting !== null && f.casting.caster.age < 30,
      "drill restarted for standing check",
    );
    const standing = await waitImpact(page);
    expect(standing.casting!.caster.aim.lost).toBe(false);
    expect(standing.casting!.outcomes).toEqual(["Hit", "Safe"]);
    await expect
      .poll(() => castingHud(page), { timeout: 10_000 })
      .toContain("P1 Hit");
    await shot(page, testInfo, "tree-standing-impact");
    expectNoErrors(page);
  });

  test("runner labels appear at crossings and swap sides after crossing", async ({
    page,
  }, testInfo) => {
    await gotoArena(page);
    await startTree(page);
    await pressCycleView(page); // low
    // Tags hide while players are far apart on screen.
    const apart = await runnerTags(page);
    expect(apart.every((t) => t.hidden)).toBe(true);
    // Run at each other along z = -5.4 and cross.
    await page.keyboard.down("KeyD");
    await page.keyboard.down("ArrowLeft");
    // Watcher installed before meeting so screenshot latency cannot
    // carry them past the label threshold; it pauses at crossing.
    const crossedPromise = page.evaluate(
      () =>
        new Promise<unknown>((resolve) => {
          const check = () => {
            const f = JSON.parse(
              document.querySelector("canvas")!.dataset.frame!,
            );
            if (f.players[0].x > f.players[1].x + 0.25) {
              window.dispatchEvent(
                new KeyboardEvent("keydown", {
                  code: "KeyH",
                  bubbles: true,
                }),
              );
              resolve(f);
              return;
            }
            requestAnimationFrame(check);
          };
          check();
        }),
    ) as Promise<DebugFrame>;
    const meeting = await waitForFrame(
      page,
      (f) => Math.abs(f.players[0].x - f.players[1].x) < 1.2,
      "players meet",
      60_000,
    );
    const tagsAtMeeting = await runnerTags(page);
    testInfo.annotations.push({
      type: "labels-meeting",
      description: `players ${JSON.stringify(meeting.players.map((p) => p.x.toFixed(2)))} tags ${JSON.stringify(tagsAtMeeting)}`,
    });
    expect(tagsAtMeeting.every((t) => !t.hidden)).toBe(true);
    // An arrow in the colour of each hero's ring, and no words.
    expect(tagsAtMeeting.map((t) => t.slot)).toEqual(["1", "2"]);
    expect(tagsAtMeeting.map((t) => t.text)).toEqual(["", ""]);
    expect(tagsAtMeeting.map((t) => t.colour)).toEqual([
      "rgb(255, 90, 40)",
      "rgb(197, 138, 255)",
    ]);
    await shot(page, testInfo, "tree-labels-meeting");
    const crossed = await crossedPromise;
    await page.keyboard.up("KeyD");
    await page.keyboard.up("ArrowLeft");
    await expect.poll(() => dialogOpen(page)).toBe(true);
    const tagsCrossed = await runnerTags(page);
    testInfo.annotations.push({
      type: "labels-crossed",
      description: `players ${JSON.stringify(crossed.players.map((p) => p.x.toFixed(2)))} tags ${JSON.stringify(tagsCrossed)}`,
    });
    expect(tagsCrossed.every((t) => !t.hidden)).toBe(true);
    // P1 is now on the right; its label follows it there.
    expect(tagsCrossed[0].left).toBeGreaterThan(tagsCrossed[1].left);
    await page.evaluate(() => {
      document.querySelector("dialog")!.style.visibility = "hidden";
    });
    await shot(page, testInfo, "tree-labels-crossed");
    await page.evaluate(() => {
      document.querySelector("dialog")!.style.visibility = "";
    });
    await page.click("#resume");
    await expect.poll(() => dialogOpen(page)).toBe(false);
    expectNoErrors(page);
  });

  test("portrait: two runners break aim and escape, HUD and heads fit", async ({
    page,
  }, testInfo) => {
    await gotoArena(page, { width: 390, height: 844 });
    const buffer = await page.evaluate(() => {
      const canvas = document.querySelector("canvas")!;
      return { width: canvas.width, height: canvas.height };
    });
    testInfo.annotations.push({
      type: "portrait-buffer",
      description: `internal buffer ${buffer.width}x${buffer.height} at 390x844 viewport`,
    });
    const lost = await startTreeAndRun(page, 1, "outward"); // low lock
    expectHeadsFramed(lost);
    const impact = await waitImpact(page);
    await page.keyboard.up("KeyA");
    await page.keyboard.up("ArrowRight");
    expect(impact.casting!.outcomes).toEqual(["Safe", "Safe"]);
    const hudBox = await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>("#casting")!;
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, width: innerWidth };
    });
    expect(hudBox.left).toBeGreaterThanOrEqual(0);
    expect(hudBox.right).toBeLessThanOrEqual(hudBox.width);
    await shot(page, testInfo, "tree-portrait-impact");
    expectNoErrors(page);
  });
}

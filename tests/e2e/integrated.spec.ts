/**
 * Integrated two-player playtest (issue #7): meadow + sweep drill +
 * animation binding, on top of the arena coverage in arena.spec.ts
 * (issue #21, reused rather than repeated). Owns tests/e2e/ with
 * docs/playtests/01.md. No runtime changes.
 *
 * Same harness rules as arena.spec.ts: the spec serves apps/web/dist itself or uses ARENA_URL, movement
 * is held for simulation ticks, and the file stays inert under Bun.
 *
 * Sweep timing: windup 45 ticks, active 6, recovery 36. A dodge
 * started at sweep age 41 is immune (dodge ages 3..11) across the
 * whole active window. At software-rendering frame rates the sim
 * advances up to 5 ticks per frame, so the dodge keys are
 * dispatched in-page at the exact sweep age, as in the trainer
 * playtest notes, instead of racing Playwright key latency.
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
    // The adventurer models load on their own. Until then a clip has no name,
    // and a model that arrives during a pause still reads Idle.
    return waitForFrame(
      page,
      (f) => f.tick >= 5 && f.clips.every((c) => !!c[0]),
      "simulation ticking and models loaded",
    );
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

  const phaseLabel = (page: Page) =>
    page.evaluate(() => document.querySelector("#phase")!.textContent);
  const practiceText = (page: Page) =>
    page.evaluate(
      () => document.querySelector("#practice")!.textContent ?? "",
    );
  const statsText = (page: Page) =>
    page.evaluate(() => {
      const el = document.querySelector<HTMLElement>("#stats")!;
      return el.hidden ? "" : (el.textContent ?? "");
    });

  async function startDrill(page: Page): Promise<DebugFrame> {
    await page.keyboard.press("KeyT");
    return waitForFrame(
      page,
      (f) => f.training !== null && f.training.health.join() === "3,3",
      "sweep drill started at full health",
    );
  }

  /**
   * Dispatch both players' inward-move + dodge keys in-page at the
   * exact sweep age, so frame-rate latency cannot eat the immunity
   * window. Returns the sweep age the keys were dispatched at.
   */
  async function dispatchDodgeAtAge(
    page: Page,
    age: number,
  ): Promise<number> {
    return page.evaluate(
      (targetAge) =>
        new Promise<number>((resolve) => {
          const check = () => {
            const f = JSON.parse(
              document.querySelector("canvas")!.dataset.frame!,
            );
            // Dispatch only inside the immunity window. If a frame
            // batch jumps past it, restart the drill before the
            // active window lands a hit and resolve -1 so the
            // caller can restore the lock and retry; waiting for
            // the next swing would take hits in between.
            if (f.training && f.training.sweep.age > targetAge + 3) {
              window.dispatchEvent(
                new KeyboardEvent("keydown", {
                  code: "Enter",
                  bubbles: true,
                }),
              );
              resolve(-1);
              return;
            }
            if (f.training && f.training.sweep.age >= targetAge) {
              for (const code of [
                "KeyD",
                "ArrowLeft",
                "Space",
                "ShiftRight",
              ]) {
                window.dispatchEvent(
                  new KeyboardEvent("keydown", { code, bubbles: true }),
                );
              }
              resolve(f.training.sweep.age);
              return;
            }
            requestAnimationFrame(check);
          };
          check();
        }),
      age,
    );
  }

  /** Cycle camera mode in-page; keydown handling is synchronous. */
  async function cycleViewInPage(page: Page, times: number) {
    await page.evaluate((n) => {
      for (let i = 0; i < n; i++)
        window.dispatchEvent(
          new KeyboardEvent("keydown", { code: "KeyC", bubbles: true }),
        );
    }, times);
  }

  async function releaseDodgeKeys(page: Page) {
    await page.evaluate(() => {
      for (const code of ["KeyD", "ArrowLeft", "Space", "ShiftRight"]) {
        window.dispatchEvent(
          new KeyboardEvent("keyup", { code, bubbles: true }),
        );
      }
    });
  }

  /**
   * Record the first debug frame matching a named condition, in-page.
   * Screenshot latency at software-rendering frame rates can carry
   * the sim past a transient state (one recovery window) before a
   * Playwright poll reads it; a MutationObserver on the canvas
   * dataset catches every drawn frame.
   */
  async function installRecorder(
    page: Page,
    kind: "hitRecovery" | "dodgedRecovery",
  ) {
    await page.evaluate((k) => {
      const w = window as unknown as { __recorded?: unknown };
      w.__recorded = undefined;
      const canvas = document.querySelector("canvas")!;
      const check = () => {
        if (w.__recorded || !canvas.dataset.frame) return;
        const f = JSON.parse(canvas.dataset.frame);
        if (!f.training || f.training.sweep.phase !== "recovery") return;
        const kinds = f.training.feedback.map(
          (x: { kind: string } | null) => x?.kind,
        );
        if (k === "hitRecovery" && f.training.health.join() === "2,2")
          w.__recorded = f;
        if (
          k === "dodgedRecovery" &&
          kinds.every((x: string) => x === "dodged")
        )
          w.__recorded = f;
      };
      new MutationObserver(check).observe(canvas, {
        attributes: true,
        attributeFilter: ["data-frame"],
      });
      check();
    }, kind);
  }

  async function recordedFrame(
    page: Page,
    description: string,
    timeoutMs = 120_000,
  ): Promise<DebugFrame> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const recorded = await page.evaluate(
        () =>
          (window as unknown as { __recorded?: unknown }).__recorded ?? null,
      );
      if (recorded) return recorded as DebugFrame;
      if (Date.now() > deadline)
        throw new Error(
          `timed out waiting for recorded ${description}; last frame ${JSON.stringify(await frame(page))}`,
        );
      await page.waitForTimeout(150);
    }
  }

  test("integrated startup: join, orbit, zoom, locks, restart, obstruction, clips", async ({
    page,
  }, testInfo) => {
    await gotoArena(page);
    // Clips are null until the models load and motion binds.
    const initial = await waitForFrame(
      page,
      (f) => f.clips.every((c) => c[0] === "Idle"),
      "Idle clips bound",
      60_000,
    );
    testInfo.annotations.push({
      type: "browser",
      description: await page.evaluate(() => navigator.userAgent),
    });
    expect(initial.training).toBeNull();
    expect(initial.clips.map((c) => c[0])).toEqual(["Idle", "Idle"]);
    expect(await cameraLabel(page)).toBe("P1 · free");

    // Walk clip while moving, idle again after stopping.
    await page.keyboard.down("KeyW");
    const walking = await waitForFrame(
      page,
      (f) => f.clips[0][0] === "Walk" && f.players[0].z < -0.3,
      "P1 walking north with Walk clip",
    );
    await page.keyboard.up("KeyW");
    expect(walking.clips[1][0]).toBe("Idle");
    const stopped = await waitForFrame(
      page,
      (f) => f.clips[0][0] === "Idle",
      "P1 back to Idle after stopping",
    );
    expect(stopped.players[0].z).toBeLessThan(-0.3);

    // Orbit drag + wheel zoom change the eye; locks fix the angle.
    const eyeBefore = (await frame(page)).eye;
    await page.mouse.move(560, 315);
    await page.mouse.down();
    await page.mouse.move(760, 315, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(250);
    const orbited = await frame(page);
    expect(
      Math.hypot(
        orbited.eye[0] - eyeBefore[0],
        orbited.eye[2] - eyeBefore[2],
      ),
    ).toBeGreaterThan(1);
    expectHeadsFramed(orbited);
    // Obstruction flags are recorded, whatever they currently say.
    testInfo.annotations.push({
      type: "obstruction-orbit",
      description: `pillarUnblocked=${orbited.pillar} treeUnblocked=${orbited.tree} eye=${orbited.eye.map((v) => v.toFixed(2)).join(",")}`,
    });
    const distBefore = Math.hypot(
      orbited.eye[0],
      orbited.eye[1] - 0.865,
      orbited.eye[2],
    );
    await page.mouse.wheel(0, -600);
    await page.waitForTimeout(250);
    const zoomed = await frame(page);
    const distAfter = Math.hypot(
      zoomed.eye[0],
      zoomed.eye[1] - 0.865,
      zoomed.eye[2],
    );
    expect(distAfter).toBeLessThan(distBefore);

    // Held movement direction survives orbit -> lock -> free.
    await page.keyboard.down("KeyW");
    await holdTicks(page, [], 10);
    const headingBefore = await frame(page);
    await pressCycleView(page); // low lock while W held
    const locked = await holdTicks(page, [], 15);
    expect(locked.mode).toBe("low");
    expect(locked.players[0].z).toBeLessThan(headingBefore.players[0].z);
    await page.keyboard.up("KeyW");
    await pressCycleView(page); // high
    const high = await pressCycleView(page); // free
    expect(high.mode).toBe("free");
    expectHeadsFramed(high);

    // Restart (Enter) returns both players to spawn in exploration.
    await page.keyboard.press("Enter");
    const restarted = await waitForFrame(
      page,
      (f) =>
        f.training === null &&
        Math.abs(f.players[0].x + 1) < 0.01 &&
        Math.abs(f.players[1].x - 1) < 0.01 &&
        Math.abs(f.players[0].z) < 0.01,
      "Enter restart to spawn",
    );
    expect(restarted.clips.map((c) => c[0])).toEqual(["Idle", "Idle"]);
    await shot(page, testInfo, "integrated-startup");
    expectNoErrors(page);
  });

  test("sweep hits both players, F3 stats, pause freezes tick and clips", async ({
    page,
  }, testInfo) => {
    await gotoArena(page);
    const started = await startDrill(page);
    expect(started.players.map((p) => p.z)).toEqual([3.4, 3.4]);
    await expect
      .poll(() => practiceText(page), { timeout: 10_000 })
      .toContain("♥♥♥");
    await page.keyboard.press("F3");
    await expect
      .poll(() => statsText(page), { timeout: 10_000 })
      .toContain("Sector 120° / 3 m");
    await pressCycleView(page); // low lock: both can see the sweep
    await installRecorder(page, "hitRecovery");
    const windup = await waitForFrame(
      page,
      (f) => f.training?.sweep.phase === "windup" && f.training.sweep.age >= 30,
      "sweep windup visible",
    );
    expectHeadsFramed(windup);
    await expect
      .poll(() => phaseLabel(page), { timeout: 10_000 })
      .toContain("Windup");
    await shot(page, testInfo, "sweep-windup-low");

    // Stand still: both take exactly one hit in the first swing.
    // Recorded in-page: screenshot latency can skip the window.
    const hit = await recordedFrame(page, "both players hit once, recovery");
    expect(hit.training!.sweep.hitSlots.slice().sort()).toEqual([1, 2]);
    expect(hit.training!.feedback.map((f) => f?.kind)).toEqual([
      "hit",
      "hit",
    ]);
    testInfo.annotations.push({
      type: "sweep-hit",
      description: `tick ${hit.tick} swing ${hit.training!.sweep.swing} health ${hit.training!.health} hitSlots ${hit.training!.sweep.hitSlots}`,
    });
    await shot(page, testInfo, "sweep-recovery-low");

    // Pause: dialog freezes simulation tick and clip times.
    await page.keyboard.press("KeyH");
    await expect.poll(() => dialogOpen(page)).toBe(true);
    const paused = await frame(page);
    await page.waitForTimeout(1200);
    const stillPaused = await frame(page);
    expect(stillPaused.tick).toBe(paused.tick);
    expect(stillPaused.clips).toEqual(paused.clips);
    await page.click("#resume");
    await expect.poll(() => dialogOpen(page)).toBe(false);
    await waitForFrame(
      page,
      (f) => f.tick > paused.tick + 3,
      "ticks resume after pause",
    );

    // Leave the drill: exploration resumes, training cleared.
    await page.keyboard.press("KeyT");
    const explored = await waitForFrame(
      page,
      (f) => f.training === null,
      "drill exited",
    );
    expect(explored.players[0].z).toBeCloseTo(0, 1);
    expectNoErrors(page);
  });

  test("both players dodge the sweep under low and high locks, clips read in motion", async ({
    page,
  }, testInfo) => {
    await gotoArena(page);
    await startDrill(page);
    for (const lock of ["low", "high"] as const) {
      if (lock === "low") await pressCycleView(page);
      else {
        await page.keyboard.press("Enter"); // joint restart
        await waitForFrame(
          page,
          (f) =>
            f.training !== null &&
            f.training.health.join() === "3,3" &&
            f.training.sweep.age < 20,
          "drill restarted for high lock",
        );
        // Enter also resets the camera to free, so cycle twice.
        // In-page: Playwright press/poll latency eats sweep ticks.
        await cycleViewInPage(page, 2); // free -> low -> high
      }
      await waitForFrame(page, (f) => f.mode === lock, "camera lock rendered");
      // The sim advances up to 5 ticks per drawn frame here, so
      // dispatch waits in-page for the immunity window (sweep age
      // 38..41) across swings if a frame batch jumps past it.
      let dispatchedAt = -1;
      for (let attempt = 0; attempt < 6 && dispatchedAt < 0; attempt++) {
        await installRecorder(page, "dodgedRecovery");
        dispatchedAt = await dispatchDodgeAtAge(page, 38);
        if (dispatchedAt < 0) {
          await waitForFrame(
            page,
            (f) =>
              f.training !== null &&
              f.training.health.join() === "3,3" &&
              f.training.sweep.age < 20,
            "drill restarted after missed dispatch window",
          );
          // Vary frame alignment between attempts; restart timing
          // is otherwise deterministic and misses the same way.
          await page.waitForTimeout(attempt * 90);
          await cycleViewInPage(page, lock === "high" ? 2 : 1);
          testInfo.annotations.push({
            type: `dodge-${lock}-retry`,
            description: "frame batch jumped past dispatch window, restarted",
          });
        }
      }
      expect(dispatchedAt).toBeGreaterThanOrEqual(38);
      expect(dispatchedAt).toBeLessThanOrEqual(41);
      // Mid-dodge capture: pause in-page the moment both dodge
      // clips are mid-roll, so screenshot latency cannot carry the
      // sim into recovery. Is the roll readable without the ring?
      await page.evaluate(
        () =>
          new Promise<void>((resolve) => {
            const check = () => {
              const f = JSON.parse(
                document.querySelector("canvas")!.dataset.frame!,
              );
              if (
                f.players.every(
                  (p: { dodgeTicks: number }) =>
                    p.dodgeTicks >= 6 && p.dodgeTicks <= 14,
                )
              ) {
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
      );
      await expect.poll(() => dialogOpen(page)).toBe(true);
      const dodging = await frame(page);
      expect(dodging.clips.map((c) => c[0])).toEqual(["Dodge", "Dodge"]);
      // Hide the pause dialog for the capture only; the sim stays
      // frozen while it is open.
      await page.evaluate(() => {
        document.querySelector("dialog")!.style.visibility = "hidden";
      });
      await shot(page, testInfo, `dodge-${lock}-midroll`);
      await page.evaluate(() => {
        document.querySelector("dialog")!.style.visibility = "";
      });
      await page.click("#resume");
      await expect.poll(() => dialogOpen(page)).toBe(false);
      testInfo.annotations.push({
        type: `dodge-${lock}`,
        description: `dispatched age ${dispatchedAt}, clips ${JSON.stringify(dodging.clips)}, dodgeTicks ${dodging.players.map((p) => p.dodgeTicks)}`,
      });
      const evaded = await recordedFrame(
        page,
        `both dodged under ${lock} lock`,
      );
      await releaseDodgeKeys(page);
      expect(evaded.mode).toBe(lock);
      expect(evaded.training!.health).toEqual([3, 3]);
      expect(evaded.training!.sweep.hitSlots).toEqual([]);
      expectHeadsFramed(evaded);
      await shot(page, testInfo, `dodge-${lock}-recovery`);
    }
    expectNoErrors(page);
  });

  test("knockout finishes the round, Enter restarts both players", async ({
    page,
  }, testInfo) => {
    await gotoArena(page);
    await startDrill(page);
    await pressCycleView(page); // low
    await pressCycleView(page); // high, as in the trainer notes
    const finished = await waitForFrame(
      page,
      (f) => f.training?.finished === true,
      "knockout after three un-dodged swings",
      240_000,
    );
    expect(finished.training!.health).toEqual([0, 0]);
    await expect
      .poll(() => phaseLabel(page), { timeout: 10_000 })
      .toContain("Round over");
    await page.waitForTimeout(400);
    await shot(page, testInfo, "knockout-high");
    // Finished round is frozen: tick does not advance.
    const frozenTick = (await frame(page)).tick;
    await page.waitForTimeout(1000);
    expect((await frame(page)).tick).toBe(frozenTick);
    testInfo.annotations.push({
      type: "knockout",
      description: `finished tick ${finished.tick} swing ${finished.training!.sweep.swing} health ${finished.training!.health}`,
    });

    await page.keyboard.press("Enter");
    const restarted = await waitForFrame(
      page,
      (f) =>
        f.training !== null &&
        !f.training.finished &&
        f.training.health.join() === "3,3" &&
        f.training.sweep.age < 45,
      "Enter restarts the drill at full health",
    );
    expect(restarted.players.map((p) => p.z)).toEqual([3.4, 3.4]);
    await shot(page, testInfo, "knockout-restarted");
    expectNoErrors(page);
  });

  test("simulated pad joins the drill, disconnect pauses, reconnect resumes", async ({
    page,
  }) => {
    await gotoArena(page);
    await joinPad(page, 0); // first pad -> P2
    await expect
      .poll(() => devices(page), { timeout: 10_000 })
      .toEqual(["keys/keys", "pad 1/pad"]);
    await startDrill(page);
    // Pad stick moves P2 in the drill.
    const zBefore = (await frame(page)).players[1].z;
    const moved = await padStickTicks(page, 0, [0, -1, 0, 0], 15);
    expect(moved.players[1].z).toBeLessThan(zBefore - 0.3);
    expect(moved.clips[1][0]).toBeDefined();

    await setPad(page, 0, null);
    await expect.poll(() => dialogOpen(page)).toBe(true);
    const frozenTick = (await frame(page)).tick;
    await page.waitForTimeout(1000);
    expect((await frame(page)).tick).toBe(frozenTick);
    await setPad(page, 0, {});
    await page.waitForTimeout(300);
    await page.click("#resume");
    await expect.poll(() => dialogOpen(page)).toBe(false);
    await waitForFrame(
      page,
      (f) => f.tick > frozenTick + 3 && f.training !== null,
      "drill resumes after reconnect",
    );
    expectNoErrors(page);
  });

  test("frame pacing is recorded, not asserted (environment dependent)", async ({
    page,
  }, testInfo) => {
    await gotoArena(page);
    await startDrill(page);
    const durationMs = Number(process.env.ARENA_PACING_MS ?? 3000);
    const sample = await page.evaluate(
      (duration) =>
        new Promise<{ intervals: number[]; tickStart: number; tickEnd: number }>(
          (resolve) => {
            const intervals: number[] = [];
            const tickStart = JSON.parse(
              document.querySelector("canvas")!.dataset.frame!,
            ).tick;
            let last = performance.now();
            const started = last;
            const step = (now: number) => {
              intervals.push(now - last);
              last = now;
              if (now - started < duration) requestAnimationFrame(step);
              else
                resolve({
                  intervals,
                  tickStart,
                  tickEnd: JSON.parse(
                    document.querySelector("canvas")!.dataset.frame!,
                  ).tick,
                });
            };
            requestAnimationFrame(step);
          },
        ),
      durationMs,
    );
    const sorted = sample.intervals.slice(1).sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    const p95 = sorted[Math.floor(sorted.length * 0.95)];
    testInfo.annotations.push({
      type: "frame-pacing",
      description: `${durationMs}ms rAF intervals n=${sorted.length} median=${median.toFixed(1)}ms p95=${p95.toFixed(1)}ms max=${sorted[sorted.length - 1].toFixed(1)}ms; sim ticks ${sample.tickStart}->${sample.tickEnd}`,
    });
    expect(sorted.length).toBeGreaterThan(2);
    expectNoErrors(page);
  });
}

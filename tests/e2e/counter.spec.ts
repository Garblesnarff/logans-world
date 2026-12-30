/**
 * Counterattack timing and roles (issue #59): missed early throw,
 * dodge cancellation before release, each role landing a team hit
 * on the real game route (B drill), one credit per cast, reset,
 * pause, impact and next cast, prompts at portrait and both
 * locks, simulated standard pad button 2.
 * Owns tests/e2e/counter.spec.ts with docs/playtests/counter-qa.md.
 * No runtime changes; other suites untouched.
 *
 * Same harness rules as tree.spec.ts: Playwright temporary install
 * outside tracked manifests, self-served apps/web/dist or
 * ARENA_URL, inert under Bun. Timing waits on rendered
 * debug-frame conditions, never sleeps. The walking route mirrors
 * apps/web/counter.test.ts: partner runs north from caster age 2,
 * shooter from age 7, aim breaks, partner returns south into the
 * rear arc, shooter steps inward until age 92, then shoots on the
 * first eligible frame. Keys are dispatched in-page on frame
 * conditions because Playwright latency eats the reaction window.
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
    counter?: {
      age: number[];
      flights: ({ hit: boolean; message: string } | null)[];
      feedback: string;
      score: number;
      rear: boolean[];
      eligible: boolean[];
      ticksLeft: number;
      won: boolean;
    };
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
    await page.goto(`${baseUrl}/?debug=1`);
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

  const cameraLabel = (page: Page) =>
    page.evaluate(() => document.querySelector("#camera")!.textContent);
  const playersLabel = (page: Page) =>
    page.evaluate(() => document.querySelector("#players")!.textContent);
  const dialogOpen = (page: Page) =>
    page.evaluate(() => document.querySelector("dialog")!.open);

  const castingHud = (page: Page) =>
    page.evaluate(() => {
      const el = document.querySelector<HTMLElement>("#casting")!;
      return el.hidden ? "" : (el.textContent ?? "");
    });

  async function startTree(page: Page): Promise<DebugFrame> {
    await page.keyboard.press("KeyB");
    return waitForFrame(
      page,
      (f) => f.casting !== null && f.casting.counter !== undefined,
      "tree drill with counterattack started",
    );
  }

  type RouteLog = {
    lostAge: number;
    eligibleAge: number;
    pressAge: number;
    releaseAge: number;
    wonAge: number;
    ticksLeftAtEligible: number;
  };

  /**
   * Drive the documented walking route in-page on frame
   * conditions and shoot on the first eligible frame.
   */
  async function driveRoute(
    page: Page,
    shooter: 0 | 1,
    cycles: number,
  ): Promise<RouteLog> {
    // Driver installed before B so the age-2/age-7 stagger is
    // not eaten by Playwright latency after the drill starts.
    await page.evaluate(
      ({ shooter, cycles }) => {
        const north = ["KeyW", "ArrowUp"];
        const south = ["KeyS", "ArrowDown"];
        const inward = ["KeyD", "ArrowLeft"];
        const shoot = ["KeyF", "KeyL"];
        const partner = 1 - shooter;
        const w = window as unknown as { __route?: Record<string, number> };
        const log: Record<string, number> = {};
        w.__route = log;
        const down = (code: string) =>
          window.dispatchEvent(
            new KeyboardEvent("keydown", { code, bubbles: true }),
          );
        const up = (code: string) =>
          window.dispatchEvent(
            new KeyboardEvent("keyup", { code, bubbles: true }),
          );
        down("KeyB");
        for (let i = 0; i < cycles; i++) down("KeyC");
        let stage = 0;
        const check = () => {
          const f = JSON.parse(
            document.querySelector("canvas")!.dataset.frame!,
          );
          const c = f.casting;
          if (!c) return requestAnimationFrame(check);
          const age = c.caster.age;
          if (stage === 0 && age >= 2) {
            down(north[partner]);
            stage = 1;
          }
          if (stage === 1 && age >= 7) {
            down(north[shooter]);
            stage = 2;
          }
          if (stage === 2 && c.caster.aim.lost) {
            log.lostAge = c.lostAge;
            up(north[partner]);
            up(north[shooter]);
            down(south[partner]);
            down(inward[shooter]);
            stage = 3;
          }
          if (stage === 3 && age >= 92) {
            up(inward[shooter]);
            stage = 4;
          }
          if (
            stage >= 3 &&
            log.eligibleAge === undefined &&
            c.counter?.eligible[shooter]
          ) {
            log.eligibleAge = age;
            log.ticksLeftAtEligible = c.counter.ticksLeft;
            down(shoot[shooter]);
            up(shoot[shooter]);
            log.pressAge = age;
            stage = 5;
          }
          if (
            log.releaseAge === undefined &&
            c.counter?.flights[shooter]
          ) {
            log.releaseAge = age;
          }
          if (log.wonAge === undefined && c.counter?.won) {
            log.wonAge = age;
            up(south[partner]);
            // Escape outward so the tree spell impact is Safe/Safe.
            down("KeyA");
            down("ArrowRight");
            return;
          }
          if (age > 175 && c.caster.castId > 1) return;
          requestAnimationFrame(check);
        };
        check();
      },
      { shooter, cycles },
    );
    const won = await waitForFrame(
      page,
      (f) => f.casting?.counter?.won === true,
      `P${shooter + 1} team hit`,
      120_000,
    );
    expect(won.casting!.counter!.score).toBe(1);
    return page.evaluate(
      () =>
        (window as unknown as { __route: RouteLog }).__route,
    ) as Promise<RouteLog>;
  }

  test("missed early throw reports break-aim-first and scores nothing", async ({
    page,
  }, testInfo) => {
    await gotoArena(page);
    await startTree(page);
    await expect
      .poll(() => castingHud(page), { timeout: 10_000 })
      .toContain("Shoot   P1 F   ·   P2 L");
    const pressAge = (await frame(page)).casting!.caster.age;
    await page.keyboard.press("KeyF");
    const flight = await waitForFrame(
      page,
      (f) => f.casting?.counter?.flights[0] != null,
      "early throw released",
      60_000,
    );
    expect(flight.casting!.counter!.flights[0]!.hit).toBe(false);
    const releaseAge = flight.casting!.caster.age;
    await expect
      .poll(() => castingHud(page), { timeout: 30_000 })
      .toContain("Miss · Break aim first");
    const after = await frame(page);
    expect(after.casting!.counter!.score).toBe(0);
    expect(after.casting!.counter!.won).toBe(false);
    testInfo.annotations.push({
      type: "early-miss",
      description: `pressAge~${pressAge} releaseAge ${releaseAge} feedback ${after.casting!.counter!.feedback}`,
    });
    await shot(page, testInfo, "counter-early-miss");
    expectNoErrors(page);
  });

  test("dodge before release cancels the throw", async ({
    page,
  }, testInfo) => {
    await gotoArena(page);
    await startTree(page);
    // Press F, then dodge (movement + Space) inside the 12-tick
    // release window, dispatched in-page on frame conditions.
    await page.evaluate(() => {
      const down = (code: string) =>
        window.dispatchEvent(
          new KeyboardEvent("keydown", { code, bubbles: true }),
        );
      const up = (code: string) =>
        window.dispatchEvent(
          new KeyboardEvent("keyup", { code, bubbles: true }),
        );
      let pressAge = -1;
      const check = () => {
        const f = JSON.parse(
          document.querySelector("canvas")!.dataset.frame!,
        );
        const age = f.casting?.caster.age ?? -1;
        if (pressAge < 0 && age >= 5) {
          pressAge = age;
          down("KeyF");
          up("KeyF");
        } else if (pressAge >= 0 && age >= pressAge + 3) {
          down("KeyW");
          down("Space");
          up("Space");
          return;
        }
        requestAnimationFrame(check);
      };
      check();
    });
    // Well past release (press + 12) there must be no flight.
    const after = await waitForFrame(
      page,
      (f) =>
        f.casting !== null &&
        f.casting.caster.age > 40 &&
        f.casting.counter !== undefined,
      "past cancelled release window",
      60_000,
    );
    expect(after.casting!.counter!.flights[0]).toBeNull();
    expect(after.casting!.counter!.score).toBe(0);
    expect(after.casting!.counter!.age[0]).toBe(0);
    await page.keyboard.up("KeyW");
    testInfo.annotations.push({
      type: "dodge-cancel",
      description: `age ${after.casting!.caster.age} flight null score 0 throwAge 0`,
    });
    await shot(page, testInfo, "counter-dodge-cancel");
    expectNoErrors(page);
  });

  for (const shooter of [0, 1] as const) {
    test(`P${shooter + 1} lands the team hit on the real route, one credit per cast`, async ({
      page,
    }, testInfo) => {
      await gotoArena(page);
      const log = await driveRoute(page, shooter, 1); // low lock both roles
      testInfo.annotations.push({
        type: `route-p${shooter + 1}`,
        description: `lostAge ${log.lostAge} eligibleAge ${log.eligibleAge} ticksLeft ${log.ticksLeftAtEligible} pressAge ${log.pressAge} releaseAge ${log.releaseAge} wonAge ${log.wonAge}`,
      });
      expect(log.releaseAge - log.pressAge).toBeGreaterThanOrEqual(10);
      expect(log.releaseAge - log.pressAge).toBeLessThanOrEqual(17);
      await expect
        .poll(() => castingHud(page), { timeout: 30_000 })
        .toContain("Team hit!");
      await shot(page, testInfo, `counter-team-hit-p${shooter + 1}`);
      // One credit per cast: shooting again cannot score again.
      await page.keyboard.press(shooter === 0 ? "KeyF" : "KeyL");
      await page.keyboard.press(shooter === 0 ? "KeyL" : "KeyF");
      const impact = await waitForFrame(
        page,
        (f) => f.casting !== null && f.casting.impactAge >= 0,
        "tree spell impact after team hit",
        120_000,
      );
      expect(impact.casting!.counter!.score).toBe(1);
      testInfo.annotations.push({
        type: `impact-outcomes-p${shooter + 1}`,
        description: `outcomes ${impact.casting!.outcomes}`,
      });
      // Next cast starts; score persists for the drill.
      const next = await waitForFrame(
        page,
        (f) =>
          f.casting !== null &&
          f.casting.caster.castId >= 2 &&
          f.casting.caster.phase === "windup",
        "next cast windup",
        120_000,
      );
      expect(next.casting!.counter!.score).toBe(1);
      expect(next.casting!.counter!.won).toBe(false);
      await shot(page, testInfo, `counter-next-cast-p${shooter + 1}`);
      expectNoErrors(page);
    });
  }

  test("pause freezes the throw, reset clears score and reaction", async ({
    page,
  }, testInfo) => {
    await gotoArena(page);
    const log = await driveRoute(page, 0, 1);
    expect(log.wonAge).toBeGreaterThan(0);
    await page.keyboard.press("KeyH");
    await expect.poll(() => dialogOpen(page)).toBe(true);
    const paused = await frame(page);
    const still = await frame(page);
    expect(still.tick).toBe(paused.tick);
    expect(still.casting!.caster.age).toBe(paused.casting!.caster.age);
    await page.click("#resume");
    await expect.poll(() => dialogOpen(page)).toBe(false);
    await page.keyboard.press("Enter");
    const reset = await waitForFrame(
      page,
      (f) =>
        f.casting !== null &&
        f.casting.caster.age < 30 &&
        Math.abs(f.players[0].x + 2) < 0.01,
      "Enter resets drill",
      60_000,
    );
    expect(reset.casting!.counter!.score).toBe(0);
    expect(reset.casting!.counter!.won).toBe(false);
    expect(reset.casting!.counter!.feedback).toBe("");
    await shot(page, testInfo, "counter-reset");
    expectNoErrors(page);
  });

  test("simulated standard pad button 2 throws for the joined player", async ({
    page,
  }, testInfo) => {
    await gotoArena(page);
    await startTree(page);
    await joinPad(page, 0); // first pad takes P2
    await expect
      .poll(() => castingHud(page), { timeout: 10_000 })
      .toContain("P2 X");
    await pressPadButton(page, 0, 2);
    // Flight lasts ~12 ticks; poll latency can miss it, so wait
    // for the contact feedback the throw produces.
    const flight = await waitForFrame(
      page,
      (f) =>
        f.casting?.counter?.flights[1] != null ||
        f.casting?.counter?.feedback === "Miss · Break aim first",
      "pad button 2 throw released",
      60_000,
    );
    if (flight.casting!.counter!.flights[1])
      expect(flight.casting!.counter!.flights[1]!.hit).toBe(false);
        await expect
      .poll(() => castingHud(page), { timeout: 30_000 })
      .toContain("Miss · Break aim first");
    testInfo.annotations.push({
      type: "pad-button-2",
      description: `releaseAge ${flight.casting!.caster.age} prompt showed P2 X`,
    });
    await shot(page, testInfo, "counter-pad-throw");
    expectNoErrors(page);
  });

  test("prompts fit portrait and both locks", async ({
    page,
  }, testInfo) => {
    await gotoArena(page, { width: 390, height: 844 });
    await startTree(page);
    for (const mode of ["low", "high"] as const) {
      await pressCycleView(page);
      const f = await frame(page);
      expect(f.mode).toBe(mode);
      await expect
        .poll(() => castingHud(page), { timeout: 10_000 })
        .toContain("Shoot   P1 F   ·   P2 L");
      const box = await page.evaluate(() => {
        const el = document.querySelector<HTMLElement>("#casting")!;
        const r = el.getBoundingClientRect();
        return { left: r.left, right: r.right, width: innerWidth };
      });
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(box.width);
      await shot(page, testInfo, `counter-prompt-portrait-${mode}`);
    }
    expectNoErrors(page);
  });
}

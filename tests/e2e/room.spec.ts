/**
 * The first room (issue #82, item 3) in the built game: both heroes walk down
 * into it, dig gold with the pickaxe, break pillars into cover, and Enter gives
 * everything back.
 *
 * Run like the other suites, see arena.spec.ts. Everything is driven through
 * /?debug=1 and canvas.dataset.frame. Waits count simulation ticks or watch
 * simulation state. No test measures wall-clock time. `&pickaxe=1` gives the
 * party the pickaxe, so that these tests need no tree fight. The real way to
 * the pickaxe is in treefight.spec.ts.
 *
 * This file must stay inert under Bun, as the other suites do.
 */
import { createServer, type Server } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

type Playwright = typeof import("@playwright/test");
type Page = import("@playwright/test").Page;
type TestInfo = import("@playwright/test").TestInfo;

interface Cube {
  propId: string;
  material: "ore" | "pillar";
  hp: number;
  broken: boolean;
  removed: number;
}
interface DebugFrame {
  tick: number;
  mode: "free" | "low" | "high";
  players: { slot: number; x: number; z: number; dodgeTicks: number }[];
  heads: [number, number, number][];
  clips: [string | null, number][];
  party: { pickaxe: boolean };
  route: { ready: boolean; gate: string; zone: string; heights: number[]; stop: boolean };
  sound: { ready: boolean; fired: { tick: number; sound: string }[] };
  room: {
    ready: boolean;
    zones: string[];
    drawn: { room: boolean; meadow: boolean; stairs: boolean };
    cubes: Cube[];
    gold: { party: number; players: Record<"1" | "2", number> };
    covers: { propId: string; centre: { x: number; z: number }; radius: number }[];
    holders: number[];
    swings: { phase: string; age: number; nextSeq: number }[];
    looks: number[];
    flights: boolean[];
    look: {
      pillars: { state: string }[];
      door: string;
      reveal: number;
      cubes: boolean[];
    };
    held: boolean[];
    chips: number;
  };
}
/** Set by the init script: frames that wait while snap() takes a picture. */
interface Holder {
  held?: boolean;
  waiting: FrameRequestCallback[];
}

const isBun = typeof (globalThis as { Bun?: unknown }).Bun !== "undefined";

if (!isBun) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const pw = require("@playwright/test") as Playwright;
  register(pw.test, pw.expect);
}

/** In front of the ore, at the middle of its four cubes. */
const ORE = [6.4, -49.4] as const;
/** The right pillar at the entrance of the room, and a place south of it. */
const PILLAR = { id: 1, x: 10.2, z: -44.62 };
const AT_PILLAR = [PILLAR.x, -43] as const;
const FLOOR = 1.5 - 3.78;
/** The pickaxe strikes on this tick of the swing, and a swing ends after 36. */
const STRIKE = 18;

function register(test: Playwright["test"], expect: Playwright["expect"]) {
  test.setTimeout(420_000);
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
      ".mp3": "audio/mpeg",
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
      throw new Error("could not start room test server");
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

  async function open(
    page: Page,
    { pickaxe = true, size = { width: 1120, height: 630 } } = {},
  ): Promise<DebugFrame> {
    const seen: string[] = [];
    errors.set(page, seen);
    page.on("pageerror", (e) => seen.push(`pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error") seen.push(`console: ${m.text()}`);
    });
    page.on("requestfailed", (r) => seen.push(`requestfailed: ${r.url()}`));
    page.on("response", (r) => {
      if (r.status() >= 400) seen.push(`${r.status()}: ${r.url()}`);
    });
    await page.addInitScript(() => {
      const w = window as unknown as Holder;
      // snap() can hold the game between two frames.
      const real = window.requestAnimationFrame.bind(window);
      w.waiting = [];
      window.requestAnimationFrame = (run) =>
        real((now) => (w.held ? void w.waiting.push(run) : run(now)));
    });
    await page.setViewportSize(size);
    await page.goto(`${baseUrl}/?debug=1&start=meadow${pickaxe ? "&pickaxe=1" : ""}`);
    return until(
      page,
      "the room and the heroes to load",
      (f) => f.route.ready && f.room.ready && f.clips.every(([name]) => name),
    );
  }

  async function until(
    page: Page,
    what: string,
    test: (f: DebugFrame) => boolean,
  ): Promise<DebugFrame> {
    const deadline = Date.now() + 150_000;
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

  const KEYS = [
    { left: "KeyA", right: "KeyD", up: "KeyW", down: "KeyS", swing: "KeyE", throw: "KeyF" },
    { left: "ArrowLeft", right: "ArrowRight", up: "ArrowUp", down: "ArrowDown", swing: "KeyK", throw: "KeyL" },
  ] as const;

  /** Drives both players at once to their goals. null leaves a player alone. */
  async function drive(
    page: Page,
    goals: readonly (readonly [number, number] | null)[],
    near = 0.3,
  ): Promise<DebugFrame> {
    // Release on the first matching frame. A driver round trip can overshoot
    // the trunk centre on software renderers that batch simulation ticks.
    return page.evaluate(({ goals, near, keys }) => new Promise<DebugFrame>((resolve, reject) => {
      const canvas = document.querySelector("canvas")!;
      let held = new Set<string>();
      let turns = 0;
      const send = (type: string, code: string) =>
        window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
      const observer = new MutationObserver(() => {
        const f = JSON.parse(canvas.dataset.frame!) as DebugFrame;
        const want = new Set<string>();
        goals.forEach((goal, i) => {
          if (!goal) return;
          const dx = goal[0] - f.players[i].x,
            dz = goal[1] - f.players[i].z;
          if (Math.abs(dx) > near) want.add(dx > 0 ? keys[i].right : keys[i].left);
          if (Math.abs(dz) > near) want.add(dz > 0 ? keys[i].down : keys[i].up);
        });
        if (!want.size || ++turns >= 1500) {
          observer.disconnect();
          for (const key of held) send("keyup", key);
          if (!want.size) resolve(f);
          else reject(new Error(`did not reach ${JSON.stringify(goals)}: ${JSON.stringify(f.players)}`));
          return;
        }
        for (const key of held) if (!want.has(key)) send("keyup", key);
        for (const key of want) if (!held.has(key)) send("keydown", key);
        held = want;
      });
      observer.observe(canvas, { attributes: true, attributeFilter: ["data-frame"] });
    }), { goals, near, keys: KEYS });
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
  /**
   * Holds the game on the first frame that passes the test, takes the picture
   * and lets the game go on. A software renderer is too slow without this.
   * The test runs inside the page, so it can use nothing from here.
   */
  async function snap(
    page: Page,
    info: TestInfo,
    name: string,
    test: (f: DebugFrame) => boolean,
  ): Promise<DebugFrame> {
    await page.evaluate((source) => {
      const w = window as unknown as Holder;
      const test = new Function(`return ${source}`)() as (f: DebugFrame) => boolean;
      const canvas = document.querySelector("canvas")!;
      const look = () => {
        if (!test(JSON.parse(canvas.dataset.frame!))) return;
        w.held = true;
        seen.disconnect();
      };
      const seen = new MutationObserver(look);
      seen.observe(canvas, { attributes: true, attributeFilter: ["data-frame"] });
    }, test.toString());
    await page.waitForFunction(
      () => (window as unknown as Holder).held && (window as unknown as Holder).waiting.length,
      undefined,
      { timeout: 150_000, polling: 50 }, // the default polls with the held frames
    );
    const f = await frame(page);
    await shot(page, info, name);
    await page.evaluate(() => {
      const w = window as unknown as Holder;
      w.held = false;
      for (const run of w.waiting.splice(0)) window.requestAnimationFrame(run);
    });
    return f;
  }

  const both = (z: number) => [
    [6.8, z],
    [8, z],
  ] as const;
  /** From the start in the meadow to the floor of the room. */
  async function walkDown(page: Page): Promise<DebugFrame> {
    await drive(page, [[-0.6, -1.9], [0.6, -1.9]]);
    await drive(page, [[-0.6, -5.4], [0.6, -5.4]]);
    await drive(page, both(-5.6));
    await drive(page, both(-26.7));
    await until(page, "the gate to open", (f) => f.route.gate === "open");
    return drive(page, both(-42.2));
  }
  /** Turns a hero to the north without a long walk. */
  async function north(page: Page, i: 0 | 1) {
    await page.keyboard.down(KEYS[i].up);
    await until(page, `P${i + 1} to look north`, (f) => f.room.looks[i] === Math.PI);
    await page.keyboard.up(KEYS[i].up);
    await ticks(page, 2);
  }
  async function toOre(page: Page) {
    await drive(page, [[8, -47], null]); // round the inside of the pillars
    await drive(page, [ORE, null]);
    await north(page, 0);
  }
  async function toPillar(page: Page) {
    await drive(page, [null, AT_PILLAR], 0.2);
    await north(page, 1);
  }
  /** One swing from the press to the empty hand. */
  async function swing(page: Page, i: 0 | 1): Promise<DebugFrame> {
    const { nextSeq } = (await frame(page)).room.swings[i];
    await page.keyboard.press(KEYS[i].swing);
    return until(
      page,
      `the swing of P${i + 1}`,
      ({ room: { swings } }) => swings[i].nextSeq > nextSeq && swings[i].phase === "idle",
    );
  }
  const cubes = (f: DebugFrame, material: Cube["material"]) =>
    f.room.cubes.filter((c) => c.material === material);
  const sum = (list: Cube[], key: "hp" | "removed") => list.reduce((n, c) => n + c[key], 0);
  const goldShown = (page: Page) =>
    page.evaluate(() => {
      const el = document.querySelector<HTMLElement>("#hud .lw-gold")!;
      const digits = [...el.querySelectorAll<HTMLElement>(".lw-digits i")];
      return el.hidden ? null : digits.map((n) => n.dataset.sprite!.slice(-1)).join("");
    });
  function expectFramed(f: DebugFrame) {
    for (const [x, y, z] of f.heads) {
      expect(Math.abs(x)).toBeLessThanOrEqual(0.881);
      expect(Math.abs(y)).toBeLessThanOrEqual(0.881);
      expect(z).toBeLessThan(1);
    }
  }

  /** Walks down, and checks the arrival, the walls and the camera on the way. */
  async function arrive(page: Page, info: TestInfo, name: string, start: DebugFrame) {
    expect(start.room.zones).toEqual(["meadow", "meadow"]);
    // Nobody pays for the room in the meadow.
    expect(start.room.drawn).toMatchObject({ room: false, meadow: true });
    const f = await walkDown(page);
    expect(f.room.zones).toEqual(["room", "room"]);
    expect(f.route.stop).toBe(false);
    f.route.heights.forEach((h) => expect(h).toBeCloseTo(FLOOR, 6));
    // Nobody pays for the meadow in the room.
    expect(f.room.drawn).toMatchObject({ room: true, meadow: false });
    expectFramed(f);
    // The secret door stays a secret.
    expect(f.room.look).toMatchObject({ door: "hidden", reveal: 0 });
    await shot(page, info, `${name}-arrival`);
    // The back wall holds P1 before the ore, and P2 between the feet of the
    // dragon's portal: the frame itself is solid.
    await drive(page, [null, [8.93, -46]], 0.3);
    await page.keyboard.down("KeyW");
    await page.keyboard.down("ArrowUp");
    const wall = await until(
      page,
      "both heroes at the back wall",
      (f) => f.players[0].z < -49.8 && f.players[1].z < -50.2,
    );
    const leaning = await ticks(page, 30);
    await page.keyboard.up("KeyW");
    await page.keyboard.up("ArrowUp");
    expect(leaning.players[0].z).toBeCloseTo(-49.82, 6);
    expect(leaning.players[1].z).toBeCloseTo(-50.24, 6);
    expectFramed(wall);
    expectFramed(leaning);
  }

  test("portrait: both heroes walk from the meadow into the room", async ({ page }, info) => {
    const start = await open(page, { size: { width: 390, height: 844 } });
    await view(page, "low");
    await arrive(page, info, "portrait", start);
    await expect(page).toHaveTitle(/ · First Room$/);
    await page.keyboard.press("Enter");
    await expect(page).toHaveTitle(/ · Windfall Meadow$/);
    expect(errors.get(page)).toEqual([]);
  });

  test("without the pickaxe a swing does nothing, and a thrown ball hurts pillars but not the ore", async ({ page }) => {
    const start = await open(page, { pickaxe: false });
    await walkDown(page);
    await toOre(page);
    await page.keyboard.press("KeyE");
    await page.keyboard.press("KeyK");
    const f = await ticks(page, 60);
    expect(f.party.pickaxe).toBe(false);
    expect(f.room.holders).toEqual([]);
    expect(f.room.swings).toEqual(start.room.swings);
    expect(f.room.cubes).toEqual(start.room.cubes);
    expect(f.room.gold.party).toBe(0);
    expect(f.clips[0][0]).not.toBe("MineSwing");
    expect(await goldShown(page)).toBeNull();
    // Steps, the tone of the room and the arrival. No pickaxe.
    expect(f.sound.fired.every((s) => s.sound.startsWith("room-"))).toBe(true);

    await page.keyboard.press("KeyF");
    await until(page, "the ball at the ore", (f) => f.room.flights[0]);
    await until(page, "the ball to land", (f) => !f.room.flights[0]);
    const ore = await ticks(page, 5);
    expect(ore.room.cubes).toEqual(start.room.cubes);
    expect(ore.room.gold.party).toBe(0);
    await toPillar(page);
    await page.keyboard.press("KeyL");
    const hit = await until(page, "a hit on the pillar", (f) => f.room.cubes[PILLAR.id].hp < 100);
    expect(hit.room.cubes[PILLAR.id]).toMatchObject({ hp: 75, broken: false });
    expect(hit.room.cubes[PILLAR.id].removed).toBeGreaterThan(10_000);
    expect(hit.room.gold.party).toBe(0);
    expect(errors.get(page)).toEqual([]);
  });

  for (const mode of ["low", "high"] as const)
    test(`both heroes walk into the room, strikes cut the ore and give gold, ${mode} view`, async ({
      page,
    }, info) => {
      const start = await open(page);
      await view(page, mode);
      await arrive(page, info, mode, start);
      await toOre(page);
      const before = await until(page, "the sound files", (f) => f.sound.ready);
      expect(before.room.held).toEqual([false, false]);
      await page.keyboard.press("KeyE");
      const swinging = await snap(
        page,
        info,
        `${mode}-swing`,
        (f) => f.room.swings[0].age >= 11 && f.room.swings[0].age < 18,
      );
      // The pickaxe is in the hand that swings, and nothing is cut before the strike.
      expect(swinging.clips[0][0]).toBe("MineSwing");
      expect(swinging.room.held).toEqual([true, false]);
      expect(sum(cubes(swinging, "ore"), "removed")).toBe(0);
      const one = await until(page, "the first gold", (f) => f.room.gold.party > 0);
      expect(one.room.gold).toEqual({ party: 10, players: { 1: 10, 2: 0 } });
      expect(sum(cubes(one, "ore"), "hp")).toBe(375);
      expect(sum(cubes(one, "ore"), "removed")).toBeGreaterThan(10_000);
      expect(await goldShown(page)).toBe("10");
      await until(page, "the pickaxe to go away", (f) => f.clips[0][0] === "Idle");
      const rest = await ticks(page, 10);
      expect(rest.room.held).toEqual([false, false]);
      // Swing at 0, whoosh at 12, the strike at 18 and the gold 4 later.
      const fired = rest.sound.fired.filter((s) => !s.sound.startsWith("room-"));
      const [whoosh, hit, coins, ...more] = fired;
      expect([whoosh.sound, hit.sound, coins.sound]).toEqual([
        "pick-swing",
        "pick-ore-1",
        "gold-1",
      ]);
      expect(more).toEqual([]);
      expect([hit.tick - whoosh.tick, coins.tick - hit.tick]).toEqual([STRIKE - 12, 4]);
      // The kit came on the stairs: the arrival one time, the tone one time, and the feet of both heroes.
      const quiet = rest.sound.fired.map((s) => s.sound);
      for (const sound of ["room-arrive", "room-tone"])
        expect(quiet.filter((s) => s === sound).length).toBeLessThanOrEqual(1);
      expect(quiet.filter((s) => s === "room-tone")).toHaveLength(1);
      for (const foot of ["room-boot-1", "room-shoe-1"]) expect(quiet).toContain(foot);

      // The same place again: the hero did not move.
      const two = await swing(page, 0);
      expect(two.players[0]).toEqual(one.players[0]);
      expect(two.room.gold.party).toBe(20);
      expect(sum(cubes(two, "ore"), "removed")).toBeGreaterThan(
        sum(cubes(one, "ore"), "removed") + 10_000,
      );
      await swing(page, 0);
      await drive(page, [[4.6, -48], null]);
      await shot(page, info, `${mode}-cut-ore`);
      // The pillars are as they were.
      expect(cubes(await frame(page), "pillar")).toEqual(cubes(start, "pillar"));
      if (mode === "high") return expect(errors.get(page)).toEqual([]);

      // The fourth strike breaks the cube and pays the bonus once.
      const [hurt] = cubes(await frame(page), "ore").filter((c) => c.hp === 25);
      const x = [5.632, 6.144, 6.656, 7.168][Number(hurt.propId.slice(4))];
      await drive(page, [[x, ORE[1]], null], 0.2);
      await north(page, 0);
      const four = await swing(page, 0);
      expect(four.room.gold.party).toBe(65);
      expect(cubes(four, "ore").filter((c) => c.broken)).toHaveLength(1);
      expect(four.room.look.cubes.filter((shown) => !shown)).toHaveLength(1);
      expect(await goldShown(page)).toBe("65");
      expect(errors.get(page)).toEqual([]);
    });

  for (const mode of ["low", "high"] as const)
    test(`four strikes break a pillar into cover that blocks the way, and Enter restores everything, ${mode} view`, async ({
      page,
    }, info) => {
      const start = await open(page);
      await view(page, mode);
      await walkDown(page);
      await toPillar(page);
      for (let i = 1; i <= 3; i++) {
        const f = await swing(page, 1);
        expect(f.room.cubes[PILLAR.id].hp).toBe(100 - 25 * i);
        expect(f.room.covers).toEqual([]);
        expect(f.room.look.pillars[PILLAR.id].state).toBe("damaged");
      }
      const down = await swing(page, 1);
      expect(down.room.cubes[PILLAR.id]).toMatchObject({ hp: 0, broken: true });
      expect(down.room.look.pillars[PILLAR.id].state).toBe("collapsed");
      expect(down.room.look.cubes[PILLAR.id]).toBe(false);
      expect(down.room.covers).toHaveLength(1);
      const [cover] = down.room.covers;
      expect(cover).toMatchObject({ propId: "pillar-1", radius: 0.95 });
      expect(cover.centre).toEqual({ x: PILLAR.x, z: PILLAR.z });
      expect(down.room.gold.party).toBe(0);
      // P2 leans on the rubble. Every drawn frame keeps them out of it.
      await page.evaluate(({ x, z }) => {
        const w = window as unknown as { nearest: number };
        w.nearest = Infinity;
        const canvas = document.querySelector("canvas")!;
        new MutationObserver(() => {
          const p = (JSON.parse(canvas.dataset.frame!) as DebugFrame).players[1];
          w.nearest = Math.min(w.nearest, Math.hypot(p.x - x, p.z - z));
        }).observe(canvas, { attributes: true, attributeFilter: ["data-frame"] });
      }, PILLAR);
      await page.keyboard.down("ArrowUp");
      await until(
        page,
        "P2 at the rubble",
        ({ players: [, p] }) => Math.hypot(p.x - PILLAR.x, p.z - PILLAR.z) < 0.96,
      );
      await ticks(page, 20);
      await page.keyboard.up("ArrowUp");
      const nearest = await page.evaluate(
        () => (window as unknown as { nearest: number }).nearest,
      );
      expect(nearest).toBeCloseTo(0.95, 6);
      // Behind the rubble a hero stays in the picture.
      await drive(page, [null, [8.4, -44]]);
      await drive(page, [null, [8.4, -46.2]]);
      const behind = await drive(page, [null, [PILLAR.x, -46.2]]);
      expectFramed(behind);
      await shot(page, info, `${mode}-cover`);

      await drive(page, [ORE, null]);
      await north(page, 0);
      await swing(page, 0);
      expect((await frame(page)).room.gold.party).toBe(10);
      // From here the ball flies for some frames. Beside the ore a slow computer draws none of its way.
      await drive(page, [[7.4, -47.6], null]);
      await page.keyboard.press("KeyF");
      await until(page, "a ball in the air", (f) => f.room.flights[0]);
      await page.keyboard.press("Enter");
      await until(page, "the reset", (f) => f.route.zone === "meadow");
      const home = await ticks(page, 5);
      const { sound, room } = home;
      expect(room).toEqual(start.room);
      expect(sound.fired).toEqual([]);
      expect(home.players.map((p) => [p.x, p.z])).toEqual([
        [-1, 0],
        [1, 0],
      ]);
      expect(await goldShown(page)).toBeNull();
      expect(errors.get(page)).toEqual([]);
    });

  test("the drills know no pickaxe, and leaving them gives a fresh room", async ({ page }) => {
    const start = await open(page);
    for (const key of ["KeyB", "KeyT"] as const) {
      await page.keyboard.press("KeyE");
      await until(page, "a swing in free play", (f) => f.room.swings[0].phase !== "idle");
      await page.keyboard.press(key);
      await until(page, "the drill", (f) => f.room.swings[0].nextSeq === 1);
      await page.keyboard.press("KeyE");
      const drill = await ticks(page, 10);
      expect(drill.room.swings).toEqual(start.room.swings);
      expect(drill.room.drawn).toMatchObject({ room: false, meadow: true });
      await page.keyboard.press(key);
      await ticks(page, 5);
    }
    expect(errors.get(page)).toEqual([]);
  });
}

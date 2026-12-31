/**
 * The secret slime (issue #82, item 8) in the built game: it hides in the
 * bushes, wakes for a hero who comes near, laughs at one hero, and explodes
 * into silver for two.
 *
 * Run like the other suites, see arena.spec.ts. The tests use /?debug=frame:
 * the frame record without the words of a developer. Waits count simulation
 * ticks or watch simulation state. No test measures wall-clock time. What the
 * record says about the HUD is compared with the pictures in the page.
 *
 * This file must stay inert under Bun, as the other suites do.
 */
import { createServer, type Server } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

type Playwright = typeof import("@playwright/test");
type Page = import("@playwright/test").Page;
type TestInfo = import("@playwright/test").TestInfo;

interface Slime {
  ready: boolean;
  active: boolean;
  phase: string;
  phaseAge: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  facing: { x: number; z: number };
  targetSlot: number | null;
  bodyRadius: number;
  silver: number;
  redHitBy: { slot: number; hitId: string } | null;
  lastHit: { kind: "safe" | "needsFriend" | "red"; slot: number; tick: number; angle: number } | null;
  hits: number;
  near: boolean[];
  needsFriend: boolean[];
  place: {
    position: { x: number; z: number };
    bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
    wakeRadius: number;
  };
  look: { name?: string; x?: number; y?: number; z?: number; yaw?: number; bursts: number; layer: number; drawn: boolean };
}
interface DebugFrame {
  tick: number;
  mode: "free" | "low" | "high";
  players: { slot: number; x: number; z: number; dodgeTicks: number }[];
  clips: [string | null, number][];
  training: object | null;
  fight: object | null;
  hud: {
    gold: number;
    silver: number;
    prompts: (string | null)[];
    beats: { kind: string; tick: number; amount?: number }[];
  };
  route: { ready: boolean; gate: string; zone: string };
  room: { ready: boolean; gold: { party: number }; looks: number[]; swings: { phase: string }[] };
  sound: { ready: boolean; fired: { tick: number; sound: string }[] };
  slime: Slime;
}
/** What one hero did in the attempt to win alone. */
interface Tried {
  throws: number;
  swings: number;
  dodges: number;
  /** Times that the hero came to the other side of the slime. */
  sides: number;
  red: number;
  /** The pictures on the card of each hero while the slime was awake. */
  cards: [string[], string[]];
}

/** Digits, a plus and nothing else. */
const NO_WORDS = /^[\d+\s]*$/;
const SIZES = [
  { width: 1120, height: 630 },
  { width: 390, height: 844 },
];

const isBun = typeof (globalThis as { Bun?: unknown }).Bun !== "undefined";

if (!isBun) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const pw = require("@playwright/test") as Playwright;
  register(pw.test, pw.expect);
}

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
      throw new Error("could not start slime test server");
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

  async function open(page: Page, query: string, size = SIZES[0]) {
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
    await page.setViewportSize(size);
    await page.goto(`${baseUrl}/${query}`);
  }
  /** The record without the words: the screen of normal play. */
  async function play(page: Page, size = SIZES[0]) {
    await open(page, "?debug=frame&start=meadow&pickaxe=1", size);
    return until(
      page,
      "the game to load",
      (f) =>
        f.slime.ready && f.route.ready && f.room.ready && f.clips.every(([name]) => name),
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
    { left: "KeyA", right: "KeyD", up: "KeyW", down: "KeyS" },
    { left: "ArrowLeft", right: "ArrowRight", up: "ArrowUp", down: "ArrowDown" },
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
  async function shot(page: Page, info: TestInfo, name: string) {
    const path = info.outputPath(`${name}.png`);
    await page.screenshot({ path });
    await info.attach(name, { path, contentType: "image/png" });
  }
  const words = (page: Page) => page.evaluate(() => document.body.innerText);
  const range = (f: DebugFrame, i: number) =>
    Math.hypot(f.players[i].x - f.slime.x, f.players[i].z - f.slime.z);

  /**
   * One hero alone, on every drawn frame until the tick `until`. In turn: throws
   * from the front, walks through, and dodges round it to strike from behind.
   */
  async function alone(page: Page, until: number): Promise<Tried> {
    return page.evaluate(
      (until) =>
        new Promise<Tried>((resolve) => {
          const canvas = document.querySelector("canvas")!;
          const tried: Tried = {
            throws: 0,
            swings: 0,
            dodges: 0,
            sides: 0,
            red: 0,
            cards: [[], []],
          };
          let held = new Set<string>(),
            pressed = 0,
            side = 1,
            across = 0;
          const send = (type: string, code: string) =>
            window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
          const tap = (code: string) => (send("keydown", code), send("keyup", code));
          const observer = new MutationObserver(() => {
            const f = JSON.parse(canvas.dataset.frame!) as DebugFrame,
              s = f.slime,
              p = f.players[0],
              want = new Set<string>();
            const go = (x: number, z: number) => {
              if (Math.abs(x - p.x) > 0.15) want.add(x > p.x ? "KeyD" : "KeyA");
              if (Math.abs(z - p.z) > 0.15) want.add(z > p.z ? "KeyS" : "KeyW");
            };
            const d = Math.hypot(p.x - s.x, p.z - s.z),
              part = Math.floor(f.tick / 300) % 3,
              ready = f.tick > pressed + 40;
            if (s.redHitBy) tried.red++;
            document.querySelectorAll<HTMLElement>("#hud .lw-hint").forEach((el, i) => {
              const name = el.hidden ? "" : el.querySelector<HTMLElement>("i")!.dataset.sprite!;
              if (name && !tried.cards[i].includes(name)) tried.cards[i].push(name);
            });
            const now = Math.sign(p.x - s.x);
            if (now && now !== side) {
              side = now;
              tried.sides++;
            }
            if (d > 3) go(s.x, s.z);
            else if (part === 0) {
              if (d > 2.4) go(s.x, s.z);
              if (ready) {
                pressed = f.tick;
                tried.throws++;
                tap("KeyF");
              }
            } else {
              // To a point behind it, straight or in a dodge.
              if (f.tick > across + 70 || !across) across = f.tick;
              const to = Math.floor(f.tick / 70) % 2 ? 1.5 : -1.5;
              go(s.x + to, s.z + (part === 2 && d < 1.3 ? 1.2 : 0));
              if (ready && part === 2 && want.size) {
                pressed = f.tick;
                tried.dodges++;
                tap("Space");
              } else if (f.tick > pressed + 22 && d < 1.7 && f.room.swings[0].phase === "idle") {
                pressed = f.tick - 20;
                tried.swings++;
                tap("KeyE");
              }
            }
            const done = f.tick >= until;
            if (done) want.clear();
            for (const key of held) if (!want.has(key)) send("keyup", key);
            for (const key of want) if (!held.has(key)) send("keydown", key);
            held = want;
            if (!done) return;
            observer.disconnect();
            resolve(tried);
          });
          observer.observe(canvas, { attributes: true, attributeFilter: ["data-frame"] });
        }),
      until,
    );
  }

  /** Hero 1 stays before the slime, hero 2 goes behind it and uses the key. */
  async function together(page: Page, code: "KeyL" | "KeyK"): Promise<void> {
    await page.evaluate(
      ({ code, keys }) =>
        new Promise<void>((resolve, reject) => {
          const canvas = document.querySelector("canvas")!;
          let held = new Set<string>(),
            pressed = 0,
            first = 0;
          const send = (type: string, key: string) =>
            window.dispatchEvent(new KeyboardEvent(type, { code: key, bubbles: true }));
          const reach = code === "KeyK" ? 1.15 : 1.7;
          const observer = new MutationObserver(() => {
            const f = JSON.parse(canvas.dataset.frame!) as DebugFrame,
              s = f.slime,
              [a, b] = f.players,
              want = new Set<string>();
            first ||= f.tick;
            const go = (i: number, x: number, z: number, near = 0.12) => {
              const p = f.players[i];
              if (Math.abs(x - p.x) > near) want.add(x > p.x ? keys[i].right : keys[i].left);
              if (Math.abs(z - p.z) > near) want.add(z > p.z ? keys[i].down : keys[i].up);
            };
            const da = Math.hypot(a.x - s.x, a.z - s.z) || 1,
              db = Math.hypot(b.x - s.x, b.z - s.z) || 1,
              ux = (s.x - a.x) / da,
              uz = (s.z - a.z) / da,
              bx = (b.x - s.x) / db,
              bz = (b.z - s.z) / db,
              behind = bx * ux + bz * uz;
            if (da > 1.9) go(0, s.x, s.z, 0.3);
            if (behind < 0.6 && db < 2.6) {
              // Round it, not through it.
              const turn = -bz * ux + bx * uz > 0 ? 1 : -1;
              go(1, b.x - bz * turn + bx * (1.8 - db), b.z + bx * turn + bz * (1.8 - db));
            } else go(1, s.x + ux * reach, s.z + uz * reach);
            const over = !!s.redHitBy || f.tick > first + 2400;
            if (over) want.clear();
            for (const key of held) if (!want.has(key)) send("keyup", key);
            for (const key of want) if (!held.has(key)) send("keydown", key);
            held = want;
            if (
              s.targetSlot === 1 &&
              s.phase === "idle" &&
              behind > 0.8 &&
              db < (code === "KeyK" ? 1.45 : 3) &&
              f.tick > pressed + 45
            ) {
              pressed = f.tick;
              send("keydown", code);
              send("keyup", code);
            }
            if (!over) return;
            observer.disconnect();
            if (s.redHitBy) resolve();
            else reject(new Error("no red hit: " + JSON.stringify([f.players, s])));
          });
          observer.observe(canvas, { attributes: true, attributeFilter: ["data-frame"] });
        }),
      { code, keys: KEYS },
    );
  }
  /** The silver on the screen, from the pictures. Null: not there. */
  const silver = (page: Page) =>
    page.evaluate(() => {
      const el = document.querySelector<HTMLElement>("#hud .lw-silver")!;
      return el.hidden
        ? null
        : [...el.querySelectorAll<HTMLElement>("i")].map((n) => n.dataset.picture).join(" ");
    });
  const FIFTY = "coin-silver digit-5 digit-0";

  test("the slime stays hidden until a hero is near, then it wakes and looks at the hero", async ({
    page,
  }, info) => {
    const start = await play(page);
    const { place } = start.slime;
    expect(start.slime).toMatchObject({ active: true, phase: "hidden", targetSlot: null, silver: 0 });
    expect(start.slime.look).toMatchObject({ name: "Hidden", layer: 0, bursts: 0, drawn: true });
    expect(await silver(page)).toBeNull();
    await view(page, "low");
    await shot(page, info, "hidden-low");
    // Close, but not near enough. No throw and no swing finds it.
    const edge = place.position.x + place.wakeRadius + 0.6;
    await drive(page, [[edge + 0.2, place.position.z], null], 0.2);
    await page.keyboard.press("KeyF");
    await page.keyboard.press("KeyE");
    let f = await ticks(page, 300);
    expect(range(f, 0)).toBeGreaterThan(place.wakeRadius);
    expect(f.slime).toMatchObject({ phase: "hidden", hits: 0, lastHit: null, ...place.position });
    expect(f.slime.look.name).toBe("Hidden");
    expect(f.sound.fired.map((s) => s.sound)).not.toContain("slime-rattle");
    await view(page, "high");
    await shot(page, info, "hidden-high");
    await until(page, "the sounds", (f) => f.sound.ready);

    await page.keyboard.down("KeyA");
    f = await until(page, "the slime to wake", (f) => f.slime.phase !== "hidden");
    await page.keyboard.up("KeyA");
    expect(range(f, 0)).toBeLessThanOrEqual(place.wakeRadius + 0.01);
    expect(f.slime.look).toMatchObject({ name: "Wake", layer: 1 });
    f = await until(page, "the slime to be awake", (f) => f.slime.phase === "idle");
    const { x, z, facing, look } = f.slime,
      d = range(f, 0);
    expect(f.slime.targetSlot).toBe(1);
    // The green face looks at the hero, and the model stands on the floor where the rules are.
    expect(((f.players[0].x - x) * facing.x + (f.players[0].z - z) * facing.z) / d).toBeGreaterThan(0.95);
    expect(look.y).toBe(0);
    expect(Math.hypot(look.x! - x, look.z! - z)).toBeLessThan(0.1);
    expect(Math.cos(look.yaw! - f.slime.yaw)).toBeGreaterThan(0.95);
    expect(f.sound.fired.map((s) => s.sound)).toContain("slime-rattle");
    await shot(page, info, "awake");
    expect(await words(page)).toMatch(NO_WORDS);
    expect(errors.get(page)).toEqual([]);
  });

  test("one hero alone cannot explode it in 60 seconds, and sees the picture of the slime and a friend", async ({
    page,
  }, info) => {
    await play(page);
    await view(page, "high");
    await drive(page, [[-3.6, 2.6], null]);
    const awake = await until(page, "the slime", (f) => f.slime.phase === "idle");
    const tried = await alone(page, awake.tick + 3600);
    const f = await frame(page);
    // The hero really tried it in each way.
    expect(tried.throws).toBeGreaterThan(5);
    expect(tried.swings).toBeGreaterThan(5);
    expect(tried.dodges).toBeGreaterThan(5);
    expect(tried.sides).toBeGreaterThan(5);
    expect(f.slime.hits).toBeGreaterThan(5);
    expect(tried.red).toBe(0);
    expect(f.slime).toMatchObject({ redHitBy: null, silver: 0 });
    expect(f.slime.phase).not.toBe("exploded");
    // On the side of the hero who tried, and not on the other side.
    expect(tried.cards[0]).toContain("hint-slime-1");
    expect(tried.cards[1]).toEqual(["hint-move-2"]);
    expect(await silver(page)).toBeNull();
    await shot(page, info, "alone");
    expect(await words(page)).toMatch(NO_WORDS);
    expect(errors.get(page)).toEqual([]);
  });

  for (const [mode, code] of [
    ["low", "KeyL"],
    ["high", "KeyK"],
  ] as const)
    test(`two heroes on opposite sides explode it with ${code === "KeyL" ? "a throw" : "the pickaxe"}, silver comes to the screen, and Enter restores it, ${mode} view`, async ({
      page,
    }, info) => {
      const start = await play(page);
      await view(page, mode);
      await drive(page, [[-3.6, 2.6], [-2.4, 1.6]]);
      await until(page, "the slime", (f) => f.slime.phase === "idle");
      await page.evaluate(() => {
        const w = window as unknown as { gains: string[] };
        w.gains = [];
        new MutationObserver((changes) => {
          for (const c of changes)
            for (const n of c.addedNodes)
              if ((n as HTMLElement).classList.contains("lw-gain"))
                w.gains.push(
                  [...(n as HTMLElement).querySelectorAll<HTMLElement>("i")]
                    .map((i) => i.dataset.picture)
                    .join(" "),
                );
        }).observe(document.querySelector("#hud .lw-hud")!, { childList: true });
      });
      await together(page, code);
      let f = await frame(page);
      expect(f.slime.redHitBy!.slot).toBe(2);
      expect(f.slime.lastHit).toMatchObject({ kind: "red", slot: 2 });
      expect(f.slime.lastHit!.angle).toBeGreaterThan(104);
      const hit = f.slime.lastHit!.tick;
      f = await until(page, "the explosion", (f) => f.slime.phase === "exploded");
      expect(f.slime.look.bursts).toBe(1);
      expect(f.slime).toMatchObject({ silver: 50, bodyRadius: 0 });
      expect(f.hud).toMatchObject({ silver: 50, gold: 0 });
      // The silver comes with the pop, 30 ticks after the hit.
      expect(f.hud.beats.filter((b) => b.kind === "silver")).toEqual([
        expect.objectContaining({ tick: hit + 30, amount: 50 }),
      ]);
      expect(await silver(page)).toBe(FIFTY);
      await expect(page.locator("#hud .lw-silver")).toHaveAttribute("aria-label", "Silver: 50");
      await expect(page.locator("#hud .lw-gold")).toBeHidden();
      expect(await page.evaluate(() => (window as unknown as { gains: string[] }).gains)).toEqual([
        "coin-silver digit-plus digit-5 digit-0",
      ]);
      await shot(page, info, `explosion-${mode}`);
      f = await until(page, "the sounds", (f) => f.tick > hit + 60);
      const heard = f.sound.fired.filter((s) => s.tick >= hit).map((s) => s.sound);
      expect(heard).toEqual(["slime-eep", "slime-swell", "slime-pop", "slime-win", "slime-drops"]);
      expect(await words(page)).toMatch(NO_WORDS);

      await page.keyboard.press("Enter");
      await until(page, "the reset", (f) => f.slime.phase === "hidden");
      f = await ticks(page, 3);
      const still = ({ phaseAge, look, ...rest }: Slime) => ({ ...rest, name: look.name, bursts: look.bursts });
      expect(still(f.slime)).toEqual(still(start.slime));
      expect(f.hud.silver).toBe(0);
      expect(await silver(page)).toBeNull();
      expect(await page.locator("#hud .lw-gain").count()).toBe(0);
      // It is a whole new slime.
      await drive(page, [[-3.6, 2.6], null]);
      await until(page, "the slime again", (f) => f.slime.phase === "idle");
      expect(errors.get(page)).toEqual([]);
    });

  test("the drills hide and pause the slime, and the help page pauses it", async ({ page }) => {
    await play(page);
    await drive(page, [[-3.6, 2.6], null]);
    await until(page, "the slime", (f) => f.slime.phase === "idle");
    await page.keyboard.press("KeyH");
    await expect(page.locator("dialog")).toBeVisible();
    const held = await frame(page);
    await page.waitForTimeout(500);
    expect((await frame(page)).slime).toEqual(held.slime);
    await page.keyboard.press("KeyH");
    for (const [key, on] of [
      ["KeyB", (f: DebugFrame) => !!f.fight],
      ["KeyT", (f: DebugFrame) => !!f.training],
    ] as const) {
      await page.keyboard.press(key);
      const hidden = await until(page, "the drill", on);
      expect(hidden.slime).toMatchObject({ active: false, phase: "hidden", look: { drawn: false } });
      // A hero stands where the slime sleeps, and nothing wakes.
      const { x, z } = hidden.slime.place.position;
      if (key === "KeyB") {
        await drive(page, [[0, -5.4], null]);
        await drive(page, [[0, -1.8], null]);
      }
      const there = await drive(page, [[x, z], null]);
      expect(range(there, 0)).toBeLessThan(1);
      const later = await ticks(page, 30);
      expect(later.slime).toMatchObject({ active: false, phase: "hidden", hits: 0 });
      expect(later.slime.phaseAge).toBe(hidden.slime.phaseAge);
      await page.keyboard.press(key);
      await until(page, "free play", (f) => !f.fight && !f.training && f.slime.active);
      await drive(page, [[-3.6, 2.6], null]);
      await until(page, "the slime awake", (f) => f.slime.phase === "idle");
    }
    expect(errors.get(page)).toEqual([]);
  });

  test("gold from the ore and silver from the slime have two counts that do not meet", async ({
    page,
  }, info) => {
    await play(page);
    await view(page, "low");
    await drive(page, [[-3.6, 2.6], [-2.4, 1.6]]);
    await until(page, "the slime", (f) => f.slime.phase === "idle");
    await together(page, "KeyL");
    await until(page, "the silver", (f) => f.slime.silver === 50);
    await drive(page, [[0, 1.8], [0, 1.8]]);
    await walkDown(page);
    await drive(page, [[8, -47], null]);
    await drive(page, [[6.14, -49.4], null], 0.2);
    await page.keyboard.down("KeyW");
    await until(page, "P1 to look north", (f) => f.room.looks[0] === Math.PI);
    await page.keyboard.up("KeyW");
    await page.keyboard.press("KeyE");
    const f = await until(page, "the gold", (f) => f.room.gold.party > 0);
    expect(f.hud).toMatchObject({ gold: 10, silver: 50 });
    expect(await silver(page)).toBe(FIFTY);
    for (const size of SIZES) {
      await page.setViewportSize(size);
      await ticks(page, 3);
      const boxes = await page.evaluate(() =>
        [
          ...document.querySelectorAll<HTMLElement>(
            "#hud .lw-silver, #hud .lw-gold, #hud .lw-face, #hud .lw-slot, #hud .lw-hint, #hud .lw-card",
          ),
        ]
          .filter((n) => !n.hidden)
          .map((n) => {
            const { left, top, right, bottom } = n.getBoundingClientRect();
            return { name: n.className, box: [left, top, right, bottom] };
          }),
      );
      const [mine, ...rest] = boxes.sort(
        (a, b) => +b.name.includes("lw-silver") - +a.name.includes("lw-silver"),
      );
      expect(mine.name).toContain("lw-silver");
      expect(rest.length).toBeGreaterThanOrEqual(5);
      expect(mine.box[0]).toBeGreaterThanOrEqual(0);
      expect(mine.box[2]).toBeLessThanOrEqual(size.width);
      for (const { name, box } of rest) {
        const meet =
          Math.min(mine.box[2], box[2]) - Math.max(mine.box[0], box[0]) > 0.5 &&
          Math.min(mine.box[3], box[3]) - Math.max(mine.box[1], box[1]) > 0.5;
        expect(meet, `silver and ${name}`).toBe(false);
      }
      await shot(page, info, `gold-and-silver-${size.width}`);
    }
    expect(await words(page)).toMatch(NO_WORDS);
    expect(errors.get(page)).toEqual([]);
  });
}

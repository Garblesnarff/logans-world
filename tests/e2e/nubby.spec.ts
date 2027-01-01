/**
 * Nubby and the mining feel (issue #82, items 10 and 13) in the built game: he
 * sleeps in the basket, follows the party, punches the slime, drops coins and
 * sits while a hero mines. A hero stands still from the press to the strike.
 *
 * Run like the other suites, see arena.spec.ts. The tests use /?debug=frame:
 * the frame record without the words of a developer. Waits count simulation
 * ticks or watch simulation state. No test measures wall-clock time. &nubby=1
 * puts him beside heroes who begin away from the hut, so that a test needs no walk.
 *
 * This file must stay inert under Bun, as the other suites do.
 */
import { createServer, type Server } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

type Playwright = typeof import("@playwright/test");
type Page = import("@playwright/test").Page;
type TestInfo = import("@playwright/test").TestInfo;

interface Imp {
  ready: boolean;
  phase: string;
  x: number;
  z: number;
  target: string;
  coinsOnFloor: number;
  coins: [number, number][];
  gold: number;
  punches: number;
  scared: boolean;
  shown: boolean;
  clip: string | null;
  coinsDrawn: number;
}
interface DebugFrame {
  tick: number;
  mode: "free" | "low" | "high";
  players: { slot: number; x: number; z: number; dodgeTicks: number }[];
  clips: [string | null, number][];
  training: object | null;
  fight: { health: number } | null;
  nubby: Imp;
  home: { active: boolean; inside: boolean; look: { nubby: boolean } };
  hud: { gold: number; silver: number; beats: { kind: string; tick: number; amount?: number }[] };
  journey: { ready: boolean; far: { kind: string } | null };
  route: { ready: boolean; gate: string; zone: string };
  room: {
    ready: boolean;
    zones: string[];
    gold: { party: number };
    cubes: { propId: string; hp: number; removed: number }[];
    swings: { phase: string; age: number; nextSeq: number }[];
    looks: number[];
  };
  slime: {
    ready: boolean;
    phase: string;
    x: number;
    z: number;
    redHitBy: object | null;
    lastHit: { kind: string; ally: boolean } | null;
    place: { position: { x: number; z: number } };
  };
  sound: { ready: boolean; fired: { tick: number; sound: string }[] };
}
/** One drawn frame, as the page wrote it down. */
interface Log {
  tick: number;
  players: [number, number, number][];
  nubby: Imp;
  /** The health of the tree, or null without a fight. */
  tree: number | null;
  ages: number[];
  hp: number[];
  slime: string;
  red: boolean;
  gold: number;
  text: string;
}
type Goals = readonly (readonly [number, number] | null)[];

/** Digits, a plus and nothing else. */
const NO_WORDS = /^[\d+\s]*$/;
const WIDE = { width: 1120, height: 630 };
const TALL = { width: 390, height: 844 };
/** The doorstep of the hut, and his basket in it. */
const STEP = { x: 24, z: -2 };
const BASKET = [STEP.x + 2.28, STEP.z - 2.75] as const;
/** The middle of Nubby keeps this far from the middle of a hero: 0.34 and 0.38 m. */
const APART = 0.72;
/** The pickaxe strikes on this tick of the swing. */
const STRIKE = 18;
/** The front right pillar of the room. */
const PILLAR = { id: 1, x: 10.2, z: -44.62 };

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
      throw new Error("could not start nubby test server");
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

  async function open(page: Page, query = "", size = WIDE) {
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
    await page.goto(`${baseUrl}/?debug=frame${query}`);
    const f = await until(
      page,
      "the game to load",
      (f) =>
        f.nubby.ready &&
        f.slime.ready &&
        f.route.ready &&
        f.room.ready &&
        f.clips.every(([name]) => name) &&
        (!query.includes("start=room") || f.room.zones.every((z) => z === "room")),
    );
    await watch(page);
    return f;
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
    throw new Error(
      `timed out waiting for ${what}: ${JSON.stringify(last && { players: last.players, nubby: last.nubby, slime: last.slime })}`,
    );
  }
  async function ticks(page: Page, n: number) {
    const start = (await frame(page)).tick;
    return until(page, `${n} ticks`, (f) => f.tick >= start + n);
  }

  /** Writes down every drawn frame inside the page, so nothing slips between two polls. */
  async function watch(page: Page) {
    await page.evaluate(() => {
      const w = window as unknown as { log: Log[] },
        canvas = document.querySelector("canvas")!;
      w.log = [];
      new MutationObserver(() => {
        const f = JSON.parse(canvas.dataset.frame!) as DebugFrame;
        w.log.push({
          tick: f.tick,
          players: f.players.map((p) => [p.x, p.z, p.dodgeTicks]),
          nubby: f.nubby,
          tree: f.fight && f.fight.health,
          ages: f.room.swings.map((s) => s.age),
          hp: f.room.cubes.map((c) => c.hp),
          slime: f.slime.phase,
          red: !!f.slime.redHitBy,
          gold: f.hud.gold,
          text: document.body.innerText,
        });
      }).observe(canvas, { attributes: true, attributeFilter: ["data-frame"] });
    });
  }
  const log = (page: Page) => page.evaluate(() => (window as unknown as { log: Log[] }).log);

  /** Nothing went wrong, no word came, and Nubby was never inside a hero. */
  async function finish(page: Page) {
    const all = await log(page);
    expect(all.length).toBeGreaterThan(5);
    for (const f of all) {
      expect(f.text).toMatch(NO_WORDS);
      if (f.nubby.shown)
        for (const [x, z] of f.players)
          expect(Math.hypot(x - f.nubby.x, z - f.nubby.z)).toBeGreaterThanOrEqual(APART - 1e-6);
    }
    expect(errors.get(page)).toEqual([]);
    return all;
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
  async function shot(page: Page, info: TestInfo, name: string) {
    const path = info.outputPath(`${name}.png`);
    await page.screenshot({ path });
    await info.attach(name, { path, contentType: "image/png" });
  }
  const both = (x: number, z: number, apart = 0.5) => [
    [x - apart, z],
    [x + apart, z],
  ] as const;
  const local = (x: number, z: number) => both(STEP.x + x, STEP.z + z);
  async function walk(page: Page, way: readonly (readonly [number, number])[]) {
    let f = await frame(page);
    for (const [x, z] of way) f = await drive(page, both(x, z));
    return f;
  }
  /** Metres between Nubby and the nearer hero. */
  const near = (f: Pick<DebugFrame, "players" | "nubby">) =>
    Math.min(...f.players.map((p) => Math.hypot(p.x - f.nubby.x, p.z - f.nubby.z)));
  const goldShown = (page: Page) =>
    page.evaluate(() => {
      const el = document.querySelector<HTMLElement>("#hud .lw-gold")!;
      return el.hidden
        ? null
        : [...el.querySelectorAll<HTMLElement>(".lw-digits i")].map((n) => n.dataset.sprite!.slice(-1)).join("");
    });

  for (const [mode, size] of [
    ["low", WIDE],
    ["high", TALL],
  ] as const)
    test(`he sleeps in the basket, follows the party down the road, and Enter puts him back, ${mode} view${size === TALL ? ", tall window" : ""}`, async ({
      page,
    }, info) => {
      const start = await open(page, "", size);
      expect(start.nubby).toMatchObject({ phase: "basket", target: "basket", x: BASKET[0], z: BASKET[1], shown: false });
      await view(page, mode);
      // The party comes to see him. He stays where he is.
      await drive(page, local(0, 2));
      let f = await drive(page, local(0, -2.4));
      f = await until(page, "the roof to be off", (g) => g.home.inside && g.tick > f.tick + 60);
      expect(f.nubby).toMatchObject({ phase: "basket", coinsOnFloor: 0 });
      await shot(page, info, `${mode}-basket`);
      await drive(page, local(0, 3));
      expect((await frame(page)).nubby.phase).toBe("basket");
      f = await walk(page, [[24, 4.4], [22.6, 7.6], [19, 8.2], [14.6, 5.1]]);
      expect(f.nubby.shown).toBe(true);
      await shot(page, info, `${mode}-lane`);
      f = await walk(page, [[6.2, 2.9], [0, 2.6], [0, -1.9], [0, -5.4], [7.4, -5.6], [7.4, -12]]);
      await shot(page, info, `${mode}-road`);
      f = await walk(page, [[7.4, -15.6]]);
      expect(f.route.zone).toBe("road");
      f = await until(page, "Nubby beside the party", (f) => near(f) < 1.5);
      expect(f.nubby.z).toBeLessThan(-12);
      expect(f.nubby.target).toBe("party");

      await page.keyboard.press("Enter");
      f = await until(page, "the start", (f) => f.players[0].x === STEP.x - 1);
      expect(f.nubby).toMatchObject({
        phase: "basket",
        target: "basket",
        x: BASKET[0],
        z: BASKET[1],
        coinsOnFloor: 0,
        coinsDrawn: 0,
        gold: 0,
        punches: 0,
        shown: false,
      });
      const all = await finish(page);
      // He walked and ran, and he dropped coins on the way.
      const clips = new Set(all.map((l) => l.nubby.clip));
      for (const clip of ["Walk", "Run", "Drop"]) expect(clips).toContain(clip);
    });

  test("60 seconds of wild walks: he is never inside a hero, and he finds the party again", async ({ page }) => {
    await open(page, "&start=meadow&nubby=1");
    await view(page, "high");
    // The keys change on ticks of the game, by a fixed row of numbers.
    const seconds = await page.evaluate(
      (keys) =>
        new Promise<number>((resolve) => {
          const canvas = document.querySelector("canvas")!,
            now = () => (JSON.parse(canvas.dataset.frame!) as DebugFrame).tick,
            first = now(),
            send = (type: string, code: string) =>
              window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
          let held: string[] = [],
            turn = -1,
            seed = 11;
          const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
          const seen = new MutationObserver(() => {
            const age = now() - first;
            if (age >= 3600) {
              seen.disconnect();
              held.forEach((k) => send("keyup", k));
              return resolve(age / 60);
            }
            if (Math.floor(age / 40) === turn) return;
            turn = Math.floor(age / 40);
            held.forEach((k) => send("keyup", k));
            held = keys.flatMap((k) => [
              ...[[], [k.left], [k.right]][Math.floor(rand() * 3)],
              ...[[], [k.up], [k.down]][Math.floor(rand() * 3)],
            ]);
            held.forEach((k) => send("keydown", k));
          });
          seen.observe(canvas, { attributes: true, attributeFilter: ["data-frame"] });
        }),
      KEYS.map(({ left, right, up, down }) => ({ left, right, up, down })),
    );
    expect(seconds).toBeGreaterThanOrEqual(60);
    await until(page, "Nubby beside the party", (f) => near(f) < 3 + 1.4);
    const all = await finish(page);
    expect(Math.max(...all.map((l) => l.nubby.x)) - Math.min(...all.map((l) => l.nubby.x))).toBeGreaterThan(4);
  });

  for (const heroes of [1, 2] as const)
    test(`with ${heroes === 1 ? "one hero" : "two heroes"} he punches the slime that is awake, and it never explodes from it`, async ({
      page,
    }, info) => {
      const start = await open(page, "&start=meadow&nubby=1"),
        { x, z } = start.slime.place.position;
      await view(page, heroes === 1 ? "low" : "high");
      await drive(page, [[x + 2.2, z], heroes === 2 ? [x + 2.2, z - 1] : null]);
      await until(page, "the slime to wake", (f) => f.slime.phase === "idle");
      let f = await frame(page),
        taken = false;
      // The heroes go to it, and he comes along. They do not strike.
      for (let i = 0; i < 40 && f.nubby.punches < 6; i++) {
        const { slime } = f,
          side = i % 2 ? 1 : -1;
        await drive(
          page,
          [
            [slime.x + 1.2 * side, Math.min(slime.z, 4.4)],
            heroes === 2 ? [slime.x + 1.2 * side, Math.min(slime.z, 4.4) - 1.1] : null,
          ],
          0.4,
        ).catch(() => null); // it hops away in the middle of a walk
        f = await ticks(page, 50);
        if (!taken && f.nubby.phase === "punch") {
          taken = true;
          await shot(page, info, `punch-${heroes}`);
        }
      }
      expect(f.nubby.punches).toBeGreaterThanOrEqual(6);
      expect(f.slime.lastHit).toMatchObject({ kind: "safe", ally: true });
      const all = await finish(page);
      expect(all.some((l) => l.slime === "safeHit")).toBe(true);
      expect(all.some((l) => l.red || l.slime === "redHit" || l.slime === "exploded")).toBe(false);
      expect(f.hud.silver).toBe(0);
    });

  test("at the tree he punches, runs out of the ring, and takes no heart from it, and the tree calms down as always", async ({
    page,
  }, info) => {
    await open(page, "&start=meadow&nubby=1");
    await view(page, "low");
    await drive(page, both(0, -1.8));
    await drive(page, both(0, -5.3));
    await page.keyboard.press("KeyF");
    await until(page, "the tree to wake", (f) => !!f.fight);
    // The heroes walk round the tree and back, near it, and he comes along.
    let f = await frame(page);
    for (let i = 0; i < 8 && !(f.nubby.punches && (await log(page)).some((l) => l.nubby.scared)); i++) {
      await drive(page, both(2.6, -6));
      await drive(page, both(2.6, -8.6));
      await shot(page, info, `tree-${i}`);
      f = await ticks(page, 60);
      await drive(page, both(2.6, -6));
      await drive(page, both(0, -5.3));
      f = await ticks(page, 60);
    }
    expect(f.nubby.punches).toBeGreaterThan(0);
    await drive(page, both(0, -5.3));
    await drive(page, both(0, -1.8));
    await drive(page, both(0, 3.4));
    await until(page, "the tree to calm down", (f) => !f.fight);
    await ticks(page, 30);
    const all = await finish(page);
    expect(all.some((l) => l.nubby.scared)).toBe(true);
    expect(new Set(all.map((l) => l.tree))).toEqual(new Set([null, 3]));
  });

  for (const mode of ["low", "high"] as const)
    test(`a hero who walks over his coin gets the gold, with the +n at that place, ${mode} view`, async ({ page }, info) => {
      await open(page, "&start=meadow&nubby=1");
      await view(page, mode);
      expect(await goldShown(page)).toBeNull();
      let f = await walk(page, [[-6, 1], [6, 2.6], [0, 1.6]]);
      f = await until(page, "a coin on the ground", (f) => f.nubby.coinsOnFloor > 0 || f.nubby.gold > 0);
      for (let i = 0; i < 6 && !f.nubby.gold; i++) {
        const [coin] = f.nubby.coins;
        if (coin) f = await drive(page, [coin, null], 0.25);
        else f = await walk(page, [[-6, 1], [6, 2.6], [0, 1.6]]);
      }
      expect(f.nubby.gold).toBeGreaterThan(0);
      f = await ticks(page, 5);
      await shot(page, info, `${mode}-coin`);
      expect(f.nubby.gold % 5).toBe(0);
      expect(f.hud.gold).toBe(f.nubby.gold);
      expect(await goldShown(page)).toBe(String(f.hud.gold));
      const beats = f.hud.beats.filter((b) => b.kind === "gold");
      expect(beats.reduce((n, b) => n + b.amount!, 0)).toBe(f.nubby.gold);
      const all = await finish(page);
      // On the frame on which the gold came, a hero was at the coin.
      const n = all.findIndex((l) => l.nubby.gold > 0),
        [was, is] = [all[n - 1], all[n]],
        gone = was.nubby.coins.filter(([x, z]) => !is.nubby.coins.some(([a, b]) => a === x && b === z));
      expect(gone.length).toBeGreaterThan(0);
      const reach = 0.75 + (is.tick - was.tick) * 0.14;
      for (const [x, z] of gone)
        expect(Math.min(...is.players.map(([a, b]) => Math.hypot(a - x, b - z)))).toBeLessThan(reach);
    });

  test("the drills hide him and hold him, and free play puts him back in the basket", async ({ page }) => {
    await open(page);
    await walk(page, [[24, 4.4], [22.6, 7.6], [19, 8.2]]);
    await until(page, "Nubby on the lane", (f) => f.nubby.shown);
    for (const [key, on] of [
      ["KeyB", (f: DebugFrame) => !!f.fight],
      ["KeyT", (f: DebugFrame) => !!f.training],
    ] as const) {
      await page.keyboard.press(key);
      const drill = await until(page, "the drill", on);
      expect(drill.nubby).toMatchObject({ shown: false, phase: "basket", coinsDrawn: 0 });
      const later = await ticks(page, 90);
      expect(later.nubby).toEqual(drill.nubby);
      await page.keyboard.press(key);
      const f = await until(page, "free play", (f) => f.home.active);
      expect(f.nubby).toMatchObject({ phase: "basket", punches: 0, gold: 0 });
    }
    await finish(page);
  });

  /** Turns hero 1 to the north without a long walk. */
  async function north(page: Page) {
    await page.keyboard.down("KeyW");
    await until(page, "hero 1 to look north", (f) => f.room.looks[0] === Math.PI);
    await page.keyboard.up("KeyW");
    await ticks(page, 2);
  }
  async function swing(page: Page) {
    const { nextSeq } = (await frame(page)).room.swings[0];
    await page.keyboard.press("KeyE");
    return until(page, "the swing", ({ room: { swings } }) => swings[0].nextSeq > nextSeq && swings[0].phase === "idle");
  }

  for (const [mode, size] of [
    ["low", WIDE],
    ["high", WIDE],
    ["high", TALL],
  ] as const)
    test(`he sits while a hero mines, and one hit makes a hole in the ore and in a pillar, ${mode} view${size === TALL ? ", tall window" : ""}`, async ({
      page,
    }, info) => {
      const name = `${mode}${size === TALL ? "-tall" : ""}`;
      await open(page, "&start=room&nubby=1&pickaxe=1", size);
      await view(page, mode);
      await drive(page, [[8, -47], [7.4, -45]]);
      await drive(page, [[6.4, -49.4], [7.4, -47.4]]);
      await north(page);
      await ticks(page, 30);
      await page.keyboard.press("KeyE");
      await until(page, "Nubby to sit", (f) => f.nubby.phase === "sit");
      await shot(page, info, `${name}-sits`);
      let f = await until(page, "the end of the swing", (f) => f.room.gold.party > 0 && f.room.swings[0].phase === "idle");
      expect(f.room.gold.party).toBe(10);
      expect(f.nubby).toMatchObject({ phase: "sit", target: "seat" });
      // He is not under the pickaxe.
      expect(near(f)).toBeGreaterThanOrEqual(APART - 1e-6);
      await until(page, "Nubby on his feet", (f) => f.nubby.phase !== "sit");
      await drive(page, [[8, -48.6], [8.8, -47.2]]);
      await ticks(page, 40);
      await shot(page, info, `${name}-ore-hole`);
      await drive(page, [[8.2, -46.4], [7, -46.4]]);
      await drive(page, [[8.2, -43], [7, -43]]);
      await drive(page, [[PILLAR.x, -43], null], 0.2);
      await north(page);
      await swing(page);
      await drive(page, [[8.2, -43.2], null], 0.2);
      // Here no lamp of the stairs stands before the pillar.
      await drive(page, [[8.2, -46.2], [7, -46.2]], 0.2);
      await ticks(page, 40);
      f = await frame(page);
      expect(f.room.cubes[PILLAR.id]).toMatchObject({ hp: 75 });
      // Half a ball of 75 mm is 0.88 litres. At the edge of a cube it is less.
      expect(f.room.cubes.filter((c) => c.hp < 100)).toHaveLength(2);
      for (const c of f.room.cubes.filter((c) => c.hp < 100)) expect(c.removed).toBeGreaterThan(400_000);
      await shot(page, info, `${name}-pillar-hole`);
      await finish(page);
    });

  test("he does not go through a portal: he waits on its mat until the party is back", async ({ page }, info) => {
    await open(page, "&start=room&nubby=1&pickaxe=1");
    await view(page, "high");
    await until(page, "the far sides", (f) => f.journey.ready);
    await drive(page, both(8.93, -46.5));
    await drive(page, both(8.93, -49.1, 0.3), 0.2);
    let f = await until(page, "the far side", (f) => f.journey.far?.kind === "dragon");
    expect(f.nubby.shown).toBe(false);
    f = await until(page, "Nubby on the mat", (f) => f.nubby.target === "mat" && f.nubby.phase === "idle");
    expect(Math.hypot(f.nubby.x - 8.93, f.nubby.z + 49.42)).toBeLessThan(0.15);
    await drive(page, both(240, 3.6));
    await drive(page, both(240, 1.6));
    f = await until(page, "the room", (f) => f.journey.far === null);
    expect(f.nubby.shown).toBe(true);
    await shot(page, info, "after-the-portal");
    await finish(page);
  });

  /** Hero 1 south of the pillar, this far beside its middle line, and looks north. */
  async function atPillar(page: Page, aside: number) {
    await open(page, "&start=room&pickaxe=1");
    await view(page, "low");
    await drive(page, [[PILLAR.x + aside, -43.4], null], 0.06);
    await page.keyboard.down("KeyW");
    await until(page, "the pillar", (f) => f.room.looks[0] === Math.PI && f.players[0].z < -43.6);
    await page.keyboard.up("KeyW");
    return ticks(page, 2);
  }

  test("a hero does not slide in a swing, and a dodge still ends it", async ({ page }) => {
    await atPillar(page, 0);
    // The hero walks to the west when the swing comes, and goes on with the key down.
    await page.keyboard.down("KeyA");
    await ticks(page, 6);
    await page.keyboard.press("KeyE");
    await until(page, "the end of the swing", (f) => f.room.swings[0].nextSeq === 2 && f.room.swings[0].phase === "idle");
    await page.keyboard.up("KeyA");
    let all = await log(page);
    const held = all.filter((l) => l.ages[0] >= 0 && l.ages[0] <= STRIKE);
    expect(held.length).toBeGreaterThan(1);
    for (const l of held) expect(l.players[0].slice(0, 2)).toEqual(held[0].players[0].slice(0, 2));
    // From the frame before it: each tick of walking is accounted for, and the press tick is not one of them.
    const n = all.indexOf(held[0]),
      was = all[n - 1],
      walked = held[0].tick - was.tick - held[0].ages[0] - 1;
    expect(Math.abs(held[0].players[0][0] - was.players[0][0])).toBeCloseTo(Math.max(0, walked) * (4 / 60), 5);
    // After the strike the hero walks on.
    const after = all.filter((l) => l.ages[0] > STRIKE + 1);
    expect(after.at(-1)!.players[0][0]).toBeLessThan(held[0].players[0][0] - 0.3);

    // The same, but with a dodge before the strike. The page presses it, so that no tick is missed.
    await drive(page, [[PILLAR.x, -43.6], null], 0.1);
    const before = await frame(page);
    await page.evaluate(() => {
      const canvas = document.querySelector("canvas")!,
        send = (type: string, code: string) =>
          window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true })),
        seen = new MutationObserver(() => {
          const { phase } = (JSON.parse(canvas.dataset.frame!) as DebugFrame).room.swings[0];
          if (phase !== "windup") return;
          seen.disconnect();
          send("keydown", "KeyA");
          send("keydown", "Space");
          send("keyup", "Space");
        });
      seen.observe(canvas, { attributes: true, attributeFilter: ["data-frame"] });
      send("keydown", "KeyE");
      send("keyup", "KeyE");
    });
    const dodged = await until(page, "the dodge", (f) => f.players[0].dodgeTicks > 0);
    expect(dodged.room.swings[0]).toMatchObject({ phase: "idle", nextSeq: 3 });
    const end = await ticks(page, 30);
    await page.keyboard.up("KeyA");
    expect(end.players[0].x).toBeLessThan(before.players[0].x - 1);
    expect(end.room.cubes).toEqual(before.room.cubes);
    all = await finish(page);
    expect(all.some((l) => l.players[0][2] > 0)).toBe(true);
  });

  test("a swing from 40 cm beside the middle of a pillar hits it, and the hero turns to it", async ({ page }) => {
    const f = await atPillar(page, 0.4);
    expect(f.players[0].x - PILLAR.x).toBeGreaterThan(0.3);
    const hit = await swing(page);
    expect(hit.room.cubes[PILLAR.id]).toMatchObject({ hp: 75 });
    expect(hit.room.cubes[PILLAR.id].removed).toBeGreaterThan(400_000);
    const p = hit.players[0],
      to = Math.atan2(PILLAR.x - p.x, PILLAR.z - p.z);
    expect(Math.sin(hit.room.looks[0] - to)).toBeCloseTo(0, 6);
    expect(hit.room.looks[0]).not.toBe(Math.PI);
    await finish(page);
  });
}

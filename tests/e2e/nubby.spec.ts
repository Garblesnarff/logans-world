/**
 * Nubby (issue #82, item 10) in the built game: he sleeps in the basket, follows
 * the party, punches the slime and the tree, and drops coins. What he does in the
 * first room is in pickaxe.spec.ts.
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

  /**
   * The heroes walk round an enemy, on every drawn frame, until he has punched
   * so often. He does not go to an enemy by himself: he cuts the corner.
   */
  async function chase(
    page: Page,
    heroes: 1 | 2,
    punches: number,
    /** Without it, the slime, wherever it hops. */
    tree: { x: number; z: number; r: number } | null = null,
  ) {
    await page.evaluate(
      ({ heroes, punches, tree, keys }) =>
        new Promise<void>((resolve, reject) => {
          const canvas = document.querySelector("canvas")!,
            first = (JSON.parse(canvas.dataset.frame!) as DebugFrame).tick,
            send = (type: string, code: string) =>
              window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
          let held = new Set<string>();
          const seen = new MutationObserver(() => {
            const f = JSON.parse(canvas.dataset.frame!) as DebugFrame,
              want = new Set<string>(),
              late = f.tick > first + 5400;
            if (f.nubby.punches >= punches || late) {
              seen.disconnect();
              held.forEach((k) => send("keyup", k));
              return late ? reject(new Error("no punch: " + JSON.stringify([f.nubby, f.slime, f.players]))) : resolve();
            }
            for (let i = 0; i < heroes; i++) {
              const p = f.players[i],
                { x, z, r } = tree ?? { x: f.slime.x, z: f.slime.z, r: 1.5 },
                a = f.tick / (tree ? 70 : 50) - i * 0.7,
                dx = Math.max(-8.5, x + r * Math.cos(a)) - p.x,
                // South of the tree the ground ends.
                dz = Math.min(tree ? -5.2 : 5.5, z + r * Math.sin(a)) - p.z;
              if (Math.abs(dx) > 0.2) want.add(dx > 0 ? keys[i].right : keys[i].left);
              if (Math.abs(dz) > 0.2) want.add(dz > 0 ? keys[i].down : keys[i].up);
            }
            for (const k of held) if (!want.has(k)) send("keyup", k);
            for (const k of want) if (!held.has(k)) send("keydown", k);
            held = want;
          });
          seen.observe(canvas, { attributes: true, attributeFilter: ["data-frame"] });
        }),
      { heroes, punches, tree, keys: KEYS },
    );
  }

  for (const heroes of [1, 2] as const)
    test(`with ${heroes === 1 ? "one hero" : "two heroes"} he punches the slime that is awake, and it never explodes from it`, async ({
      page,
    }, info) => {
      const start = await open(page, "&start=meadow&nubby=1"),
        { x, z } = start.slime.place.position;
      await view(page, heroes === 1 ? "low" : "high");
      await drive(page, [[x + 2.2, z], heroes === 2 ? [x + 2.2, z - 1] : null]);
      await until(page, "the slime to wake", (f) => f.slime.phase === "idle");
      // The heroes stay beside it, and he comes along. They do not strike.
      const chasing = chase(page, heroes, 5);
      await until(page, "a punch", (f) => f.nubby.phase === "punch" && f.nubby.punches > 0);
      await shot(page, info, `punch-${heroes}`);
      await chasing;
      const f = await frame(page);
      expect(f.nubby.punches).toBeGreaterThanOrEqual(5);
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
    // One player, so he keeps near this hero, and the ring of the spell covers both.
    await drive(page, [[0, -1.8], null]);
    await drive(page, [[0, -5.3], null]);
    await page.keyboard.press("KeyF");
    await until(page, "the tree to wake", (f) => !!f.fight);
    const TREE = { x: 0, z: -7, r: 2.3 };
    await chase(page, 1, 2, TREE);
    await shot(page, info, "tree-punch");
    // Now they stand still, and the tree throws at them.
    await until(page, "Nubby to be scared", (f) => f.nubby.scared);
    await shot(page, info, "tree-scared");
    await until(page, "Nubby to calm down", (f) => !f.nubby.scared);
    await drive(page, [[Math.sign((await frame(page)).players[0].x) * 2.2, -6], null]);
    await drive(page, [[0, -5.3], null]);
    await drive(page, [[0, -1.8], null]);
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

  test("he comes along before his model is there, and each of his files is read once", async ({ page }) => {
    const asked: string[] = [];
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(/\/(nubby|coin)-[^/]*\.glb$/, async (route) => {
      asked.push(new URL(route.request().url()).pathname);
      await held;
      await route.continue();
    });
    await page.goto(`${baseUrl}/?debug=frame&start=meadow&nubby=1`);
    const start = await until(page, "the meadow", (f) => f.route.ready && f.room.ready && f.clips.every(([name]) => name));
    let f = await walk(page, [[-6, 1]]);
    f = await until(page, "Nubby beside the party", (f) => near(f) < 1.5);
    expect(f.nubby).toMatchObject({ ready: false, shown: false });
    expect(Math.hypot(f.nubby.x - start.nubby.x, f.nubby.z - start.nubby.z)).toBeGreaterThan(3);
    release();
    f = await until(page, "the picture of Nubby", (f) => f.nubby.ready && f.nubby.shown);
    expect(f.nubby.coinsDrawn).toBe(f.nubby.coinsOnFloor);
    expect(asked).toHaveLength(2);
    expect(new Set(asked).size).toBe(2);
  });
}

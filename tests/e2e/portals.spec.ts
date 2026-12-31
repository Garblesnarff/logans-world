/**
 * The leader chooses a portal (issue #82) in the built game: the three portals
 * of the room, the walk through each, the small place behind it and the way back.
 *
 * Run like the other suites, see arena.spec.ts. The tests use /?debug=frame:
 * the frame record without the words of a developer. `&start=room` begins at the
 * foot of the stairs, `&pickaxe=1` or `=2` gives that hero the pickaxe, and
 * `&beaten=` reports bosses. Waits count simulation ticks or watch simulation
 * state. No test measures wall-clock time. After each test there is no error in
 * the page and there was no word on the screen.
 *
 * This file must stay inert under Bun, as the other suites do.
 */
import { createServer, type Server } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

type Playwright = typeof import("@playwright/test");
type Page = import("@playwright/test").Page;
type TestInfo = import("@playwright/test").TestInfo;
type Goals = readonly (readonly [number, number] | null)[];
type Boss = "tree" | "dragon" | "ice";
type Look = "asleep" | "awake" | "chosen" | "entering" | "beaten";

interface DebugFrame {
  tick: number;
  mode: "free" | "low" | "high";
  players: { slot: number; x: number; z: number; dodgeTicks: number }[];
  heads: [number, number, number][];
  clips: [string | null, number][];
  route: { ready: boolean };
  room: { ready: boolean; look: { door: string; reveal: number } };
  hud: { prompts: (string | null)[] };
  sound: { fired: { tick: number; sound: string }[] };
  journey: {
    ready: boolean;
    place: string;
    leader: number;
    heroes: number;
    hold: number;
    crossing: number | null;
    bossesBeaten: string[];
    raidAwake: boolean;
    doorOpen: boolean;
    portals: Record<Boss, Look>;
    marks: boolean[];
    far: { kind: Boss; state: Look; leader: number } | null;
    gone: boolean[];
  };
}
/** What the page itself saw on every drawn frame. */
interface Log {
  tick: number;
  players: [number, number][];
  reach: number;
  journey: DebugFrame["journey"];
  text: string;
}

/** Digits, a plus and nothing else. */
const NO_WORDS = /^[\d+\s]*$/;
const WIDE = { width: 1120, height: 630 },
  TALL = { width: 390, height: 844 };
/** The first room in the world, and the far sides: apps/web/src/route.ts and far.ts. */
const room = (x: number, z: number) => [7.4 + x, -40.62 + z] as const;
/** mat: the middle of the round mat. way: a free place to walk there from. */
const PORTALS: Record<Boss, { place: string; far: number; mat: [number, number]; way: [number, number] }> = {
  tree: { place: "treeDungeon", far: 200, mat: [-3.15, -8.15], way: [-0.6, -6.6] },
  dragon: { place: "marsDungeon", far: 240, mat: [1.53, -8.8], way: [1.3, -6] },
  ice: { place: "iceDungeon", far: 280, mat: [3.15, -8.15], way: [1.7, -7.2] },
};
const ASLEEP = { tree: "asleep", dragon: "asleep", ice: "asleep" };
const AWAKE = { tree: "awake", dragon: "awake", ice: "awake" };
/** portalHoldTicks of the journey, and the ticks of the walk through a portal. */
const HOLD = 45,
  THROUGH = 70;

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
      throw new Error("could not start portals test server");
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

  async function open(page: Page, query = "&start=room&pickaxe=1", size = WIDE) {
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
        f.route.ready &&
        f.room.ready &&
        f.journey.ready &&
        f.clips.every(([name]) => name) &&
        (!query.includes("start=room") || f.journey.place === "portalRoom"),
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
      last = raw ? JSON.parse(raw) : null;
      if (last && test(last)) return last;
      await page.waitForTimeout(40);
    }
    throw new Error(
      `timed out waiting for ${what}: ${JSON.stringify(last && { players: last.players, journey: last.journey })}`,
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
          players: f.players.map((p) => [p.x, p.z]),
          reach: Math.max(...f.heads.flatMap(([x, y]) => [Math.abs(x), Math.abs(y)])),
          journey: f.journey,
          text: document.body.innerText,
        });
      }).observe(canvas, { attributes: true, attributeFilter: ["data-frame"] });
    });
  }
  const log = (page: Page) => page.evaluate(() => (window as unknown as { log: Log[] }).log);

  /** Nothing went wrong, no word came, and the heroes were always in the picture. */
  async function finish(page: Page) {
    const all = await log(page);
    expect(all.length).toBeGreaterThan(5);
    for (const f of all) {
      expect(f.text).toMatch(NO_WORDS);
      expect(f.reach).toBeLessThanOrEqual(0.881);
    }
    expect(errors.get(page)).toEqual([]);
    return all;
  }

  const KEYS = [
    { left: "KeyA", right: "KeyD", up: "KeyW", down: "KeyS" },
    { left: "ArrowLeft", right: "ArrowRight", up: "ArrowUp", down: "ArrowDown" },
  ] as const;

  /** Drives both players at once to their goals, on each drawn frame. null leaves a player alone. */
  async function drive(page: Page, goals: Goals, near = 0.12) {
    return page.evaluate(({ goals, near, keys }) => new Promise<DebugFrame>((resolve, reject) => {
      const canvas = document.querySelector("canvas")!;
      let held = new Set<string>(),
        turns = 0;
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
  /** The values in the order in which they came, each run one time. */
  const runs = <V,>(list: V[]) =>
    list.filter((v, i) => !i || JSON.stringify(v) !== JSON.stringify(list[i - 1]));

  /** Both walk to a free place before the mat, then hero 1, the leader, steps on it. */
  async function choose(page: Page, boss: Boss) {
    const { mat, way } = PORTALS[boss];
    await drive(page, [room(way[0], way[1]), room(way[0] + 0.5, way[1] + 0.9)]);
    await drive(page, [room(mat[0] - 0.3, mat[1] + 0.1), null]);
    return until(page, "the chosen portal", (f) => f.journey.portals[boss] === "chosen");
  }
  const follow = (page: Page, boss: Boss) => {
    const { mat, way } = PORTALS[boss];
    return drive(page, [null, room(way[0] + 0.2, way[1])]).then(() =>
      drive(page, [null, room(mat[0] + 0.3, mat[1] + 0.1)]),
    );
  };
  /** From the mat of the far side, off it and on it again. */
  async function goBack(page: Page, boss: Boss, heroes: readonly [boolean, boolean] = [true, true]) {
    const x = PORTALS[boss].far;
    await drive(page, [heroes[0] ? [x - 0.4, 3.4] : null, heroes[1] ? [x + 0.4, 3.4] : null]);
    await drive(page, [heroes[0] ? [x - 0.4, 1.6] : null, heroes[1] ? [x + 0.4, 1.6] : null]);
    await until(page, "the walk back", (f) => f.journey.crossing !== null && f.journey.place === "portalRoom");
    return until(page, "the room", (f) => f.journey.crossing === null && f.journey.far === null);
  }

  test("the portals sleep until the party comes in, and the pickaxe says who the leader is", async ({ page }) => {
    // The data of the journey has the portals awake without the pickaxe.
    const start = await open(page, "&start=meadow");
    expect(start.journey).toMatchObject({ portals: ASLEEP, leader: 1, marks: [false, false, false] });
    await ticks(page, 60);
    expect((await finish(page)).at(-1)!.journey.portals).toEqual(ASLEEP);

    await open(page, "&start=room&pickaxe=2");
    await until(page, "the portals to wake", (f) => f.journey.portals.ice === "awake");
    // Both players move, so there are two heroes in the session.
    const { mat, way } = PORTALS.dragon;
    await drive(page, [room(way[0], way[1]), room(way[0] + 0.5, way[1] + 0.9)]);
    // Hero 1 is not the leader now: their place on the mat chooses nothing.
    await drive(page, [room(mat[0] - 0.3, mat[1] + 0.1), null]);
    const f = await ticks(page, HOLD * 2);
    expect(f.journey).toMatchObject({ leader: 2, heroes: 2, portals: AWAKE, hold: 0, place: "portalRoom" });
    await drive(page, [null, room(mat[0] + 0.3, mat[1] + 0.2)]);
    await until(page, "both to go in", (f) => f.journey.far?.kind === "dragon");
    const all = await finish(page);
    // The leader goes in first.
    expect(all.some((l) => l.journey.gone[1] && !l.journey.gone[0])).toBe(true);
    expect(all.some((l) => l.journey.gone[0] && !l.journey.gone[1])).toBe(false);
  });

  for (const [boss, mode, size] of [
    ["tree", "low", WIDE],
    ["dragon", "high", WIDE],
    ["ice", "low", TALL],
  ] as const)
    test(`${boss}: the leader alone stays, both go to its own place, and both come back, ${mode} view${size === TALL ? ", tall window" : ""}`, async ({
      page,
    }, info) => {
      const { place, far } = PORTALS[boss];
      await open(page, undefined, size);
      await view(page, mode);
      await until(page, "the portals to wake", (f) => f.journey.portals.ice === "awake");
      await ticks(page, 60);
      await shot(page, info, `${boss}-awake`);
      await choose(page, boss);
      const alone = await ticks(page, HOLD * 2);
      expect(alone.journey).toMatchObject({
        place: "portalRoom",
        leader: 1,
        heroes: 2,
        hold: 0,
        crossing: null,
        portals: { ...AWAKE, [boss]: "chosen" },
      });
      // The friend sees the picture of a hero and a ring. The leader does not.
      expect(alone.hud.prompts[1]).toBe("walk");
      expect(alone.hud.prompts[0]).not.toBe("walk");
      await shot(page, info, `${boss}-chosen`);

      await follow(page, boss);
      await until(page, "the walk into the portal", (f) => f.journey.crossing !== null);
      const there = await until(page, "the far side", (f) => f.journey.far !== null);
      expect(there.journey).toMatchObject({ place, crossing: null, far: { kind: boss, state: "awake" } });
      const [a, b] = there.players;
      for (const [p, x] of [[a, far - 0.65], [b, far + 0.65]] as const) {
        expect(p.x).toBeCloseTo(x, 6);
        expect(p.z).toBeCloseTo(1.5, 6);
      }
      // They stand on the mat, but nobody goes back before the leader has left it.
      const still = await ticks(page, HOLD * 2);
      expect(still.journey).toMatchObject({ place, crossing: null, hold: 0 });
      await shot(page, info, `${boss}-pad`);
      const back = await goBack(page, boss);
      expect(back.journey).toMatchObject({ place: "portalRoom", portals: AWAKE });
      back.players.forEach((p) => {
        const [x, z] = room(...PORTALS[boss].mat);
        expect(Math.hypot(p.x - x, p.z - z)).toBeLessThan(0.5);
      });

      const all = await finish(page);
      const goes = all.filter((l) => l.journey.crossing !== null && l.journey.place === place);
      expect(goes.every((l) => l.journey.portals[boss] === "entering" && l.journey.crossing! < THROUGH)).toBe(true);
      expect(runs(all.map((l) => l.journey.place))).toEqual(["portalRoom", place, "portalRoom"]);
      expect(runs(all.map((l) => l.journey.far?.kind ?? null))).toEqual([null, boss, null]);
      // The hold was seen, and it was never longer than the rule.
      const holds = all.map((l) => l.journey.hold);
      expect(Math.max(...holds)).toBeGreaterThan(0);
      expect(Math.max(...holds)).toBeLessThan(HOLD);
      expect((await frame(page)).sound.fired.map((s) => s.sound)).toEqual(["room-arrive", "room-arrive"]);
    });

  test("one player with hero 2, without the pickaxe, goes in and comes back, and the friend comes along", async ({
    page,
  }) => {
    await open(page, "&start=room");
    const { mat, way } = PORTALS.dragon;
    await drive(page, [null, room(...way)]);
    await drive(page, [null, room(mat[0], mat[1] + 0.2)]);
    const there = await until(page, "the far side", (f) => f.journey.far !== null);
    expect(there.journey).toMatchObject({ place: "marsDungeon", leader: 2, heroes: 1 });
    expect(there.players.map((p) => Math.abs(p.x - 240) < 1)).toEqual([true, true]);
    const back = await goBack(page, "dragon", [false, true]);
    expect(back.journey).toMatchObject({ place: "portalRoom", heroes: 1 });
    back.players.forEach((p) => expect(Math.hypot(p.x - (7.4 + mat[0]), p.z - (-40.62 + mat[1]))).toBeLessThan(0.5));
    await finish(page);
  });

  test("nobody walks through the frame of a portal, in the room and on the far side", async ({ page }) => {
    await open(page);
    // The left foot of the dragon stands beside the gold, the right one beside the ice.
    const feet = [room(0.39, -9.8), room(2.67, -9.8)],
      stop = 0.56;
    await drive(page, [room(0.4, -6.6), room(2.0, -6.6)]);
    await drive(page, [room(0.4, -8.6), room(2.55, -8.4)]);
    const press = async (codes: string[], n: number) => {
      for (const code of codes) await page.keyboard.down(code);
      await ticks(page, n);
      for (const code of codes) await page.keyboard.up(code);
    };
    await press(["KeyW", "ArrowUp"], 40);
    await press(["KeyW", "KeyA", "ArrowUp", "ArrowRight"], 40);
    await press(["KeyW", "KeyD", "ArrowUp", "ArrowLeft"], 40);
    const inRoom = await log(page);
    const near = (list: Log[], i: number, [x, z]: readonly [number, number]) =>
      Math.min(...list.map((l) => Math.hypot(l.players[i][0] - x, l.players[i][1] - z)));
    feet.forEach((foot, i) => {
      expect(near(inRoom, i, foot)).toBeLessThan(stop + 0.01); // they did press on it
      expect(near(inRoom, i, foot)).toBeGreaterThan(stop - 0.01);
      expect(near(inRoom, 1 - i, foot)).toBeGreaterThan(stop - 0.01);
    });
    // Beside the frame nobody is pushed into the gold: x -2 to 0, up to z -9.2.
    for (const { players } of inRoom)
      for (const [x, z] of players)
        if (x - 7.4 > -1.99 && x - 7.4 < -0.01) expect(z + 40.62).toBeGreaterThan(-9.21);

    // Hero 1 may already stand on the mat between the feet. Both go in.
    await drive(page, [room(1.3, -8.7), room(1.8, -8.7)]);
    await until(page, "the far side", (f) => f.journey.far !== null);
    await drive(page, [[238.8, 2], [241.2, 2]]);
    await press(["KeyW", "ArrowUp"], 40);
    const away = (await log(page)).filter((l) => l.journey.far);
    [-1.14, 1.14].forEach((x, i) => {
      expect(near(away, i, [240 + x, 0])).toBeLessThan(stop + 0.03);
      expect(near(away, i, [240 + x, 0])).toBeGreaterThan(stop - 0.01);
    });
    // The edges of the floor hold too.
    await press(["KeyS", "KeyA", "ArrowDown", "ArrowRight"], 90);
    const edge = await frame(page);
    expect(edge.players.map((p) => [+(p.x - 240).toFixed(6), +p.z.toFixed(6)])).toEqual([[-2.4, 4.6], [2.4, 4.6]]);
    await finish(page);
  });

  test("Enter ends a walk through a portal, and a stay behind it, and the party is at the hut", async ({ page }) => {
    await open(page);
    await choose(page, "dragon");
    await follow(page, "dragon");
    await until(page, "the far side", (f) => f.journey.far !== null);
    const expectHome = async () => {
      const home = await until(page, "the hut", (f) => f.players[0].x === 23);
      const f = await ticks(page, 5);
      expect(home.players.map((p) => [p.x, p.z])).toEqual([[23, 1.4], [25, 1.4]]);
      expect(f.journey).toMatchObject({
        place: "hut",
        leader: 1,
        hold: 0,
        crossing: null,
        portals: ASLEEP,
        marks: [false, false, false],
        far: null,
        gone: [false, false],
      });
      expect(f.sound.fired).toEqual([]);
    };
    await page.keyboard.press("Enter");
    await expectHome();
    await finish(page);

    await open(page);
    await choose(page, "dragon");
    await follow(page, "dragon");
    // Inside the page: a software renderer can walk through between two polls.
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const canvas = document.querySelector("canvas")!,
            seen = new MutationObserver(() => {
              const f = JSON.parse(canvas.dataset.frame!) as DebugFrame;
              if (!f.journey.gone[0]) return;
              seen.disconnect();
              window.dispatchEvent(new KeyboardEvent("keydown", { code: "Enter", bubbles: true }));
              window.dispatchEvent(new KeyboardEvent("keyup", { code: "Enter", bubbles: true }));
              resolve();
            });
          seen.observe(canvas, { attributes: true, attributeFilter: ["data-frame"] });
        }),
    );
    await expectHome();
    const all = await finish(page);
    expect(all.every((l) => l.journey.far === null)).toBe(true);
  });

  test("each reported boss lights one mark on the secret door, the third wakes the raid, and the door stays shut", async ({
    page,
  }, info) => {
    await open(page, "&start=room&pickaxe=1&beaten=tree,mars,ice");
    const f = await until(page, "the third mark", (f) => f.journey.marks.every(Boolean));
    expect(f.journey).toMatchObject({
      bossesBeaten: ["tree", "mars", "ice"],
      raidAwake: true,
      doorOpen: false,
      portals: { tree: "beaten", dragon: "beaten", ice: "beaten" },
    });
    expect(f.room.look).toMatchObject({ door: "hidden", reveal: 0 });
    // The door is in the left wall, and nobody can go through.
    await drive(page, [room(-1, -5), room(-0.4, -5)]);
    await drive(page, [room(-3.4, -5), room(-3.2, -4.9)]).catch(() => null);
    await shot(page, info, "marks");
    const all = await finish(page);
    for (const { journey } of all)
      expect(journey.raidAwake).toBe(journey.bossesBeaten.length === 3);
    await page.keyboard.press("Enter");
    const home = await until(page, "the hut", (f) => f.journey.place === "hut" && f.players[0].x === 23);
    expect(home.journey).toMatchObject({ bossesBeaten: [], raidAwake: false, marks: [false, false, false] });
  });
}

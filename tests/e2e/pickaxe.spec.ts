/**
 * Nubby in the first room, and the mining feel (issue #82, items 10 and 13) in
 * the built game: he sits while a hero mines and waits at a portal. A hero
 * stands still from the press to the strike, and turns to the cube.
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
  controls: { pads: (number | null)[] };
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
      throw new Error("could not start pickaxe test server");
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
  /** Metres between Nubby and the nearer hero. */
  const near = (f: Pick<DebugFrame, "players" | "nubby">) =>
    Math.min(...f.players.map((p) => Math.hypot(p.x - f.nubby.x, p.z - f.nubby.z)));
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

  /** A gamepad for hero 2. Its stick can go slowly: with keys a slow computer steps 33 cm in one frame. */
  interface Stick {
    axes: number[];
    buttons: { pressed: boolean; value: number }[];
  }
  /** Hero 2 south of the pillar, this far beside its middle line, and looks north. */
  async function atPillar(page: Page, aside: number) {
    await page.addInitScript(() => {
      const pad = {
        index: 0,
        id: "stick",
        connected: true,
        mapping: "standard",
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
      };
      Object.assign(window, { pad });
      navigator.getGamepads = () => [pad as unknown as Gamepad, null, null, null];
    });
    await open(page, "&start=room&pickaxe=1");
    await view(page, "low");
    await press(page, 0, true);
    await until(page, "the gamepad to join", (f) => f.controls.pads[1] === 0);
    await press(page, 0, false);
    await creep(page, [PILLAR.x + aside, PILLAR.z + 1.1]);
    await page.evaluate(() => void ((window as unknown as { pad: Stick }).pad.axes[1] = -0.2));
    await until(page, "hero 2 to look north", (f) => Math.abs(f.room.looks[1]) === Math.PI);
    await page.evaluate(() => void ((window as unknown as { pad: Stick }).pad.axes[1] = 0));
    return ticks(page, 2);
  }
  const press = (page: Page, button: number, down: boolean) =>
    page.evaluate(
      ({ button, down }) => void ((window as unknown as { pad: Stick }).pad.buttons[button].pressed = down),
      { button, down },
    );
  /** Hero 2 to this place: fast, and the last half metre slowly. */
  async function creep(page: Page, goal: readonly [number, number]) {
    await page.evaluate(
      (goal) =>
        new Promise<void>((resolve, reject) => {
          const canvas = document.querySelector("canvas")!,
            { pad } = window as unknown as { pad: Stick };
          let turns = 0;
          const seen = new MutationObserver(() => {
            const p = (JSON.parse(canvas.dataset.frame!) as DebugFrame).players[1],
              way = [goal[0] - p.x, goal[1] - p.z];
            way.forEach((d, i) => (pad.axes[i] = Math.abs(d) < 0.06 ? 0 : Math.sign(d) * (Math.abs(d) > 0.5 ? 1 : 0.2)));
            if (pad.axes[0] || pad.axes[1]) {
              if (++turns < 1500) return;
              seen.disconnect();
              return reject(new Error("did not creep to " + JSON.stringify([goal, p])));
            }
            seen.disconnect();
            resolve();
          });
          seen.observe(canvas, { attributes: true, attributeFilter: ["data-frame"] });
        }),
      goal,
    );
  }

  test("a hero does not slide in a swing, and a dodge still ends it", async ({ page }) => {
    await atPillar(page, 0);
    // The hero walks to the west when the swing comes, and the stick stays there.
    await page.evaluate(() => void ((window as unknown as { pad: Stick }).pad.axes[0] = -1));
    await ticks(page, 6);
    await press(page, 3, true);
    await until(page, "the end of the swing", (f) => f.room.swings[1].nextSeq === 2 && f.room.swings[1].phase === "idle");
    await page.evaluate(() => void ((window as unknown as { pad: Stick }).pad.axes[0] = 0));
    await press(page, 3, false);
    let all = await log(page);
    const held = all.filter((l) => l.ages[1] >= 0 && l.ages[1] <= STRIKE),
      place = (l: Log) => l.players[1].slice(0, 2);
    expect(held.length).toBeGreaterThan(1);
    for (const l of held) expect(place(l)).toEqual(place(held[0]));
    // From the frame before it: each tick of walking is accounted for, and the press tick is not one of them.
    const n = all.indexOf(held[0]),
      was = all[n - 1],
      walked = held[0].tick - was.tick - held[0].ages[1] - 1;
    expect(Math.abs(place(held[0])[0] - place(was)[0])).toBeCloseTo(Math.max(0, walked) * (4 / 60), 5);
    // After the strike the hero walks on.
    const after = all.filter((l) => l.ages[1] > STRIKE + 1);
    expect(place(after.at(-1)!)[0]).toBeLessThan(place(held[0])[0] - 0.3);

    // The same, but with a dodge before the strike. The page presses it, so that no tick is missed.
    await creep(page, [PILLAR.x, PILLAR.z + 1.1]);
    const before = await ticks(page, 2);
    await page.evaluate(() => {
      const canvas = document.querySelector("canvas")!,
        { pad } = window as unknown as { pad: Stick },
        seen = new MutationObserver(() => {
          const { phase } = (JSON.parse(canvas.dataset.frame!) as DebugFrame).room.swings[1];
          if (phase !== "windup") return;
          seen.disconnect();
          pad.axes[0] = -1;
          pad.buttons[0].pressed = true;
        });
      seen.observe(canvas, { attributes: true, attributeFilter: ["data-frame"] });
      pad.buttons[3].pressed = true;
    });
    const dodged = await until(page, "the dodge", (f) => f.players[1].dodgeTicks > 0);
    expect(dodged.room.swings[1]).toMatchObject({ phase: "idle", nextSeq: 3 });
    const end = await ticks(page, 30);
    expect(end.players[1].x).toBeLessThan(before.players[1].x - 1);
    expect(end.room.cubes).toEqual(before.room.cubes);
    all = await finish(page);
    expect(all.some((l) => l.players[1][2] > 0)).toBe(true);
  });

  test("a swing from 40 cm beside the middle of a pillar hits it, and the hero turns to it", async ({ page }) => {
    const f = await atPillar(page, 0.4);
    expect(f.players[1].x - PILLAR.x).toBeGreaterThan(0.33);
    await press(page, 3, true);
    const hit = await until(page, "the swing", ({ room: { swings } }) => swings[1].nextSeq > 1 && swings[1].phase === "idle");
    expect(hit.room.cubes[PILLAR.id]).toMatchObject({ hp: 75 });
    expect(hit.room.cubes[PILLAR.id].removed).toBeGreaterThan(400_000);
    const p = hit.players[1],
      to = Math.atan2(PILLAR.x - p.x, PILLAR.z - p.z);
    expect(Math.sin(hit.room.looks[1] - to)).toBeCloseTo(0, 6);
    expect(Math.abs(hit.room.looks[1])).not.toBe(Math.PI);
    await finish(page);
  });
}

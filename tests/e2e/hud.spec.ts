/**
 * The picture HUD (issue #82, item 9) in the built game: hearts, leaves, gold,
 * the pickaxe slot and the prompts follow the simulation, and there are no words.
 *
 * Run like the other suites, see arena.spec.ts. Most tests use /?debug=frame:
 * the frame record without the words of a developer, so the screen is the
 * screen of normal play. Waits count simulation ticks or watch simulation
 * state. No test measures wall-clock time. What the record says is compared
 * with the pictures in the page.
 *
 * This file must stay inert under Bun, as the other suites do.
 */
import { createServer, type Server } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

type Playwright = typeof import("@playwright/test");
type Page = import("@playwright/test").Page;
type TestInfo = import("@playwright/test").TestInfo;

type Box = [number, number, number, number];
interface Hud {
  hearts: number[];
  tree: { health: number; maxHealth: number; phase: "fight" | "stagger" | "beaten" } | null;
  gold: number;
  silver: number;
  holders: number[];
  inputs: ("keys" | "pad")[];
  prompts: (string | null)[];
  card: "reward" | "below" | null;
  thin: number;
  beats: { kind: string; tick: number; amount?: number; x?: number; y?: number }[];
}
interface DebugFrame {
  tick: number;
  mode: "free" | "low" | "high";
  players: { slot: number; x: number; z: number; dodgeTicks: number }[];
  clips: [string | null, number][];
  training: {
    health: number[];
    finished: boolean;
    sweep: { phase: string; age: number };
    feedback: ({ kind: string; tick: number } | null)[];
  } | null;
  stones: { hp: number }[] | null;
  casting?: {
    caster: { castId: number; age: number; aim: { lost: boolean } };
    counter?: { eligible: boolean[]; won: boolean; score: number; feedback: string };
  };
  fight: { health: number; hearts: number; phase: string; takenBy: number | null } | null;
  party: { pickaxe: boolean };
  hud: Hud;
  screen: { heroes: Box[]; tree: Box | null; ore: Box[] };
  treeLook: { joints: Record<string, number[]> };
  route: { ready: boolean; gate: string; zone: string };
  room: { ready: boolean; gold: { party: number }; looks: number[]; swings: { phase: string }[] };
}
interface PadState {
  axes?: number[];
  pressed?: number[];
  connected?: boolean;
}
/** One changed picture of the screen, next to what the simulation said. */
interface Seen {
  health: number[] | null;
  leavesDue: number | null;
  hud: Hud;
  /** From the pictures in the page. */
  hearts: number[];
  faces: string[];
  leaves: number | null;
  falls: number;
  score: number;
  text: string;
}

const MARKS = [
  [-2, -5.4],
  [2, -5.4],
] as const;
/** Digits, a plus and nothing else. */
const NO_WORDS = /^[\d+\s]*$/;
const SIZES = [
  { width: 1120, height: 630 },
  { width: 1920, height: 1080 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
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
      throw new Error("could not start HUD test server");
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
    await page.addInitScript(() => {
      const w = window as unknown as { __arenaPads: unknown[] };
      w.__arenaPads = [null, null, null, null];
      Object.defineProperty(navigator, "getGamepads", { value: () => w.__arenaPads });
    });
    await page.setViewportSize(size);
    await page.goto(`${baseUrl}/${query}`);
  }
  /** The record without the words: the screen of normal play. */
  async function play(page: Page, { pickaxe = false, size = SIZES[0] } = {}) {
    await open(page, `?debug=frame&start=meadow${pickaxe ? "&pickaxe=1" : ""}`, size);
    return until(
      page,
      "the game to load",
      (f) =>
        f.route.ready &&
        f.room.ready &&
        f.clips.every(([name]) => name) &&
        Object.keys(f.treeLook.joints).length > 5,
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

  /** Plays the fight on every drawn frame until the tree is beaten. See treefight.spec.ts. */
  async function pilot(page: Page, shooter: 0 | 1) {
    await page.evaluate(
      ({ shooter, marks, keys }) => {
        const canvas = document.querySelector("canvas")!;
        const held = new Set<string>();
        const send = (type: string, code: string) =>
          window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
        const hold = (want: string[]) => {
          for (const code of [...held])
            if (!want.includes(code)) {
              send("keyup", code);
              held.delete(code);
            }
          for (const code of want)
            if (!held.has(code)) {
              send("keydown", code);
              held.add(code);
            }
        };
        const partner = 1 - shooter;
        const inward = shooter ? keys[shooter].left : keys[shooter].right;
        let thrown = 0,
          run = 0; // the cast that this pilot plays
        new MutationObserver(() => {
          const f = JSON.parse(canvas.dataset.frame!) as DebugFrame;
          if (!f.fight || !f.casting) return;
          const { phase, health } = f.fight;
          const { castId, age, aim } = f.casting.caster;
          if (health === 0) {
            if (held.size) hold([]);
            return;
          }
          const c = f.casting.counter;
          // Run only in a cast that starts with both at their marks. A cast that
          // starts elsewhere is used to walk back.
          const ready = f.players.every(
            (p, i) => Math.hypot(p.x - marks[i][0], p.z - marks[i][1]) < 0.4,
          );
          if (age >= 2 && age < 12 && ready) run = castId;
          if (run !== castId || age > 150 || c?.won || phase === "staggered") {
            hold(
              f.players.flatMap((p, i) => {
                const dx = marks[i][0] - p.x,
                  dz = marks[i][1] - p.z;
                return [
                  ...(Math.abs(dx) > 0.2 ? [dx > 0 ? keys[i].right : keys[i].left] : []),
                  ...(Math.abs(dz) > 0.2 ? [dz > 0 ? keys[i].down : keys[i].up] : []),
                ];
              }),
            );
            return;
          }
          if (!aim.lost)
            // At the north edge they go on round the tree, so that a start that
            // is a little off its mark still makes the quarter turn.
            return hold(
              f.players.flatMap((p, i) =>
                i === shooter && age < 7
                  ? []
                  : [p.z > -9.6 ? keys[i].up : i ? keys[i].left : keys[i].right],
              ),
            );
          hold([keys[partner].down, ...(age < 92 ? [inward] : [])]);
          if (c?.eligible[shooter] && thrown !== castId) {
            thrown = castId;
            const code = shooter ? "KeyL" : "KeyF";
            send("keydown", code);
            send("keyup", code);
          }
        }).observe(canvas, { attributes: true, attributeFilter: ["data-frame"] });
      },
      { shooter, marks: MARKS, keys: KEYS },
    );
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

  async function shot(page: Page, info: TestInfo, name: string) {
    const path = info.outputPath(`${name}.png`);
    await page.screenshot({ path });
    await info.attach(name, { path, contentType: "image/png" });
  }
  const words = (page: Page) => page.evaluate(() => document.body.innerText);
  /** The picture on the card of each hero and the key below it, from the page. */
  const cards = (page: Page) =>
    page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("#hud .lw-hint")].map((el) =>
        el.hidden
          ? null
          : [...el.querySelectorAll<HTMLElement>("i:not([hidden])")].map((n) => n.dataset.sprite),
      ),
    );

  /** Writes down each new state of the HUD, from the record and from the page. */
  async function watch(page: Page) {
    await page.evaluate(() => {
      const w = window as unknown as { seen: Seen[] };
      w.seen = [];
      let last = "",
        falls = 0;
      const canvas = document.querySelector("canvas")!,
        hud = document.querySelector("#hud")!;
      new MutationObserver((changes) => {
        for (const c of changes)
          for (const n of c.addedNodes)
            if ((n as HTMLElement).classList?.contains("lw-fall")) falls++;
      }).observe(hud, { childList: true, subtree: true });
      const all = (query: string) => [...hud.querySelectorAll<HTMLElement>(query)];
      new MutationObserver(() => {
        const f = JSON.parse(canvas.dataset.frame!) as DebugFrame;
        const tree = hud.querySelector<HTMLElement>(".lw-tree")!;
        const now: Seen = {
          health: f.training?.health ?? null,
          leavesDue: f.fight?.hearts ?? null,
          hud: f.hud,
          hearts: all(".lw-hearts").map(
            (h) => h.querySelectorAll('[data-sprite="heart-full"]').length,
          ),
          faces: all(".lw-face > i").map((n) => n.dataset.sprite!),
          leaves: tree.hidden
            ? null
            : tree.querySelectorAll('.lw-twig span > :nth-child(2)[data-sprite="leaf-full"]').length,
          falls,
          score: f.casting?.counter?.score ?? 0,
          text: document.body.innerText,
        };
        const key = JSON.stringify(now);
        if (key === last) return;
        last = key;
        w.seen.push(now);
      }).observe(canvas, { attributes: true, attributeFilter: ["data-frame"] });
    });
  }
  const seen = (page: Page) =>
    page.evaluate(() => (window as unknown as { seen: Seen[] }).seen);
  /** The values in the order in which they came, each run one time. */
  const runs = <T,>(list: T[]) =>
    list.filter((v, i) => !i || JSON.stringify(v) !== JSON.stringify(list[i - 1]));
  const beats = (f: DebugFrame, kind: string) => f.hud.beats.filter((b) => b.kind === kind);

  test("normal play has no words: only H shows them, and ?debug", async ({ page }, info) => {
    await open(page, "");
    const card = (slot: number) => page.locator(`#hud .lw-hint[data-slot="${slot}"]`);
    await expect(card(1)).toBeVisible({ timeout: 60_000 });
    // Without ?debug there is no record. The pictures alone tell the state.
    expect(await page.evaluate(() => document.querySelector("canvas")!.dataset.frame)).toBeUndefined();
    const quiet = async (where: string) => expect(await words(page), where).toMatch(NO_WORDS);
    await quiet("the hut");
    await shot(page, info, "normal-play");
    await page.keyboard.press("KeyB");
    await expect(page.locator("#hud .lw-tree")).toBeVisible();
    await quiet("the tree drill");
    await page.keyboard.press("KeyT");
    await expect(page.locator('#hud [data-sprite="hero-1-hurt"]')).toBeVisible({ timeout: 60_000 });
    await quiet("the sweep drill");
    await page.keyboard.press("F3");
    await expect(
      page.locator('#hud [data-sprite="hero-1-out"], #hud [data-sprite="hero-2-out"]').first(),
    ).toBeVisible({ timeout: 120_000 });
    await quiet("a hero who is out");
    await page.keyboard.press("KeyT");
    await page.keyboard.press("KeyM");
    await expect(page.locator('#hud [data-sprite="hero-1-full"]')).toBeVisible();
    await quiet("free play again");

    await page.keyboard.press("KeyH");
    await expect(page.locator("dialog")).toBeVisible();
    const help = await words(page);
    for (const text of ["WASD", "Tree drill · B", "Sweep drill · T", "Sound is off · M"])
      expect(help).toContain(text);
    // The buttons do what the keys do.
    await page.click("#tree-drill");
    await expect(page.locator("dialog")).toBeHidden();
    await expect(page.locator("#hud .lw-tree")).toBeVisible();
    await quiet("after the help page");
    expect(errors.get(page)).toEqual([]);

    await open(page, "?debug=1");
    await until(page, "the game", (f) => f.tick > 5);
    await page.keyboard.press("KeyB");
    await expect(page.locator("#casting")).toContainText("Circle the tree");
  });

  test("hearts follow the damage in the sweep drill, each hit moves a face one time, and Enter gives them back", async ({
    page,
  }, info) => {
    await play(page);
    await view(page, "low");
    await page.keyboard.press("KeyT");
    const start = await until(page, "the drill", (f) => !!f.training);
    expect(start.hud.hearts).toEqual([2, 2]);
    await watch(page);
    const out = await until(page, "a hero who is out", (f) => !!f.training?.finished);
    await shot(page, info, "sweep-out");
    const HEARTS = [0, 1, 1, 2],
      FACES = ["out", "hurt", "hurt", "full"];
    const log = await seen(page);
    for (const s of log) {
      expect(s.hud.hearts).toEqual(s.health!.map((h) => HEARTS[h]));
      expect(s.hearts).toEqual(s.hud.hearts);
      expect(s.faces).toEqual(s.health!.map((h, i) => `hero-${i + 1}-${FACES[h]}`));
      expect(s.text).toMatch(NO_WORDS);
    }
    // They stood still, so somebody lost all three.
    expect(out.training!.health).toContain(0);
    expect(log.some((s) => s.hearts.includes(1))).toBe(true);
    for (const i of [0, 1])
      expect(beats(out, `hero-${i + 1}`)).toHaveLength(3 - out.training!.health[i]);
    await page.keyboard.press("Enter");
    const again = await until(page, "the retry", (f) => f.training?.health.join() === "3,3");
    expect(again.hud).toMatchObject({ hearts: [2, 2], beats: [] });
    expect(errors.get(page)).toEqual([]);
  });

  test("the dodge picture comes with the danger and goes with the first dodge", async ({ page }) => {
    await play(page);
    await page.keyboard.press("KeyT");
    await until(page, "the drill", (f) => !!f.training);
    expect((await frame(page)).hud.prompts).toEqual(["move", "move"]);
    // A small step teaches moving, and they still stand in reach of the sweep.
    await page.keyboard.down("KeyW");
    await page.keyboard.down("ArrowUp");
    await until(page, "the dodge pictures", (f) => f.hud.prompts.join() === "dodge,dodge");
    await page.keyboard.up("ArrowUp");
    expect(await cards(page)).toEqual([
      ["hint-dodge-1", "key-space"],
      ["hint-dodge-2", "key-shift"],
    ]);
    await page.keyboard.press("Space");
    const after = await until(page, "P1 to dodge", (f) => f.players[0].dodgeTicks > 0);
    await page.keyboard.up("KeyW");
    expect(after.hud.prompts[0]).toBeNull();
    // In the next sweep P2 sees it again, and P1 knows it.
    await until(page, "the end of the sweep", (f) => f.training!.sweep.phase === "recovery");
    const next = await until(
      page,
      "the next sweep",
      (f) => f.training!.finished || (f.training!.sweep.phase === "windup" && f.hud.prompts[1] === "dodge"),
    );
    expect(next.training!.finished).toBe(false);
    expect(next.hud.prompts).toEqual([null, "dodge"]);
    expect(errors.get(page)).toEqual([]);
  });

  test("the fight: a leaf falls on each team hit and not on a miss, the prompts follow, and the pickaxe goes beside the faces", async ({
    page,
  }, info) => {
    const start = await play(page);
    expect(start.hud).toEqual({
      hearts: [2, 2],
      tree: null,
      gold: 0,
      silver: 0,
      holders: [],
      inputs: ["keys", "keys"],
      prompts: ["move", "move"],
      card: null,
      thin: 0,
      beats: [],
    });
    expect(await cards(page)).toEqual([
      ["hint-move-1", "keys-move-1"],
      ["hint-move-2", "keys-move-2"],
    ]);
    await view(page, "low");
    // P1 walks: only their card changes. They stand near a stone.
    await drive(page, [[-1.8, 0], null]);
    expect((await frame(page)).hud.prompts).toEqual(["throw", "move"]);
    await page.keyboard.press("KeyF");
    await until(page, "a hit on the stone", (f) => f.stones![0].hp < 100);
    expect((await frame(page)).hud.prompts).toEqual([null, "move"]);

    await drive(page, [[-0.6, -1.9], [0.6, -1.9]]);
    await drive(page, [[-0.6, -5.4], [0.6, -5.4]]);
    const near = await drive(page, MARKS);
    // The sleeping tree is something new to throw at.
    expect(near.hud).toMatchObject({ prompts: ["throw", "throw"], tree: null });
    await watch(page);
    await page.keyboard.press("KeyF");
    const awake = await until(page, "the tree to wake", (f) => !!f.fight);
    expect(awake.hud).toMatchObject({
      tree: { health: 3, maxHealth: 3, phase: "fight" },
      prompts: ["behind", "behind"],
    });
    // That throw came before the aim broke: a miss.
    const miss = await until(page, "the miss", (f) => !!f.casting?.counter?.feedback.startsWith("Miss"));
    expect(miss.hud.tree).toMatchObject({ health: 3, phase: "fight" });
    expect(beats(miss, "tree")).toEqual([]);
    expect((await seen(page)).at(-1)).toMatchObject({ leaves: 3, falls: 0 });

    await pilot(page, 0);
    await until(page, "the first team hit", (f) => f.fight?.hearts === 2);
    await shot(page, info, "fight-stagger");
    await until(page, "the last team hit", (f) => f.fight?.hearts === 0);
    await shot(page, info, "fight-beaten");
    await drive(page, [[-3.4, -6], [-3.4, -8]]);
    const light = await until(page, "the light", (f) => f.fight?.phase === "rewardReady");
    expect(light.hud).toMatchObject({ prompts: ["walk", "walk"], tree: null, holders: [], card: null });
    const log = await seen(page);
    for (const s of log) {
      if (s.hud.tree) expect(s.hud.tree.health).toBe(s.leavesDue!);
      expect(s.leaves).toBe(s.hud.tree?.health ?? null);
      expect(s.hud.prompts.every((p) => p !== "move")).toBe(true);
      expect(s.text).toMatch(NO_WORDS);
    }
    expect(runs(log.map((s) => s.leaves))).toEqual([null, 3, 2, 1, 0, null]);
    expect(beats(light, "tree")).toHaveLength(3);
    expect(log.at(-1)!.falls).toBe(3);
    // Each prompt came, and none came again after its team hit.
    const hit = log.findIndex((s) => s.score === 1);
    const fightOf = (part: Seen[], i: number) =>
      new Set(part.filter((s) => s.hud.tree).map((s) => s.hud.prompts[i]));
    expect(fightOf(log.slice(0, hit), 0)).toContain("throw");
    expect(fightOf(log.slice(0, hit), 1)).toContain("friend");
    expect(fightOf(log.slice(hit), 0)).not.toContain("throw");
    expect(fightOf(log.slice(hit), 1)).not.toContain("friend");
    // P2 has been behind the tree.
    expect(fightOf(log.slice(hit), 1)).not.toContain("behind");

    await drive(page, [[-3.4, -5.4], null]);
    await drive(page, [[0.4, -5.4], null]);
    await page.keyboard.down("KeyD");
    const taken = await until(page, "the pickup", (f) => f.party.pickaxe);
    await page.keyboard.up("KeyD");
    expect(taken.fight!.takenBy).toBe(1);
    expect(taken.hud).toMatchObject({ holders: [1, 2], prompts: [null, null], card: "reward" });
    // The slot of the hero who took it moves.
    expect(beats(taken, "pickaxe-1")).toHaveLength(1);
    expect(beats(taken, "pickaxe-2")).toEqual([]);
    const slots = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("#hud .lw-slot")].map((el) =>
        el.hidden ? null : [...el.querySelectorAll<HTMLElement>("i")].map((n) => n.dataset.sprite),
      ),
    );
    expect(slots).toEqual([["pickaxe", "key-e"], ["pickaxe", "key-k"]]);
    await shot(page, info, "reward-card");
    await until(page, "the card to go", (f) => f.hud.card === null);
    // The drills know no pickaxe, and Enter gives back the first HUD exactly.
    await page.keyboard.press("Enter");
    await until(page, "the reset", (f) => !f.fight);
    const { thin, ...home } = (await ticks(page, 3)).hud;
    expect({ ...home, thin: 0 }).toEqual(start.hud);
    expect(errors.get(page)).toEqual([]);
  });

  test("gold and +n follow the mining, the swing picture goes with the first swing, and Enter clears all", async ({
    page,
  }, info) => {
    const start = await play(page, { pickaxe: true });
    expect(start.hud.holders).toEqual([1, 2]);
    await page.keyboard.press("KeyT");
    expect((await until(page, "the drill", (f) => !!f.training)).hud.holders).toEqual([]);
    await page.keyboard.press("KeyT");
    await until(page, "free play", (f) => !f.training && f.hud.holders.length === 2);
    await view(page, "low");
    await walkDown(page);
    await drive(page, [[8, -47], null]);
    await drive(page, [[6.14, -49.4], null], 0.2);
    await page.keyboard.down("KeyW");
    await until(page, "P1 to look north", (f) => f.room.looks[0] === Math.PI);
    await page.keyboard.up("KeyW");
    const ready = await ticks(page, 2);
    expect(ready.hud).toMatchObject({ gold: 0, beats: [] });
    expect(ready.hud.prompts[0]).toBe("swing");
    await expect(page.locator("#hud .lw-gold")).toBeHidden();
    // Every "+n" that the page ever shows.
    await page.evaluate(() => {
      const w = window as unknown as { gains: string[] };
      w.gains = [];
      const digits = (el: Element) =>
        [...el.querySelectorAll<HTMLElement>("i")]
          .map((n) => n.dataset.sprite!.replace("digit-", "").replace("plus", "+"))
          .join("");
      new MutationObserver((changes) => {
        for (const c of changes)
          for (const n of c.addedNodes)
            if ((n as HTMLElement).classList.contains("lw-gain")) w.gains.push(digits(n as HTMLElement));
      }).observe(document.querySelector("#hud .lw-hud")!, { childList: true });
    });
    let gold = 0;
    for (const gain of [10, 10, 10, 35]) {
      await page.keyboard.press("KeyE");
      const f = await until(page, "the gold", (f) => f.room.gold.party > gold);
      gold += gain;
      expect(f.hud.gold).toBe(gold);
      expect(f.hud.prompts[0]).not.toBe("swing");
      const beat = beats(f, "gold").at(-1)!;
      expect(beat.amount).toBe(gain);
      // It starts at the cube in front of the hero, the second of the four.
      expect(f.screen.ore).toHaveLength(4);
      const [left, top, right, bottom] = f.screen.ore[1];
      expect(beat.x).toBeGreaterThan(left);
      expect(beat.x).toBeLessThan(right);
      expect(beat.y).toBeGreaterThan(top);
      expect(beat.y).toBeLessThan(bottom);
      await expect(page.locator("#hud .lw-gold")).toHaveAttribute("aria-label", `Gold: ${gold}`);
      if (gold < 65) await until(page, "the empty hand", (f) => f.room.swings[0].phase === "idle");
    }
    await shot(page, info, "gold");
    expect(await page.evaluate(() => (window as unknown as { gains: string[] }).gains)).toEqual([
      "+10",
      "+10",
      "+10",
      "+35",
    ]);
    expect(await words(page)).toMatch(NO_WORDS);
    await page.keyboard.press("Enter");
    await until(page, "the reset", (f) => f.route.zone === "meadow");
    expect(await page.locator("#hud .lw-gain").count()).toBe(0);
    const { thin, ...home } = (await ticks(page, 3)).hud;
    expect({ ...home, thin: 0 }).toEqual(start.hud);
    await expect(page.locator("#hud .lw-gold")).toBeHidden();
    expect(errors.get(page)).toEqual([]);
  });

  test("a gamepad: press to join, then its own pictures", async ({ page }) => {
    await play(page);
    expect((await frame(page)).hud.prompts).toEqual(["move", "move"]);
    await setPad(page, 0, {});
    await until(page, "the join picture", (f) => f.hud.prompts[1] === "join");
    expect((await frame(page)).hud).toMatchObject({ prompts: ["move", "join"], inputs: ["keys", "keys"] });
    expect(await cards(page)).toEqual([
      ["hint-move-1", "keys-move-1"],
      ["hint-join-2", "pad-dodge"],
    ]);
    await setPad(page, 0, { pressed: [0] });
    await until(page, "P2 to join", (f) => f.hud.inputs[1] === "pad");
    await setPad(page, 0, {});
    expect((await frame(page)).hud).toMatchObject({ prompts: ["move", "move"], inputs: ["keys", "pad"] });
    expect(await cards(page)).toEqual([
      ["hint-move-1", "keys-move-1"],
      ["hint-move-2", "pad-move"],
    ]);
    // A second one waits for P1. Who walks with the keys has chosen the keys.
    await setPad(page, 1, {});
    await until(page, "the join picture of P1", (f) => f.hud.prompts[0] === "join");
    await page.keyboard.down("KeyS");
    await until(page, "P1 to walk", (f) => f.players[0].z > 0.1);
    await page.keyboard.up("KeyS");
    expect((await frame(page)).hud.prompts[0]).not.toBe("join");
    expect(errors.get(page)).toEqual([]);
  });

  /** The pictures on the screen, each group as one box. */
  const pictures = (page: Page) =>
    page.evaluate(() =>
      [
        ...document.querySelectorAll<HTMLElement>(
          "#hud .lw-face, #hud .lw-slot, #hud .lw-gold, #hud .lw-tree, #hud .lw-hint, #hud .lw-card",
        ),
      ]
        .map((el) => {
          const { left, top, right, bottom } = el.getBoundingClientRect();
          return { name: el.className, box: [left, top, right, bottom] as Box };
        })
        .filter(({ box }) => box[2] > box[0]),
    );
  const meet = (a: Box, b: Box) =>
    Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 0.5 &&
    Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 0.5;

  for (const size of SIZES)
    test(`layout ${size.width}x${size.height}: nothing meets, nothing leaves the screen, no hero or tree is hidden`, async ({
      page,
    }, info) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await play(page, { size });
      await expect(page.locator("#hud .lw-hud.lw-still")).toHaveCount(1);
      for (const drill of [false, true]) {
        if (drill) await page.keyboard.press("KeyB");
        await until(page, "the scene", (f) => !!f.fight === drill && !!f.hud.tree === drill);
        for (const mode of ["low", "high"] as const) {
          await view(page, mode);
          const f = await ticks(page, 2),
            list = await pictures(page);
          expect(list).toHaveLength(drill ? 5 : 4); // two faces, two cards, the tree
          for (const [i, { name, box }] of list.entries()) {
            expect(box[0]).toBeGreaterThanOrEqual(0);
            expect(box[1]).toBeGreaterThanOrEqual(0);
            expect(box[2]).toBeLessThanOrEqual(size.width);
            expect(box[3]).toBeLessThanOrEqual(size.height);
            for (const other of list.slice(i + 1))
              expect(meet(box, other.box), `${name} and ${other.name}`).toBe(false);
            for (const thing of [...f.screen.heroes, ...(drill ? [f.screen.tree!] : [])])
              expect(meet(box, thing), `${name} over ${thing}`).toBe(false);
          }
          expect(f.hud.thin).toBe(0);
          await shot(page, info, `${drill ? "fight" : "meadow"}-${mode}`);
        }
      }
      expect(errors.get(page)).toEqual([]);
    });

  test("a picture steps back when the tree walks under it", async ({ page }, info) => {
    await play(page, { pickaxe: true, size: SIZES[2] });
    await view(page, "high");
    expect((await frame(page)).hud.thin).toBe(0);
    await drive(page, [[4.8, 4.8], [1.1, -1.8]]);
    const f = await drive(page, [[8.4, 4.8], [1.1, -2.4]], 0.2);
    expect(f.hud.thin).toBeGreaterThan(0);
    const thin = page.locator("#hud .thin");
    await expect(thin.first()).toHaveCSS("opacity", "0.25");
    await shot(page, info, "stepped-back");
    await page.keyboard.press("Enter");
    await until(page, "the start", (f) => f.hud.thin === 0);
    expect(errors.get(page)).toEqual([]);
  });
}

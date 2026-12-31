/**
 * The whole tree fight (issue #82, item 2) in the built game: three team hits,
 * the defeat, the golden pickaxe, the goodbye, the sounds and the reset.
 *
 * Run like the other suites, see arena.spec.ts. Everything is driven through
 * /?debug=1 and canvas.dataset.frame. Waits count simulation ticks or watch
 * simulation state. No test measures wall-clock time. The fight is played with
 * keys, and a small pilot inside the page presses them on frame conditions,
 * because Playwright is too slow for the reaction window.
 *
 * This file must stay inert under Bun, as the other suites do.
 */
import { createServer, type Server } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

type Playwright = typeof import("@playwright/test");
type Page = import("@playwright/test").Page;
type TestInfo = import("@playwright/test").TestInfo;

type Phase = "fighting" | "staggered" | "defeated" | "rewardReady" | "rewardTaken";
interface DebugFrame {
  tick: number;
  mode: "free" | "low" | "high";
  players: { slot: number; x: number; z: number; dodgeTicks: number }[];
  training: { finished: boolean } | null;
  stones: { hp: number }[] | null;
  casting?: {
    caster: { castId: number; age: number; aim: { lost: boolean } };
    counter?: { age: number[]; eligible: boolean[]; won: boolean; score: number };
  };
  fight: {
    place: "drill" | "meadow";
    health: number;
    hearts: number;
    phase: Phase;
    ticksLeft: number;
    reward: { position: { x: number; z: number }; takenBy: number | null } | null;
    takenBy: number | null;
    rematchAvailable: boolean;
    gone: boolean;
    act: "defeat" | "leave" | null;
  } | null;
  party: { pickaxe: boolean };
  sound: {
    ready: boolean;
    muted: boolean;
    state: string;
    fired: { tick: number; sound: string }[];
  };
  treeLook: { visible: boolean; joints: Record<string, number[]> };
  route: { ready: boolean; zone: string };
  room: { holders: number[]; swings: { phase: string }[]; held: boolean[] };
}
/** Set by the init script: frames that wait while snap() takes a picture. */
interface Holder {
  held?: boolean;
  waiting: FrameRequestCallback[];
}
/** What the page saw on every drawn frame. */
interface Log {
  phases: Phase[];
  healths: number[];
  /** Caster ages seen while the tree was staggered, per cast. */
  agesInStagger: Record<number, number[]>;
}

const isBun = typeof (globalThis as { Bun?: unknown }).Bun !== "undefined";

if (!isBun) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const pw = require("@playwright/test") as Playwright;
  register(pw.test, pw.expect);
}

const MARKS = [
  [-2, -5.4],
  [2, -5.4],
] as const;
const DEFEAT = [
  "tree-bonk",
  "tree-ahh",
  "tree-choo",
  "reward-land",
  "tree-gasp",
  "tree-flag",
  "tree-chuckle",
];
const GOODBYE = ["tree-bye", "tree-drill", "tree-flower"];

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
      throw new Error("could not start tree fight test server");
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

  async function open(page: Page, muted = false): Promise<DebugFrame> {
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
    await page.addInitScript((muted) => {
      if (muted) localStorage.setItem("logans-world:muted", "1");
      const w = window as unknown as Holder & { audioContexts: number };
      w.audioContexts = 0;
      // snap() can hold the game between two frames.
      const real = window.requestAnimationFrame.bind(window);
      w.waiting = [];
      window.requestAnimationFrame = (run) =>
        real((now) => (w.held ? void w.waiting.push(run) : run(now)));
      const Real = window.AudioContext;
      window.AudioContext = class extends Real {
        constructor(options?: AudioContextOptions) {
          super(options);
          w.audioContexts++;
        }
      };
    }, muted);
    await page.setViewportSize({ width: 1120, height: 630 });
    await page.goto(`${baseUrl}/?debug=1&start=meadow`);
    // The tree model is there when it has joints.
    return until(
      page,
      "the route and the tree to load",
      (f) => f.route.ready && Object.keys(f.treeLook.joints).length > 5,
    );
  }
  const contexts = (page: Page) =>
    page.evaluate(
      () => (window as unknown as { audioContexts: number }).audioContexts,
    );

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

  /**
   * Plays the fight on every drawn frame until the tree is beaten: both run
   * north, the aim breaks, the partner comes back behind the tree, the shooter
   * steps in and throws. Then both walk back to their marks for the next cast.
   * It also writes down what each frame showed.
   */
  async function pilot(page: Page, shooter: 0 | 1) {
    await page.evaluate(
      ({ shooter, marks, keys }) => {
        const w = window as unknown as { fightLog: Log };
        const log: Log = (w.fightLog = {
          phases: [],
          healths: [],
          agesInStagger: {},
        });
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
          if (log.phases.at(-1) !== phase) log.phases.push(phase);
          if (log.healths.at(-1) !== health) log.healths.push(health);
          const { castId, age, aim } = f.casting.caster;
          if (phase === "staggered") {
            const ages = (log.agesInStagger[castId] ??= []);
            if (!ages.includes(age)) ages.push(age);
          }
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
  const fightLog = (page: Page) =>
    page.evaluate(() => (window as unknown as { fightLog: Log }).fightLog);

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
  /** The drawn leaves of the tree, one for each heart that it has. */
  const hearts = (page: Page) =>
    page.evaluate(() => {
      const el = document.querySelector<HTMLElement>("#hud .lw-tree")!;
      const r = el.getBoundingClientRect();
      const leaves = (name: string) =>
        el.querySelectorAll(`.lw-twig span > :nth-child(2)[data-sprite="${name}"]`).length;
      return el.hidden
        ? null
        : {
            full: leaves("leaf-full"),
            lost: leaves("leaf-gone"),
            text: el.textContent,
            inside:
              r.left >= 0 &&
              r.top >= 0 &&
              r.right <= innerWidth &&
              r.bottom <= innerHeight,
          };
    });

  /** The drawn tree is the same, joint by joint. */
  function expectSameTree(got: DebugFrame, want: DebugFrame) {
    expect(got.treeLook.visible).toBe(want.treeLook.visible);
    expect(Object.keys(got.treeLook.joints)).toEqual(
      Object.keys(want.treeLook.joints),
    );
    for (const [name, numbers] of Object.entries(want.treeLook.joints))
      numbers.forEach((v, i) =>
        expect(got.treeLook.joints[name][i], `${name} ${i}`).toBeCloseTo(v, 5),
      );
  }
  const FRESH = {
    health: 3,
    hearts: 3,
    phase: "fighting",
    ticksLeft: 0,
    reward: null,
    takenBy: null,
    rematchAvailable: false,
    gone: false,
    act: null,
  };
  const names = (f: DebugFrame) => f.sound.fired.map((x) => x.sound);
  /** Ticks between two sounds of one act. */
  const between = (f: DebugFrame, a: string, b: string) =>
    f.sound.fired.find((x) => x.sound === b)!.tick -
    f.sound.fired.find((x) => x.sound === a)!.tick;

  /** From the last hit to the empty place. taker walks into the light. */
  async function finish(
    page: Page,
    info: TestInfo,
    name: string,
    taker: 0 | 1,
  ): Promise<DebugFrame> {
    const down = await until(page, "the defeat", (f) => f.fight?.phase === "defeated");
    expect(down.party.pickaxe).toBe(false);
    // Away from the light, so that nobody takes the reward by accident.
    await drive(page, [
      [-3.4, -6],
      [-3.4, -8],
    ]);
    const landed = await until(
      page,
      "the reward",
      (f) => f.fight?.phase === "rewardReady",
    );
    await snap(page, info, `${name}-reward-landed`, (f) => f.fight?.phase === "rewardReady");
    await until(page, "the last sound of the defeat", (f) =>
      names(f).includes("tree-chuckle"),
    );
    // The tree rests and waits. It is still there and it does nothing else.
    const rest = await ticks(page, 120);
    expect(rest.fight).toMatchObject({
      phase: "rewardReady",
      takenBy: null,
      rematchAvailable: false,
      gone: false,
      act: "defeat",
    });
    expect(rest.treeLook.visible).toBe(true);
    expect(names(rest)).toEqual(DEFEAT);
    expect(between(rest, "tree-bonk", "reward-land")).toBe(145);
    expect(await hearts(page)).toBeNull();
    await shot(page, info, `${name}-rest`);

    const { x, z } = landed.fight!.reward!.position;
    // Round the front of the tree, then into the light.
    const go = (p: readonly [number, number]) =>
      drive(page, taker ? [null, p] : [p, null]);
    await go([-3.4, -5.4]);
    await go([0.4, -5.4]);
    await page.keyboard.down(KEYS[taker].right);
    const taken = await snap(page, info, `${name}-pickup`, (f) => f.party.pickaxe);
    await page.keyboard.up(KEYS[taker].right);
    expect(taken.fight).toMatchObject({
      phase: "rewardTaken",
      takenBy: taker + 1,
      rematchAvailable: true,
    });
    const p = taken.players[taker];
    expect(Math.hypot(p.x - x, p.z - z)).toBeLessThan(2);
    await snap(page, info, `${name}-after-pickup`, (f) =>
      f.sound.fired.some((x) => x.sound === "reward-take" && f.tick >= x.tick + 18),
    );
    await until(page, "the goodbye", (f) => f.fight?.act === "leave");
    await until(page, "the wave", (f) => names(f).includes("tree-bye"));
    const gone = await until(page, "the empty place", (f) => !!f.fight?.gone);
    expect(gone.treeLook.visible).toBe(false);
    const end = await until(page, "the last sound", (f) =>
      names(f).includes("tree-flower"),
    );
    // Every cue one time, in this order, and nothing after it.
    const quiet = await ticks(page, 90);
    expect(names(end)).toEqual([...DEFEAT, "reward-take", ...GOODBYE]);
    expect(names(quiet)).toEqual(names(end));
    expect(quiet.fight).toMatchObject({
      phase: "rewardTaken",
      takenBy: taker + 1,
      rematchAvailable: true,
    });
    expect(quiet.party.pickaxe).toBe(true);
    await expect(page.locator("#casting")).toBeHidden();
    // No invisible trunk stands where the tree was.
    const through = await drive(
      page,
      taker ? [null, [0, -7]] : [[0, -7], null],
      0.2,
    );
    expect(Math.hypot(through.players[taker].x, through.players[taker].z + 7)).toBeLessThan(0.3);
    await shot(page, info, `${name}-gone`);
    return quiet;
  }

  for (const [mode, shooter, taker] of [
    ["low", 0, 1],
    ["high", 1, 0],
  ] as const)
    test(`three team hits beat the tree, P${taker + 1} takes the pickaxe, Enter restores the start, ${mode} view`, async ({
      page,
    }, info) => {
      const idle = await open(page);
      expect(idle.fight).toBeNull();
      expect(await hearts(page)).toBeNull();
      await page.keyboard.press("KeyB");
      const start = await until(page, "the fight", (f) => !!f.fight);
      expect(start.fight).toEqual({ place: "drill", ...FRESH });
      await view(page, mode);
      expect(await hearts(page)).toEqual({ full: 3, lost: 0, text: "", inside: true });
      await pilot(page, shooter);

      await snap(
        page,
        info,
        `${mode}-stagger`,
        (f) => f.fight?.phase === "staggered" && f.fight.ticksLeft <= 58,
      );
      expect(await hearts(page)).toEqual({ full: 2, lost: 1, text: "", inside: true });
      await snap(
        page,
        info,
        `${mode}-mid-fight`,
        (f) =>
          f.fight?.health === 2 &&
          f.fight.phase === "fighting" &&
          f.casting!.caster.age > 50 &&
          f.casting!.caster.age < 100,
      );
      await until(page, "the second hit", (f) => f.fight?.hearts === 1);
      expect(await hearts(page)).toEqual({ full: 1, lost: 2, text: "", inside: true });

      await finish(page, info, mode, taker);
      const log = await fightLog(page);
      expect(log.healths).toEqual([3, 2, 1, 0]);
      expect(log.phases).toEqual([
        "fighting",
        "staggered",
        "fighting",
        "staggered",
        "fighting",
        "defeated",
        "rewardReady",
        "rewardTaken",
      ]);
      // The caster stood still in each stagger: one age, however many frames.
      expect(Object.values(log.agesInStagger).map((a) => a.length)).toEqual([1, 1]);

      await page.keyboard.press("Enter");
      const again = await until(page, "the reset", (f) => f.fight?.health === 3);
      expect(again.fight).toEqual({ place: "drill", ...FRESH });
      expect(again.party.pickaxe).toBe(false);
      expect(again.sound.fired).toEqual([]);
      expect(again.casting!.caster.castId).toBe(1);
      expect(again.casting!.counter!.score).toBe(0);
      expect(again.treeLook.visible).toBe(true);
      expect(await hearts(page)).toMatchObject({ full: 3, lost: 0 });
      // The second fight counts again from its first cast: nothing old is left.
      await view(page, mode);
      const hit = await until(page, "a hit after the reset", (f) => f.fight?.health === 2);
      expect(hit.casting!.counter!.score).toBe(1);
      await page.keyboard.press("KeyB");
      const free = await until(page, "free play", (f) => !f.fight);
      await until(page, "one more frame", (f) => f.tick > free.tick + 2);
      expectSameTree(await frame(page), idle);
      expect(errors.get(page)).toEqual([]);
    });

  test("in the meadow a throw wakes the tree, walking away calms it, and the same fight ends the same way", async ({
    page,
  }, info) => {
    const idle = await open(page);
    await view(page, "low");
    // Walking up to the tree does not start anything.
    await drive(page, [[-0.6, -1.9], [0.6, -1.9]]);
    await drive(page, [[-0.6, -5.4], [0.6, -5.4]]);
    const visit = await drive(page, MARKS);
    expect(visit.fight).toBeNull();
    expectSameTree(visit, idle);
    await page.keyboard.press("KeyF");
    const awake = await until(page, "the tree to wake", (f) => !!f.fight);
    expect(awake.fight).toMatchObject({ place: "meadow", health: 3 });
    // The heroes stay where they are, and so does the rest of the meadow.
    awake.players.forEach((p, i) => {
      expect(Math.abs(p.x - visit.players[i].x)).toBeLessThan(0.7);
      expect(Math.abs(p.z - visit.players[i].z)).toBeLessThan(0.7);
    });
    expect(awake.stones?.map((s) => s.hp)).toEqual([100, 100]);

    // Both walk away over the bridge.
    await drive(page, [[-0.6, -5.4], [0.6, -5.4]]);
    await drive(page, [[-0.6, 0], [0.6, 0]]);
    expect((await frame(page)).fight).not.toBeNull();
    await page.keyboard.down("KeyS");
    await page.keyboard.down("ArrowDown");
    await until(page, "the tree to calm down", (f) => !f.fight);
    await page.keyboard.up("KeyS");
    await page.keyboard.up("ArrowDown");
    expectSameTree(await ticks(page, 5), idle);

    await drive(page, [[-0.6, -1.9], [0.6, -1.9]]);
    await drive(page, [[-0.6, -5.4], [0.6, -5.4]]);
    await drive(page, MARKS);
    await page.keyboard.press("KeyL");
    await until(page, "the tree to wake again", (f) => !!f.fight);
    await pilot(page, 0);
    await finish(page, info, "meadow", 1);

    // The road is open, and the pickaxe comes along.
    await drive(page, [null, [7.4, -5.6]]);
    const road = await drive(page, [null, [7.4, -13]]);
    expect(road.route.zone).toBe("road");
    expect(road.party.pickaxe).toBe(true);
    // P2 took it, and it belongs to both heroes: each one can swing it.
    expect(road.room.holders).toEqual([1, 2]);
    await page.keyboard.press("KeyE");
    await until(page, "P1 to swing", (f) => f.room.swings[0].phase !== "idle");
    await page.keyboard.press("Enter");
    const home = await until(page, "the reset", (f) => !f.fight);
    expect(home.players.map((p) => [p.x, p.z])).toEqual([
      [-1, 0],
      [1, 0],
    ]);
    expect(home.party.pickaxe).toBe(false);
    expect(home.room.holders).toEqual([]);
    expect(home.sound.fired).toEqual([]);
    expectSameTree(await ticks(page, 5), idle);
    expect(errors.get(page)).toEqual([]);
  });

  test("the sweep drill, the stones and the tree drill still switch cleanly", async ({
    page,
  }) => {
    const idle = await open(page);
    await page.keyboard.press("KeyB");
    await until(page, "the fight", (f) => !!f.fight && f.stones === null);
    await page.keyboard.press("KeyT");
    const sweep = await until(page, "the sweep drill", (f) => !!f.training);
    expect(sweep.fight).toBeNull();
    expect(await hearts(page)).toBeNull();
    await page.keyboard.press("KeyF");
    expect((await ticks(page, 20)).fight).toBeNull();
    await page.keyboard.press("KeyT");
    const free = await until(page, "free play", (f) => !f.training);
    expect(free.fight).toBeNull();
    // A throw at a stone hits the stone and does not wake the tree.
    await page.keyboard.press("KeyF");
    const hit = await until(page, "a hit on the stone", (f) => f.stones![0].hp < 100);
    expect(hit.fight).toBeNull();
    expectSameTree(hit, idle);
    expect(errors.get(page)).toEqual([]);
  });

  test("simultaneous throws at a stone and the tree each have one target", async ({ page }) => {
    await open(page);
    await drive(page, [[-0.6, -1.9], null]);
    await drive(page, [[-0.6, -5.4], null]);
    const ages = await page.evaluate(() => new Promise<number[]>((resolve) => {
      for (const code of ["KeyF", "KeyL"]) {
        for (const type of ["keydown", "keyup"])
          window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
      }
      const observe = () => {
        const f: DebugFrame = JSON.parse(document.querySelector("canvas")!.dataset.frame!);
        if (f.casting?.counter) resolve(f.casting.counter.age);
        else requestAnimationFrame(observe);
      };
      observe();
    }));
    expect(ages[0]).toBeGreaterThan(0);
    expect(ages[1]).toBe(0);
    const hit = await until(page, "P2 hits only the right stone", f => f.stones?.[1].hp === 75);
    expect(hit.stones?.[0].hp).toBe(100);
    expect(errors.get(page)).toEqual([]);
  });

  test("no sound engine before a key, sound after it, and M is quiet and remembered", async ({
    page,
  }) => {
    await open(page);
    await ticks(page, 30);
    expect(await contexts(page)).toBe(0);
    await page.keyboard.press("KeyB");
    await until(page, "the sound files", (f) => f.sound.ready);
    // The files alone make no sound engine. The next key does.
    expect(await contexts(page)).toBe(0);
    await page.keyboard.press("KeyV");
    await until(page, "the sound engine", (f) => f.sound.state === "running");
    expect(await contexts(page)).toBe(1);
    await expect(page.locator("#sound")).toHaveText("Sound is on · M");
    await page.keyboard.press("KeyM");
    await until(page, "mute", (f) => f.sound.muted);
    await expect(page.locator("#sound")).toHaveText("Sound is off · M");

    await page.reload();
    const back = await until(page, "the game again", (f) => f.tick > 5);
    expect(back.sound.muted).toBe(true);
    await page.keyboard.press("KeyB");
    await until(page, "the sound files", (f) => f.sound.ready);
    await page.keyboard.press("KeyV");
    await ticks(page, 30);
    expect(await contexts(page)).toBe(0);
    await page.keyboard.press("KeyM");
    await until(page, "the sound engine", (f) => f.sound.state === "running");
    expect((await frame(page)).sound.muted).toBe(false);
    expect(errors.get(page)).toEqual([]);
  });
}

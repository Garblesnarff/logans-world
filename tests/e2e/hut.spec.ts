/**
 * Home (issue #82) in the built game: the party starts at the hut, walks in and
 * out, gets well on the warm rug, and the lane joins the hut to the meadow.
 *
 * Run like the other suites, see arena.spec.ts. The tests use /?debug=frame:
 * the frame record without the words of a developer. Waits count simulation
 * ticks or watch simulation state. No test measures wall-clock time. After each
 * test there is no error in the page and there was no word on the screen.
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

interface Home {
  active: boolean;
  zone: ("lane" | "yard" | "door" | "hut" | null)[];
  inside: boolean;
  pips: number[];
  healHold: number[];
  healed: number[];
  knockouts: number[];
  night: number;
  moths: number;
  look: {
    view: "inside" | "outside";
    door: "open" | "closed";
    heals: ({ tick: number } | null)[];
    drawn: boolean;
    nubby: boolean;
  };
}
interface DebugFrame {
  tick: number;
  mode: "free" | "low" | "high";
  players: { slot: number; x: number; z: number; dodgeTicks: number }[];
  heads: [number, number, number][];
  clips: [string | null, number][];
  training: object | null;
  fight: object | null;
  casting?: { sinceImpact: number; outcomes: string[] };
  hud: { hearts: number[]; beats: { kind: string; tick: number }[] };
  route: { ready: boolean; gate: string; zone: string; night: number; heights: number[]; moodApplied: number };
  room: { ready: boolean };
  environment: { reducedMotion: boolean };
  home: Home | null;
}
/** What the page itself saw on every drawn frame. */
interface Log {
  tick: number;
  players: [number, number][];
  reach: number;
  night: number;
  home: Home;
  hearts: number[];
  shown: number[];
  text: string;
}

/** Digits, a plus and nothing else. */
const NO_WORDS = /^[\d+\s]*$/;
const WIDE = { width: 1120, height: 630 },
  TALL = { width: 390, height: 844 };
/** HOME in apps/web/src/home.ts: the doorstep, and the lane from the meadow. */
const STEP = { x: 24, z: -2 };
const START = [[23, 1.4], [25, 1.4]];
const LANE = [[8.7, 3], [13.4, 4.2], [19, 8.2], [22.6, 7.6], [24, 4.4]] as const;
/** The hold on the rug, as the hut kit has it. */
const HOLD = 90;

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
      throw new Error("could not start hut test server");
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
  });


  const errors = new WeakMap<Page, string[]>();
  const frame = (page: Page) =>
    page.evaluate(
      () => JSON.parse(document.querySelector("canvas")!.dataset.frame!),
    ) as Promise<DebugFrame>;
  const words = (page: Page) => page.evaluate(() => document.body.innerText);
  /** The full hearts of each hero, from the pictures on the screen. */
  const hearts = (page: Page) =>
    page.evaluate(() =>
      [...document.querySelectorAll("#hud .lw-hero")].map(
        (n) => n.querySelectorAll('.lw-hearts [data-sprite="heart-full"]').length,
      ),
    );

  async function open(page: Page, { meadow = false, hard = false, size = WIDE, full = false } = {}) {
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
    await page.goto(`${baseUrl}/?debug=frame${full ? "" : "&buffer=90"}${meadow ? "&start=meadow" : ""}${hard ? "&spell=hard" : ""}`);
    const f = await until(
      page,
      "the game to load",
      (f) =>
        f.route.ready && f.room.ready && !!f.home?.look.nubby && f.clips.every(([name]) => name),
    );
    await watch(page);
    return f as DebugFrame & { home: Home };
  }

  async function until(
    page: Page,
    what: string,
    test: (f: DebugFrame & { home: Home }) => boolean,
  ): Promise<DebugFrame & { home: Home }> {
    const deadline = Date.now() + 150_000;
    let last: (DebugFrame & { home: Home }) | null = null;
    while (Date.now() < deadline) {
      const raw = await page.evaluate(
        () => document.querySelector("canvas")?.dataset.frame,
      );
      last = raw ? JSON.parse(raw) : null;
      if (last && test(last)) return last;
      await page.waitForTimeout(40);
    }
    throw new Error(`timed out waiting for ${what}: ${JSON.stringify(last)}`);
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
        const f = JSON.parse(canvas.dataset.frame!) as DebugFrame & { home: Home };
        w.log.push({
          tick: f.tick,
          players: f.players.map((p) => [p.x, p.z]),
          reach: Math.max(...f.heads.flatMap(([x, y]) => [Math.abs(x), Math.abs(y)])),
          night: f.route.moodApplied,
          home: f.home,
          hearts: f.hud.hearts,
          shown: [...document.querySelectorAll("#hud .lw-hero")].map(
            (n) => n.querySelectorAll('.lw-hearts [data-sprite="heart-full"]').length,
          ),
          text: document.body.innerText,
        });
      }).observe(canvas, { attributes: true, attributeFilter: ["data-frame"] });
    });
  }
  const log = (page: Page) =>
    page.evaluate(() => (window as unknown as { log: Log[] }).log);

  /** Nothing went wrong, no word came, the heroes were always in the picture and the HUD was true. */
  async function finish(page: Page) {
    const all = await log(page);
    expect(all.length).toBeGreaterThan(5);
    for (const f of all) {
      expect(f.text).toMatch(NO_WORDS);
      expect(f.reach).toBeLessThanOrEqual(0.881);
      expect(f.shown).toEqual(f.hearts);
    }
    expect(errors.get(page)).toEqual([]);
    return all;
  }

  const KEYS = [
    { left: "KeyA", right: "KeyD", up: "KeyW", down: "KeyS" },
    { left: "ArrowLeft", right: "ArrowRight", up: "ArrowUp", down: "ArrowDown" },
  ] as const;

  /** Drives both players at once to their goals, on each drawn frame. null leaves a player alone. */
  async function drive(page: Page, goals: Goals, near = 0.3) {
    return page.evaluate(({ goals, near, keys }) => new Promise<DebugFrame & { home: Home }>((resolve, reject) => {
      const canvas = document.querySelector("canvas")!;
      let held = new Set<string>(),
        turns = 0;
      const send = (type: string, code: string) =>
        window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
      const observer = new MutationObserver(() => {
        const f = JSON.parse(canvas.dataset.frame!) as DebugFrame & { home: Home };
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
  /** Both heroes, side by side. */
  const both = (x: number, z: number, apart = 0.4) => [
    [x - apart, z],
    [x + apart, z],
  ] as const;
  const local = (x: number, z: number, apart?: number) => both(STEP.x + x, STEP.z + z, apart);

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
  /** The part of the canvas that lets the page behind it shine through. */
  const holes = (page: Page) =>
    page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          const canvas = document.querySelector("canvas")!;
          const observer = new MutationObserver(() => {
            observer.disconnect();
            const copy = Object.assign(document.createElement("canvas"), { width: canvas.width, height: canvas.height }),
              g = copy.getContext("2d")!;
            g.drawImage(canvas, 0, 0);
            const { data } = g.getImageData(0, 0, copy.width, copy.height);
            let open = 0;
            for (let i = 3; i < data.length; i += 4) if (data[i] < 255) open++;
            resolve(open);
          });
          observer.observe(canvas, { attributes: true, attributeFilter: ["data-frame"] });
        }),
    );
  const places = (f: DebugFrame) => f.players.map((p) => [p.x, p.z]);
  /** The values in the order in which they came, each run one time. */
  const runs = <V,>(list: V[]) =>
    list.filter((v, i) => !i || JSON.stringify(v) !== JSON.stringify(list[i - 1]));

  /** From the meadow over the lane to the door. */
  const toHut = async (page: Page) => {
    await drive(page, both(6.2, 2.9));
    for (const [x, z] of LANE) await drive(page, both(x, z));
    return drive(page, local(0, 2.4));
  };

  test("the game starts outside the hut, at night, and Enter brings the party back there", async ({
    page,
  }, info) => {
    const f = await open(page);
    expect(places(f)).toEqual(START);
    expect(f.home).toMatchObject({
      active: true,
      zone: ["yard", "yard"],
      inside: false,
      pips: [3, 3],
      night: 1,
      moths: 400,
      look: { view: "outside", drawn: true },
    });
    expect(f.route).toMatchObject({ zone: "yard", night: 0, moodApplied: 1, heights: [0, 0] });
    expect(await hearts(page)).toEqual([2, 2]);
    for (const mode of ["low", "high"] as const) {
      await view(page, mode);
      await ticks(page, 3);
      await shot(page, info, `start-${mode}`);
    }
    await drive(page, local(3, 4.6));
    await page.keyboard.press("Enter");
    const again = await until(page, "the start", (f) => f.players[0].x === START[0][0]);
    expect(places(again)).toEqual(START);
    await finish(page);
  });

  for (const mode of ["low", "high"] as const)
    test(`both heroes walk in and out again, the roof goes and comes, walls and beds hold, ${mode} view`, async ({
      page,
    }, info) => {
      await open(page);
      await view(page, mode);
      // The wall beside the door is a wall.
      await drive(page, local(2.6, 2.2));
      await page.keyboard.down("KeyW");
      await page.keyboard.down("ArrowUp");
      let f = await ticks(page, 60);
      await page.keyboard.up("KeyW");
      await page.keyboard.up("ArrowUp");
      for (const p of f.players) expect(p.z - STEP.z).toBeCloseTo(0.9 + 0.42, 6);
      expect(f.home).toMatchObject({ zone: ["yard", "yard"], inside: false });

      await drive(page, local(0, 2));
      f = await drive(page, local(0, -2.4));
      expect(f.home).toMatchObject({ zone: ["hut", "hut"], inside: true, night: 1 });
      f = await until(page, "the roof to be off", (g) => g.tick > f.tick + 60);
      expect(f.home.look).toMatchObject({ view: "inside", door: "open", drawn: true });
      expect(f.home.moths).toBe(400);
      await shot(page, info, `inside-${mode}`);
      // Hero 1 leans on the bed, hero 2 on the basket of Nubby.
      await drive(page, [[STEP.x - 1, STEP.z - 4.9], null]);
      await page.keyboard.down("KeyA");
      await page.keyboard.down("ArrowRight");
      f = await ticks(page, 60);
      await page.keyboard.up("KeyA");
      await page.keyboard.up("ArrowRight");
      expect(f.players[0].x - STEP.x).toBeCloseTo(-2.72 + 0.6 + 0.42, 6);
      expect(Math.hypot(f.players[1].x - STEP.x - 2.6, f.players[1].z - STEP.z + 2.55)).toBeGreaterThan(1.27);

      await drive(page, local(0, -2.4));
      f = await drive(page, local(0, 4.6));
      expect(f.home).toMatchObject({ zone: ["yard", "yard"], inside: false });
      const all = await finish(page);
      expect(runs(all.map((l) => l.home.look.view))).toEqual(["outside", "inside", "outside"]);
      expect(runs(all.map((l) => l.home.look.door)).slice(-3)).toEqual(["closed", "open", "closed"]);
      // One place: no jump anywhere on the way.
      all.slice(1).forEach((l, n) =>
        l.players.forEach(([x, z], i) => {
          const [ox, oz] = all[n].players[i];
          expect(Math.hypot(x - ox, z - oz)).toBeLessThan(0.3 * Math.max(1, l.tick - all[n].tick));
        }),
      );
    });

  /** Hero 1 throws at the tree and stands still, until the tree hit somebody this often. */
  async function getHurt(page: Page, done: (f: DebugFrame & { home: Home }) => boolean) {
    await drive(page, [[-0.6, -1.9], [0.6, -1.9]]);
    await drive(page, [[-0.6, -5.2], [0.6, -5.2]]);
    await page.keyboard.press("KeyF");
    await until(page, "the tree to wake", (f) => !!f.fight);
    return until(page, "a hurt hero", done);
  }

  test("a hero whom the tree hurt gets well on the warm rug, and the HUD shows full hearts", async ({
    page,
  }, info) => {
    // Full size: the see-through check below counts pixels,
    // and at 90px it can miss a small hole (PR #149 review).
    await open(page, { meadow: true, full: true });
    await view(page, "low");
    let f = await getHurt(page, (f) => f.home.pips.some((p) => p < 3));
    const who = f.home.pips.findIndex((p) => p < 3);
    // Away from the tree, before it strikes again.
    await drive(page, both(0, -5.2));
    await drive(page, both(0, 0));
    await toHut(page);
    f = await until(page, "the tree to calm down", (f) => !f.fight);
    const pips = f.home.pips;
    expect(pips[who]).toBeLessThan(3);
    expect((await hearts(page))[who]).toBe(1);
    await drive(page, local(0, -3));
    // A step on the rug and off again heals nothing.
    await drive(page, local(0, -4.8, 0.62));
    f = await until(page, "the warmth", (f) => f.home.healHold[who] > 5);
    expect(f.home.look.heals[who]!.tick).toBeGreaterThan(0);
    await drive(page, local(0, -2.6, 0.62));
    f = await ticks(page, HOLD);
    expect(f.home).toMatchObject({ pips, healHold: [0, 0], healed: [0, 0] });
    expect(f.home.look.heals[who]!.tick).toBeLessThan(0);
    // Now the hero stays.
    await drive(page, local(0, -4.8, 0.62));
    await until(page, "half of the hold", (f) => f.home.healHold[who] > HOLD / 2 || f.home.healed[who] > 0);
    await shot(page, info, "warm");
    f = await until(page, "a hero who is well", (f) => f.home.healed[who] === 1);
    expect(f.home.pips[who]).toBe(3);
    await shot(page, info, "healed");
    // The hut faded in on the way here, and it is solid now.
    expect(await holes(page)).toBe(0);
    const all = await finish(page);
    const well = all.findIndex((l) => l.home.healed[who] === 1);
    expect(all[well].shown[who]).toBe(2);
    expect(all[well - 1].shown[who]).toBe(1);
    // The hearts come with the heart of the picture: after the hold, on the cue of the kit.
    const cue = all[well].home.look.heals[who]!.tick + HOLD - 1;
    expect(all[well].tick).toBeGreaterThanOrEqual(cue);
    expect(all[well - 1].tick).toBeLessThan(cue);
  });

  test("a hero who is knocked out in the meadow wakes up on the rug, and gets well there", async ({
    page,
  }, info) => {
    // In the game a spell leaves the last pip. This one takes it.
    await open(page, { meadow: true, hard: true });
    await view(page, "high");
    let f = await getHurt(page, (f) => f.home.knockouts.some((n) => n > 0));
    const who = f.home.knockouts.findIndex((n) => n > 0);
    expect(f.home.zone[who]).toBe("hut");
    expect(f.home.zone[1 - who]).toBeNull();
    expect(f.players[1 - who].z).toBeCloseTo(-5.2, 0);
    await shot(page, info, "knocked-out");
    f = await until(page, "the hero to be well", (f) => f.home.healed[who] === 1);
    expect(f.home.pips[who]).toBe(3);
    expect(f.home.inside).toBe(true);
    await page.keyboard.press("Enter");
    f = await until(page, "the start", (f) => !f.home.knockouts[who]);
    expect(f.home).toMatchObject({ inside: false, pips: [3, 3], look: { view: "outside", door: "closed", heals: [null, null] } });
    const all = await finish(page);
    // Three hits: 3, 2, 1, then home with 1 and well with 3.
    expect(runs(all.map((l) => l.home.pips[who])).slice(0, 4)).toEqual([3, 2, 1, 3]);
    // Night falls in steps, also when the hero jumps home. Enter is a new start.
    all.slice(1).forEach((l, n) =>
      l.tick > all[n].tick && expect(Math.abs(l.night - all[n].night)).toBeLessThanOrEqual(
        0.0201 * Math.max(1, l.tick - all[n].tick),
      ),
    );
  });

  test("the walk from the hut to the tree and down the stairs, from night to day to night, and Enter goes home", async ({
    page,
  }, info) => {
    await open(page);
    await view(page, "low");
    await drive(page, both(24, 4.4));
    await drive(page, both(22.6, 7.6));
    let f = await drive(page, both(19, 8.2));
    expect(f.home.zone).toEqual(["lane", "lane"]);
    f = await drive(page, both(14.6, 5.1));
    expect(f.home.night).toBeGreaterThan(0.1);
    expect(f.home.night).toBeLessThan(0.9);
    await shot(page, info, "blend-low");
    await view(page, "high");
    await ticks(page, 3);
    await shot(page, info, "blend-high");
    await view(page, "low");
    f = await drive(page, both(6.2, 2.9));
    expect(f.route).toMatchObject({ zone: "meadow", night: 0, moodApplied: 0 });
    await drive(page, both(0, 2.6)); // round the fallen stone
    f = await drive(page, both(0, 0));
    expect(f.home).toMatchObject({ zone: [null, null], night: 0, moths: 0, look: { drawn: false } });
    await drive(page, both(0, -1.9));
    f = await drive(page, both(0, -5.4));
    expect(f.route.heights).toEqual([1.5, 1.5]);
    await drive(page, both(7.4, -5.6));
    f = await drive(page, both(7.4, -26.7));
    expect(f.route).toMatchObject({ zone: "terrace", night: 1 });
    await until(page, "the gate to open", (f) => f.route.gate === "open");
    f = await drive(page, both(7.4, -38));
    expect(f.route.zone).toBe("stairs");
    const all = await finish(page);
    // Day and night follow the way. The light never jumps.
    all.slice(1).forEach((l, n) =>
      expect(Math.abs(l.night - all[n].night)).toBeLessThanOrEqual((0.02 + Number.EPSILON) * Math.max(1, l.tick - all[n].tick)),
    );
    expect(Math.min(...all.map((l) => l.night))).toBe(0);
    await page.keyboard.press("Enter");
    f = await until(page, "home", (f) => f.home.night === 1);
    expect(places(f)).toEqual(START);
    expect(f.home).toMatchObject({ zone: ["yard", "yard"], pips: [3, 3], healed: [0, 0], look: { drawn: true, view: "outside" } });
    expect(f.route).toMatchObject({ gate: "dormant", night: 0 });
    await finish(page);
  });

  test("two spells leave one pip and nobody is knocked out, and Enter gives full hearts", async ({ page }) => {
    await open(page, { meadow: true });
    let f = await getHurt(page, (f) => f.home.pips.some((p) => p === 1));
    const who = f.home.pips.indexOf(1);
    // The next cast hits the same hero, who stands still, and the fight goes on.
    const shaken = f.hud.beats.filter((b) => b.kind === `hero-${who + 1}`).length;
    f = await until(
      page,
      "a third spell",
      (f) => f.hud.beats.filter((b) => b.kind === `hero-${who + 1}`).length > shaken,
    );
    expect(f.home).toMatchObject({ knockouts: [0, 0], zone: [null, null] });
    expect(f.home.pips[who]).toBe(1);
    expect((await hearts(page))[who]).toBe(1);
    expect(f.fight).not.toBeNull();
    await page.keyboard.press("Enter");
    f = await until(page, "the reset", (f) => !f.fight);
    expect(f.home).toMatchObject({ pips: [3, 3], healHold: [0, 0], knockouts: [0, 0] });
    expect(await hearts(page)).toEqual([2, 2]);
    await finish(page);
  });

  test("the drills hide the hut and close the lane, and free play brings both back", async ({ page }, info) => {
    await open(page);
    for (const [key, on] of [
      ["KeyB", (f: DebugFrame) => !!f.fight],
      ["KeyT", (f: DebugFrame) => !!f.training],
    ] as const) {
      await page.keyboard.press(key);
      let f = await until(page, "the drill", on);
      expect(f.home).toMatchObject({ active: false, night: 0, moths: 0, look: { drawn: false } });
      expect(f.route).toMatchObject({ zone: "meadow", moodApplied: 0 });
      if (key === "KeyT") {
        // The lane is not there: the old edge of the meadow holds.
        await page.keyboard.down("ArrowRight");
        f = await until(page, "P2 at the edge", (f) => f.players[1].x > 8.69 || !!f.fight);
        f = await ticks(page, 20);
        await page.keyboard.up("ArrowRight");
        expect(f.players[1].x).toBe(8.7);
      }
      await shot(page, info, `drill-${key}`);
      await page.keyboard.press(key);
      f = await until(page, "free play", (f) => f.home.active);
      expect(places(f)).toEqual(START);
      expect(f.home).toMatchObject({ night: 1, moths: 400, pips: [3, 3], look: { drawn: true } });
    }
    await finish(page);
  });

  test("a tall window with reduced motion has fewer moths, and both heroes stay in the picture", async ({
    page,
  }, info) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    let f = await open(page, { size: TALL });
    // The hut kit gets the same setting. Its moths then fly slowly and sit for longer.
    expect(f.environment.reducedMotion).toBe(true);
    expect(f.home.moths).toBe(160);
    for (const mode of ["low", "high"] as const) {
      await view(page, mode);
      await drive(page, local(0, 2.4));
      await ticks(page, 3);
      await shot(page, info, `tall-start-${mode}`);
      await drive(page, local(0, -3));
      f = await drive(page, local(0, -4.6, 0.62));
      f = await ticks(page, 60);
      expect(f.home).toMatchObject({ zone: ["hut", "hut"], moths: 160 });
      await shot(page, info, `tall-inside-${mode}`);
      await drive(page, local(0, -3));
    }
    await page.setViewportSize(WIDE);
    f = await until(page, "all the moths", (f) => f.home.moths === 400);
    await finish(page);
  });

  test("without the files of the hut the party starts in the meadow", async ({ page }) => {
    await page.route(/hut-[^/]*\.glb$/, (route) => route.abort());
    await page.setViewportSize(WIDE);
    await page.goto(`${baseUrl}/?debug=frame`);
    const f = await until(page, "the meadow", (f) => f.route.ready && f.tick > 5);
    expect(f.home).toBeNull();
    expect(places(f)).toEqual([[-1, 0], [1, 0]]);
    expect(f.hud.hearts).toEqual([2, 2]);
    expect(await words(page)).toMatch(NO_WORDS);
  });
}

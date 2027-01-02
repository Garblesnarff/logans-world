/**
 * The picture of Nubby with the real kit, without a screen: his rules do not
 * wait for his model, and the two pictures of him read each file once.
 */
import { afterAll, describe, expect, spyOn, test } from "bun:test";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { SharedLoader } from "./src/nubbyKit";
import { nubbyPlay, type NubbyInput } from "./src/nubbyPlay";
import { nubbyView } from "./src/nubbyView";
import { createRoute } from "./src/route";

// Bun cannot fetch a file as a browser does, so the files come from the disk.
const read = spyOn(GLTFLoader.prototype, "loadAsync").mockImplementation(async function (this: GLTFLoader, url) {
  return this.parseAsync(await Bun.file(Bun.fileURLToPath(url)).arrayBuffer(), "");
});
afterAll(() => read.mockRestore());

const INPUT: NubbyInput = {
  open: true,
  passable: true,
  alone: null,
  crossing: false,
  swings: [0, 1].map(() => ({ age: -1, at: null })),
  enemies: [],
  warnings: [],
};
const renderer = { compileAsync: async () => {} } as unknown as T.WebGLRenderer,
  camera = new T.PerspectiveCamera();

/** The heroes walk to and fro in the meadow. The model is there from tick `loads` on. */
async function walk(loads: number, ticks = 700) {
  const route = createRoute(),
    play = nubbyPlay(route, { settle: (_, p) => p, version: () => 0 }),
    view = nubbyView(new T.Scene(), play, route, false),
    heroes = (tick: number) =>
      ([1, 2] as const).map((slot) => ({ slot, x: 6 * Math.sin(tick / 90) + slot, z: 2, dodgeTicks: 0 }));
  play.reset({ beside: heroes(0) });
  for (let tick = 1; tick <= ticks; tick++) {
    if (tick === loads) await view.load(renderer, camera);
    view.step(tick, heroes(tick), INPUT);
  }
  // A drawn frame ends the flight of the coins that a hero took.
  view.draw(camera, ticks + 60, true, 1);
  return { play, view };
}

describe("the picture of Nubby", () => {
  test("what he does is the same when his model comes at once, late or never", async () => {
    const soon = await walk(1),
      late = await walk(600),
      never = await walk(Infinity);
    expect(soon.play.debug().coinsOnFloor).toBeGreaterThan(0);
    expect(late.play.state).toEqual(soon.play.state);
    expect(never.play.state).toEqual(soon.play.state);
    // The coins that he dropped before are drawn too.
    expect(soon.view.debug().coinsDrawn).toBe(soon.play.debug().coinsOnFloor);
    expect(late.view.debug().coinsDrawn).toBe(soon.play.debug().coinsOnFloor);
    expect(never.view.ready).toBe(false);
    const last = await walk(700);
    expect(last.view.debug().coinsDrawn).toBe(soon.play.debug().coinsOnFloor);
  });

  test("two models read each file once, and the end of one leaves the other whole", async () => {
    read.mockClear();
    const url = (name: string) => new URL(`../../assets/models/nubby/${name}.glb#once`, import.meta.url).href,
      meshes = (o: T.Object3D) => {
        const all: T.Mesh[] = [];
        o.traverse((n) => n instanceof T.Mesh && all.push(n));
        return all;
      };
    const [a, b] = await Promise.all([1, 2].map(() => new SharedLoader().loadAsync(url("nubby"))));
    expect(read).toHaveBeenCalledTimes(1);
    const [one, two] = [a, b].map((g) => meshes(g.scene));
    expect(one.length).toBeGreaterThan(3);
    one.forEach((m, i) => {
      expect(m.geometry).not.toBe(two[i].geometry);
      expect(m.material).not.toBe(two[i].material);
    });
    expect(a.animations).toBe(b.animations);
  });
});

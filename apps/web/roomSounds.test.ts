import { describe, expect, test } from "bun:test";
import kitSounds from "../../assets/audio/first-sounds/sounds.json";
import type { MiningEvent } from "../../packages/simulation/src/mining";
import { STEP, roomSounds } from "./src/roomSounds";
import { createRoute } from "./src/route";

const WALK = 4 / 60;
/** Two heroes walk along x 0 of the room. z in the space of the room. */
function walkers(z: number) {
  const route = createRoute();
  route.setRoom(true);
  const quiet = roomSounds(route),
    at = [z, z];
  let tick = 0;
  function step(moves: readonly [number, number] = [0, 0], { there = true, dodge = 0, mined = [] as MiningEvent[], hit = [] as string[] } = {}) {
    const old = at.map((z, i) => route.fromRoom({ x: i - 0.5, z }));
    moves.forEach((m, i) => (at[i] += m));
    quiet.step(
      ++tick,
      old,
      at.map((z, i) => ({ ...route.fromRoom({ x: i - 0.5, z }), dodgeTicks: dodge })),
      there,
      mined,
      hit,
    );
  }
  return { quiet, step, acts: () => quiet.moments.map((m) => m.act) };
}
const struck = (swingId: string, hitPropId: string | null) =>
  ({ type: "swingStruck", slot: 1, swingId, hitPropId }) as unknown as MiningEvent;

describe("the quiet sounds of the room", () => {
  test("the way down: three notes one time, and the tone as long as somebody is in the room", () => {
    const w = walkers(1);
    for (let i = 0; i < 10; i++) w.step([-WALK, 0]);
    expect(w.acts()).toEqual([]);
    for (let i = 0; i < 8; i++) w.step([-WALK, 0]);
    expect(w.acts()).toEqual(["arrive", "room", "step-1"]);
    const tone = w.quiet.moments[1].id;
    for (let i = 0; i < 12; i++) w.step([WALK, 0]);
    expect(w.quiet.moments.at(-1)).toMatchObject({ act: null, stop: tone });
    // The second time there are no notes, and the tone has a new number: the kit plays no number twice.
    for (let i = 0; i < 12; i++) w.step([-WALK, 0]);
    const tones = w.quiet.moments.filter((m) => m.act === "room").map((m) => m.id);
    expect(new Set(tones).size).toBe(2);
    expect(w.acts().filter((a) => a === "arrive")).toHaveLength(1);
  });

  test("one step for each foot of the walk clip, and none for a hero who stands, dodges or jumps", () => {
    const w = walkers(-2),
      n = 59;
    w.step();
    for (let i = 0; i < n; i++) w.step([-WALK, -WALK]);
    const count = (act: string) => w.acts().filter((a) => a === act).length;
    expect(count("step-1")).toBe(Math.ceil((n * WALK) / STEP[0]));
    expect(count("step-2")).toBe(Math.ceil((n * WALK) / STEP[1]));
    const before = w.quiet.moments.length;
    for (let i = 0; i < 30; i++) w.step();
    for (let i = 0; i < 6; i++) w.step([WALK * 2, WALK * 2], { dodge: 5 });
    w.step([2, 2]);
    expect(w.quiet.moments).toHaveLength(before);
  });

  test("a swing that hits nothing is a miss, and a hit on a cube or on the slime is none", () => {
    const w = walkers(-2);
    w.step([0, 0], { mined: [struck("a", "ore-1"), struck("b", null), struck("c", null)], hit: ["c"] });
    expect(w.quiet.moments.filter((m) => m.act === "miss").map((m) => m.id)).toEqual(["miss-b"]);
  });

  test("a party that begins in the room, or is not there, gets no notes, and the kit knows every act", () => {
    const w = walkers(-2);
    w.step([0, 0], { there: false });
    expect(w.acts()).toEqual([]);
    w.step();
    expect(w.acts()).toEqual(["room"]);
    w.quiet.reset();
    expect(w.acts()).toEqual([]);
    for (const act of ["room", "arrive", "step-1", "step-2", "miss"]) expect(kitSounds.acts).toHaveProperty(act);
  });
});

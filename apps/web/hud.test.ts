import { describe, expect, test } from "bun:test";
import { treeFight } from "../../packages/content/src/index";
import type { CounterEvent, Player } from "@logans-world/simulation";
import { hidden } from "./src/hud";
import {
  healthOf,
  hintOf,
  hudOf,
  nothingLearned,
  treeOf,
  type Facts,
  type HeroFacts,
  type Lesson,
} from "./src/hudState";
import { Controls } from "./src/input";
import { treeDuel } from "./src/treeDuel";

const hero = (change: Partial<HeroFacts> = {}): HeroFacts => ({
  pips: null,
  pad: false,
  padWaits: false,
  danger: false,
  canThrow: false,
  canWake: false,
  canDig: false,
  rear: false,
  canHit: false,
  needsFriend: false,
  ...change,
});
const facts = (
  one: Partial<HeroFacts> = {},
  change: Partial<Facts> = {},
  two: Partial<HeroFacts> = {},
): Facts => ({
  heroes: [hero(one), hero(two)],
  tree: null,
  fight: null,
  gold: 0,
  silver: 0,
  pickaxe: false,
  card: null,
  ...change,
});
/** Both heroes know these things. */
const knows = (...lessons: Lesson[]) => {
  const l = nothingLearned();
  for (const lesson of lessons) l.forEach((s) => s.add(lesson));
  return l;
};

describe("health", () => {
  test("three pips are full, one or two are hurt, none is out", () => {
    expect([null, 3, 2, 1, 0].map(healthOf)).toEqual(["full", "full", "hurt", "hurt", "out"]);
  });
  test("each hero shows their own health, and a hero who is out gets no prompt", () => {
    const { heroes } = hudOf(facts({ pips: 0 }, {}, { pips: 2 }), nothingLearned());
    expect(heroes).toEqual([
      { health: "out", pickaxe: false, input: "keys", hint: null },
      { health: "hurt", pickaxe: false, input: "keys", hint: "move" },
    ]);
  });
});

describe("the tree", () => {
  const far: Player[] = [
    { slot: 1, x: -8, z: -9, dodgeTicks: 0 },
    { slot: 2, x: -8, z: -9, dodgeTicks: 0 },
  ];
  const event = (type: CounterEvent["type"], castId: number) =>
    ({
      type,
      castId,
      shooter: 1,
      partner: 2,
      origin: { x: 0, z: 0 },
      frozenFacing: { x: 0, z: 0 },
      ...(type === "counterMiss" && { reason: "not_distracted" }),
    }) as CounterEvent;

  test("nothing without a fight", () => expect(treeOf(null)).toBeNull());
  test("a miss takes no leaf; a hit takes one when the ball arrives", () => {
    const duel = treeDuel();
    duel.step(1, far, [event("counterMiss", 1)]);
    const whole = { health: 3, maxHealth: 3, phase: "fight" } as const;
    expect(treeOf(duel)).toEqual(whole);
    duel.step(2, far, [event("counterSuccess", 1)], () => 10);
    expect(duel.fight.phase).toBe("staggered");
    expect(treeOf(duel)).toEqual(whole); // the ball is in the air
    for (let t = 3; t < 12; t++) duel.step(t, far, []);
    expect(treeOf(duel)).toEqual(whole);
    duel.step(12, far, []);
    expect(treeOf(duel)).toEqual({ health: 2, maxHealth: 3, phase: "stagger" });
  });
  test("it is beaten when the last ball arrives, and the picture goes away", () => {
    const duel = treeDuel();
    let t = 0;
    for (let cast = 1; cast <= treeFight.maxHealth; cast++) {
      duel.step(++t, far, [event("counterSuccess", cast)], () => 10);
      if (cast < treeFight.maxHealth)
        for (let i = 0; i < treeFight.staggerTicks; i++) duel.step(++t, far, []);
    }
    expect(treeOf(duel)).toMatchObject({ health: 1, phase: "fight" });
    for (let i = 0; i < 10; i++) duel.step(++t, far, []);
    expect(treeOf(duel)).toEqual({ health: 0, maxHealth: 3, phase: "beaten" });
    for (let i = 0; i < 60; i++) duel.step(++t, far, []);
    expect(treeOf(duel)).toBeNull();
  });
});

describe("prompts", () => {
  const first = (f: Facts, ...known: Lesson[]) => hintOf(f, 0, knows(...known));

  test("each prompt goes away when the hero has done it", () => {
    const cases: [Lesson, string, Facts][] = [
      ["join", "join", facts({ padWaits: true })],
      ["dodge", "dodge", facts({ danger: true })],
      ["throw", "throw", facts({ canThrow: true })],
      ["wake", "throw", facts({ canWake: true })],
      ["swing", "swing", facts({ canDig: true })],
      ["behind", "behind", facts({}, { fight: "circle" })],
      ["behind", "behind", facts({}, { fight: "open" })],
      ["shoot", "throw", facts({ canHit: true }, { fight: "open" })],
      ["friend", "friend", facts({ rear: true }, { fight: "open" })],
    ];
    expect(first(facts())).toBe("move");
    expect(first(facts(), "move")).toBeNull();
    for (const [lesson, hint, f] of cases) {
      expect(first(f, "move") as string).toBe(hint);
      expect(first(f, "move", lesson)).toBeNull();
    }
  });
  test("one hero's lesson is not the other's", () => {
    const learned = nothingLearned();
    learned[1].add("move");
    const { heroes } = hudOf(facts(), learned);
    expect(heroes.map((h) => h!.hint)).toEqual(["move", null]);
  });
  test("the most important picture wins", () => {
    const all = { canThrow: true, canWake: true, canDig: true };
    expect(first(facts({ ...all, padWaits: true, danger: true }))).toBe("join");
    expect(first(facts({ ...all, danger: true }))).toBe("move");
    expect(first(facts({ ...all, danger: true }), "move")).toBe("dodge");
    expect(first(facts(all), "move")).toBe("swing");
    expect(first(facts(all), "move", "swing")).toBe("throw");
    // Who can throw at a stone and knows it still learns to wake the tree.
    expect(first(facts(all), "move", "swing", "throw")).toBe("throw");
    expect(first(facts(all), "move", "swing", "throw", "wake")).toBeNull();
  });
  test("in the fight the one in front waits while the friend is behind the tree", () => {
    const f = facts({}, { fight: "open" }, { rear: true });
    expect(hudOf(f, knows("move")).heroes.map((h) => h!.hint)).toEqual([null, "friend"]);
  });
  test("the light calls both heroes until one takes the pickaxe", () => {
    expect(first(facts({}, { fight: "reward" }), "move")).toBe("walk");
    expect(first(facts({}, { card: "reward" }), "move")).toBeNull();
  });
});

test("gold, silver, card, pickaxe and the device of each player pass through", () => {
  const hud = hudOf(
    facts({}, { gold: 45, silver: 50, pickaxe: true, card: "below" }, { pad: true }),
    knows("move"),
  );
  expect(hud).toEqual({
    heroes: [
      { health: "full", pickaxe: true, input: "keys", hint: null },
      { health: "full", pickaxe: true, input: "pad", hint: null },
    ],
    tree: null,
    gold: 45,
    silver: 50,
    card: "below",
  });
});

test("a waiting gamepad shows the player that it would become", () => {
  const controls = new Controls();
  const pad = (index: number, change = {}) =>
    ({ index, connected: true, mapping: "standard", ...change }) as Gamepad;
  expect(controls.waiting([])).toEqual([false, false]);
  expect(controls.waiting([null, pad(1)])).toEqual([false, true]);
  expect(controls.waiting([pad(0), pad(1)])).toEqual([true, true]);
  expect(controls.waiting([pad(0, { mapping: "" })])).toEqual([false, false]);
  controls.pads = [null, 0];
  expect(controls.waiting([pad(0)])).toEqual([false, false]);
  expect(controls.waiting([pad(0), pad(1)])).toEqual([true, false]);
  controls.pads = [1, 0];
  expect(controls.waiting([pad(0), pad(1), pad(2)])).toEqual([false, false]);
});

test("the part of a thing that a picture hides", () => {
  const thing = [10, 10, 20, 30];
  expect(hidden(thing, [0, 0, 10, 40])).toBe(0);
  expect(hidden(thing, [0, 0, 15, 40])).toBe(0.5);
  expect(hidden(thing, [0, 0, 99, 99])).toBe(1);
});

describe("the secret slime", () => {
  test("silver has its own count beside the gold", () => {
    expect(hudOf(facts({}, { gold: 10, silver: 50 }), nothingLearned())).toMatchObject({
      gold: 10,
      silver: 50,
    });
  });
  test("a hero alone at the slime sees the friend picture on their own side, each time", () => {
    const all = knows("move", "dodge", "throw", "wake", "friend", "swing");
    expect(hintOf(facts({ needsFriend: true, canThrow: true }), 0, all)).toBe("friend");
    expect(hintOf(facts({ needsFriend: true }), 1, all)).toBeNull();
    expect(hintOf(facts({ needsFriend: true, danger: true }), 0, knows("move"))).toBe("dodge");
  });
});

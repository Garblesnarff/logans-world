import { describe, expect, test } from "bun:test";
import { treeFight } from "../../packages/content/src/index";
import {
  casterConfig,
  counterConfig,
  createSession,
  type CounterEvent,
  type Player,
} from "@logans-world/simulation";
import facts from "../../assets/models/tree-defeat/defeat.json";
import sounds from "../../assets/audio/first-sounds/sounds.json";
import shot from "./src/shot.json";
import { constrain, height, tree } from "./src/arena";
import { createRoute } from "./src/route";
import { treeDuel } from "./src/treeDuel";
import { leftTree, treeRound, wakesTree } from "./src/treeRound";

const reward = { x: treeFight.rewardXMetres, z: treeFight.rewardZMetres };
const at = (a: { x: number; z: number }, b = a): Player[] => [
  { slot: 1, ...a, dodgeTicks: 0 },
  { slot: 2, ...b, dodgeTicks: 0 },
];
const far = at({ x: -8, z: -9 });
const spot = { x: 0, z: 0 };
const event = (type: CounterEvent["type"], castId: number): CounterEvent =>
  ({
    type,
    castId,
    shooter: 1,
    partner: 2,
    origin: spot,
    frozenFacing: spot,
    ...(type === "counterMiss" && { reason: "not_distracted" }),
    ...(type === "shotStart" && { ticksUntilRelease: 12 }),
  }) as CounterEvent;
const hit = (castId: number) => event("counterSuccess", castId);

/** Three hits, each after the stagger of the one before. Ends at the defeat. */
function beaten(flight = 10) {
  const duel = treeDuel();
  let tick = 0;
  for (let cast = 1; cast <= treeFight.maxHealth; cast++) {
    duel.step(++tick, far, [hit(cast)], () => flight);
    if (cast < treeFight.maxHealth)
      for (let i = 0; i < treeFight.staggerTicks; i++) duel.step(++tick, far, []);
  }
  return { duel, tick };
}

describe("raw counter events in, tree state out", () => {
  test("only a counterSuccess hurts the tree", () => {
    const duel = treeDuel();
    duel.step(1, far, [event("shotStart", 1), event("counterMiss", 1)]);
    expect(duel.fight.health).toBe(treeFight.maxHealth);
    expect(duel.canCast).toBe(true);
    duel.step(2, far, [event("shotStart", 1), hit(1)]);
    expect(duel.fight.health).toBe(treeFight.maxHealth - 1);
    expect(duel.fight.consumedShotIds).toEqual(["cast-1"]);
    expect(duel.canCast).toBe(false);
  });

  test("one cast counts one time, and a hit in the stagger does not count", () => {
    const duel = treeDuel();
    duel.step(1, far, [hit(1), hit(1), hit(2)]);
    for (let t = 2; t < 2 + treeFight.staggerTicks; t++) duel.step(t, far, [hit(1)]);
    expect(duel.canCast).toBe(true);
    duel.step(200, far, [hit(1), hit(2)]);
    expect(duel.fight.health).toBe(treeFight.maxHealth - 1);
  });

  test("the heart breaks when the ball arrives, not when it leaves", () => {
    const duel = treeDuel();
    duel.step(1, far, [hit(1)], () => 9);
    for (let t = 2; t < 10; t++) {
      duel.step(t, far, []);
      expect(duel.hearts.full).toBe(3);
    }
    duel.step(10, far, []);
    expect(duel.hearts).toMatchObject({ full: 2, of: 3, since: 0 });
  });
});

describe("defeat, reward and goodbye", () => {
  test("three hits defeat the tree one time, with one moment", () => {
    const { duel, tick } = beaten();
    expect(duel.over).toBe(true);
    expect(duel.canCast).toBe(false);
    expect(duel.fight.phase).toBe("defeated");
    duel.step(tick + 1, far, [hit(9)]);
    expect(duel.moments).toEqual([
      { act: "defeat", id: "defeat-cast-3", tick: tick + 10 },
    ]);
  });

  for (const slot of [1, 2])
    test(`P${slot} takes the pickaxe, then the tree says goodbye and leaves`, () => {
      const { duel, tick } = beaten();
      let t = tick;
      while (duel.fight.phase === "defeated") duel.step(++t, far, []);
      expect(duel.fight.phase).toBe("rewardReady");
      // Nobody takes it: the tree waits for them.
      for (let i = 0; i < 500; i++) duel.step(++t, far, []);
      expect([duel.pickaxe, duel.gone, duel.moments.length]).toEqual([false, false, 1]);
      const there = slot === 1 ? at(reward, far[1]) : at(far[0], reward);
      duel.step(++t, there, []);
      expect(duel.fight.reward?.takenBy).toBe(slot as 1 | 2);
      expect(duel.fight.rematchAvailable).toBe(true);
      expect(duel.pickaxe).toBe(true);
      const { taken, leaveTick } = duel.story;
      expect(taken).toEqual({ tick: t, slot, ...reward });
      // After the pickup picture, on the first pose of the rest loop.
      expect(leaveTick! - t).toBeGreaterThanOrEqual(facts.reward.pickup.ticks);
      expect(
        (leaveTick! - duel.story.defeatTick! - facts.acts.defeat.ticks) %
          facts.clips.Rest.ticks,
      ).toBe(0);
      duel.step(leaveTick! + facts.acts.leave.cues.gone - 1, there, []);
      expect(duel.gone).toBe(false);
      duel.step(leaveTick! + facts.acts.leave.cues.gone, there, []);
      expect(duel.gone).toBe(true);
      expect(duel.quiet).toBe(false);
      duel.step(leaveTick! + facts.acts.leave.ticks, there, []);
      expect(duel.quiet).toBe(true);
      expect(duel.moments.map((m) => m.act)).toEqual(["defeat", "pickup", "leave"]);
    });

  test("both on the reward: the lower slot takes it, in any order of players", () => {
    for (const order of [at(reward), at(reward).reverse()]) {
      const { duel, tick } = beaten();
      let t = tick;
      while (!duel.pickaxe) duel.step(++t, order, []);
      expect(duel.fight.reward?.takenBy).toBe(1);
    }
  });

  test("the data puts the reward near the tree, on open ground, after it lands", () => {
    expect(Math.hypot(reward.x - tree.x, reward.z - tree.z)).toBeLessThan(3);
    expect(constrain(reward.x, reward.z, reward.x, reward.z)).toEqual(reward);
    expect(height(reward.z)).toBe(height(tree.z));
    // The longest ball, then the flight of the reward. It is never taken in the air.
    const longest = Math.ceil(
      (60 * (counterConfig.maxShooterRangeMetres + 0.5)) / shot.metresPerSecond,
    );
    expect(treeFight.defeatedTicks).toBeGreaterThanOrEqual(
      longest + facts.acts.defeat.cues.rewardLanded,
    );
  });

  test("the sounds use the same ticks as the pictures", () => {
    const cue = (act: "defeat" | "leave", name: string) =>
      sounds.acts[act].cues.find(([, s]) => s === name)![0];
    const { defeat, leave } = facts.acts;
    expect(cue("defeat", "tree-bonk")).toBe(defeat.cues.defeatHit);
    expect(cue("defeat", "tree-choo")).toBe(defeat.cues.rewardOut);
    expect(cue("defeat", "reward-land")).toBe(defeat.cues.rewardLanded);
    expect(cue("leave", "tree-bye")).toBe(leave.cues.wave);
  });
});

/** Plays one real round: both circle, P2 comes back behind the tree, P1 throws. */
function play(game: ReturnType<typeof treeRound>, until: () => boolean, limit = 3000) {
  const { players } = createSession();
  let n = 0;
  for (; n < limit && !until(); n++) {
    const age = game.frame.caster.age + 1;
    const near = age >= casterConfig.windupTicks + casterConfig.releaseTicks ? 0 : age;
    players.forEach((p, i) => {
      p.x = i ? 2 : -2;
      p.z = tree.z + 1.6 - Math.min(64, near) / 15;
      if (i && near > 70) p.z = Math.min(tree.z + 1.6, p.z + (near - 70) / 15);
    });
    game.step(players, [!!game.frame.counter?.eligible[0]]);
  }
  return n;
}

describe("the whole round", () => {
  test("the tree does not aim or cast for exactly the stagger", () => {
    const game = treeRound();
    play(game, () => game.duel.fight.phase === "staggered");
    const { castId, age } = game.frame.caster;
    const still = play(game, () => game.frame.caster.age !== age);
    expect(still).toBe(treeFight.staggerTicks + 1);
    expect(game.frame.caster).toMatchObject({ castId, age: age + 1 });
    expect(game.duel.fight.phase).toBe("fighting");
  });

  test("three real counter shots defeat the tree, and it never casts again", () => {
    const game = treeRound();
    play(game, () => game.duel.over);
    expect(game.duel.fight.consumedShotIds).toEqual(["cast-1", "cast-2", "cast-3"]);
    expect(game.frame.counter?.score).toBe(3);
    const caster = game.frame.caster;
    play(game, () => false, 600);
    expect(game.frame.caster).toBe(caster);
    expect(game.frame.bolt).toBeUndefined();
  });

  test("a new round accepts cast 1 again: caster, counter and duel start together", () => {
    const first = treeRound();
    play(first, () => first.duel.fight.health < 3);
    const again = treeRound();
    expect(again.duel.fight.health).toBe(3);
    expect(again.duel.moments).toEqual([]);
    play(again, () => again.duel.fight.health < 3);
    expect(again.duel.fight.health).toBe(2);
    expect(again.duel.fight.consumedShotIds).toEqual(["cast-1"]);
    // The rule itself: an old duel rejects the first cast of a new caster.
    first.duel.step(999, far, []);
    first.duel.step(1000, far, [hit(1)]);
    expect(first.duel.fight.health).toBe(2);
  });

  test("the same input gives the same round, and nothing is rounded", () => {
    const run = () => {
      const game = treeRound();
      play(game, () => game.duel.over);
      return JSON.stringify([game.frame, game.duel.fight, game.duel.story]);
    };
    expect(run()).toBe(run());
    const place = { x: reward.x + 1 / 3, z: reward.z - 1 / 7 };
    const { duel, tick } = beaten();
    for (let t = tick; !duel.pickaxe; ) duel.step(++t, at(place), []);
    expect(duel.story.taken).toMatchObject(place);
  });
});

describe("in the meadow", () => {
  test("a throw wakes the tree from the terrace and not from the stones", () => {
    expect(wakesTree({ x: 0, z: -4.9 })).toBe(true);
    expect(wakesTree({ x: -2.25, z: -1.9 })).toBe(false);
    expect(wakesTree({ x: 0, z: 0 })).toBe(false);
  });
  test("the tree calms down only when both players are far away", () => {
    const near = { x: 1, z: -5 },
      away = { x: 0, z: 4 };
    expect(leftTree([near, away])).toBe(false);
    expect(leftTree([away, near])).toBe(false);
    expect(leftTree([away, away])).toBe(true);
  });
  test("heroes walk over the place of the tree after it is gone, on the same floor", () => {
    const route = createRoute(),
      from = { x: 0, z: -5.8 },
      to = { x: 0, z: tree.z };
    expect(route.constrain(from, to, true, false)).not.toEqual(to);
    route.setTree(false);
    expect(route.constrain(from, to, true, false)).toEqual(to);
    expect(route.zone(to)).toBe("meadow");
    expect(route.height(to)).toBe(height(tree.z));
    route.setTree(true);
    expect(route.constrain(from, to, true, false)).not.toEqual(to);
  });
});

/**
 * What the picture HUD shows, from the state of the game. Pure: no rendering,
 * no browser, no clock. The game writes down facts, and this file picks the
 * pictures.
 *
 * A picture prompt teaches one thing, a lesson. It stays until this hero has
 * done the thing one time. Enter, B and T start a new session with new lessons.
 */
import type {
  HeroHealth,
  Hint,
  HudState,
  TreeState,
} from "../../../assets/ui/hud/hud.js";
import type { TreeDuel } from "./treeDuel";

export type Lesson =
  | "move"
  | "dodge"
  /** Throw at a stone or a pillar. */
  | "throw"
  /** Throw at the sleeping tree. It has its own lesson, or nobody finds the fight. */
  | "wake"
  /** The throw of the team in the fight, at the right moment. */
  | "shoot"
  | "behind"
  | "friend"
  | "swing"
  | "join";
export type Learned = readonly [Set<Lesson>, Set<Lesson>];
export const nothingLearned = (): Learned => [new Set(), new Set()];

export interface HeroFacts {
  /** Health, 3 to 0. Null where a hero has none: in the tree drill, and in a world without the hut. */
  pips: number | null;
  /** This player uses a gamepad. */
  pad: boolean;
  /** A connected gamepad would become this player with its bottom button. */
  padWaits: boolean;
  /** Something comes down on this hero now. */
  danger: boolean;
  /** A throw from here reaches a stone or a pillar. */
  canThrow: boolean;
  /** A throw from here wakes the tree. */
  canWake: boolean;
  /** Gold or a pillar is in front of a hero who can dig. */
  canDig: boolean;
  /** In the fight: behind the tree. */
  rear: boolean;
  /** In the fight: a throw now hits the tree. */
  canHit: boolean;
  /** This hero hits the secret slime alone. Its red side needs a friend. */
  needsFriend: boolean;
  /** The leader stands at a portal and waits for this hero. */
  awaited: boolean;
}
export interface Facts {
  heroes: readonly [HeroFacts, HeroFacts];
  tree: TreeState | null;
  /** Null when there is no fight, or when nobody can do anything in it now. */
  fight: null | "circle" | "open" | "reward";
  gold: number;
  /** The silver of the party, from the secret slime. */
  silver: number;
  /** The party has the golden pickaxe, and it works here. */
  pickaxe: boolean;
  card: "reward" | "below" | null;
}

/** What the screen shows: the pictures of the kit, and the silver. */
export type Shown = Required<HudState> & { silver: number };

/** Three pips and two hearts: the last heart stays until the hero is out. */
export function healthOf(pips: number | null): HeroHealth {
  return pips === null || pips >= 3 ? "full" : pips > 0 ? "hurt" : "out";
}

/** The tree changes on the screen when the ball arrives, not when it leaves the hand. */
export function treeOf(
  duel: Pick<TreeDuel, "hearts" | "fight" | "story"> | null,
): TreeState | null {
  if (!duel?.hearts.shown) return null;
  const { full, of } = duel.hearts,
    { now, defeatTick } = duel.story;
  return {
    health: full,
    maxHealth: of,
    phase:
      defeatTick !== null && now >= defeatTick
        ? "beaten"
        : duel.fight.phase === "staggered" && full === duel.fight.health
          ? "stagger"
          : "fight",
  };
}

/** The most important picture for hero i, or none. */
export function hintOf(facts: Facts, i: 0 | 1, learned: Learned): Hint | null {
  const hero = facts.heroes[i],
    friend = facts.heroes[1 - i],
    open = (lesson: Lesson) => !learned[i].has(lesson);
  if (hero.pips === 0) return null;
  if (hero.padWaits && open("join")) return "join";
  if (open("move")) return "move";
  if (hero.danger && open("dodge")) return "dodge";
  if (facts.fight === "reward") return "walk";
  if (facts.fight) {
    if (facts.fight === "open") {
      if (hero.rear) return open("friend") ? "friend" : null;
      if (hero.canHit) return open("shoot") ? "throw" : null;
      if (friend.rear) return null;
    }
    // To run round the tree breaks its aim, and the way ends behind it.
    return open("behind") ? "behind" : null;
  }
  // Not a lesson: it comes each time that a hero tries it alone.
  if (hero.needsFriend) return "slime";
  // The same: both must stand on the mat, each time.
  if (hero.awaited) return "walk";
  if (hero.canDig && open("swing")) return "swing";
  if ((hero.canThrow && open("throw")) || (hero.canWake && open("wake")))
    return "throw";
  return null;
}

export function hudOf(facts: Facts, learned: Learned): Shown {
  const hero = (i: 0 | 1) => ({
    health: healthOf(facts.heroes[i].pips),
    // The party shares it: each hero can swing.
    pickaxe: facts.pickaxe,
    input: facts.heroes[i].pad ? ("pad" as const) : ("keys" as const),
    hint: hintOf(facts, i, learned),
  });
  return {
    heroes: [hero(0), hero(1)],
    tree: facts.tree,
    gold: facts.gold,
    silver: facts.silver,
    card: facts.card,
  };
}

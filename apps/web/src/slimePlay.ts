/**
 * The bridge between the heroes and the rules of the secret slime. Places,
 * thrown balls and pickaxe swings go in. The slime, the silver of the party and
 * the ticks at which pictures and sounds start come out. No rendering, no browser.
 *
 * The rules are in packages/simulation/src/slime.ts: the slime watches one hero,
 * and only the other hero can hit its red side.
 */
import { slime } from "../../../packages/content/src";
import type { Player, Slot } from "@logans-world/simulation";
import type { MiningEvent } from "../../../packages/simulation/src/mining";
import {
  createSlime,
  stepSlime,
  type SlimeAllyStrike,
  type SlimeEvent,
  type SlimePhase,
  type SlimeState,
} from "../../../packages/simulation/src/slime";
import { pushOut } from "./pushOut";
import { THROW_RANGE, throwing } from "./throws";

type Point = { x: number; z: number };

/**
 * A PROPOSAL. Logan said "a hidden green area" and nothing about where it is.
 * The meadow is a test arena, and his map will replace it. Everything about the
 * place is in this one record. Move it here and the slime, its hops, the bushes
 * and the wake follow.
 */
export const HIDEOUT = {
  /** In the grass on the left, away from the road, the tree and the stones. */
  position: { x: -6.2, z: 3.1 },
  /** The way it peeks out: to the locked cameras. */
  yaw: Math.PI,
  /**
   * Where the body may be. The meadow is walkable to x -8.7 and z 5.7. The rest
   * is room for a hero, so the slime never presses one against the edge.
   */
  bounds: { minX: -7.9, maxX: -4.4, minZ: 1.2, maxZ: 5.4 },
  /** Metres. The balance record of the slime owns it. */
  wakeRadius: slime.wakeRadiusMetres,
  /** A hero who is farther from the slime than this is not there to help. Metres. */
  company: 6,
};
export type Hideout = typeof HIDEOUT;

/** Half the body of a hero, as in arena.ts. */
const HERO = 0.3;
/** The friend picture stays this long after the hit, or until the friend comes. */
const FRIEND_TICKS = 240;
/**
 * A PROPOSAL. The rules say needsFriend when the blow of a lone hero lands on
 * the red side. The slime turns so fast that this almost never happens: one
 * time in 300 minutes of wild play. So the picture also comes with this
 * safe hit of a lone hero, and with each one after it.
 */
const LONE_HITS = 3;
/** A ball can hit the slime in these phases. */
const AWAKE: readonly SlimePhase[] = ["idle", "hopWindup", "hopAir", "hopLand", "safeHit"];

/** One thing for the sound kit. stop: the earlier sound that this one ends. */
export type SlimeMoment = {
  act: "Wake" | "Hop" | "SafeHit" | "RedHit";
  id: string;
  tick: number;
  stop?: string;
};
export type SlimeHit = {
  kind: "safe" | "needsFriend" | "red";
  slot: Slot;
  tick: number;
  /** Degrees between the face and the place of the hit. */
  angle: number;
  /** Nubby did it. Then the slot says nothing. */
  ally: boolean;
};

export function slimePlay(floor: (p: Point) => number, place: Hideout = HIDEOUT) {
  const config = {
    ...slime,
    spawnXMetres: place.position.x,
    spawnZMetres: place.position.z,
    wakeRadiusMetres: place.wakeRadius,
  };
  const asleep = (): SlimeState => ({
    ...createSlime(config),
    yaw: place.yaw,
    facing: { x: -Math.sin(place.yaw), z: -Math.cos(place.yaw) },
  });
  let state = asleep(),
    events: readonly SlimeEvent[] = [],
    lastHit: SlimeHit | null = null,
    hop: string | undefined;
  const friend: (number | null)[] = [null, null];
  /** Safe hits of each hero since a friend was near. */
  const alone = [0, 0];
  let near = [false, false],
    now = 0;
  const moments: SlimeMoment[] = [];
  /** The middle of the slime. A ball flies to the place that it has at the release. */
  const middle = { x: 0, y: 0, z: 0 };
  const centre = () =>
    Object.assign(middle, {
      x: state.x,
      y: floor(state) + state.y + config.bodyHeightMetres / 2,
      z: state.z,
    });
  centre();
  const throws = throwing([middle], floor);
  const awake = () => AWAKE.includes(state.phase);
  const from = (p: Point) => Math.hypot(p.x - state.x, p.z - state.z);

  return {
    place,
    config,
    middle: middle as Readonly<typeof middle>,
    shots: throws.shots,
    moments: moments as readonly SlimeMoment[],
    get state() {
      return state;
    },
    /** What the rules said on this tick. */
    get events() {
      return events;
    },
    get lastHit() {
      return lastHit;
    },
    /** A throw from here goes to the slime, if nothing else is nearer than other metres. */
    inReach: (p: Point, other = Infinity) =>
      awake() && from(p) <= THROW_RANGE && from(p) < other,
    /** It is out of the ground, and a hit counts. */
    get awake() {
      return awake();
    },
    /** This hero tries it alone, and only a friend can hit the red side. */
    needsFriend: (i: number) =>
      friend[i] !== null &&
      now - friend[i]! < FRIEND_TICKS &&
      !near[1 - i] &&
      !state.redHitBy,
    near: (i: number) => near[i],
    reset() {
      state = asleep();
      events = [];
      lastHit = null;
      hop = undefined;
      friend.fill(null);
      alone.fill(0);
      near = [false, false];
      now = 0;
      moments.length = 0;
      throws.reset();
      centre();
    },
    /** Keeps a hero out of the body. While it hides, a hero walks over the stone. */
    keepOut(old: Point, p: Point): Point {
      if (state.phase === "hidden" || !state.bodyRadius) return { x: p.x, z: p.z };
      return pushOut(old, p, [{ centre: state, radius: state.bodyRadius + HERO }]);
    },
    /**
     * mined: the raw events of the mining rules on this tick, for the swings.
     * allies: the punches of Nubby. They are never red, and he is not the friend.
     */
    step(
      tick: number,
      players: readonly Player[],
      inputs: readonly { shoot: boolean; dodging: boolean }[],
      mined: readonly MiningEvent[] = [],
      allies: readonly SlimeAllyStrike[] = [],
    ) {
      now = tick;
      const landed = throws.step(
        tick,
        players,
        inputs.map((h) => h.shoot),
        inputs.map((h) => h.dodging),
        awake,
      );
      near = players.map((p) => from(p) <= place.company);
      const result = stepSlime(
        state,
        // The game always has two heroes. Who stands far away is not in this meeting.
        players.filter((_, i) => near[i]),
        [...landed, ...mined, ...allies],
        place.bounds,
        config,
      );
      state = result.state;
      events = result.events;
      centre();
      const say = (act: SlimeMoment["act"], stop?: string) => {
        const id = `slime-${act}-${tick}`;
        moments.push({ act, id, tick, ...(stop ? { stop } : {}) });
        return id;
      };
      for (const e of events) {
        if (e.type === "woke") say("Wake");
        else if (e.type === "phase") {
          if (e.phase === "hopWindup") hop = say("Hop");
          else if (e.phase === "idle") hop = undefined;
        } else if (e.type === "safeHit" || e.type === "needsFriend" || e.type === "redHit") {
          const kind =
            e.type === "redHit" ? "red" : e.type === "safeHit" ? "safe" : "needsFriend";
          const ally = allies.some((a) => a.segment.attackId === e.hitId);
          lastHit = { kind, slot: e.slot, tick, angle: e.angleFromFaceDeg, ally };
          const i = e.slot - 1;
          if (kind === "safe" && !ally) alone[i] = near[1 - i] ? 0 : alone[i] + 1;
          if (!ally && (kind === "needsFriend" || alone[i] >= LONE_HITS)) friend[i] = tick;
          if (kind !== "needsFriend") {
            // A hit in the middle of a hop ends the hop, and its landing makes no sound.
            say(kind === "red" ? "RedHit" : "SafeHit", hop);
            hop = undefined;
          }
        }
      }
    },
  };
}
export type SlimePlay = ReturnType<typeof slimePlay>;

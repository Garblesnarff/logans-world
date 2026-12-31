/**
 * The bridge between the heroes and the journey rules: who stands on which
 * portal goes in, and what the portals show and where the party goes comes out.
 * No rendering, no browser, no clock.
 *
 * The rules are in packages/simulation/src/journey.ts, their numbers are in
 * packages/content/data/journey.json. The hearts stay with homePlay.ts for now.
 */
import { journey as data } from "../../../packages/content/src/index";
import {
  createJourney,
  getJourneyLeader,
  isPortalAwake,
  stepJourney,
  type JourneyConfig,
  type JourneyTickInput,
} from "../../../packages/simulation/src/journey";
import type { Slot } from "@logans-world/simulation";
import type { PortalState } from "../../../assets/environments/first-room/first-room";
import { BOSSES, farAt, fromFar, toFar, type Boss } from "./far";
import { layout } from "./roomFloor";
import type { Route, Zone } from "./route";

type Point = { x: number; z: number };
type Two<V> = readonly [V, V];
const { list, cues } = layout.portals;
/** The kit names the pictures, the journey names the bosses. */
const JOURNEY_BOSS: Record<Boss, string> = { tree: "tree", dragon: "mars", ice: "ice" };
const portalOf = (b: Boss) => "portal-" + JOURNEY_BOSS[b];
const backOf = (b: Boss) => portalOf(b) + "-back";
const specOf = (b: Boss) => {
  const spec = data.portals.find((p) => p.id === portalOf(b));
  if (!spec) throw new Error("The journey has no portal " + portalOf(b));
  return spec;
};
/** The place of the journey behind each portal. */
export const PLACE_OF = Object.fromEntries(
  BOSSES.map((b) => [b, specOf(b).toPlace]),
) as Record<Boss, string>;
/**
 * A PROPOSAL. The data has portals to the dungeons, and only a walking link back.
 * The party comes back the way it went: the same rule, leader and hold time. So
 * the bridge gives the rules three more portals.
 */
export const CONFIG: JourneyConfig = {
  ...data,
  portals: [
    ...data.portals,
    ...BOSSES.map((b) => ({
      id: backOf(b),
      fromPlace: PLACE_OF[b],
      toPlace: data.portalRoomPlace,
      requires: "always" as const,
    })),
  ],
};
/** The way on foot, from home to the portals. The party is where its first hero is. */
const WAY = [data.homePlace, "road", "stairs", data.portalRoomPlace];
const ON_WAY: Record<Exclude<Zone, "far">, number> = {
  hut: 0,
  door: 0,
  yard: 0,
  lane: 1,
  meadow: 1,
  road: 1,
  terrace: 2,
  stairs: 2,
  landing: 2,
  room: 3,
};
/** The portals wake one after the other. Ticks between two of them. */
const WAKE_GAP = 20;
/** ?debug&beaten reports one boss after the other. Ticks between two of them. */
const REPORT_GAP = 60;
/** Ticks that a hero walks into the portal, up to the cue that hides them. */
const WALK_IN = 22;

export interface Party {
  /** Which heroes a player has moved in this session. */
  played: Two<boolean>;
  /** Who holds the golden pickaxe. */
  pickaxe: Slot | null;
  /** The far sides are there to be shown. Until then all portals sleep. */
  ready: boolean;
}
/** The portal whose mat is under this place, by its id in the journey. */
export function spotAt(route: Route, p: Point): string | null {
  const zone = route.zone(p);
  if (zone === "room") {
    const l = route.toRoom(p),
      at = list.find(({ mat }) => Math.hypot(l.x - mat.x, l.z - mat.z) <= mat.r);
    return at ? portalOf(at.id) : null;
  }
  const b = zone === "far" ? farAt(p) : null;
  if (!b) return null;
  const l = toFar(b, p),
    { mat } = layout.arrival;
  return Math.hypot(l.x - mat.x, l.z - mat.z) <= mat.r ? backOf(b) : null;
}

/** One hero plays alone when only one has moved. Before anybody moves, that is hero 1. */
export function session(played: Two<boolean>): { count: 1 | 2; alone: Slot | null } {
  if (played[0] && played[1]) return { count: 2, alone: null };
  return { count: 1, alone: played[1] ? 2 : 1 };
}
/**
 * What the rules need to know on one tick.
 *
 * A WORKAROUND for issue #150: with one hero in the session the rules still ask
 * for the leader that they computed, so a lone hero 2 without the pickaxe never
 * gets through. The bridge reports the lone hero at the slot of that leader.
 * apps/web/journey.test.ts says when the rules no longer need it.
 */
export function journeyInput(
  spots: Two<string | null>,
  { played, pickaxe }: Pick<Party, "played" | "pickaxe">,
  turnLeader: Slot,
): JourneyTickInput {
  const { count, alone } = session(played);
  if (!alone)
    return { sessionHeroCount: count, pickaxeHolder: pickaxe, standingOn: { 1: spots[0], 2: spots[1] } };
  const leader = getJourneyLeader({ pickaxeHolder: pickaxe, turnLeader }, CONFIG);
  return {
    sessionHeroCount: count,
    pickaxeHolder: pickaxe,
    standingOn: { [leader]: spots[alone - 1] },
  };
}

/** The party walks into a portal. The rules have already changed the place. */
interface Crossing {
  boss: Boss;
  /** Away from the room, or back to it. */
  out: boolean;
  age: number;
  from: Point[];
  into: Point;
  /** The hero who goes in first. */
  first: number;
  /** Nobody plays the other hero. They wait where they are, and then come along. */
  alone: boolean;
}
/** What the picture shows. */
export interface Portals {
  /** 0 or 1: the hero who decides. */
  leader: 0 | 1;
  room: Record<Boss, PortalState>;
  /** The portal on the far side. */
  back: PortalState;
  /** The marks on the secret door. */
  marks: Record<Boss, boolean>;
  doorOpen: boolean;
}
export type JourneyMoment = { act: "arrive"; id: string; tick: number };
export interface Moved {
  /** Where each hero is now, and the way that they look. Null: as before. */
  at: { x: number; z: number; look: number | null }[];
  /** The heroes are in another place at once: the picture must not fly there. */
  jump: boolean;
}

export function journeyPlay(route: Route, report: readonly string[] = []) {
  let state = createJourney(CONFIG),
    crossing: Crossing | null = null,
    /** They have just come out of a portal. It waits until the leader steps off its mat. */
    fresh = false,
    /** The tick on which the portals began to wake. */
    woke: number | null = null,
    queue = [...report],
    lastReport = -Infinity,
    here: Two<string | null> = [null, null],
    alone: Slot | null = 1;
  const moments: JourneyMoment[] = [];
  const leader = () => ((alone ?? state.leader) - 1) as 0 | 1;
  const beaten = (b: Boss) => state.beatenBossesForever.includes(JOURNEY_BOSS[b]);

  const placeIn = (b: Boss, out: boolean, l: Point) => (out ? fromFar(b, l) : route.fromRoom(l));
  /** One tick of the walk through a portal. */
  function cross(tick: number): Moved {
    const c = crossing!,
      p = list.find((x) => x.id === c.boss)!;
    c.age++;
    if (c.age >= cues.enter.white) {
      const spots = c.out ? layout.arrival.from.map(([x, z]) => ({ x, z })) : p.stand;
      crossing = null;
      fresh = true;
      moments.push({ act: "arrive", id: "arrive-" + tick, tick });
      const look = c.out ? 0 : p.yaw + route.place.yaw;
      return { at: spots.map((l) => ({ ...placeIn(c.boss, c.out, l), look })), jump: true };
    }
    return {
      at: c.from.map((from, i) => {
        if (c.alone && i !== c.first) return { ...from, look: null };
        const end = i === c.first ? cues.enter.first : cues.enter.second,
          k = Math.max(0, Math.min(1, (c.age - end + WALK_IN) / WALK_IN));
        return {
          x: from.x + (c.into.x - from.x) * k,
          z: from.z + (c.into.z - from.z) * k,
          look: Math.atan2(c.into.x - from.x, c.into.z - from.z),
        };
      }),
      jump: false,
    };
  }

  return {
    moments: moments as readonly JourneyMoment[],
    get state() {
      return state;
    },
    /** The heroes walk by themselves now. The keys do nothing. */
    get crossing() {
      return crossing !== null;
    },
    get leader() {
      return leader();
    },
    /** This hero is in the portal, so nobody sees them. */
    gone: (i: number) =>
      !!crossing &&
      !(crossing.alone && i !== crossing.first) &&
      crossing.age >= (i === crossing.first ? cues.enter.first : cues.enter.second),
    /** The leader stands at a portal and waits for this hero. */
    awaited: (i: number) =>
      !crossing && !alone && i !== leader() && !!state.chosenPortalId && here[i] !== state.chosenPortalId,
    portals(): Portals {
      const show = (b: Boss): PortalState =>
        crossing?.out && crossing.boss === b
          ? "entering"
          : woke !== null && state.chosenPortalId === portalOf(b)
            ? "chosen"
            : beaten(b)
              ? "beaten"
              : woke !== null && isPortalAwake(state, portalOf(b), CONFIG)
                ? "awake"
                : "asleep";
      const each = <V>(f: (b: Boss) => V) =>
        Object.fromEntries(BOSSES.map((b) => [b, f(b)])) as Record<Boss, V>;
      return {
        leader: leader(),
        room: each(show),
        back:
          crossing && !crossing.out
            ? "entering"
            : BOSSES.some((b) => state.chosenPortalId === backOf(b))
              ? "chosen"
              : "awake",
        marks: each(beaten),
        doorOpen: state.secretDoorOpen,
      };
    },
    /** The portals of the room do not wake all on one tick. */
    wakeTick: (b: Boss) => (woke ?? 0) + BOSSES.indexOf(b) * WAKE_GAP,
    reset() {
      state = createJourney(CONFIG);
      crossing = null;
      fresh = false;
      woke = null;
      queue = [...report];
      lastReport = -Infinity;
      here = [null, null];
      alone = 1;
      moments.length = 0;
    },
    /** One tick, after the heroes have walked. Null: they stay where they are. */
    step(tick: number, players: readonly Point[], party: Party): Moved | null {
      if (crossing) return cross(tick);
      ({ alone } = session(party.played));
      const spots = players.map((p) => spotAt(route, p)),
        chief = (alone ?? getJourneyLeader({ pickaxeHolder: party.pickaxe, turnLeader: state.turnLeader }, CONFIG)) - 1;
      if (fresh && !spots[chief]) fresh = false;
      const open = party.ready && !fresh;
      here = open ? [spots[0], spots[1]] : [null, null];

      // One place for each tick, along the way that the data allows.
      const zones = players.map(route.zone),
        now = WAY.indexOf(state.place),
        goal = Math.max(...zones.map((z) => (z === "far" ? -1 : ON_WAY[z])));
      const inRoom = state.place === data.portalRoomPlace,
        due = inRoom && queue.length > 0 && tick - lastReport >= REPORT_GAP;
      if (due) lastReport = tick;
      const { state: next, events } = stepJourney(
        state,
        {
          ...journeyInput(here, party, state.turnLeader),
          moveToPlace: now < 0 || goal < 0 || goal === now ? null : WAY[now + Math.sign(goal - now)],
          bossesBeaten: due ? [queue.shift()!] : [],
        },
        CONFIG,
      );
      state = next;
      if (state.place === data.homePlace) woke = null;
      else if (woke === null && party.ready && state.place === data.portalRoomPlace) woke = tick;

      const entered = events.find((e) => e.type === "portalEntered");
      if (entered) {
        const out = entered.fromPlace === data.portalRoomPlace,
          boss = BOSSES.find((b) => (out ? portalOf(b) : backOf(b)) === entered.portalId);
        if (!boss) throw new Error("No picture for " + entered.portalId);
        // To the plane of the picture in the portal.
        const p = list.find((x) => x.id === boss)!,
          { out: deep } = layout.portals.gate;
        crossing = {
          boss,
          out,
          age: 0,
          from: players.map(({ x, z }) => ({ x, z })),
          into: out
            ? route.fromRoom({ x: p.x + Math.sin(p.yaw) * deep, z: p.z + Math.cos(p.yaw) * deep })
            : fromFar(boss, { x: 0, z: 0 }),
          first: chief,
          alone: alone !== null,
        };
      }
      return null;
    },
    debug: () => ({
      place: state.place,
      leader: leader() + 1,
      heroes: alone ? 1 : 2,
      hold: state.portalHoldTicks,
      crossing: crossing?.age ?? null,
      bossesBeaten: state.beatenBossesForever,
      raidAwake: state.raidAwake,
      doorOpen: state.secretDoorOpen,
    }),
  };
}
export type JourneyPlay = ReturnType<typeof journeyPlay>;

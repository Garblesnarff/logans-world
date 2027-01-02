import { journey, type JourneyConfig, type JourneyPortalSpec } from "@logans-world/content";
import type { Slot } from "./world";

export type { JourneyConfig, JourneyPortalSpec };

export const ARRIVAL_PAD_SPOT = "arrival_pad";

export interface JourneyHeroState {
  readonly slot: Slot;
  readonly health: number;
  readonly knockedOut: boolean;
}

export interface JourneyState {
  readonly place: string;
  readonly leader: Slot;
  readonly turnLeader: Slot;
  readonly pickaxeHolder: Slot | null;
  readonly gold: number;
  readonly silver: number;
  readonly heroes: Readonly<Record<Slot, JourneyHeroState>>;
  readonly beatenBossesThisRun: readonly string[];
  readonly beatenBossesForever: readonly string[];
  readonly raidAwake: boolean;
  readonly secretDoorOpen: boolean;
  readonly chosenPortalId: string | null;
  readonly portalHoldTicks: number;
  readonly homeHoldTicks: number;
  /** Slots that must still step off a portal mat after arrival before any portal can be used again. */
  readonly portalRearmSlots: readonly Slot[];
  readonly hutVisitCount: number;
  readonly healedThisVisit: boolean;
}

export interface JourneyStandingInput {
  readonly 1?: string | null;
  readonly 2?: string | null;
}

export interface JourneyTickInput {
  /** Number of heroes in the session (1 or 2; defaults to 2). */
  readonly sessionHeroCount?: 1 | 2;
  /** Active player slots in the session (e.g. `[]`, `[1]`, `[2]`, `[1, 2]`). Empty defaults to `[1]`. */
  readonly activeSlots?: readonly Slot[];
  /** Direct non-portal transition to a linked place id (e.g. hut -> road -> stairs -> portalRoom). */
  readonly moveToPlace?: string | null;
  /** Current place of each hero along `config.walkPath` for deciding a split party's place (deepest hero wins). */
  readonly heroPlaces?: Readonly<Partial<Record<Slot, string>>>;
  /** Which spot each hero stands on (a portal id, `"arrival_pad"`, or null). */
  readonly standingOn?: JourneyStandingInput;
  /** Boss IDs beaten on this tick (processed inside the normal tick without resetting holds). */
  readonly bossesBeaten?: readonly string[];
  /** Optional update to who holds the golden pickaxe (`1`, `2`, or `null`). */
  readonly pickaxeHolder?: Slot | null;
  /** Optional gold delta earned on this tick (clamped to `[0, Number.MAX_SAFE_INTEGER]`). */
  readonly goldDelta?: number;
  /** Optional silver delta earned on this tick (clamped to `[0, Number.MAX_SAFE_INTEGER]`). */
  readonly silverDelta?: number;
  /** Optional damage pips applied to each slot on this tick (0 health => knockedOut). */
  readonly damageBySlot?: Readonly<Partial<Record<Slot, number>>>;
  /** Optional explicit home trigger (if the caller triggers return-home directly). */
  readonly returnHome?: boolean;
}

export interface JourneyPlaceChangedEvent {
  readonly type: "placeChanged";
  readonly fromPlace: string;
  readonly toPlace: string;
}

export interface JourneyPortalChosenEvent {
  readonly type: "portalChosen";
  readonly portalId: string;
  readonly toPlace: string;
  readonly chosenBy: Slot;
}

export interface JourneyPortalEnteredEvent {
  readonly type: "portalEntered";
  readonly portalId: string;
  readonly fromPlace: string;
  readonly toPlace: string;
  readonly leader: Slot;
  /** Slots that were not standing on the portal mat and come along with the party. */
  readonly carriedSlots: readonly Slot[];
  /** Deterministic arrival spot id for each hero slot at the destination. */
  readonly arrivalSpots: Readonly<Record<Slot, string>>;
}

export interface JourneyBossBeatenEvent {
  readonly type: "bossBeaten";
  readonly bossId: string;
  readonly firstTimeEver: boolean;
}

export type JourneyBossRejectReason =
  | "unknown_boss"
  | "raid_not_awake"
  | "not_in_raid_place";

export interface JourneyBossRejectedEvent {
  readonly type: "bossRejected";
  readonly bossId: string;
  readonly reason: JourneyBossRejectReason;
}

export interface JourneyRaidAwakeEvent {
  readonly type: "raidAwake";
}

export interface JourneySecretDoorOpenedEvent {
  readonly type: "secretDoorOpened";
  readonly toPlace: string;
}

export interface JourneyHealedEvent {
  readonly type: "healed";
  readonly visit: number;
  readonly revivedSlots: readonly Slot[];
}

export type JourneyEvent =
  | JourneyPlaceChangedEvent
  | JourneyPortalChosenEvent
  | JourneyPortalEnteredEvent
  | JourneyBossBeatenEvent
  | JourneyBossRejectedEvent
  | JourneyRaidAwakeEvent
  | JourneySecretDoorOpenedEvent
  | JourneyHealedEvent;

export interface JourneyStepResult {
  readonly state: JourneyState;
  readonly events: readonly JourneyEvent[];
}

export interface JourneySaveData {
  readonly version: number;
  readonly place: string;
  readonly leader: Slot;
  readonly turnLeader: Slot;
  readonly pickaxeHolder: Slot | null;
  readonly gold: number;
  readonly silver: number;
  readonly heroes: {
    readonly 1: { readonly health: number; readonly knockedOut: boolean };
    readonly 2: { readonly health: number; readonly knockedOut: boolean };
  };
  readonly beatenBossesThisRun: readonly string[];
  readonly beatenBossesForever: readonly string[];
  readonly secretDoorOpen: boolean;
  readonly portalRearmSlots: readonly Slot[];
  readonly hutVisitCount: number;
  readonly healedThisVisit: boolean;
}

export type JourneyRestoreResult =
  | { readonly ok: true; readonly state: JourneyState }
  | { readonly ok: false; readonly reason: string };

function otherSlot(slot: Slot): Slot {
  return slot === 1 ? 2 : 1;
}

function clampCurrency(current: number, delta: number): number {
  const sum = current + delta;
  if (!Number.isFinite(sum)) {
    return delta > 0 ? Number.MAX_SAFE_INTEGER : 0;
  }
  const rounded = Math.round(sum);
  if (rounded <= 0) return 0;
  if (rounded >= Number.MAX_SAFE_INTEGER) return Number.MAX_SAFE_INTEGER;
  return rounded;
}

function normalizeActiveSlots(raw: readonly Slot[]): readonly Slot[] {
  const has1 = raw.includes(1);
  const has2 = raw.includes(2);
  if (has1 && has2) return [1, 2];
  if (has2) return [2];
  return [1];
}

function resolveLeader(
  pickaxeHolder: Slot | null,
  turnLeader: Slot,
  config: JourneyConfig,
): Slot {
  if (config.leaderRule === "pickaxe_holder") {
    return pickaxeHolder === 1 || pickaxeHolder === 2 ? pickaxeHolder : 1;
  }
  if (config.leaderRule === "take_turns") {
    return turnLeader;
  }
  return 1;
}

function resolveEffectiveActiveSlots(
  input: JourneyTickInput,
  spot1: string | null,
  spot2: string | null,
  pickaxeHolder: Slot | null,
  turnLeader: Slot,
  config: JourneyConfig,
): readonly Slot[] {
  if (input.activeSlots !== undefined) {
    return normalizeActiveSlots(input.activeSlots);
  }
  if (input.sessionHeroCount === 1) {
    if (spot1 !== null && spot2 === null) return [1];
    if (spot2 !== null && spot1 === null) return [2];
    const hasPlace1 = typeof input.heroPlaces?.[1] === "string";
    const hasPlace2 = typeof input.heroPlaces?.[2] === "string";
    if (hasPlace1 && !hasPlace2) return [1];
    if (hasPlace2 && !hasPlace1) return [2];
    return [resolveLeader(pickaxeHolder, turnLeader, config)];
  }
  return [1, 2];
}

function computeRaidAwake(
  beatenBossesForever: readonly string[],
  config: JourneyConfig,
): boolean {
  const beatenSet = new Set(beatenBossesForever);
  return config.soloBossIds.every((id) => beatenSet.has(id));
}

function getKnownBossIds(config: JourneyConfig): Set<string> {
  return new Set<string>([...config.soloBossIds, config.raidBossId]);
}

function isValidSlotOrNull(value: unknown): value is Slot | null {
  return value === null || value === 1 || value === 2;
}

function findPlace(config: JourneyConfig, placeId: string) {
  return config.places.find((p) => p.id === placeId) ?? null;
}

function findPortal(config: JourneyConfig, portalId: string): JourneyPortalSpec | null {
  return config.portals.find((p) => p.id === portalId) ?? null;
}

function isPortalSpotAtPlace(
  config: JourneyConfig,
  place: string,
  spot: string | null,
): boolean {
  if (spot === null) return false;
  const portal = findPortal(config, spot);
  return portal !== null && portal.fromPlace === place;
}

function computeArrivalSpots(
  portal: JourneyPortalSpec,
  config: JourneyConfig,
): Readonly<Record<Slot, string>> {
  if (portal.toPlace === config.portalRoomPlace) {
    const paired = config.portals.find(
      (p) => p.fromPlace === config.portalRoomPlace && p.toPlace === portal.fromPlace,
    );
    const base = paired ? paired.id : portal.id;
    return {
      1: `${base}:stand:1`,
      2: `${base}:stand:2`,
    };
  }
  return {
    1: `${portal.toPlace}:arrival:1`,
    2: `${portal.toPlace}:arrival:2`,
  };
}

function isPortalAwakeInternal(
  portal: JourneyPortalSpec,
  raidAwake: boolean,
  secretDoorOpen: boolean,
): boolean {
  if (portal.requires === "always") return true;
  if (portal.requires === "all_solo_bosses") return raidAwake;
  if (portal.requires === "raid_beaten") return secretDoorOpen;
  return false;
}

function isPlaceReachable(
  targetPlace: string,
  raidAwake: boolean,
  secretDoorOpen: boolean,
  config: JourneyConfig,
): boolean {
  const reachable = new Set<string>([config.homePlace, config.startPlace]);
  const queue: string[] = [...reachable];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (curr === targetPlace) return true;
    const placeSpec = findPlace(config, curr);
    if (placeSpec) {
      for (const next of placeSpec.links) {
        if (!reachable.has(next)) {
          reachable.add(next);
          queue.push(next);
        }
      }
    }
    for (const portal of config.portals) {
      if (
        portal.fromPlace === curr &&
        isPortalAwakeInternal(portal, raidAwake, secretDoorOpen) &&
        !reachable.has(portal.toPlace)
      ) {
        reachable.add(portal.toPlace);
        queue.push(portal.toPlace);
      }
    }
  }
  return reachable.has(targetPlace);
}

/**
 * Returns the active party leader under the configured leader rule,
 * or the lone active slot when only one hero is playing (hero 1 by default when empty).
 */
export function getJourneyLeader(
  state: Pick<JourneyState, "pickaxeHolder" | "turnLeader">,
  config: JourneyConfig = journey,
  activeSlots?: readonly Slot[],
): Slot {
  if (activeSlots !== undefined) {
    const normalized = normalizeActiveSlots(activeSlots);
    if (normalized.length === 1) {
      return normalized[0];
    }
  }
  return resolveLeader(state.pickaxeHolder, state.turnLeader, config);
}

/**
 * Decides the party's place along `config.walkPath` when heroes are in different places:
 * the deepest hero's place along `walkPath` wins. Returns `null` if no hero is on `walkPath`.
 */
export function resolveSplitPartyPlace(
  heroPlaces: Readonly<Partial<Record<Slot, string>>>,
  config: JourneyConfig = journey,
  activeSlots?: readonly Slot[],
): string | null {
  const slots: readonly Slot[] =
    activeSlots !== undefined ? normalizeActiveSlots(activeSlots) : [1, 2];
  let deepestIndex = -1;
  for (const slot of slots) {
    const p = heroPlaces[slot];
    if (typeof p === "string") {
      const idx = config.walkPath.indexOf(p);
      if (idx > deepestIndex) {
        deepestIndex = idx;
      }
    }
  }
  return deepestIndex >= 0 ? config.walkPath[deepestIndex] : null;
}

/**
 * Returns whether the given portal id is currently awake.
 */
export function isPortalAwake(
  state: Pick<JourneyState, "raidAwake" | "secretDoorOpen">,
  portalId: string,
  config: JourneyConfig = journey,
): boolean {
  const portal = findPortal(config, portalId);
  if (!portal) return false;
  return isPortalAwakeInternal(portal, state.raidAwake, state.secretDoorOpen);
}

/**
 * Creates the initial journey state from validated @logans-world/content data.
 */
export function createJourney(config: JourneyConfig = journey): JourneyState {
  const turnLeader: Slot = 1;
  const pickaxeHolder: Slot | null = null;
  const atHome = config.startPlace === config.homePlace;
  return {
    place: config.startPlace,
    leader: resolveLeader(pickaxeHolder, turnLeader, config),
    turnLeader,
    pickaxeHolder,
    gold: 0,
    silver: 0,
    heroes: {
      1: { slot: 1, health: config.maxHealthPips, knockedOut: false },
      2: { slot: 2, health: config.maxHealthPips, knockedOut: false },
    },
    beatenBossesThisRun: [],
    beatenBossesForever: [],
    raidAwake: false,
    secretDoorOpen: false,
    chosenPortalId: null,
    portalHoldTicks: 0,
    homeHoldTicks: 0,
    portalRearmSlots: [],
    hutVisitCount: atHome ? 1 : 0,
    healedThisVisit: false,
  };
}

/**
 * Resets the journey back to the exact initial state.
 */
export function resetJourney(config: JourneyConfig = journey): JourneyState {
  return createJourney(config);
}

/**
 * Advances the journey state machine by one deterministic tick without mutating inputs.
 */
export function stepJourney(
  state: JourneyState,
  input: JourneyTickInput = {},
  config: JourneyConfig = journey,
): JourneyStepResult {
  const spot1 = input.standingOn?.[1] ?? null;
  const spot2 = input.standingOn?.[2] ?? null;
  const spotBySlot: Record<Slot, string | null> = { 1: spot1, 2: spot2 };

  let place = state.place;
  let turnLeader: Slot = state.turnLeader;
  let pickaxeHolder: Slot | null = state.pickaxeHolder;
  let gold = state.gold;
  let silver = state.silver;
  const heroes: Record<Slot, JourneyHeroState> = {
    1: { ...state.heroes[1] },
    2: { ...state.heroes[2] },
  };
  let beatenBossesThisRun = [...state.beatenBossesThisRun];
  let beatenBossesForever = [...state.beatenBossesForever];
  let raidAwake = state.raidAwake;
  let secretDoorOpen = state.secretDoorOpen;
  let chosenPortalId = state.chosenPortalId;
  let portalHoldTicks = state.portalHoldTicks;
  let homeHoldTicks = state.homeHoldTicks;
  let portalRearmSlots: Slot[] = [...state.portalRearmSlots];
  let hutVisitCount = state.hutVisitCount;
  let healedThisVisit = state.healedThisVisit;

  const events: JourneyEvent[] = [];

  // 1. Apply pickaxe holder, clamped currency deltas, and hero damage.
  if (input.pickaxeHolder !== undefined && isValidSlotOrNull(input.pickaxeHolder)) {
    pickaxeHolder = input.pickaxeHolder;
  }
  if (typeof input.goldDelta === "number" && Number.isFinite(input.goldDelta)) {
    gold = clampCurrency(gold, input.goldDelta);
  }
  if (typeof input.silverDelta === "number" && Number.isFinite(input.silverDelta)) {
    silver = clampCurrency(silver, input.silverDelta);
  }
  if (input.damageBySlot) {
    for (const slot of [1, 2] as const) {
      const dmg = input.damageBySlot[slot];
      if (typeof dmg === "number" && Number.isFinite(dmg) && dmg > 0) {
        const nextHealth = Math.max(0, Math.round(heroes[slot].health - dmg));
        heroes[slot] = {
          slot,
          health: nextHealth,
          knockedOut: nextHealth === 0 || heroes[slot].knockedOut,
        };
      }
    }
  }

  const activeSlots = resolveEffectiveActiveSlots(
    input,
    spot1,
    spot2,
    pickaxeHolder,
    turnLeader,
    config,
  );
  const soloActiveSlot: Slot | null =
    activeSlots.length === 1 ? activeSlots[0] : null;
  const soloSessionActive = soloActiveSlot !== null && config.soloPortalAllowed;

  const computeLeader = (): Slot =>
    soloActiveSlot !== null
      ? soloActiveSlot
      : resolveLeader(pickaxeHolder, turnLeader, config);

  let leader = computeLeader();

  const arriveAtHome = (fromPlace: string) => {
    place = config.homePlace;
    hutVisitCount += 1;
    healedThisVisit = false;
    chosenPortalId = null;
    portalHoldTicks = 0;
    homeHoldTicks = 0;
    portalRearmSlots = [];

    if (config.resetOnHome.runBosses) {
      beatenBossesThisRun = [];
    }
    if (!config.keepAcrossRuns.gold) gold = 0;
    if (!config.keepAcrossRuns.silver) silver = 0;
    if (!config.keepAcrossRuns.pickaxeHolder) pickaxeHolder = null;
    if (!config.keepAcrossRuns.beatenBossesForever) {
      beatenBossesForever = [];
      raidAwake = false;
      secretDoorOpen = false;
    }
    if (!config.keepAcrossRuns.secretDoorOpen) {
      secretDoorOpen = false;
    }
    leader = computeLeader();
    events.push({ type: "placeChanged", fromPlace, toPlace: config.homePlace });
  };

  // 2. Record beaten bosses (validated against known boss ids; raid requires raidAwake + in raidPlace).
  if (Array.isArray(input.bossesBeaten) && input.bossesBeaten.length > 0) {
    const knownBossIds = getKnownBossIds(config);
    const runSet = new Set(beatenBossesThisRun);
    const foreverSet = new Set(beatenBossesForever);

    for (const rawId of input.bossesBeaten) {
      if (typeof rawId !== "string" || rawId.trim().length === 0) {
        events.push({
          type: "bossRejected",
          bossId: typeof rawId === "string" ? rawId : "",
          reason: "unknown_boss",
        });
        continue;
      }
      const bossId = rawId.trim();
      if (!knownBossIds.has(bossId)) {
        events.push({
          type: "bossRejected",
          bossId,
          reason: "unknown_boss",
        });
        continue;
      }

      if (bossId === config.raidBossId) {
        if (!raidAwake) {
          events.push({
            type: "bossRejected",
            bossId,
            reason: "raid_not_awake",
          });
          continue;
        }
        if (place !== config.raidPlace) {
          events.push({
            type: "bossRejected",
            bossId,
            reason: "not_in_raid_place",
          });
          continue;
        }
      }

      const firstTimeEver = !foreverSet.has(bossId);
      const newlyRecorded = firstTimeEver || !runSet.has(bossId);

      if (!runSet.has(bossId)) {
        runSet.add(bossId);
        beatenBossesThisRun.push(bossId);
      }
      if (!foreverSet.has(bossId)) {
        foreverSet.add(bossId);
        beatenBossesForever.push(bossId);
      }
      if (newlyRecorded) {
        events.push({ type: "bossBeaten", bossId, firstTimeEver });
      }

      if (!raidAwake && computeRaidAwake(beatenBossesForever, config)) {
        raidAwake = true;
        events.push({ type: "raidAwake" });
      }

      if (bossId === config.raidBossId && !secretDoorOpen) {
        secretDoorOpen = true;
        events.push({
          type: "secretDoorOpened",
          toPlace: config.secretDoorPlace,
        });
      }
    }
  }

  // 3. Handle direct linked place transitions (explicit moveToPlace or split-party walkPath resolution).
  let transitionedThisTick = false;
  let desiredMoveTo: string | null =
    typeof input.moveToPlace === "string" && input.moveToPlace !== place
      ? input.moveToPlace
      : null;

  if (desiredMoveTo === null && input.heroPlaces) {
    const nowIdx = config.walkPath.indexOf(place);
    if (nowIdx >= 0) {
      const deepest = resolveSplitPartyPlace(input.heroPlaces, config, activeSlots);
      if (deepest !== null) {
        const goalIdx = config.walkPath.indexOf(deepest);
        if (goalIdx >= 0 && goalIdx !== nowIdx) {
          desiredMoveTo = config.walkPath[nowIdx + Math.sign(goalIdx - nowIdx)];
        }
      }
    }
  }

  if (desiredMoveTo !== null && desiredMoveTo !== place) {
    const currentSpec = findPlace(config, place);
    if (currentSpec && currentSpec.links.includes(desiredMoveTo)) {
      const fromPlace = place;
      if (desiredMoveTo === config.homePlace) {
        arriveAtHome(fromPlace);
      } else {
        place = desiredMoveTo;
        chosenPortalId = null;
        portalHoldTicks = 0;
        homeHoldTicks = 0;
        portalRearmSlots = [];
        healedThisVisit = false;
        events.push({ type: "placeChanged", fromPlace, toPlace: place });
      }
      transitionedThisTick = true;
    }
  }

  // 4. Handle returning home from any place via data-driven home trigger or explicit returnHome.
  if (!transitionedThisTick && place !== config.homePlace) {
    if (input.returnHome === true) {
      arriveAtHome(place);
      transitionedThisTick = true;
    } else {
      const homePadActive =
        soloSessionActive || config.homeTrigger === "leader_on_arrival_pad"
          ? spotBySlot[leader] === ARRIVAL_PAD_SPOT
          : spot1 === ARRIVAL_PAD_SPOT && spot2 === ARRIVAL_PAD_SPOT;

      if (homePadActive) {
        homeHoldTicks += 1;
        if (homeHoldTicks >= config.homeHoldTicks) {
          arriveAtHome(place);
          transitionedThisTick = true;
        }
      } else {
        homeHoldTicks = 0;
      }
    }
  } else if (place === config.homePlace) {
    homeHoldTicks = 0;
  }

  // 5. Handle portals: re-arm after arrival (active heroes must step off), awake portal,
  //    leader on their feet chooses, partner on their feet (unless solo session allowed) holds.
  if (!transitionedThisTick) {
    if (portalRearmSlots.length > 0) {
      portalRearmSlots = portalRearmSlots.filter(
        (slot) =>
          activeSlots.includes(slot) &&
          isPortalSpotAtPlace(config, place, spotBySlot[slot]),
      );
    }

    if (portalRearmSlots.length > 0) {
      chosenPortalId = null;
      portalHoldTicks = 0;
    } else {
      const partner = otherSlot(leader);
      const leaderOnFeet = !heroes[leader].knockedOut;
      const partnerOnFeet = !heroes[partner].knockedOut;
      const leaderSpot = leaderOnFeet ? spotBySlot[leader] : null;
      const partnerSpot = partnerOnFeet ? spotBySlot[partner] : null;
      const candidatePortal =
        leaderSpot !== null ? findPortal(config, leaderSpot) : null;

      const validAwakePortal =
        candidatePortal !== null &&
        candidatePortal.fromPlace === place &&
        isPortalAwakeInternal(candidatePortal, raidAwake, secretDoorOpen);

      if (validAwakePortal && candidatePortal !== null) {
        if (chosenPortalId !== candidatePortal.id) {
          chosenPortalId = candidatePortal.id;
          portalHoldTicks = 0;
          events.push({
            type: "portalChosen",
            portalId: candidatePortal.id,
            toPlace: candidatePortal.toPlace,
            chosenBy: leader,
          });
        }

        const holdSatisfied =
          soloSessionActive || partnerSpot === candidatePortal.id;

        if (holdSatisfied) {
          portalHoldTicks += 1;
          if (portalHoldTicks >= config.portalHoldTicks) {
            const fromPlace = place;
            const toPlace = candidatePortal.toPlace;
            const carriedSlots: Slot[] = ([1, 2] as const).filter(
              (slot) => spotBySlot[slot] !== candidatePortal.id,
            );
            const arrivalSpots = computeArrivalSpots(candidatePortal, config);
            place = toPlace;
            chosenPortalId = null;
            portalHoldTicks = 0;
            homeHoldTicks = 0;
            portalRearmSlots = [...activeSlots];
            healedThisVisit = false;
            events.push({
              type: "portalEntered",
              portalId: candidatePortal.id,
              fromPlace,
              toPlace,
              leader,
              carriedSlots,
              arrivalSpots,
            });
            events.push({ type: "placeChanged", fromPlace, toPlace });
            if (config.leaderRule === "take_turns") {
              turnLeader = otherSlot(turnLeader);
              leader = computeLeader();
            }
          }
        } else {
          portalHoldTicks = 0;
        }
      } else {
        chosenPortalId = null;
        portalHoldTicks = 0;
      }
    }
  }

  // 6. Heal once per visit when at the hut (reviving any knocked-out heroes).
  if (place === config.homePlace && !healedThisVisit) {
    const revivedSlots: Slot[] = [];
    for (const slot of [1, 2] as const) {
      if (heroes[slot].knockedOut) {
        revivedSlots.push(slot);
      }
      heroes[slot] = {
        slot,
        health: config.maxHealthPips,
        knockedOut: false,
      };
    }
    healedThisVisit = true;
    events.push({
      type: "healed",
      visit: hutVisitCount,
      revivedSlots,
    });
  }

  return {
    state: {
      place,
      leader,
      turnLeader,
      pickaxeHolder,
      gold,
      silver,
      heroes,
      beatenBossesThisRun,
      beatenBossesForever,
      raidAwake,
      secretDoorOpen,
      chosenPortalId,
      portalHoldTicks,
      homeHoldTicks,
      portalRearmSlots,
      hutVisitCount,
      healedThisVisit,
    },
    events,
  };
}

/**
 * Replays a recorded sequence of per-tick inputs from the initial journey state.
 */
export function replayJourney(
  ticks: readonly JourneyTickInput[],
  config: JourneyConfig = journey,
): { readonly state: JourneyState; readonly events: readonly JourneyEvent[] } {
  let state = createJourney(config);
  const allEvents: JourneyEvent[] = [];

  for (const tick of ticks) {
    const step = stepJourney(state, tick, config);
    state = step.state;
    allEvents.push(...step.events);
  }

  return {
    state,
    events: allEvents,
  };
}

/**
 * Serializes journey state into a plain JSON object with a version number.
 * Save note: in-progress portal/home hold timers are intentionally not persisted;
 * restoring a save always starts holds at 0 (`portalHoldTicks: 0`, `homeHoldTicks: 0`, `chosenPortalId: null`),
 * while `portalRearmSlots` and `leader` are preserved so restored parties cannot bypass re-arming or lose lone-hero leadership.
 * Uses no storage APIs.
 */
export function toSave(
  state: JourneyState,
  config: JourneyConfig = journey,
): JourneySaveData {
  return {
    version: config.saveVersion,
    place: state.place,
    leader: state.leader,
    turnLeader: state.turnLeader,
    pickaxeHolder: state.pickaxeHolder,
    gold: state.gold,
    silver: state.silver,
    heroes: {
      1: {
        health: state.heroes[1].health,
        knockedOut: state.heroes[1].knockedOut,
      },
      2: {
        health: state.heroes[2].health,
        knockedOut: state.heroes[2].knockedOut,
      },
    },
    beatenBossesThisRun: [...state.beatenBossesThisRun],
    beatenBossesForever: [...state.beatenBossesForever],
    secretDoorOpen: state.secretDoorOpen,
    portalRearmSlots: [...state.portalRearmSlots],
    hutVisitCount: state.hutVisitCount,
    healedThisVisit: state.healedThisVisit,
  };
}

function readHeroSave(
  raw: unknown,
  slot: Slot,
  maxHealth: number,
): JourneyHeroState | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (
    typeof r.health !== "number" ||
    !Number.isSafeInteger(r.health) ||
    r.health < 0 ||
    r.health > maxHealth
  ) {
    return null;
  }
  if (typeof r.knockedOut !== "boolean") return null;
  return { slot, health: r.health, knockedOut: r.knockedOut };
}

function readStringArray(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== "string" || item.trim().length === 0) return null;
    if (!seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

function readSlotArray(raw: unknown): Slot[] | null {
  if (!Array.isArray(raw)) return null;
  const out: Slot[] = [];
  const seen = new Set<Slot>();
  for (const item of raw) {
    if (item !== 1 && item !== 2) return null;
    if (!seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

/**
 * Restores a journey state from a plain JSON object (or JSON string) produced by `toSave`,
 * or rejects it with a structured reason. Never throws.
 * Restored states always start portal and home holds at 0. Uses no storage APIs.
 */
export function fromSave(
  input: unknown,
  config: JourneyConfig = journey,
): JourneyRestoreResult {
  try {
    let raw: unknown = input;
    if (typeof input === "string") {
      try {
        raw = JSON.parse(input);
      } catch {
        return { ok: false, reason: "invalid_json" };
      }
    }
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { ok: false, reason: "save_must_be_object" };
    }
    const rec = raw as Record<string, unknown>;

    if (rec.version !== config.saveVersion) {
      const versionLabel =
        typeof rec.version === "number" || typeof rec.version === "string"
          ? String(rec.version)
          : typeof rec.version;
      return {
        ok: false,
        reason: `unsupported_save_version:${versionLabel}`,
      };
    }
    if (typeof rec.place !== "string" || !findPlace(config, rec.place)) {
      return { ok: false, reason: "unknown_place" };
    }
    if (rec.turnLeader !== 1 && rec.turnLeader !== 2) {
      return { ok: false, reason: "invalid_turn_leader" };
    }
    if (!isValidSlotOrNull(rec.pickaxeHolder)) {
      return { ok: false, reason: "invalid_pickaxe_holder" };
    }
    let leader: Slot;
    if (rec.leader !== undefined) {
      if (rec.leader !== 1 && rec.leader !== 2) {
        return { ok: false, reason: "invalid_leader" };
      }
      leader = rec.leader;
    } else {
      leader = resolveLeader(rec.pickaxeHolder, rec.turnLeader, config);
    }
    let portalRearmSlots: Slot[] = [];
    if (rec.portalRearmSlots !== undefined) {
      const parsedRearm = readSlotArray(rec.portalRearmSlots);
      if (!parsedRearm) {
        return { ok: false, reason: "invalid_portal_rearm_slots" };
      }
      portalRearmSlots = parsedRearm;
    }
    if (
      typeof rec.gold !== "number" ||
      !Number.isSafeInteger(rec.gold) ||
      rec.gold < 0
    ) {
      return { ok: false, reason: "invalid_gold" };
    }
    if (
      typeof rec.silver !== "number" ||
      !Number.isSafeInteger(rec.silver) ||
      rec.silver < 0
    ) {
      return { ok: false, reason: "invalid_silver" };
    }
    if (!rec.heroes || typeof rec.heroes !== "object" || Array.isArray(rec.heroes)) {
      return { ok: false, reason: "invalid_heroes" };
    }
    const rawHeroes = rec.heroes as Record<string, unknown>;
    const hero1 = readHeroSave(rawHeroes[1] ?? rawHeroes["1"], 1, config.maxHealthPips);
    const hero2 = readHeroSave(rawHeroes[2] ?? rawHeroes["2"], 2, config.maxHealthPips);
    if (!hero1 || !hero2) {
      return { ok: false, reason: "invalid_hero_state" };
    }
    const beatenBossesThisRun = readStringArray(rec.beatenBossesThisRun);
    if (!beatenBossesThisRun) {
      return { ok: false, reason: "invalid_beaten_bosses_this_run" };
    }
    const beatenBossesForever = readStringArray(rec.beatenBossesForever);
    if (!beatenBossesForever) {
      return { ok: false, reason: "invalid_beaten_bosses_forever" };
    }

    const knownBossIds = getKnownBossIds(config);
    for (const id of [...beatenBossesThisRun, ...beatenBossesForever]) {
      if (!knownBossIds.has(id)) {
        return { ok: false, reason: "unknown_boss_id" };
      }
    }

    if (typeof rec.secretDoorOpen !== "boolean") {
      return { ok: false, reason: "invalid_secret_door_open" };
    }
    const raidAwake = computeRaidAwake(beatenBossesForever, config);
    if (
      rec.secretDoorOpen &&
      (!raidAwake || !beatenBossesForever.includes(config.raidBossId))
    ) {
      return { ok: false, reason: "secret_door_requires_beaten_raid" };
    }
    if (!isPlaceReachable(rec.place, raidAwake, rec.secretDoorOpen, config)) {
      return { ok: false, reason: "unreachable_place" };
    }

    if (
      typeof rec.hutVisitCount !== "number" ||
      !Number.isSafeInteger(rec.hutVisitCount) ||
      rec.hutVisitCount < 0
    ) {
      return { ok: false, reason: "invalid_hut_visit_count" };
    }
    if (typeof rec.healedThisVisit !== "boolean") {
      return { ok: false, reason: "invalid_healed_this_visit" };
    }

    return {
      ok: true,
      state: {
        place: rec.place,
        leader,
        turnLeader: rec.turnLeader,
        pickaxeHolder: rec.pickaxeHolder,
        gold: rec.gold,
        silver: rec.silver,
        heroes: { 1: hero1, 2: hero2 },
        beatenBossesThisRun,
        beatenBossesForever,
        raidAwake,
        secretDoorOpen: rec.secretDoorOpen,
        chosenPortalId: null,
        portalHoldTicks: 0,
        homeHoldTicks: 0,
        portalRearmSlots,
        hutVisitCount: rec.hutVisitCount,
        healedThisVisit: rec.healedThisVisit,
      },
    };
  } catch {
    return { ok: false, reason: "invalid_save" };
  }
}

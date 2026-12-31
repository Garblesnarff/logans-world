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
  readonly hutVisitCount: number;
  readonly healedThisVisit: boolean;
}

export interface JourneyStandingInput {
  readonly 1?: string | null;
  readonly 2?: string | null;
}

export interface JourneyTickInput {
  /** Direct non-portal transition to a linked place id (e.g. hut -> road -> stairs -> portalRoom). */
  readonly moveToPlace?: string | null;
  /** Which spot each hero stands on (a portal id, `"arrival_pad"`, or null). */
  readonly standingOn?: JourneyStandingInput;
  /** Boss IDs beaten on this tick (alternative to calling `bossBeaten(state, id)`). */
  readonly bossesBeaten?: readonly string[];
  /** Optional update to who holds the golden pickaxe (`1`, `2`, or `null`). */
  readonly pickaxeHolder?: Slot | null;
  /** Optional gold delta earned on this tick (clamped >= 0 total). */
  readonly goldDelta?: number;
  /** Optional silver delta earned on this tick (clamped >= 0 total). */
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
}

export interface JourneyBossBeatenEvent {
  readonly type: "bossBeaten";
  readonly bossId: string;
  readonly firstTimeEver: boolean;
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
  readonly hutVisitCount: number;
  readonly healedThisVisit: boolean;
}

export type JourneyRestoreResult =
  | { readonly ok: true; readonly state: JourneyState }
  | { readonly ok: false; readonly reason: string };

function otherSlot(slot: Slot): Slot {
  return slot === 1 ? 2 : 1;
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

function computeRaidAwake(
  beatenBossesForever: readonly string[],
  config: JourneyConfig,
): boolean {
  const beatenSet = new Set(beatenBossesForever);
  return config.soloBossIds.every((id) => beatenSet.has(id));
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

/**
 * Returns the active party leader under the configured leader rule.
 */
export function getJourneyLeader(
  state: Pick<JourneyState, "pickaxeHolder" | "turnLeader">,
  config: JourneyConfig = journey,
): Slot {
  return resolveLeader(state.pickaxeHolder, state.turnLeader, config);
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
  let hutVisitCount = state.hutVisitCount;
  let healedThisVisit = state.healedThisVisit;

  const events: JourneyEvent[] = [];

  // 1. Apply pickaxe holder, currency deltas, and hero damage.
  if (input.pickaxeHolder !== undefined && isValidSlotOrNull(input.pickaxeHolder)) {
    pickaxeHolder = input.pickaxeHolder;
  }
  if (typeof input.goldDelta === "number" && Number.isFinite(input.goldDelta)) {
    gold = Math.max(0, Math.round(gold + input.goldDelta));
  }
  if (typeof input.silverDelta === "number" && Number.isFinite(input.silverDelta)) {
    silver = Math.max(0, Math.round(silver + input.silverDelta));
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

  let leader = resolveLeader(pickaxeHolder, turnLeader, config);

  const arriveAtHome = (fromPlace: string) => {
    place = config.homePlace;
    hutVisitCount += 1;
    healedThisVisit = false;
    chosenPortalId = null;

    if (config.resetOnHome.runBosses) {
      beatenBossesThisRun = [];
    }
    if (config.resetOnHome.portalHold) {
      portalHoldTicks = 0;
    }
    if (config.resetOnHome.homeHold) {
      homeHoldTicks = 0;
    }
    if (!config.keepAcrossRuns.gold) gold = 0;
    if (!config.keepAcrossRuns.silver) silver = 0;
    if (!config.keepAcrossRuns.pickaxeHolder) pickaxeHolder = null;
    if (!config.keepAcrossRuns.beatenBossesForever) {
      beatenBossesForever = [];
      raidAwake = false;
    }
    if (!config.keepAcrossRuns.secretDoorOpen) {
      secretDoorOpen = false;
    }
    leader = resolveLeader(pickaxeHolder, turnLeader, config);
    events.push({ type: "placeChanged", fromPlace, toPlace: config.homePlace });
  };

  // 2. Record beaten bosses (this run + forever), wake raid, and open secret door.
  if (Array.isArray(input.bossesBeaten) && input.bossesBeaten.length > 0) {
    const runSet = new Set(beatenBossesThisRun);
    const foreverSet = new Set(beatenBossesForever);

    for (const rawId of input.bossesBeaten) {
      if (typeof rawId !== "string" || rawId.trim().length === 0) continue;
      const bossId = rawId.trim();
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

  // 3. Handle direct linked place transitions (non-portal travel like hut -> road -> stairs -> portalRoom).
  let transitionedThisTick = false;
  if (typeof input.moveToPlace === "string" && input.moveToPlace !== place) {
    const currentSpec = findPlace(config, place);
    if (currentSpec && currentSpec.links.includes(input.moveToPlace)) {
      const fromPlace = place;
      if (input.moveToPlace === config.homePlace) {
        arriveAtHome(fromPlace);
      } else {
        place = input.moveToPlace;
        chosenPortalId = null;
        portalHoldTicks = 0;
        homeHoldTicks = 0;
        healedThisVisit = false;
        events.push({ type: "placeChanged", fromPlace, toPlace: place });
      }
      transitionedThisTick = true;
    }
  }

  // 4. Handle returning home from any place via data-driven home trigger or explicit returnHome.
  const spot1 = input.standingOn?.[1] ?? null;
  const spot2 = input.standingOn?.[2] ?? null;
  const spotBySlot: Record<Slot, string | null> = { 1: spot1, 2: spot2 };

  if (!transitionedThisTick && place !== config.homePlace) {
    if (input.returnHome === true) {
      arriveAtHome(place);
      transitionedThisTick = true;
    } else {
      const homePadActive =
        config.homeTrigger === "both_on_arrival_pad"
          ? spot1 === ARRIVAL_PAD_SPOT && spot2 === ARRIVAL_PAD_SPOT
          : spotBySlot[leader] === ARRIVAL_PAD_SPOT;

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

  // 5. Handle portals: leader chooses an awake portal; both heroes must stand on it for portalHoldTicks.
  if (!transitionedThisTick) {
    const leaderSpot = spotBySlot[leader];
    const partnerSpot = spotBySlot[otherSlot(leader)];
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

      if (partnerSpot === candidatePortal.id) {
        portalHoldTicks += 1;
        if (portalHoldTicks >= config.portalHoldTicks) {
          const fromPlace = place;
          const toPlace = candidatePortal.toPlace;
          place = toPlace;
          chosenPortalId = null;
          portalHoldTicks = 0;
          homeHoldTicks = 0;
          healedThisVisit = false;
          events.push({
            type: "portalEntered",
            portalId: candidatePortal.id,
            fromPlace,
            toPlace,
            leader,
          });
          events.push({ type: "placeChanged", fromPlace, toPlace });
          if (config.leaderRule === "take_turns") {
            turnLeader = otherSlot(turnLeader);
            leader = resolveLeader(pickaxeHolder, turnLeader, config);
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
      hutVisitCount,
      healedThisVisit,
    },
    events,
  };
}

/**
 * Convenience helper matching the issue specification: records `bossId` as beaten.
 */
export function bossBeaten(
  state: JourneyState,
  bossId: string,
  config: JourneyConfig = journey,
): JourneyStepResult {
  return stepJourney(state, { bossesBeaten: [bossId] }, config);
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
 * Uses no storage APIs.
 */
export function toSave(
  state: JourneyState,
  config: JourneyConfig = journey,
): JourneySaveData {
  return {
    version: config.saveVersion,
    place: state.place,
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

/**
 * Restores a journey state from a plain JSON object (or JSON string) produced by `toSave`,
 * or rejects it with a structured reason. Uses no storage APIs.
 */
export function fromSave(
  input: unknown,
  config: JourneyConfig = journey,
): JourneyRestoreResult {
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
    return {
      ok: false,
      reason: `unsupported_save_version:${String(rec.version)}`,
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
  if (typeof rec.secretDoorOpen !== "boolean") {
    return { ok: false, reason: "invalid_secret_door_open" };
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

  const raidAwake = computeRaidAwake(beatenBossesForever, config);
  const leader = resolveLeader(rec.pickaxeHolder, rec.turnLeader, config);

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
      hutVisitCount: rec.hutVisitCount,
      healedThisVisit: rec.healedThisVisit,
    },
  };
}

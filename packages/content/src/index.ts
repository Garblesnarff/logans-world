import player from "../data/movement.json";
import sweep from "../data/trainer-sweep.json";
import miningData from "../data/mining.json";
import nubbyData from "../data/nubby.json";
import journeyData from "../data/journey.json";
import slimeData from "../data/slime.json";
import fight from "../data/tree-fight.json";

function readNumbers<K extends string>(
  name: string, input: unknown, fields: readonly K[],
): Record<K, number> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error(`${name} must be an object`);
  }
  const record = input as Record<string, unknown>;
  for (const field of fields) {
    if (!Object.hasOwn(record, field) || !Number.isFinite(record[field])) {
      throw new Error(`${name}.${field} must be a finite number`);
    }
  }
  if (Object.keys(record).length !== fields.length) throw new Error(`Unknown ${name} field`);
  if (record.version !== 1) throw new Error(`Unsupported ${name} version`);
  return { ...record } as Record<K, number>;
}

// One minute at 60 Hz is the authoring ceiling for these short actions.
const MAX_ACTION_TICKS = 3600;
const MAX_MINING_CUT_RADIUS_MM = 80;
const MAX_THROWN_CUT_RADIUS_MM = 48;
const MAX_PROP_EXTENT_MM = 4096;

function integer(value: number, field: string, minimum = 1) {
  if (!Number.isSafeInteger(value) || value < minimum) {
    throw new Error(`${field} must be an integer >= ${minimum}`);
  }
}

export function readMovement(input: unknown) {
  const m = readNumbers("movement", input, [
    "version", "walkMps", "dodgeMps", "dodgeTicks", "immuneFrom", "immuneThrough",
  ]);
  if (m.walkMps <= 0 || m.dodgeMps <= 0) throw new Error("Movement speeds must be positive");
  integer(m.dodgeTicks, "dodgeTicks", 2);
  if (m.dodgeTicks > MAX_ACTION_TICKS) throw new Error("Dodge exceeds one minute");
  integer(m.immuneFrom, "immuneFrom", 0);
  integer(m.immuneThrough, "immuneThrough", m.immuneFrom);
  // Zero remaining ticks after movement is indistinguishable from walking.
  if (m.immuneThrough >= m.dodgeTicks - 1) throw new Error("Immunity needs a visible dodge timer");
  return Object.freeze(m);
}

export function readSweep(input: unknown) {
  const s = readNumbers("trainer-sweep", input, [
    "version", "windupTicks", "activeTicks", "recoveryTicks", "radiusMetres", "arcDegrees", "damagePips",
  ]);
  for (const key of ["windupTicks", "activeTicks", "recoveryTicks", "damagePips"] as const) {
    integer(s[key], key);
  }
  if (s.windupTicks + s.activeTicks + s.recoveryTicks > MAX_ACTION_TICKS) {
    throw new Error("Sweep cycle exceeds one minute");
  }
  if (s.radiusMetres <= 0 || s.arcDegrees <= 0 || s.arcDegrees > 360) {
    throw new Error("Sweep needs positive radius and arc up to 360 degrees");
  }
  return Object.freeze(s);
}

export function readMining(input: unknown) {
  const g = readNumbers("mining", input, [
    "version",
    "windupTicks",
    "strikeTicks",
    "recoverTicks",
    "reachMetres",
    "strikeHeightMetres",
    "pickaxeCutRadiusMm",
    "thrownCutRadiusMm",
    "aimHelpReachMetres",
    "aimHelpArcDegrees",
    "rootTicksAfterPress",
    "oreSizeMm",
    "oreCutRadiusMm",
    "oreMaxIntegrity",
    "oreIntegrityLossPerHit",
    "goldPerOreCut",
    "oreBreakBonusGold",
    "pillarSizeMm",
    "pillarCutRadiusMm",
    "pillarMaxIntegrity",
    "pillarIntegrityLossPerHit",
    "pillarCoverRadiusMetres",
    "pillarCoverHeightMetres",
  ]);
  for (const key of [
    "windupTicks",
    "strikeTicks",
    "recoverTicks",
    "pickaxeCutRadiusMm",
    "thrownCutRadiusMm",
    "oreSizeMm",
    "oreCutRadiusMm",
    "oreMaxIntegrity",
    "oreIntegrityLossPerHit",
    "goldPerOreCut",
    "pillarSizeMm",
    "pillarCutRadiusMm",
    "pillarMaxIntegrity",
    "pillarIntegrityLossPerHit",
  ] as const) {
    integer(g[key], key);
  }
  integer(g.oreBreakBonusGold, "oreBreakBonusGold", 0);
  integer(g.rootTicksAfterPress, "rootTicksAfterPress", 0);
  const totalSwingTicks = g.windupTicks + g.strikeTicks + g.recoverTicks;
  if (totalSwingTicks > MAX_ACTION_TICKS) {
    throw new Error("Mining swing cycle exceeds one minute");
  }
  if (g.rootTicksAfterPress > totalSwingTicks) {
    throw new Error("rootTicksAfterPress cannot exceed total swing duration");
  }
  if (g.reachMetres <= 0 || g.reachMetres > 20) {
    throw new Error("reachMetres must be in (0, 20]");
  }
  if (g.strikeHeightMetres < 0 || g.strikeHeightMetres > 10) {
    throw new Error("strikeHeightMetres must be in [0, 10]");
  }
  if (g.aimHelpReachMetres < 0 || g.aimHelpReachMetres > 20) {
    throw new Error("aimHelpReachMetres must be in [0, 20]");
  }
  if (g.aimHelpArcDegrees < 0 || g.aimHelpArcDegrees > 360) {
    throw new Error("aimHelpArcDegrees must be in [0, 360]");
  }
  if (g.thrownCutRadiusMm > MAX_THROWN_CUT_RADIUS_MM) {
    throw new Error(`thrownCutRadiusMm cannot exceed ${MAX_THROWN_CUT_RADIUS_MM} mm`);
  }
  if (
    g.pickaxeCutRadiusMm > MAX_MINING_CUT_RADIUS_MM ||
    g.oreCutRadiusMm > MAX_MINING_CUT_RADIUS_MM ||
    g.pillarCutRadiusMm > MAX_MINING_CUT_RADIUS_MM
  ) {
    throw new Error(`Cut radii cannot exceed ${MAX_MINING_CUT_RADIUS_MM} mm`);
  }
  if (g.oreSizeMm > MAX_PROP_EXTENT_MM || g.pillarSizeMm > MAX_PROP_EXTENT_MM) {
    throw new Error(`Prop extent cannot exceed ${MAX_PROP_EXTENT_MM} mm`);
  }
  if (g.oreIntegrityLossPerHit > g.oreMaxIntegrity) {
    throw new Error("oreIntegrityLossPerHit cannot exceed oreMaxIntegrity");
  }
  if (g.pillarIntegrityLossPerHit > g.pillarMaxIntegrity) {
    throw new Error("pillarIntegrityLossPerHit cannot exceed pillarMaxIntegrity");
  }
  if (g.pillarCoverRadiusMetres <= 0 || g.pillarCoverRadiusMetres > 20) {
    throw new Error("pillarCoverRadiusMetres must be in (0, 20]");
  }
  if (g.pillarCoverHeightMetres <= 0 || g.pillarCoverHeightMetres > 10) {
    throw new Error("pillarCoverHeightMetres must be in (0, 10]");
  }
  return Object.freeze(g);
}

const MAX_REWARD_COORD_METRES = 1000;
const MAX_REWARD_RADIUS_METRES = 100;

export function readTreeFight(input: unknown) {
  const f = readNumbers("tree-fight", input, [
    "version",
    "maxHealth",
    "damagePerShot",
    "staggerTicks",
    "defeatedTicks",
    "rewardXMetres",
    "rewardZMetres",
    "rewardPickupRadiusMetres",
  ]);
  integer(f.maxHealth, "maxHealth");
  integer(f.damagePerShot, "damagePerShot");
  if (f.damagePerShot > f.maxHealth) {
    throw new Error("damagePerShot cannot exceed maxHealth");
  }
  integer(f.staggerTicks, "staggerTicks");
  integer(f.defeatedTicks, "defeatedTicks", 0);
  if (f.staggerTicks > MAX_ACTION_TICKS || f.defeatedTicks > MAX_ACTION_TICKS) {
    throw new Error("Tree fight phase exceeds one minute");
  }
  if (
    Math.abs(f.rewardXMetres) > MAX_REWARD_COORD_METRES ||
    Math.abs(f.rewardZMetres) > MAX_REWARD_COORD_METRES
  ) {
    throw new Error("Reward position exceeds arena bounds");
  }
  if (
    f.rewardPickupRadiusMetres <= 0 ||
    f.rewardPickupRadiusMetres > MAX_REWARD_RADIUS_METRES
  ) {
    throw new Error("rewardPickupRadiusMetres must be positive and bounded");
  }
  return Object.freeze(f);
}

export function readSlime(input: unknown) {
  const s = readNumbers("slime", input, [
    "version",
    "spawnXMetres",
    "spawnZMetres",
    "wakeRadiusMetres",
    "wakeTicks",
    "bodyRadiusMetres",
    "bodyHeightMetres",
    "redArcDegrees",
    "turnRateDegPerTick",
    "hopDistanceMetres",
    "hopHeightMetres",
    "hopWindupTicks",
    "hopAirTicks",
    "hopLandTicks",
    "hopCooldownTicks",
    "safeHitTicks",
    "redHitCueTicks",
    "dropSilver",
  ]);
  if (
    Math.abs(s.spawnXMetres) > MAX_REWARD_COORD_METRES ||
    Math.abs(s.spawnZMetres) > MAX_REWARD_COORD_METRES
  ) {
    throw new Error("Slime spawn position exceeds arena bounds");
  }
  if (s.wakeRadiusMetres <= 0 || s.wakeRadiusMetres > MAX_REWARD_RADIUS_METRES) {
    throw new Error("wakeRadiusMetres must be positive and bounded");
  }
  if (s.bodyRadiusMetres <= 0 || s.bodyRadiusMetres > 10) {
    throw new Error("bodyRadiusMetres must be in (0, 10]");
  }
  if (s.bodyHeightMetres <= 0 || s.bodyHeightMetres > 10) {
    throw new Error("bodyHeightMetres must be in (0, 10]");
  }
  if (s.redArcDegrees <= 0 || s.redArcDegrees > 360) {
    throw new Error("redArcDegrees must be in (0, 360]");
  }
  if (s.turnRateDegPerTick <= 0 || s.turnRateDegPerTick > 180) {
    throw new Error("turnRateDegPerTick must be in (0, 180]");
  }
  if (s.hopDistanceMetres < 0 || s.hopDistanceMetres > 20) {
    throw new Error("hopDistanceMetres must be in [0, 20]");
  }
  if (s.hopHeightMetres < 0 || s.hopHeightMetres > 10) {
    throw new Error("hopHeightMetres must be in [0, 10]");
  }
  for (const key of [
    "wakeTicks",
    "hopWindupTicks",
    "hopAirTicks",
    "hopLandTicks",
    "safeHitTicks",
    "redHitCueTicks",
  ] as const) {
    integer(s[key], key);
  }
  integer(s.hopCooldownTicks, "hopCooldownTicks", 0);
  integer(s.dropSilver, "dropSilver", 0);
  if (
    s.wakeTicks > MAX_ACTION_TICKS ||
    s.hopWindupTicks + s.hopAirTicks + s.hopLandTicks > MAX_ACTION_TICKS ||
    s.hopCooldownTicks > MAX_ACTION_TICKS ||
    s.safeHitTicks > MAX_ACTION_TICKS ||
    s.redHitCueTicks > MAX_ACTION_TICKS
  ) {
    throw new Error("Slime phase duration exceeds one minute");
  }
  return Object.freeze(s);
}

export function readNubby(input: unknown) {
  const n = readNumbers("nubby", input, [
    "version",
    "spawnXMetres",
    "spawnZMetres",
    "bodyRadiusMetres",
    "heroBodyRadiusMetres",
    "walkMps",
    "runMps",
    "followTargetSlot",
    "followDistanceMetres",
    "runThresholdMetres",
    "partySplitDistanceMetres",
    "sitWhileMining",
    "sitOffsetMetres",
    "miningRestTicks",
    "miningWatchRadiusMetres",
    "miningElbowMarginMetres",
    "basketWakeDistanceMetres",
    "warningAlarmTicksBeforeImpact",
    "punchRangeMetres",
    "punchHeightMetres",
    "punchHitTick",
    "punchTotalTicks",
    "punchCooldownTicks",
    "coinDropValue",
    "coinWalkDropTicks",
    "coinWalkDropDistanceMetres",
    "maxPunchCoinsPerEnemy",
    "coinPickupRadiusMetres",
    "coinExpiryTicks",
    "maxFloorCoins",
    "coinDropOffsetMetres",
    "scaredSpeedMps",
    "scaredMarginMetres",
    "neverHurt",
    "impCount",
  ]);
  if (
    Math.abs(n.spawnXMetres) > MAX_REWARD_COORD_METRES ||
    Math.abs(n.spawnZMetres) > MAX_REWARD_COORD_METRES
  ) {
    throw new Error("Nubby spawn position exceeds arena bounds");
  }
  if (n.bodyRadiusMetres <= 0 || n.bodyRadiusMetres > 10) {
    throw new Error("bodyRadiusMetres must be in (0, 10]");
  }
  if (n.heroBodyRadiusMetres <= 0 || n.heroBodyRadiusMetres > 10) {
    throw new Error("heroBodyRadiusMetres must be in (0, 10]");
  }
  if (n.walkMps <= 0 || n.walkMps > 50 || n.runMps <= 0 || n.runMps > 50) {
    throw new Error("Nubby speeds must be in (0, 50]");
  }
  if (n.runMps < n.walkMps) {
    throw new Error("runMps cannot be less than walkMps");
  }
  if (
    n.followTargetSlot !== 0 &&
    n.followTargetSlot !== 1 &&
    n.followTargetSlot !== 2
  ) {
    throw new Error("followTargetSlot must be 0 (party), 1, or 2");
  }
  if (n.followDistanceMetres < 0 || n.followDistanceMetres > 20) {
    throw new Error("followDistanceMetres must be in [0, 20]");
  }
  if (n.runThresholdMetres < n.followDistanceMetres || n.runThresholdMetres > 50) {
    throw new Error("runThresholdMetres must be in [followDistanceMetres, 50]");
  }
  if (n.partySplitDistanceMetres <= 0 || n.partySplitDistanceMetres > 100) {
    throw new Error("partySplitDistanceMetres must be in (0, 100]");
  }
  if (n.sitWhileMining !== 0 && n.sitWhileMining !== 1) {
    throw new Error("sitWhileMining must be 0 or 1");
  }
  if (n.sitOffsetMetres < 0 || n.sitOffsetMetres > 10) {
    throw new Error("sitOffsetMetres must be in [0, 10]");
  }
  integer(n.miningRestTicks, "miningRestTicks", 0);
  if (n.miningRestTicks > MAX_ACTION_TICKS) {
    throw new Error("miningRestTicks exceeds one minute");
  }
  if (n.miningWatchRadiusMetres <= 0 || n.miningWatchRadiusMetres > 50) {
    throw new Error("miningWatchRadiusMetres must be in (0, 50]");
  }
  if (n.miningElbowMarginMetres < 0 || n.miningElbowMarginMetres > 10) {
    throw new Error("miningElbowMarginMetres must be in [0, 10]");
  }
  if (n.basketWakeDistanceMetres <= 0 || n.basketWakeDistanceMetres > 100) {
    throw new Error("basketWakeDistanceMetres must be in (0, 100]");
  }
  integer(n.warningAlarmTicksBeforeImpact, "warningAlarmTicksBeforeImpact", 0);
  if (n.warningAlarmTicksBeforeImpact > MAX_ACTION_TICKS) {
    throw new Error("warningAlarmTicksBeforeImpact exceeds one minute");
  }
  if (n.punchRangeMetres <= 0 || n.punchRangeMetres > 10) {
    throw new Error("punchRangeMetres must be in (0, 10]");
  }
  if (n.punchHeightMetres < 0 || n.punchHeightMetres > 10) {
    throw new Error("punchHeightMetres must be in [0, 10]");
  }
  integer(n.punchHitTick, "punchHitTick", 1);
  integer(n.punchTotalTicks, "punchTotalTicks", n.punchHitTick + 1);
  integer(n.punchCooldownTicks, "punchCooldownTicks", 0);
  if (
    n.punchTotalTicks > MAX_ACTION_TICKS ||
    n.punchCooldownTicks > MAX_ACTION_TICKS
  ) {
    throw new Error("Nubby punch timing exceeds one minute");
  }
  integer(n.coinDropValue, "coinDropValue", 1);
  integer(n.coinWalkDropTicks, "coinWalkDropTicks", 1);
  if (n.coinWalkDropTicks > MAX_ACTION_TICKS * 10) {
    throw new Error("coinWalkDropTicks exceeds limit");
  }
  if (n.coinWalkDropDistanceMetres <= 0 || n.coinWalkDropDistanceMetres > 1000) {
    throw new Error("coinWalkDropDistanceMetres must be in (0, 1000]");
  }
  integer(n.maxPunchCoinsPerEnemy, "maxPunchCoinsPerEnemy", 0);
  if (n.maxPunchCoinsPerEnemy > 100) {
    throw new Error("maxPunchCoinsPerEnemy cannot exceed 100");
  }
  if (n.coinPickupRadiusMetres <= 0 || n.coinPickupRadiusMetres > 20) {
    throw new Error("coinPickupRadiusMetres must be in (0, 20]");
  }
  integer(n.coinExpiryTicks, "coinExpiryTicks", 1);
  if (n.coinExpiryTicks > MAX_ACTION_TICKS * 10) {
    throw new Error("coinExpiryTicks exceeds limit");
  }
  integer(n.maxFloorCoins, "maxFloorCoins", 1);
  if (n.maxFloorCoins > 256) {
    throw new Error("maxFloorCoins cannot exceed 256");
  }
  if (n.coinDropOffsetMetres < 0 || n.coinDropOffsetMetres > 10) {
    throw new Error("coinDropOffsetMetres must be in [0, 10]");
  }
  if (n.scaredSpeedMps <= 0 || n.scaredSpeedMps > 50) {
    throw new Error("scaredSpeedMps must be in (0, 50]");
  }
  if (n.scaredMarginMetres < 0 || n.scaredMarginMetres > 10) {
    throw new Error("scaredMarginMetres must be in [0, 10]");
  }
  if (n.neverHurt !== 0 && n.neverHurt !== 1) {
    throw new Error("neverHurt must be 0 or 1");
  }
  integer(n.impCount, "impCount", 1);
  if (n.impCount > 4) {
    throw new Error("impCount cannot exceed 4");
  }
  return Object.freeze(n);
}

export type JourneyLeaderRule = "pickaxe_holder" | "take_turns" | "lower_slot";
export type JourneyHomeTrigger = "both_on_arrival_pad" | "leader_on_arrival_pad";
export type JourneyPortalRequirement = "always" | "all_solo_bosses" | "raid_beaten";

export interface JourneyPlaceSpec {
  readonly id: string;
  readonly links: readonly string[];
}

export interface JourneyPortalSpec {
  readonly id: string;
  readonly fromPlace: string;
  readonly toPlace: string;
  readonly requires: JourneyPortalRequirement;
}

export interface JourneyResetOnHome {
  readonly runBosses: boolean;
}

export interface JourneyKeepAcrossRuns {
  readonly gold: boolean;
  readonly silver: boolean;
  readonly pickaxeHolder: boolean;
  readonly beatenBossesForever: boolean;
  readonly secretDoorOpen: boolean;
}

export interface JourneyConfig {
  readonly version: 1;
  readonly saveVersion: number;
  readonly startPlace: string;
  readonly homePlace: string;
  readonly portalRoomPlace: string;
  readonly raidPlace: string;
  readonly raidBossId: string;
  readonly secretDoorPlace: string;
  readonly leaderRule: JourneyLeaderRule;
  readonly soloPortalAllowed: boolean;
  readonly portalHoldTicks: number;
  readonly homeHoldTicks: number;
  readonly portalMatRadiusMetres: number;
  readonly homeTrigger: JourneyHomeTrigger;
  readonly maxHealthPips: number;
  readonly soloBossIds: readonly string[];
  readonly walkPath: readonly string[];
  readonly places: readonly JourneyPlaceSpec[];
  readonly portals: readonly JourneyPortalSpec[];
  readonly resetOnHome: JourneyResetOnHome;
  readonly keepAcrossRuns: JourneyKeepAcrossRuns;
}

const JOURNEY_FIELDS = [
  "version",
  "saveVersion",
  "startPlace",
  "homePlace",
  "portalRoomPlace",
  "raidPlace",
  "raidBossId",
  "secretDoorPlace",
  "leaderRule",
  "soloPortalAllowed",
  "portalHoldTicks",
  "homeHoldTicks",
  "portalMatRadiusMetres",
  "homeTrigger",
  "maxHealthPips",
  "soloBossIds",
  "walkPath",
  "places",
  "portals",
  "resetOnHome",
  "keepAcrossRuns",
] as const;

function nonEmptyString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${field} must be a non-empty string`);
  }
  return value;
}

function booleanField(record: Record<string, unknown>, key: string, name: string): boolean {
  if (!Object.hasOwn(record, key) || typeof record[key] !== "boolean") {
    throw new Error(`${name}.${key} must be a boolean`);
  }
  return record[key] as boolean;
}

export function readJourney(input: unknown): JourneyConfig {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("journey must be an object");
  }
  const record = input as Record<string, unknown>;
  for (const field of JOURNEY_FIELDS) {
    if (!Object.hasOwn(record, field)) {
      throw new Error(`journey.${field} is required`);
    }
  }
  if (Object.keys(record).length !== JOURNEY_FIELDS.length) {
    throw new Error("Unknown journey field");
  }
  if (record.version !== 1) {
    throw new Error("Unsupported journey version");
  }
  if (typeof record.saveVersion !== "number") {
    throw new Error("journey.saveVersion must be an integer >= 1");
  }
  integer(record.saveVersion, "journey.saveVersion", 1);

  const startPlace = nonEmptyString(record.startPlace, "journey.startPlace");
  const homePlace = nonEmptyString(record.homePlace, "journey.homePlace");
  const portalRoomPlace = nonEmptyString(record.portalRoomPlace, "journey.portalRoomPlace");
  const raidPlace = nonEmptyString(record.raidPlace, "journey.raidPlace");
  const raidBossId = nonEmptyString(record.raidBossId, "journey.raidBossId");
  const secretDoorPlace = nonEmptyString(record.secretDoorPlace, "journey.secretDoorPlace");

  const leaderRule = record.leaderRule;
  if (
    leaderRule !== "pickaxe_holder" &&
    leaderRule !== "take_turns" &&
    leaderRule !== "lower_slot"
  ) {
    throw new Error("journey.leaderRule must be pickaxe_holder, take_turns, or lower_slot");
  }

  const soloPortalAllowed = booleanField(record, "soloPortalAllowed", "journey");

  const homeTrigger = record.homeTrigger;
  if (
    homeTrigger !== "both_on_arrival_pad" &&
    homeTrigger !== "leader_on_arrival_pad"
  ) {
    throw new Error("journey.homeTrigger must be both_on_arrival_pad or leader_on_arrival_pad");
  }

  if (typeof record.portalHoldTicks !== "number") {
    throw new Error("journey.portalHoldTicks must be an integer >= 1");
  }
  integer(record.portalHoldTicks, "journey.portalHoldTicks", 1);
  if (record.portalHoldTicks > MAX_ACTION_TICKS) {
    throw new Error("journey.portalHoldTicks exceeds one minute");
  }

  if (typeof record.homeHoldTicks !== "number") {
    throw new Error("journey.homeHoldTicks must be an integer >= 1");
  }
  integer(record.homeHoldTicks, "journey.homeHoldTicks", 1);
  if (record.homeHoldTicks > MAX_ACTION_TICKS) {
    throw new Error("journey.homeHoldTicks exceeds one minute");
  }

  if (
    typeof record.portalMatRadiusMetres !== "number" ||
    !Number.isFinite(record.portalMatRadiusMetres) ||
    record.portalMatRadiusMetres <= 0 ||
    record.portalMatRadiusMetres > 10
  ) {
    throw new Error("journey.portalMatRadiusMetres must be a finite number in (0, 10]");
  }

  if (typeof record.maxHealthPips !== "number") {
    throw new Error("journey.maxHealthPips must be an integer >= 1");
  }
  integer(record.maxHealthPips, "journey.maxHealthPips", 1);
  if (record.maxHealthPips > 100) {
    throw new Error("journey.maxHealthPips cannot exceed 100");
  }

  if (!Array.isArray(record.soloBossIds) || record.soloBossIds.length === 0) {
    throw new Error("journey.soloBossIds must be a non-empty array");
  }
  const soloBossSet = new Set<string>();
  const soloBossIds: string[] = [];
  for (let i = 0; i < record.soloBossIds.length; i++) {
    const id = nonEmptyString(record.soloBossIds[i], `journey.soloBossIds[${i}]`);
    if (soloBossSet.has(id)) {
      throw new Error(`Duplicate solo boss id: ${id}`);
    }
    if (id === raidBossId) {
      throw new Error("raidBossId cannot also be in soloBossIds");
    }
    soloBossSet.add(id);
    soloBossIds.push(id);
  }

  if (!Array.isArray(record.places) || record.places.length === 0) {
    throw new Error("journey.places must be a non-empty array");
  }
  const placeIds = new Set<string>();
  const rawPlaces: { id: string; links: string[] }[] = [];
  const linksByPlace = new Map<string, Set<string>>();
  for (let i = 0; i < record.places.length; i++) {
    const p = record.places[i];
    if (!p || typeof p !== "object" || Array.isArray(p)) {
      throw new Error(`journey.places[${i}] must be an object`);
    }
    const pr = p as Record<string, unknown>;
    if (Object.keys(pr).length !== 2 || !Object.hasOwn(pr, "id") || !Object.hasOwn(pr, "links")) {
      throw new Error(`journey.places[${i}] must have exact keys id and links`);
    }
    const id = nonEmptyString(pr.id, `journey.places[${i}].id`);
    if (placeIds.has(id)) {
      throw new Error(`Duplicate place id: ${id}`);
    }
    if (!Array.isArray(pr.links)) {
      throw new Error(`journey.places[${i}].links must be an array`);
    }
    const links = pr.links.map((l, j) => nonEmptyString(l, `journey.places[${i}].links[${j}]`));
    placeIds.add(id);
    rawPlaces.push({ id, links });
    linksByPlace.set(id, new Set(links));
  }
  for (const p of rawPlaces) {
    for (const target of p.links) {
      if (!placeIds.has(target)) {
        throw new Error(`Place ${p.id} links to unknown place ${target}`);
      }
    }
  }
  for (const [label, placeId] of [
    ["startPlace", startPlace],
    ["homePlace", homePlace],
    ["portalRoomPlace", portalRoomPlace],
    ["raidPlace", raidPlace],
    ["secretDoorPlace", secretDoorPlace],
  ] as const) {
    if (!placeIds.has(placeId)) {
      throw new Error(`journey.${label} references unknown place ${placeId}`);
    }
  }

  if (!Array.isArray(record.walkPath) || record.walkPath.length === 0) {
    throw new Error("journey.walkPath must be a non-empty array");
  }
  const walkPath: string[] = [];
  const walkPathSet = new Set<string>();
  for (let i = 0; i < record.walkPath.length; i++) {
    const id = nonEmptyString(record.walkPath[i], `journey.walkPath[${i}]`);
    if (!placeIds.has(id)) {
      throw new Error(`journey.walkPath[${i}] references unknown place ${id}`);
    }
    if (walkPathSet.has(id)) {
      throw new Error(`Duplicate place in journey.walkPath: ${id}`);
    }
    walkPathSet.add(id);
    walkPath.push(id);
  }
  if (walkPath[0] !== homePlace) {
    throw new Error(`journey.walkPath must start at homePlace (${homePlace})`);
  }
  if (walkPath[walkPath.length - 1] !== portalRoomPlace) {
    throw new Error(`journey.walkPath must end at portalRoomPlace (${portalRoomPlace})`);
  }
  for (let i = 0; i + 1 < walkPath.length; i++) {
    const a = walkPath[i];
    const b = walkPath[i + 1];
    if (!linksByPlace.get(a)?.has(b) || !linksByPlace.get(b)?.has(a)) {
      throw new Error(`journey.walkPath step ${a} <-> ${b} must be linked by walking`);
    }
  }

  const places: readonly JourneyPlaceSpec[] = Object.freeze(
    rawPlaces.map((p) => Object.freeze({ id: p.id, links: Object.freeze([...p.links]) })),
  );

  if (!Array.isArray(record.portals) || record.portals.length === 0) {
    throw new Error("journey.portals must be a non-empty array");
  }
  const portalIds = new Set<string>();
  const outgoingPortalDestinations = new Set<string>();
  const forwardFromPortalRoom = new Set<string>();
  const returnPortalOrigins = new Set<string>();
  const portals: JourneyPortalSpec[] = [];
  let hasRaidPortal = false;
  for (let i = 0; i < record.portals.length; i++) {
    const raw = record.portals[i];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new Error(`journey.portals[${i}] must be an object`);
    }
    const pr = raw as Record<string, unknown>;
    const portalFields = ["id", "fromPlace", "toPlace", "requires"] as const;
    if (
      Object.keys(pr).length !== portalFields.length ||
      !portalFields.every((f) => Object.hasOwn(pr, f))
    ) {
      throw new Error(`journey.portals[${i}] must have exact keys id, fromPlace, toPlace, requires`);
    }
    const id = nonEmptyString(pr.id, `journey.portals[${i}].id`);
    if (id === "arrival_pad") {
      throw new Error('Portal id cannot be reserved spot "arrival_pad"');
    }
    if (portalIds.has(id)) {
      throw new Error(`Duplicate portal id: ${id}`);
    }
    const fromPlace = nonEmptyString(pr.fromPlace, `journey.portals[${i}].fromPlace`);
    const toPlace = nonEmptyString(pr.toPlace, `journey.portals[${i}].toPlace`);
    if (!placeIds.has(fromPlace) || !placeIds.has(toPlace)) {
      throw new Error(`journey.portals[${i}] references unknown place`);
    }
    if (fromPlace === toPlace) {
      throw new Error(`Portal ${id} cannot link ${fromPlace} to itself`);
    }
    if (linksByPlace.get(fromPlace)?.has(toPlace)) {
      throw new Error(`Walking link ${fromPlace} -> ${toPlace} duplicates portal ${id}`);
    }
    const req = pr.requires;
    if (req !== "always" && req !== "all_solo_bosses" && req !== "raid_beaten") {
      throw new Error(`journey.portals[${i}].requires is invalid`);
    }
    const isReturnPortal = toPlace === portalRoomPlace;
    if (isReturnPortal) {
      if (req !== "always") {
        throw new Error(`Return portal ${id} to ${portalRoomPlace} must have requires "always"`);
      }
      if (returnPortalOrigins.has(fromPlace)) {
        throw new Error(`Duplicate return portal from ${fromPlace}`);
      }
      returnPortalOrigins.add(fromPlace);
    } else {
      if (outgoingPortalDestinations.has(toPlace)) {
        throw new Error(`Duplicate portal destination: ${toPlace}`);
      }
      outgoingPortalDestinations.add(toPlace);
      if (fromPlace === portalRoomPlace) {
        forwardFromPortalRoom.add(toPlace);
      }
    }
    if (toPlace === raidPlace && req === "all_solo_bosses") {
      hasRaidPortal = true;
    }
    portalIds.add(id);
    portals.push(Object.freeze({ id, fromPlace, toPlace, requires: req }));
  }

  for (const portal of portals) {
    if (portal.toPlace === portalRoomPlace && !forwardFromPortalRoom.has(portal.fromPlace)) {
      throw new Error(`Return portal ${portal.id} from ${portal.fromPlace} has no forward portal`);
    }
  }

  if (soloBossIds.length > 1 && !hasRaidPortal) {
    throw new Error("Journey with multiple solo bosses requires a raid portal");
  }

  // A walking link must never bypass a portal into a portal-guarded place from any place
  // reachable from home without already having entered that guarded place.
  const portalsByFrom = new Map<string, JourneyPortalSpec[]>();
  for (const portal of portals) {
    const list = portalsByFrom.get(portal.fromPlace) ?? [];
    list.push(portal);
    portalsByFrom.set(portal.fromPlace, list);
  }
  for (const guarded of outgoingPortalDestinations) {
    const reachableWithoutGuarded = new Set<string>();
    const bfs: string[] = [];
    if (homePlace !== guarded) {
      reachableWithoutGuarded.add(homePlace);
      bfs.push(homePlace);
    }
    while (bfs.length > 0) {
      const curr = bfs.shift()!;
      for (const next of linksByPlace.get(curr) ?? []) {
        if (next === guarded) {
          throw new Error(`Walking link ${curr} -> ${guarded} bypasses portal`);
        }
        if (!reachableWithoutGuarded.has(next)) {
          reachableWithoutGuarded.add(next);
          bfs.push(next);
        }
      }
      for (const portal of portalsByFrom.get(curr) ?? []) {
        if (portal.toPlace !== guarded && !reachableWithoutGuarded.has(portal.toPlace)) {
          reachableWithoutGuarded.add(portal.toPlace);
          bfs.push(portal.toPlace);
        }
      }
    }
  }

  // Every place must have a way home along walking links and always-awake portals.
  const reverseWays = new Map<string, string[]>();
  for (const p of rawPlaces) {
    for (const target of p.links) {
      const list = reverseWays.get(target) ?? [];
      list.push(p.id);
      reverseWays.set(target, list);
    }
  }
  for (const portal of portals) {
    if (portal.requires === "always") {
      const list = reverseWays.get(portal.toPlace) ?? [];
      list.push(portal.fromPlace);
      reverseWays.set(portal.toPlace, list);
    }
  }
  const canReachHome = new Set<string>([homePlace]);
  const queue: string[] = [homePlace];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const prev of reverseWays.get(curr) ?? []) {
      if (!canReachHome.has(prev)) {
        canReachHome.add(prev);
        queue.push(prev);
      }
    }
  }
  for (const p of rawPlaces) {
    if (!canReachHome.has(p.id)) {
      throw new Error(`Place ${p.id} has no way home to ${homePlace}`);
    }
  }

  const rawReset = record.resetOnHome;
  if (!rawReset || typeof rawReset !== "object" || Array.isArray(rawReset)) {
    throw new Error("journey.resetOnHome must be an object");
  }
  const rr = rawReset as Record<string, unknown>;
  if (Object.keys(rr).length !== 1) {
    throw new Error("Unknown journey.resetOnHome field");
  }
  const resetOnHome: JourneyResetOnHome = Object.freeze({
    runBosses: booleanField(rr, "runBosses", "journey.resetOnHome"),
  });

  const rawKeep = record.keepAcrossRuns;
  if (!rawKeep || typeof rawKeep !== "object" || Array.isArray(rawKeep)) {
    throw new Error("journey.keepAcrossRuns must be an object");
  }
  const rk = rawKeep as Record<string, unknown>;
  if (Object.keys(rk).length !== 5) {
    throw new Error("Unknown journey.keepAcrossRuns field");
  }
  const keepAcrossRuns: JourneyKeepAcrossRuns = Object.freeze({
    gold: booleanField(rk, "gold", "journey.keepAcrossRuns"),
    silver: booleanField(rk, "silver", "journey.keepAcrossRuns"),
    pickaxeHolder: booleanField(rk, "pickaxeHolder", "journey.keepAcrossRuns"),
    beatenBossesForever: booleanField(rk, "beatenBossesForever", "journey.keepAcrossRuns"),
    secretDoorOpen: booleanField(rk, "secretDoorOpen", "journey.keepAcrossRuns"),
  });

  return Object.freeze({
    version: 1,
    saveVersion: record.saveVersion,
    startPlace,
    homePlace,
    portalRoomPlace,
    raidPlace,
    raidBossId,
    secretDoorPlace,
    leaderRule,
    soloPortalAllowed,
    portalHoldTicks: record.portalHoldTicks,
    homeHoldTicks: record.homeHoldTicks,
    portalMatRadiusMetres: record.portalMatRadiusMetres,
    homeTrigger,
    maxHealthPips: record.maxHealthPips,
    soloBossIds: Object.freeze(soloBossIds),
    walkPath: Object.freeze(walkPath),
    places,
    portals: Object.freeze(portals),
    resetOnHome,
    keepAcrossRuns,
  });
}

export const movement = readMovement(player);
export const trainerSweep = readSweep(sweep);
export const mining = readMining(miningData);
export const nubby = readNubby(nubbyData);
export const journey = readJourney(journeyData);
export const treeFight = readTreeFight(fight);
export const slime = readSlime(slimeData);

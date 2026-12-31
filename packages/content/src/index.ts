import player from "../data/movement.json";
import sweep from "../data/trainer-sweep.json";
import miningData from "../data/mining.json";
import nubbyData from "../data/nubby.json";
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
    "punchRangeMetres",
    "punchHeightMetres",
    "punchHitTick",
    "punchTotalTicks",
    "punchCooldownTicks",
    "coinDropValue",
    "coinWalkDropTicks",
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

export const movement = readMovement(player);
export const trainerSweep = readSweep(sweep);
export const mining = readMining(miningData);
export const nubby = readNubby(nubbyData);
export const treeFight = readTreeFight(fight);
export const slime = readSlime(slimeData);

import player from "../data/movement.json";
import sweep from "../data/trainer-sweep.json";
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

export const movement = readMovement(player);
export const trainerSweep = readSweep(sweep);
export const treeFight = readTreeFight(fight);

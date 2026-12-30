import rawCounterConfig from "./counter.json";
import type { CasterAim, CasterPhase, Vec2XZ } from "./caster";
import type { Player, Slot } from "./world";

// One minute at 60 Hz is the authoring ceiling shared with @logans-world/content.
const MAX_ACTION_TICKS = 3600;
const GEOMETRY_EPSILON = 1e-9;
const SLOTS: readonly Slot[] = [1, 2];

const COUNTER_FIELDS = [
  "version",
  "rearConeDegrees",
  "minPartnerRangeMetres",
  "maxPartnerRangeMetres",
  "maxShooterRangeMetres",
  "shotReleaseTicks",
  "shotCooldownTicks",
  "windowTicks",
] as const;

type CounterField = (typeof COUNTER_FIELDS)[number];

export type CounterConfig = Readonly<Record<CounterField, number>>;

function assertInteger(value: number, field: string, minimum: number): void {
  if (!Number.isSafeInteger(value) || value < minimum) {
    throw new Error(`${field} must be an integer >= ${minimum}`);
  }
}

/**
 * Validates and freezes a partner counter-shot balance record.
 */
export function readCounter(input: unknown): CounterConfig {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("counter must be an object");
  }
  const record = input as Record<string, unknown>;
  for (const field of COUNTER_FIELDS) {
    if (!Object.hasOwn(record, field) || !Number.isFinite(record[field])) {
      throw new Error(`counter.${field} must be a finite number`);
    }
  }
  if (Object.keys(record).length !== COUNTER_FIELDS.length) {
    throw new Error("Unknown counter field");
  }
  if (record.version !== 1) {
    throw new Error("Unsupported counter version");
  }

  const c = { ...record } as Record<CounterField, number>;

  if (c.rearConeDegrees <= 0 || c.rearConeDegrees > 360) {
    throw new Error("counter.rearConeDegrees must be in (0, 360]");
  }
  if (c.minPartnerRangeMetres <= 0) {
    throw new Error("counter.minPartnerRangeMetres must be positive");
  }
  if (c.maxPartnerRangeMetres <= c.minPartnerRangeMetres) {
    throw new Error(
      "counter.maxPartnerRangeMetres must be greater than minPartnerRangeMetres",
    );
  }
  if (c.maxShooterRangeMetres <= 0) {
    throw new Error("counter.maxShooterRangeMetres must be positive");
  }

  assertInteger(c.shotReleaseTicks, "shotReleaseTicks", 0);
  assertInteger(c.shotCooldownTicks, "shotCooldownTicks", 1);
  assertInteger(c.windowTicks, "windowTicks", 1);

  if (c.shotCooldownTicks <= c.shotReleaseTicks) {
    throw new Error(
      "counter.shotCooldownTicks must be greater than shotReleaseTicks",
    );
  }
  if (
    c.shotReleaseTicks > MAX_ACTION_TICKS ||
    c.shotCooldownTicks > MAX_ACTION_TICKS ||
    c.windowTicks > MAX_ACTION_TICKS
  ) {
    throw new Error("Counter timings exceed one minute");
  }

  return Object.freeze(c);
}

export const counterConfig: CounterConfig = readCounter(rawCounterConfig);

/**
 * Minimal caster snapshot required by stepCounter (CasterState satisfies this directly).
 */
export interface CasterSnapshot {
  readonly origin: Vec2XZ;
  readonly castId: number;
  readonly phase: CasterPhase;
  readonly age: number;
  readonly aim: Pick<CasterAim, "point" | "direction" | "lost">;
}

export interface CounterInput {
  readonly slot: Slot;
  /** Rising edge, consumed on one tick only. */
  readonly shootPressed: boolean;
}

export interface SlotShotState {
  readonly slot: Slot;
  /** Remaining ticks until a queued shot releases, or null if idle. */
  readonly ticksUntilRelease: number | null;
  /** Remaining ticks before this slot can begin another shot. */
  readonly cooldownTicks: number;
}

export interface CounterState {
  /** Cast IDs that have already yielded a successful partner counter-shot. */
  readonly succeededCastIds: readonly number[];
  /** Cast ID currently tracked for lost-aim window timing, or null when aim is not lost. */
  readonly lostAimCastId: number | null;
  /** Number of consecutive ticks aim.lost has been true for lostAimCastId. */
  readonly lostAimTicks: number;
  /** Per-slot shot windup and cooldown timers. */
  readonly slots: readonly SlotShotState[];
}

export type CounterMissReason =
  | "not_distracted"
  | "window_expired"
  | "already_countered"
  | "shooter_missing"
  | "shooter_out_of_range"
  | "partner_missing"
  | "partner_out_of_range"
  | "partner_not_behind";

export interface CounterShotStartEvent {
  readonly type: "shotStart";
  readonly castId: number;
  readonly shooter: Slot;
  readonly partner: Slot;
  readonly ticksUntilRelease: number;
}

export interface CounterSuccessEvent {
  readonly type: "counterSuccess";
  readonly castId: number;
  readonly shooter: Slot;
  readonly partner: Slot;
  readonly origin: Vec2XZ;
  readonly shooterPosition: Vec2XZ;
  readonly partnerPosition: Vec2XZ;
  readonly frozenFacing: Vec2XZ;
}

export interface CounterMissEvent {
  readonly type: "counterMiss";
  readonly castId: number;
  readonly shooter: Slot;
  readonly partner: Slot;
  readonly reason: CounterMissReason;
  readonly origin: Vec2XZ;
  readonly frozenFacing: Vec2XZ;
}

export type CounterEvent =
  | CounterShotStartEvent
  | CounterSuccessEvent
  | CounterMissEvent;

export interface CounterStepResult {
  readonly state: CounterState;
  readonly events: readonly CounterEvent[];
  /** Player slots currently positioned in the valid rear cone and partner range. */
  readonly rearReadySlots: readonly Slot[];
  /** True while the current cast is distracted, within windowTicks, and not yet countered. */
  readonly windowOpen: boolean;
}

export function getPartnerSlot(slot: Slot): Slot {
  return slot === 1 ? 2 : 1;
}

function normalizeDirection(direction: Vec2XZ): Vec2XZ | null {
  if (!Number.isFinite(direction.x) || !Number.isFinite(direction.z)) {
    return null;
  }
  const length = Math.hypot(direction.x, direction.z);
  if (length <= 0 || !Number.isFinite(length)) {
    return null;
  }
  return { x: direction.x / length, z: direction.z / length };
}

/**
 * Returns true when `player` sits within the configured rear cone behind the tree
 * relative to `frozenFacing` and inside [minPartnerRangeMetres, maxPartnerRangeMetres].
 */
export function isBehindTree(
  origin: Vec2XZ,
  frozenFacing: Vec2XZ,
  player: Pick<Player, "x" | "z">,
  config: CounterConfig = counterConfig,
): boolean {
  if (
    !Number.isFinite(origin.x) ||
    !Number.isFinite(origin.z) ||
    !Number.isFinite(player.x) ||
    !Number.isFinite(player.z)
  ) {
    return false;
  }

  const facing = normalizeDirection(frozenFacing);
  if (facing === null) {
    return false;
  }

  const dx = player.x - origin.x;
  const dz = player.z - origin.z;
  const dist = Math.hypot(dx, dz);

  if (
    !Number.isFinite(dist) ||
    dist <= 0 ||
    dist < config.minPartnerRangeMetres - GEOMETRY_EPSILON ||
    dist > config.maxPartnerRangeMetres + GEOMETRY_EPSILON
  ) {
    return false;
  }

  if (config.rearConeDegrees >= 360) {
    return true;
  }

  const nx = dx / dist;
  const nz = dz / dist;
  // Opposite of frozen facing is the rear axis behind the tree.
  const rearDot = -(nx * facing.x + nz * facing.z);
  const minDot =
    Math.cos((config.rearConeDegrees * Math.PI) / 360) - GEOMETRY_EPSILON;

  return rearDot >= minDot;
}

function isWithinShooterRange(
  origin: Vec2XZ,
  shooter: Pick<Player, "x" | "z">,
  config: CounterConfig,
): boolean {
  if (
    !Number.isFinite(origin.x) ||
    !Number.isFinite(origin.z) ||
    !Number.isFinite(shooter.x) ||
    !Number.isFinite(shooter.z)
  ) {
    return false;
  }
  const dist = Math.hypot(shooter.x - origin.x, shooter.z - origin.z);
  return (
    Number.isFinite(dist) &&
    dist <= config.maxShooterRangeMetres + GEOMETRY_EPSILON
  );
}

function isWithinPartnerRange(
  origin: Vec2XZ,
  partner: Pick<Player, "x" | "z">,
  config: CounterConfig,
): boolean {
  if (
    !Number.isFinite(origin.x) ||
    !Number.isFinite(origin.z) ||
    !Number.isFinite(partner.x) ||
    !Number.isFinite(partner.z)
  ) {
    return false;
  }
  const dist = Math.hypot(partner.x - origin.x, partner.z - origin.z);
  return (
    Number.isFinite(dist) &&
    dist > 0 &&
    dist >= config.minPartnerRangeMetres - GEOMETRY_EPSILON &&
    dist <= config.maxPartnerRangeMetres + GEOMETRY_EPSILON
  );
}

/**
 * Creates a fresh counter-shot state with no pending shots and no countered casts.
 * Call again on drill reset so cast ID 1 can be countered cleanly.
 */
export function createCounter(): CounterState {
  return {
    succeededCastIds: [],
    lostAimCastId: null,
    lostAimTicks: 0,
    slots: SLOTS.map((slot) => ({
      slot,
      ticksUntilRelease: null,
      cooldownTicks: 0,
    })),
  };
}

/**
 * Advances partner counter-shot timing and resolves releasing shots at 60 Hz.
 * During lost aim (within windowTicks), allows one success per cast if the OTHER
 * player is behind the tree relative to frozen facing at shot release.
 */
export function stepCounter(
  state: CounterState,
  caster: CasterSnapshot,
  players: readonly Player[],
  inputs: readonly CounterInput[] = [],
  config: CounterConfig = counterConfig,
): CounterStepResult {
  const origin: Vec2XZ = {
    x: Number.isFinite(caster.origin.x) ? caster.origin.x : 0,
    z: Number.isFinite(caster.origin.z) ? caster.origin.z : 0,
  };
  const frozenFacing = normalizeDirection(caster.aim.direction) ?? {
    x: 0,
    z: -1,
  };

  let lostAimCastId: number | null;
  let lostAimTicks: number;
  if (caster.aim.lost) {
    if (state.lostAimCastId === caster.castId) {
      lostAimCastId = caster.castId;
      lostAimTicks = state.lostAimTicks + 1;
    } else {
      lostAimCastId = caster.castId;
      lostAimTicks = 1;
    }
  } else {
    lostAimCastId = null;
    lostAimTicks = 0;
  }

  const inputBySlot = new Map<Slot, CounterInput>();
  for (const input of inputs) {
    inputBySlot.set(input.slot, input);
  }

  const playerBySlot = new Map<Slot, Player>();
  for (const player of players) {
    playerBySlot.set(player.slot, player);
  }

  const prevSlotBySlot = new Map<Slot, SlotShotState>();
  for (const entry of state.slots) {
    prevSlotBySlot.set(entry.slot, entry);
  }

  const events: CounterEvent[] = [];
  const releasingSlots: Slot[] = [];
  const nextSlots: SlotShotState[] = [];

  for (const slot of SLOTS) {
    const prev = prevSlotBySlot.get(slot) ?? {
      slot,
      ticksUntilRelease: null,
      cooldownTicks: 0,
    };

    let cooldownTicks = Math.max(0, prev.cooldownTicks - 1);
    let ticksUntilRelease = prev.ticksUntilRelease;

    if (ticksUntilRelease !== null) {
      const decremented = ticksUntilRelease - 1;
      if (decremented <= 0) {
        releasingSlots.push(slot);
        ticksUntilRelease = null;
      } else {
        ticksUntilRelease = decremented;
      }
    }

    const shootPressed = inputBySlot.get(slot)?.shootPressed === true;
    if (shootPressed && cooldownTicks === 0 && ticksUntilRelease === null) {
      const partner = getPartnerSlot(slot);
      events.push({
        type: "shotStart",
        castId: caster.castId,
        shooter: slot,
        partner,
        ticksUntilRelease: config.shotReleaseTicks,
      });

      cooldownTicks = config.shotCooldownTicks;
      if (config.shotReleaseTicks === 0) {
        releasingSlots.push(slot);
        ticksUntilRelease = null;
      } else {
        ticksUntilRelease = config.shotReleaseTicks;
      }
    }

    nextSlots.push({
      slot,
      ticksUntilRelease,
      cooldownTicks,
    });
  }

  const succeededSet = new Set<number>(state.succeededCastIds);
  const succeededCastIds: number[] = [...state.succeededCastIds];

  // Resolve all shots releasing on this tick in deterministic slot order [1, 2].
  for (const shooterSlot of releasingSlots) {
    const partnerSlot = getPartnerSlot(shooterSlot);

    let missReason: CounterMissReason | null = null;
    const shooterPlayer = playerBySlot.get(shooterSlot);
    const partnerPlayer = playerBySlot.get(partnerSlot);

    if (!caster.aim.lost) {
      missReason = "not_distracted";
    } else if (lostAimTicks > config.windowTicks) {
      missReason = "window_expired";
    } else if (succeededSet.has(caster.castId)) {
      missReason = "already_countered";
    } else if (
      !shooterPlayer ||
      !Number.isFinite(shooterPlayer.x) ||
      !Number.isFinite(shooterPlayer.z)
    ) {
      missReason = "shooter_missing";
    } else if (!isWithinShooterRange(origin, shooterPlayer, config)) {
      missReason = "shooter_out_of_range";
    } else if (
      !partnerPlayer ||
      !Number.isFinite(partnerPlayer.x) ||
      !Number.isFinite(partnerPlayer.z)
    ) {
      missReason = "partner_missing";
    } else if (!isWithinPartnerRange(origin, partnerPlayer, config)) {
      missReason = "partner_out_of_range";
    } else if (!isBehindTree(origin, frozenFacing, partnerPlayer, config)) {
      missReason = "partner_not_behind";
    }

    if (missReason !== null) {
      events.push({
        type: "counterMiss",
        castId: caster.castId,
        shooter: shooterSlot,
        partner: partnerSlot,
        reason: missReason,
        origin,
        frozenFacing,
      });
    } else {
      succeededSet.add(caster.castId);
      succeededCastIds.push(caster.castId);
      events.push({
        type: "counterSuccess",
        castId: caster.castId,
        shooter: shooterSlot,
        partner: partnerSlot,
        origin,
        shooterPosition: { x: shooterPlayer!.x, z: shooterPlayer!.z },
        partnerPosition: { x: partnerPlayer!.x, z: partnerPlayer!.z },
        frozenFacing,
      });
    }
  }

  const rearReadySlots: Slot[] = [];
  if (caster.aim.lost) {
    for (const slot of SLOTS) {
      const player = playerBySlot.get(slot);
      if (player && isBehindTree(origin, frozenFacing, player, config)) {
        rearReadySlots.push(slot);
      }
    }
  }

  const windowOpen =
    caster.aim.lost &&
    lostAimTicks <= config.windowTicks &&
    !succeededSet.has(caster.castId);

  return {
    state: {
      succeededCastIds,
      lostAimCastId,
      lostAimTicks,
      slots: nextSlots,
    },
    events,
    rearReadySlots,
    windowOpen,
  };
}

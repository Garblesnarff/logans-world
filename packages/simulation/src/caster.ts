import rawCasterConfig from "../../content/data/caster.json";
import type { Player, Slot } from "./world";

// One minute at 60 Hz is the authoring ceiling shared with @logans-world/content.
const MAX_ACTION_TICKS = 3600;
const RAD_TO_DEG = 180 / Math.PI;
const DEFAULT_DIRECTION: Vec2XZ = { x: 0, z: -1 };
const SLOTS: readonly Slot[] = [1, 2];

const CASTER_FIELDS = [
  "version",
  "windupTicks",
  "releaseTicks",
  "recoveryTicks",
  "minCircleRadiusMetres",
  "maxCircleRadiusMetres",
  "requiredArcDegrees",
  "minStepArcDegrees",
  "maxStepArcDegrees",
] as const;

type CasterField = (typeof CASTER_FIELDS)[number];

export type CasterConfig = Readonly<Record<CasterField, number>>;

function assertPositiveInt(value: number, field: string) {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error(`${field} must be an integer >= 1`);
  }
}

/**
 * Validates and freezes a casting tree balance record (matching @logans-world/content rules).
 */
export function readCaster(input: unknown): CasterConfig {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("caster must be an object");
  }
  const record = input as Record<string, unknown>;
  for (const field of CASTER_FIELDS) {
    if (!Object.hasOwn(record, field) || !Number.isFinite(record[field])) {
      throw new Error(`caster.${field} must be a finite number`);
    }
  }
  if (Object.keys(record).length !== CASTER_FIELDS.length) {
    throw new Error("Unknown caster field");
  }
  if (record.version !== 1) {
    throw new Error("Unsupported caster version");
  }

  const c = { ...record } as Record<CasterField, number>;

  assertPositiveInt(c.windupTicks, "windupTicks");
  assertPositiveInt(c.releaseTicks, "releaseTicks");
  assertPositiveInt(c.recoveryTicks, "recoveryTicks");

  if (c.windupTicks + c.releaseTicks + c.recoveryTicks > MAX_ACTION_TICKS) {
    throw new Error("Caster cycle exceeds one minute");
  }
  if (c.minCircleRadiusMetres <= 0) {
    throw new Error("minCircleRadiusMetres must be positive");
  }
  if (c.maxCircleRadiusMetres <= c.minCircleRadiusMetres) {
    throw new Error(
      "maxCircleRadiusMetres must be greater than minCircleRadiusMetres",
    );
  }
  if (c.requiredArcDegrees <= 0 || c.requiredArcDegrees > 720) {
    throw new Error("requiredArcDegrees must be in (0, 720]");
  }
  if (c.minStepArcDegrees < 0) {
    throw new Error("minStepArcDegrees must be >= 0");
  }
  if (c.minStepArcDegrees >= c.requiredArcDegrees) {
    throw new Error("minStepArcDegrees must be less than requiredArcDegrees");
  }
  if (c.maxStepArcDegrees <= c.minStepArcDegrees || c.maxStepArcDegrees >= 180) {
    throw new Error(
      "maxStepArcDegrees must be strictly between minStepArcDegrees and 180",
    );
  }

  return Object.freeze(c);
}

export const casterConfig: CasterConfig = readCaster(rawCasterConfig);

export const CASTER_WINDUP_START = 0;
export const CASTER_WINDUP_END = casterConfig.windupTicks - 1;
export const CASTER_RELEASE_START = casterConfig.windupTicks;
export const CASTER_RELEASE_END =
  casterConfig.windupTicks + casterConfig.releaseTicks - 1;
export const CASTER_RECOVERY_START =
  casterConfig.windupTicks + casterConfig.releaseTicks;
export const CASTER_RECOVERY_END =
  casterConfig.windupTicks +
  casterConfig.releaseTicks +
  casterConfig.recoveryTicks -
  1;
export const CASTER_CYCLE_TICKS =
  casterConfig.windupTicks +
  casterConfig.releaseTicks +
  casterConfig.recoveryTicks;

export type CasterPhase = "windup" | "release" | "recovery";

export interface Vec2XZ {
  readonly x: number;
  readonly z: number;
}

export interface CasterAim {
  /** World XZ point the tree is aiming at (tracks nearest player, or frozen stale point on aim loss / release). */
  readonly point: Vec2XZ;
  /** Unit direction vector from origin toward aim.point on the world XZ plane. */
  readonly direction: Vec2XZ;
  /** Slot being tracked when this aim was captured, or null if no valid player was present. */
  readonly targetSlot: Slot | null;
  /** True once both players confused the tree during this cast and froze its stale aim point. */
  readonly lost: boolean;
}

export interface SlotCircleProgress {
  readonly slot: Slot;
  /** Last valid angle in radians while inside [minCircleRadiusMetres, maxCircleRadiusMetres], or null. */
  readonly lastAngleRadians: number | null;
  /** Cumulative signed angular travel in degrees during the current windup. */
  readonly signedArcDegrees: number;
}

export interface CasterState {
  /** Casting tree foot position in world metres (XZ plane). */
  readonly origin: Vec2XZ;
  /** 1-based cast identifier incremented each time a new windup starts at age 0 (0 before first step). */
  readonly castId: number;
  /** Phase of the most recently evaluated tick (defaults to "windup" before first step). */
  readonly phase: CasterPhase;
  /** Evaluated age within the cast cycle (0..cycleTicks - 1), or -1 before the first step. */
  readonly age: number;
  /** Current aim point, unit direction, target slot, and stale/lost status. */
  readonly aim: CasterAim;
  /** Per-slot circling progress during the active windup. */
  readonly circleProgress: readonly SlotCircleProgress[];
}

export interface CasterPhaseEvent {
  readonly type: "phase";
  readonly castId: number;
  readonly phase: CasterPhase;
  readonly age: number;
  readonly origin: Vec2XZ;
  readonly aim: CasterAim;
}

export interface CasterLoseAimEvent {
  readonly type: "loseAim";
  readonly castId: number;
  readonly phase: "windup";
  readonly age: number;
  readonly origin: Vec2XZ;
  readonly aim: CasterAim;
}

export interface CasterReleaseEvent {
  readonly type: "release";
  readonly castId: number;
  readonly phase: "release";
  readonly age: number;
  readonly origin: Vec2XZ;
  readonly aim: CasterAim;
  readonly stale: boolean;
}

export type CasterEvent =
  | CasterPhaseEvent
  | CasterLoseAimEvent
  | CasterReleaseEvent;

export interface CasterStepResult {
  readonly caster: CasterState;
  readonly castId: number;
  readonly phase: CasterPhase;
  readonly age: number;
  readonly aim: CasterAim;
  readonly events: readonly CasterEvent[];
}

function getPhaseBounds(config: CasterConfig) {
  const windupStart = 0;
  const windupEnd = config.windupTicks - 1;
  const releaseStart = config.windupTicks;
  const releaseEnd = config.windupTicks + config.releaseTicks - 1;
  const recoveryStart = config.windupTicks + config.releaseTicks;
  const recoveryEnd =
    config.windupTicks + config.releaseTicks + config.recoveryTicks - 1;

  return {
    windupStart,
    windupEnd,
    releaseStart,
    releaseEnd,
    recoveryStart,
    recoveryEnd,
  };
}

function phaseForAge(age: number, config: CasterConfig): CasterPhase {
  const { windupEnd, releaseEnd } = getPhaseBounds(config);
  if (age <= windupEnd) {
    return "windup";
  }
  if (age <= releaseEnd) {
    return "release";
  }
  return "recovery";
}

function wrapAngleRadians(delta: number): number {
  let wrapped = delta;
  while (wrapped > Math.PI) wrapped -= 2 * Math.PI;
  while (wrapped <= -Math.PI) wrapped += 2 * Math.PI;
  return wrapped;
}

function createEmptyCircleProgress(): SlotCircleProgress[] {
  return SLOTS.map((slot) => ({
    slot,
    lastAngleRadians: null,
    signedArcDegrees: 0,
  }));
}

function cloneAim(aim: CasterAim, lost = aim.lost): CasterAim {
  return {
    point: { x: aim.point.x, z: aim.point.z },
    direction: { x: aim.direction.x, z: aim.direction.z },
    targetSlot: aim.targetSlot,
    lost,
  };
}

function trackNearestPlayer(
  origin: Vec2XZ,
  players: readonly Player[],
  fallbackAim: CasterAim,
): CasterAim {
  let nearest: Player | null = null;
  let nearestDistSq = Number.POSITIVE_INFINITY;

  for (const player of players) {
    if (!Number.isFinite(player.x) || !Number.isFinite(player.z)) {
      continue;
    }

    const dx = player.x - origin.x;
    const dz = player.z - origin.z;
    const distSq = dx * dx + dz * dz;

    if (
      nearest === null ||
      distSq < nearestDistSq ||
      (distSq === nearestDistSq && player.slot < nearest.slot)
    ) {
      nearest = player;
      nearestDistSq = distSq;
    }
  }

  if (nearest === null) {
    return cloneAim(fallbackAim, false);
  }

  const dx = nearest.x - origin.x;
  const dz = nearest.z - origin.z;
  const dist = Math.hypot(dx, dz);

  const direction: Vec2XZ =
    dist > 0 && Number.isFinite(dist)
      ? { x: dx / dist, z: dz / dist }
      : { x: fallbackAim.direction.x, z: fallbackAim.direction.z };

  return {
    point: { x: nearest.x, z: nearest.z },
    direction,
    targetSlot: nearest.slot,
    lost: false,
  };
}

function updateCircleProgress(
  previous: readonly SlotCircleProgress[],
  origin: Vec2XZ,
  players: readonly Player[],
  config: CasterConfig,
): SlotCircleProgress[] {
  const playerBySlot = new Map<Slot, Player>();
  for (const player of players) {
    playerBySlot.set(player.slot, player);
  }

  const prevBySlot = new Map<Slot, SlotCircleProgress>();
  for (const entry of previous) {
    prevBySlot.set(entry.slot, entry);
  }

  return SLOTS.map((slot) => {
    const prev = prevBySlot.get(slot) ?? {
      slot,
      lastAngleRadians: null,
      signedArcDegrees: 0,
    };
    const player = playerBySlot.get(slot);

    if (
      !player ||
      !Number.isFinite(player.x) ||
      !Number.isFinite(player.z)
    ) {
      return {
        slot,
        lastAngleRadians: null,
        signedArcDegrees: prev.signedArcDegrees,
      };
    }

    const dx = player.x - origin.x;
    const dz = player.z - origin.z;
    const dist = Math.hypot(dx, dz);

    // Ignore positions too close to the trunk (angle discontinuity) or beyond circling range.
    if (
      !Number.isFinite(dist) ||
      dist < config.minCircleRadiusMetres ||
      dist > config.maxCircleRadiusMetres
    ) {
      return {
        slot,
        lastAngleRadians: null,
        signedArcDegrees: prev.signedArcDegrees,
      };
    }

    const currentAngle = Math.atan2(dz, dx);

    if (prev.lastAngleRadians === null) {
      return {
        slot,
        lastAngleRadians: currentAngle,
        signedArcDegrees: prev.signedArcDegrees,
      };
    }

    const deltaDegrees =
      wrapAngleRadians(currentAngle - prev.lastAngleRadians) * RAD_TO_DEG;
    const absDelta = Math.abs(deltaDegrees);

    // Ignore sub-threshold stationary jitter without drifting the reference angle.
    if (absDelta < config.minStepArcDegrees) {
      return {
        slot,
        lastAngleRadians: prev.lastAngleRadians,
        signedArcDegrees: prev.signedArcDegrees,
      };
    }

    // Ignore discontinuous single-tick angular jumps (e.g. snapping across the trunk).
    if (absDelta > config.maxStepArcDegrees) {
      return {
        slot,
        lastAngleRadians: currentAngle,
        signedArcDegrees: prev.signedArcDegrees,
      };
    }

    return {
      slot,
      lastAngleRadians: currentAngle,
      signedArcDegrees: prev.signedArcDegrees + deltaDegrees,
    };
  });
}

function bothPlayersConfusedCaster(
  progress: readonly SlotCircleProgress[],
  config: CasterConfig,
): boolean {
  let satisfied = 0;
  for (const entry of progress) {
    // Allow for accumulated atan2 rounding at the exact arc boundary.
    if (Math.abs(entry.signedArcDegrees) + 1e-9 >= config.requiredArcDegrees) {
      satisfied += 1;
    }
  }
  return satisfied === SLOTS.length;
}

/**
 * Creates a casting tree simulation state anchored at world XZ (x, z).
 * The first call to stepCaster evaluates windup tick 0 of cast 1.
 */
export function createCaster(x: number, z: number): CasterState {
  const origin: Vec2XZ = {
    x: Number.isFinite(x) ? x : 0,
    z: Number.isFinite(z) ? z : 0,
  };

  return {
    origin,
    castId: 0,
    phase: "windup",
    age: -1,
    aim: {
      point: {
        x: origin.x + DEFAULT_DIRECTION.x,
        z: origin.z + DEFAULT_DIRECTION.z,
      },
      direction: { ...DEFAULT_DIRECTION },
      targetSlot: null,
      lost: false,
    },
    circleProgress: createEmptyCircleProgress(),
  };
}

/**
 * Advances the casting tree by one 60 Hz tick using post-movement Player positions.
 * Tracks the nearest player (lower slot wins ties) during windup unless both players
 * independently accumulate enough angular travel inside the configured radius band,
 * in which case one loseAim event is emitted, the last aim point freezes, and release
 * fires toward that stale point.
 */
export function stepCaster(
  caster: CasterState,
  players: readonly Player[],
  config: CasterConfig = casterConfig,
): CasterStepResult {
  const bounds = getPhaseBounds(config);
  const startingNewCast = caster.age < 0 || caster.age >= bounds.recoveryEnd;
  const age = startingNewCast ? bounds.windupStart : caster.age + 1;
  const castId = startingNewCast ? caster.castId + 1 : caster.castId;
  const phase = phaseForAge(age, config);

  const origin: Vec2XZ = { x: caster.origin.x, z: caster.origin.z };
  const events: CasterEvent[] = [];

  let aim: CasterAim;
  let circleProgress: SlotCircleProgress[];

  if (phase === "windup") {
    if (startingNewCast) {
      // Fresh cast: reset confusion and circling accumulators, sample initial angles, track nearest.
      circleProgress = updateCircleProgress(
        createEmptyCircleProgress(),
        origin,
        players,
        config,
      );
      aim = trackNearestPlayer(origin, players, caster.aim);
    } else if (caster.aim.lost) {
      // Already lost aim earlier in this windup: stay frozen at stale point.
      circleProgress = caster.circleProgress.map((entry) => ({ ...entry }));
      aim = cloneAim(caster.aim, true);
    } else {
      circleProgress = updateCircleProgress(
        caster.circleProgress,
        origin,
        players,
        config,
      );

      if (bothPlayersConfusedCaster(circleProgress, config)) {
        // Freeze the last valid tracked aim point and emit a single loseAim cue.
        aim = cloneAim(caster.aim, true);
        events.push({
          type: "loseAim",
          castId,
          phase: "windup",
          age,
          origin,
          aim,
        });
      } else {
        aim = trackNearestPlayer(origin, players, caster.aim);
      }
    }
  } else {
    // Release and recovery hold the locked aim point (live end-of-windup or frozen stale point).
    circleProgress = caster.circleProgress.map((entry) => ({ ...entry }));
    aim = cloneAim(caster.aim, caster.aim.lost);
  }

  if (
    age === bounds.windupStart ||
    age === bounds.releaseStart ||
    age === bounds.recoveryStart
  ) {
    events.unshift({
      type: "phase",
      castId,
      phase,
      age,
      origin,
      aim,
    });
  }

  if (age === bounds.releaseStart) {
    events.push({
      type: "release",
      castId,
      phase: "release",
      age,
      origin,
      aim,
      stale: aim.lost,
    });
  }

  const nextCaster: CasterState = {
    origin,
    castId,
    phase,
    age,
    aim,
    circleProgress,
  };

  return {
    caster: nextCaster,
    castId,
    phase,
    age,
    aim,
    events,
  };
}

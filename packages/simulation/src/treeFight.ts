import { treeFight } from "@logans-world/content";
import type { Vec2XZ } from "./caster";
import type { CounterEvent, CounterSuccessEvent } from "./counter";
import type { Player, Slot } from "./world";

const GEOMETRY_EPSILON = 1e-9;

export type TreeFightConfig = typeof treeFight;

export type TreeFightPhase =
  | "fighting"
  | "staggered"
  | "defeated"
  | "rewardReady"
  | "rewardTaken";

export type TreeShotRejectReason =
  | "not_counter_success"
  | "malformed_shot"
  | "duplicate_shot"
  | "staggered"
  | "already_defeated";

/**
 * Partner counter-shot input accepted by stepTreeFight.
 * CounterSuccessEvent from counter.ts satisfies this directly (defaulting id to `cast-${castId}`).
 */
export interface TreeFightShot {
  readonly type: "counterSuccess";
  readonly id?: string;
  readonly castId: number;
  readonly shooter: Slot;
  readonly partner: Slot;
}

export type TreeFightShotInput = CounterEvent | TreeFightShot;

export interface TreeReward {
  readonly position: Vec2XZ;
  readonly pickupRadiusMetres: number;
  readonly takenBy: Slot | null;
}

export interface TreeFightState {
  readonly phase: TreeFightPhase;
  readonly health: number;
  readonly maxHealth: number;
  /** True only during "fighting"; false while staggered, defeated, rewardReady, or rewardTaken. */
  readonly canAim: boolean;
  /** Remaining ticks in the current timed phase ("staggered" or "defeated"), or 0. */
  readonly phaseTicksRemaining: number;
  /** Reward dropped on defeat; null before defeat. */
  readonly reward: TreeReward | null;
  /** Becomes true after "rewardTaken" without requiring a player defeat. */
  readonly rematchAvailable: boolean;
  /** Consumed counterSuccess shot IDs (accepted or rejected during stagger/defeat) so rejected IDs stay rejected. */
  readonly consumedShotIds: readonly string[];
}

export interface TreeFightPhaseEvent {
  readonly type: "phase";
  readonly phase: TreeFightPhase;
  readonly health: number;
  readonly maxHealth: number;
  readonly canAim: boolean;
}

export interface TreeFightShotAcceptedEvent {
  readonly type: "shotAccepted";
  readonly id: string;
  readonly castId: number;
  readonly shooter: Slot;
  readonly partner: Slot;
  readonly damage: number;
  readonly health: number;
  readonly maxHealth: number;
}

export interface TreeFightShotRejectedEvent {
  readonly type: "shotRejected";
  readonly id: string | null;
  readonly castId: number | null;
  readonly shooter: Slot | null;
  readonly partner: Slot | null;
  readonly reason: TreeShotRejectReason;
}

export interface TreeFightDefeatedEvent {
  readonly type: "defeated";
  readonly id: string;
  readonly castId: number;
  readonly shooter: Slot;
  readonly partner: Slot;
  readonly rewardPosition: Vec2XZ;
  readonly rewardPickupRadiusMetres: number;
}

export interface TreeFightRewardTakenEvent {
  readonly type: "rewardTaken";
  readonly slot: Slot;
  readonly position: Vec2XZ;
}

export type TreeFightEvent =
  | TreeFightPhaseEvent
  | TreeFightShotAcceptedEvent
  | TreeFightShotRejectedEvent
  | TreeFightDefeatedEvent
  | TreeFightRewardTakenEvent;

export interface TreeFightStepResult {
  readonly state: TreeFightState;
  readonly events: readonly TreeFightEvent[];
}

export interface TreeFightTickInput {
  readonly players: readonly Player[];
  readonly shots?: readonly TreeFightShotInput[];
}

interface NormalizedShot {
  readonly id: string;
  readonly castId: number;
  readonly shooter: Slot;
  readonly partner: Slot;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isValidSlot(value: unknown): value is Slot {
  return value === 1 || value === 2;
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function extractRejectMetadata(raw: unknown): {
  id: string | null;
  castId: number | null;
  shooter: Slot | null;
  partner: Slot | null;
} {
  const obj = isPlainObject(raw) ? raw : null;
  const castId =
    obj && typeof obj.castId === "number" && Number.isSafeInteger(obj.castId)
      ? obj.castId
      : null;
  const id =
    obj && typeof obj.id === "string" && obj.id.trim().length > 0
      ? obj.id
      : castId !== null && castId >= 1
        ? `cast-${castId}`
        : null;
  const shooter = obj && isValidSlot(obj.shooter) ? obj.shooter : null;
  const partner = obj && isValidSlot(obj.partner) ? obj.partner : null;
  return { id, castId, shooter, partner };
}

function resolveShot(
  raw: unknown,
): { ok: true; shot: NormalizedShot } | { ok: false; reason: "not_counter_success" | "malformed_shot" } {
  if (!isPlainObject(raw)) {
    return { ok: false, reason: "malformed_shot" };
  }

  // Strictly require type === "counterSuccess" so raw counter.ts events (shotStart, counterMiss)
  // can never accidentally damage the tree.
  if (raw.type !== "counterSuccess") {
    return { ok: false, reason: "not_counter_success" };
  }

  const castId = raw.castId;
  const shooter = raw.shooter;
  const partner = raw.partner;

  if (
    typeof castId !== "number" ||
    !Number.isSafeInteger(castId) ||
    castId < 1
  ) {
    return { ok: false, reason: "malformed_shot" };
  }
  if (!isValidSlot(shooter) || !isValidSlot(partner)) {
    return { ok: false, reason: "malformed_shot" };
  }

  let id: string;
  if (raw.id !== undefined) {
    if (typeof raw.id !== "string" || raw.id.trim().length === 0) {
      return { ok: false, reason: "malformed_shot" };
    }
    id = raw.id;
  } else {
    id = `cast-${castId}`;
  }

  return { ok: true, shot: { id, castId, shooter, partner } };
}

/**
 * Extracts CounterSuccessEvents from counter.ts into TreeFightShot records
 * with deterministic `cast-${castId}` IDs.
 */
export function extractCounterShots(
  events: readonly CounterEvent[],
): Array<CounterSuccessEvent & { readonly id: string }> {
  const shots: Array<CounterSuccessEvent & { readonly id: string }> = [];
  for (const event of events) {
    if (event.type === "counterSuccess") {
      shots.push({
        ...event,
        id: `cast-${event.castId}`,
      });
    }
  }
  return shots;
}

/**
 * Creates the initial casting tree fight state from validated @logans-world/content data.
 */
export function createTreeFight(
  config: TreeFightConfig = treeFight,
): TreeFightState {
  return {
    phase: "fighting",
    health: config.maxHealth,
    maxHealth: config.maxHealth,
    canAim: true,
    phaseTicksRemaining: 0,
    reward: null,
    rematchAvailable: false,
    consumedShotIds: [],
  };
}

/**
 * Resets the casting tree fight back to the exact initial state.
 */
export function resetTreeFight(
  config: TreeFightConfig = treeFight,
): TreeFightState {
  return createTreeFight(config);
}

/**
 * Advances the casting tree's health, stagger, defeat, and reward pickup state machine
 * by one 60 Hz tick without mutating any inputs.
 *
 * Accepts raw counter.ts event arrays safely: any event whose `type` is not
 * `"counterSuccess"` is rejected with `"not_counter_success"` without consuming its ID.
 */
export function stepTreeFight(
  state: TreeFightState,
  players: readonly Player[],
  shots: readonly TreeFightShotInput[] = [],
  config: TreeFightConfig = treeFight,
): TreeFightStepResult {
  let phase: TreeFightPhase = state.phase;
  let health = state.health;
  const maxHealth = state.maxHealth;
  let canAim = state.canAim;
  let phaseTicksRemaining = state.phaseTicksRemaining;
  let reward: TreeReward | null = state.reward
    ? {
        position: { x: state.reward.position.x, z: state.reward.position.z },
        pickupRadiusMetres: state.reward.pickupRadiusMetres,
        takenBy: state.reward.takenBy,
      }
    : null;
  let rematchAvailable = state.rematchAvailable;
  const consumedShotIds: string[] = [...state.consumedShotIds];
  const consumedSet = new Set<string>(consumedShotIds);
  const events: TreeFightEvent[] = [];

  // 1. Advance timed phases ("staggered" -> "fighting", "defeated" -> "rewardReady").
  if (phase === "staggered") {
    phaseTicksRemaining = Math.max(0, phaseTicksRemaining - 1);
    if (phaseTicksRemaining === 0) {
      phase = "fighting";
      canAim = true;
      events.push({
        type: "phase",
        phase,
        health,
        maxHealth,
        canAim,
      });
    }
  } else if (phase === "defeated") {
    phaseTicksRemaining = Math.max(0, phaseTicksRemaining - 1);
    if (phaseTicksRemaining === 0) {
      phase = "rewardReady";
      canAim = false;
      events.push({
        type: "phase",
        phase,
        health,
        maxHealth,
        canAim,
      });
    }
  }

  // 2. Process incoming partner counter-shots in deterministic numeric order.
  if (Array.isArray(shots) && shots.length > 0) {
    const validShots: NormalizedShot[] = [];

    for (const rawShot of shots) {
      const resolved = resolveShot(rawShot);
      if (!resolved.ok) {
        const meta = extractRejectMetadata(rawShot);
        events.push({
          type: "shotRejected",
          id: meta.id,
          castId: meta.castId,
          shooter: meta.shooter,
          partner: meta.partner,
          reason: resolved.reason,
        });
      } else {
        validShots.push(resolved.shot);
      }
    }

    // Sort by numeric castId first (so cast-9 precedes cast-10), then shooter, partner, id.
    validShots.sort((a, b) => {
      return (
        a.castId - b.castId ||
        a.shooter - b.shooter ||
        a.partner - b.partner ||
        compareStrings(a.id, b.id)
      );
    });

    for (const shot of validShots) {
      if (consumedSet.has(shot.id)) {
        events.push({
          type: "shotRejected",
          id: shot.id,
          castId: shot.castId,
          shooter: shot.shooter,
          partner: shot.partner,
          reason: "duplicate_shot",
        });
        continue;
      }

      // Consume valid counterSuccess IDs so rejected shots during stagger/defeat stay rejected.
      consumedSet.add(shot.id);
      consumedShotIds.push(shot.id);

      if (
        phase === "defeated" ||
        phase === "rewardReady" ||
        phase === "rewardTaken"
      ) {
        events.push({
          type: "shotRejected",
          id: shot.id,
          castId: shot.castId,
          shooter: shot.shooter,
          partner: shot.partner,
          reason: "already_defeated",
        });
        continue;
      }

      if (phase === "staggered") {
        events.push({
          type: "shotRejected",
          id: shot.id,
          castId: shot.castId,
          shooter: shot.shooter,
          partner: shot.partner,
          reason: "staggered",
        });
        continue;
      }

      // Accepted shot during "fighting"
      health = Math.max(0, health - config.damagePerShot);

      events.push({
        type: "shotAccepted",
        id: shot.id,
        castId: shot.castId,
        shooter: shot.shooter,
        partner: shot.partner,
        damage: config.damagePerShot,
        health,
        maxHealth,
      });

      if (health === 0) {
        const rewardPosition: Vec2XZ = {
          x: config.rewardXMetres,
          z: config.rewardZMetres,
        };
        reward = {
          position: rewardPosition,
          pickupRadiusMetres: config.rewardPickupRadiusMetres,
          takenBy: null,
        };
        canAim = false;

        events.push({
          type: "defeated",
          id: shot.id,
          castId: shot.castId,
          shooter: shot.shooter,
          partner: shot.partner,
          rewardPosition,
          rewardPickupRadiusMetres: config.rewardPickupRadiusMetres,
        });

        if (config.defeatedTicks === 0) {
          phase = "rewardReady";
          phaseTicksRemaining = 0;
        } else {
          phase = "defeated";
          phaseTicksRemaining = config.defeatedTicks;
        }

        events.push({
          type: "phase",
          phase,
          health,
          maxHealth,
          canAim,
        });
      } else {
        phase = "staggered";
        canAim = false;
        phaseTicksRemaining = config.staggerTicks;
        events.push({
          type: "phase",
          phase,
          health,
          maxHealth,
          canAim,
        });
      }
    }
  }

  // 3. Check reward pickup once in "rewardReady" (only valid player slots 1 and 2; lower slot wins ties).
  if (phase === "rewardReady" && reward !== null && reward.takenBy === null) {
    const validPlayers = players
      .filter((player) => isValidSlot(player.slot))
      .sort((a, b) => a.slot - b.slot);

    for (const player of validPlayers) {
      if (!Number.isFinite(player.x) || !Number.isFinite(player.z)) {
        continue;
      }
      const dist = Math.hypot(
        player.x - reward.position.x,
        player.z - reward.position.z,
      );
      if (
        Number.isFinite(dist) &&
        dist <= reward.pickupRadiusMetres + GEOMETRY_EPSILON
      ) {
        reward = {
          position: { x: reward.position.x, z: reward.position.z },
          pickupRadiusMetres: reward.pickupRadiusMetres,
          takenBy: player.slot,
        };
        phase = "rewardTaken";
        canAim = false;
        rematchAvailable = true;

        events.push({
          type: "rewardTaken",
          slot: player.slot,
          position: reward.position,
        });
        events.push({
          type: "phase",
          phase,
          health,
          maxHealth,
          canAim,
        });
        break;
      }
    }
  }

  return {
    state: {
      phase,
      health,
      maxHealth,
      canAim,
      phaseTicksRemaining,
      reward,
      rematchAvailable,
      consumedShotIds,
    },
    events,
  };
}

/**
 * Replays a recorded sequence of per-tick inputs from the initial state,
 * returning the resulting state and full event log.
 */
export function replayTreeFight(
  ticks: readonly TreeFightTickInput[],
  config: TreeFightConfig = treeFight,
): TreeFightStepResult {
  let state = createTreeFight(config);
  const allEvents: TreeFightEvent[] = [];

  for (const tick of ticks) {
    const step = stepTreeFight(state, tick.players, tick.shots ?? [], config);
    state = step.state;
    allEvents.push(...step.events);
  }

  return {
    state,
    events: allEvents,
  };
}

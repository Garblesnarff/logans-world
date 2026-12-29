import { movement } from "@logans-world/content";
import rawProjectileConfig from "./projectile.json";
import type {
  CasterAim,
  CasterEvent,
  CasterReleaseEvent,
  Vec2XZ,
} from "./caster";
import { getDodgeAge, isDodgeImmune, type MovementConfig } from "./sweep";
import { TICKS_PER_SECOND } from "./timing";
import type { Player, Slot } from "./world";

const GEOMETRY_EPSILON = 1e-9;
const DEFAULT_DIRECTION: Vec2XZ = { x: 0, z: -1 };
const TICK_DURATION_SECONDS = 1 / TICKS_PER_SECOND;

const PROJECTILE_FIELDS = [
  "version",
  "speedMps",
  "impactRadiusMetres",
] as const;

type ProjectileField = (typeof PROJECTILE_FIELDS)[number];

export type ProjectileConfig = Readonly<Record<ProjectileField, number>>;

/**
 * Validates and freezes a caster projectile balance record (speed and impact radius).
 */
export function readProjectile(input: unknown): ProjectileConfig {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("projectile must be an object");
  }
  const record = input as Record<string, unknown>;
  for (const field of PROJECTILE_FIELDS) {
    if (!Object.hasOwn(record, field) || !Number.isFinite(record[field])) {
      throw new Error(`projectile.${field} must be a finite number`);
    }
  }
  if (Object.keys(record).length !== PROJECTILE_FIELDS.length) {
    throw new Error("Unknown projectile field");
  }
  if (record.version !== 1) {
    throw new Error("Unsupported projectile version");
  }

  const p = { ...record } as Record<ProjectileField, number>;

  if (p.speedMps <= 0) {
    throw new Error("projectile.speedMps must be positive");
  }
  if (p.impactRadiusMetres <= 0) {
    throw new Error("projectile.impactRadiusMetres must be positive");
  }

  return Object.freeze(p);
}

export const projectileConfig: ProjectileConfig =
  readProjectile(rawProjectileConfig);

export const PROJECTILE_SPEED_MPS = projectileConfig.speedMps;
export const PROJECTILE_IMPACT_RADIUS_METRES =
  projectileConfig.impactRadiusMetres;

/**
 * Release snapshot consumed from #30 (CasterReleaseEvent satisfies this directly).
 */
export interface ProjectileRelease {
  readonly castId: number;
  readonly origin: Vec2XZ;
  readonly aim: Pick<CasterAim, "point" | "direction" | "lost">;
  readonly stale: boolean;
}

export interface ProjectileStepConfig {
  readonly projectile?: ProjectileConfig;
  readonly movement?: MovementConfig;
}

export interface ActiveProjectile {
  readonly castId: number;
  readonly origin: Vec2XZ;
  readonly target: Vec2XZ;
  readonly position: Vec2XZ;
  readonly direction: Vec2XZ;
  readonly stale: boolean;
  readonly speedMps: number;
  readonly impactRadiusMetres: number;
  readonly totalDistanceMetres: number;
  readonly traveledMetres: number;
  readonly age: number;
}

export interface ProjectileState {
  /** Currently in-flight projectiles (removed once they arrive and resolve). */
  readonly projectiles: readonly ActiveProjectile[];
  /** Cast IDs already accepted in this run, preventing duplicate releases or impacts. */
  readonly seenCastIds: readonly number[];
}

export interface ProjectileImpactEvent {
  readonly type: "impact";
  readonly castId: number;
  readonly origin: Vec2XZ;
  readonly position: Vec2XZ;
  readonly direction: Vec2XZ;
  readonly radius: number;
  readonly stale: boolean;
  readonly hitSlots: readonly Slot[];
  readonly dodgedSlots: readonly Slot[];
}

export interface ProjectileHitEvent {
  readonly type: "hit";
  readonly castId: number;
  readonly slot: Slot;
  readonly position: Vec2XZ;
  readonly radius: number;
  readonly stale: boolean;
  readonly dodgeAge: number | null;
}

export interface ProjectileDodgedEvent {
  readonly type: "dodged";
  readonly castId: number;
  readonly slot: Slot;
  readonly position: Vec2XZ;
  readonly radius: number;
  readonly stale: boolean;
  readonly dodgeAge: number;
}

export type ProjectileEvent =
  | ProjectileImpactEvent
  | ProjectileHitEvent
  | ProjectileDodgedEvent;

export interface ProjectileStepResult {
  readonly state: ProjectileState;
  readonly projectiles: readonly ActiveProjectile[];
  readonly events: readonly ProjectileEvent[];
}

/**
 * Extracts release snapshots from stepCaster's events array.
 */
export function extractCasterReleases(
  events: readonly CasterEvent[],
): CasterReleaseEvent[] {
  const releases: CasterReleaseEvent[] = [];
  for (const event of events) {
    if (event.type === "release") {
      releases.push(event);
    }
  }
  return releases;
}

function isFinitePoint(point: Vec2XZ): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.z);
}

function resolveUnitDirection(
  origin: Vec2XZ,
  target: Vec2XZ,
  fallback: Vec2XZ,
): { direction: Vec2XZ; distance: number } {
  const dx = target.x - origin.x;
  const dz = target.z - origin.z;
  const distance = Math.hypot(dx, dz);

  if (distance > 0 && Number.isFinite(distance)) {
    return {
      direction: { x: dx / distance, z: dz / distance },
      distance,
    };
  }

  if (isFinitePoint(fallback)) {
    const fallbackLength = Math.hypot(fallback.x, fallback.z);
    if (fallbackLength > 0 && Number.isFinite(fallbackLength)) {
      return {
        direction: {
          x: fallback.x / fallbackLength,
          z: fallback.z / fallbackLength,
        },
        distance: 0,
      };
    }
  }

  return {
    direction: { ...DEFAULT_DIRECTION },
    distance: 0,
  };
}

function spawnProjectile(
  release: ProjectileRelease,
  config: ProjectileConfig,
): ActiveProjectile | null {
  if (
    !Number.isSafeInteger(release.castId) ||
    release.castId < 1 ||
    !isFinitePoint(release.origin) ||
    !isFinitePoint(release.aim.point)
  ) {
    return null;
  }

  const origin: Vec2XZ = { x: release.origin.x, z: release.origin.z };
  const target: Vec2XZ = { x: release.aim.point.x, z: release.aim.point.z };
  const { direction, distance } = resolveUnitDirection(
    origin,
    target,
    release.aim.direction,
  );

  return {
    castId: release.castId,
    origin,
    target,
    position: { x: origin.x, z: origin.z },
    direction,
    stale: release.stale,
    speedMps: config.speedMps,
    impactRadiusMetres: config.impactRadiusMetres,
    totalDistanceMetres: distance,
    traveledMetres: 0,
    age: 0,
  };
}

function resolveImpact(
  projectile: ActiveProjectile,
  players: readonly Player[],
  movementConfig: MovementConfig,
  events: ProjectileEvent[],
): void {
  const position: Vec2XZ = {
    x: projectile.target.x,
    z: projectile.target.z,
  };
  const origin: Vec2XZ = {
    x: projectile.origin.x,
    z: projectile.origin.z,
  };
  const direction: Vec2XZ = {
    x: projectile.direction.x,
    z: projectile.direction.z,
  };

  const orderedPlayers = [...players].sort((a, b) => a.slot - b.slot);
  const evaluatedSlots = new Set<Slot>();
  const hitSlots: Slot[] = [];
  const dodgedSlots: Slot[] = [];
  const slotEvents: Array<ProjectileHitEvent | ProjectileDodgedEvent> = [];

  for (const player of orderedPlayers) {
    if (
      evaluatedSlots.has(player.slot) ||
      !Number.isFinite(player.x) ||
      !Number.isFinite(player.z)
    ) {
      continue;
    }
    evaluatedSlots.add(player.slot);

    const dist = Math.hypot(player.x - position.x, player.z - position.z);
    if (
      !Number.isFinite(dist) ||
      dist > projectile.impactRadiusMetres + GEOMETRY_EPSILON
    ) {
      continue;
    }

    const dodgeAge = getDodgeAge(player.dodgeTicks, movementConfig);
    if (
      dodgeAge !== null &&
      isDodgeImmune(player.dodgeTicks, movementConfig)
    ) {
      dodgedSlots.push(player.slot);
      slotEvents.push({
        type: "dodged",
        castId: projectile.castId,
        slot: player.slot,
        position,
        radius: projectile.impactRadiusMetres,
        stale: projectile.stale,
        dodgeAge,
      });
    } else {
      hitSlots.push(player.slot);
      slotEvents.push({
        type: "hit",
        castId: projectile.castId,
        slot: player.slot,
        position,
        radius: projectile.impactRadiusMetres,
        stale: projectile.stale,
        dodgeAge,
      });
    }
  }

  events.push({
    type: "impact",
    castId: projectile.castId,
    origin,
    position,
    direction,
    radius: projectile.impactRadiusMetres,
    stale: projectile.stale,
    hitSlots,
    dodgedSlots,
  });

  for (const event of slotEvents) {
    events.push(event);
  }
}

/**
 * Creates a fresh projectile state with no active spells and no recorded cast IDs.
 * Call again on drill reset so cast ID 1 can be accepted cleanly.
 */
export function createProjectiles(): ProjectileState {
  return {
    projectiles: [],
    seenCastIds: [],
  };
}

/**
 * Advances active caster projectiles by one 60 Hz tick, spawns any new release snapshots
 * keyed by castId (ignoring duplicate castIds), moves each spell straight toward its fixed
 * release point without retargeting, and resolves its impact area once upon arrival.
 */
export function stepProjectiles(
  state: ProjectileState,
  players: readonly Player[],
  releases: readonly ProjectileRelease[] = [],
  config?: ProjectileStepConfig,
): ProjectileStepResult {
  const activeProjectileConfig = config?.projectile ?? projectileConfig;
  const activeMovementConfig = config?.movement ?? movement;

  const seenSet = new Set<number>(state.seenCastIds);
  const seenCastIds: number[] = [...state.seenCastIds];

  const queue: ActiveProjectile[] = state.projectiles.map((p) => ({
    ...p,
    origin: { x: p.origin.x, z: p.origin.z },
    target: { x: p.target.x, z: p.target.z },
    position: { x: p.position.x, z: p.position.z },
    direction: { x: p.direction.x, z: p.direction.z },
  }));

  for (const release of releases) {
    if (seenSet.has(release.castId)) {
      continue;
    }
    const spawned = spawnProjectile(release, activeProjectileConfig);
    if (spawned !== null) {
      seenSet.add(spawned.castId);
      seenCastIds.push(spawned.castId);
      queue.push(spawned);
    }
  }

  const remaining: ActiveProjectile[] = [];
  const events: ProjectileEvent[] = [];

  for (const projectile of queue) {
    const stepDistance = projectile.speedMps * TICK_DURATION_SECONDS;
    const nextTraveled = projectile.traveledMetres + stepDistance;
    const nextAge = projectile.age + 1;

    if (nextTraveled + GEOMETRY_EPSILON >= projectile.totalDistanceMetres) {
      resolveImpact(projectile, players, activeMovementConfig, events);
    } else {
      remaining.push({
        ...projectile,
        position: {
          x: projectile.origin.x + projectile.direction.x * nextTraveled,
          z: projectile.origin.z + projectile.direction.z * nextTraveled,
        },
        traveledMetres: nextTraveled,
        age: nextAge,
      });
    }
  }

  const nextState: ProjectileState = {
    projectiles: remaining,
    seenCastIds,
  };

  return {
    state: nextState,
    projectiles: remaining,
    events,
  };
}

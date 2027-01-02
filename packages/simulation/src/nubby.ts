import { nubby } from "@logans-world/content";
import type { Vec2XZ } from "./caster";
import type { SlotSwingState } from "./mining";
import type { PropStrikeSegment } from "./propContacts";
import type { SlimeAllyStrike, WalkableBounds } from "./slime";
import type { Player, Slot } from "./world";

const TICKS_PER_SECOND = 60;
const GEOMETRY_EPSILON = 1e-9;
const MAX_PARTY_STEP_PER_TICK_METRES = 0.5;
const MIN_REAL_MOVE_METRES = 0.005;

export type NubbyConfig = typeof nubby;

export type NubbyPhase = "idle" | "walk" | "run" | "sit" | "punch" | "scared";

export type NubbyTarget = "basket" | "party" | "hero-1" | "hero-2" | "seat" | "mat";

export interface NubbyEnemyInput {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  /** Optional active flag (defaults to true). */
  readonly active?: boolean;
}

export interface NubbyWarningInput {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  /** Optional ticks remaining before impact; Nubby stays calm while > `warningAlarmTicksBeforeImpact`. */
  readonly ticksUntilImpact?: number;
}

export interface NubbyMiningInput {
  /** Raw swings array from mining.ts, or omit and pass `isMining`. */
  readonly swings?: readonly Pick<SlotSwingState, "phase">[];
  /** Explicit flag indicating any hero is in a mining swing. */
  readonly isMining?: boolean;
  /** Optional ore position so Nubby sits nearby without blocking the swing. */
  readonly orePosition?: Vec2XZ | null;
  /** Optional slot of the hero who is mining (used to keep Nubby clear of their swing line). */
  readonly minerSlot?: Slot | null;
  /** Optional mining swing reach in metres (defaults to 1.45 m for elbow-clearance check). */
  readonly reachMetres?: number;
}

export interface NubbyFloorInput {
  /** Constrains a step from `from` to `to` against real walls and solid props. */
  readonly walk: (from: Vec2XZ, to: Vec2XZ) => Vec2XZ;
  /** Returns true if Nubby can stand at `point` without overlapping walls or props. */
  readonly stands: (point: Vec2XZ) => boolean;
  /** Optional line-of-sight check along the walkable floor. */
  readonly sees?: (from: Vec2XZ, to: Vec2XZ) => boolean;
  /** Optional precomputed next waypoint corner around walls. */
  readonly nextCorner?: (
    from: Vec2XZ,
    goal: Vec2XZ,
  ) => { readonly at: Vec2XZ; readonly far: number } | null;
  /** Optional waypoint nodes used by `findNubbyPathCorner` when `nextCorner` is omitted. */
  readonly nodes?: readonly Vec2XZ[];
  /** Optional dynamic push (e.g. moving slime body). */
  readonly push?: (from: Vec2XZ, to: Vec2XZ) => Vec2XZ;
}

export interface NubbyTickInput {
  readonly players: readonly Player[];
  readonly enemies?: readonly NubbyEnemyInput[];
  readonly warnings?: readonly NubbyWarningInput[];
  readonly bounds?: WalkableBounds;
  readonly mining?: NubbyMiningInput;
  /** Optional real walkable floor callbacks so one `stepNubby` pass handles walls and coins. */
  readonly floor?: NubbyFloorInput;
  /** Optional active player slots in the session (defaults to all valid players). */
  readonly activeSlots?: readonly Slot[];
  /** Optional basket position for waking from the basket when all active heroes leave. */
  readonly basketPosition?: Vec2XZ | null;
  /** When true, keeps an asleep Nubby in the basket even after heroes leave. */
  readonly stayInBasket?: boolean;
  /** True while the party is walking into a portal (Nubby waits on `portalMatPosition`). */
  readonly crossingPortal?: boolean;
  /** Optional portal mat position where Nubby waits while heroes are crossing or in a dungeon. */
  readonly portalMatPosition?: Vec2XZ | null;
}

export interface NubbyCoin {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly amount: number;
  readonly ageTicks: number;
  readonly source: "punch" | "walk";
}

export interface NubbyState {
  readonly phase: NubbyPhase;
  readonly x: number;
  readonly z: number;
  /** Yaw in radians around +Y; yaw = 0 looks along -Z (`facing = (-sin(yaw), -cos(yaw))`). */
  readonly yaw: number;
  /** Unit XZ facing vector. */
  readonly facing: Vec2XZ;
  /** Published body radius in metres from data. */
  readonly bodyRadius: number;
  /** True while Nubby is still sleeping in the hut basket. */
  readonly asleep: boolean;
  /** Current high-level navigation target. */
  readonly target: NubbyTarget;
  /** Currently punched enemy id, or null. */
  readonly punchTargetId: string | null;
  /** 0-based tick age within the current punch, or -1 when not punching. */
  readonly punchAge: number;
  /** Remaining cooldown ticks before Nubby can start the next punch. */
  readonly punchCooldown: number;
  /** Next sequential punch ID counter. */
  readonly nextPunchSeq: number;
  /** Remaining ticks Nubby stays seated after a nearby mining swing. */
  readonly miningRestTicksRemaining: number;
  /** Slot of the hero Nubby is currently sitting for while mining, or null. */
  readonly miningMinerSlot: Slot | null;
  /** Elapsed walking/running ticks with real party movement toward the next walk coin drop. */
  readonly walkCoinTimer: number;
  /** Accumulated real party travel distance in metres toward the next walk coin drop. */
  readonly walkCoinDistanceMetres: number;
  /** Last observed active party centroid (for real-movement coin gating), or null. */
  readonly lastPartyCentroid: Vec2XZ | null;
  /** Punch coins already dropped per enemy ID (capped by `maxPunchCoinsPerEnemy`). */
  readonly punchCoinsByEnemy: Readonly<Record<string, number>>;
  /** Next sequential coin ID counter. */
  readonly nextCoinSeq: number;
  /** Active coins currently on the floor (capped by `maxFloorCoins`). */
  readonly coins: readonly NubbyCoin[];
  /** Per-player coin gold collected from Nubby. */
  readonly goldBySlot: Readonly<Record<Slot, number>>;
  /** Total party coin gold collected from Nubby. */
  readonly partyGold: number;
  /** True while the two heroes are split past `partySplitDistanceMetres`. */
  readonly partySplitActive: boolean;
  /** Number of times Nubby was hurt by a warning (always 0 when `neverHurt === 1`). */
  readonly hurtCount: number;
  /** Warning IDs that have already emitted `nubbyScared`. */
  readonly seenWarningIds: readonly string[];
}

export interface NubbyPartySplitEvent {
  readonly type: "partySplit";
  readonly followingSlot: Slot;
  readonly distanceMetres: number;
  readonly position: Vec2XZ;
}

export interface NubbyPunchEvent {
  readonly type: "nubbyPunch";
  readonly punchId: string;
  readonly enemyId: string;
  readonly position: Vec2XZ;
  readonly yaw: number;
  /** Ally strike directly accepted by `stepSlime` (can never be red and never emits needsFriend). */
  readonly strike: SlimeAllyStrike;
}

export interface NubbyCoinDroppedEvent {
  readonly type: "coinDropped";
  readonly coin: NubbyCoin;
}

export interface NubbyGoldGainedEvent {
  readonly type: "goldGained";
  readonly slot: Slot;
  readonly amount: number;
  readonly reason: "nubby_coin";
  readonly propId: "nubby";
  readonly hitId: string;
  readonly playerGold: number;
  readonly partyGold: number;
  readonly position: Vec2XZ;
}

export interface NubbyScaredEvent {
  readonly type: "nubbyScared";
  readonly warningId: string;
  readonly position: Vec2XZ;
}

export interface NubbyHurtEvent {
  readonly type: "nubbyHurt";
  readonly warningId: string;
  readonly position: Vec2XZ;
}

export type NubbyEvent =
  | NubbyPartySplitEvent
  | NubbyPunchEvent
  | NubbyCoinDroppedEvent
  | NubbyGoldGainedEvent
  | NubbyScaredEvent
  | NubbyHurtEvent;

export interface NubbyStepResult {
  readonly state: NubbyState;
  readonly events: readonly NubbyEvent[];
}

export interface NubbyCreateOptions {
  readonly asleep?: boolean;
  readonly x?: number;
  readonly z?: number;
  readonly yaw?: number;
}

function facingFromYaw(yaw: number): Vec2XZ {
  return {
    x: -Math.sin(yaw),
    z: -Math.cos(yaw),
  };
}

function yawToward(dx: number, dz: number, fallbackYaw: number): number {
  if (Math.hypot(dx, dz) <= GEOMETRY_EPSILON) return fallbackYaw;
  return Math.atan2(-dx, -dz);
}

function clamp(value: number, min: number, max: number): number {
  if (min > max) return value;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function validateAndInsetBounds(
  bounds: WalkableBounds,
  radius: number,
): WalkableBounds {
  if (
    !Number.isFinite(bounds.minX) ||
    !Number.isFinite(bounds.maxX) ||
    !Number.isFinite(bounds.minZ) ||
    !Number.isFinite(bounds.maxZ) ||
    bounds.minX > bounds.maxX ||
    bounds.minZ > bounds.maxZ
  ) {
    throw new RangeError(
      "Walkable bounds must be finite and satisfy minX <= maxX and minZ <= maxZ",
    );
  }
  const insetMinX = bounds.minX + radius;
  const insetMaxX = bounds.maxX - radius;
  const insetMinZ = bounds.minZ + radius;
  const insetMaxZ = bounds.maxZ - radius;
  const midX = (bounds.minX + bounds.maxX) * 0.5;
  const midZ = (bounds.minZ + bounds.maxZ) * 0.5;
  return {
    minX: insetMinX <= insetMaxX ? insetMinX : midX,
    maxX: insetMinX <= insetMaxX ? insetMaxX : midX,
    minZ: insetMinZ <= insetMaxZ ? insetMinZ : midZ,
    maxZ: insetMinZ <= insetMaxZ ? insetMaxZ : midZ,
  };
}

function clampToBounds(
  pos: Vec2XZ,
  bounds: WalkableBounds | undefined,
): Vec2XZ {
  if (!bounds) return pos;
  return {
    x: clamp(pos.x, bounds.minX, bounds.maxX),
    z: clamp(pos.z, bounds.minZ, bounds.maxZ),
  };
}

function isValidPlayer(player: Player): boolean {
  return (
    (player.slot === 1 || player.slot === 2) &&
    Number.isFinite(player.x) &&
    Number.isFinite(player.z)
  );
}

function isValidEnemy(enemy: NubbyEnemyInput): boolean {
  return (
    enemy.active !== false &&
    typeof enemy.id === "string" &&
    enemy.id.length > 0 &&
    Number.isFinite(enemy.x) &&
    Number.isFinite(enemy.z) &&
    Number.isFinite(enemy.radius) &&
    enemy.radius >= 0
  );
}

function isValidWarning(
  warning: NubbyWarningInput,
  config: NubbyConfig,
): boolean {
  if (
    typeof warning.id !== "string" ||
    warning.id.length === 0 ||
    !Number.isFinite(warning.x) ||
    !Number.isFinite(warning.z) ||
    !Number.isFinite(warning.radius) ||
    warning.radius <= 0
  ) {
    return false;
  }
  if (
    warning.ticksUntilImpact !== undefined &&
    Number.isFinite(warning.ticksUntilImpact) &&
    warning.ticksUntilImpact > config.warningAlarmTicksBeforeImpact
  ) {
    return false;
  }
  return true;
}

function filterValidPlayers(players: readonly Player[]): Player[] {
  const bySlot = new Map<Slot, Player>();
  for (const p of players) {
    if (isValidPlayer(p)) {
      bySlot.set(p.slot, p);
    }
  }
  const result: Player[] = [];
  const p1 = bySlot.get(1);
  if (p1) result.push(p1);
  const p2 = bySlot.get(2);
  if (p2) result.push(p2);
  return result;
}

function findNearestPlayer(
  x: number,
  z: number,
  players: readonly Player[],
): { player: Player; dist: number } | null {
  let best: Player | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const p of players) {
    const dist = Math.hypot(p.x - x, p.z - z);
    if (
      best === null ||
      dist < bestDist - GEOMETRY_EPSILON ||
      (Math.abs(dist - bestDist) <= GEOMETRY_EPSILON && p.slot < best.slot)
    ) {
      best = p;
      bestDist = dist;
    }
  }
  return best === null ? null : { player: best, dist: bestDist };
}

function isClearOfHeroes(
  pos: Vec2XZ,
  players: readonly Player[],
  minSep: number,
): boolean {
  for (const hero of players) {
    if (Math.hypot(pos.x - hero.x, pos.z - hero.z) < minSep - 1e-6) {
      return false;
    }
  }
  return true;
}

/**
 * Pure shortest-path waypoint corner finder around walls and doorways.
 * Returns the first visible node along the shortest path from `from` to `goal`,
 * or `null` when no walkable path exists (e.g. a hero blocks a narrow doorway).
 */
export function findNubbyPathCorner(
  from: Vec2XZ,
  goal: Vec2XZ,
  nodes: readonly Vec2XZ[],
  sees: (a: Vec2XZ, b: Vec2XZ) => boolean,
): { readonly at: Vec2XZ; readonly far: number } | null {
  if (nodes.length === 0) return null;
  const distToGoal = nodes.map((n) =>
    sees(n, goal) ? Math.hypot(n.x - goal.x, n.z - goal.z) : Number.POSITIVE_INFINITY,
  );
  const open = new Set<number>();
  for (let i = 0; i < nodes.length; i++) open.add(i);

  while (open.size > 0) {
    let best = -1;
    for (const i of open) {
      if (best < 0 || distToGoal[i] < distToGoal[best]) {
        best = i;
      }
    }
    if (best < 0 || !Number.isFinite(distToGoal[best])) break;
    open.delete(best);
    for (const other of open) {
      if (!sees(nodes[best], nodes[other])) continue;
      const edge = Math.hypot(
        nodes[best].x - nodes[other].x,
        nodes[best].z - nodes[other].z,
      );
      if (distToGoal[best] + edge < distToGoal[other]) {
        distToGoal[other] = distToGoal[best] + edge;
      }
    }
  }

  let bestIdx = -1;
  let leastTotal = Number.POSITIVE_INFINITY;
  for (let i = 0; i < nodes.length; i++) {
    if (!Number.isFinite(distToGoal[i])) continue;
    const step = Math.hypot(from.x - nodes[i].x, from.z - nodes[i].z);
    if (step <= 0.1) continue;
    const total = step + distToGoal[i];
    if (total < leastTotal - GEOMETRY_EPSILON && sees(from, nodes[i])) {
      leastTotal = total;
      bestIdx = i;
    }
  }
  return bestIdx < 0 ? null : { at: nodes[bestIdx], far: leastTotal };
}

/**
 * Pure party gold total combining mining gold and Nubby coin gold.
 */
export function computePartyGold(
  miningPartyGold: number,
  nubbyPartyGold: number,
): number {
  const a = Number.isFinite(miningPartyGold) && miningPartyGold > 0 ? Math.round(miningPartyGold) : 0;
  const b = Number.isFinite(nubbyPartyGold) && nubbyPartyGold > 0 ? Math.round(nubbyPartyGold) : 0;
  return Math.min(Number.MAX_SAFE_INTEGER, a + b);
}

/**
 * Keeps Nubby out of every valid hero's body circle and inside walkable bounds/floor.
 * Handles collinear / pinching two-hero cases via exact circle-circle intersection
 * and deterministic boundary fallback. Never mutates heroes.
 */
function resolveHeroSeparationAndBounds(
  pos: Vec2XZ,
  players: readonly Player[],
  insetBounds: WalkableBounds | undefined,
  floor: NubbyFloorInput | undefined,
  config: NubbyConfig,
): Vec2XZ {
  let x = pos.x;
  let z = pos.z;
  const minSep = config.bodyRadiusMetres + config.heroBodyRadiusMetres;
  const canStand = (p: Vec2XZ) => (floor ? floor.stands(p) : true);

  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    for (const hero of players) {
      const dx = x - hero.x;
      const dz = z - hero.z;
      const dist = Math.hypot(dx, dz);
      if (dist < minSep - GEOMETRY_EPSILON) {
        if (dist > GEOMETRY_EPSILON) {
          x = hero.x + (dx / dist) * minSep;
          z = hero.z + (dz / dist) * minSep;
        } else {
          const pushX =
            insetBounds !== undefined && hero.x + minSep > insetBounds.maxX
              ? -minSep
              : minSep;
          x = hero.x + pushX;
        }
        moved = true;
      }
    }
    const clamped = clampToBounds({ x, z }, insetBounds);
    if (clamped.x !== x || clamped.z !== z) {
      x = clamped.x;
      z = clamped.z;
      moved = true;
    }
    if (!moved) break;
  }

  if (isClearOfHeroes({ x, z }, players, minSep) && canStand({ x, z })) {
    return { x, z };
  }

  // Exact circle-circle intersection for 2 overlapping hero exclusion circles
  const candidates: Vec2XZ[] = [];
  if (players.length === 2) {
    const h1 = players[0];
    const h2 = players[1];
    const dx = h2.x - h1.x;
    const dz = h2.z - h1.z;
    const d = Math.hypot(dx, dz);
    if (d > GEOMETRY_EPSILON && d < 2 * minSep) {
      const mx = (h1.x + h2.x) * 0.5;
      const mz = (h1.z + h2.z) * 0.5;
      const h = Math.sqrt(Math.max(0, minSep * minSep - (d * 0.5) * (d * 0.5))) + 1e-4;
      const px = -dz / d;
      const pz = dx / d;
      candidates.push(
        clampToBounds({ x: mx + px * h, z: mz + pz * h }, insetBounds),
        clampToBounds({ x: mx - px * h, z: mz - pz * h }, insetBounds),
      );
    }
  }

  // Deterministic ring candidates around each hero in case bounds or walls clip the intersection
  const ringDist = minSep + 1e-4;
  for (const hero of players) {
    for (let k = 0; k < 16; k++) {
      const angle = (k * Math.PI) / 8;
      candidates.push(
        clampToBounds(
          {
            x: hero.x + Math.cos(angle) * ringDist,
            z: hero.z + Math.sin(angle) * ringDist,
          },
          insetBounds,
        ),
      );
    }
  }

  let best: Vec2XZ | null = null;
  let bestDistToPos = Number.POSITIVE_INFINITY;
  for (const cand of candidates) {
    if (!isClearOfHeroes(cand, players, minSep)) continue;
    if (!canStand(cand)) continue;
    const d = Math.hypot(cand.x - pos.x, cand.z - pos.z);
    if (d < bestDistToPos - GEOMETRY_EPSILON) {
      bestDistToPos = d;
      best = cand;
    }
  }

  return best ?? { x, z };
}

function moveToward(
  from: Vec2XZ,
  to: Vec2XZ,
  maxStep: number,
): Vec2XZ {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const dist = Math.hypot(dx, dz);
  if (dist <= maxStep || dist <= GEOMETRY_EPSILON) {
    return { x: to.x, z: to.z };
  }
  return {
    x: from.x + (dx / dist) * maxStep,
    z: from.z + (dz / dist) * maxStep,
  };
}

/**
 * Finds a walkable seat for Nubby during a mining swing that stays clear of every
 * hero AND at least `bodyRadiusMetres + miningElbowMarginMetres` away from the hero->ore swing line.
 */
function computeSitSpot(
  nubbyPos: Vec2XZ,
  orePos: Vec2XZ,
  miner: Player | null,
  players: readonly Player[],
  insetBounds: WalkableBounds | undefined,
  floor: NubbyFloorInput | undefined,
  reachMetres: number,
  config: NubbyConfig,
): Vec2XZ | null {
  const minSep = config.bodyRadiusMetres + config.heroBodyRadiusMetres;
  const elbow = config.bodyRadiusMetres + config.miningElbowMarginMetres;
  const canStand = (p: Vec2XZ) => (floor ? floor.stands(p) : true);
  const canSee = (a: Vec2XZ, b: Vec2XZ) => (floor?.sees ? floor.sees(a, b) : true);

  const hero = miner ?? findNearestPlayer(orePos.x, orePos.z, players)?.player ?? null;
  if (hero !== null) {
    const sx = orePos.x - hero.x;
    const sz = orePos.z - hero.z;
    const slen = Math.hypot(sx, sz) || 1;
    const ux = sx / slen;
    const uz = sz / slen;

    const isElbowFree = (p: Vec2XZ): boolean => {
      if (!isClearOfHeroes(p, players, minSep) || !canStand(p)) return false;
      const along = clamp(
        (p.x - hero.x) * ux + (p.z - hero.z) * uz,
        0,
        reachMetres,
      );
      const distToLine = Math.hypot(
        p.x - hero.x - ux * along,
        p.z - hero.z - uz * along,
      );
      return distToLine >= elbow - 1e-6;
    };

    if (isElbowFree(nubbyPos)) return nubbyPos;

    // Search deterministic rings around the miner and perpendicular to the ore swing line.
    let best: Vec2XZ | null = null;
    let bestDist = Number.POSITIVE_INFINITY;
    for (const r of [config.sitOffsetMetres, config.sitOffsetMetres + 0.4]) {
      for (let k = 0; k < 16; k++) {
        const a = (k * Math.PI) / 8;
        const cand = clampToBounds(
          { x: hero.x + Math.cos(a) * r, z: hero.z + Math.sin(a) * r },
          insetBounds,
        );
        if (!isElbowFree(cand) || !canSee(nubbyPos, cand)) continue;
        const d = Math.hypot(cand.x - nubbyPos.x, cand.z - nubbyPos.z);
        if (d < bestDist - GEOMETRY_EPSILON) {
          bestDist = d;
          best = cand;
        }
      }
    }
    if (best !== null) return best;

    // Fallback perpendicular to the ore itself if rings around the hero are clipped.
    const px1 = -uz;
    const pz1 = ux;
    const cand1 = clampToBounds(
      {
        x: orePos.x + px1 * config.sitOffsetMetres,
        z: orePos.z + pz1 * config.sitOffsetMetres,
      },
      insetBounds,
    );
    const cand2 = clampToBounds(
      {
        x: orePos.x - px1 * config.sitOffsetMetres,
        z: orePos.z - pz1 * config.sitOffsetMetres,
      },
      insetBounds,
    );
    const d1 = Math.hypot(cand1.x - nubbyPos.x, cand1.z - nubbyPos.z);
    const d2 = Math.hypot(cand2.x - nubbyPos.x, cand2.z - nubbyPos.z);
    return d1 <= d2 ? cand1 : cand2;
  }

  return clampToBounds(
    {
      x: orePos.x + config.sitOffsetMetres,
      z: orePos.z,
    },
    insetBounds,
  );
}

/**
 * Creates the initial Nubby state from validated @logans-world/content data.
 */
export function createNubby(
  config: NubbyConfig = nubby,
  options: NubbyCreateOptions = {},
): NubbyState {
  const yaw = options.yaw !== undefined && Number.isFinite(options.yaw) ? options.yaw : 0;
  const x = options.x !== undefined && Number.isFinite(options.x) ? options.x : config.spawnXMetres;
  const z = options.z !== undefined && Number.isFinite(options.z) ? options.z : config.spawnZMetres;
  const asleep = options.asleep === true;
  return {
    phase: "idle",
    x,
    z,
    yaw,
    facing: facingFromYaw(yaw),
    bodyRadius: config.bodyRadiusMetres,
    asleep,
    target: asleep ? "basket" : "party",
    punchTargetId: null,
    punchAge: -1,
    punchCooldown: 0,
    nextPunchSeq: 1,
    miningRestTicksRemaining: 0,
    miningMinerSlot: null,
    walkCoinTimer: 0,
    walkCoinDistanceMetres: 0,
    lastPartyCentroid: null,
    punchCoinsByEnemy: {},
    nextCoinSeq: 1,
    coins: [],
    goldBySlot: { 1: 0, 2: 0 },
    partyGold: 0,
    partySplitActive: false,
    hurtCount: 0,
    seenWarningIds: [],
  };
}

/**
 * Creates `config.impCount` imps (e.g. 2 when `impCount: 2`), spaced side-by-side so they never overlap.
 */
export function createNubbyParty(
  config: NubbyConfig = nubby,
  options: NubbyCreateOptions = {},
): readonly NubbyState[] {
  const count = Math.max(1, Math.round(config.impCount));
  const spacing = config.bodyRadiusMetres * 2 + 0.12;
  const baseX = options.x !== undefined && Number.isFinite(options.x) ? options.x : config.spawnXMetres;
  const baseZ = options.z !== undefined && Number.isFinite(options.z) ? options.z : config.spawnZMetres;
  const imps: NubbyState[] = [];
  for (let i = 0; i < count; i++) {
    const offset = (i - (count - 1) * 0.5) * spacing;
    imps.push(
      createNubby(config, {
        ...options,
        x: baseX + offset,
        z: baseZ,
      }),
    );
  }
  return imps;
}

/**
 * Steps a party of `config.impCount` imps for one tick, keeping imps separated from each other as well as heroes.
 */
export function stepNubbyParty(
  states: readonly NubbyState[],
  input: NubbyTickInput,
  config: NubbyConfig = nubby,
): { readonly states: readonly NubbyState[]; readonly events: readonly NubbyEvent[]; readonly partyGold: number } {
  const nextStates: NubbyState[] = [];
  const allEvents: NubbyEvent[] = [];
  const minImpSep = config.bodyRadiusMetres * 2;
  const maxTickStep = Math.max(config.runMps, config.scaredSpeedMps) / TICKS_PER_SECOND;

  for (let i = 0; i < states.length; i++) {
    const res = stepNubby(states[i], input, config);
    let imp = res.state;
    // Separate from earlier imps while respecting the per-tick step limit.
    for (let j = 0; j < nextStates.length; j++) {
      const other = nextStates[j];
      const dx = imp.x - other.x;
      const dz = imp.z - other.z;
      const d = Math.hypot(dx, dz);
      if (d < minImpSep - GEOMETRY_EPSILON) {
        const ux = d > GEOMETRY_EPSILON ? dx / d : 1;
        const uz = d > GEOMETRY_EPSILON ? dz / d : 0;
        const targetPos = { x: other.x + ux * minImpSep, z: other.z + uz * minImpSep };
        const clamped = moveToward({ x: states[i].x, z: states[i].z }, targetPos, maxTickStep);
        imp = { ...imp, x: clamped.x, z: clamped.z };
      }
    }
    nextStates.push(imp);
    allEvents.push(...res.events);
  }

  const partyGold = nextStates.reduce((sum, s) => sum + s.partyGold, 0);
  return { states: nextStates, events: allEvents, partyGold };
}

/**
 * Resets Nubby back to the exact initial state.
 */
export function resetNubby(
  config: NubbyConfig = nubby,
  options: NubbyCreateOptions = {},
): NubbyState {
  return createNubby(config, options);
}

/**
 * Advances Nubby's 60 Hz deterministic state machine by one tick without mutating inputs.
 */
export function stepNubby(
  state: NubbyState,
  input: NubbyTickInput,
  config: NubbyConfig = nubby,
): NubbyStepResult {
  const insetBounds =
    input.bounds !== undefined
      ? validateAndInsetBounds(input.bounds, config.bodyRadiusMetres)
      : undefined;

  const validPlayers = filterValidPlayers(input.players ?? []);
  const activePlayers =
    input.activeSlots !== undefined && input.activeSlots.length > 0
      ? validPlayers.filter((p) => input.activeSlots!.includes(p.slot))
      : validPlayers;
  const validEnemies = (input.enemies ?? []).filter(isValidEnemy);
  const validWarnings = (input.warnings ?? []).filter((w) => isValidWarning(w, config));
  const floor = input.floor;
  const maxTickStep = Math.max(config.runMps, config.scaredSpeedMps) / TICKS_PER_SECOND;

  const prevX = state.x;
  const prevZ = state.z;
  let phase: NubbyPhase = state.phase;
  let x = state.x;
  let z = state.z;
  let yaw = state.yaw;
  let asleep = state.asleep;
  let target: NubbyTarget = state.target;
  let punchTargetId: string | null = state.punchTargetId;
  let punchAge = state.punchAge;
  let punchCooldown = state.punchCooldown;
  let nextPunchSeq = state.nextPunchSeq;
  let miningRestTicksRemaining = state.miningRestTicksRemaining;
  let miningMinerSlot: Slot | null = state.miningMinerSlot;
  let walkCoinTimer = state.walkCoinTimer;
  let walkCoinDistanceMetres = state.walkCoinDistanceMetres;
  let lastPartyCentroid: Vec2XZ | null = state.lastPartyCentroid;
  const punchCoinsByEnemy: Record<string, number> = { ...state.punchCoinsByEnemy };
  let nextCoinSeq = state.nextCoinSeq;
  const goldBySlot: Record<Slot, number> = {
    1: state.goldBySlot[1],
    2: state.goldBySlot[2],
  };
  let partyGold = state.partyGold;
  let partySplitActive = state.partySplitActive;
  let hurtCount = state.hurtCount;
  const seenWarningIds: string[] = [...state.seenWarningIds];
  const seenWarningSet = new Set<string>(seenWarningIds);
  const events: NubbyEvent[] = [];

  // Copy and age existing floor coins; drop expired coins first.
  const coins: NubbyCoin[] = [];
  for (const coin of state.coins) {
    const nextAge = coin.ageTicks + 1;
    if (nextAge < config.coinExpiryTicks) {
      coins.push({
        id: coin.id,
        x: coin.x,
        z: coin.z,
        amount: coin.amount,
        ageTicks: nextAge,
        source: coin.source,
      });
    }
  }

  // 0. Basket wake rule: while asleep, stay in basket until all active heroes leave basketWakeDistanceMetres.
  if (asleep) {
    const basketPos = input.basketPosition ?? { x, z };
    const shouldWake =
      input.stayInBasket !== true &&
      activePlayers.length > 0 &&
      activePlayers.every(
        (p) =>
          Math.hypot(p.x - basketPos.x, p.z - basketPos.z) >=
          config.basketWakeDistanceMetres - GEOMETRY_EPSILON,
      );
    if (!shouldWake) {
      return {
        state: {
          ...state,
          phase: "idle",
          asleep: true,
          target: "basket",
          coins,
        },
        events,
      };
    }
    asleep = false;
  }

  // Compute current active party centroid and real party movement delta.
  const currentPartyCentroid: Vec2XZ | null =
    activePlayers.length === 0
      ? null
      : activePlayers.length === 1
        ? { x: activePlayers[0].x, z: activePlayers[0].z }
        : {
            x: (activePlayers[0].x + activePlayers[1].x) * 0.5,
            z: (activePlayers[0].z + activePlayers[1].z) * 0.5,
          };
  const rawPartyMove =
    currentPartyCentroid !== null && lastPartyCentroid !== null
      ? Math.hypot(
          currentPartyCentroid.x - lastPartyCentroid.x,
          currentPartyCentroid.z - lastPartyCentroid.z,
        )
      : 0;
  const realPartyMove =
    rawPartyMove > MIN_REAL_MOVE_METRES && rawPartyMove <= MAX_PARTY_STEP_PER_TICK_METRES
      ? rawPartyMove
      : 0;
  if (currentPartyCentroid !== null) {
    lastPartyCentroid = currentPartyCentroid;
  }

  const dropCoin = (source: "punch" | "walk") => {
    const f = facingFromYaw(yaw);
    // Drop slightly behind Nubby's tail (opposite facing), clamped inside walkable bounds.
    const rawPos: Vec2XZ = {
      x: x - f.x * config.coinDropOffsetMetres,
      z: z - f.z * config.coinDropOffsetMetres,
    };
    const bounded = clampToBounds(rawPos, insetBounds);
    const pos = floor ? floor.walk({ x, z }, bounded) : bounded;
    const coin: NubbyCoin = {
      id: `nubby-coin-${nextCoinSeq++}`,
      x: pos.x,
      z: pos.z,
      amount: config.coinDropValue,
      ageTicks: 0,
      source,
    };
    while (coins.length >= config.maxFloorCoins) {
      coins.shift();
    }
    coins.push(coin);
    events.push({ type: "coinDropped", coin });
  };

  // Helper to resolve navigation step toward a goal point, routing around walls via `floor` when needed.
  // Returns `null` when no walkable path exists (e.g. a hero blocks a doorway), so Nubby waits instead of running in place.
  const resolveWaypoint = (
    goal: Vec2XZ,
  ): { readonly point: Vec2XZ; readonly totalDist: number } | null => {
    const directDist = Math.hypot(goal.x - x, goal.z - z);
    if (!floor?.sees || floor.sees({ x, z }, goal)) {
      return { point: goal, totalDist: directDist };
    }
    const corner = floor.nextCorner
      ? floor.nextCorner({ x, z }, goal)
      : floor.nodes
        ? findNubbyPathCorner({ x, z }, goal, floor.nodes, floor.sees)
        : null;
    if (!corner) return null;
    return { point: corner.at, totalDist: corner.far };
  };

  let attemptedWalkOrRun = false;

  // 1. Check enemy attack warnings covering Nubby (highest priority: scared & move out).
  const coveringWarnings = validWarnings.filter(
    (w) =>
      Math.hypot(x - w.x, z - w.z) <=
      w.radius + config.bodyRadiusMetres + GEOMETRY_EPSILON,
  );

  if (coveringWarnings.length > 0) {
    // Cancel any active punch if scared; if the hit already landed, preserve remaining recovery + full cooldown
    // so a scare can never shorten the minimum interval between two punches.
    if (punchAge >= config.punchHitTick) {
      const remainingRecovery = Math.max(0, config.punchTotalTicks - punchAge);
      punchCooldown = Math.max(
        punchCooldown,
        remainingRecovery + config.punchCooldownTicks,
      );
    }
    punchTargetId = null;
    punchAge = -1;
    phase = "scared";

    for (const w of coveringWarnings) {
      if (!seenWarningSet.has(w.id)) {
        seenWarningSet.add(w.id);
        seenWarningIds.push(w.id);
        events.push({
          type: "nubbyScared",
          warningId: w.id,
          position: { x, z },
        });
        if (config.neverHurt === 0) {
          hurtCount += 1;
          events.push({
            type: "nubbyHurt",
            warningId: w.id,
            position: { x, z },
          });
        }
      }
    }

    // Move away from the nearest covering warning center.
    const primary = coveringWarnings[0];
    const ax = x - primary.x;
    const az = z - primary.z;
    const alen = Math.hypot(ax, az);
    const dirX = alen > GEOMETRY_EPSILON ? ax / alen : 1;
    const dirZ = alen > GEOMETRY_EPSILON ? az / alen : 0;
    const safeDist =
      primary.radius + config.bodyRadiusMetres + config.scaredMarginMetres;
    const safeTarget = clampToBounds(
      {
        x: primary.x + dirX * safeDist,
        z: primary.z + dirZ * safeDist,
      },
      insetBounds,
    );
    const moved = moveToward(
      { x, z },
      safeTarget,
      config.scaredSpeedMps / TICKS_PER_SECOND,
    );
    yaw = yawToward(moved.x - x, moved.z - z, yaw);
    x = moved.x;
    z = moved.z;
    if (punchCooldown > 0) punchCooldown -= 1;
  } else if (punchAge >= 0) {
    // 2. Continue an active punch through windup -> hit (tick 16) -> recover -> totalTicks (38).
    const nextAge = punchAge + 1;
    const targetEnemy =
      validEnemies.find((e) => e.id === punchTargetId) ?? null;

    if (targetEnemy !== null) {
      yaw = yawToward(targetEnemy.x - x, targetEnemy.z - z, yaw);
    }

    if (nextAge === config.punchHitTick) {
      // Only land the punch if the target enemy still exists and is still within punch range.
      const enemyDist =
        targetEnemy !== null
          ? Math.hypot(targetEnemy.x - x, targetEnemy.z - z)
          : Number.POSITIVE_INFINITY;
      const inRange =
        targetEnemy !== null &&
        enemyDist <= config.punchRangeMetres + targetEnemy.radius + GEOMETRY_EPSILON;

      if (inRange && targetEnemy !== null) {
        const f = facingFromYaw(yaw);
        const punchId = `nubby-punch-${nextPunchSeq++}`;
        const reach = Math.min(
          config.punchRangeMetres + targetEnemy.radius,
          Math.max(config.punchRangeMetres, enemyDist),
        );
        const nearestToEnemy = findNearestPlayer(
          targetEnemy.x,
          targetEnemy.z,
          validPlayers,
        );
        const safeSlot: Slot = nearestToEnemy?.player.slot ?? 1;

        const punchY = Math.round(config.punchHeightMetres * 1000);
        const segment: PropStrikeSegment = {
          attackId: punchId,
          slot: safeSlot,
          startMm: {
            x: Math.round(x * 1000),
            y: punchY,
            z: Math.round(z * 1000),
          },
          endMm: {
            x: Math.round((x + f.x * reach) * 1000),
            y: punchY,
            z: Math.round((z + f.z * reach) * 1000),
          },
        };
        const strike: SlimeAllyStrike = {
          kind: "ally",
          segment,
        };

        events.push({
          type: "nubbyPunch",
          punchId,
          enemyId: targetEnemy.id,
          position: { x, z },
          yaw,
          strike,
        });

        // Drop a punch coin only up to `maxPunchCoinsPerEnemy` per enemy to prevent coin farming.
        const droppedForEnemy = punchCoinsByEnemy[targetEnemy.id] ?? 0;
        if (droppedForEnemy < config.maxPunchCoinsPerEnemy) {
          punchCoinsByEnemy[targetEnemy.id] = droppedForEnemy + 1;
          dropCoin("punch");
        }
      }
    }

    if (nextAge >= config.punchTotalTicks) {
      phase = "idle";
      punchAge = -1;
      punchTargetId = null;
      punchCooldown = config.punchCooldownTicks;
    } else {
      phase = "punch";
      punchAge = nextAge;
    }
  } else {
    if (punchCooldown > 0) punchCooldown -= 1;

    // 3. Check if an enemy is within punch range (and cooldown is ready).
    let chosenEnemy: NubbyEnemyInput | null = null;
    let chosenEnemyDist = Number.POSITIVE_INFINITY;
    if (punchCooldown === 0 && validEnemies.length > 0) {
      for (const enemy of validEnemies) {
        const dist = Math.hypot(enemy.x - x, enemy.z - z);
        if (dist <= config.punchRangeMetres + enemy.radius + GEOMETRY_EPSILON) {
          if (
            chosenEnemy === null ||
            dist < chosenEnemyDist - GEOMETRY_EPSILON ||
            (Math.abs(dist - chosenEnemyDist) <= GEOMETRY_EPSILON &&
              enemy.id < chosenEnemy.id)
          ) {
            chosenEnemy = enemy;
            chosenEnemyDist = dist;
          }
        }
      }
    }

    // Track mining swing rest timer (from data: miningRestTicks & miningWatchRadiusMetres).
    const activeMiningSwing =
      config.sitWhileMining !== 0 &&
      (input.mining?.isMining === true ||
        (input.mining?.swings?.some((s) => s.phase !== "idle") ?? false));

    const explicitMiner =
      input.mining?.minerSlot != null
        ? validPlayers.find((p) => p.slot === input.mining?.minerSlot) ?? null
        : null;
    const nearbyMiner =
      explicitMiner !== null
        ? Math.hypot(explicitMiner.x - x, explicitMiner.z - z) <= config.miningWatchRadiusMetres
          ? explicitMiner
          : null
        : findNearestPlayer(x, z, validPlayers)?.player ?? null;
    const minerInWatchRadius =
      nearbyMiner !== null &&
      Math.hypot(nearbyMiner.x - x, nearbyMiner.z - z) <= config.miningWatchRadiusMetres + GEOMETRY_EPSILON;

    if (activeMiningSwing && (validPlayers.length === 0 || minerInWatchRadius)) {
      miningRestTicksRemaining = config.miningRestTicks;
      miningMinerSlot = nearbyMiner?.slot ?? null;
    } else if (miningRestTicksRemaining > 0) {
      miningRestTicksRemaining -= 1;
      if (miningRestTicksRemaining === 0) miningMinerSlot = null;
    }

    const shouldSitForMining =
      config.sitWhileMining !== 0 &&
      input.crossingPortal !== true &&
      (activeMiningSwing || (miningRestTicksRemaining > 0 && minerInWatchRadius));

    if (chosenEnemy !== null) {
      phase = "punch";
      punchTargetId = chosenEnemy.id;
      punchAge = 0;
      yaw = yawToward(chosenEnemy.x - x, chosenEnemy.z - z, yaw);
    } else if (shouldSitForMining) {
      // 4. Sit near the ore without blocking the swing while any nearby hero is mining (or resting after a swing).
      target = "seat";
      const orePos = input.mining?.orePosition ?? null;
      const seatedMiner =
        miningMinerSlot !== null
          ? validPlayers.find((p) => p.slot === miningMinerSlot) ?? nearbyMiner
          : nearbyMiner;
      if (
        orePos !== null &&
        Number.isFinite(orePos.x) &&
        Number.isFinite(orePos.z)
      ) {
        const sitSpot = computeSitSpot(
          { x, z },
          orePos,
          seatedMiner,
          validPlayers,
          insetBounds,
          floor,
          input.mining?.reachMetres ?? 1.45,
          config,
        );
        if (sitSpot !== null) {
          const distToSit = Math.hypot(sitSpot.x - x, sitSpot.z - z);
          if (distToSit > 0.1) {
            const wp = resolveWaypoint(sitSpot);
            if (wp !== null) {
              const moved = moveToward(
                { x, z },
                wp.point,
                config.walkMps / TICKS_PER_SECOND,
              );
              yaw = yawToward(moved.x - x, moved.z - z, yaw);
              x = moved.x;
              z = moved.z;
              phase =
                Math.hypot(sitSpot.x - x, sitSpot.z - z) <= 0.1 ? "sit" : "walk";
            } else {
              phase = "sit";
            }
          } else {
            phase = "sit";
            yaw = yawToward(orePos.x - x, orePos.z - z, yaw);
          }
        } else {
          phase = "sit";
        }
      } else {
        phase = "sit";
      }
    } else if (
      (input.crossingPortal === true || activePlayers.length === 0) &&
      input.portalMatPosition != null &&
      Number.isFinite(input.portalMatPosition.x) &&
      Number.isFinite(input.portalMatPosition.z)
    ) {
      // 4b. Wait on the portal mat while heroes cross or are behind a portal.
      target = "mat";
      const mat = input.portalMatPosition;
      const distToMat = Math.hypot(mat.x - x, mat.z - z);
      if (distToMat > 0.05) {
        const wp = resolveWaypoint(mat);
        if (wp !== null) {
          const running = wp.totalDist > config.runThresholdMetres + GEOMETRY_EPSILON;
          const speed = running ? config.runMps : config.walkMps;
          const moved = moveToward({ x, z }, wp.point, speed / TICKS_PER_SECOND);
          yaw = yawToward(moved.x - x, moved.z - z, yaw);
          x = moved.x;
          z = moved.z;
          phase = running ? "run" : "walk";
        } else {
          phase = "idle";
        }
      } else {
        phase = "idle";
      }
    } else {
      // 5. Follow target (party midpoint or single hero from data, routing around walls via floor).
      let followTarget: Vec2XZ | null = null;
      if (activePlayers.length > 0) {
        if (config.followTargetSlot === 1 || config.followTargetSlot === 2) {
          partySplitActive = false;
          const pinned =
            activePlayers.find((p) => p.slot === config.followTargetSlot) ??
            activePlayers[0];
          target = pinned.slot === 2 ? "hero-2" : "hero-1";
          followTarget = { x: pinned.x, z: pinned.z };
        } else if (activePlayers.length === 1) {
          partySplitActive = false;
          target = activePlayers[0].slot === 2 ? "hero-2" : "hero-1";
          followTarget = { x: activePlayers[0].x, z: activePlayers[0].z };
        } else {
          const p1 = activePlayers[0];
          const p2 = activePlayers[1];
          const partyGap = Math.hypot(p1.x - p2.x, p1.z - p2.z);
          if (partyGap > config.partySplitDistanceMetres + GEOMETRY_EPSILON) {
            const nearer = findNearestPlayer(x, z, activePlayers)!;
            target = nearer.player.slot === 2 ? "hero-2" : "hero-1";
            followTarget = { x: nearer.player.x, z: nearer.player.z };
            if (!partySplitActive) {
              partySplitActive = true;
              events.push({
                type: "partySplit",
                followingSlot: nearer.player.slot,
                distanceMetres: partyGap,
                position: { x, z },
              });
            }
          } else {
            partySplitActive = false;
            const mid = {
              x: (p1.x + p2.x) * 0.5,
              z: (p1.z + p2.z) * 0.5,
            };
            if (!floor?.sees || floor.sees({ x, z }, mid)) {
              target = "party";
              followTarget = mid;
            } else {
              const nearer = findNearestPlayer(x, z, activePlayers)!;
              target = nearer.player.slot === 2 ? "hero-2" : "hero-1";
              followTarget = { x: nearer.player.x, z: nearer.player.z };
            }
          }
        }
      }

      if (followTarget !== null) {
        const wp = resolveWaypoint(followTarget);
        if (wp !== null && wp.totalDist > config.followDistanceMetres + GEOMETRY_EPSILON) {
          const running = wp.totalDist > config.runThresholdMetres + GEOMETRY_EPSILON;
          const speed = running ? config.runMps : config.walkMps;
          const maxStep = Math.min(
            speed / TICKS_PER_SECOND,
            wp.totalDist - config.followDistanceMetres,
          );
          const moved = moveToward({ x, z }, wp.point, Math.max(0, maxStep));
          const entersWarning = validWarnings.some(
            (w) =>
              Math.hypot(moved.x - w.x, moved.z - w.z) <
              w.radius + config.bodyRadiusMetres - GEOMETRY_EPSILON,
          );
          if (!entersWarning) {
            yaw = yawToward(wp.point.x - x, wp.point.z - z, yaw);
            x = moved.x;
            z = moved.z;
            phase = running ? "run" : "walk";
            attemptedWalkOrRun = true;
          } else {
            phase = "idle";
          }
        } else {
          phase = "idle";
        }
      } else {
        phase = "idle";
      }
    }
  }

  // 6. Apply real walkable floor, dynamic push, hero body separation, bounds, AND per-tick step limit.
  let constrained: Vec2XZ = { x, z };
  if (floor) {
    constrained = floor.walk({ x: prevX, z: prevZ }, constrained);
    if (floor.push) {
      const pushed = floor.push({ x: prevX, z: prevZ }, constrained);
      if (pushed.x !== constrained.x || pushed.z !== constrained.z) {
        constrained = floor.walk({ x: prevX, z: prevZ }, pushed);
      }
    }
  }
  const separated = resolveHeroSeparationAndBounds(
    constrained,
    validPlayers,
    insetBounds,
    floor,
    config,
  );
  // Limit total one-tick displacement (including separation) to run/scared speed.
  const limited = moveToward({ x: prevX, z: prevZ }, separated, maxTickStep);
  const finalPos = floor ? floor.walk({ x: prevX, z: prevZ }, limited) : limited;
  x = finalPos.x;
  z = finalPos.z;

  // 6b. Advance walk coin timer ONLY when both Nubby AND the party genuinely moved (stops walking-in-place farming).
  const actualNubbyMove = Math.hypot(x - prevX, z - prevZ);
  if (attemptedWalkOrRun && actualNubbyMove > MIN_REAL_MOVE_METRES && realPartyMove > 0) {
    walkCoinTimer += 1;
    walkCoinDistanceMetres += realPartyMove;
    if (
      walkCoinTimer >= config.coinWalkDropTicks &&
      walkCoinDistanceMetres >= config.coinWalkDropDistanceMetres
    ) {
      walkCoinTimer = 0;
      walkCoinDistanceMetres = 0;
      dropCoin("walk");
    }
  }

  // 7. Resolve coin pickups by the nearer valid hero (lower slot wins ties).
  const remainingCoins: NubbyCoin[] = [];
  for (const coin of coins) {
    const picker = findNearestPlayer(coin.x, coin.z, validPlayers);
    if (
      picker !== null &&
      picker.dist <= config.coinPickupRadiusMetres + GEOMETRY_EPSILON
    ) {
      const slot = picker.player.slot;
      goldBySlot[slot] += coin.amount;
      partyGold += coin.amount;
      events.push({
        type: "goldGained",
        slot,
        amount: coin.amount,
        reason: "nubby_coin",
        propId: "nubby",
        hitId: coin.id,
        playerGold: goldBySlot[slot],
        partyGold,
        position: { x: coin.x, z: coin.z },
      });
    } else {
      remainingCoins.push(coin);
    }
  }

  return {
    state: {
      phase,
      x,
      z,
      yaw,
      facing: facingFromYaw(yaw),
      bodyRadius: config.bodyRadiusMetres,
      asleep,
      target,
      punchTargetId,
      punchAge,
      punchCooldown,
      nextPunchSeq,
      miningRestTicksRemaining,
      miningMinerSlot,
      walkCoinTimer,
      walkCoinDistanceMetres,
      lastPartyCentroid,
      punchCoinsByEnemy,
      nextCoinSeq,
      coins: remainingCoins,
      goldBySlot,
      partyGold,
      partySplitActive,
      hurtCount,
      seenWarningIds,
    },
    events,
  };
}

/**
 * Replays a recorded sequence of per-tick inputs from the initial state,
 * returning the resulting state and full event log.
 */
export function replayNubby(
  ticks: readonly NubbyTickInput[],
  config: NubbyConfig = nubby,
): { readonly state: NubbyState; readonly events: readonly NubbyEvent[] } {
  let state = createNubby(config);
  const allEvents: NubbyEvent[] = [];

  for (const tick of ticks) {
    const step = stepNubby(state, tick, config);
    state = step.state;
    allEvents.push(...step.events);
  }

  return {
    state,
    events: allEvents,
  };
}

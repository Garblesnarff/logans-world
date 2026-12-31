import { nubby } from "@logans-world/content";
import type { Vec2XZ } from "./caster";
import type { SlotSwingState } from "./mining";
import type { PropStrikeSegment } from "./propContacts";
import type { SlimeAllyStrike, WalkableBounds } from "./slime";
import type { Player, Slot } from "./world";

const TICKS_PER_SECOND = 60;
const GEOMETRY_EPSILON = 1e-9;

export type NubbyConfig = typeof nubby;

export type NubbyPhase = "idle" | "walk" | "run" | "sit" | "punch" | "scared";

export interface NubbyEnemyInput {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  /** Optional active flag (defaults to true). */
  readonly active?: boolean;
  /** Optional watched hero slot (kept for caller compatibility; ally strikes never trigger redHit). */
  readonly watchedSlot?: Slot | null;
}

export interface NubbyWarningInput {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

export interface NubbyMiningInput {
  /** Raw swings array from mining.ts, or omit and pass `isMining`. */
  readonly swings?: readonly Pick<SlotSwingState, "phase">[];
  /** Explicit flag indicating any hero is in a mining swing. */
  readonly isMining?: boolean;
  /** Optional ore position so Nubby sits nearby without blocking the swing. */
  readonly orePosition?: Vec2XZ | null;
}

export interface NubbyTickInput {
  readonly players: readonly Player[];
  readonly enemies?: readonly NubbyEnemyInput[];
  readonly warnings?: readonly NubbyWarningInput[];
  readonly bounds?: WalkableBounds;
  readonly mining?: NubbyMiningInput;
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
  /** Currently punched enemy id, or null. */
  readonly punchTargetId: string | null;
  /** 0-based tick age within the current punch, or -1 when not punching. */
  readonly punchAge: number;
  /** Remaining cooldown ticks before Nubby can start the next punch. */
  readonly punchCooldown: number;
  /** Next sequential punch ID counter. */
  readonly nextPunchSeq: number;
  /** Elapsed walking/running ticks toward the next walk coin drop. */
  readonly walkCoinTimer: number;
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
  /** Underlying strike segment for callers that inspect geometry directly. */
  readonly segment: PropStrikeSegment;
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

export type NubbyEvent =
  | NubbyPartySplitEvent
  | NubbyPunchEvent
  | NubbyCoinDroppedEvent
  | NubbyGoldGainedEvent
  | NubbyScaredEvent;

export interface NubbyStepResult {
  readonly state: NubbyState;
  readonly events: readonly NubbyEvent[];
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

function isValidWarning(warning: NubbyWarningInput): boolean {
  return (
    typeof warning.id === "string" &&
    warning.id.length > 0 &&
    Number.isFinite(warning.x) &&
    Number.isFinite(warning.z) &&
    Number.isFinite(warning.radius) &&
    warning.radius > 0
  );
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
 * Keeps Nubby out of every valid hero's body circle and inside walkable bounds.
 * Handles collinear / pinching two-hero cases via exact circle-circle intersection
 * and deterministic boundary fallback. Never mutates heroes.
 */
function resolveHeroSeparationAndBounds(
  pos: Vec2XZ,
  players: readonly Player[],
  insetBounds: WalkableBounds | undefined,
  config: NubbyConfig,
): Vec2XZ {
  let x = pos.x;
  let z = pos.z;
  const minSep = config.bodyRadiusMetres + config.heroBodyRadiusMetres;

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

  if (isClearOfHeroes({ x, z }, players, minSep)) {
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

  // Deterministic ring candidates around each hero in case bounds clip the intersection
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

function computeSitSpot(
  nubbyPos: Vec2XZ,
  orePos: Vec2XZ,
  players: readonly Player[],
  insetBounds: WalkableBounds | undefined,
  config: NubbyConfig,
): Vec2XZ {
  const nearest = findNearestPlayer(orePos.x, orePos.z, players);
  let dirX = 1;
  let dirZ = 0;
  if (nearest !== null) {
    // Sit to the side of the ore perpendicular to the hero -> ore swing line so Nubby never blocks the swing.
    const sx = orePos.x - nearest.player.x;
    const sz = orePos.z - nearest.player.z;
    const slen = Math.hypot(sx, sz);
    if (slen > GEOMETRY_EPSILON) {
      const px1 = -sz / slen;
      const pz1 = sx / slen;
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
  }
  return clampToBounds(
    {
      x: orePos.x + dirX * config.sitOffsetMetres,
      z: orePos.z + dirZ * config.sitOffsetMetres,
    },
    insetBounds,
  );
}

/**
 * Creates the initial Nubby state from validated @logans-world/content data.
 */
export function createNubby(config: NubbyConfig = nubby): NubbyState {
  const yaw = 0;
  return {
    phase: "idle",
    x: config.spawnXMetres,
    z: config.spawnZMetres,
    yaw,
    facing: facingFromYaw(yaw),
    bodyRadius: config.bodyRadiusMetres,
    punchTargetId: null,
    punchAge: -1,
    punchCooldown: 0,
    nextPunchSeq: 1,
    walkCoinTimer: 0,
    nextCoinSeq: 1,
    coins: [],
    goldBySlot: { 1: 0, 2: 0 },
    partyGold: 0,
    partySplitActive: false,
    seenWarningIds: [],
  };
}

/**
 * Resets Nubby back to the exact initial state.
 */
export function resetNubby(config: NubbyConfig = nubby): NubbyState {
  return createNubby(config);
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
  const validEnemies = (input.enemies ?? []).filter(isValidEnemy);
  const validWarnings = (input.warnings ?? []).filter(isValidWarning);

  let phase: NubbyPhase = state.phase;
  let x = state.x;
  let z = state.z;
  let yaw = state.yaw;
  let punchTargetId: string | null = state.punchTargetId;
  let punchAge = state.punchAge;
  let punchCooldown = state.punchCooldown;
  let nextPunchSeq = state.nextPunchSeq;
  let walkCoinTimer = state.walkCoinTimer;
  let nextCoinSeq = state.nextCoinSeq;
  const goldBySlot: Record<Slot, number> = {
    1: state.goldBySlot[1],
    2: state.goldBySlot[2],
  };
  let partyGold = state.partyGold;
  let partySplitActive = state.partySplitActive;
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

  const dropCoin = (source: "punch" | "walk") => {
    const f = facingFromYaw(yaw);
    // Drop slightly behind Nubby's tail (opposite facing), clamped inside walkable bounds.
    const rawPos: Vec2XZ = {
      x: x - f.x * config.coinDropOffsetMetres,
      z: z - f.z * config.coinDropOffsetMetres,
    };
    const pos = clampToBounds(rawPos, insetBounds);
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

  // 1. Check enemy attack warnings covering Nubby (highest priority: scared & move out, never hurt).
  const coveringWarnings = validWarnings.filter(
    (w) =>
      Math.hypot(x - w.x, z - w.z) <=
      w.radius + config.bodyRadiusMetres + GEOMETRY_EPSILON,
  );

  if (coveringWarnings.length > 0) {
    // Cancel any active punch if scared, preserving cooldown if the hit already landed.
    if (punchAge >= config.punchHitTick) {
      punchCooldown = Math.max(punchCooldown, config.punchCooldownTicks);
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
        const safeSlot: Slot =
          targetEnemy.watchedSlot ?? nearestToEnemy?.player.slot ?? 1;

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
          segment,
        });

        // Drop one coin on each punch that hits.
        dropCoin("punch");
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

    const isMining =
      config.sitWhileMining !== 0 &&
      (input.mining?.isMining === true ||
        (input.mining?.swings?.some((s) => s.phase !== "idle") ?? false));

    if (chosenEnemy !== null) {
      phase = "punch";
      punchTargetId = chosenEnemy.id;
      punchAge = 0;
      yaw = yawToward(chosenEnemy.x - x, chosenEnemy.z - z, yaw);
    } else if (isMining) {
      // 4. Sit near the ore without blocking the swing while any hero is mining.
      const orePos = input.mining?.orePosition ?? null;
      if (
        orePos !== null &&
        Number.isFinite(orePos.x) &&
        Number.isFinite(orePos.z)
      ) {
        const sitSpot = computeSitSpot(
          { x, z },
          orePos,
          validPlayers,
          insetBounds,
          config,
        );
        const distToSit = Math.hypot(sitSpot.x - x, sitSpot.z - z);
        if (distToSit > 0.1) {
          const moved = moveToward(
            { x, z },
            sitSpot,
            config.walkMps / TICKS_PER_SECOND,
          );
          yaw = yawToward(moved.x - x, moved.z - z, yaw);
          x = moved.x;
          z = moved.z;
          phase =
            Math.hypot(sitSpot.x - x, sitSpot.z - z) <= 0.1 ? "sit" : "walk";
        } else {
          phase = "sit";
          yaw = yawToward(orePos.x - x, orePos.z - z, yaw);
        }
      } else {
        phase = "sit";
      }
    } else {
      // 5. Follow target (party midpoint or single hero from data).
      let followTarget: Vec2XZ | null = null;
      if (validPlayers.length > 0) {
        if (config.followTargetSlot === 1 || config.followTargetSlot === 2) {
          partySplitActive = false;
          const pinned =
            validPlayers.find((p) => p.slot === config.followTargetSlot) ??
            validPlayers[0];
          followTarget = { x: pinned.x, z: pinned.z };
        } else if (validPlayers.length === 1) {
          partySplitActive = false;
          followTarget = { x: validPlayers[0].x, z: validPlayers[0].z };
        } else {
          const p1 = validPlayers[0];
          const p2 = validPlayers[1];
          const partyGap = Math.hypot(p1.x - p2.x, p1.z - p2.z);
          if (partyGap > config.partySplitDistanceMetres + GEOMETRY_EPSILON) {
            const nearer = findNearestPlayer(x, z, validPlayers)!;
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
            followTarget = {
              x: (p1.x + p2.x) * 0.5,
              z: (p1.z + p2.z) * 0.5,
            };
          }
        }
      }

      if (followTarget !== null) {
        const dx = followTarget.x - x;
        const dz = followTarget.z - z;
        const dist = Math.hypot(dx, dz);

        if (dist > config.followDistanceMetres + GEOMETRY_EPSILON) {
          const running = dist > config.runThresholdMetres + GEOMETRY_EPSILON;
          const speed = running ? config.runMps : config.walkMps;
          const maxStep = Math.min(
            speed / TICKS_PER_SECOND,
            dist - config.followDistanceMetres,
          );
          const moved = moveToward({ x, z }, followTarget, Math.max(0, maxStep));
          const entersWarning = validWarnings.some(
            (w) =>
              Math.hypot(moved.x - w.x, moved.z - w.z) <
              w.radius + config.bodyRadiusMetres - GEOMETRY_EPSILON,
          );
          if (!entersWarning) {
            yaw = yawToward(dx, dz, yaw);
            x = moved.x;
            z = moved.z;
            phase = running ? "run" : "walk";

            walkCoinTimer += 1;
            if (walkCoinTimer >= config.coinWalkDropTicks) {
              walkCoinTimer = 0;
              dropCoin("walk");
            }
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

  // 6. Enforce hero body separation and walkable bounds on every tick.
  const settled = resolveHeroSeparationAndBounds(
    { x, z },
    validPlayers,
    insetBounds,
    config,
  );
  x = settled.x;
  z = settled.z;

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
      punchTargetId,
      punchAge,
      punchCooldown,
      nextPunchSeq,
      walkCoinTimer,
      nextCoinSeq,
      coins: remainingCoins,
      goldBySlot,
      partyGold,
      partySplitActive,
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

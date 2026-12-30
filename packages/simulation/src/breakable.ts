import rawBreakableConfig from "./breakable.json";
import type { Slot } from "./world";

const MAX_EXTENT_MM = 4096;
const MAX_CUT_RADIUS_CEILING_MM = 512;
const MAX_REPLAYS_CEILING = 4096;

const TOP_LEVEL_FIELDS = [
  "version",
  "maxCutRadiusMm",
  "maxReplaysPerProp",
  "materials",
] as const;

const MATERIAL_FIELDS = [
  "sizeMm",
  "cutRadiusMm",
  "maxIntegrity",
  "integrityLossPerHit",
] as const;

const VEC3_FIELDS = ["x", "y", "z"] as const;

export interface Vec3Mm {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface BreakableMaterialConfig {
  readonly sizeMm: Vec3Mm;
  readonly cutRadiusMm: number;
  readonly maxIntegrity: number;
  readonly integrityLossPerHit: number;
}

export interface BreakableConfig {
  readonly version: 1;
  readonly maxCutRadiusMm: number;
  readonly maxReplaysPerProp: number;
  readonly materials: Readonly<Record<string, BreakableMaterialConfig>>;
}

export interface BreakablePropSpec {
  readonly propId: string;
  readonly material: string;
}

export interface BreakableHit {
  readonly propId: string;
  readonly hitId: string;
  /** Local impact point in integer millimetres: 0 <= coord < sizeMm[axis]. */
  readonly pointMm: Vec3Mm;
  /** Optional player slot attribution; never allows the same hitId to count twice. */
  readonly slot?: Slot;
  /** Optional per-hit cut radius override (integer mm); defaults to the material's cutRadiusMm. */
  readonly cutRadiusMm?: number;
}

export type CompactCarveTuple = readonly [
  propId: string,
  hitId: string,
  xMm: number,
  yMm: number,
  zMm: number,
  cutRadiusMm: number,
];

export interface BreakableReplay {
  readonly version: 1;
  readonly carves: readonly CompactCarveTuple[];
}

export interface BreakablePropState {
  readonly propId: string;
  readonly material: string;
  readonly sizeMm: Vec3Mm;
  readonly cutRadiusMm: number;
  readonly maxIntegrity: number;
  readonly integrity: number;
  readonly integrityRatio: number;
  readonly broken: boolean;
  readonly carveCount: number;
  readonly seenHitIds: readonly string[];
}

export interface BreakableState {
  readonly props: readonly BreakablePropState[];
  readonly replay: BreakableReplay;
}

export interface BreakableCarveEvent {
  readonly type: "carve";
  readonly propId: string;
  readonly hitId: string;
  readonly material: string;
  readonly pointMm: Vec3Mm;
  readonly cutRadiusMm: number;
  readonly integrity: number;
  readonly maxIntegrity: number;
  readonly integrityRatio: number;
  readonly broken: boolean;
}

export interface BreakableBrokenEvent {
  readonly type: "broken";
  readonly propId: string;
  readonly hitId: string;
  readonly material: string;
  readonly pointMm: Vec3Mm;
  readonly carveCount: number;
}

export type BreakableEvent = BreakableCarveEvent | BreakableBrokenEvent;

export type BreakableRejectReason =
  | "malformed_hit"
  | "unknown_prop"
  | "duplicate_hit"
  | "already_broken"
  | "out_of_bounds"
  | "invalid_radius"
  | "capacity_reached";

export interface BreakableRejectedHit {
  readonly propId: string | null;
  readonly hitId: string | null;
  readonly reason: BreakableRejectReason;
}

export interface BreakableStepResult {
  readonly state: BreakableState;
  readonly events: readonly BreakableEvent[];
  readonly rejected: readonly BreakableRejectedHit[];
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function assertExactKeys(
  record: Record<string, unknown>,
  fields: readonly string[],
  name: string,
): void {
  for (const field of fields) {
    if (!Object.hasOwn(record, field)) {
      throw new Error(`${name}.${field} is required`);
    }
  }
  if (Object.keys(record).length !== fields.length) {
    throw new Error(`Unknown ${name} field`);
  }
}

function assertIntegerInRange(
  value: unknown,
  field: string,
  min: number,
  max: number,
): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < min ||
    value > max
  ) {
    throw new Error(`${field} must be an integer in [${min}, ${max}]`);
  }
  return value;
}

function assertNonEmptyId(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${field} must be a non-empty string`);
  }
  return value;
}

function readSizeMm(input: unknown, name: string): Vec3Mm {
  if (!isPlainObject(input)) {
    throw new Error(`${name} must be an object`);
  }
  assertExactKeys(input, VEC3_FIELDS, name);
  const x = assertIntegerInRange(input.x, `${name}.x`, 1, MAX_EXTENT_MM);
  const y = assertIntegerInRange(input.y, `${name}.y`, 1, MAX_EXTENT_MM);
  const z = assertIntegerInRange(input.z, `${name}.z`, 1, MAX_EXTENT_MM);
  return Object.freeze({ x, y, z });
}

/**
 * Validates and deep-freezes a breakable prop configuration and material table.
 */
export function readBreakable(input: unknown): BreakableConfig {
  if (!isPlainObject(input)) {
    throw new Error("breakable must be an object");
  }
  assertExactKeys(input, TOP_LEVEL_FIELDS, "breakable");

  if (input.version !== 1) {
    throw new Error("Unsupported breakable version");
  }

  const maxCutRadiusMm = assertIntegerInRange(
    input.maxCutRadiusMm,
    "breakable.maxCutRadiusMm",
    1,
    MAX_CUT_RADIUS_CEILING_MM,
  );
  const maxReplaysPerProp = assertIntegerInRange(
    input.maxReplaysPerProp,
    "breakable.maxReplaysPerProp",
    1,
    MAX_REPLAYS_CEILING,
  );

  if (!isPlainObject(input.materials)) {
    throw new Error("breakable.materials must be an object");
  }

  const materialEntries = Object.entries(input.materials);
  if (materialEntries.length === 0) {
    throw new Error("breakable.materials must define at least one material");
  }

  const materials: Record<string, BreakableMaterialConfig> = {};

  for (const [materialName, rawMaterial] of materialEntries) {
    assertNonEmptyId(materialName, "breakable.materials key");
    if (!isPlainObject(rawMaterial)) {
      throw new Error(`breakable.materials.${materialName} must be an object`);
    }
    assertExactKeys(
      rawMaterial,
      MATERIAL_FIELDS,
      `breakable.materials.${materialName}`,
    );

    const sizeMm = readSizeMm(
      rawMaterial.sizeMm,
      `breakable.materials.${materialName}.sizeMm`,
    );
    const cutRadiusMm = assertIntegerInRange(
      rawMaterial.cutRadiusMm,
      `breakable.materials.${materialName}.cutRadiusMm`,
      1,
      maxCutRadiusMm,
    );
    const maxIntegrity = assertIntegerInRange(
      rawMaterial.maxIntegrity,
      `breakable.materials.${materialName}.maxIntegrity`,
      1,
      Number.MAX_SAFE_INTEGER,
    );
    const integrityLossPerHit = assertIntegerInRange(
      rawMaterial.integrityLossPerHit,
      `breakable.materials.${materialName}.integrityLossPerHit`,
      1,
      maxIntegrity,
    );

    materials[materialName] = Object.freeze({
      sizeMm,
      cutRadiusMm,
      maxIntegrity,
      integrityLossPerHit,
    });
  }

  return Object.freeze({
    version: 1 as const,
    maxCutRadiusMm,
    maxReplaysPerProp,
    materials: Object.freeze(materials),
  });
}

export const breakableConfig: BreakableConfig =
  readBreakable(rawBreakableConfig);

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function isIntegerMm(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

function isValidVec3Mm(value: unknown): value is Vec3Mm {
  return (
    isPlainObject(value) &&
    isIntegerMm(value.x) &&
    isIntegerMm(value.y) &&
    isIntegerMm(value.z)
  );
}

/**
 * Creates a fresh intact breakable prop state from prop specs and a validated material table.
 */
export function createBreakables(
  props: readonly BreakablePropSpec[],
  config: BreakableConfig = breakableConfig,
): BreakableState {
  if (!Array.isArray(props)) {
    throw new Error("props must be an array");
  }

  const seenPropIds = new Set<string>();
  const propStates: BreakablePropState[] = [];

  for (let i = 0; i < props.length; i++) {
    const spec = props[i];
    if (!isPlainObject(spec)) {
      throw new Error(`props[${i}] must be an object`);
    }
    const propId = assertNonEmptyId(spec.propId, `props[${i}].propId`);
    const materialName = assertNonEmptyId(
      spec.material,
      `props[${i}].material`,
    );
    if (seenPropIds.has(propId)) {
      throw new Error(`Duplicate propId: ${propId}`);
    }
    const material = Object.hasOwn(config.materials, materialName)
      ? config.materials[materialName]
      : undefined;
    if (!material) {
      throw new Error(`Unknown breakable material: ${materialName}`);
    }

    seenPropIds.add(propId);
    propStates.push({
      propId,
      material: materialName,
      sizeMm: { ...material.sizeMm },
      cutRadiusMm: material.cutRadiusMm,
      maxIntegrity: material.maxIntegrity,
      integrity: material.maxIntegrity,
      integrityRatio: 1,
      broken: false,
      carveCount: 0,
      seenHitIds: [],
    });
  }

  return {
    props: propStates,
    replay: {
      version: 1,
      carves: [],
    },
  };
}

/**
 * Resets all registered props in `state` back to full integrity and clears replay/hit history.
 */
export function resetBreakables(
  state: BreakableState,
  config: BreakableConfig = breakableConfig,
): BreakableState {
  const specs: BreakablePropSpec[] = state.props.map((prop) => ({
    propId: prop.propId,
    material: prop.material,
  }));
  return createBreakables(specs, config);
}

/**
 * Exports a compact, JSON-serializable replay of all accepted carve events.
 */
export function exportReplay(state: BreakableState): BreakableReplay {
  return {
    version: 1,
    carves: state.replay.carves.map(
      (tuple): CompactCarveTuple => [
        tuple[0],
        tuple[1],
        tuple[2],
        tuple[3],
        tuple[4],
        tuple[5],
      ],
    ),
  };
}

/**
 * Validates and freezes a compact breakable replay record.
 */
export function readReplay(
  input: unknown,
  config: BreakableConfig = breakableConfig,
): BreakableReplay {
  if (!isPlainObject(input)) {
    throw new Error("replay must be an object");
  }
  assertExactKeys(input, ["version", "carves"], "replay");
  if (input.version !== 1) {
    throw new Error("Unsupported replay version");
  }
  if (!Array.isArray(input.carves)) {
    throw new Error("replay.carves must be an array");
  }

  const carves: CompactCarveTuple[] = [];
  for (let i = 0; i < input.carves.length; i++) {
    const entry = input.carves[i];
    if (!Array.isArray(entry) || entry.length !== 6) {
      throw new Error(`replay.carves[${i}] must be a 6-element tuple`);
    }
    const propId = assertNonEmptyId(entry[0], `replay.carves[${i}][0]`);
    const hitId = assertNonEmptyId(entry[1], `replay.carves[${i}][1]`);
    const xMm = assertIntegerInRange(
      entry[2],
      `replay.carves[${i}][2]`,
      0,
      MAX_EXTENT_MM - 1,
    );
    const yMm = assertIntegerInRange(
      entry[3],
      `replay.carves[${i}][3]`,
      0,
      MAX_EXTENT_MM - 1,
    );
    const zMm = assertIntegerInRange(
      entry[4],
      `replay.carves[${i}][4]`,
      0,
      MAX_EXTENT_MM - 1,
    );
    const cutRadiusMm = assertIntegerInRange(
      entry[5],
      `replay.carves[${i}][5]`,
      1,
      config.maxCutRadiusMm,
    );
    carves.push(Object.freeze([propId, hitId, xMm, yMm, zMm, cutRadiusMm]));
  }

  return Object.freeze({
    version: 1 as const,
    carves: Object.freeze(carves),
  });
}

/**
 * Deterministically processes a tick's incoming hits against breakable scenery props.
 * - Sorts structurally valid hits canonically so simultaneous hits from two players are
 *   order-independent.
 * - Deduplicates by (propId, hitId) so the same hit never counts twice, even across two players.
 * - Validates integer mm bounds and cut radius, updates integrity, appends accepted carves to
 *   the compact replay log, and emits a once-only broken event when integrity reaches zero.
 */
export function stepBreakables(
  state: BreakableState,
  hits: readonly BreakableHit[] = [],
  config: BreakableConfig = breakableConfig,
): BreakableStepResult {
  const mutableProps = state.props.map((prop) => ({
    propId: prop.propId,
    material: prop.material,
    sizeMm: { ...prop.sizeMm },
    cutRadiusMm: prop.cutRadiusMm,
    maxIntegrity: prop.maxIntegrity,
    integrity: prop.integrity,
    integrityRatio: prop.integrityRatio,
    broken: prop.broken,
    carveCount: prop.carveCount,
    seenHitIds: [...prop.seenHitIds],
    seenSet: new Set<string>(prop.seenHitIds),
  }));

  const propById = new Map(mutableProps.map((prop) => [prop.propId, prop]));
  const replayCarves: CompactCarveTuple[] = state.replay.carves.map(
    (tuple): CompactCarveTuple => [
      tuple[0],
      tuple[1],
      tuple[2],
      tuple[3],
      tuple[4],
      tuple[5],
    ],
  );

  const events: BreakableEvent[] = [];
  const rejected: BreakableRejectedHit[] = [];

  if (!Array.isArray(hits)) {
    rejected.push({
      propId: null,
      hitId: null,
      reason: "malformed_hit",
    });
  } else {
    const validHits: BreakableHit[] = [];

    for (const rawHit of hits) {
      if (!isPlainObject(rawHit)) {
        rejected.push({ propId: null, hitId: null, reason: "malformed_hit" });
        continue;
      }

      const propId =
        typeof rawHit.propId === "string" && rawHit.propId.trim().length > 0
          ? rawHit.propId
          : null;
      const hitId =
        typeof rawHit.hitId === "string" && rawHit.hitId.trim().length > 0
          ? rawHit.hitId
          : null;

      if (propId === null || hitId === null || !isValidVec3Mm(rawHit.pointMm)) {
        rejected.push({ propId, hitId, reason: "malformed_hit" });
        continue;
      }

      if (
        rawHit.slot !== undefined &&
        rawHit.slot !== 1 &&
        rawHit.slot !== 2
      ) {
        rejected.push({ propId, hitId, reason: "malformed_hit" });
        continue;
      }

      validHits.push(rawHit as unknown as BreakableHit);
    }

    // Canonical ordering ensures simultaneous hits from two players are order-independent.
    validHits.sort((a, b) => {
      return (
        compareStrings(a.propId, b.propId) ||
        compareStrings(a.hitId, b.hitId) ||
        (a.slot ?? 0) - (b.slot ?? 0) ||
        a.pointMm.x - b.pointMm.x ||
        a.pointMm.y - b.pointMm.y ||
        a.pointMm.z - b.pointMm.z ||
        (a.cutRadiusMm ?? -1) - (b.cutRadiusMm ?? -1)
      );
    });

    for (const hit of validHits) {
      const prop = propById.get(hit.propId);
      if (!prop) {
        rejected.push({
          propId: hit.propId,
          hitId: hit.hitId,
          reason: "unknown_prop",
        });
        continue;
      }

      if (prop.seenSet.has(hit.hitId)) {
        rejected.push({
          propId: hit.propId,
          hitId: hit.hitId,
          reason: "duplicate_hit",
        });
        continue;
      }

      if (prop.broken) {
        rejected.push({
          propId: hit.propId,
          hitId: hit.hitId,
          reason: "already_broken",
        });
        continue;
      }

      const { x, y, z } = hit.pointMm;
      if (
        x < 0 ||
        x >= prop.sizeMm.x ||
        y < 0 ||
        y >= prop.sizeMm.y ||
        z < 0 ||
        z >= prop.sizeMm.z
      ) {
        rejected.push({
          propId: hit.propId,
          hitId: hit.hitId,
          reason: "out_of_bounds",
        });
        continue;
      }

      const material = Object.hasOwn(config.materials, prop.material)
        ? config.materials[prop.material]
        : undefined;
      if (!material) {
        rejected.push({
          propId: hit.propId,
          hitId: hit.hitId,
          reason: "unknown_prop",
        });
        continue;
      }

      const cutRadiusMm =
        hit.cutRadiusMm !== undefined ? hit.cutRadiusMm : material.cutRadiusMm;
      if (
        typeof cutRadiusMm !== "number" ||
        !Number.isSafeInteger(cutRadiusMm) ||
        cutRadiusMm < 1 ||
        cutRadiusMm > config.maxCutRadiusMm
      ) {
        rejected.push({
          propId: hit.propId,
          hitId: hit.hitId,
          reason: "invalid_radius",
        });
        continue;
      }

      if (prop.carveCount >= config.maxReplaysPerProp) {
        rejected.push({
          propId: hit.propId,
          hitId: hit.hitId,
          reason: "capacity_reached",
        });
        continue;
      }

      prop.seenSet.add(hit.hitId);
      prop.seenHitIds.push(hit.hitId);
      prop.carveCount += 1;
      prop.integrity = Math.max(0, prop.integrity - material.integrityLossPerHit);
      prop.integrityRatio = prop.integrity / prop.maxIntegrity;
      const justBroke = prop.integrity === 0;
      prop.broken = justBroke;

      const pointMm: Vec3Mm = { x, y, z };
      replayCarves.push([prop.propId, hit.hitId, x, y, z, cutRadiusMm]);

      events.push({
        type: "carve",
        propId: prop.propId,
        hitId: hit.hitId,
        material: prop.material,
        pointMm,
        cutRadiusMm,
        integrity: prop.integrity,
        maxIntegrity: prop.maxIntegrity,
        integrityRatio: prop.integrityRatio,
        broken: justBroke,
      });

      if (justBroke) {
        events.push({
          type: "broken",
          propId: prop.propId,
          hitId: hit.hitId,
          material: prop.material,
          pointMm,
          carveCount: prop.carveCount,
        });
      }
    }
  }

  const nextProps: BreakablePropState[] = mutableProps.map((prop) => ({
    propId: prop.propId,
    material: prop.material,
    sizeMm: prop.sizeMm,
    cutRadiusMm: prop.cutRadiusMm,
    maxIntegrity: prop.maxIntegrity,
    integrity: prop.integrity,
    integrityRatio: prop.integrityRatio,
    broken: prop.broken,
    carveCount: prop.carveCount,
    seenHitIds: prop.seenHitIds,
  }));

  return {
    state: {
      props: nextProps,
      replay: {
        version: 1,
        carves: replayCarves,
      },
    },
    events,
    rejected,
  };
}

/**
 * Reconstructs breakable prop state by validating and replaying a compact BreakableReplay.
 */
export function replayBreakables(
  props: readonly BreakablePropSpec[],
  replayInput: unknown,
  config: BreakableConfig = breakableConfig,
): BreakableStepResult {
  const validatedReplay = readReplay(replayInput, config);
  let state = createBreakables(props, config);
  const allEvents: BreakableEvent[] = [];
  const allRejected: BreakableRejectedHit[] = [];

  for (const [propId, hitId, x, y, z, cutRadiusMm] of validatedReplay.carves) {
    const step = stepBreakables(
      state,
      [{ propId, hitId, pointMm: { x, y, z }, cutRadiusMm }],
      config,
    );
    state = step.state;
    allEvents.push(...step.events);
    allRejected.push(...step.rejected);
  }

  return {
    state,
    events: allEvents,
    rejected: allRejected,
  };
}

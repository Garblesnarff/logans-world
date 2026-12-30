/** The parts of Three.js that the types need. They come from the module you pass in, so this folder imports nothing. */
interface ThreeLike {
  Group: new () => object;
  Matrix4: new () => object;
}
interface Point { x: number; y: number; z: number }

export type WaystoneDressing = "intact" | "empty" | "broken";
export type WaystoneVariant = "a" | "b" | "c" | "d";

export interface WaystoneLook { variant: WaystoneVariant; turn: number; grass: WaystoneVariant; grassTurn: number; tone: number; warm: number }
export interface WaystoneMesh { triangles: number; min: number[]; max: number[]; radius: number }
export interface WaystoneFacts {
  version: number;
  seed: number;
  units: string;
  /** Metres. seat is the underside of the cube: nothing of the kit is above it. */
  core: { size: number; centre: [number, number, number]; seat: number; pins: { at: number; size: number }; floor: number };
  variants: WaystoneVariant[];
  designs: Record<WaystoneVariant, string>;
  states: WaystoneDressing[];
  meshes: Record<string, WaystoneMesh>;
}
export interface WaystoneChip { x: number; y: number; z: number; tilt: number; yaw: number; scale: number }
export interface WaystoneOptions {
  /** Most waystones at one time, 1 to 256. Memory is set aside once. Default 16. */
  capacity?: number;
  /** Chips lie still and then go, without flight or dust. No wind. */
  reducedMotion?: boolean;
}
export interface Waystones<Group = object, Matrix4 = object> {
  readonly root: Group;
  readonly size: number;
  readonly activeChips: number;
  add(place?: { x?: number; y?: number; z?: number; yaw?: number; seed?: number; dressing?: WaystoneDressing }): number;
  remove(id: number): void;
  dress(id: number, dressing: WaystoneDressing): void;
  read(id: number): WaystoneLook & { seed: number; dressing: WaystoneDressing };
  /** Place of the 512 mm cube in the space of root. */
  coreMatrix(id: number, target?: Matrix4): Matrix4;
  /** pointMm is a hit on the cube in its own 0 to 511 millimetres. Without it the chips come from the rim. */
  burst(id: number, burst: { tick: number; pointMm?: Point | null; seed?: number }): void;
  sample(tick: number): void;
  clear(): void;
  dispose(): void;
}
export const facts: WaystoneFacts;
export const chips: Readonly<{ perBurst: number; dust: number; bursts: number; settled: number; clear: number; end: number; still: number }>;
export function random(seed: number): () => number;
export function look(seed: number): WaystoneLook;
export function planBurst(seed: number, point?: Point | null): object[];
export function chipAt(chip: object, age: number, reduced?: boolean): WaystoneChip | null;
export function createWaystones<T extends ThreeLike>(
  three: T,
  loader: new () => { loadAsync(url: string): Promise<any> },
  options?: WaystoneOptions,
): Promise<Waystones<InstanceType<T["Group"]>, InstanceType<T["Matrix4"]>>>;

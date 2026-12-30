/** The parts of Three.js that the types need. They come from the module you pass in, so this folder imports nothing. */
interface ThreeLike { Group: new () => object; Matrix4: new () => object }
interface Point { x: number; y: number; z: number }

export type PillarState = "intact" | "damaged" | "collapsed";
export type DoorState = "hidden" | "found" | "open";
export interface FirstRoomOptions {
  /** Picks the variants. The shape of the room never changes. Default 1. */
  seed?: number;
  /** No flight, no dust, no drift, no moving door: states change in place. */
  reducedMotion?: boolean;
  /** "low" has no shadow, three lamps in place of four, and fewer sparks. */
  detail?: "full" | "low";
  /** false when the real blue entrance stands above the room. */
  stairs?: boolean;
}
export interface FirstRoomLayout {
  join: { to: string; position: [number, number, number]; yaw: number; scale: number; replaces: string };
  stairs: { rise: number; depth: number; count: number };
  walls: { path: [number, number][]; courses: number[]; courseHeight: number };
  floor: { y: number; cells: [number, number, number | null][] };
  walk: { polygon: [number, number][]; margin: number; note: string };
  pillars: { id: number; x: number; z: number; stop: number; rubbleStop: number; core: [number, number, number] }[];
  pillar: { states: PillarState[]; coreSize: number; seat: number; crownBase: number };
  seam: { x: number; z: number; cores: [number, number, number][]; stop: number; size: [number, number]; coreSize: number };
  door: { x: number; z: number; width: number; height: number; states: DoorState[]; ticks: { found: number; open: number } };
  pool: { x: number; z: number; r: number };
}
export interface FirstRoom<Group = object, Matrix4 = object> {
  readonly root: Group;
  readonly layout: FirstRoomLayout;
  readonly activeChips: number;
  readonly lights: object[];
  /** Place of the 512 mm cube of pillar 0 to 3, in the space of root. */
  coreMatrix(pillar: number, target?: Matrix4): Matrix4;
  /** Place of the ore cubes: 0 left, 1 right. */
  seamMatrix(cube: number, target?: Matrix4): Matrix4;
  pillar(id: number, state: PillarState, at?: { tick?: number }): void;
  door(state: DoorState, at?: { tick?: number }): void;
  glint(on: boolean): void;
  /** Chips from a hit on pillar 0 to 3 or on the ore. pointMm is the hit on the cube in its own 0 to 511 millimetres. */
  burst(on: number | "ore-0" | "ore-1", at: { tick: number; pointMm?: Point | null; seed?: number }): void;
  read(): { seed: number; pillars: { state: PillarState; variant: string }[]; door: DoorState; glint: boolean };
  sample(tick: number): void;
  view(camera: object, heroes: { x: number; y?: number; z: number }[]): void;
  clear(): void;
  dispose(): void;
}
export const layout: FirstRoomLayout;
export const doorTime: { found: number; back: number; open: number };
export const fall: { land: number };
export function random(seed: number): () => number;
export function wallDistance(x: number, z: number): number;
export function constrain(p: { x: number; z: number }, states?: PillarState[]): { x: number; z: number };
export function plan(seed?: number, stairs?: boolean): { mesh: string; x: number; y: number; z: number; yaw: number; tone: number; scale?: number }[];
export function doorAt(state: DoorState, age: number, reduced?: boolean): { sink: number; drop: number; glow: number; ghost: number; shake: number };
export function crownAt(age: number, reduced?: boolean): { drop: number; tilt: number } | null;
export function createFirstRoom<T extends ThreeLike>(three: T, loader: new () => { loadAsync(url: string): Promise<unknown> }, options?: FirstRoomOptions): Promise<FirstRoom<InstanceType<T["Group"]>, InstanceType<T["Matrix4"]>>>;

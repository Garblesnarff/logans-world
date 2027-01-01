import type * as Three from "three";
/** A circle of ice that starts on a tick. y: the floor, without it the height of createIceFloor. Without radius and stay: the numbers in ice-boss.json. */
export interface Patch { tick: number; x: number; z: number; y?: number; radius?: number; stay?: number }
/** An oval place without ice: half its length along x when turn is 0, and half its width. mixed: false for lava, true for the mixture. */
export interface Hole { x: number; z: number; turn?: number; long: number; wide: number; mixed?: boolean }
export interface IceFloor {
  root: Three.Group;
  /** At most 4 patches. A fifth takes the place of one that has melted, or of the oldest. */
  freeze(patch: Patch): void;
  holes(list: Hole[]): void;
  /** All ice that is there starts to melt now, also ice that still spreads. */
  melt(tick: number): void;
  view(camera: Three.Camera): void;
  sample(tick: number): void;
  /** The patches as data, for iceAt and onIce. */
  read(): Required<Patch>[];
  clear(): void;
  dispose(): void;
}
/** One patch on one tick, or null when there is no ice. */
export function iceAt(patch: Patch, tick: number): { radius: number; state: "spread" | "stay" | "melt" } | null;
/** Is this place ice? For the rules: it needs no picture and no Three.js. */
export function onIce(patches: Patch[], x: number, z: number, tick: number, holes?: Hole[]): boolean;
export function createIceFloor(three: typeof Three, GLTFLoader: new () => { loadAsync(url: string): Promise<any> }, options?: { reducedMotion?: boolean; height?: number }): Promise<IceFloor>;

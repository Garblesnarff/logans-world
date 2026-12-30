import type * as Three from "three";
import type { Point } from "./dragon.js";
export type Module = "FloorA" | "FloorB" | "FloorC" | "Crater" | "RockS" | "RockL" | "Spire";
export interface Place { x: number; y?: number; z: number; turn?: number; size?: number }
export interface Mars {
  root: Three.Group;
  /** Water flies from one place to the other. ticks: how long it runs. Returns the tick on which the first drop lands. */
  pour(o: { tick: number; from: Point; to: Point; ticks?: number }): number;
  /** The mixture grows over the lava of this pool. */
  mix(pool: number, o: { tick: number }): void;
  /** The pool is lava again. */
  lava(pool: number): void;
  view(camera: Three.Camera): void;
  sample(tick: number): void;
  clear(): void;
  dispose(): void;
}
export function createMars(three: typeof Three, GLTFLoader: new () => { loadAsync(url: string): Promise<any> }, options?: { modules?: (Place & { name: Module })[]; pools?: Place[]; springs?: Place[]; reducedMotion?: boolean }): Promise<Mars>;

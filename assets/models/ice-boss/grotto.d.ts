import type * as Three from "three";
import type { Point } from "./ice-boss.js";
import type { Hole } from "./ice-floor.js";
export type Module = "FloorA" | "FloorB" | "FloorC" | "BlockS" | "BlockL" | "Spire";
export interface Place { x: number; y?: number; z: number; turn?: number; size?: number }
export interface Grotto {
  root: Three.Group;
  /** The places without ice, for createIceFloor and for onIce. */
  /** Only for previews. `mixed` is true as soon as mix() is called, before the mixture covers the lava. In the game the rules own the list of holes. */
  holes(): Hole[];
  /** Water flies from one place to the other. ticks: how long it runs. Returns the tick on which the first drop lands. */
  pour(o: { tick: number; from: Point; to: Point; ticks?: number }): number;
  /** The mixture grows over the lava of this crack. */
  mix(crack: number, o: { tick: number }): void;
  /** The crack is lava again. */
  lava(crack: number): void;
  view(camera: Three.Camera): void;
  sample(tick: number): void;
  clear(): void;
  dispose(): void;
}
export function createGrotto(three: typeof Three, GLTFLoader: new () => { loadAsync(url: string): Promise<any> }, options?: { modules?: (Place & { name: Module })[]; cracks?: Place[]; springs?: Place[]; reducedMotion?: boolean }): Promise<Grotto>;

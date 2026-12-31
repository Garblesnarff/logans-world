import type * as THREE from "three";
import type { GLTFLoader as Loader } from "three/examples/jsm/loaders/GLTFLoader.js";
export type Place = { x: number; z: number };
export type HutHero = Place & { /** the floor under the hero, default 0 */ y?: number; /** false: no moth sits on this hero */ ride?: boolean };
export interface HutOptions {
  /** How many moths. Default 400. "low" draws 200 at most. */
  moths?: number;
  reducedMotion?: boolean;
  detail?: "high" | "low";
  /** false leaves out the yard, the road and the fence, for a map that has its own. */
  outside?: boolean;
}
export interface Hut {
  root: THREE.Group;
  layout: typeof layout;
  lights: THREE.PointLight[];
  moths: { mesh: THREE.Mesh; shown: number; count: number };
  /** Without a tick: at once. Returns the tick on which it is done. */
  show(view: "inside" | "outside", options?: { tick?: number }): number;
  door(to: "open" | "closed", options?: { tick?: number }): number;
  /** Shows light and a heart. Returns the tick of "healed". It changes no health. */
  heal(hero: 0 | 1, options: { tick: number; at?: Place }): number;
  view(camera: THREE.Camera, heroes?: (HutHero | null | undefined)[]): void;
  sample(tick: number): void;
  read(): { view: "inside" | "outside"; door: "open" | "closed"; heals: ({ tick: number; x: number; z: number } | null)[]; moths: number };
  clear(): void;
  dispose(): void;
}
type Socket = { x: number; y: number; z: number; yaw: number; size: number[]; note: string };
export const layout: {
  version: number;
  ticksPerSecond: number;
  size: { width: number; depth: number; ridge: number; top: number };
  door: Place & { width: number; height: number; stop: number; note: string };
  inside: { polygon: number[][]; note: string };
  yard: Place & { radius: number; stop: number; gate: Place & { width: number } };
  outline: number[][];
  blocks: (Place & { id: string; w?: number; d?: number; r?: number; yaw?: number })[];
  heal: Place[];
  nubby: (Place & { yaw: number })[];
  basket: Place & { radius: number };
  beds: (Place & { hero: number })[];
  sockets: Record<"wood-pile" | "trade" | "golden-pickaxe", Socket>;
  cues: { door: Record<"open" | "wide", number>; inside: Record<"start" | "lift" | "off", number>; outside: Record<"start" | "drop" | "on", number>; heal: Record<"start" | "sparks" | "healed" | "end", number> };
  perches: number[][];
};
/** Is this place free for a hero? For previews and tests. */
export function free(at: Place, radius?: number): boolean;
export function createHut(three: typeof THREE, loader: typeof Loader, options?: HutOptions): Promise<Hut>;

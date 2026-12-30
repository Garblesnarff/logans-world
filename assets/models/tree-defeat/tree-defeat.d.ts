import type * as Three from "three";
export type Role = "caster" | "healer";
export interface Point { x: number; y?: number; z: number }
export interface DefeatFacts {
  version: number; ticksPerSecond: number; skeleton: string; clipOwns: string[]; runtimeOwns: string[];
  clips: Record<"Defeat" | "Rest" | "Leave" | "Return", { ticks: number; loop: boolean; reduced: string }>;
  acts: {
    defeat: { clip: string; ticks: number; cues: { defeatHit: number; sneeze: number; rewardOut: number; rewardLanded: number; rest: number } };
    leave: { clip: string; ticks: number; cues: { wave: number; dig: number; gone: number; sproutGone: number } };
    return: { clip: string; from: number; ticks: number; cues: { sprout: number; out: number; landed: number; leaves: number; ready: number } };
  };
  reward: { flight: number; column: { height: number; radius: number }; pickup: { ticks: number; burst: number }; landing: { position: [number, number, number]; note: string } };
  rest: Record<string, [number, number, number]>;
}
export interface TreeDefeatOptions {
  reducedMotion?: boolean;
  /** Height of the floor at a place in the world. null: the height of the foot of the tree. */
  ground?: (x: number, z: number) => number | null;
  /** Places in the pool of rewards, 1 to 16. Default 4. */
  rewards?: number;
}
export interface TreeDefeat {
  /** Add it to the scene at 0, 0, 0. */
  root: Three.Group;
  facts: DefeatFacts;
  /** A group that holds the loaded tree.glb. */
  bind(tree: Three.Object3D): void;
  /** The last hit. slot is the place of the reward for pickup(). */
  defeat(o: { tick: number; landing?: Point; reward?: boolean; seed?: number }): { slot: number | null; landing: Point | null };
  leave(o: { tick: number }): void;
  comeBack(o: { tick: number; role?: Role }): void;
  /** A reward without the tree, for another boss or a chest. */
  reward(o: { tick: number; from: Point; to: Point }): number;
  pickup(o: { tick: number; by: Point; slot?: number }): void;
  /** The stars turn to the camera. Call it before sample. */
  view(camera: Three.Camera): void;
  /** Draws one tick. Call it after your own tree code. true: the kit has the tree. */
  sample(tick: number): boolean;
  read(): { act: "defeat" | "leave" | "return" | null; since: number | null; rewards: number; shown: Record<string, number> };
  clear(): void;
  dispose(): void;
}
export const facts: DefeatFacts;
export function createTreeDefeat(three: typeof Three, GLTFLoader: new () => { loadAsync(url: string): Promise<any> }, options?: TreeDefeatOptions): Promise<TreeDefeat>;

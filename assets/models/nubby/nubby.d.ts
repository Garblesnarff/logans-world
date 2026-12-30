import type * as Three from "three";
export type Loop = "Idle" | "Walk" | "Run" | "Cheer" | "Scared" | "Sit";
export type Clip = Loop | "Punch" | "Drop";
/** y: without it, the ground. */
export interface Point { x: number; y?: number; z: number }
export interface CoinPath { from: Required<Point>; to: Required<Point> }
export interface NubbyFacts {
  version: number; ticksPerSecond: number; units: string;
  bounds: { min: number[]; max: number[]; height: number; radius: number; note: string };
  /** Drawing only. point: from his feet, with his face along -Z. */
  punch: { reach: number; point: number[]; hit: number; recovered: number; mesh: { atHit: number; farthest: number; tick: number }; note: string };
  clips: Record<Clip, { ticks: number; loop: boolean; next: string | null; reduced: string }>;
  stride: { Walk: number; Run: number; note: string };
  cues: {
    Walk: { stepL: number; stepR: number }; Run: { stepL: number; stepR: number }; Punch: { windup: number; ready: number; hit: number; recover: number };
    Drop: { windup: number; jump: number; coin: number; land: number; newCoin: number }; Cheer: { jump: number; land: number; jump2: number; land2: number };
  };
  coin: { radius: number; from: number[]; land: number; rest: number; fly: number; note: string };
}
export interface PlayOptions {
  tick: number;
  /** Speed of the clip. For Walk: speed / 3. For Run: speed / 6. */
  rate?: number;
  /** The loop after a Punch or a Drop. */
  then?: Loop;
  /** Where the coin of a Drop comes to rest. Without it: 1 m in front of him. */
  to?: Point;
  /** Moves that place a little to the side. */
  seed?: number;
}
export interface Nubby {
  /** Add it to the scene at 0, 0, 0. */
  root: Three.Group;
  facts: NubbyFacts;
  /** yaw 0: the face looks along -Z. Call it each frame while he moves. */
  place(nubby: number, at: Point & { yaw?: number }): void;
  /** Drop returns the number of its coin, the other clips return null. */
  play(nubby: number, clip: Clip, o: PlayOptions): number | null;
  /** A coin without Nubby, for example from the ore. */
  coin(o: { tick: number; from: Point; to: Point }): number;
  /** The coin flies to the hero. false: it is taken already, or its place in the pool has a new coin. */
  take(coin: number, o: { tick: number; to: Point }): boolean;
  remove(nubby: number): void;
  /** The stars turn to the camera. Call it before sample. */
  view(camera: Three.Camera): void;
  sample(tick: number): void;
  read(): { nubbies: (({ name: Clip; tick: number; rate: number } & Required<Point> & { yaw: number }) | null)[]; coins: ({ id: number; tick: number; taken: boolean } & Required<Point>)[] };
  clear(): void;
  dispose(): void;
}
export const facts: NubbyFacts;
/** The place of a coin, age ticks after it leaves. turn and flip in radians. */
export function coinAt(path: CoinPath, age: number, reduced?: boolean): Required<Point> & { turn: number; flip: number };
export function createNubby(three: typeof Three, GLTFLoader: new () => { loadAsync(url: string): Promise<any> }, options?: { nubbies?: number; coins?: number; ground?: (x: number, z: number) => number | null; reducedMotion?: boolean }): Promise<Nubby>;

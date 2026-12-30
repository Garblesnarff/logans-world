import type * as Three from "three";
export type Clip = "Hidden" | "Wake" | "Idle" | "Hop" | "Turn" | "SafeHit" | "RedHit";
export interface Point { x: number; /** Without it: the ground. */ y?: number; z: number }
export interface SlimeFacts {
  version: number; ticksPerSecond: number; units: string;
  bounds: { body: { min: number[]; max: number[] }; height: number; radius: number; stone: { size: number; above: number } };
  /** Degrees round +Y, from the way that the face looks. */
  redSide: { centre: number; arc: number; from: number; to: number; note: string };
  clips: Record<Clip | "Explode", { ticks: number; loop: boolean; next: string | null; reduced: string }>;
  hop: { distance: number; ticks: number; leave: number; land: number; height: number };
  turn: { ticks: number; from: number; to: number; most: number };
  cues: {
    Hidden: { peek: number; shut: number }; Wake: { rattle: number; jump: number; land: number; stoneBreaks: number; awake: number };
    Hop: { windup: number; leave: number; land: number }; Turn: { turn: number }; SafeHit: { bounce: number; laugh: number }; RedHit: { redHit: number; pop: number };
  };
  burst: { ticks: number; stars: number; paper: number; dropsLand: number; dropsFade: number };
}
export interface SecretSlime {
  /** Add it to the scene at 0, 0, 0. */
  root: Three.Group;
  facts: SlimeFacts;
  /** yaw 0: the face looks along -Z. Call it each frame while the slime moves. */
  place(slime: number, at: Point & { yaw?: number }): void;
  /** RedHit also starts the explosion on its pop cue, at the place that the slime has now. */
  play(slime: number, clip: Clip, o: { tick: number }): void;
  burst(o: { tick: number; at: Point; yaw?: number; seed?: number }): void;
  remove(slime: number): void;
  /** The stars turn to the camera. Call it before sample. */
  view(camera: Three.Camera): void;
  sample(tick: number): void;
  read(): { slimes: (({ name: Clip; tick: number } & Required<Point> & { yaw: number }) | null)[]; bursts: number; shown: Record<string, number> };
  clear(): void;
  dispose(): void;
}
export const facts: SlimeFacts;
/** 0 to 1: how far the game has moved (Hop) or turned (Turn) the slime, t ticks into the clip. */
export function motion(clip: Clip, t: number): number;
export function createSecretSlime(three: typeof Three, GLTFLoader: new () => { loadAsync(url: string): Promise<any> }, options?: { slimes?: number; bursts?: number; reducedMotion?: boolean; ground?: (x: number, z: number) => number | null }): Promise<SecretSlime>;

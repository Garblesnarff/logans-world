import type * as Three from "three";
export type Loop = "Idle" | "Stomp" | "Stuck" | "Beaten";
export type Clip = Loop | "TurnL" | "TurnR" | "Breath" | "Tail" | "Hurt" | "Healed" | "Defeat" | "Exit" | "Return";
export interface Point { x: number; y: number; z: number }
/** Metres and degrees from the middle of the dragon, round his face. Ticks of the clip. Drawing only: the game decides who is hit. */
export interface Attack { shape: "arc"; reach: number; inner: number; arc: number; centre: number; tell: number[]; strike: number[] }
export interface DragonFacts {
  version: number; ticksPerSecond: number; units: string;
  bounds: { min: number[]; max: number[]; height: number; radius: number; wingSpan: number; note: string };
  /** next: the loop after the clip. null: he is gone. */
  clips: Record<Clip, { ticks: number; loop: boolean; next: Loop | null; reduced: string }>;
  stride: { Stomp: number; note: string };
  turn: { from: number; to: number; most: number; note: string };
  cues: Record<Clip, Record<string, number>>;
  attacks: { Breath: Attack & { land: number; sweep: number[]; mouth: number[] }; Tail: Attack; note: string };
  sockets: { chest: number[]; head: number[]; nose: number[]; note: string };
  stuck: { depth: number; radius: number; note: string };
  heal: { travel: number; every: number; note: string };
  mars: { tile: number; sky: string; far: string; modules: string[]; pool: { radius: number; surface: number; outside: number; mixTicks: number; note: string }; spring: { basin: number[]; radius: number }; crater: number; note: string };
}
export interface Dragon {
  /** Add it to the scene at 0, 0, 0. */
  root: Three.Group;
  facts: DragonFacts;
  /** yaw 0: the face looks along -Z. Call it each frame while he moves. y: without it, the ground. */
  place(at: { x: number; z: number; y?: number; yaw?: number }): void;
  /** then: the loop after the clip. Without it: next in dragon.json. In the goo, Hurt and Healed go back to Stuck. rate for Stomp: speed / 1.8. */
  play(clip: Clip, o: { tick: number; rate?: number; then?: Loop }): void;
  /** Hearts fly from the tree to his chest. Returns the tick on which the first one arrives. */
  heal(o: { tick: number; from: Point; hearts?: number }): number;
  /** The place in the world, after the last sample. */
  socket(name: "chest" | "head" | "nose" | "mouth"): Point;
  /** Stars and hearts turn to the camera. Call it before sample. */
  view(camera: Three.Camera): void;
  sample(tick: number): void;
  read(): { act: ({ name: Clip; tick: number; rate: number; yaw: number } & Point) | null; links: number };
  clear(): void;
  dispose(): void;
}
type Loader = new () => { loadAsync(url: string): Promise<any> };
export const facts: DragonFacts;
/** Where the fire is on the floor, k ticks after the start of Breath. angle in degrees from his face, plus is to his left. null: no fire. */
export function fireAt(k: number): { angle: number; near: number; far: number } | null;
/** How much of a turn is done, k ticks after the start of TurnL or TurnR: 0 to 1. */
export function turnAt(k: number): number;
export function createDragon(three: typeof Three, GLTFLoader: Loader, options?: { reducedMotion?: boolean; ground?: (x: number, z: number) => number | null }): Promise<Dragon>;

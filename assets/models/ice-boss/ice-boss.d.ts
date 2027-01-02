import type * as Three from "three";
export type Loop = "Idle" | "Glide" | "Stuck" | "Beaten";
export type Clip = Loop | "TurnL" | "TurnR" | "Freeze" | "Twirl" | "Slide" | "Hurt" | "Healed" | "Defeat" | "Exit" | "Return";
export interface Point { x: number; y: number; z: number }
/** Metres from the boss, ticks of the clip. Drawing only: the game decides who is hit. */
export interface Circle { shape: "circle"; reach: number; centre: number[]; tell: number[]; strike: number[] }
export interface IceBossFacts {
  version: number; ticksPerSecond: number; units: string;
  bounds: { min: number[]; max: number[]; height: number; radius: number; ring: number; note: string };
  /** next: the loop after the clip. null: it is gone. */
  clips: Record<Clip, { ticks: number; loop: boolean; next: Loop | null; reduced: string }>;
  stride: { Glide: number; note: string };
  turn: { from: number; to: number; most: number; note: string };
  cues: Record<Clip, Record<string, number>>;
  attacks: {
    Freeze: Circle;
    Twirl: Circle & { hold: { radius: number; height: number; from: number; to: number; most: number }; spin: { from: number; to: number; degrees: number }; throw: { metres: number; ticks: number } };
    Slide: { shape: "lane"; length: number; width: number; tell: number[]; strike: number[] };
    note: string;
  };
  ice: { shape: "circle"; radius: number; cell: number; spread: number; stay: number; melt: number; gap: number; rim: number; most: number; note: string };
  sockets: { chest: number[]; head: number[]; nose: number[]; note: string };
  stuck: { depth: number; radius: number; note: string };
  heal: { travel: number; every: number; note: string };
  daze: { ticks: number; note: string };
  grotto: { tile: number; sky: string; far: string; modules: string[]; crack: { long: number; wide: number; surface: number; mixTicks: number; note: string }; spring: { basin: number[]; radius: number }; note: string };
}
export interface IceBoss {
  /** Add it to the scene at 0, 0, 0. */
  root: Three.Group;
  facts: IceBossFacts;
  /** yaw 0: the face looks along -Z. Call it each frame while it moves. y: without it, the ground. */
  place(at: { x: number; z: number; y?: number; yaw?: number }): void;
  /** You can schedule clips ahead, in the order of their ticks: all stay until clear(). A call removes the clips that start later than its tick. Before the tick of the first clip the boss is not to see. then: the loop after the clip. Without it: next in ice-boss.json. In the mixture, Hurt and Healed go back to Stuck. rate for Glide: speed / 2.5. metres for Slide: a shorter way. */
  play(clip: Clip, o: { tick: number; rate?: number; then?: Loop; metres?: number }): void;
  /** Hearts fly from the tree to its chest. Returns the tick on which the first one arrives. */
  heal(o: { tick: number; from: Point; hearts?: number }): number;
  /** Stars over a hero who was spun. y: the floor under the hero. */
  daze(o: { tick: number; x: number; z: number; y?: number }): void;
  /** The place in the world, after the last sample. */
  socket(name: "chest" | "head" | "nose"): Point;
  /** Stars, flakes and hearts turn to the camera. Call it before sample. */
  view(camera: Three.Camera): void;
  sample(tick: number): void;
  read(): { act: ({ name: Clip; tick: number; rate: number; metres: number; yaw: number } & Point) | null; links: number };
  clear(): void;
  dispose(): void;
}
type Loader = new () => { loadAsync(url: string): Promise<any> };
export const facts: IceBossFacts;
/** How much of a turn is done, k ticks after the start of TurnL or TurnR: 0 to 1. */
export function turnAt(k: number): number;
/** How much of its way is done, k ticks after the start of Slide: 0 to 1. */
export function slideAt(k: number): number;
/** How far Twirl has turned it, in degrees. Plus is to its left. */
export function spinAt(k: number): number;
/** Where a caught hero is, k ticks after the start of Twirl, from the boss and before its yaw. null: not caught yet, or free. angle: degrees round -Z where the hero was caught, plus is to the left of the boss. */
export function holdAt(k: number, o?: { angle?: number; reducedMotion?: boolean }): (Point & { yaw: number }) | null;
export function createIceBoss(three: typeof Three, GLTFLoader: Loader, options?: { reducedMotion?: boolean; ground?: (x: number, z: number) => number | null }): Promise<IceBoss>;

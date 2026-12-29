import type * as Three from "three";

export type WindfallState = "calm" | "windup" | "release" | "lost" | "recovery";

/** The part of treeRound().frame that the environment reads. */
export interface WindfallCasting {
  caster: { age: number; aim: { lost: boolean } };
  lostAge: number;
}
export interface WindfallFrame {
  /** Simulation tick, 60 per second. A paused game sends the same tick again. */
  tick: number;
  casting?: WindfallCasting | null;
}
export interface WindfallTiming {
  windupTicks: number;
  releaseTicks: number;
  recoveryTicks: number;
}
export interface WindfallMood {
  state: WindfallState;
  seeds: { wake: number; twist: number }[];
  shard: number;
  pull: number;
  swirl: number;
  time: number;
}
export interface WindfallOptions {
  /** Pass casterConfig from the simulation. */
  caster?: WindfallTiming;
  /** "low" keeps 40% of the grass and flowers and drops moving shade. */
  detail?: "full" | "low";
  reducedMotion?: boolean;
}
export interface Windfall {
  readonly root: Three.Group;
  /** Stands in for the old pillar. It has its own materials, so the game may fade it. */
  readonly pillar: Three.Group;
  readonly manifest: any;
  readonly sockets: any;
  readonly mood: WindfallMood | null;
  mount(scene: Three.Scene): void;
  unmount(): void;
  sample(frame: WindfallFrame): WindfallMood;
  view(camera: Three.Camera, players?: readonly { x: number; y: number; z: number }[]): void;
  dispose(): void;
}
export function windfallMood(frame: WindfallFrame, caster: WindfallTiming, reducedMotion?: boolean): WindfallMood;
export function createWindfall(three: typeof Three, loader: any, options?: WindfallOptions): Promise<Windfall>;

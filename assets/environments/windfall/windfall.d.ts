/** The parts of Three.js that the types need. They come from the module you pass in, so this folder imports nothing. */
interface ThreeLike {
  Group: new () => object;
  Scene: new () => object;
}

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
  /** "low" keeps 30% of the grass and flowers, drops moving shade, and lets only the bridge, shard and cradle cast shadows. */
  detail?: "full" | "low";
  reducedMotion?: boolean;
}
export interface Windfall<Group = object, Scene = object> {
  readonly root: Group;
  /** Stands in for the old pillar. It has its own materials, so the game may fade it. */
  readonly pillar: Group;
  readonly manifest: any;
  readonly sockets: any;
  readonly mood: WindfallMood | null;
  mount(scene: Scene): void;
  unmount(): void;
  sample(frame: WindfallFrame): WindfallMood;
  view(camera: { position: { x: number; y: number; z: number } }, players?: readonly { x: number; y: number; z: number }[]): void;
  dispose(): void;
}
export function windfallMood(frame: WindfallFrame, caster: WindfallTiming, reducedMotion?: boolean): WindfallMood;
export function createWindfall<T extends ThreeLike>(
  three: T,
  loader: new () => { loadAsync(url: string): Promise<any> },
  options?: WindfallOptions,
): Promise<Windfall<InstanceType<T["Group"]>, InstanceType<T["Scene"]>>>;

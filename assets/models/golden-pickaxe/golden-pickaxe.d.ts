interface Point { x: number; y: number; z: number }
type Triple = [number, number, number];
export type Miner = "player-1" | "player-2";
export type MiningClip = "MineOut" | "MineHold" | "MineSwing" | "MineAway";
export interface ClipFacts { ticks: number; duration: number; loop: boolean; cues?: Record<string, number>; strikeAt?: number; strikePoint?: Triple; arc?: [Triple, Triple][] }
export interface Hand<T extends HandTypes = HandTypes> {
  /** The node "PickSocket" in the left hand. The clips move it. Its scale is 0 at rest, so the pickaxe shows only while a mining clip plays. */
  readonly socket: T["Object3D"];
  readonly pickaxe: T["Object3D"];
  readonly arc: T["Object3D"];
  readonly clips: Record<MiningClip, T["AnimationClip"]>;
  /** World place where the point lands on tick 18 of the swing. */
  strikePoint(target?: T["Vector3"]): T["Vector3"];
  /** Tick on which the swing began. null hides the golden arc. */
  swing(tick: number | null): void;
  sample(tick: number): void;
  remove(): void;
}
interface HandTypes { Object3D: object; AnimationClip: object; Vector3: Point }
export interface PickaxeOptions { /** 1 to 64, default 8 */ strikes?: number; /** 1 to 64, default 4 */ pickups?: number; reducedMotion?: boolean }
export interface PickaxeKit<T extends HandTypes = HandTypes> {
  readonly root: T["Object3D"];
  readonly active: number;
  readonly facts: typeof facts;
  readonly mining: typeof mining;
  equip(model: T["Object3D"], who: Miner): Hand<T>;
  strike(at: { tick: number; point: Point; from?: { x: number; z: number }; floor?: number; seed?: number }): void;
  pickup(slot: number, at: { x: number; y?: number; z: number } | null): void;
  view(camera: object): void;
  sample(tick: number): void;
  read(): { tick: number; strikes: number; pickups: boolean[]; hands: number };
  clear(): void;
  dispose(): void;
}
export const facts: { version: 1; units: string; size: { min: Triple; max: Triple }; tip: Triple; triangles: Record<string, number>;
  /** The real hit point of each hero, metres from the feet, looking along -Z. turn: radians about +Y that bring it straight in front. */
  strike: { note: string; tick: number; heroes: Record<Miner, { point: Triple; left: number; reach: number; turn: number }> } };
export const mining: { version: 1; sampleRate: 60; units: string; characters: Record<Miner, { file: string; socket: { parent: string; name: string; position: Triple; quaternion: [number, number, number, number] }; clips: Record<MiningClip, ClipFacts> }> };
export const effects: { chips: number; rays: number; spark: number; settled: number; end: number; still: number };
export function random(seed: number): () => number;
export function planStrike(seed: number, yaw: number): { vx: number; vy: number; vz: number; size: number; spin: number; turn: number }[];
export function chipAt(chip: ReturnType<typeof planStrike>[number], age: number, height: number, reduced?: boolean): { x: number; y: number; z: number; turn: number; scale: number } | null;
type New<I> = new (...a: never[]) => I;
export function createPickaxes<O extends object, C extends object, V extends Point>(three: { Object3D: New<O>; AnimationClip: New<C>; Vector3: New<V> }, loader: new () => { loadAsync(url: string): Promise<unknown> }, options?: PickaxeOptions): Promise<PickaxeKit<{ Object3D: O; AnimationClip: C; Vector3: V }>>;

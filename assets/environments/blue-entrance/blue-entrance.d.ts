interface Vec3 { x: number; y: number; z: number }
export type GateState = "dormant" | "awakening" | "opening" | "open" | "closing";
export interface GatePose {
  state: GateState;
  /** 0..1 each: guard ferns, winding, horn, tunnel, bridge. */
  fern: number; twist: number; stretch: number; flare: number; deck: number;
  /** Reduced motion only: how much of the curl is dissolved. */
  ghost: number;
  /** 1 just after a close request was refused. */
  held?: number;
}
export interface Gate {
  readonly t: number; readonly pose: GatePose; readonly held: boolean;
  /** True when the bridge may be walked on. */
  readonly passable: boolean; readonly moving: boolean;
  wake(): void;
  /** Refused (false) while a hero is on the bridge or the party is split. */
  close(players: { x: number; z: number }[]): boolean;
  step(seconds: number, players: { x: number; z: number }[]): void;
  seek(t: number): void; reset(): void;
}
export interface BlueEntrance {
  readonly root: object; readonly manifest: Record<string, unknown>;
  readonly sockets: Record<string, [number, number, number]>; readonly pose: GatePose;
  /** False shows all stone. True (default) dissolves stone between the camera and a hero. */
  windows: boolean;
  mount(scene: object): void; unmount(): void; dispose(): void;
  apply(pose: GatePose, seconds?: number): void;
  /** Call each frame after the camera moves. */
  view(camera: object, heroes?: Vec3[]): void;
}
export function createBlueEntrance(three: object, GLTFLoader: unknown, options?: { detail?: "full" | "low"; reducedMotion?: boolean; way?: "down" | "up" }): Promise<BlueEntrance>;
export function createGate(options?: { reduced?: boolean }): Gate;
/** Where a step from one place to another may end. */
export function constrain(from: { x: number; z: number }, to: { x: number; z: number }, passable: boolean): { x: number; z: number };
export function height(z: number): number;
export function halfWidth(z: number): number;
export function track(t: number, reduced?: boolean): GatePose;

export type HeroHealth = "full" | "hurt" | "out";
export type Hint = "move" | "dodge" | "throw" | "swing" | "behind" | "friend" | "slime" | "walk" | "join";
export type TreePhase = "fight" | "stagger" | "beaten";
export interface HeroState {
  health: HeroHealth;
  /** This hero holds the golden pickaxe. Both heroes may hold one. */
  pickaxe: boolean;
  /** Which pictures the prompts use. */
  input: "keys" | "pad";
  hint: Hint | null;
}
export interface TreeState {
  health: number;
  /** One leaf for each. 1 to 6. Default 3. */
  maxHealth?: number;
  phase?: TreePhase;
}
export interface HudState {
  /** Player 1, then player 2. A field that you leave out keeps its value. */
  heroes?: [Partial<HeroState>?, Partial<HeroState>?];
  tree?: TreeState | null;
  /** The gold of the party. The screen shows 0 to 9999. */
  gold?: number;
  card?: "reward" | "below" | null;
}
export type Pulse = "hero-1" | "hero-2" | "tree" | "gold" | "pickaxe-1" | "pickaxe-2";
export interface Hud {
  set(state: HudState): void;
  /** at: pixels from the top left of root. Only "gold" uses it. */
  pulse(kind: Pulse, at?: { x: number; y: number; amount: number }): void;
  dispose(): void;
}
export const atlasUrl: string;
/** Name to [x, y, width, height] in the atlas. */
export const sprites: Record<string, number[]>;
export const HINTS: Hint[];
export function createHud(root: HTMLElement, options?: {
  reducedMotion?: boolean;
  inset?: { top?: number; right?: number; bottom?: number; left?: number };
}): Hud;

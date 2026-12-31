export type Act = "defeat" | "pickup" | "leave" | "return" | "Hidden" | "Wake" | "Hop" | "Turn" | "SafeHit" | "RedHit"
  | "swing" | "miss" | "ore" | "stone" | "gold" | "bonus" | "collapse" | "step-1" | "step-2" | "arrive" | "room";
export type Group = "voice" | "effect" | "music";
export interface FirstSounds {
  readonly facts: typeof facts;
  unlock(): Promise<void>;
  start(act: Act, event: { id: string | number; tick: number; gain?: number; pan?: number }): boolean;
  sample(tick: number): string[];
  stop(id: string | number): void;
  volume(group: Group, value: number): void;
  clear(): void;
  read(): { tick: number | null; state: string; acts: number; sounding: string[]; volumes: Record<Group, number> };
  dispose(): Promise<void>;
}
export declare const facts: {
  version: number;
  ticksPerSecond: number;
  acts: Record<Act, { ticks: number; loop?: boolean; hold?: boolean; cues: [tick: number, sound: string | string[]][] }>;
  sounds: Record<string, { seconds: number; attack: number; level: number; group: Group; loop?: number }>;
};
export declare function createFirstSounds(options?: { output?: AudioNode; fetch?: typeof fetch }): Promise<FirstSounds>;

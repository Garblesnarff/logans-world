export class Stone {
  removed: number;
  reset(): void;
  solid(x: number, y: number, z: number): boolean;
  cut(x: number, y: number, z: number, r: number): Set<number>;
}

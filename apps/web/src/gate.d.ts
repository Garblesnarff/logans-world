// The entrance kit publishes types for its runtime only. This covers the pure math file.
declare module "*blue-entrance/gate.js" {
  export {
    constrain,
    createGate,
    foot,
    halfWidth,
    height,
    track,
  } from "../../../assets/environments/blue-entrance/blue-entrance";
  export const WALK: {
    south: number;
    mouth: number;
    far: number;
    ramp: [number, number];
    low: number;
    north: number;
    lane: number;
  };
}

// The scripted walkthrough. Everything goes through the real movement, passage and gate rules, so it replays exactly.
export const SECONDS = 47;
/** Waypoints: [from second, x, z] for each hero. */
// The second hero lags on the way down and turns back on the way home.
const PATH = [
  [[0, -0.8, 4.6], [9.6, -0.72, 0.5], [9.8, -0.72, -9], [10, -0.72, -12], [10.1, -1.5, -14.6], [28.6, -0.72, -12], [30, -0.72, -8], [30.5, -0.72, 1], [31.5, -0.9, 4.8]],
  [[0, 0.8, 4.0], [9.6, 0.72, 0.5], [11.2, 0.72, -9], [11.3, 0.72, -12], [11.4, 1.4, -14.0], [31.2, 0.72, -12], [32.2, 0.72, -3.4], [35, 0.72, 2.2], [37.3, 0.72, -0.6], [38.6, 0.9, 4.2]],
];
const EVENTS = [[2.4, "wake"], [15.2, "close"], [22.6, "wake"], [34, "close"], [36.6, "close"], [40.2, "close"]];
export const START = [{ x: -0.8, z: 10.9 }, { x: 0.8, z: 10.4 }];
export function direct(tick, players) {
  const s = tick / 60;
  const inputs = PATH.map((path, i) => {
    let goal = path[0];
    // Leave for the next point when its time has come and the last one is reached.
    const st = (players[i].leg ??= 0);
    goal = path[st];
    const d = Math.hypot(goal[1] - players[i].x, goal[2] - players[i].z);
    if (d < 0.1 && path[st + 1] && s >= path[st + 1][0]) { players[i].leg++; goal = path[st + 1]; }
    const dx = goal[1] - players[i].x, dz = goal[2] - players[i].z, n = Math.hypot(dx, dz);
    const k = n < 0.05 ? 0 : Math.min(1, n / 0.067) / n;
    return { slot: i + 1, x: dx * k, z: dz * k, dodgePressed: false };
  });
  return { inputs, event: EVENTS.find(([t]) => Math.round(t * 60) === tick)?.[1] };
}
const K = [ // second, yaw, pitch, distance
  [0, -0.36, 0.175, 14], [3.6, -0.5, 0.18, 12.5], [8, -0.62, 0.24, 11.5], [10, -0.4, 0.34, 12.5], [12.4, -0.5, 0.42, 12], [14.5, 0.1, 0.46, 9], [17, 0.5, 0.8, 15], [21, 1.6, 0.42, 14], [24.5, 2.7, 0.24, 12], [28.5, 3.05, 0.22, 10], [32, 2.6, 0.24, 11],
  [35.5, 1.35, 0.3, 13], [39, 0.55, 0.26, 13], [43, -0.2, 0.2, 14], [47, -0.42, 0.175, 17],
];
export function showCamera(s) {
  let i = 0;
  while (i < K.length - 2 && K[i + 1][0] < s) i++;
  const a = K[i], b = K[i + 1], t = Math.min(1, Math.max(0, (s - a[0]) / (b[0] - a[0]))), f = t * t * (3 - 2 * t);
  const at = (j) => a[j] + (b[j] - a[j]) * f;
  return { mode: "free", yaw: at(1), pitch: at(2), distance: at(3) };
}
/** Tour of the place itself, heroes standing still. u runs 0..1. */
export function tourCamera(u) {
  return { mode: "free", yaw: u * Math.PI * 2, pitch: 0.3 + 0.24 * Math.sin(u * Math.PI * 2 - 0.6), distance: 17 + 5 * Math.cos(u * Math.PI * 4) };
}

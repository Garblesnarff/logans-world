// One small story for the film and for the page. Call next() once per tick. The game would decide all of this.
import { facts } from "../nubby.js";
export const END = 430, FILM = { eye: [-0.1, 2.9, -0.4], target: [-0.1, 0.45, -5.3] };
const PI = Math.PI;
const go = (list, t) => { // [[tick, x, z], ...]: straight lines, and which way he goes
  const i = Math.max(0, list.findLastIndex(([a]) => a <= t)), a = list[i], b = list[i + 1];
  if (!b) return { x: a[1], z: a[2], speed: 0 };
  const f = (t - a[0]) / (b[0] - a[0]), dx = b[1] - a[1], dz = b[2] - a[2];
  return { x: a[1] + dx * f, z: a[2] + dz * f, speed: (Math.hypot(dx, dz) / (b[0] - a[0])) * 60, yaw: Math.atan2(-dx, -dz) };
};
const HEROES = [[[0, -2.0, -2.2], [60, -2.2, -4.6]], [[0, -0.4, -4.6], [60, -1.2, -6.9]]];
const NUBBY = [[0, -1.6, 0.2], [60, -0.9, -5.2], [78, -0.9, -5.2], [102, 0.35, -5.2], [430, 0.35, -5.2]];
const SLIME = { x: 2.05, z: -5.2, yaw: PI / 2 };
export function story(stage) {
  const { nubby: kit, slime } = stage, from = stage.tick, cue = facts.cues; let t = -1, coin = null, old = null, yaw = 0;
  kit.clear(); slime.clear(); slime.place(0, SLIME); slime.play(0, "Idle", { tick: from });
  const play = (name, o = {}) => { if (old !== name || o.again) { old = name; return kit.play(0, name, { tick: from + t, ...o }); } return null; };
  return () => {
    t++; stage.tick = from + t;
    const heroes = HEROES.map((h) => go(h, t)), at = go(NUBBY, t);
    stage.heroes(heroes.map((h, i) => ({ x: h.x, z: h.z, walk: h.speed > 0, look: h.speed ? h.yaw : t < 300 ? Math.atan2(h.x - SLIME.x, h.z - SLIME.z) : Math.atan2(h.x - at.x, h.z - at.z) })));
    if (at.speed) yaw = at.yaw; if (t === 168) yaw = PI * 0.86; // he turns to the camera
    kit.place(0, { x: at.x, z: at.z, yaw });
    if (at.speed > 4) play("Run", { rate: at.speed / 6 }); else if (at.speed) play("Walk", { rate: at.speed / 3 }); else if (t < 112) play("Idle");
    if (t === 114) play("Punch"); if (t === 114 + cue.Punch.hit) slime.play(0, "SafeHit", { tick: from + t });
    if (t === 176) coin = play("Drop", { to: { x: -0.95, z: -4.2 } });
    if (t === 282) kit.take(coin, { tick: from + t, to: { x: heroes[0].x, y: 1.1, z: heroes[0].z } });
    if (t === 290) play("Cheer"); if (t === 341) play("Sit");
    return t;
  };
}

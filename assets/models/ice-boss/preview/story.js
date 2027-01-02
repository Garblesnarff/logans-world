// One small fight for the film and for the page. Call next() once per tick. The game would decide all of this.
import facts from "../ice-boss.json" with { type: "json" };
import { holdAt, slideAt, turnAt } from "../ice-boss.js";
export const END = 1200, FILM = { eye: [1.7, 4.7, 6.2], target: [1.7, 1.6, -2.6] };
const PI = Math.PI, HOME = { x: -0.6, z: -3 }, POND = { x: 5.0, z: -2.2 }, WET = { x: 8.6, y: 0.6, z: -3.8 }, CAME = { x: 3.4, z: -4.6 }, GLIDE = 96, FREEZE = 180, SLAM = FREEZE + 60, TWIRL = 342, HIT = 566, HEAL = 580, POUR = 640, SLIDE = 704, IN = SLIDE + 74, LOSE = 878, GO = 1130;
const step = (a, b, t) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); }, mix = (a, b, f) => a + (b - a) * f;
const WAYS = [[[0, -1.7, 0.9], [SLAM + 30, -1.7, 0.9], [SLAM + 66, -1.0, -0.4]], [[0, 1.9, 1.2], [SLAM + 60, 1.9, 1.2], [HIT - 40, 1.9, 1.2], [POUR - 20, 7.2, 0.6], [POUR - 8, 8.0, -1.6]]];
const go = (list, t) => { const i = Math.max(0, list.findLastIndex(([a]) => a <= t)), a = list[i], b = list[i + 1]; if (!b || (a[1] === b[1] && a[2] === b[2])) return { x: a[1], z: a[2] }; const f = (t - a[0]) / (b[0] - a[0]), dx = b[1] - a[1], dz = b[2] - a[2]; return { x: a[1] + dx * f, z: a[2] + dz * f, walk: true, look: Math.atan2(-dx, -dz) }; };
export function story(stage) {
  const { boss, floor, grotto, heroes } = stage, from = stage.tick; let t = -1; stage.clear();
  const way = Math.atan2(-(POND.x - HOME.x), -(POND.z - HOME.z)) + 2 * PI, whole = Math.hypot(POND.x - HOME.x, POND.z - HOME.z);
  return () => {
    t++; stage.tick = from + t; const tick = stage.tick, play = (at, name, o) => { if (t === at) boss.play(name, { tick, ...o }); };
    const f = slideAt(t - SLIDE), g = Math.min(1, Math.max(0, (t - GLIDE) / 78)), arc = (q) => ({ x: mix(CAME.x, HOME.x, q), z: mix(CAME.z, HOME.z, q) + 0.8 * Math.sin(PI * q) }), a = arc(g), b = arc(g + 0.01), along = Math.atan2(-(b.x - a.x), -(b.z - a.z));
    const yaw = mix(PI, along, step(GLIDE, GLIDE + 14, t) - step(GLIDE + 58, GLIDE + 78, t)) + mix(0, way - PI, turnAt(t - SLIDE + 40)) + (PI + 0.2 - way) * step(IN + 4, IN + 60, t), at = t < FREEZE ? a : { x: mix(HOME.x, POND.x, f), z: mix(HOME.z, POND.z, f) };
    boss.place({ ...at, yaw });
    play(0, "Return"); play(GLIDE, "Glide", { rate: 1.4 }); play(FREEZE, "Freeze"); play(TWIRL, "Twirl"); play(HIT, "Hurt"); play(HEAL + facts.heal.travel, "Healed", {}); play(SLIDE, "Slide", { metres: whole }); play(IN, "Stuck"); play(LOSE, "Defeat"); play(GO, "Exit");
    if (t === SLAM) floor.freeze({ tick, x: HOME.x, z: HOME.z, stay: 420 }); if (t === HEAL) boss.heal({ tick, from: stage.HEAL });
    if (t === POUR) { const land = grotto.pour({ tick, from: WET, to: { x: POND.x, y: 0.2, z: POND.z }, ticks: 70 }); grotto.mix(0, { tick: land }); floor.holes(grotto.holes()); }
    heroes.forEach((h, i) => {
      const p = go(WAYS[i], t), k = t - TWIRL; h.at = { ...p, look: p.look ?? Math.atan2(p.x - at.x, p.z - at.z), act: t > HIT - 16 && t < HIT + 14 ? "Shoot" : "Idle", from: from + HIT - 16 };
      if (i) return;
      const A = SLAM + 66, start = { x: -1.0, z: -0.4 }, angle = ((Math.atan2(-(start.x - HOME.x), -(start.z - HOME.z)) - PI) * 180) / PI; // the big hero walks on the ice, slides, is caught, and comes out dizzy
      if (t >= A && k < 48) h.at = { ...start, x: start.x + 0.35 * Math.sin((t - A) * 0.07), look: 0, act: "IceSlide", from: from + A };
      else if (k >= 48 && k <= 142) {
        const on = holdAt(Math.min(112, Math.max(66, k)), { angle }), c = Math.cos(yaw), s = Math.sin(yaw), x = HOME.x + on.x * c + on.z * s, z = HOME.z - on.x * s + on.z * c, far = step(112, 142, k) * 2.5, near = step(48, 66, k), dx = (x - HOME.x) / 2.3, dz = (z - HOME.z) / 2.3;
        h.at = { x: mix(start.x, x, near) + dx * far, y: on.y + (k > 112 ? 0.15 * (1 - far / 2.5) : 0), z: mix(start.z, z, near) + dz * far, look: on.yaw + yaw, act: k <= 112 ? "IceSpun" : "IceSlide", from: from + TWIRL + 48 }; h.out = { x: h.at.x, z: h.at.z, look: h.at.look };
        if (k === 142) boss.daze({ tick, ...h.out });
      } else if (k > 142) { h.at = { ...h.out, act: k < 202 ? "IceDizzy" : h.at.act, from: k < 202 ? from + TWIRL + 142 : from + HIT - 16, look: k < 202 ? h.out.look : Math.atan2(h.out.x - at.x, h.out.z - at.z) }; }
    });
    return t;
  };
}

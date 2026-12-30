// One small fight for the film and for the page. Call next() once per tick. The game would decide all of this.
import facts from "../dragon.json" with { type: "json" };
export const END = 1024, FILM = { eye: [1.5, 4.6, 8.6], target: [1.5, 1.35, -2.6] };
const PI = Math.PI, HOME = { x: 0, z: -3.2 }, POND = { x: 4.6, z: -1.6 }, SPRING = { x: 8.1, y: 0.6, z: -2.8 }, BREATH = 104, HIT = 262, HEAL = 292, POUR = 420, TURN = 428, WALK = 468, IN = 592, LOSE = 736, GO = 966;
const step = (a, b, t) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
const WAYS = [[[0, -1.5, 1.5], [150, -1.5, 1.5], [182, -3.6, 0.6], [330, -3.6, 0.6], [400, -2.4, 1.2]], [[0, 1.3, 1.8], [160, 1.3, 1.8], [186, 3.2, 2.6], [330, 3.2, 2.6], [396, 7.6, 1.2], [408, 8.3, -0.6]]];
const go = (list, t) => { const i = Math.max(0, list.findLastIndex(([a]) => a <= t)), a = list[i], b = list[i + 1]; if (!b || (a[1] === b[1] && a[2] === b[2])) return { x: a[1], z: a[2] }; const f = (t - a[0]) / (b[0] - a[0]), dx = b[1] - a[1], dz = b[2] - a[2]; return { x: a[1] + dx * f, z: a[2] + dz * f, walk: true, look: Math.atan2(-dx, -dz) }; };
export function story(stage) {
  const { dragon, mars, heroes } = stage, from = stage.tick; let t = -1; dragon.clear(); mars.clear();
  const toPool = Math.atan2(-(POND.x - HOME.x), -(POND.z - HOME.z)) + 2 * PI, turnAt = (k) => step(facts.turn.from, facts.turn.to, k);
  return () => {
    t++; stage.tick = from + t; const tick = stage.tick, play = (at, name, o) => { if (t === at) dragon.play(name, { tick, ...o }); };
    const f = Math.min(1, Math.max(0, (t - WALK) / (IN - WALK))), at = { x: HOME.x + (POND.x - HOME.x) * f, z: HOME.z + (POND.z - HOME.z) * f };
    dragon.place({ ...at, yaw: t < TURN ? PI : t < IN ? PI + (toPool - PI) * turnAt(t - TURN) : toPool + (PI + 0.25 - toPool) * step(IN, IN + 80, t) });
    play(0, "Return"); play(BREATH, "Breath"); play(HIT, "Hurt"); play(HEAL + facts.heal.travel, "Healed"); play(TURN, "TurnL", { then: "Stomp" }); play(WALK, "Stomp", { rate: 1.35 }); play(IN, "Stuck"); play(LOSE, "Defeat"); play(GO, "Exit");
    if (t === HEAL) dragon.heal({ tick, from: stage.HEAL }); if (t === POUR) mars.mix(0, { tick: mars.pour({ tick, from: SPRING, to: { x: POND.x, y: 0.2, z: POND.z }, ticks: 70 }) });
    heroes.forEach((h, i) => { const p = go(WAYS[i], t); h.at = { ...p, look: p.look ?? Math.atan2(p.x - at.x, p.z - at.z), act: t > HIT - 16 && t < HIT + 14 ? "Shoot" : "Idle" }; });
    return t;
  };
}

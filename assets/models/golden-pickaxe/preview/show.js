// One show that repeats. Pure: a tick in, what each hero does out. The page and the film use it.
export const SHOW = 240;
const ORDER = [["MineOut", 24], ["MineSwing", 36], ["MineSwing", 36], ["MineSwing", 36], ["MineHold", 24], ["MineAway", 20]];
export function doing(tick, late = 0) {
  let t = tick - 10 - late;
  if (t < 0) return [null, 0];
  for (const [clip, ticks] of ORDER) { if (t < ticks) return [clip, t]; t -= ticks; }
  return [null, 0];
}
/** Moves the stage by one tick of the show. Each blow makes a real hole in the real cube. */
export function play(stage, t, cubes) {
  const NICKS = Array.from({ length: 7 }, (_, n) => n ? [Math.cos(n * Math.PI / 3) * 0.06, Math.sin(n * Math.PI / 3) * 0.06] : [0, 0]); // seven cuts per blow: easy to see, and inside the page budget of a cube
  [0, 1].forEach((i) => {
    const [clip, k] = doing(t, i * 12); stage.act(i, clip, k);
    if (!clip) stage.actors[i].motion.step(0, 0, 0);
    if (clip === "MineSwing" && k === 18) { const h = stage.hit(i, cubes[i]); for (const [x, y] of NICKS) h.cut(x, y); }
  });
}

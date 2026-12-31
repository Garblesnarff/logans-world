// Short stories as events of a game: [tick, act, the act that it takes the place of]. The page, the film and the check use them.
export const STORIES = {
  tree: { ticks: 700, events: [[0, "defeat"], [296, "pickup"], [350, "leave"], [528, "return"]] },
  slime: { ticks: 500, events: [[-84, "Hidden"], [100, "Wake", "Hidden"], [160, "SafeHit"], [200, "Turn"], [226, "Hop"], [320, "RedHit"]] },
  // Down the stairs, four strikes that break a cube of ore, one swing into the air, four strikes at a pillar.
  room: { ticks: 1010, events: [
    [0, "room"], ...[0, 15, 30, 45, 60, 75].map((t) => [t, "step-1"]), ...[6, 18, 30, 42, 54, 66].map((t) => [t, "step-2"]), [90, "arrive"],
    ...[0, 1, 2, 3].flatMap((i) => [[200 + 50 * i, "swing"], [218 + 50 * i, "ore"], [218 + 50 * i, "gold"]]), [368, "bonus"],
    [500, "swing"], [518, "miss"],
    ...[0, 1, 2, 3].flatMap((i) => [[600 + 50 * i, "swing"], [618 + 50 * i, "stone"]]), [768, "collapse"],
  ] },
  // Ten gold hits in a row, as fast as the rules allow.
  gold: { ticks: 440, events: Array.from({ length: 10 }, (_, i) => [[36 * i, "swing"], [36 * i + 18, "ore"], [36 * i + 18, "gold"]]).flat() },
};
/** Acts that another act takes the place of. */
const NAMED = new Set(["Hidden"]);
/** Sends the events of tick t to the kit, and samples it. */
export function step(kit, name, t, base = 0, run = "") {
  for (const [at, act, over] of STORIES[name].events) if (Math.max(0, at) === t) { if (over) kit.stop(run + over); kit.start(act, { id: run + act + (NAMED.has(act) ? "" : at), tick: base + at }); }
  return kit.sample(base + t);
}

// Two short stories as events of a game: [tick, act, the act that it takes the place of]. The page, the film and the check use them.
export const STORIES = {
  tree: { ticks: 700, events: [[0, "defeat"], [296, "pickup"], [350, "leave"], [528, "return"]] },
  slime: { ticks: 500, events: [[-84, "Hidden"], [100, "Wake", "Hidden"], [160, "SafeHit"], [200, "Turn"], [226, "Hop"], [320, "RedHit"]] },
};
/** Sends the events of tick t to the kit, and samples it. */
export function step(kit, name, t, base = 0, run = "") {
  for (const [at, act, over] of STORIES[name].events) if (Math.max(0, at) === t) { if (over) kit.stop(run + over); kit.start(act, { id: run + act, tick: base + at }); }
  return kit.sample(base + t);
}

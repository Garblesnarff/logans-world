import {
  createCaster,
  stepCaster,
  createProjectiles,
  stepProjectiles,
  extractCasterReleases,
  type Player,
} from "@logans-world/simulation";
import { shooting, type ShotFrame } from "./shot";
import { tree } from "./arena";
import { treeDuel } from "./treeDuel";

/** In the meadow, a throw from this near wakes the tree. Metres. */
const WAKE = 5;
/** The tree gives up the fight when both players are farther away than this. */
const CALM = 9;
const from = (p: Pick<Player, "x" | "z">) =>
  Math.hypot(p.x - tree.x, p.z - tree.z);
export const wakesTree = (p: Pick<Player, "x" | "z">) => from(p) <= WAKE;
export const leftTree = (players: readonly Pick<Player, "x" | "z">[]) =>
  players.every((p) => from(p) > CALM);

/** One fight. It makes caster, counter and duel together: see treeDuel.ts. */
export function treeRound(tick = 0) {
  const shotsByPlayer = shooting(),
    duel = treeDuel();
  let counter: ShotFrame | undefined;
  let caster = createCaster(tree.x, tree.z),
    shots = createProjectiles(),
    lostAge = -1,
    impactAge = -1,
    // The caster stands still while the tree is dazed. The impact picture does not.
    sinceImpact = -1;
  let outcomes = ["", ""];
  return {
    duel,
    get frame() {
      return {
        caster,
        counter,
        bolt: shots.projectiles[0],
        lostAge,
        impactAge,
        sinceImpact,
        outcomes,
      };
    },
    step(
      players: Player[],
      pressed: readonly boolean[] = [],
      dodging = players.map((p) => !!p.dodgeTicks),
    ) {
      tick++;
      if (impactAge >= 0) sinceImpact++;
      const next = duel.canCast ? stepCaster(caster, players) : null;
      if (next) {
        caster = next.caster;
        if (!caster.age) {
          lostAge = impactAge = sinceImpact = -1;
          outcomes = ["", ""];
        }
      }
      counter = shotsByPlayer.step(
        caster,
        players,
        duel.over ? [] : pressed,
        dodging,
      );
      if (caster.aim.lost && lostAge < 0) lostAge = caster.age;
      const result = stepProjectiles(
        shots,
        players,
        extractCasterReleases(next?.events ?? []),
      );
      shots = result.state;
      for (const ev of result.events) {
        if (ev.type === "impact") {
          impactAge = caster.age;
          sinceImpact = 0;
          outcomes = ["Safe", "Safe"];
        }
      }
      for (const ev of result.events)
        if (ev.type !== "impact")
          outcomes[ev.slot - 1] = ev.type === "hit" ? "Hit" : "Dodged";
      const { events, flights } = counter;
      duel.step(tick, players, events, (slot) => flights[slot - 1]?.ticks ?? 0);
      // A beaten tree takes its last spell back.
      if (duel.over) shots = createProjectiles();
    },
  };
}
export type TreeRound = ReturnType<typeof treeRound>;

// Give each player a cue relative to the frozen target, even after the
// other player has already cleared it. Only impact events decide hits.
export function escapeCue(
  player: Pick<Player, "x" | "z">,
  target: Pick<Player, "x" | "z">,
  radius: number,
) {
  return Math.hypot(player.x - target.x, player.z - target.z) <= radius + 1e-9
    ? "Move"
    : "Clear";
}

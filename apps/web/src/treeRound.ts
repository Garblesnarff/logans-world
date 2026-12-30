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
export function treeRound() {
  const shotsByPlayer = shooting();
  let counter: ShotFrame | undefined;
  let caster = createCaster(tree.x, tree.z),
    shots = createProjectiles(),
    lostAge = -1,
    impactAge = -1;
  let outcomes = ["", ""];
  return {
    get frame() {
      return {
        caster,
        counter,
        bolt: shots.projectiles[0],
        lostAge,
        impactAge,
        outcomes,
      };
    },
    step(
      players: Player[],
      pressed: readonly boolean[] = [],
      dodging = players.map((p) => !!p.dodgeTicks),
    ) {
      const next = stepCaster(caster, players);
      caster = next.caster;
      counter = shotsByPlayer.step(caster, players, pressed, dodging);
      if (!caster.age) {
        lostAge = impactAge = -1;
        outcomes = ["", ""];
      }
      if (caster.aim.lost && lostAge < 0) lostAge = caster.age;
      const result = stepProjectiles(
        shots,
        players,
        extractCasterReleases(next.events),
      );
      shots = result.state;
      for (const ev of result.events) {
        if (ev.type === "impact") {
          impactAge = caster.age;
          outcomes = ["Safe", "Safe"];
        }
      }
      for (const ev of result.events)
        if (ev.type !== "impact")
          outcomes[ev.slot - 1] = ev.type === "hit" ? "Hit" : "Dodged";
    },
  };
}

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

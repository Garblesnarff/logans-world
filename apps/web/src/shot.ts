import {
  casterConfig,
  type Player,
  type createCaster,
  TICKS_PER_SECOND as hz,
} from "@logans-world/simulation";
import { tree, height } from "./arena";
import data from "../../../assets/models/adventurers/clips.json";
import { trial } from "./shotTrial";
import settings from "./shot.json";

const profiles = [data.characters["player-1"], data.characters["player-2"]].map(
  (x) => x.clips.Shoot,
);
export const timing = profiles.map((p) => ({
  duration: Math.round(p.duration * hz),
  release: Math.round(p.releaseAt * hz),
}));
export type Flight = {
  from: number[];
  to: number[];
  age: number;
  ticks: number;
  hit: boolean;
  message: string;
};
export function shooting() {
  const age = [0, 0],
    flights: (Flight | null)[] = [null, null];
  let lastHit = false,
    wonCast = 0,
    feedback = "",
    remaining = 0,
    score = 0;
  return {
    step(
      c: ReturnType<typeof createCaster>,
      players: Player[],
      pressed: readonly boolean[],
      dodging: readonly boolean[],
    ) {
      if (remaining > 0) remaining--;
      if (!remaining) {
        feedback = "";
        lastHit = false;
      }
      const ticksLeft =
        casterConfig.windupTicks +
        casterConfig.releaseTicks +
        casterConfig.recoveryTicks -
        c.age;

      const { rear, eligible } = trial(c, players);
      for (let i = 0; i < 2; i++) {
        const f = flights[i];
        if (f && ++f.age >= f.ticks) {
          if (f.hit || (!lastHit && wonCast !== c.castId)) {
            lastHit = f.hit;
            feedback = f.message;
            remaining = Math.round(hz * settings.cueSeconds);
          }
          flights[i] = null;
        }
        const t = timing[i];
        if (age[i] >= t.duration || dodging[i]) age[i] = 0;
        if (dodging[i]) continue;
        if (age[i] || (pressed[i] && !flights[i] && wonCast !== c.castId))
          age[i]++;
        if (age[i] !== t.release) continue;
        const p = players[i],
          other = 1 - i;
        const hit = eligible[i] && wonCast !== c.castId;
        if (hit) {
          wonCast = c.castId;
          score++;
        }
        const message = hit
          ? "Team hit!  ·  " + score
          : !c.aim.lost
            ? "Miss · Break aim first"
            : !rear[other]
              ? "Miss · P" + (other + 1) + " get behind"
              : "Miss · Move closer";

        // The authored socket is in model space. The adventurer faces local -Z
        // and the mesh has a half turn inside its world-facing parent.
        const [sx, sy, sz] = profiles[i].socketAtRelease;
        const yaw = Math.atan2(tree.x - p.x, tree.z - p.z),
          s = Math.sin(yaw),
          co = Math.cos(yaw);
        const from = [
          p.x - co * sx - s * sz,
          height(p.z) + sy,
          p.z + s * sx - co * sz,
        ];
        const offset = hit ? 0 : 1.9;
        const to = [
          tree.x + co * offset,
          height(tree.z) + settings.targetHeight,
          tree.z - s * offset,
        ];
        const ticks = Math.max(
          1,
          Math.ceil(
            (hz * Math.hypot(...to.map((v, j) => v - from[j]))) /
              settings.metresPerSecond,
          ),
        );
        flights[i] = { from, to, age: 0, ticks, hit, message };
      }
      return {
        age,
        flights,
        feedback,
        score,
        rear,
        eligible: eligible.map(
          (can, i) =>
            can &&
            ticksLeft > timing[i].release &&
            !age[i] &&
            !dodging[i] &&
            !flights[i],
        ),
        ticksLeft,
        won: wonCast === c.castId,
      };
    },
  };
}
export type ShotFrame = ReturnType<ReturnType<typeof shooting>["step"]>;

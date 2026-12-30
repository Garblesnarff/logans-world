import {
  casterConfig,
  createCounter,
  stepCounter,
  counterConfig as cfg,
  type Player,
  type createCaster,
  TICKS_PER_SECOND as hz,
} from "@logans-world/simulation";
import { tree, height } from "./arena";
import data from "../../../assets/models/adventurers/clips.json";

import settings from "./shot.json";

const profiles = [data.characters["player-1"], data.characters["player-2"]].map(
  (x) => x.clips.Shoot,
);
export const timing = profiles.map((p) => ({
  duration: Math.round(p.duration * hz),
  release: cfg.shotReleaseTicks,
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
  let state = createCounter(),
    feedback = "",
    remaining = 0,
    lastHit = false;
  let contact: Flight | null = null,
    contactAge = 0;
  return {
    step(
      c: ReturnType<typeof createCaster>,
      players: Player[],
      pressed: readonly boolean[],
      dodging: readonly boolean[],
    ) {
      if (remaining > 0 && --remaining === 0) {
        feedback = "";
        lastHit = false;
      }
      contactAge++;
      // A dodge cancels the queued release, preserving the simulation cooldown.
      const slots = state.slots.map((slot, i) =>
        dodging[i] ? { ...slot, ticksUntilRelease: null } : slot,
      );
      const result = stepCounter(
        { ...state, slots },
        c,
        players,
        players.map(({ slot }, i) => ({
          slot,
          shootPressed:
            !!pressed[i] &&
            !dodging[i] &&
            !flights[i] &&
            !state.succeededCastIds.includes(c.castId),
        })),
      );
      state = result.state;
      const score = state.succeededCastIds.length,
        won = state.succeededCastIds.includes(c.castId);
      const ticksLeft = Math.min(
        casterConfig.windupTicks +
          casterConfig.releaseTicks +
          casterConfig.recoveryTicks -
          c.age,
        cfg.windowTicks - state.lostAimTicks + 1,
      );
      const rear = players.map((p) => result.rearReadySlots.includes(p.slot));
      for (let i = 0; i < 2; i++) {
        const f = flights[i];
        if (f && ++f.age >= f.ticks) {
          if (f.hit || (!lastHit && !won)) {
            contact = f;
            contactAge = 0;
            lastHit = f.hit;
            feedback = f.message;
            remaining = Math.round(hz * settings.cueSeconds);
          }
          flights[i] = null;
        }
        age[i] =
          dodging[i] || age[i] >= timing[i].duration
            ? 0
            : age[i]
              ? age[i] + 1
              : 0;
      }
      for (const ev of result.events) {
        const i = ev.shooter - 1;
        if (ev.type === "shotStart") {
          age[i] = 1;
          continue;
        }
        const p = players[i],
          hit = ev.type === "counterSuccess";
        const message = hit
          ? "Team hit!  ·  " + score
          : ev.reason === "window_expired"
            ? "Too late · Try next cast"
            : ev.reason === "not_distracted"
              ? "Miss · Break aim first"
              : ev.reason === "partner_not_behind"
                ? "Miss · P" + ev.partner + " get behind"
                : "Miss · Check range";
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
      const eligible = players.map(
        (p, i) =>
          result.windowOpen &&
          rear[1 - i] &&
          ticksLeft > cfg.shotReleaseTicks &&
          state.slots[i].cooldownTicks <= 1 &&
          !dodging[i] &&
          !flights[i] &&
          Math.hypot(p.x - tree.x, p.z - tree.z) <= cfg.maxShooterRangeMetres,
      );
      return {
        events: result.events,
        age,
        flights,
        feedback,
        score,
        rear,
        eligible,
        ticksLeft,
        won,
        contact,
        contactAge,
      };
    },
  };
}
export type ShotFrame = ReturnType<ReturnType<typeof shooting>["step"]>;

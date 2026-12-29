import { trainerSweep } from "@logans-world/content";
import { createSession, type WorldState } from "./world";
import { createSweep, stepSweep, type SweepState } from "./sweep";

type Feedback = { kind: "hit" | "dodged"; tick: number; swing: number };
export interface Training {
  world: WorldState;
  health: number[];
  feedback: (Feedback | null)[];
  sweep: SweepState;
  finished: boolean;
}

export function createTraining(): Training {
  const world = createSession();
  // Place the pair together inside the first arc on the flat lower terrace.
  for (const p of world.players) p.z = 3.4;
  return {
    world,
    health: [3, 3],
    feedback: [null, null],
    sweep: createSweep(0, 1.2),
    finished: false,
  };
}

// Run once after movement and terrain resolution. Slots are one-based.
export function stepTraining(previous: Training, world: WorldState): Training {
  if (previous.finished) return previous;
  const { sweep, events } = stepSweep(previous.sweep, world.players);
  const health = previous.health.slice(),
    feedback = previous.feedback.slice();
  for (const event of events) {
    if (event.type === "phase") continue;
    const i = event.slot - 1;
    if (event.type === "hit")
      health[i] = Math.max(0, health[i] - trainerSweep.damagePips);
    else if (feedback[i]?.swing === event.swing) continue;
    feedback[i] = { kind: event.type, tick: world.tick, swing: event.swing };
  }
  return { world, health, feedback, sweep, finished: health.includes(0) };
}

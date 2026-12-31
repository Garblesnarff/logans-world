/**
 * The quiet sounds of the first room, from the state of the game: the tone of
 * the room, the first step on its floor, each foot of the heroes, and a swing
 * that hits nothing. No browser, no clock.
 */
import type { MiningEvent } from "../../../packages/simulation/src/mining";
import clips from "../../../assets/models/adventurers/clips.json";
import type { Route, Zone } from "./route";

type Point = { x: number; z: number };
/** act null: only the sound of stop ends. */
export type RoomSound = {
  act: "room" | "arrive" | "step-1" | "step-2" | "miss" | null;
  id: string;
  tick: number;
  stop?: string;
};
const { "player-1": one, "player-2": two } = clips.characters;
/** A walk clip has two feet. Metres between two of them. */
export const STEP = [one.clips.Walk.strideMetres / 2, two.clips.Walk.strideMetres / 2];
/** A hero who moves farther than this in one tick has jumped to another place. Metres. */
const JUMP = 0.5;

export function roomSounds(route: Pick<Route, "zone">) {
  const moments: RoomSound[] = [];
  let tone: string | null = null,
    arrived = false,
    before: (Zone | null)[] = [null, null];
  /** Metres to the next foot, or null for a hero who stands. The first foot comes at once. */
  const left: (number | null)[] = [null, null];
  return {
    moments: moments as readonly RoomSound[],
    reset() {
      moments.length = 0;
      tone = null;
      arrived = false;
      before = [null, null];
      left.fill(null);
    },
    /**
     * One tick, at its end. there: the room is open. mined: what the mining rules
     * said. hit: the attacks that hit something else than a cube.
     */
    step(
      tick: number,
      old: readonly Point[],
      players: readonly (Point & { dodgeTicks: number })[],
      there: boolean,
      mined: readonly MiningEvent[],
      hit: readonly string[] = [],
    ) {
      const zones = players.map((p) => (there ? route.zone(p) : null));
      if (!arrived && zones.some((z, i) => z === "room" && before[i] !== null && before[i] !== "room" && before[i] !== "far")) {
        arrived = true;
        moments.push({ act: "arrive", id: "room-arrive", tick });
      }
      const inside = zones.includes("room");
      if (inside && !tone) moments.push({ act: "room", id: (tone = "room-tone-" + tick), tick });
      else if (!inside && tone) {
        moments.push({ act: null, id: tone + "-end", tick, stop: tone });
        tone = null;
      }
      players.forEach((p, i) => {
        const far = Math.hypot(p.x - old[i].x, p.z - old[i].z);
        if (zones[i] !== "room" || far < 1e-6 || far > JUMP || p.dodgeTicks) return void (left[i] = null);
        const rest = (left[i] ?? 0) - far;
        if (rest > 0) return void (left[i] = rest);
        left[i] = rest + STEP[i];
        moments.push({ act: i ? "step-2" : "step-1", id: `step-${i + 1}-${tick}`, tick });
      });
      for (const e of mined)
        if (e.type === "swingStruck" && e.hitPropId === null && !hit.includes(e.swingId))
          moments.push({ act: "miss", id: "miss-" + e.swingId, tick });
      before = zones;
    },
  };
}

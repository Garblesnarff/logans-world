/**
 * What happens at home: hearts, the warm rug, the door and the roof.
 * Pure: no rendering, no browser, no clock. The journey rules of the simulation
 * will own the hearts later (issue #131). Until then the small rule is here.
 */
import { hut, type HomeFloor } from "./home";

type Point = { x: number; z: number };

/** Three pips, as in the sweep drill. The HUD shows them as two hearts. */
export const FULL = 3;
/**
 * A PROPOSAL. What one spell of the tree costs in the meadow, and what it always
 * leaves. Before the hut a spell cost nothing, and the fight went on. With 1 left
 * it still goes on, and there is something to heal at home. With 0 left the third
 * spell knocks a hero out. The two drills keep their own rules.
 */
export const SPELL = { pips: 1, leaves: 1 };
/** A hero who is knocked out wakes up at home with this much. The rug gives the rest. */
export const WAKE_PIPS = 1;
/** Ticks on the rug until a hero is well: the "healed" cue of the kit. */
export const HOLD = hut.cues.heal.healed;
/** Metres from the middle of a wing of the rug. */
const RUG = 0.5;

export interface HeroHealth {
  pips: number;
  /** Ticks that this hero has stood on the rug, 0 when there is nothing to heal. */
  hold: number;
}
export type HealthEvent = "hurt" | "out" | "warm" | "cold" | "healed";
export const healthy = (): HeroHealth => ({ pips: FULL, hold: 0 });

/** One hero, one tick. damage: pips lost now. leaves: it never takes these. warm: stands on the rug. */
export function stepHealth(
  old: HeroHealth,
  { damage = 0, leaves = 0, warm = false }: { damage?: number; leaves?: number; warm?: boolean },
): { health: HeroHealth; event: HealthEvent | null } {
  if (damage > 0) {
    const pips = Math.max(Math.min(leaves, old.pips), old.pips - damage);
    return pips
      ? { health: { pips, hold: 0 }, event: "hurt" }
      : { health: { pips: WAKE_PIPS, hold: 0 }, event: "out" };
  }
  if (!warm || old.pips >= FULL)
    return { health: { pips: old.pips, hold: 0 }, event: old.hold ? "cold" : null };
  const hold = old.hold + 1;
  if (hold >= HOLD) return { health: healthy(), event: "healed" };
  return { health: { pips: old.pips, hold }, event: hold === 1 ? "warm" : null };
}

/** The wing of the rug under this place of the hut, or -1. */
export const wingAt = (l: Point) =>
  hut.heal.findIndex((h) => Math.hypot(l.x - h.x, l.z - h.z) <= RUG);

/** Night can also come with a jump: a hero who is knocked out wakes up at home. */
const NIGHTFALL = 0.02;

export type HomeChange =
  | { type: "warm"; hero: 0 | 1; at: Point }
  | { type: "cold"; hero: 0 | 1 }
  | { type: "healed"; hero: 0 | 1 }
  | { type: "door"; open: boolean }
  | { type: "roof"; off: boolean };

export function homePlay(floor: HomeFloor) {
  let heroes = [healthy(), healthy()],
    healed = [0, 0],
    knockouts = [0, 0],
    door = false,
    roof = false,
    night = 0;
  const darkest = (players: readonly Point[]) => Math.max(...players.map(floor.night));
  return {
    get heroes(): readonly HeroHealth[] {
      return heroes;
    },
    /** How often each hero got well, and how often each was knocked out. */
    get healed(): readonly number[] {
      return healed;
    },
    get knockouts(): readonly number[] {
      return knockouts;
    },
    get door() {
      return door;
    },
    /** Somebody is in the hut, so the roof is off. */
    get inside() {
      return roof;
    },
    /** 0 is day, 1 is night. It follows the hero who is nearest to home. */
    get night() {
      return night;
    },
    reset(players: readonly Point[]) {
      heroes = [healthy(), healthy()];
      healed = [0, 0];
      knockouts = [0, 0];
      door = roof = false;
      night = darkest(players);
    },
    /**
     * One tick. A hero who is knocked out moves to a wing of the rug at once.
     * The caller moves the hero: out says who, and where to.
     */
    step(players: readonly Point[], damage: readonly number[], leaves = 0) {
      const changes: HomeChange[] = [],
        out: { hero: 0 | 1; to: Point }[] = [];
      heroes = heroes.map((old, n) => {
        const i = n as 0 | 1,
          wing = wingAt(floor.toLocal(players[i])),
          { health, event } = stepHealth(old, {
            damage: damage[i],
            leaves,
            warm: wing >= 0,
          });
        if (old.hold && !health.hold && event !== "healed") changes.push({ type: "cold", hero: i });
        if (event === "warm") changes.push({ type: "warm", hero: i, at: hut.heal[wing] });
        if (event === "healed") {
          healed[i]++;
          changes.push({ type: "healed", hero: i });
        }
        if (event === "out") {
          knockouts[i]++;
          out.push({ hero: i, to: floor.toWorld(hut.heal[i]) });
        }
        return health;
      });
      const now = players.map((p, i) => out.find((o) => o.hero === i)?.to ?? p),
        local = now.map(floor.toLocal),
        zones = now.map(floor.zone);
      // The door needs a little more room to close than to open. So does the roof.
      const near = door ? 4 : 3,
        open = zones.some(
          (z, i) =>
            z === "hut" ||
            z === "door" ||
            (z === "yard" && local[i].z > 0 && Math.hypot(local[i].x, local[i].z) < near),
        ),
        off = zones.some(
          (z, i) => z === "hut" || (z === "door" && local[i].z < (roof ? 0.6 : 0)),
        );
      if (open !== door) changes.push({ type: "door", open: (door = open) });
      if (off !== roof) changes.push({ type: "roof", off: (roof = off) });
      const goal = darkest(now);
      night += Math.max(-NIGHTFALL, Math.min(NIGHTFALL, goal - night));
      return { changes, out };
    },
  };
}
export type HomePlay = ReturnType<typeof homePlay>;

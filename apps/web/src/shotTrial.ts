// Local playtest stand-in only. Replace with #41 before merging #44.
import type { Player, createCaster } from "@logans-world/simulation";
import settings from "./shot.json";
import { tree } from "./arena";
type Caster = ReturnType<typeof createCaster>;
export function trial(c: Caster, players: Player[]) {
  const facing = c.aim.direction;
  const rear = players.map((p) => {
    const x = p.x - tree.x,
      z = p.z - tree.z,
      d = Math.hypot(x, z);
    return (
      c.aim.lost &&
      d <= settings.trialRange &&
      -(x * facing.x + z * facing.z) >=
        d * Math.cos((settings.trialRearHalfAngle * Math.PI) / 180)
    );
  });
  const eligible = players.map(
    (p, i) =>
      rear[1 - i] &&
      Math.hypot(p.x - tree.x, p.z - tree.z) <= settings.trialRange,
  );
  return { rear, eligible };
}

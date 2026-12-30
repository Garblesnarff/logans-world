// The first room with both heroes and the slime. The slime is drawn in the pass of the heroes, so that near and far are right between them.
import { createStage as room, T, GLTFLoader, R } from "../../../environments/first-room/preview/stage.js";
import { createSecretSlime, facts, motion } from "../secret-slime.js";
export { T, GLTFLoader, R, createSecretSlime, facts, motion };
export async function createStage(renderer, options = {}) {
  const stage = await room(renderer, { reducedMotion: options.reducedMotion }), kit = await createSecretSlime(T, GLTFLoader, { slimes: options.slimes ?? 2, ...options }), view = stage.room.view;
  stage.scene.add(kit.root); kit.root.traverse((n) => n.layers.set(1)); stage.kit = kit;
  stage.room.view = (camera, at) => { view.call(stage.room, camera, at); if (stage.kit) { kit.view(camera); kit.sample(stage.tick); } };
  const dispose = stage.dispose; stage.dispose = () => { kit.dispose(); dispose(); };
  return stage;
}
const look = (p, q) => Math.atan2(p.x - q.x, p.z - q.z), turnTo = (a, b, f) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * f;
/** One small story for the film and for the page. Call next() once per tick. The game would decide all of this. */
export const END = 500;
export function story(stage) {
  const { kit } = stage, from = { x: -1.2, z: -6.5 }, BEAT = [[0, "Hidden"], [100, "Wake"], [160, "SafeHit"], [200, "Turn"], [226, "Hop"], [320, "RedHit"]], start = stage.tick + 1;
  const walk = [[[40, -1.5, -4.4], [262, -1.75, -6.2]], [[70, 1.2, -4.6], [150, 1.75, -6.2], [185, 1.9, -7.5]]];
  const ball = stage.ball ??= stage.scene.add(new T.Mesh(new T.IcosahedronGeometry(0.13), new T.MeshBasicMaterial({ color: 0xfff0a0 }))).children.at(-1); ball.layers.set(1);
  let t = -1, yaw = look(from, { x: -1.5, z: -4.4 }), first = yaw, to = null, at = from;
  kit.clear(); stage.reset([{ x: -1.1, z: -2.6 }, { x: 1.0, z: -2.4 }]);
  return () => {
    t++; const list = stage.players;
    if (t > 0) stage.step(walk.map((w, i) => { const goal = w.findLast(([a]) => a <= t); if (!goal) return { x: 0, z: 0 }; const dx = goal[1] - list[i].x, dz = goal[2] - list[i].z, d = Math.hypot(dx, dz); return d < 0.08 ? { x: 0, z: 0 } : { x: dx / d, z: dz / d }; })); else stage.tick = start;
    const [p1, p2] = stage.players;
    if (t === 200) to = look(from, p2);
    if (t >= 200) yaw = turnTo(first, to, motion("Turn", t - 200));
    if (t >= 226) { const f = facts.hop.distance * motion("Hop", t - 226); at = { x: from.x - Math.sin(yaw) * f, z: from.z - Math.cos(yaw) * f }; }
    kit.place(0, { ...at, yaw });
    for (const [a, name] of BEAT) if (a === t) kit.play(0, name, { tick: start + t - (name === "Hidden" ? 84 : 0) });
    stage.actors.forEach((a, i) => { const w = walk[i].findLast(([x]) => x <= t), p = stage.players[i]; if (!w || Math.hypot(w[1] - p.x, w[2] - p.z) < 0.08) a.body.rotation.y = look(p, at) + Math.PI; });
    ball.visible = false; for (const hit of [160, 320]) { const f = 1 - (hit - t) / 14; if (f >= 0 && f < 1) { ball.visible = true; ball.position.set(p1.x + (at.x - p1.x) * f, 0.9 - 0.3 * f, p1.z + (at.z - p1.z) * f); } }
    return t;
  };
}

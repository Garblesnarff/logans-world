// Both real heroes with the pickaxe, in two places: the first room (ore and pillars) and a meadow with two real waystones.
import { createStage as createRoom, GLTFLoader, T } from "../../../environments/first-room/preview/stage.js";
import { createWaystones } from "../../../props/waystone/waystone.js";
import { Stone } from "../../../../apps/web/voxel/field.js";
import { surface } from "../../../../apps/web/voxel/surface.js";
import * as P from "../golden-pickaxe.js";
export { P, T, GLTFLoader };

const NAMES = ["player-1", "player-2"], FACE = 0.256, BITE = 0.05;

export async function createStage(renderer, options = {}) {
  const meadow = options.place === "meadow", base = await createRoom(renderer, { ...options, empty: meadow }), { scene, actors } = base;
  const kit = await P.createPickaxes(T, GLTFLoader, options), own = [], stones = [];
  scene.add(kit.root);
  let waystones = null;
  if (meadow) {
    renderer.setClearColor(0x9fd3e8); // not scene.background: that would paint over the world in the pass of the heroes
    const ground = new T.Mesh(new T.CircleGeometry(30, 40), new T.MeshLambertMaterial({ color: 0x6fae4a })); ground.rotation.x = -Math.PI / 2; scene.add(ground); own.push(ground);
    const sun = new T.DirectionalLight(0xfff1d0, 2.2); sun.position.set(-4, 8, 5); sun.layers.enable(1); scene.add(sun);
    waystones = await createWaystones(T, GLTFLoader, { capacity: 2, reducedMotion: options.reducedMotion }); scene.add(waystones.root);
    for (const x of [-1.3, 1.3]) {
      const id = waystones.add({ x, z: -3, seed: x > 0 ? 5 : 2 }), stone = new Stone(), { mesh, upload } = surface(stone);
      mesh.matrixAutoUpdate = false; waystones.coreMatrix(id, mesh.matrix); scene.add(mesh); own.push(mesh); stones.push({ stone, mesh, upload });
    }
  } else stones.push(...base.cubes);
  const hands = actors.map((a, i) => { const hand = kit.equip(a.model, NAMES[i]), mixer = new T.AnimationMixer(a.model); return { hand, mixer, actions: Object.fromEntries(Object.entries(hand.clips).map(([n, c]) => [n, mixer.clipAction(c)])), clip: null }; });
  const stage = {
    ...base, kit, hands, stones, base,
    get tick() { return base.tick; }, set tick(t) { base.tick = t; }, get players() { return base.players; },
    /** Places where a hero must stand so that the point lands on the front of cube i. yaw 0 looks toward -Z. */
    stand(hero, i, yaw = 0) {
      const p = P.mining.characters[NAMES[hero]].clips.MineSwing.strikePoint, m = stones[i].mesh.matrix.elements, s = Math.sin(yaw), c = Math.cos(yaw);
      const x = p[0], z = p[2] + BITE, fx = m[12] + s * FACE, fz = m[14] + c * FACE;
      return { x: fx - (x * c + z * s), z: fz - (z * c - x * s) };
    },
    /** Pose hero i on tick k of a mining clip. null gives the hero back to the normal clips. */
    act(i, clip, k = 0) {
      const h = hands[i];
      if (h.clip !== clip) { h.mixer.stopAllAction(); h.clip = clip; if (clip) h.actions[clip].reset().play(); }
      h.hand.socket.visible = !!clip;
      if (clip) { const length = P.mining.characters[NAMES[i]].clips[clip].ticks; h.actions[clip].time = Math.min(k, length - 1e-4) / 60; h.mixer.update(0); }
      h.hand.swing(clip === "MineSwing" ? base.tick - k : null);
    },
    point: (i) => { const a = actors[i], p = base.players[i]; a.g.position.set(p.x, 0, p.z); return hands[i].hand.strikePoint(); },
    /** The blow as a game would do it: effects at the point, and a real cut in the real cube. */
    hit(i, cube, tick = base.tick, radius = 48) {
      const at = stage.point(i), p = base.players[i], s = stones[cube], q = at.clone().applyMatrix4(s.mesh.matrix.clone().invert());
      kit.strike({ tick, point: at, from: p, seed: tick + i });
      return { at, local: q, cut(dx = 0, dy = 0) { // like the game: the cut starts at the first solid grain behind the surface
        const [x, y] = stage.cell(q, dx, dy); let z = 511; while (z > 0 && !s.stone.solid(x, y, z)) z--;
        s.upload(s.stone.cut(x, y, z, radius));
      } };
    },
    cell: (q, dx, dy) => [q.x, q.y, q.z].map((v, k) => Math.max(0, Math.min(511, Math.round((k === 0 ? v + dx : k === 1 ? v + dy : v) * 1000 + 256)))),
    draw(view = {}, o) {
      const cost = () => { waystones?.sample?.(base.tick); kit.view(base.camera); kit.sample(base.tick); return base.draw(view, o); };
      return cost();
    },
    dispose() { renderer.setClearColor(0); kit.dispose(); waystones?.dispose(); own.forEach((m) => { m.geometry.dispose(); m.material.uniforms?.pages.value.dispose(); m.material.uniforms?.atlas.value.dispose(); m.material.dispose(); }); hands.forEach((h) => h.mixer.uncacheRoot(h.mixer.getRoot())); base.dispose(); },
  };
  return stage;
}

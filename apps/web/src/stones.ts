import * as T from "three";
import { Stone } from "../voxel/field";
import { surface } from "../voxel/surface";
import {
  createBreakables,
  breakableConfig,
} from "../../../packages/simulation/src/breakable";
import { stepPropContacts } from "../../../packages/simulation/src/propContacts";
import type { WorldState } from "@logans-world/simulation";
import { resolveCarvePoint } from "../../../packages/simulation/src/carvePoint";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createWaystones } from "../../../assets/props/waystone/waystone.js";
import { throwing } from "./throws";
import { height } from "./arena";

const sizeMm = breakableConfig.materials.stone.sizeMm;
const targets = [-2.25, 2.25].map((x, i) => ({
  propId: "stone" + i,
  material: "stone",
  x,
  z: -1.32,
  minMm: { x: x * 1000 - 256, y: 550, z: -1576 },
  sizeMm,
}));
export function stones(scene: T.Scene, reduced: boolean) {
  const root = new T.Group();
  scene.add(root);
  let state = createBreakables(targets);
  const props = targets.map((target) => {
    const stone = new Stone(),
      { mesh, upload } = surface(stone);
    mesh.position.set(target.x, 0.806, target.z);
    const base = new T.Mesh(
      new T.CylinderGeometry(0.38, 0.48, 0.55, 8),
      new T.MeshStandardMaterial({ color: 0x526178, flatShading: true }),
    );
    base.position.set(target.x, 0.275, target.z);
    base.castShadow = true;
    const ring = new T.Mesh(
      new T.TorusGeometry(0.34, 0.026, 5, 24),
      new T.MeshBasicMaterial({ color: 0xffcc62 }),
    );
    ring.position.set(target.x, 0.54, target.z);
    ring.rotation.x = Math.PI / 2;
    const gems = Array.from({ length: 4 }, (_, i) => {
      const gem = new T.Mesh(new T.OctahedronGeometry(0.09), ring.material);
      gem.position.set(target.x + (i - 1.5) * 0.21, 1.29, target.z);
      root.add(gem);
      return gem;
    });
    const shards = Array.from({ length: 8 }, () => {
      const chip = new T.Mesh(new T.OctahedronGeometry(0.065), ring.material);
      chip.visible = false;
      root.add(chip);
      return chip;
    });
    root.add(base, mesh, ring);
    return { stone, mesh, base, ring, gems, shards, upload, flash: 0 };
  });
  // The art kit replaces the temporary base, ring and chips once its models load.
  // Unit tests have no document, so they keep the temporary pieces.
  type Kit = Awaited<ReturnType<typeof createWaystones>>;
  let kit: Kit | null = null,
    tick = 0;
  const ids: number[] = [];
  if (typeof document !== "undefined")
    createWaystones(T, GLTFLoader, { capacity: targets.length, reducedMotion: reduced })
      .then((made) => {
        kit = made;
        root.add(made.root);
        targets.forEach((t, i) =>
          ids.push(
            made.add({
              x: t.x,
              y: 0,
              z: t.z,
              seed: i + 1,
              dressing: state.props[i].broken ? "broken" : "intact",
            }),
          ),
        );
        for (const p of props) {
          p.base.visible = p.ring.visible = false;
          p.shards.forEach((c) => (c.visible = false));
        }
      })
      .catch((error) => console.error("Waystone kit did not load", error));
  const end = new T.Vector3();
  const travel = new Map<string, { x: number; y: number; z: number }>();
  const throws = throwing(
    targets.map(({ x, z }) => ({ x, y: 0.806, z })),
    (p) => height(p.z),
    48,
  );
  const { shots } = throws;
  const balls = shots.map(() => {
    const ball = new T.Mesh(
      new T.IcosahedronGeometry(0.09),
      new T.MeshBasicMaterial({ color: 0xffed84 }),
    );
    ball.visible = false;
    root.add(ball);
    return ball;
  });
  function reset(active: boolean) {
    root.visible = active;
    state = createBreakables(targets);
    for (const p of props) {
      p.gems.forEach((g) => (g.visible = true));
      p.shards.forEach((c) => (c.visible = false));
      p.mesh.visible = true;
      p.ring.visible = !kit;
      p.stone.reset();
      p.upload(new Set());
      p.flash = 0;
      p.ring.scale.setScalar(1);
    }
    travel.clear();
    kit?.clear();
    ids.forEach((id) => kit!.dress(id, "intact"));
    throws.reset();
    balls.forEach((b) => (b.visible = false));
  }
  function step(world: WorldState, pressed: boolean[], dodging: boolean[]) {
    if (!root.visible) return;
    tick = world.tick;
    kit?.sample(tick);
    for (const p of props)
      if (p.flash > 0) {
        p.flash--;
        p.shards.forEach((c, i) => {
          c.visible = !kit && !reduced && p.flash > 0;
          const u = 1 - p.flash / 18,
            a = (i * Math.PI) / 4;
          c.position
            .copy(p.mesh.position)
            .add(
              new T.Vector3(
                Math.cos(a) * u,
                0.25 + u * (2 - 2.6 * u),
                Math.sin(a) * u,
              ),
            );
          c.scale.setScalar(1 - u);
        });
        p.ring.scale.setScalar(reduced ? 1 : 1 + p.flash * 0.045);
        if (kit || (!p.flash && !p.mesh.visible)) p.ring.visible = false;
      }
    const hits = throws.step(
      world.tick,
      world.players,
      pressed,
      dodging,
      (j) => !state.props[j].broken,
    );
    for (const { attackId, startMm, endMm } of hits)
      travel.set(attackId, {
        x: endMm.x - startMm.x,
        y: endMm.y - startMm.y,
        z: endMm.z - startMm.z,
      });
    shots.forEach(({ flight: f }, i) => {
      balls[i].visible = !!f;
      if (f) balls[i].position.copy(f.start).lerp(end.copy(f.end), f.elapsed / f.ticks);
    });
    if (!hits.length) return;
    const result = stepPropContacts(state, hits, targets);
    state = result.state;
    for (const e of result.events) {
      const index = targets.findIndex((t) => t.propId === e.propId),
        p = props[index];
      p.flash = 18;
      if (e.type === "broken") {
        p.mesh.visible = false;
        if (kit) {
          kit.dress(ids[index], "broken");
          kit.burst(ids[index], { tick });
        }
        continue;
      }
      p.gems.forEach((g, i) => (g.visible = i < 4 * e.integrityRatio));
      // Follow the throw's real path through earlier holes to the first cell that is left.
      const cell = resolveCarvePoint(
        e.pointMm,
        travel.get(e.hitId) ?? { x: 0, y: 0, z: -1 },
        sizeMm,
        (x, y, z) => p.stone.solid(x, y, z),
      );
      if (!cell) continue;
      p.upload(p.stone.cut(cell.x, cell.y, cell.z, e.cutRadiusMm));
      kit?.burst(ids[index], { tick, pointMm: cell });
    }
    travel.clear();
  }
  function constrainBase(player: { x: number; z: number }) {
    if (!root.visible) return;
    for (const t of targets) {
      const dx = player.x - t.x,
        dz = player.z - t.z,
        d = Math.hypot(dx, dz);
      if (d < 0.61) {
        const a = Math.atan2(dz, dx);
        player.x = t.x + 0.61 * Math.cos(a);
        player.z = t.z + 0.61 * Math.sin(a);
      }
    }
  }
  return {
    reset,
    step,
    shots,
    targets,
    constrainBase,
    /** Metres to the nearest stone that still stands. */
    nearest: (p: { x: number; z: number }) =>
      root.visible
        ? Math.min(
            ...targets.map((t, i) =>
              state.props[i].broken ? Infinity : Math.hypot(t.x - p.x, t.z - p.z),
            ),
          )
        : Infinity,
    debug: () =>
      root.visible
        ? state.props.map((p, i) => ({
            hp: p.integrity,
            removed: props[i].stone.removed,
            dressing: kit ? kit.read(ids[i]).dressing : null,
            chips: kit ? kit.activeChips : 0,
          }))
        : null,
  };
}

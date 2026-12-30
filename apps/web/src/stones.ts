import * as T from "three";
import { Stone } from "../voxel/field";
import { surface } from "../voxel/surface";
import {
  createBreakables,
  breakableConfig,
} from "../../../packages/simulation/src/breakable";
import {
  stepPropContacts,
  type PropStrikeSegment,
} from "../../../packages/simulation/src/propContacts";
import { type WorldState, TICKS_PER_SECOND } from "@logans-world/simulation";
import { timing } from "./shot";
import { height } from "./arena";
import shot from "./shot.json";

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
    return { stone, mesh, ring, gems, shards, upload, flash: 0 };
  });
  const shots = timing.map(() => {
    const ball = new T.Mesh(
      new T.IcosahedronGeometry(0.09),
      new T.MeshBasicMaterial({ color: 0xffed84 }),
    );
    ball.visible = false;
    root.add(ball);
    return {
      ball,
      age: 0,
      target: -1,
      flight: null as null | {
        strike: PropStrikeSegment;
        start: T.Vector3;
        end: T.Vector3;
        ticks: number;
        elapsed: number;
      },
    };
  });
  function reset(active: boolean) {
    root.visible = active;
    state = createBreakables(targets);
    for (const p of props) {
      p.gems.forEach((g) => (g.visible = true));
      p.shards.forEach((c) => (c.visible = false));
      p.mesh.visible = p.ring.visible = true;
      p.stone.reset();
      p.upload(new Set());
      p.flash = 0;
      p.ring.scale.setScalar(1);
    }
    for (const s of shots) {
      s.flight = null;
      s.age = 0;
      s.ball.visible = false;
      s.target = -1;
    }
  }
  function step(world: WorldState, pressed: boolean[], dodging: boolean[]) {
    if (!root.visible) return;
    const hits: PropStrikeSegment[] = [];
    for (const p of props)
      if (p.flash > 0) {
        p.flash--;
        p.shards.forEach((c, i) => {
          c.visible = !reduced && p.flash > 0;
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
        if (!p.flash && !p.mesh.visible) p.ring.visible = false;
      }
    shots.forEach((s, i) => {
      const player = world.players[i];
      if (s.flight) {
        const f = s.flight;
        s.ball.position.lerpVectors(f.start, f.end, ++f.elapsed / f.ticks);
        if (f.elapsed >= f.ticks) {
          hits.push(f.strike);
          s.ball.visible = false;
          s.flight = null;
        }
      }
      if (dodging[i] || s.age >= timing[i].duration) s.age = 0;
      if (s.age) s.age++;
      else if (pressed[i] && !dodging[i] && !s.flight) {
        let range = 3.6;
        s.target = -1;
        targets.forEach((t, j) => {
          const d = Math.hypot(t.x - player.x, t.z - player.z);
          if (d <= range && !state.props[j].broken) {
            range = d;
            s.target = j;
          }
        });
        if (s.target >= 0) s.age = 1;
      }
      if (s.age === timing[i].release + 1) {
        const t = targets[s.target];
        const start = new T.Vector3(
          player.x,
          height(player.z) + 1.15,
          player.z,
        );
        const end = new T.Vector3(t.x, 0.806, t.z);
        const mm = (v: T.Vector3) => ({
          x: Math.round(v.x * 1000),
          y: Math.round(v.y * 1000),
          z: Math.round(v.z * 1000),
        });
        const strike = {
          attackId: player.slot + "-" + world.tick,
          slot: player.slot,
          startMm: mm(start),
          endMm: mm(end),
          cutRadiusMm: 48,
        };
        const ticks = Math.max(
          1,
          Math.ceil(
            (start.distanceTo(end) * TICKS_PER_SECOND) / shot.metresPerSecond,
          ),
        );
        s.flight = { start, end, strike, ticks, elapsed: 0 };
        s.ball.position.copy(start);
        s.ball.visible = true;
      }
    });
    if (!hits.length) return;
    const result = stepPropContacts(state, hits, targets);
    state = result.state;
    for (const e of result.events) {
      const p = props[targets.findIndex((t) => t.propId === e.propId)];
      p.flash = 18;
      if (e.type === "broken") {
        p.mesh.visible = false;
        continue;
      }
      p.gems.forEach((g, i) => (g.visible = i < 4 * e.integrityRatio));
      // Advance through an existing hole to the first remaining cell.
      const point = new T.Vector3(e.pointMm.x, e.pointMm.y, e.pointMm.z);
      const dir = new T.Vector3(256, 256, 256).sub(point).normalize();
      for (let k = 0; k < 512; k++, point.add(dir)) {
        const { x, y, z } = point.clone().floor();
        if (x < 0 || y < 0 || z < 0 || x >= 512 || y >= 512 || z >= 512) break;
        if (p.stone.solid(x, y, z)) {
          p.upload(p.stone.cut(x, y, z, e.cutRadiusMm));
          break;
        }
      }
    }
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
    debug: () =>
      root.visible
        ? state.props.map((p, i) => ({
            hp: p.integrity,
            removed: props[i].stone.removed,
          }))
        : null,
  };
}

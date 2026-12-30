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
import { resolveCarvePoint } from "../../../packages/simulation/src/carvePoint";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createWaystones } from "../../../assets/props/waystone/waystone.js";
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
  const travel = new Map<string, { x: number; y: number; z: number }>();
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
    for (const s of shots) {
      s.flight = null;
      s.age = 0;
      s.ball.visible = false;
      s.target = -1;
    }
  }
  function step(world: WorldState, pressed: boolean[], dodging: boolean[]) {
    if (!root.visible) return;
    tick = world.tick;
    kit?.sample(tick);
    const hits: PropStrikeSegment[] = [];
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
    shots.forEach((s, i) => {
      const player = world.players[i];
      if (s.flight) {
        const f = s.flight;
        s.ball.position.lerpVectors(f.start, f.end, ++f.elapsed / f.ticks);
        if (f.elapsed >= f.ticks) {
          hits.push(f.strike);
          travel.set(f.strike.attackId, {
            x: f.strike.endMm.x - f.strike.startMm.x,
            y: f.strike.endMm.y - f.strike.startMm.y,
            z: f.strike.endMm.z - f.strike.startMm.z,
          });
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

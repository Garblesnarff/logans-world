/**
 * Draws the secret slime: the kit of assets/models/secret-slime by tick and
 * event, the thrown balls, and the bushes of its hideout.
 *
 * While it hides, the stone is part of the meadow and the bushes cover it. When
 * it wakes it goes to the pass of the heroes, like them in front of the scenery.
 */
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { slime } from "../../../packages/content/src";
import type {
  Clip,
  SecretSlime,
} from "../../../assets/models/secret-slime/secret-slime.js";
import type { SlimePhase } from "../../../packages/simulation/src/slime";
import type { SlimePlay } from "./slimePlay";

/** The clip that starts with a phase. The others go on by themselves. */
const CLIPS: Partial<Record<SlimePhase, Clip>> = {
  waking: "Wake",
  hopWindup: "Hop",
  safeHit: "SafeHit",
  redHit: "RedHit",
};
/**
 * Plants round the hideout, from the pieces of the meadow: x and z from the
 * stone, turn, size. The gap to the south is for the eyes. No plant blocks a hero.
 */
const PLANTS: Record<string, readonly (readonly [number, number, number, number])[]> = {
  shrub: [
    [-0.8, 0.62, 0.4, 1.25],
    [0.78, 0.7, 2.1, 1.3],
    [1.02, -0.2, 4.0, 1.2],
    [-1.05, -0.3, 5.2, 1.15],
    [0.1, 1.35, 1.2, 0.75],
    [0.55, -0.95, 3.1, 1.05],
  ],
  fern: [
    [-0.3, 0.8, 0.8, 1.1],
    [-0.55, -0.85, 2.6, 1.2],
    [1.55, 0.5, 1.3, 1],
    [-1.5, 0.5, 3.7, 1.1],
  ],
  mushrooms: [
    [0.35, 0.95, 0.5, 1.2],
    [1.5, -0.75, 2.2, 1.2],
  ],
};

export function slimeView(
  scene: T.Scene,
  play: SlimePlay,
  floor: (p: { x: number; z: number }) => number,
  options: { reducedMotion: boolean; meadow: T.Object3D | null },
) {
  const root = new T.Group();
  root.name = "hideout";
  root.visible = false;
  scene.add(root);
  let kit: SecretSlime | null = null,
    layer = 0;
  const balls = play.shots.map(() => {
    const ball = new T.Mesh(
      new T.IcosahedronGeometry(0.09),
      new T.MeshBasicMaterial({ color: 0xffed84 }),
    );
    ball.visible = false;
    ball.layers.set(1);
    root.add(ball);
    return ball;
  });
  // Only with ?debug and F3: where the rules see the red side.
  const arc = new T.Mesh(
    new T.RingGeometry(
      0.95,
      1.5,
      40,
      1,
      // The ring lies on the floor. Its angle grows from +X to -Z, and the back of yaw 0 is +Z.
      ((270 - slime.redArcDegrees / 2) * Math.PI) / 180,
      (slime.redArcDegrees * Math.PI) / 180,
    ),
    new T.MeshBasicMaterial({
      color: 0xff2020,
      transparent: true,
      opacity: 0.75,
      side: T.DoubleSide,
      depthTest: false,
    }),
  );
  arc.rotation.order = "YXZ";
  arc.rotation.x = -Math.PI / 2;
  arc.layers.set(1);
  arc.visible = false;
  root.add(arc);
  const end = new T.Vector3();

  function plant() {
    const { x, z } = play.place.position,
      m = new T.Matrix4(),
      up = new T.Vector3(0, 1, 0),
      tint = new T.Color();
    for (const [name, list] of Object.entries(PLANTS)) {
      const model = options.meadow?.getObjectByName(name);
      if (!(model instanceof T.Mesh)) continue;
      const mesh = new T.InstancedMesh(model.geometry, model.material, list.length);
      list.forEach(([dx, dz, turn, size], i) => {
        const at = { x: x + dx, z: z + dz };
        m.compose(
          new T.Vector3(at.x, floor(at) - 0.01, at.z),
          new T.Quaternion().setFromAxisAngle(up, turn),
          new T.Vector3().setScalar(size),
        );
        mesh.setMatrixAt(i, m);
        if (model instanceof T.InstancedMesh && model.instanceColor) {
          model.getColorAt(i, tint);
          mesh.setColorAt(i, tint);
        }
      });
      mesh.receiveShadow = true;
      root.add(mesh);
    }
  }
  /** Heroes and an awake slime are drawn after the meadow. */
  function pass(next: number) {
    if (!kit || next === layer) return;
    layer = next;
    kit.root.traverse((n: T.Object3D) => n.layers.set(next));
  }
  function hide() {
    const { x, z } = play.state;
    pass(0);
    kit?.clear();
    kit?.place(0, { x, y: floor(play.state), z, yaw: play.state.yaw });
    kit?.play(0, "Hidden", { tick: 0 });
  }
  return {
    async load() {
      const { createSecretSlime } = await import(
        "../../../assets/models/secret-slime/secret-slime.js"
      );
      kit = await createSecretSlime(T, GLTFLoader, {
        slimes: 1,
        bursts: 1,
        ground: (x, z) => floor({ x, z }),
        reducedMotion: options.reducedMotion,
      });
      root.add(kit.root);
      plant();
      hide();
    },
    get ready() {
      return !!kit;
    },
    reset: hide,
    /** After each step of the rules. */
    step(tick: number) {
      if (!kit) return;
      for (const e of play.events) {
        const clip = e.type === "phase" && CLIPS[e.phase];
        if (!clip) continue;
        pass(1);
        const { x, z, yaw } = play.state;
        // The explosion starts from the place that the slime has now. The clip
        // holds the height of the hop, so the model stays on the floor.
        kit.place(0, { x, y: floor(play.state), z, yaw });
        kit.play(0, clip, { tick });
      }
    },
    /** old: the state before the last tick. t: 0 to 1, how far the picture is between them. */
    draw(
      camera: T.Camera,
      active: boolean,
      tick: number,
      old: { x: number; z: number; yaw: number },
      t: number,
      showArc: boolean,
    ) {
      root.visible = active && !!kit;
      if (!root.visible) return;
      const { state } = play,
        x = T.MathUtils.lerp(old.x, state.x, t),
        z = T.MathUtils.lerp(old.z, state.z, t),
        turn = Math.atan2(Math.sin(state.yaw - old.yaw), Math.cos(state.yaw - old.yaw)),
        yaw = old.yaw + turn * t,
        y = floor({ x, z });
      kit!.place(0, { x, y, z, yaw });
      kit!.view(camera);
      kit!.sample(tick);
      arc.visible = showArc && !state.exploded;
      arc.position.set(x, y + 0.03, z);
      arc.rotation.y = yaw;
      play.shots.forEach(({ flight: f }, i) => {
        balls[i].visible = !!f;
        if (f) balls[i].position.copy(f.start).lerp(end.copy(f.end), f.elapsed / f.ticks);
      });
    },
    /** What the kit draws, for tests. */
    read() {
      const seen = kit?.read();
      return kit && { ...seen!.slimes[0], bursts: seen!.bursts, shown: seen!.shown, layer, drawn: root.visible };
    },
  };
}
export type SlimeView = ReturnType<typeof slimeView>;

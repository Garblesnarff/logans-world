import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { TICKS_PER_SECOND as hz } from "@logans-world/simulation";
import type { ShotFrame } from "./shot";
import { tree, height } from "./arena";
import { counterConfig as cfg } from "@logans-world/simulation";
export function shotView(scene: T.Scene) {
  const shots = [new T.Group(), new T.Group()];
  const rear = new T.Mesh(
    new T.RingGeometry(
      1.36,
      1.55,
      40,
      1,
      0,
      (2 * (cfg.rearConeDegrees / 2) * Math.PI) / 180,
    ),
    new T.MeshBasicMaterial({
      color: 0xb8ff67,
      depthTest: false,
      transparent: true,
      side: T.DoubleSide,
      depthWrite: false,
    }),
  );
  rear.rotation.x = -Math.PI / 2;
  rear.renderOrder = 3;
  rear.position.set(tree.x, height(tree.z) + 0.08, tree.z);
  scene.add(...shots, rear);
  const mixers: T.AnimationMixer[] = [];
  let loading = false;
  const front = new T.Vector3(0, 0, -1),
    end = new T.Vector3();
  return (
    shot: ShotFrame | undefined,
    lost: boolean,
    direction?: { x: number; z: number },
  ) => {
    if (shot && !loading) {
      loading = true;
      new GLTFLoader().load(
        new URL("../../../assets/models/player-shot/shot.glb", import.meta.url)
          .href,
        ({ scene: model, animations }) => {
          for (const root of shots) {
            const mesh = model.clone();
            mesh.traverse((n) => n.layers.set(1));
            root.add(mesh);
            const mixer = new T.AnimationMixer(mesh);
            mixer
              .clipAction(T.AnimationClip.findByName(animations, "Fly")!)
              .play();
            mixers.push(mixer);
          }
        },
      );
    }
    rear.visible =
      !!shot && lost && !shot.won && shot.ticksLeft > cfg.shotReleaseTicks;
    if (direction)
      rear.rotation.z =
        Math.atan2(direction.z, -direction.x) -
        ((cfg.rearConeDegrees / 2) * Math.PI) / 180;
    shots.forEach((root, i) => {
      const f = shot?.flights[i];
      root.visible = !!f;
      if (!f) return;
      root.position.fromArray(f.from);
      end.fromArray(f.to);
      root.quaternion.setFromUnitVectors(
        front,
        end.clone().sub(root.position).normalize(),
      );
      root.position.lerp(end, f.age / f.ticks);
      mixers[i]?.setTime(f.age / hz);
    });
  };
}

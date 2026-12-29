import timing from "../../../assets/models/tree/clips.json";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  casterConfig as cfg,
  projectileConfig,
  TICKS_PER_SECOND as hz,
} from "@logans-world/simulation";
import { tree, height } from "./arena";
import type { treeRound } from "./treeRound";
export function treeView(scene: T.Scene, boss: T.Group) {
  const hud = document.querySelector<HTMLElement>("#casting")!;
  const radius = projectileConfig.impactRadiusMetres;
  const ring = new T.Mesh(
    new T.RingGeometry(radius - 0.09, radius, 64),
    new T.MeshBasicMaterial({
      side: T.DoubleSide,
      depthTest: false,
      transparent: true,
      opacity: 0.9,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  const bolt = new T.Group(),
    burst = new T.Group();
  scene.add(ring, bolt, burst);
  const loader = new GLTFLoader();
  function load(group: T.Group, url: URL) {
    loader.load(url.href, ({ scene: model, animations }) => {
      group.add(model);
      group.userData.clips = animations;
    });
  }
  let loaded = false;
  function pose(group: T.Group, name: string, time: number) {
    const clips = group.userData.clips as T.AnimationClip[] | undefined;
    if (!clips) return;
    const mixer: T.AnimationMixer = (group.userData.mixer ??=
      new T.AnimationMixer(group.children[0]));
    const action = mixer.clipAction(T.AnimationClip.findByName(clips, name)!);
    if (group.userData.action !== action) {
      mixer.stopAllAction();
      action.reset().setLoop(T.LoopOnce, 1).play();
      action.clampWhenFinished = true;
      group.userData.action = action;
    }
    action.paused = true;
    action.time = Math.min(time, action.getClip().duration);
    mixer.update(0);
  }
  return (game: ReturnType<typeof treeRound> | null) => {
    hud.hidden = !game;
    ring.visible = bolt.visible = burst.visible = false;
    const pivot = boss.getObjectByName("Aim");
    if (!game) {
      if (boss.userData.action) {
        boss.userData.mixer.stopAllAction();
        boss.userData.action = null;
      }
      if (pivot) pivot.rotation.y = 0;
      return;
    }
    if (!loaded) {
      load(
        bolt,
        new URL("../../../assets/models/tree-spell/bolt.glb", import.meta.url),
      );
      load(
        burst,
        new URL(
          "../../../assets/models/tree-spell/impact.glb",
          import.meta.url,
        ),
      );
      loaded = true;
    }
    const { caster: c, bolt: b, impactAge, lostAge, outcomes } = game.frame;
    const { point: p, direction: d, lost } = c.aim;
    if (pivot) pivot.rotation.y = Math.atan2(d.x, d.z);
    const age = Math.max(0, c.age),
      release = (age - cfg.windupTicks) / hz;
    const lead = timing.clips.CastRelease.releaseAt;
    if (lost && release < -lead) pose(boss, "LoseAim", (age - lostAge) / hz);
    else if (release < -lead)
      pose(
        boss,
        "CastWindup",
        (timing.clips.CastWindup.duration * age) /
          (cfg.windupTicks - lead * hz),
      );
    else pose(boss, "CastRelease", release + lead);
    ring.visible = impactAge < 0;
    ring.material.color.setHex(lost ? 0x60ffed : 0xffb038);
    ring.position.set(p.x, height(p.z) + 0.04, p.z);
    if (b) {
      bolt.visible = true;
      const start = new T.Vector3(
        tree.x,
        height(tree.z) + 1.52,
        tree.z,
      ).addScaledVector(
        new T.Vector3(d.x, 0, d.z),
        Math.min(1.69, b.totalDistanceMetres),
      );
      const end = new T.Vector3(p.x, height(p.z), p.z);
      bolt.position.lerpVectors(
        start,
        end,
        b.traveledMetres / b.totalDistanceMetres,
      );
      bolt.quaternion.setFromUnitVectors(
        new T.Vector3(0, 0, -1),
        end.sub(start).normalize(),
      );
      pose(bolt, "Fly", (b.age / hz) % 0.4);
    }
    if (impactAge >= 0) {
      const t = (age - impactAge) / hz;
      burst.visible = t < 0.5;
      burst.position.set(p.x, height(p.z), p.z);
      pose(burst, "Burst", t);
    }
    const progress = c.circleProgress.map(
      (a) =>
        Math.min(
          100,
          Math.floor(
            (100 * Math.abs(a.signedArcDegrees)) / cfg.requiredArcDegrees,
          ),
        ) + "%",
    );
    const title = lost
      ? "Aim broken! Leave the ring"
      : impactAge >= 0
        ? "Impact"
        : b
          ? "Incoming!"
          : "Circle the tree together";
    const line = impactAge >= 0 ? outcomes : lost ? ["Move", "Move"] : progress;
    hud.textContent =
      title + "\nP1 " + (line[0] ?? "0%") + "   ·   P2 " + (line[1] ?? "0%");
  };
}

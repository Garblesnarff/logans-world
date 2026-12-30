import { reactionView } from "./reaction";
import { timing as shotTiming } from "./shot";
import { shotView } from "./shotView";
import timing from "../../../assets/models/tree/clips.json";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  casterConfig as cfg,
  projectileConfig,
  TICKS_PER_SECOND as hz,
} from "@logans-world/simulation";
import { tree, height } from "./arena";
import type { Player } from "@logans-world/simulation";
import { escapeCue, type TreeRound } from "./treeRound";
import { defeatView } from "./defeatView";
export function treeView(
  scene: T.Scene,
  boss: T.Group,
  reducedMotion: boolean,
) {
  const defeat = defeatView(scene, boss, reducedMotion);
  const react = reactionView(scene, boss);
  const drawShots = shotView(scene);
  const hud = document.querySelector<HTMLElement>("#casting")!;
  const radius = projectileConfig.impactRadiusMetres;
  const ring = new T.Mesh(
    new T.RingGeometry(radius - 0.145, radius - 0.045, 64),
    new T.MeshBasicMaterial({
      side: T.DoubleSide,
      depthTest: false,
      transparent: true,
      opacity: 0.9,
    }),
  );
  // Keep both strokes inside the simulated impact boundary.
  const border = new T.Mesh(
    new T.RingGeometry(radius - 0.19, radius, 64),
    new T.MeshBasicMaterial({
      color: 0x201733,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: T.DoubleSide,
    }),
  );
  ring.material.depthWrite = false;
  border.renderOrder = 4;
  ring.renderOrder = 5;
  function positionTarget(x: number, z: number) {
    for (const stroke of [border, ring]) {
      const vertices = stroke.geometry.getAttribute("position");
      for (let i = 0; i < vertices.count; i++)
        vertices.setZ(
          i,
          height(Math.abs(x) > 1.25 ? z : z - vertices.getY(i)) + 0.045,
        );
      vertices.needsUpdate = true;
      stroke.geometry.computeBoundingSphere();
      stroke.rotation.x = -Math.PI / 2;
      stroke.position.set(x, 0, z);
    }
  }
  scene.add(border);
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
  function draw(
    game: TreeRound | null,
    players: readonly Player[],
    pads: readonly (number | null)[] = [null, null],
  ) {
    const over = game?.duel.over ?? false,
      { now = 0, defeatTick = null } = game?.duel.story ?? {},
      beaten = defeatTick !== null && now >= defeatTick;
    // The last hit has its own picture, so the normal hit does not play.
    const shot = beaten ? undefined : game?.frame.counter;
    const reacting = react(shot, game?.frame.caster.aim.direction);
    boss.userData.reacting = reacting;
    drawShots(
      shot,
      game?.frame.caster.aim.lost ?? false,
      game?.frame.caster.aim.direction,
    );
    hud.hidden = !game || game.duel.quiet;
    border.visible = ring.visible = bolt.visible = burst.visible = false;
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
    const {
      caster: c,
      bolt: b,
      impactAge,
      sinceImpact,
      lostAge,
      outcomes,
    } = game.frame;
    const { point: p, direction: d, lost } = c.aim;
    if (pivot) pivot.rotation.y = Math.atan2(d.x, d.z);
    const age = Math.max(0, c.age),
      release = (age - cfg.windupTicks) / hz;
    const lead = timing.clips.CastRelease.releaseAt;
    if (!reacting) {
      if (lost && release < -lead) pose(boss, "LoseAim", (age - lostAge) / hz);
      else if (release < -lead)
        pose(
          boss,
          "CastWindup",
          (timing.clips.CastWindup.duration * age) /
            (cfg.windupTicks - lead * hz),
        );
      else pose(boss, "CastRelease", release + lead);
    }
    if (over) {
      const { phase } = game.duel.fight;
      hud.textContent =
        phase === "defeated"
          ? "You did it!\nThe tree gives up."
          : phase === "rewardReady"
            ? "A golden pickaxe!\nWalk into the light."
            : "You have the golden pickaxe!\nBye-bye, tree!";
      return;
    }
    const impact = impactAge >= 0;
    ring.visible = border.visible =
      !impact || sinceImpact < Math.round(0.18 * hz);
    ring.material.color.setHex(impact ? 0xfff6cc : lost ? 0x60ffed : 0xffb038);
    if (ring.visible) positionTarget(p.x, p.z);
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
    if (impact) {
      const t = sinceImpact / hz;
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
    const line = impact
      ? outcomes
      : lost || b
        ? players.map((player) => escapeCue(player, p, radius))
        : progress;
    const title = impact
      ? "Impact"
      : lost
        ? "Aim broken!"
        : b
          ? "Incoming!"
          : "Circle the tree together";
    const keys = pads.map((id, i) => (id === null ? (i ? "L" : "F") : "X"));
    const ready = shot?.eligible
      .map((can, i) => (can ? "P" + (i + 1) + " shoot " + keys[i] : ""))
      .filter(Boolean)
      .join(" / ");
    const prompt = shot?.won
      ? "Team shot"
      : !lost
        ? "Shoot   P1 " + keys[0] + "   ·   P2 " + keys[1]
        : shot && shot.ticksLeft <= shotTiming[0].release
          ? "Retry next cast"
          : ready || "One player to green arc";
    hud.textContent =
      title +
      "\nP1 " +
      (line[0] ?? "0%") +
      "   ·   P2 " +
      (line[1] ?? "0%") +
      "\n" +
      (ready && !shot?.won ? ready : shot?.feedback || prompt);
  }
  return {
    draw,
    /** After draw(). True: the tree is beaten and the defeat kit owns it. */
    drawDefeat: (game: TreeRound | null, camera: T.Camera) =>
      defeat.draw(game?.duel ?? null, camera),
    reset: defeat.clear,
    act: defeat.read,
  };
}

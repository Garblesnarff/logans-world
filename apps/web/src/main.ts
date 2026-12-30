import { stones } from "./stones";
import { landscape } from "./landscape";
import {
  createTraining,
  stepTraining,
  type Training,
} from "@logans-world/simulation";
import { treeView } from "./treeView";
import { leftTree, treeRound, wakesTree, type TreeRound } from "./treeRound";
import { treeHearts } from "./treeHearts";
import { sounds } from "./sounds";
import { tree } from "./arena";
import { trainer } from "./trainer";
import * as T from "three";
import { createSession, stepMovement, TICKS_PER_SECOND } from "./index";
import { solveCamera } from "./camera";
import { sameIntent, relative } from "./arena";
import { createGate } from "../../../assets/environments/blue-entrance/gate.js";
import { createRoute } from "./route";
import { routeView } from "./routeView";
import { roomPlay } from "./roomPlay";
import { roomView, swingTurn } from "./roomView";
import { goldCount } from "./goldCount";
import { Controls } from "./input";
import { meadow } from "./meadow";

const canvas = document.querySelector("canvas")!;
const renderer = new T.WebGLRenderer({ canvas, antialias: false });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(50, 1, 0.05, 160);
const { env, detail, reducedMotion } = await landscape(renderer);
const { actors, pillar, boss } = meadow(scene, env);
for (const a of actors) a.g.traverse((node) => node.layers.set(1));
scene.traverse((node) => {
  if (node instanceof T.Light) node.layers.enable(1);
});
const scenery = stones(scene, reducedMotion);
const route = createRoute();
const gate = createGate({ reduced: reducedMotion });
const locationHeading = document.querySelector<HTMLElement>("header h1")!;
const below = document.querySelector<HTMLElement>("#below")!;
// The practice field has no sky or water to turn into night, so it has no route.
const passage = env
    ? routeView(renderer, scene, env.root as T.Group, route, {
        detail: detail === "full" ? "full" : "low",
        reducedMotion,
      })
    : null;
const room = roomPlay(route);
const chamber = passage
  ? roomView(renderer, scene, room, route, actors, {
      detail: detail === "full" ? "full" : "low",
      reducedMotion,
    })
  : null;
const drawGold = goldCount();
const query = new URLSearchParams(location.search);
const debug = query.has("debug");
/** For tests of the room alone: ?debug&pickaxe gives the party the pickaxe. */
const lent = debug && query.has("pickaxe");
const hasPickaxe = () => lent || (game?.duel.pickaxe ?? false);
let routeReady = false,
  roomReady = false;
async function loadRoute() {
  window.addEventListener("pagehide", (e) => {
    if (e.persisted) return;
    passage?.dispose();
    chamber?.dispose();
  });
  if (!passage || !chamber) return;
  try {
    await passage.load();
    routeReady = true;
  } catch (error) {
    console.error("The blue entrance did not load. The meadow stays closed.", error);
    return;
  }
  try {
    await chamber.load(passage.lens);
    const { clearEntrance } = await import(
      "../../../assets/environments/first-room/first-room.js"
    );
    passage.openRoom(clearEntrance);
    route.setRoom(true);
    roomReady = true;
  } catch (error) {
    console.error("The first room did not load. The stairs end at the rail.", error);
  }
}
const drawTrainer = trainer(scene);
const tags = document.querySelectorAll<HTMLElement>(".runner");
const treePicture = treeView(scene, boss, reducedMotion);
const drawHearts = treeHearts();
const audio = sounds();
let game: TreeRound | null = null;
// B starts the fight at two marks and keeps the old meadow edge. In free play
// the same fight starts where the heroes stand, when one throws at the tree.
let drill = false;
let treeIsBeaten = false;
const treeButton = document.querySelector<HTMLButtonElement>("#tree-drill")!;
function toggleTree() {
  round = null;
  drill = !drill;
  reset();
}
treeButton.onclick = toggleTree;
let round: Training | null = null;
let inspect = false;
const controls = new Controls();
const modal = document.querySelector("dialog")!;
const notice = document.querySelector("#notice")!;
const cameraLabel = document.querySelector("#camera")!;
const playerLabel = document.querySelector("#players")!;
const modes = ["free", "low", "high"] as const;
let state = createSession(),
  prev = state,
  acc = 0;
const held = [0, 0];
/** The way each hero looks: the angle about +Y, 0 looks along +Z. */
const looks = [0, 0];
const previousIntent = [
  { x: 0, z: 0 },
  { x: 0, z: 0 },
];
modal.addEventListener("close", () => canvas.focus({ preventScroll: true }));
function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  const h = new URLSearchParams(location.search).has("hd") ? 540 : 360;
  renderer.setSize(Math.round(h * camera.aspect), h, false);
}
resize();
window.addEventListener("resize", resize);
function reset() {
  scenery.reset(!drill && !round);
  gate.reset();
  room.reset();
  chamber?.reset();
  looks.fill(0);
  route.setTree(true);
  treePicture.reset();
  audio.clear();
  round = round ? createTraining() : null;
  state = round?.world ?? createSession();
  game = drill ? wake(state.tick) : null;
  if (drill) {
    state.players.forEach((p, i) => {
      p.x = i ? 2 : -2;
      p.z = tree.z + 1.6;
    });
  }
  treeButton.textContent = drill ? "Exit · B" : "Tree · B";
  prev = state;
  controls.reset();
  controls.clear();
  actors.forEach((a) => {
    a.body.rotation.set(0, 0, 0);
    a.motion?.reset();
  });
}
/** A new fight. Its pictures and sounds load with the first one. */
function wake(tick: number) {
  audio.load();
  return treeRound(tick);
}
function toggleDrill() {
  drill = false;
  round = round ? null : createTraining();
  reset();
  canvas.focus();
}
document.querySelector("#start")!.addEventListener("click", toggleDrill);
const soundButton = document.querySelector<HTMLButtonElement>("#sound")!;
function showSound() {
  soundButton.textContent = audio.muted ? "Muted · M" : "Sound · M";
  soundButton.setAttribute("aria-pressed", String(!audio.muted));
}
function toggleSound() {
  audio.toggle();
  audio.unlock();
  showSound();
}
showSound();
soundButton.addEventListener("click", () => {
  toggleSound();
  canvas.focus();
});
// Browsers allow sound only after a key press or a tap.
for (const gesture of ["keydown", "pointerdown"])
  window.addEventListener(gesture, () => audio.unlock());
window.addEventListener("keydown", (e) => {
  if (modal.open || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === "KeyB") toggleTree();
  if (e.code === "KeyT") toggleDrill();
  if (e.code === "KeyM") toggleSound();
  if (e.code === "F3") {
    e.preventDefault();
    inspect = !inspect;
  }
});
function help() {
  controls.clear();
  if (modal.open) {
    modal.close();
    canvas.focus();
  } else modal.showModal();
}
document.querySelector("#help")!.addEventListener("click", help);
document.querySelector("#resume")!.addEventListener("click", help);
document.querySelector("#keys")!.addEventListener("click", () => {
  controls.pads = [null, null];
  notice.textContent = "";
  help();
});
controls.connect(canvas, reset, help);
window.addEventListener("blur", () => controls.clear());
window.addEventListener("gamepaddisconnected", (e) =>
  controls.previous.delete(e.gamepad.index),
);
function step(pads: readonly (Gamepad | null)[]) {
  const inputs = controls.sample(pads).map((input, i) => {
    if (controls.mode === 0 || !sameIntent(previousIntent[i], input)) {
      held[i] = controls.heading;
      previousIntent[i] = input;
    }
    return { ...input, ...relative(input.x, input.z, held[i]) };
  });
  if (round?.finished) return;
  prev = state;
  state = stepMovement(state, inputs);
  const open = routeReady && !drill && !round;
  state.players.forEach((p, i) => {
    const old = prev.players[i];
    Object.assign(p, route.constrain(old, p, open, gate.passable));
    scenery.constrainBase(p);
    if (route.zone(p) === "room") Object.assign(p, room.keepOut(old, p));
    if (inputs[i].x || inputs[i].z)
      looks[i] = Math.atan2(inputs[i].x, inputs[i].z);
    if (round) {
      const o = round.sweep.origin;
      const dx = p.x - o.x,
        dz = p.z - o.z;
      if (Math.hypot(dx, dz) < 0.82) {
        const a = Math.atan2(dz, dx);
        p.x = o.x + 0.82 * Math.cos(a);
        p.z = o.z + 0.82 * Math.sin(a);
      }
    }
  });
  // The first step onto the road wakes the gate. It then stays open.
  if (open && state.players.some((p) => route.progress(p) > 0.5)) gate.wake();
  gate.step(1 / TICKS_PER_SECOND, state.players);
  // Both hands hold the pickaxe, so a hero cannot throw in the middle of a swing.
  const pressed = inputs.map((x, i) => x.shootPressed && room.swingAge(i) < 0),
    dodging = state.players.map(
      (p, i) => !!(p.dodgeTicks || prev.players[i].dodgeTicks),
    );
  // During the fight every throw is for the tree.
  const fighting = !!game && !game.duel.over;
  scenery.step(state, fighting ? [false, false] : pressed, dodging);
  // In free play, a throw near the tree wakes it when no stone is in reach.
  const wakes = (p: (typeof state.players)[number], i: number) =>
    pressed[i] && !dodging[i] && !scenery.shots[i].age && wakesTree(p);
  if (!game && !round && state.players.some(wakes))
    game = wake(state.tick - 1); // this tick is the first of the fight
  // Both walked away: the tree calms down and has all its hearts again.
  if (game && !drill && !game.duel.over && leftTree(state.players)) game = null;
  if (game) {
    // When one player wakes the tree, their partner may already have
    // committed the same tick's throw to a stone.
    const treePresses = pressed.map((down, i) => down && !scenery.shots[i].age);
    game.step(state.players, treePresses, dodging);
    route.setTree(!game.duel.gone);
  }
  let changes: ReturnType<typeof room.step> = [];
  if (open) {
    changes = room.step(
      state.tick,
      state.players,
      inputs.map((input, i) => ({
        look: looks[i],
        swing:
          input.swingPressed &&
          !scenery.shots[i].age &&
          !game?.frame.counter?.age[i],
        shoot: pressed[i],
        dodging: dodging[i],
        pickaxe: hasPickaxe(),
      })),
    );
    if (state.players.some((p) => ["stairs", "room"].includes(route.zone(p))))
      audio.load();
  }
  chamber?.step(state.tick, changes);
  audio.step(state.tick, ...(game ? [game.duel.moments] : []), room.moments);
  state.players.forEach((p, i) => {
    const old = prev.players[i],
      thrower = scenery.shots[i],
      atTree = game?.frame.counter?.age[i] ?? 0,
      below = room.shots[i],
      age = atTree || thrower.age || below.age,
      swing = room.swingAge(i);
    if (age) {
      const target = atTree
        ? tree
        : thrower.age
          ? scenery.targets[thrower.target]
          : room.centres[below.target];
      looks[i] = Math.atan2(target.x - p.x, target.z - p.z);
    }
    actors[i].body.rotation.y = looks[i] + swingTurn(i, swing);
    actors[i].motion?.step(
      Math.hypot(p.x - old.x, p.z - old.z),
      old.dodgeTicks,
      p.dodgeTicks,
      age,
      swing,
    );
  });

  if (round) round = stepTraining(round, state);
}
const ray = new T.Raycaster();
const aim = new T.Vector3();
function draw(t: number) {
  treePicture.draw(game, state.players, controls.pads);
  treeIsBeaten = treePicture.drawDefeat(game, camera);
  drawTrainer(round, inspect);
  if (round?.finished) t = 1;
  const positions = state.players.map((p, i) => {
    const old = prev.players[i],
      x = T.MathUtils.lerp(old.x, p.x, t),
      z = T.MathUtils.lerp(old.z, p.z, t);
    const { g, ring, body, shadow } = actors[i];
    // Feet take the treads. The camera follows the even line, so it glides.
    const at = { x, z },
      y = route.height(at),
      onBridge = route.zone(at) === "meadow" && y > 0 && y < 1.5;
    g.position.set(x, route.foot(at), z);
    body.rotation.x = 0;
    ring.rotation.x = -Math.PI / 2 + (onBridge ? Math.atan(0.5) : 0);
    shadow.rotation.x = ring.rotation.x;
    const f = round?.feedback[i];
    const hit = f?.kind === "hit" && state.tick - f.tick < 14;
    ring.scale.setScalar(hit ? 1.75 : p.dodgeTicks ? 1.45 : 1);
    ring.material.color.setHex(hit ? 0xff0022 : i ? 0xc58aff : 0xff5a28);
    const down = round?.health[i] === 0;
    body.position.y = down ? 0.38 : hit ? 0.16 : 0;
    if (down) body.rotation.x = -Math.PI / 2;
    return new T.Vector3(x, y, z);
  });
  const mode = modes[controls.mode];
  const { eye, target } = solveCamera({
    players: positions,
    mode,
    aspect: camera.aspect,
    yaw: controls.yaw,
    pitch: controls.pitch,
    distance: controls.distance,
  });
  camera.position.copy(eye);
  // Keep the camera on the solved orbit. Draw players in a separate depth pass
  // so terrain cannot hide either one at grazing angles.
  camera.lookAt(target.x, target.y, target.z);
  env?.sample({
    tick: state.tick,
    casting: game?.duel.over ? undefined : game?.frame,
  });
  env?.view(camera, positions);
  // Night follows the player who is farthest along the route.
  const dark = Math.max(...positions.map((p) => route.night(p)));
  const active = routeReady && !drill && !round;
  scene.updateMatrixWorld();
  for (const obj of [pillar, boss]) {
    // The defeat kit hides the tree itself, and it must stay solid.
    const kept = obj === boss && treeIsBeaten;
    if (!kept) obj.visible = true;
    const blocked = !kept && positions.some((p) =>
      [0.15, 0.9, 1.65].some((y) => {
        aim.set(p.x, p.y + y, p.z).sub(camera.position);
        ray.far = aim.length();
        ray.set(camera.position, aim.normalize());
        return ray.intersectObject(obj, true).length > 0;
      }),
    );
    obj.userData.blocked = blocked;
    obj.traverse((node) => {
      if (node instanceof T.Mesh && node.material.transparent !== blocked) {
        node.material.transparent = blocked;
        node.material.opacity = blocked ? (obj === boss ? 0.58 : 0.22) : 1;
        node.material.needsUpdate = true;
      }
    });
  }
  const title =
    "P" + (controls.owner + 1) + " · " + mode.toUpperCase() + " VIEW";
  if (cameraLabel.textContent !== title) cameraLabel.textContent = title;
  const labels = controls.pads.map((id, i) =>
    id === null ? (i ? "Arrows + R Shift" : "WASD + Space") : "Pad " + (id + 1),
  );
  const dig = (i: number) =>
    !drill && !round && hasPickaxe()
      ? ` · ${controls.pads[i] === null ? "EK"[i] : "Y"} dig`
      : "";
  const label =
    "<span><b>P1</b> " +
    labels[0] +
    (!game && !round && controls.pads[0] === null ? " · F throw" : "") +
    dig(0) +
    "</span> <span><i>P2</i> " +
    labels[1] +
    (!game && !round && controls.pads[1] === null ? " · L throw" : "") +
    dig(1) +
    "</span>";
  if (playerLabel.innerHTML !== label) playerLabel.innerHTML = label;

  if (game && !game.duel.over) {
    const heads = positions.map((v) =>
      v
        .clone()
        .add(new T.Vector3(0, 1.8, 0))
        .project(camera),
    );
    const dx = ((heads[1].x - heads[0].x) * innerWidth) / 2;
    const dy = ((heads[1].y - heads[0].y) * innerHeight) / 2;
    tags.forEach((tag, i) => {
      tag.hidden = Math.abs(dx) > 100 || Math.abs(dy) > 90;
      const side = (dx < 0 ? -1 : 1) * (i ? 1 : -1);
      const x =
        ((heads[i].x + 1) * innerWidth) / 2 +
        side * Math.max(0, (52 - Math.abs(dx)) / 2);
      tag.style.left = Math.max(22, Math.min(innerWidth - 22, x)) + "px";
      tag.style.top =
        Math.max(28, ((1 - heads[i].y) * innerHeight) / 2 - 6) + "px";
    });
  } else tags.forEach((tag) => (tag.hidden = true));
  drawHearts(game?.duel ?? null, camera);
  below.hidden = !(active && state.players.some((p) => route.atStop(p)));
  drawGold(room.state.partyGold);
  const sky = scene.background;
  const zones = state.players.map((p) => route.zone(p));
  const area = active && zones.includes("room") ? "First Room"
    : active && zones.some((z) => z === "stairs" || z === "landing") ? "Blue Stairs"
    : "Windfall Meadow";
  if (locationHeading.textContent !== area) {
    locationHeading.textContent = area;
    document.title = `Logan’s World · ${area}`;
  }
  // The room wakes with the way down. Nobody can see it from the meadow.
  const near = roomReady
    ? Math.max(...positions.map((p) => route.depth(p))) / -route.place.room.y
    : 0;
  const under = passage?.draw(
    camera,
    positions,
    gate,
    active,
    dark,
    state.tick / TICKS_PER_SECOND,
    { near, all: roomReady && zones.every((z) => z === "room") },
  );
  if (under?.started) {
    renderer.autoClear = false;
    scene.background = null;
  }
  const showRoom =
    active &&
    roomReady &&
    zones.some((z) => z === "terrace" || z === "stairs" || z === "room");
  if (showRoom)
    chamber!.draw(passage!.lens, positions.map(passage!.local), state.tick, near);
  chamber?.tools(camera, state.tick);
  const showMeadow = under?.meadow ?? true;
  if (showMeadow) renderer.render(scene, camera);

  renderer.autoClear = false;
  renderer.clearDepth();
  scene.background = null;
  camera.layers.set(1);
  renderer.render(scene, camera);
  camera.layers.set(0);
  scene.background = sky;
  renderer.autoClear = true;
  if (debug) {
    canvas.dataset.frame = JSON.stringify({
      environment: { detail, reducedMotion, mood: env?.mood?.state },
      stones: scenery.debug(),
      reacting: boss.userData.reacting,
      casting: game?.frame,
      fight: game && {
        place: drill ? "drill" : "meadow",
        health: game.duel.fight.health,
        hearts: game.duel.hearts.full,
        phase: game.duel.fight.phase,
        ticksLeft: game.duel.fight.phaseTicksRemaining,
        reward: game.duel.fight.reward,
        takenBy: game.duel.fight.reward?.takenBy ?? null,
        rematchAvailable: game.duel.fight.rematchAvailable,
        gone: game.duel.gone,
        act: treePicture.act()?.act ?? null,
      },
      party: { pickaxe: hasPickaxe() },
      room: {
        ready: roomReady,
        zones,
        drawn: { room: showRoom, meadow: showMeadow, stairs: under?.stairs ?? false },
        cubes: room.props.map(({ propId, material }, i) => ({
          propId,
          material,
          hp: room.state.breakables.props[i].integrity,
          broken: room.state.breakables.props[i].broken,
          removed: room.cores[i].removed,
        })),
        gold: { party: room.state.partyGold, players: room.state.goldBySlot },
        covers: room.state.covers,
        // The party shares it: each hero has the pickaxe in the hand to swing.
        holders: hasPickaxe() ? state.players.map((p) => p.slot) : [],
        takenBy: game?.duel.fight.reward?.takenBy ?? null,
        swings: room.state.swings,
        looks,
        flights: room.shots.map((s) => !!s.flight),
        look: chamber?.read() ?? null,
        held: chamber?.held() ?? [],
        chips: chamber?.activeChips ?? 0,
      },
      sound: audio.debug(),
      treeLook: look(),
      tick: state.tick,
      training: round && {
        health: round.health,
        sweep: round.sweep,
        feedback: round.feedback,
        finished: round.finished,
      },
      route: {
        ready: routeReady,
        gate: gate.pose.state,
        night: dark,
        // The player who is farthest along speaks for the route.
        ...state.players
          .map((p) => ({
            zone: route.zone(p),
            depth: route.depth(p),
            progress: route.progress(p),
          }))
          .reduce((a, b) => (b.progress > a.progress ? b : a)),
        heights: state.players.map((p) => route.height(p)),
        stop: !below.hidden,
      },
      players: state.players,
      clips: actors.map((a) => [a.motion?.name, a.motion?.time]),
      mode,
      eye: camera.position.toArray(),
      pillar: !pillar.userData.blocked,
      tree: !boss.userData.blocked,
      // From the drawn bodies, not from what the camera was told.
      heads: actors.map((a) =>
        a.g.position
          .clone()
          .add(new T.Vector3(0, 1.7, 0))
          .project(camera)
          .toArray(),
      ),
    });
  }
}
/** The drawn tree, to prove that a reset gives back the same picture. */
function look() {
  const joints: Record<string, number[]> = {};
  boss.traverse((n) => {
    if (n.name && !(n instanceof T.Mesh))
      joints[n.name] = [
        ...n.position.toArray(),
        ...n.quaternion.toArray(),
        ...n.scale.toArray(),
      ];
  });
  return { visible: boss.visible, joints };
}
let last = performance.now();
function frame(now: number) {
  const pads = navigator.getGamepads?.() ?? [];
  const missing = controls.pads.some(
    (id) => id !== null && !pads[id]?.connected,
  );
  if (missing) {
    if (!modal.open) help();
    notice.textContent =
      "Controller disconnected. Reconnect in the same slot or use keyboards.";
  } else if (notice.textContent)
    notice.textContent = "Controller restored. Resume when ready.";
  acc =
    modal.open || document.hidden
      ? 0
      : Math.min(acc + (now - last) / 1000, 5 / TICKS_PER_SECOND);
  last = now;
  while (acc >= 1 / TICKS_PER_SECOND) {
    step(pads);
    acc -= 1 / TICKS_PER_SECOND;
  }
  draw(acc * TICKS_PER_SECOND);
  requestAnimationFrame(frame);
}
requestAnimationFrame((now) => {
  frame(now);
  void loadRoute(); // after the first picture, so the meadow never waits for it
});

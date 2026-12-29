import * as T from "three";
import { createSession, stepMovement, TICKS_PER_SECOND } from "./index";
import { solveCamera } from "./camera";
import { sameIntent, constrain, height, relative } from "./arena";
import { Controls } from "./input";
import { meadow } from "./meadow";

const canvas = document.querySelector("canvas")!;
const renderer = new T.WebGLRenderer({ canvas, antialias: false });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(50, 1, 0.05, 160);
const { actors, pillar, boss } = meadow(scene);
for (const a of actors) a.g.traverse((node) => node.layers.set(1));
scene.traverse((node) => {
  if (node instanceof T.Light) node.layers.enable(1);
});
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
  state = createSession();
  prev = state;
  controls.reset();
  controls.clear();
  actors.forEach((a) => a.body.rotation.set(0, 0, 0));
}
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
  prev = state;
  state = stepMovement(state, inputs);
  state.players.forEach((p, i) => {
    const old = prev.players[i];
    Object.assign(p, constrain(old.x, old.z, p.x, p.z));
    if (inputs[i].x || inputs[i].z)
      actors[i].body.rotation.y = Math.atan2(inputs[i].x, inputs[i].z);
  });
}
const ray = new T.Raycaster();
const aim = new T.Vector3();
function draw(t: number) {
  const positions = state.players.map((p, i) => {
    const old = prev.players[i],
      x = T.MathUtils.lerp(old.x, p.x, t),
      z = T.MathUtils.lerp(old.z, p.z, t);
    const { g, ring, body, shadow } = actors[i];
    g.position.set(x, height(z), z);
    body.rotation.x = p.dodgeTicks ? 0.5 : 0;
    ring.rotation.x =
      -Math.PI / 2 + (height(z) > 0 && height(z) < 1.5 ? Math.atan(0.5) : 0);
    shadow.rotation.x = ring.rotation.x;
    const stride = Math.hypot(x - prev.players[i].x, z - prev.players[i].z);
    const swing = stride > 0 ? Math.sin((state.tick + t) * 0.32) * 0.46 : 0;
    for (const part of ["LegL", "LegR"]) {
      const leg = body.getObjectByName(part);
      if (leg) leg.rotation.x = part === "LegL" ? swing : -swing;
    }
    ring.scale.setScalar(p.dodgeTicks ? 1.45 : 1);
    return g.position;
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
  scene.updateMatrixWorld();
  for (const obj of [pillar, boss]) {
    obj.visible = true;
    const blocked = positions.some((p) =>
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
        node.material.opacity = blocked ? 0.22 : 1;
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
  const label = "<b>P1</b> " + labels[0] + "　<i>P2</i> " + labels[1];
  if (playerLabel.innerHTML !== label) playerLabel.innerHTML = label;

  renderer.render(scene, camera);

  renderer.autoClear = false;
  renderer.clearDepth();
  const sky = scene.background;
  scene.background = null;
  camera.layers.set(1);
  renderer.render(scene, camera);
  camera.layers.set(0);
  scene.background = sky;
  renderer.autoClear = true;
  if (debug) {
    canvas.dataset.frame = JSON.stringify({
      tick: state.tick,
      players: state.players,
      mode,
      eye: camera.position.toArray(),
      pillar: !pillar.userData.blocked,
      tree: !boss.userData.blocked,
      heads: positions.map((v) =>
        v
          .clone()
          .add(new T.Vector3(0, 1.7, 0))
          .project(camera)
          .toArray(),
      ),
    });
  }
}
const debug = new URLSearchParams(location.search).has("debug");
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
requestAnimationFrame(frame);

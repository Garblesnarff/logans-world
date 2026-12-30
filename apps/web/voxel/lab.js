import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createWindfall } from "../../../assets/environments/windfall/windfall.js";
import { meadow } from "../src/meadow.ts";
import { group } from "./group.js";
import { surface } from "./surface.js";

const $ = (id) => document.getElementById(id);
const canvas = document.querySelector("canvas"),
  renderer = new T.WebGLRenderer({ canvas, antialias: false });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
const camera = new T.PerspectiveCamera(45, 1, 0.01, 150),
  scene = new T.Scene();
const env = await createWindfall(T, GLTFLoader);
const { actors } = meadow(scene, env);
camera.layers.enable(1);
actors.forEach((a, i) => a.g.position.set(i ? 1.45 : -1.45, 0, -0.5));
const params = new URLSearchParams(location.search);
const width = [1, 2, 3, 4].find((n) => String(n) === params.get("grid")) ?? 0;
const grid = group(width || 1, surface, !!width);
const meshes = grid.props.map((p) => p.mesh);
const ids = meshes.map((_, i) => i);
$("count").textContent = meshes.length + " stone" + (width > 1 ? "s" : "");
$("count").onclick = () =>
  (location.search = width === 4 ? "" : "?grid=" + (width ? width + 1 : 2));
const plinth = new T.Mesh(
  new T.CylinderGeometry(0.43, 0.55, 0.75, 8),
  new T.MeshStandardMaterial({ color: 0x586677, flatShading: true }),
);
plinth.position.set(0, 0.375, 1);
plinth.castShadow = true;
for (const mesh of meshes) {
  mesh.rotation.y = 0.28;
  scene.add(mesh);
}
if (!width) scene.add(plinth);
let zoom = 0,
  radius = 24,
  running = false,
  steps = 0;
function view() {
  camera.aspect = innerWidth / innerHeight;
  renderer.setSize(Math.round(360 * camera.aspect), 360, false);
  camera.position.set(
    0,
    zoom === 2 ? 1.006 : zoom ? 1.38 : 2.3,
    zoom === 2 ? 1.43 : zoom ? 2.56 : 6.2,
  );
  camera.lookAt(0, 1.006, 1);
  if (width && zoom) {
    const target = meshes[0].position;
    camera.position.x = target.x;
    camera.lookAt(target);
  }
  if (width && !zoom) {
    camera.position.set(0, 1.94, 1 + 4.95 / Math.min(1, camera.aspect));
    camera.lookAt(0, 1.94, 1);
  }
  camera.updateProjectionMatrix();
  $("zoom").textContent = ["Inspect", "Magnify", "Meadow"][zoom];
}
addEventListener("resize", view);
view();
function stats() {
  $("stats").textContent =
    grid.total("removed").toLocaleString() +
    " mm³ removed · " +
    grid.total("used") +
    " / " +
    512 * meshes.length +
    " blocks" +
    (width
      ? " · " + grid.state.props.filter((p) => p.broken).length + " broken"
      : "");
}
let benchMode = false;
function reset(benchmark = false) {
  benchMode = benchmark;
  grid.reset(benchmark);
  document.querySelector("small").textContent = benchmark
    ? "Reset to carve again."
    : width
      ? "Four cuts break a stone. Drag to rotate all stones."
      : "Tap to carve. Drag to rotate.";
  stats();
  $("results").textContent = "";
}
function carve(...args) {
  grid.impact(ids, ...args);
}
$("zoom").onclick = () => {
  zoom = (zoom + 1) % 3;
  view();
};
$("brush").onclick = () => {
  radius = radius === 24 ? 0 : 24;
  $("brush").textContent = radius ? "Cut · 24 mm" : "Single voxel";
};
$("reset").onclick = () => reset();
const ray = new T.Raycaster();
let down;
canvas.onpointerdown = (e) => {
  if (running) return;
  canvas.setPointerCapture(e.pointerId);
  down = [e.clientX, e.clientY, meshes[0].rotation.y];
};
canvas.onpointermove = (e) => {
  if (down && !running)
    for (const mesh of meshes)
      mesh.rotation.y = down[2] + (e.clientX - down[0]) * 0.009;
};
canvas.onpointercancel = () => (down = null);
canvas.onpointerup = (e) => {
  if (!down || running) return;
  const [x, y] = down;
  down = null;
  if (Math.hypot(e.clientX - x, e.clientY - y) > 5) return;
  if (benchMode) {
    $("results").textContent = "Reset to resume carving after the benchmark.";
    return;
  }
  ray.setFromCamera(
    {
      x: (e.clientX / innerWidth) * 2 - 1,
      y: 1 - (e.clientY / innerHeight) * 2,
    },
    camera,
  );
  for (const hit of ray.intersectObjects(meshes)) {
    if (!hit.object.visible) continue;
    const mesh = hit.object,
      id = meshes.indexOf(mesh),
      stone = grid.props[id].stone;
    const a = mesh.worldToLocal(hit.point).multiplyScalar(1000).addScalar(256);
    const d = ray.ray.direction
      .clone()
      .transformDirection(mesh.matrixWorld.clone().invert())
      .multiplyScalar(0.25);
    for (let k = 0; k < 3600; k++, a.add(d)) {
      const p = a.clone().add(d).floor();
      if (p.toArray().some((v) => v < 0 || v >= 512)) break;
      if (stone.solid(p.x, p.y, p.z)) {
        try {
          grid.impact([id], p.x, p.y, p.z, radius);
          stats();
        } catch (err) {
          $("results").textContent = err.message;
        }
        return;
      }
    }
  }
};
function frame() {
  env.sample({ tick: steps++ });
  env.view(camera);
  for (const a of actors) a.motion?.step(0, 0, 0);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
reset();
frame();
const next = () => new Promise((resolve) => requestAnimationFrame(resolve));
function summary(arr) {
  const sorted = arr.slice().sort((a, b) => a - b);
  return [0.5, 0.95, 1].map(
    (q) =>
      +sorted[
        Math.min(sorted.length - 1, Math.floor(sorted.length * q))
      ].toFixed(2),
  );
}
$("bench").onclick = async () => {
  if (running) return;
  running = true;
  down = null;
  document.querySelectorAll("button").forEach((b) => (b.disabled = true));
  reset(true);
  zoom = width ? 0 : 1;
  view();
  for (const mesh of meshes) mesh.rotation.y = 0.28;
  const result = {};
  try {
    for (const phase of ["baseline", "intact", "cutting", "bore", "carved"]) {
      for (const mesh of meshes) mesh.visible = phase !== "baseline";
      $("results").textContent = "Measuring " + phase + "…";
      for (let i = 0; i < 20; i++) await next();
      let last = await next();
      const intervals = [],
        edits = [],
        impacts = [];
      let pending = false;
      for (let i = 0; i < 180; i++) {
        const bore = phase === "bore" && i % 4 === 0 && i < 176;
        const cut = bore || (phase === "cutting" && i % 5 === 0);
        if (cut) {
          const t = performance.now(),
            j = i / 5;
          if (bore) {
            const edge = i < 88;
            carve(
              edge ? 8 : 256,
              edge ? 320 : 256,
              511 - 24 * ((i / 4) % 22),
              edge ? 40 : 30,
            );
          } else carve(96 + 64 * (j % 6), 96 + 64 * Math.floor(j / 6), 511, 24);
          edits.push(performance.now() - t);
        }
        const now = await next();
        intervals.push(now - last);
        if (pending) impacts.push(now - last);
        pending = cut;
        last = now;
      }
      result[phase] = {
        frames: summary(intervals),
        pages: grid.total("used"),
        removed: grid.total("removed"),
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
      };
      if (edits.length)
        Object.assign(result[phase], {
          edit: summary(edits),
          after: summary(impacts),
        });
    }
    stats();
    result.accepted = grid.state.replay.carves.length;
    result.pages = grid.total("used");
    result.removed = grid.total("removed");
    $("results").textContent =
      "Median / p95 frame time (ms)\n" +
      ["baseline", "intact", "cutting", "bore", "carved"]
        .map((k) => k + "  " + result[k].frames.slice(0, 2).join(" / "))
        .join("  ·  ");
    console.log("STONE", JSON.stringify(result));
  } finally {
    running = false;
    for (const mesh of meshes) mesh.visible = true;
    document.querySelectorAll("button").forEach((b) => (b.disabled = false));
  }
};

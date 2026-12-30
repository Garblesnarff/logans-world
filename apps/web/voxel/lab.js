import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createWindfall } from "../../../assets/environments/windfall/windfall.js";
import { meadow } from "../src/meadow.ts";
import { Stone } from "./field.js";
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
const stone = new Stone(),
  { mesh, upload } = surface(stone);
const plinth = new T.Mesh(
  new T.CylinderGeometry(0.43, 0.55, 0.75, 8),
  new T.MeshStandardMaterial({ color: 0x586677, flatShading: true }),
);
plinth.position.set(0, 0.375, 1);
plinth.castShadow = true;
mesh.position.set(0, 1.006, 1);
mesh.rotation.y = 0.28;
scene.add(mesh, plinth);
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
  camera.updateProjectionMatrix();
  $("zoom").textContent = ["Inspect", "Magnify", "Meadow"][zoom];
}
addEventListener("resize", view);
view();
function stats() {
  $("stats").textContent =
    stone.removed.toLocaleString() +
    " mm³ removed · " +
    stone.used +
    " / 512 blocks";
}
function reset() {
  stone.reset();
  upload(new Set());
  stats();
  $("results").textContent = "";
}
function carve(x, y, z, r) {
  const rows = stone.cut(x, y, z, r);
  upload(rows);
  stats();
  return rows.size;
}
$("zoom").onclick = () => {
  zoom = (zoom + 1) % 3;
  view();
};
$("brush").onclick = () => {
  radius = radius === 24 ? 0 : 24;
  $("brush").textContent = radius ? "Cut · 24 mm" : "Single voxel";
};
$("reset").onclick = reset;
const ray = new T.Raycaster();
let down;
canvas.onpointerdown = (e) => {
  if (running) return;
  canvas.setPointerCapture(e.pointerId);
  down = [e.clientX, e.clientY, mesh.rotation.y];
};
canvas.onpointermove = (e) => {
  if (down && !running)
    mesh.rotation.y = down[2] + (e.clientX - down[0]) * 0.009;
};
canvas.onpointercancel = () => (down = null);
canvas.onpointerup = (e) => {
  if (!down || running) return;
  const [x, y] = down;
  down = null;
  if (Math.hypot(e.clientX - x, e.clientY - y) > 5) return;
  ray.setFromCamera(
    {
      x: (e.clientX / innerWidth) * 2 - 1,
      y: 1 - (e.clientY / innerHeight) * 2,
    },
    camera,
  );
  const hit = ray.intersectObject(mesh)[0];
  if (!hit) return;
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
        carve(p.x, p.y, p.z, radius);
      } catch (err) {
        $("results").textContent = err.message;
      }
      break;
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
stats();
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
  reset();
  zoom = 1;
  view();
  mesh.rotation.y = 0.28;
  const result = {};
  try {
    for (const phase of ["baseline", "intact", "cutting", "bore", "carved"]) {
      mesh.visible = phase !== "baseline";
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
        pages: stone.used,
        removed: stone.removed,
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
      };
      if (edits.length)
        Object.assign(result[phase], {
          edit: summary(edits),
          after: summary(impacts),
        });
    }
    result.pages = stone.used;
    result.removed = stone.removed;
    $("results").textContent =
      "Median / p95 frame time (ms)\n" +
      ["baseline", "intact", "cutting", "bore", "carved"]
        .map((k) => k + "  " + result[k].frames.slice(0, 2).join(" / "))
        .join("  ·  ");
    console.log("STONE", JSON.stringify(result));
  } finally {
    running = false;
    mesh.visible = true;
    document.querySelectorAll("button").forEach((b) => (b.disabled = false));
  }
};

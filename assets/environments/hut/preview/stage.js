// A night on Logan's map for previews: the hut, both real heroes, Nubby and the camera of the game. It reads game code and never changes it.
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { solveCamera } from "../../../../apps/web/src/camera/index.ts";
import { createHut, free, layout } from "../hut.js";
import { createNubby } from "../../../models/nubby/nubby.js";
export { T, GLTFLoader, createHut, free, layout };
export const load = (u) => new GLTFLoader().loadAsync(u);

export function night(scene) {
  scene.background = new T.Color(0x0b1030); scene.fog = new T.Fog(0x0b1030, 34, 95);
  const moon = new T.DirectionalLight(0x9db4ff, 1.5), sky = new T.HemisphereLight(0x7f8fe0, 0x4a3350, 1.0), extra = [];
  moon.position.set(-7, 13, 6); moon.castShadow = true; moon.shadow.mapSize.set(1024, 1024); moon.shadow.normalBias = 0.04; Object.assign(moon.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 0.1, far: 45 }); moon.target.position.set(0, 0, -3);
  scene.add(moon, moon.target, sky);
  const ground = new T.Mesh(new T.PlaneGeometry(240, 240).rotateX(-Math.PI / 2), new T.MeshLambertMaterial({ color: 0x33406e })); ground.position.y = -0.03; ground.receiveShadow = true;
  const shape = new T.Shape(); shape.absarc(0, 0, 3.4, 0.9, 5.4, false); shape.absarc(1.9, 0.2, 2.9, 4.75, 1.5, true); // the crescent of Logan's map, and stars
  const crescent = new T.Mesh(new T.ShapeGeometry(shape, 10), new T.MeshBasicMaterial({ color: 0xffc766, fog: false })); crescent.position.set(17, 19, -62);
  const stars = new T.InstancedMesh(new T.PlaneGeometry(0.28, 0.28), new T.MeshBasicMaterial({ color: 0xcfd8ff, fog: false }), 90), m = new T.Matrix4(); for (let i = 0; i < 90; i++) stars.setMatrixAt(i, m.makeTranslation(((i * 61) % 120) - 60, 5 + ((i * 37) % 45), -70));
  extra.push(ground, crescent, stars); scene.add(...extra);
  return { moon, sky, extra };
}
export async function heroes(scene) {
  return Promise.all([1, 2].map(async (n) => {
    const f = await load(new URL(`../../../models/adventurers/player-${n}.glb`, import.meta.url).href), g = new T.Group(), mixer = new T.AnimationMixer(f.scene), acts = Object.fromEntries(f.animations.map((c) => [c.name, mixer.clipAction(c)]));
    const ring = new T.Mesh(new T.RingGeometry(0.42, 0.5, 28).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: n > 1 ? 0xc58aff : 0xff5a28 })); ring.position.y = 0.05; // the ring of the game
    g.add(f.scene); g.traverse((o) => { if (o.isMesh) o.castShadow = true; }); g.add(ring); scene.add(g); let now = "";
    return { g, at: { x: 0, z: 0 }, play(name, t) { if (now !== name) { mixer.stopAllAction(); acts[name].reset().play(); now = name; } mixer.setTime(t % acts[name].getClip().duration); } };
  }));
}
export function aim(camera, renderer, players, { eye, target, ...view } = {}) {
  const s = renderer.getSize(new T.Vector2()); camera.aspect = s.x / s.y; camera.updateProjectionMatrix();
  const c = eye ? { eye: { x: eye[0], y: eye[1], z: eye[2] }, target: { x: target[0], y: target[1], z: target[2] } } : solveCamera({ players, yaw: 0, pitch: 0.35, distance: 12, ...view, aspect: camera.aspect });
  camera.position.copy(c.eye); camera.lookAt(c.target.x, c.target.y, c.target.z); camera.updateMatrixWorld();
}

/** Everything for a picture. */
export async function createStage(renderer, { nubby: withNubby = true, ...options } = {}) {
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene(), sky = night(scene), hs = await heroes(scene), hut = await createHut(T, GLTFLoader, options), camera = new T.PerspectiveCamera(50, 1, 0.05, 160); scene.add(hut.root);
  const nubby = withNubby ? await createNubby(T, GLTFLoader, { ground: (x, z) => (Math.hypot(x - 2.6, z + 2.55) < 1 ? 0.24 : 0), reducedMotion: options.reducedMotion }) : null; if (nubby) scene.add(nubby.root);
  const stage = {
    scene, hut, heroes: hs, nubby, camera, sky, tick: 1000,
    stand(a, b) { [a, b].forEach((p, i) => { hs[i].at = { act: "Idle", look: Math.PI, y: 0, ...p, hidden: !p }; }); },
    home() { const n = layout.nubby[0]; nubby.clear(); nubby.place(0, n); nubby.play(0, "Sit", { tick: 0 }); }, // he sits in his basket
    draw(view = {}) {
      hs.forEach((h) => { h.g.visible = !h.at.hidden; h.g.position.set(h.at.x ?? 0, h.at.y, h.at.z ?? 0); h.g.rotation.y = h.at.look; h.play(h.at.act, stage.tick / 60); });
      const all = hs.filter((h) => !h.at.hidden).map((h) => ({ x: h.at.x, y: 0, z: h.at.z })); aim(camera, renderer, view.focus ?? (all.length ? all : [{ x: 0, y: 0, z: 0 }]), view);
      hut.view(camera, hs.map((h) => (h.at.hidden ? null : h.at))); hut.sample(stage.tick); nubby?.view(camera); nubby?.sample(stage.tick);
      renderer.info.autoReset = false; renderer.info.reset(); renderer.render(scene, camera); return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    },
    dispose() { hut.dispose(); nubby?.dispose(); scene.traverse((n) => { n.geometry?.dispose(); for (const m of [n.material ?? []].flat()) { m.map?.dispose(); m.dispose(); } n.shadow?.dispose?.(); n.dispose?.(); }); },
  };
  stage.stand({ x: -1.2, z: 3.6 }, { x: 1.2, z: 3.9 }); if (nubby) stage.home(); return stage;
}

/** The small story of the film: home, the roof lifts, the moths fly up, both heroes get well. One call for each tick. */
export const END = 640;
export function story(stage) {
  const { hut } = stage, cue = layout.cues, from = stage.tick; let t = -1; hut.clear();
  const PATH = [[[0, -0.62, 7.2], [150, -0.55, 0.6], [270, -0.62, -4.9]], [[0, 0.75, 7.9], [165, 0.6, 0.8], [285, 0.62, -4.9]]], at = (list, t) => { const i = Math.max(0, list.findLastIndex(([a]) => a <= t)), a = list[i], b = list[i + 1]; if (!b) return { x: a[1], z: a[2] }; const f = (t - a[0]) / (b[0] - a[0]); return { x: a[1] + (b[1] - a[1]) * f, z: a[2] + (b[2] - a[2]) * f, act: "Walk", look: Math.atan2(a[1] - b[1], a[2] - b[2]) }; };
  return () => {
    t++; stage.tick = from + t; const p = PATH.map((l) => at(l, t)).map((q) => ({ look: t > 330 ? Math.PI : 0, ...q })); stage.stand(...p);
    if (t === 110) hut.door("open", { tick: stage.tick }); if (t === 158) hut.show("inside", { tick: stage.tick });
    if (t === 345) for (const i of [0, 1]) hut.heal(i, { tick: stage.tick + i * 8 });
    if (t === 345 + cue.heal.healed) { stage.nubby.clear(); stage.nubby.place(0, layout.nubby[0]); stage.nubby.play(0, "Cheer", { tick: stage.tick }); } if (t === 520) stage.home();
    const f = Math.min(1, Math.max(0, (t - 150) / 170)), k = f * f * (3 - 2 * f); return { eye: [2.6 * (1 - k), 4.9 - 1.0 * k, 15.5 - 11.9 * k], target: [0, 2.3 - 1.0 * k, -1.5 - 4 * k] };
  };
}

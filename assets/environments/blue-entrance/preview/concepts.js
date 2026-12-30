// Pass 1: three plain blockouts at adventurer scale, before any detail. Boxes only, one tone for each material.
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { solveCamera } from "../../../../apps/web/src/camera/index.ts";
import { ROLL, STRANDS, pose, track, TIME, hub, slab, DECK } from "../gate.js";
export { T };
const PALE = 0xeadfc3, LIGHT = 0x8fc7ea, MID = 0x3f7fc4, DEEP = 0x1c3f8f, NIGHT = 0x101f52;
const up = new T.Vector3(0, 1, 0);

function kit(root) {
  const mats = {};
  const mat = (c) => (mats[c] ??= new T.MeshLambertMaterial({ color: c, flatShading: true }));
  const box = (w, h, d, x, y, z, c, r = [0, 0, 0]) => {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat(c));
    m.position.set(x, y, z); m.rotation.set(...r); m.castShadow = m.receiveShadow = true; root.add(m); return m;
  };
  /** Blocks along a path. Each point is [x, y, z], width runs across the path in the direction side(t). */
  const ribbon = (pts, width, thick, c, side = () => new T.Vector3(0, 0, 1), n = 40) => {
    const curve = new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(...p)));
    const len = curve.getLength() / n;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = curve.getTangentAt(t), s = side(t).clone().addScaledVector(x, -side(t).dot(x)).normalize();
      const m = box(len * 1.02, typeof thick === "function" ? thick(t) : thick, typeof width === "function" ? width(t) : width, 0, 0, 0, c);
      m.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x, new T.Vector3().crossVectors(s, x), s));
      m.position.copy(curve.getPointAt(t));
    }
  };
  return { box, ribbon };
}
const spin = (cx, cy, r0, r1, a0, a1, n, z = () => 0) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, a = a0 + (a1 - a0) * t, r = r0 + (r1 - r0) * t; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r, z(t)]; });

const shore = ({ box }) => {
  box(18, 3, 13, 0, -1.5, 6.5, LIGHT);
  box(3.4, 0.1, 13, 0, 0.01, 6.5, PALE);
};
export const concepts = {
  // A. The road rises, folds over itself once and lands: a loop to walk through.
  ribbon(k) {
    shore(k);
    k.box(18, 3, 16, 0, -1.5, -8, MID); k.box(3.4, 0.1, 16, 0, 0.01, -8, PALE);
    const path = [[4.6, 0, 7], [5.2, 0.5, 4], [4.8, 2.6, 1.4], [2.4, 5.2, 0.2], [-1, 5.6, -0.6], [-3.4, 3.6, -1.4], [-3.4, 1, -2.2], [-2.6, 0, -4.2]];
    k.ribbon(path, 2, 0.35, PALE, (t) => new T.Vector3(1 - t, 0, 1).applyAxisAngle(up, 0.2));
    k.ribbon(path.map(([x, y, z]) => [x * 1.13, y * 1.09 + 0.1, z - 0.6]), 2.2, 0.5, DEEP, (t) => new T.Vector3(1 - t, 0, 1));
    for (const [x, h] of [[-7, 5], [-5.6, 3], [7, 7], [8, 4]]) k.box(3, h, 4, x, h / 2, -4, MID);
  },
  // B. A split cliff. The gap between the halves is the curl.
  cliff(k) {
    shore(k);
    k.box(3.4, 0.1, 16, 0, 0.01, -8, PALE); k.box(18, 3, 16, 0, -1.5, -8, MID);
    const shape = new T.Shape();
    shape.moveTo(-9, 0); shape.lineTo(-1.9, 0);
    const outer = spin(0.6, 3.1, 3.9, 2.6, Math.PI * 1.27, 0.35, 16), inner = spin(0.6, 3.1, 1.5, 0.9, 0.35, Math.PI * 1.2, 10);
    for (const [x, y] of outer) shape.lineTo(x, Math.max(0, y));
    for (const [x, y] of inner) shape.lineTo(x, y);
    shape.lineTo(1.5, 0); shape.lineTo(9, 0); shape.lineTo(9, 6); shape.lineTo(6, 9.4); shape.lineTo(1, 8.6); shape.lineTo(-4, 9.8); shape.lineTo(-9, 6.5);
    const m = new T.Mesh(new T.ExtrudeGeometry(shape, { depth: 3.4, bevelEnabled: false }), new T.MeshLambertMaterial({ color: MID, flatShading: true }));
    m.position.z = -3.6; m.castShadow = m.receiveShadow = true; k.root.add(m);
    k.box(18, 10, 0.4, 0, 5, -10, NIGHT);
    k.ribbon(outer.map(([x, y]) => [x, y, 0]).filter((p) => p[1] > 0), 0.5, 0.35, PALE);
  },
  // C. The road itself is rolled up and stands on the edge of a gap.
  roll(k, t = 0) {
    shore(k);
    const p = track(t), up2 = new T.Vector3();
    for (const [name, h, c] of [["pale", 0.46, PALE], ["blue", 0.32, DEEP]]) {
      const S = STRANDS[name];
      pose(S, p).forEach((b, i) => {
        const m = k.box(ROLL.length * 0.98, h, S[i].width, Math.cos(b.angle) * b.r, ROLL.centre + Math.sin(b.angle) * b.r, b.z, name === "blue" ? (i % 2 ? MID : DEEP) : c, [0, 0, b.angle + Math.PI / 2]);
      });
    }
    const e = hub(p); k.box(0.7, 0.7, 0.9, 0, e.y, e.z, 0xffd37a, [0, 0, 0.78]);
    for (let i = 0; i < DECK.count; i++) { const s = slab(i, p.deck); k.box(3.2, 0.22, 0.68, 0, s.y - 0.11, s.z, PALE); }
    const lip = [[2.4, 0.05, 6.4], [4.6, 0.25, 4], [5, 1.8, 1.6], [4.1, 4, 0.2], [1.6, 5.6, -0.5], [-1.4, 5.4, -0.8], [-3.5, 3.6, -0.9], [-3.75, 1.4, -0.9], [-2.7, -0.35, -0.9]];
    const lean = (t) => new T.Vector3(t < 0.3 ? 1 - t / 0.3 : 0, 0, 1);
    k.ribbon(lip, (t) => 2.1 - t * 0.8, 0.36, PALE, lean);
    k.ribbon(lip.map(([x, y, z]) => [x * 1.1 + 0.1, y * 1.09 - 0.05, z - 0.15]), (t) => 2.3 - t * 0.7, 0.45, MID, lean);
    k.box(12, 6, 9, 0, -3, END_Z - 4.5, DEEP); k.box(3.4, 0.1, 9, 0, 0.01, END_Z - 4.5, PALE);
    for (const [x, h, z] of [[-6, 6, -13], [6, 8, -14], [-8, 9, -18], [9, 7, -18], [0, 5, -20]]) k.box(3.4, h, 3, x, h / 2 - 1, z, NIGHT);
  },
};
const END_Z = -7.72;

export async function createConcepts(renderer) {
  const loader = new GLTFLoader();
  const heroes = await Promise.all([1, 2].map((n) => loader.loadAsync(new URL(`../../../models/adventurers/player-${n}.glb`, import.meta.url).href)));
  renderer.shadowMap.enabled = true;
  function scene(name, t) {
    const s = new T.Scene(); s.background = new T.Color(0xcfe6f2);
    const k = kit(s); k.root = s;
    concepts[name](k, t);
    heroes.forEach(({ scene: h }, i) => { const c = h.clone(); c.position.set(i ? 0.95 : -0.95, 0, i ? 4.4 : 5); c.rotation.y = 0; s.add(c); });
    const sun = new T.DirectionalLight(0xfff0d0, 2.6); sun.position.set(-7, 12, 9); sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14 }); sun.shadow.mapSize.setScalar(1024); sun.shadow.normalBias = 0.05;
    s.add(sun, new T.HemisphereLight(0xe2f2ff, 0x5a6fa8, 1.5));
    return s;
  }
  const camera = new T.PerspectiveCamera(50, 16 / 9, 0.1, 200);
  const at = [{ x: -0.95, z: 5 }, { x: 0.95, z: 4.4 }];
  return (name, view, t = 0, flat = false) => {
    const s = scene(name, t);
    if (flat) { s.overrideMaterial = null; s.traverse((n) => { if (n.isMesh && !n.isSkinnedMesh) { const hero = n.material.map; n.material = new T.MeshBasicMaterial({ color: hero ? 0x000000 : n.material.color.getHex() === PALE ? 0xf4f4f4 : 0x6c6c6c }); } }); s.background = new T.Color(0xb5b5b5); }
    const { eye, target } = solveCamera({ players: at, yaw: 0.35, pitch: 0.3, distance: 26, aspect: 16 / 9, ...view });
    camera.position.copy(eye); camera.lookAt(target.x, target.y, target.z);
    renderer.render(s, camera);
    return renderer.domElement.toDataURL();
  };
}

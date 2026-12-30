// Three room shapes in grey blocks, before any detail. Same scale, same heroes, same two game cameras.
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { solveCamera } from "../../../../apps/web/src/camera/index.ts";
export { T };

/** Each shape gives floor cells, wall cells with a height, pillars, and the places of seam and door. x right, z toward the camera. */
const shapes = {
  nave() { // a long hall with two rows, straight and even
    const floor = (x, z) => Math.abs(x) <= 4 && z > -13 && z <= 0;
    return { floor, height: () => 3.4, pillars: [[-2.4, -4.4], [2.4, -4.4], [-2.4, -8.8], [2.4, -8.8]], seam: [-4, -6.5, 1], door: [0, -13, 0], road: [[0, 0], [0, -13]] };
  },
  drum() { // a round chamber, the same from every side
    const floor = (x, z) => Math.hypot(x, z + 5.5) <= 6 && z <= 0;
    return { floor, height: () => 3, pillars: [[-2.7, -2.9], [2.7, -2.9], [-2.7, -8.1], [2.7, -8.1]], seam: [-4.2, -9.6, 0], door: [3.8, -9.8, 0], road: [[0, 0], [0, -5.5]] };
  },
  wave() { // the wall itself is the spiral: it starts knee high on the right and climbs round to a crest that breaks over the left
    const floor = (x, z) => (Math.hypot((x - .5) / 1.12, z + 5) <= 5.6 || (Math.abs(x) < 3 && z > -3)) && z <= 0;
    const height = (x, z) => { const a = (Math.atan2(-(z + 5), x - .5) / Math.PI + 2) % 2; return a > 1.35 ? 1.2 : 1.2 + 4.2 * Math.min(1, a / 1.1) ** 1.3; };
    return { floor, height, crest: true, pillars: [[-3.1, -4], [-1.2, -7.9], [2.9, -7.4], [3.9, -3.4]], seam: [-4.6, -7.9, 0], door: [4.2, -9, 0], road: [[0, 0], [0, -3], [2.2, -5.2], [.6, -6.8], [-1, -5.3], [.4, -4.2]] };
  },
};
export const names = Object.keys(shapes);

export async function createConcept(renderer, name) {
  const s = shapes[name](), scene = new T.Scene(), boxes = [];
  scene.background = new T.Color(0x0e1533);
  scene.add(new T.HemisphereLight(0xb9c8ff, 0x3a4070, 1.6));
  const sun = new T.DirectionalLight(0xffffff, 2); sun.position.set(-3, 8, 6); scene.add(sun);
  const box = (x, y, z, w, h, d, c) => boxes.push([x, y, z, w, h, d, c]);
  for (let x = -9; x <= 9; x++) for (let z = 0; z > -16; z--) {
    const cx = x, cz = z - .5;
    if (s.floor(cx, cz)) { box(cx, -.1, cz, .97, .2, .97, 0x8a90a8); continue; }
    const near = [[1, 0], [-1, 0], [0, 1], [1, 1], [-1, 1]].some(([i, k]) => s.floor(cx + i, cz + k));
    if (near && z < 0) { const h = s.height(cx, cz); box(cx, h / 2, cz, 1, h, 1, h > 4 ? 0x6f8fd0 : 0x4f63a0); if (s.crest && h > 3.4) box(cx + .4, h + .2, cz + .5 * (h - 3.4), 1, .5, 1 + .6 * (h - 3.4), 0x7fb0e8); }
  }
  for (let i = 0; i < 9; i++) box(0, .105 + .21 * i, .35 + .7 * i, 3.2, .21, .7, 0xd8d4c8);
  for (const [x, z] of s.pillars) { box(x, .28, z, .9, .55, .9, 0xc8c4b8); box(x, .806, z, .5, .5, .5, 0x2f9fb8); box(x, 1.5, z, .85, .85, .85, 0xc8c4b8); }
  box(s.seam[0], .8, s.seam[1], 1.3, .9, 1.2, 0xffc93c);
  box(s.door[0], 1.1, s.door[1], 1.6, 2.2, 1.06, 0x9a5fc0);
  for (let i = 0; i + 1 < s.road.length; i++) { const [a, b] = [s.road[i], s.road[i + 1]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / .5); for (let k = 0; k <= n; k++) box(a[0] + (b[0] - a[0]) * k / n, .01, a[1] + (b[1] - a[1]) * k / n, 1, .04, .6, 0xf0ead8); }
  const mesh = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshLambertMaterial(), boxes.length), m = new T.Matrix4(), c = new T.Color();
  boxes.forEach(([x, y, z, w, h, d, k], i) => { mesh.setMatrixAt(i, m.makeScale(w, h, d).setPosition(x, y, z)); mesh.setColorAt(i, c.set(k)); });
  scene.add(mesh);
  const heroes = await Promise.all([1, 2].map((n) => new GLTFLoader().loadAsync(new URL(`../../../models/adventurers/player-${n}.glb`, import.meta.url).href)));
  heroes.forEach((h) => scene.add(h.scene));
  const camera = new T.PerspectiveCamera(50, 16 / 9, .05, 200);
  return { draw(mode, at) {
    heroes.forEach((h, i) => { h.scene.position.set(at[i].x, 0, at[i].z); });
    const { eye, target } = solveCamera({ players: at, yaw: 0, pitch: .35, distance: 12, mode, aspect: 16 / 9 });
    camera.position.copy(eye); camera.lookAt(target.x, target.y, target.z);
    renderer.setSize(640, 360, false); renderer.render(scene, camera);
    return renderer.domElement.toDataURL();
  } };
}

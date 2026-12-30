import { bindMotion } from "./motion";
import { DODGE_DURATION_TICKS } from "@logans-world/simulation";
import metadata from "../../../assets/models/adventurers/clips.json";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { height, obstacle, tree } from "./arena";

const material = (color: number) =>
  new T.MeshStandardMaterial({ color, flatShading: true });
function mesh(
  parent: T.Object3D,
  g: T.BufferGeometry,
  color: number,
  x: number,
  y: number,
  z: number,
) {
  const m = new T.Mesh(g, material(color));
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
function practiceField(scene: T.Scene) {
  scene.background = new T.Color(0xa4ddf1);
  scene.fog = new T.FogExp2(0xc3e3ef, 0.029);
  const sun = new T.DirectionalLight(0xffefc6, 2.35);
  sun.position.set(6, 12, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, {
    left: -13,
    right: 13,
    top: 13,
    bottom: -13,
    near: 0.1,
    far: 45,
  });
  sun.shadow.normalBias = 0.025;
  scene.add(sun, new T.HemisphereLight(0xfff7ee, 0x8c90bd, 1.28));
  const box = (
    p: T.Object3D,
    w: number,
    h: number,
    d: number,
    c: number,
    x: number,
    y: number,
    z: number,
  ) => mesh(p, new T.BoxGeometry(w, h, d), c, x, y, z);
  for (const [z, y, depth] of [
    [2, 0, 8],
    [-7.5, 1.5, 5],
  ]) {
    box(scene, 18, 4, depth, 0x675872, 0, y - 2.2, z);
    box(scene, 18, 0.22, depth, 0x71b353, 0, y - 0.11, z);
  }
  const hill = box(
    scene,
    3.1,
    0.24,
    Math.sqrt(11.25),
    0xc2a469,
    0,
    0.75 - 0.12 * Math.sqrt(1.25),
    -3.5,
  );
  hill.rotation.x = Math.atan(0.5);
  // Deck boards follow the same grade as the collision surface.
  for (let i = 0; i < 14; i++) {
    const z = -2 - ((i + 0.5) * 3) / 14;
    const board = box(
      scene,
      3.1,
      0.045,
      0.225,
      i % 2 ? 0xb58654 : 0xbf975e,
      0,
      height(z) + 0.008,
      z,
    );
    board.rotation.x = hill.rotation.x;
    for (const x of [-1.4, 1.4])
      box(scene, 0.09, 0.045, 0.09, 0x524650, x, height(z) + 0.04, z);
  }
  for (const x of [-1.44, 1.44]) {
    for (const z of [-2.12, -4.88]) {
      box(scene, 0.18, 0.7, 0.18, 0x654052, x, height(z) + 0.29, z);
      box(scene, 0.24, 0.2, 0.24, 0xffbe54, x, height(z) + 0.67, z);
    }
  }
  let seed = 83;
  const rand = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const patch = new T.InstancedMesh(
    new T.BoxGeometry(1, 1, 1),
    material(0xffffff),
    3500,
  );
  const dummy = new T.Object3D();
  let count = 0;
  function plant(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
  ) {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, rand() * 0.8, 0);
    dummy.scale.set(w, h, d);
    dummy.updateMatrix();
    patch.setMatrixAt(count, dummy.matrix);
    patch.setColorAt(count++, new T.Color(color));
  }
  for (let i = 0; i < 2550; i++) {
    const x = rand() * 17.8 - 8.9,
      z = rand() * 15.8 - 9.9,
      y = height(z);
    if (z < -2 && z > -5) continue;
    if (Math.abs(x - Math.sin(z) * 0.35) < 1.15 && z > -7) {
      plant(
        x,
        y + 0.006,
        z,
        0.22 + rand() * 0.4,
        0.012,
        0.26,
        rand() < 0.55 ? 0xd3b879 : 0xe1c990,
      );
    } else {
      const h = 0.06 + rand() * 0.21;
      plant(
        x,
        y + h / 2,
        z,
        0.046,
        h,
        0.055,
        rand() < 0.5 ? 0x95ce43 : 0x59964a,
      );
      if (rand() < 0.13)
        plant(
          x,
          y + h,
          z,
          0.11,
          0.08,
          0.095,
          [0xffc43b, 0xff886d, 0xffffca][i % 3],
        );
    }
  }
  for (const side of [-1, 1]) {
    for (let j = 0; j < 10; j++) {
      const x = side * (1.98 + j * 0.735);
      const top = 1.13 + rand() * 0.25;
      box(
        scene,
        0.72,
        3.6,
        0.45,
        j % 3 ? 0x726886 : 0x605b79,
        x,
        top - 1.8,
        -4.88,
      );
      box(scene, 0.74, 0.17, 0.51, 0x729444, x, top, -4.88);
      for (let k = 0; k < 3; k++) {
        const h = 0.18 + rand() * 0.55;
        plant(
          x + 0.21 * (k - 1),
          top - h / 2,
          -4.6,
          0.14,
          h,
          0.12,
          k % 2 ? 0x64863d : 0x8dab55,
        );
      }
    }
  }
  patch.count = count;
  patch.receiveShadow = true;
  scene.add(patch);
  for (let i = 0; i < 48; i++) {
    const a = i * 2.4,
      r = 24 + rand() * 38;
    const x = r * Math.cos(a),
      z = r * Math.sin(a);
    const m = mesh(
      scene,
      new T.ConeGeometry(5 + rand() * 6, 14 + rand() * 21, 6),
      i % 2 ? 0x457b96 : 0x508596,
      x,
      -7,
      z,
    );
    m.castShadow = false;
  }
  mesh(scene, new T.CircleGeometry(125, 64), 0x479eb7, 0, -2.6, 0).rotation.x =
    -Math.PI / 2;
  const pillar = new T.Group();
  pillar.position.set(obstacle.x, 0, obstacle.z);
  scene.add(pillar);
  for (let i = 0; i < 7; i++) {
    const r = i === 0 || i === 6 ? 0.88 : 0.75;
    mesh(
      pillar,
      new T.CylinderGeometry(r, r, 0.46, 8),
      i === 6 ? 0x8baa4b : i % 2 ? 0x74708a : 0x8a8495,
      0,
      0.23 + i * 0.46,
      0,
    );
  }
  mesh(pillar, new T.OctahedronGeometry(0.42), 0xffb537, 0, 3.75, 0);
  return pillar;
}
// Standalone art previews still use the practice field as their baseline.
export function meadow(
  scene: T.Scene,
  environment?: { mount(s: T.Scene): void; pillar: T.Group } | null,
) {
  environment?.mount(scene);
  const pillar = environment?.pillar ?? practiceField(scene);
  const boss = new T.Group();
  scene.add(boss);
  boss.position.set(tree.x, height(tree.z), tree.z);
  boss.rotation.y = Math.PI;
  new GLTFLoader().load(
    new URL("../../../assets/models/tree/tree.glb", import.meta.url).href,
    ({ scene: model, animations }) => {
      boss.userData.clips = animations;
      model.traverse((m) => {
        m.castShadow = true;
        m.receiveShadow = true;
      });
      boss.add(model);
    },
  );
  const actors = [0xff5a28, 0xc58aff].map((color, i) => {
    const g = new T.Group();
    scene.add(g);
    const ring = mesh(
      g,
      new T.RingGeometry(0.43, 0.51, 32),
      color,
      0,
      0.035,
      0,
    );
    ring.rotation.x = -Math.PI / 2;
    const body = new T.Group();
    g.add(body);
    const url =
      i === 0
        ? new URL(
            "../../../assets/models/adventurers/player-1.glb",
            import.meta.url,
          )
        : new URL(
            "../../../assets/models/adventurers/player-2.glb",
            import.meta.url,
          );
    let motion: ReturnType<typeof bindMotion> | undefined;
    let hero: T.Object3D | undefined;
    new GLTFLoader().load(url.href, ({ scene: model, animations }) => {
      const profile = metadata.characters[i === 0 ? "player-1" : "player-2"];
      motion = bindMotion(
        model,
        animations,
        profile.clips.Walk.speedMps,
        DODGE_DURATION_TICKS,
      );
      model.rotation.y = Math.PI;
      model.traverse((node) => node.layers.set(1));
      body.add(model);
      hero = model;
    });
    const shadow = new T.Mesh(
      new T.CircleGeometry(0.44, 24),
      new T.MeshBasicMaterial({
        color: 0x30253c,
        transparent: true,
        opacity: 0.38,
      }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.015;
    g.add(shadow);
    return {
      g,
      body,
      ring,
      shadow,
      /** The model with its joints, once it has loaded. */
      get model() {
        return hero;
      },
      get motion() {
        return motion;
      },
    };
  });
  return { actors, boss, pillar };
}

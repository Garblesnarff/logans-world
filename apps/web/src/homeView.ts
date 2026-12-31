/**
 * Draws home: the hut kit with its moths, the island under its yard, the sky of
 * its night, and the lane that leads to the meadow.
 *
 * The hut keeps its own scene, like the entrance and the room, so its lamps and
 * its moon change nothing in the meadow. It uses the camera of the game and
 * shares one depth buffer with the meadow. The lane is part of the meadow.
 */
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createHut } from "../../../assets/environments/hut/hut.js";
import type { Nubby } from "../../../assets/models/nubby/nubby";
import { hut as layout } from "./home";
import type { HomeChange } from "./homePlay";
import { fade, lightsOf, thin, type Mood } from "./routeView";
import type { Route } from "./route";

const MOTHS = 400;
/** On a phone or in a tall window the moths would cover the room. */
const FEW_MOTHS = 160;
/** The hut kit has this height only in its preview (stage.js). */
const BASKET_HEIGHT = 0.24;
const SEA = -2.66;
/** The road of the kit ends this far from the door. Metres. */
const YARD_ROAD = 6.75;
/** Ticks after a move of the door or the roof in which the shadow of the moon changes. */
const MOVES = 60;

/** The same row of numbers on each run. */
function dice(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
type Ring = { y: number; at: (i: number) => T.Vector2Like }[];
/** Bands of rock from ring to ring, each with its own colour. */
function rock(rings: Ring, count: number, closed: boolean, colors: readonly number[]) {
  const pos: number[] = [],
    color: number[] = [],
    c = new T.Color(),
    rand = dice(41);
  for (let i = 0; i < (closed ? count : count - 1); i++)
    for (let r = 0; r < rings.length - 1; r++) {
      const [a, b] = [rings[r], rings[r + 1]],
        n = (i + 1) % count,
        p = [a.at(i), a.at(n), b.at(n), b.at(i)],
        y = [a.y, a.y, b.y, b.y];
      c.setHex(colors[r]).multiplyScalar(0.88 + rand() * 0.24);
      for (const k of [0, 3, 1, 1, 3, 2]) {
        pos.push(p[k].x, y[k], p[k].y);
        color.push(c.r, c.g, c.b);
      }
    }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(color, 3));
  g.computeVertexNormals();
  return g;
}
const stoneMaterial = () =>
  new T.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: T.DoubleSide });

/** Many boxes in one draw call. */
function boxes(
  name: string,
  list: readonly { x: number; y: number; z: number; turn: number; size: readonly [number, number, number]; color: number }[],
  material: T.Material,
) {
  const mesh = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), material, list.length),
    o = new T.Object3D(),
    c = new T.Color();
  list.forEach((b, i) => {
    o.position.set(b.x, b.y, b.z);
    o.rotation.y = b.turn;
    o.scale.set(...b.size);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
    mesh.setColorAt(i, c.setHex(b.color));
  });
  mesh.name = name;
  mesh.receiveShadow = true;
  return mesh;
}

/** Logan's pale winding road with yellow dashes, on a bank of stone over the water. */
function lane(route: Route) {
  const { path, halfWidth } = route.home.place.lane,
    group = new T.Group(),
    rand = dice(7);
  group.name = "lane";
  // Round the bends a little, or the slabs would break there.
  const curve = new T.CatmullRomCurve3(
      path.map((p) => new T.Vector3(p.x, 0, p.z)),
      false,
      "chordal",
    ),
    count = Math.round(curve.getLength() / 0.62),
    points = curve.getSpacedPoints(count),
    side = (i: number) => {
      const a = points[Math.max(0, i - 1)],
        b = points[Math.min(count, i + 1)],
        d = Math.hypot(b.x - a.x, b.z - a.z);
      return { x: (b.x - a.x) / d, z: (b.z - a.z) / d };
    };
  const height = (p: { x: number; z: number }) => route.height(p);
  const wide = halfWidth + 0.55,
    bump = points.map(() => [rand() * 0.22, rand() * 0.22]);
  // One ring runs down one side and back up the other side.
  const ring = (w: number, y: number) => ({
    y,
    at: (i: number) => {
      const back = i > count,
        n = back ? 2 * count + 1 - i : i,
        t = side(n),
        r = (w + bump[n][+back]) * (back ? -1 : 1);
      return { x: points[n].x - t.z * r, y: points[n].z + t.x * r };
    },
  });
  const top = ring(wide, -0.035),
    bank = new T.Mesh(
      rock(
        [ring(0, -0.035), top, ring(wide - 0.05, -0.5), ring(wide - 0.3, -1.5), ring(wide - 0.45, -3.1)],
        2 * count + 2,
        true,
        [0xb98a5c, 0x8fae4e, 0x8d6d62, 0x6b5f74],
      ),
      stoneMaterial(),
    );
  bank.receiveShadow = true;
  const slabs: Parameters<typeof boxes>[1][number][] = [];
  points.slice(0, -1).forEach((p, i) => {
    const t = side(i),
      turn = Math.atan2(t.x, t.z),
      y = height(p),
      x = p.x + (points[i + 1].x - p.x) / 2,
      z = p.z + (points[i + 1].z - p.z) / 2,
      // Two slabs side by side, and the gap wanders.
      cut = (rand() - 0.5) * 0.9;
    // The yard has its own piece of road up to here.
    const l = route.home.toLocal({ x, z });
    if (l.z < YARD_ROAD && Math.abs(l.x) < 3) return;
    for (const s of [-1, 1]) {
      const w = halfWidth + s * cut - 0.03,
        off = s * (cut * s + w / 2 + 0.03);
      slabs.push({
        x: x - t.z * -off,
        y: y - 0.03,
        z: z + t.x * -off,
        turn: turn + (rand() - 0.5) * 0.03,
        size: [w, 0.09, 0.56],
        color: [0xb5aa9c, 0xa3998f, 0xc2b7a6][Math.floor(rand() * 3)],
      });
      if (i % 2)
        slabs.push({
          x: x - t.z * s * (halfWidth + 0.14),
          y: y - 0.01,
          z: z + t.x * s * (halfWidth + 0.14),
          turn: turn + (rand() - 0.5) * 0.2,
          size: [0.2, 0.2, 0.7 + rand() * 0.4],
          color: rand() < 0.5 ? 0x5e5058 : 0x6d5f64,
        });
    }
    if (i % 3 === 1)
      slabs.push({ x, y: y + 0.0, z, turn, size: [0.13, 0.045, 0.5], color: 0xffc93c });
  });
  // Stepping stones over the grass, to the painted path of the meadow.
  for (let i = 0; i < 9; i++) {
    const u = i / 8,
      x = path[0].x - 0.6 - u * 7.6,
      z = path[0].z - 0.55 * u + (i % 2 ? 0.2 : -0.2);
    slabs.push({
      x,
      y: 0.005,
      z,
      turn: rand() * 0.7 - 0.35,
      size: [0.72 + rand() * 0.25, 0.06, 0.6 + rand() * 0.2],
      color: i % 2 ? 0xcdbfa4 : 0xbdb097,
    });
  }
  const posts: typeof slabs = [],
    lights: typeof slabs = [];
  [0.1, 0.36, 0.62, 0.88].forEach((u, i) => {
    const n = Math.round(u * count),
      p = points[n],
      t = side(n),
      s = i % 2 ? 1 : -1,
      x = p.x - t.z * s * (halfWidth + 0.36),
      z = p.z + t.x * s * (halfWidth + 0.36),
      y = height(p);
    posts.push({ x, y: y + 0.6, z, turn: 0.2, size: [0.14, 1.3, 0.14], color: 0x4b3340 });
    posts.push({ x, y: y + 1.58, z, turn: 0.2, size: [0.36, 0.08, 0.36], color: 0x4b3340 });
    lights.push({ x, y: y + 1.4, z, turn: 0.2, size: [0.25, 0.3, 0.25], color: 0xffcf6a });
  });
  const flat = () => new T.MeshLambertMaterial({ flatShading: true });
  const wood = boxes("lane-posts", posts, flat());
  wood.castShadow = true;
  group.add(
    bank,
    boxes("lane-road", slabs, flat()),
    wood,
    boxes("lane-lamps", lights, new T.MeshBasicMaterial()),
  );
  return { group, box: new T.Box3().setFromObject(group) };
}

/** The night sky with the crescent of Logan's map. It hides all that is behind it. */
function nightSky(reducedMotion: boolean) {
  const root = new T.Group(),
    dome = new T.SphereGeometry(110, 32, 20),
    at = dome.attributes.position,
    colors = new Float32Array(at.count * 3),
    low = new T.Color(0x182155),
    high = new T.Color(0x070b26),
    c = new T.Color(),
    rand = dice(12);
  for (let i = 0; i < at.count; i++)
    c.lerpColors(low, high, T.MathUtils.smoothstep(at.getY(i) / 110, 0, 0.4)).toArray(colors, i * 3);
  dome.setAttribute("color", new T.BufferAttribute(colors, 3));
  const sky = (g: T.BufferGeometry, order: number, options: T.MeshBasicMaterialParameters) => {
    const m = new T.Mesh(
      g,
      new T.MeshBasicMaterial({ fog: false, depthTest: false, depthWrite: false, ...options }),
    );
    m.renderOrder = order;
    m.frustumCulled = false;
    root.add(m);
    return m;
  };
  // Stars are small squares that look at the middle. One geometry, one draw call.
  const star: number[] = [],
    p = new T.Vector3(),
    x = new T.Vector3(),
    y = new T.Vector3(),
    up = new T.Vector3(0, 1, 0);
  for (let i = 0; i < 260; i++) {
    const a = rand() * Math.PI * 2,
      h = 0.03 + rand() ** 1.6 * 0.9,
      size = 0.16 + rand() * 0.26;
    p.set(Math.cos(a) * Math.sqrt(1 - h * h), h, Math.sin(a) * Math.sqrt(1 - h * h));
    x.crossVectors(up, p).normalize().multiplyScalar(size);
    y.crossVectors(p, x).normalize().multiplyScalar(size);
    p.multiplyScalar(104);
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]])
      star.push(p.x + x.x * u + y.x * v, p.y + x.y * u + y.y * v, p.z + x.z * u + y.z * v);
  }
  const stars = new T.BufferGeometry();
  stars.setAttribute("position", new T.Float32BufferAttribute(star, 3));
  const shape = new T.Shape();
  shape.absarc(0, 0, 3.4, 0.9, 5.4, false);
  shape.absarc(1.9, 0.2, 2.9, 4.75, 1.5, true);
  const moon = new T.ShapeGeometry(shape, 12);
  const meshes = [
    sky(dome, -30, { vertexColors: true, side: T.BackSide }),
    sky(stars, -29, { color: 0xcfd8ff, side: T.DoubleSide }),
    sky(moon, -28, { color: 0xffd27a, side: T.DoubleSide }),
  ];
  // Low over the sea on the right, where the low camera still sees it beside the roof.
  meshes[2].position.set(43, 5.6, -88);
  meshes[2].scale.setScalar(1.15);
  meshes[2].lookAt(0, 4, 0);
  // Moonlight on small waves. They stand still with reduced motion.
  const waves = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ color: 0x5c74c8, depthWrite: false }),
    240,
  );
  waves.renderOrder = -26;
  waves.frustumCulled = false;
  const spots = Array.from({ length: waves.count }, () => {
    const a = rand() * Math.PI * 2,
      r = 11 + 46 * rand();
    return { x: Math.cos(a) * r, z: Math.sin(a) * r, long: 0.5 + rand() * 1.5, turn: rand() * 6 };
  });
  const o = new T.Object3D();
  function sample(tick: number) {
    const t = reducedMotion ? 0 : tick / 60;
    spots.forEach((w, i) => {
      const beat = 0.5 + 0.5 * Math.sin(t * 0.9 + w.turn);
      o.position.set(w.x + 0.4 * Math.sin(t * 0.3 + w.turn), SEA + 0.02, w.z);
      o.scale.set(w.long * (0.3 + 0.7 * beat), 1, 0.09);
      o.updateMatrix();
      waves.setMatrixAt(i, o.matrix);
    });
    waves.instanceMatrix.needsUpdate = true;
  }
  sample(0);
  return { root, meshes, waves, sample };
}

/** The files of the hut. It starts with the files of the meadow, so the two load side by side. */
export const loadHut = (reducedMotion: boolean) =>
  // "low" would halve the moths. They cost almost nothing, so "low" only loses the shadow of the yard.
  createHut(T, GLTFLoader, { moths: MOTHS, reducedMotion, detail: "high" });

export function homeView(
  heroScene: T.Scene,
  route: Route,
  kit: Awaited<ReturnType<typeof loadHut>>,
  options: { detail: "full" | "low"; reducedMotion: boolean },
) {
  const { reducedMotion } = options,
    { home } = route,
    { position, yaw } = home.place;
  const scene = new T.Scene();
  scene.fog = new T.FogExp2(0, 0);
  const root = new T.Group();
  root.position.set(position.x, position.y, position.z);
  root.rotation.y = yaw;
  root.add(kit.root);
  if (options.detail === "low") kit.root.getObjectByName("yard")!.castShadow = false;

  const moon = new T.DirectionalLight(0xffffff, 1),
    ambient = new T.HemisphereLight(0xffffff, 0xffffff, 1);
  moon.position.set(-7, 13, 6);
  moon.target.position.set(0, 0, -3);
  moon.castShadow = true;
  moon.shadow.mapSize.setScalar(1024);
  moon.shadow.normalBias = 0.04;
  Object.assign(moon.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 0.1, far: 45 });
  // The house stands still. Its shadow is drawn again only when the door or the roof moves.
  moon.shadow.autoUpdate = false;
  root.add(moon.target);
  // lightsOf looks for lights beside each other, as the other kits have them.
  const sunny = new T.Group();
  sunny.position.copy(root.position);
  sunny.rotation.copy(root.rotation);
  sunny.add(moon, ambient);
  const lights = lightsOf(sunny);

  // The island under the yard follows the edge of the yard of the kit.
  const EDGES = 30,
    reach = new Array<number>(EDGES).fill(0),
    ground = (kit.root.getObjectByName("yard") as T.Mesh).geometry.attributes.position;
  for (let i = 0; i < ground.count; i++) {
    const x = ground.getX(i) - layout.yard.x,
      z = ground.getZ(i) - layout.yard.z,
      n = Math.round((Math.atan2(z, x) / (2 * Math.PI) + 1) * EDGES) % EDGES;
    if (ground.getY(i) < 0.1) reach[n] = Math.max(reach[n], Math.hypot(x, z));
  }
  const edge = (y: number, less: number) => ({
      y,
      at: (i: number) => {
        const a = (i / EDGES) * 2 * Math.PI,
          r = (reach[i] || layout.yard.radius) - less * (0.7 + 0.6 * ((i * 0.618) % 1));
        return { x: layout.yard.x + Math.cos(a) * r, y: layout.yard.z + Math.sin(a) * r };
      },
    }),
    island = new T.Mesh(
      rock(
        [edge(-0.03, 0.05), edge(-0.55, 0.1), edge(-1.5, 0.7), edge(-3.2, 1.3)],
        EDGES,
        true,
        [0x7d5638, 0x7a5a55, 0x574c66],
      ),
      stoneMaterial(),
    );
  root.add(island);

  const sky = nightSky(reducedMotion),
    sea = new T.Mesh(
      new T.CircleGeometry(100, 40).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ color: 0x0d1742, depthWrite: false }),
    );
  sea.position.y = SEA;
  sea.renderOrder = -27;
  sky.waves.position.set(home.middle.x, 0, home.middle.z);
  // The sky fades, and a thing that fades is drawn after the solid ones. So it has its own round.
  const behind = new T.Scene();
  behind.fog = scene.fog;
  behind.add(sky.root, sea, sky.waves);
  scene.add(sunny, root);

  /** Everything that goes away with the hut when the heroes are far. */
  const solid = new Set<T.Material>();
  function collect() {
    root.traverse((n) => {
      if (!(n instanceof T.Mesh)) return;
      for (const m of [n.material].flat() as T.Material[]) {
        m.forceSinglePass = true;
        solid.add(m);
      }
    });
  }
  collect();
  // The kit keeps a note in the alpha of each corner. A hut that has faded would
  // write it to the canvas, and the page would shine through the picture.
  for (const name of ["shell", "shell-light"]) {
    const m = (kit.root.getObjectByName(name) as T.Mesh).material as T.Material,
      patch = m.onBeforeCompile;
    m.onBeforeCompile = (shader, renderer) => {
      patch.call(m, shader, renderer);
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        "#include <opaque_fragment>\ngl_FragColor.a = 1.;",
      );
    };
  }

  // The heroes are drawn later, with the lights of the meadow. These two stand
  // where the lamps of the hut are, and only the heroes can see them.
  const lamps = kit.lights.map((l) => {
    const lamp = new T.PointLight(l.color, l.intensity, l.distance, l.decay);
    lamp.position.copy(l.position);
    lamp.layers.set(1);
    return lamp;
  });
  const beside = new T.Group();
  beside.position.copy(root.position);
  beside.rotation.copy(root.rotation);
  beside.add(...lamps);
  // The first two moths may sit on a hero. They are drawn again with the heroes,
  // or the head would hide them.
  const swarm = kit.moths.mesh.geometry as T.InstancedBufferGeometry,
    two = swarm.clone();
  two.instanceCount = 2;
  const riders = new T.Mesh(two, kit.moths.mesh.material);
  riders.frustumCulled = false;
  riders.layers.set(1);
  riders.visible = false;
  beside.add(riders);
  heroScene.add(beside);

  const way = lane(route);
  heroScene.add(way.group);
  // Scenery of the meadow that stands where home is. The drills get it back.
  const cleared: { mesh: T.InstancedMesh; index: number; matrix: T.Matrix4 }[] = [];
  {
    const [a, b] = home.place.lane.path,
      long = Math.hypot(b.x - a.x, b.z - a.z),
      ux = (b.x - a.x) / long,
      uz = (b.z - a.z) / long,
      m = new T.Matrix4(),
      p = new T.Vector3(),
      // Far trees that would stand in the yard, or between it and the camera.
      near = home.toWorld({ x: 0, z: 6 });
    heroScene.traverse((mesh) => {
      if (!(mesh instanceof T.InstancedMesh)) return;
      const horizon = /^(far-|canopy-)/.test(mesh.name);
      if (!horizon && !/^(grass|flower|fern|shrub|mushrooms|rock-slabs|boulder|reeds)/.test(mesh.name))
        return;
      const wide = /^(shrub|rock-|boulder)/.test(mesh.name) ? 2.5 : 1.5;
      for (let index = 0; index < mesh.count; index++) {
        mesh.getMatrixAt(index, m);
        p.setFromMatrixPosition(m);
        const u = (p.x - a.x) * ux + (p.z - a.z) * uz,
          v = Math.abs((p.z - a.z) * ux - (p.x - a.x) * uz);
        const inWay = horizon
          ? Math.hypot(p.x - near.x, p.z - near.z) < 28
          : u > -0.7 && u < 4 && v < wide;
        if (inWay) cleared.push({ mesh, index, matrix: m.clone() });
      }
    });
  }
  const gone = new T.Matrix4().makeScale(0, 0, 0);
  let open = false,
    nubby: Nubby | null = null,
    still = MOVES,
    off = Infinity,
    drawn = false;
  function show(on: boolean) {
    if (on === open) return;
    open = way.group.visible = on;
    for (const c of cleared) {
      c.mesh.setMatrixAt(c.index, on ? gone : c.matrix);
      c.mesh.instanceMatrix.needsUpdate = true;
    }
  }
  way.group.visible = false;

  function crowd() {
    const small = innerWidth < innerHeight || Math.min(innerWidth, innerHeight) < 480;
    kit.moths.count = small ? FEW_MOTHS : MOTHS;
  }
  crowd();
  window.addEventListener("resize", crowd);
  const seen = new T.Frustum(),
    clip = new T.Matrix4();

  return {
    /** Nubby sits in his basket. He comes after the first picture. */
    async loadNubby(renderer: T.WebGLRenderer, camera: T.Camera) {
      const { createNubby } = await import("../../../assets/models/nubby/nubby.js");
      const made = await createNubby(T, GLTFLoader, { coins: 1, reducedMotion });
      made.place(0, { ...layout.nubby[0], y: BASKET_HEIGHT });
      made.play(0, "Sit", { tick: 0 });
      made.root.visible = false;
      root.add(made.root);
      collect();
      await renderer.compileAsync(made.root, camera, scene);
      nubby = made;
    },
    reset() {
      kit.clear();
      riders.visible = false;
      off = Infinity;
      still = MOVES;
    },
    step(tick: number, changes: readonly HomeChange[]) {
      for (const c of changes) {
        if (c.type === "door") kit.door(c.open ? "open" : "closed", { tick });
        else if (c.type === "roof") {
          const done = kit.show(c.off ? "inside" : "outside", { tick });
          off = c.off ? done : Infinity;
        } else if (c.type === "warm") kit.heal(c.hero, { tick, at: c.at });
        // The kit has no call to stop the light, so it gets one that is over.
        else if (c.type === "cold") kit.heal(c.hero, { tick: -1e6 });
        if (c.type === "door" || c.type === "roof") still = 0;
      }
      still++;
      riders.visible = tick >= off;
    },
    /**
     * Draws the hut under the meadow. home: how much of the picture is the night
     * of the hut. started: something is on the screen already.
     */
    draw(
      renderer: T.WebGLRenderer,
      camera: T.PerspectiveCamera,
      heroes: T.Vector3[],
      tick: number,
      mood: Readonly<Mood>,
      { on, night, started }: { on: boolean; night: number; started: boolean },
    ) {
      show(on);
      const part = on ? home.seen(heroes) : 0;
      drawn = part > 0;
      lamps.forEach((l, i) => (l.intensity = drawn ? kit.lights[i].intensity : 0.001));
      if (!on || (!drawn && !night)) return { started, lane: false };
      camera.updateMatrixWorld();
      seen.setFromProjectionMatrix(
        clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      );
      sky.root.position.set(camera.position.x, 0, camera.position.z);
      for (const m of [...sky.meshes, sky.waves, sea]) fade(m, night);
      if (night) sky.sample(tick);
      root.visible = drawn;
      if (drawn) {
        for (const m of solid) thin(m, part);
        const at = heroes.map((p) => {
          const zone = home.zone(p);
          // No moth follows a hero out of the yard.
          return zone && { x: p.x, y: p.y, z: p.z, ride: zone !== "lane" };
        });
        kit.view(camera, at);
        kit.sample(tick);
        if (nubby) {
          nubby.root.visible = kit.root.getObjectByName("inside")!.visible;
          nubby.view(camera);
          nubby.sample(tick);
        }
      }
      moon.shadow.needsUpdate = still <= MOVES;
      lights.sun.color.copy(mood.sun);
      lights.sun.intensity = mood.sunPower;
      lights.ambient.color.copy(mood.sky);
      lights.ambient.groundColor.copy(mood.ground);
      lights.ambient.intensity = mood.ambient;
      const fog = scene.fog as T.FogExp2;
      fog.color.copy(mood.horizon);
      fog.density = mood.density;
      renderer.autoClear = !started;
      behind.background = started ? null : mood.horizon;
      renderer.render(behind, camera);
      renderer.autoClear = false;
      if (drawn) renderer.render(scene, camera);
      return { started: true, lane: seen.intersectsBox(way.box) };
    },
    debug: () => ({ ...kit.read(), drawn, moths: drawn ? kit.moths.shown : 0, nubby: !!nubby }),
    dispose() {
      window.removeEventListener("resize", crowd);
      kit.dispose();
      nubby?.dispose();
    },
  };
}
export type HomeView = ReturnType<typeof homeView>;

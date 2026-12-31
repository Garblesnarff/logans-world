/**
 * Draws the blue entrance beside the meadow and turns day into night.
 *
 * The entrance kit draws its fog, moon and stair shade in its own space, so it
 * keeps its own scene. A second camera with the same picture and the opposite
 * placement draws it. Both scenes then share one depth buffer, and the place
 * can move or turn without a change to the kit.
 */
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Gate } from "../../../assets/environments/blue-entrance/blue-entrance";
import { WALK } from "../../../assets/environments/blue-entrance/gate.js";
import { layout } from "./roomFloor";
import type { Route } from "./route";

type Kit = Awaited<
  ReturnType<
    typeof import("../../../assets/environments/blue-entrance/blue-entrance.js").createBlueEntrance
  >
>;
export interface Mood {
  horizon: T.Color;
  density: number;
  sun: T.Color;
  sunPower: number;
  sky: T.Color;
  ground: T.Color;
  ambient: number;
}
export const mood = (
  horizon: number,
  density: number,
  sun: number,
  sunPower: number,
  sky: number,
  ground: number,
  ambient: number,
): Mood => ({
  horizon: new T.Color(horizon),
  density,
  sun: new T.Color(sun),
  sunPower,
  sky: new T.Color(sky),
  ground: new T.Color(ground),
  ambient,
});
const DUSK = mood(0xc98f8f, 0.0145, 0xffb27a, 1.9, 0xc9b4ee, 0x6a5590, 1.35);
const NIGHT = mood(0x1d3468, 0.0125, 0xbcd0ff, 2, 0x9db8ff, 0x34407c, 1.4);
/** At the hut: a deep blue night, and enough moon to see the whole yard. */
const HOME = mood(0x182155, 0.0105, 0x9db4ff, 1.5, 0x7f8fe0, 0x4a3350, 1.15);
/** The heroes in the first room: less moon, and a little warmth from the snail lamps. */
const ROOM = mood(0x050a1c, 0.0125, 0xc6ccff, 1.45, 0x9fb0ff, 0x5a4a78, 1.3);

function blend(out: Mood, a: Mood, b: Mood, t: number) {
  out.horizon.lerpColors(a.horizon, b.horizon, t);
  out.sun.lerpColors(a.sun, b.sun, t);
  out.sky.lerpColors(a.sky, b.sky, t);
  out.ground.lerpColors(a.ground, b.ground, t);
  out.density = T.MathUtils.lerp(a.density, b.density, t);
  out.sunPower = T.MathUtils.lerp(a.sunPower, b.sunPower, t);
  out.ambient = T.MathUtils.lerp(a.ambient, b.ambient, t);
}
export const lightsOf = (root: T.Object3D) => ({
  sun: root.children.find((n) => n instanceof T.DirectionalLight) as T.DirectionalLight,
  ambient: root.children.find((n) => n instanceof T.HemisphereLight) as T.HemisphereLight,
});
/** Fades a material by constant alpha. No shader changes, so nothing recompiles. */
export function fade(mesh: T.Object3D | undefined, alpha: number) {
  if (!(mesh instanceof T.Mesh)) return;
  mesh.visible = alpha > 0;
  thin(mesh.material as T.Material, alpha);
}
export function thin(m: T.Material, alpha: number) {
  const part = alpha < 1;
  m.transparent = part;
  m.blending = part ? T.CustomBlending : T.NormalBlending;
  m.blendSrc = T.ConstantAlphaFactor;
  m.blendDst = T.OneMinusConstantAlphaFactor;
  m.blendAlpha = alpha;
}

export function routeView(
  renderer: T.WebGLRenderer,
  meadow: T.Scene,
  meadowRoot: T.Group,
  route: Route,
  options: { detail: "full" | "low"; reducedMotion: boolean },
) {
  const { position, yaw } = route.place;
  const placed = new T.Matrix4()
    .makeRotationY(yaw)
    .setPosition(position.x, position.y, position.z);
  const inverse = placed.clone().invert();
  const scene = new T.Scene();
  const lens = new T.PerspectiveCamera();
  const seen = new T.Frustum(),
    clip = new T.Matrix4(),
    back = new T.Matrix4(),
    size = new T.Vector3();
  const meadowBox = new T.Box3(new T.Vector3(-11, -4, -14), new T.Vector3(11, 8, 8));
  const day = lightsOf(meadowRoot);
  const dayFog = meadow.fog as T.FogExp2,
    dayHorizon = meadow.background as T.Color;
  const DAY: Mood = {
    horizon: dayHorizon.clone(),
    density: dayFog.density,
    sun: day.sun.color.clone(),
    sunPower: day.sun.intensity,
    sky: day.ambient.color.clone(),
    ground: day.ambient.groundColor.clone(),
    ambient: day.ambient.intensity,
  };
  const now: Mood = mood(0, 0, 0, 0, 0, 0, 0);
  const indoors: Mood = mood(0, 0, 0, 0, 0, 0, 0);
  const fullNight: Mood = mood(0, 0, 0, 0, 0, 0, 0);
  const daySky = meadowRoot.getObjectByName("sky") as T.Mesh;
  const water = meadowRoot.getObjectByName("water");
  const far = meadowRoot.children.filter((n) =>
    /^(far-|canopy-)/.test(n.name),
  );
  let kit: Kit | null = null,
    shown = false;
  let moodApplied = 0; // read-only picture state for the debug frame (#112)
  let nightSky: T.Object3D | undefined, mist: T.Object3D | undefined;
  let sunken: T.Object3D[] = []; // under the water by day
  let night: ReturnType<typeof lightsOf> | null = null;
  let rail: T.Object3D[] = []; // closes the landing while there is no room
  // What is left of the entrance when the room is there: gate, stairs and lamps.
  const stairsBox = new T.Box3(
    new T.Vector3(-8, -12, layout.join.position[2]),
    new T.Vector3(8, 9, 14),
  );

  // Meadow scenery that stands where the road or the entrance now stands.
  // The drills show the meadow alone, so the scenery comes back for them.
  const cleared: { mesh: T.InstancedMesh; index: number; matrix: T.Matrix4 }[] = [];
  function findCleared() {
    const m = new T.Matrix4(),
      p = new T.Vector3();
    for (const mesh of meadowRoot.children) {
      if (!(mesh instanceof T.InstancedMesh)) continue;
      const horizon = far.includes(mesh);
      if (!horizon && !/^(grass|flower|fern|shrub|root-|mushrooms|rock-slabs)/.test(mesh.name)) continue;
      for (let index = 0; index < mesh.count; index++) {
        mesh.getMatrixAt(index, m);
        p.setFromMatrixPosition(m);
        const l = route.toLocal(p);
        const dx = p.x - route.start.x,
          dz = p.z - route.start.z,
          ux = (route.end.x - route.start.x) / route.length,
          uz = (route.end.z - route.start.z) / route.length;
        const along = dx * ux + dz * uz,
          side = Math.abs(dz * ux - dx * uz);
        const wide = /^(root-|shrub|rock-)/.test(mesh.name) ? 2.6 : 1.7;
        const hit = horizon
          ? Math.abs(l.x) < 20 && l.z < 16 && l.z > -55
          : along > -0.25 && along < route.length && side < wide;
        if (hit) cleared.push({ mesh, index, matrix: m.clone() });
      }
    }
  }
  const gone = new T.Matrix4().makeScale(0, 0, 0);
  function show(on: boolean) {
    if (on === shown) return;
    shown = on;
    for (const c of cleared) {
      c.mesh.setMatrixAt(c.index, on ? gone : c.matrix);
      c.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** Copies of one kit piece, with the kit's own shape and material. */
  function copies(name: string, at: T.Matrix4[]) {
    const source = (kit!.root as T.Group).getObjectByName(name) as T.Mesh;
    const mesh = new T.InstancedMesh(source.geometry, source.material, at.length);
    at.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.receiveShadow = true;
    mesh.name = "route-" + name;
    (kit!.root as T.Group).add(mesh);
    return mesh;
  }
  const put = (x: number, y: number, z: number, turn: number, scale = 1) =>
    new T.Matrix4()
      .makeRotationY(turn)
      .scale(size.setScalar(scale))
      .setPosition(x, y, z);
  /** The pale road reaches the meadow on the same slabs that the kit uses on its stairs. */
  function road() {
    const a = route.toLocal(route.start),
      b = route.place.join.to;
    const dx = b.x - a.x,
      dz = b.z - a.z,
      n = Math.hypot(dx, dz),
      turn = Math.atan2(dx, dz);
    const from = route.height(route.start) - position.y;
    // Past the terrace edge at 13.2 the painted road carries on by itself.
    const count = Math.ceil((n - 1.7) / 0.7);
    const slabs: T.Matrix4[][] = [[], []],
      kerbs: T.Matrix4[] = [];
    for (let i = 0; i < count; i++) {
      const u = ((i + 0.5) * 0.7) / n,
        x = a.x + dx * u,
        z = a.z + dz * u,
        y = from * (1 - u);
      slabs[i % 2].push(put(x, y, z, turn));
      if (i % 2 === 0)
        for (const side of [-1.62, 1.62])
          kerbs.push(
            put(x + (side * dz) / n, y, z - (side * dx) / n, turn + Math.PI / 2, 1.1),
          );
    }
    copies("deck-a", slabs[0]);
    copies("deck-b", slabs[1]);
    copies("kerb-long", kerbs);
  }
  /** A low stone rail with lamps closes the landing. The well stays in view behind it. */
  function stop() {
    const z = WALK.north - 0.5,
      y = WALK.low;
    const stones = Array.from({ length: 9 }, (_, i) => (i - 4) * 0.68);
    rail = [
      copies("kerb-long", [
        ...stones.map((x) => put(x, y + 0.08, z, 0, 0.95)),
        ...stones.slice(1).map((x) => put(x - 0.34, y + 0.36, z, 0, 0.95)),
      ]),
      copies("fern-bud", [-2.05, -0.68, 0.68, 2.05].map((x) => put(x, y + 0.74, z, 0, 1.3))),
    ];
  }

  async function load() {
    const { createBlueEntrance } = await import(
      "../../../assets/environments/blue-entrance/blue-entrance.js"
    );
    kit = await createBlueEntrance(T, GLTFLoader, options);
    kit.mount(scene);
    const root = kit.root as T.Group;
    night = lightsOf(root);
    nightSky = root.getObjectByName("sky");
    mist = root.getObjectByName("mist");
    sunken = root.children.filter((n) => /^(well-|under-|drift-)/.test(n.name));
    road();
    stop();
    findCleared();
    lens.position.set(0, 6, 16);
    lens.updateMatrixWorld();
    await renderer.compileAsync(scene, lens);
  }

  /**
   * k: 0 is day and 1 is night. room: 1 when the heroes stand in the room.
   * home: 1 when it is the night of the hut, 0 when it is the night of the stairs.
   */
  function setMood(k: number, room = 0, home = 0) {
    moodApplied = k;
    blend(fullNight, NIGHT, HOME, home);
    if (k < 0.5) blend(now, DAY, DUSK, k * 2);
    else blend(now, DUSK, fullNight, k * 2 - 1);
    dayHorizon.copy(now.horizon);
    dayFog.color.copy(now.horizon);
    dayFog.density = now.density;
    // The lights of the meadow also light the heroes, wherever they are.
    blend(indoors, now, ROOM, room);
    for (const lights of [day, night]) {
      if (!lights) continue; // the entrance loads after the first picture
      const { sun, ambient } = lights,
        mine = lights === day ? indoors : now;
      sun.color.copy(mine.sun);
      // At full night the kit dims its own moonlight on the way down.
      if (lights === day || k < 1) sun.intensity = mine.sunPower;
      ambient.color.copy(mine.sky);
      ambient.groundColor.copy(mine.ground);
      ambient.intensity = mine.ambient;
    }
    // At full night the kit also sets its own fog.
    if (night && k < 1) {
      (scene.background as T.Color).copy(now.horizon);
      (scene.fog as T.FogExp2).color.copy(now.horizon);
      (scene.fog as T.FogExp2).density = now.density;
    }
    (daySky.material as T.MeshBasicMaterial).color
      .setHex(0xffffff)
      .lerp(DUSK.sun, Math.min(1, k * 2));
    const left = 1 - k;
    fade(daySky, left);
    fade(water, left);
    far.forEach((m) => fade(m, left));
    // The dark of the room covers the sky and the mist of the entrance.
    fade(nightSky, k > 0 ? 1 - room : 0);
    fade(mist, k > 0 ? 1 - room : 0);
    for (const n of sunken) n.visible = k > 0;
  }
  const local = (p: T.Vector3) => p.clone().applyMatrix4(inverse);

  return {
    load,
    /** The camera in the space of the entrance. The room is drawn with it too. */
    lens,
    local,
    /** The light of this moment. The hut uses it too. */
    mood: now as Readonly<Mood>,
    /** Takes away the rail and all that stands where the room is. */
    openRoom(clear: (three: typeof T, root: object) => void) {
      clear(T, kit!.root);
      rail.forEach((m) => (m.visible = false));
      sunken = sunken.filter((n) => !layout.join.drops.meshes.includes(n.name));
    },
    get loaded() {
      return kit !== null;
    },
    /**
     * Draws the entrance under the meadow. Returns whether the picture has
     * started, and whether the meadow itself still needs to be drawn.
     * home: how much of the night is the night of the hut. Its own sky then
     * covers the entrance, so at 1 the entrance is not drawn.
     * cut: what is nearer than this to the camera, in metres, is not drawn.
     */
    draw(
      camera: T.PerspectiveCamera,
      heroes: T.Vector3[],
      gate: Gate,
      active: boolean,
      dark: number,
      seconds: number,
      room = { near: 0, all: false },
      home = 0,
      cut = 0,
    ) {
      show(active && !!kit);
      const k = Math.max(dark, home),
        away = home * (1 - dark);
      camera.updateMatrixWorld();
      const meadowSeen = () => {
        seen.setFromProjectionMatrix(
          clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
        );
        return k < 1 || seen.intersectsBox(meadowBox);
      };
      if (!kit || !active || away === 1) {
        setMood(k, 0, away);
        return { started: false, stairs: false, meadow: meadowSeen(), shown, mood: moodApplied };
      }
      lens.projectionMatrix.copy(camera.projectionMatrix);
      if (cut > camera.near) {
        // The room is drawn with this lens too, so their depths still agree.
        const { elements } = lens.projectionMatrix,
          { far } = camera;
        elements[10] = (far + cut) / (cut - far);
        elements[14] = (2 * far * cut) / (cut - far);
      }
      lens.projectionMatrixInverse.copy(lens.projectionMatrix).invert();
      lens.matrixWorld.multiplyMatrices(inverse, camera.matrixWorld);
      lens.matrixWorld.decompose(lens.position, lens.quaternion, size);
      // The dark of the room hides everything of the entrance but the stairs.
      seen.setFromProjectionMatrix(
        clip.multiplyMatrices(
          lens.projectionMatrix,
          back.copy(lens.matrixWorld).invert(),
        ),
      );
      const stairs = !room.all || seen.intersectsBox(stairsBox);
      if (stairs) {
        kit.apply(gate.pose, seconds);
        kit.view(lens, heroes.map(local));
      }
      setMood(k, room.near, away); // over the light and the fog that view() sets
      if (stairs) renderer.render(scene, lens);
      else renderer.clear();
      return {
        started: true,
        stairs,
        shown,
        mood: moodApplied,
        meadow: !room.all && meadowSeen(),
      };
    },
    /** The light on the heroes in a place that is not on the route. draw() gives the old light back. */
    away(m: Readonly<Mood>) {
      day.sun.color.copy(m.sun);
      day.sun.intensity = m.sunPower;
      day.ambient.color.copy(m.sky);
      day.ambient.groundColor.copy(m.ground);
      day.ambient.intensity = m.ambient;
      dayHorizon.copy(m.horizon);
      dayFog.color.copy(m.horizon);
      dayFog.density = m.density;
    },
    dispose: () => kit?.dispose(),
  };
}

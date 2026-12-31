// A repeatable stage: the room, both real heroes, real editable cubes and the camera solver of the game. It reads game code and never changes it.
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { stepMovement } from "@logans-world/simulation";
import movement from "../../../../packages/content/data/movement.json";
import { solveCamera } from "../../../../apps/web/src/camera/index.ts";
import { bindMotion } from "../../../../apps/web/src/motion.ts";
import { Stone } from "../../../../apps/web/voxel/field.js";
import { surface } from "../../../../apps/web/voxel/surface.js";
import * as R from "../first-room.js";
export { T, GLTFLoader, R };

const heroFiles = [1, 2].map((n) => new URL(`../../../models/adventurers/player-${n}.glb`, import.meta.url).href);

export async function createStage(renderer, options = {}) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene(), room = options.empty ? null : await R.createFirstRoom(T, GLTFLoader, options), extra = [];
  if (room) scene.add(room.root, room.cover);
  else { const l = new T.HemisphereLight(0xffffff, 0x444466, 2); l.layers.enable(1); scene.add(l); }
  const actors = (await Promise.all(heroFiles.map((f) => new GLTFLoader().loadAsync(f)))).map(({ scene: model, animations }, i) => {
    const g = new T.Group(), body = new T.Group();
    model.rotation.y = Math.PI; // the models look toward -Z
    body.add(model);
    const ring = new T.Mesh(new T.RingGeometry(0.42, 0.5, 28), new T.MeshBasicMaterial({ color: i ? 0xc58aff : 0xff5a28, side: T.DoubleSide }));
    const shadow = new T.Mesh(new T.CircleGeometry(0.4, 20), new T.MeshBasicMaterial({ color: 0x060c24, transparent: true, opacity: 0.45, depthWrite: false }));
    ring.position.y = 0.04; shadow.position.y = 0.035;
    ring.rotation.x = shadow.rotation.x = -Math.PI / 2;
    g.add(shadow, ring, body); scene.add(g);
    extra.push(ring, shadow);
    g.traverse((n) => n.layers.set(1));
    return { g, body, model, motion: bindMotion(model, animations, movement.walkMps, movement.dodgeTicks) };
  });
  const cubes = [];
  if (room) for (let i = 0; i < 4 + R.layout.seam.cores.length; i++) {
    const stone = new Stone(), { mesh, upload } = surface(stone);
    mesh.matrixAutoUpdate = false;
    if (i < 4) room.coreMatrix(i, mesh.matrix); else room.seamMatrix(i - 4, mesh.matrix);
    if (i > 3) mesh.material.fragmentShader = mesh.material.fragmentShader // the same cube with a skin of rock and gold grains. A proposal: only this preview does it
      .replace("vec3 base=opened", `vec3 g=floor(q/42.);float lump=fract(sin(dot(g,vec3(41.3,17.9,29.7)))*917.3),bit=fract(sin(dot(floor(q/21.),vec3(9.1,33.7,21.3)))*571.9);
 bool rich=lump>.74||bit>.95;rim=rune=false;vec3 base=opened`).replace("mix(vec3(.035,.10,.16),vec3(.1,.24,.30),grain)", "rich?mix(vec3(.82,.42,.04),vec3(1.,.78,.26),bit):mix(vec3(.20,.17,.19),vec3(.33,.29,.30),grain)").replace("vec3(.55,.95,.86)", "vec3(1.,.74,.22)");
    scene.add(mesh);
    cubes.push({ stone, mesh, upload });
  }
  const camera = new T.PerspectiveCamera(50, 16 / 9, 0.05, 160);
  let state, last, tick = 0;
  function reset(at = [{ x: -0.8, z: -1.5 }, { x: 0.8, z: -1.4 }], facing = [0, 0]) {
    state = last = { tick: 0, players: at.map((p, i) => ({ slot: i + 1, x: p.x, z: p.z, dodgeTicks: 0 })) };
    actors.forEach((a, i) => { a.body.rotation.y = Math.PI + facing[i]; a.motion.reset(); a.motion.step(0, 0, 0); });
  }
  reset();
  return {
    scene, room, actors, cubes, camera, reset,
    get tick() { return tick; }, set tick(t) { tick = t; }, get players() { return state.players; },
    /** Cube states that go with the pillars. */
    dress(i, to, at) { room.pillar(i, to, at); cubes[i].mesh.visible = to !== "collapsed"; },
    /** All portals at once: states, the leader and the marks. age: ticks since the change. */
    gates({ p = ["awake", "awake", "awake"], from = "asleep", age = null, leader = 0, marks = [] } = {}) {
      R.layout.portals.list.forEach(({ id }, i) => { room.portal(id, from); room.portal(id, p[i], { leader, ...(age === null ? {} : { tick: tick - age }) }); room.mark(id, !!marks[i]); });
    },
    step(inputs = []) {
      last = state; tick++;
      state = stepMovement(state, inputs.map((input, i) => ({ ...input, slot: i + 1, dodgePressed: !!input.dodge })));
      const states = room.read().pillars.map((p) => p.state);
      state = { ...state, players: state.players.map((p, i) => {
        const old = last.players[i], to = R.constrain(p, states), input = inputs[i];
        if (input && (input.x || input.z)) actors[i].body.rotation.y = Math.atan2(input.x, input.z);
        actors[i].motion.step(Math.hypot(to.x - old.x, to.z - old.z), old.dodgeTicks, p.dodgeTicks);
        return { ...p, ...to };
      }) };
    },
    draw(view = {}, { gray = false, depth = false } = {}) {
      const at = state.players.map((p) => ({ x: p.x, y: 0, z: p.z })), px = renderer.getSize(new T.Vector2());
      at.forEach((p, i) => { actors[i].g.position.set(p.x, 0, p.z); actors[i].g.visible = !view.gone?.[i]; });
      camera.aspect = px.x / px.y; camera.fov = view.fov ?? 50; camera.updateProjectionMatrix();
      const { eye, target } = view.eye ? { eye: new T.Vector3(...view.eye), target: new T.Vector3(...view.target) } : solveCamera({ players: view.look ? [...at, ...R.layout.portals.look.map(([x, z]) => ({ x, y: 0, z }))] : view.focus ?? at, yaw: 0, pitch: 0.35, distance: 12, ...view, aspect: camera.aspect });
      camera.position.copy(eye); camera.lookAt(target.x, target.y, target.z);
      room?.sample(tick); room?.view(camera, at);
      if (room) room.cover.visible = !view.one;
      renderer.info.autoReset = false; renderer.info.reset();
      camera.layers.set(0);
      if (view.one) camera.layers.enable(1); // one pass: heroes behind stone are hidden, for the visibility test
      renderer.render(scene, camera);
      const calls = renderer.info.render.calls, triangles = renderer.info.render.triangles;
      if (!view.one && !view.alone) {
        renderer.autoClear = false; renderer.clearDepth(); // the game draws the heroes in their own pass
        camera.layers.set(1); renderer.render(scene, camera);
        renderer.autoClear = true;
      }
      camera.layers.set(0);
      return { calls, triangles, all: renderer.info.render.calls, allTriangles: renderer.info.render.triangles };
    },
    dispose() {
      room?.dispose();
      for (const c of cubes) { c.mesh.geometry.dispose(); c.mesh.material.uniforms.pages.value.dispose(); c.mesh.material.uniforms.atlas.value.dispose(); c.mesh.material.dispose(); }
      for (const m of extra) { m.geometry.dispose(); m.material.dispose(); }
      actors.forEach((a) => a.g.traverse((n) => { n.geometry?.dispose(); n.material?.map?.dispose(); n.material?.dispose(); }));
      scene.clear();
    },
  };
}

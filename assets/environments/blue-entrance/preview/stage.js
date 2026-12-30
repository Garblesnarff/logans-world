// A repeatable stage: the real heroes, movement and camera solver of the game around the blue entrance. Reads game code, never changes it.
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { stepMovement } from "@logans-world/simulation";
import movement from "../../../../packages/content/data/movement.json";
import { solveCamera } from "../../../../apps/web/src/camera/index.ts";
import { bindMotion } from "../../../../apps/web/src/motion.ts";
import { WALK, constrain, createBlueEntrance, createGate, height, side, track } from "../blue-entrance.js";
import { START, direct } from "./show.js";
export { T, GLTFLoader, createBlueEntrance, track, height };
export * from "./show.js";

const heroFiles = [1, 2].map((n) => new URL(`../../../models/adventurers/player-${n}.glb`, import.meta.url).href);

export async function createStage(renderer, { reducedMotion = false, detail = "full", way = "down" } = {}) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene();
  const env = await createBlueEntrance(T, GLTFLoader, { reducedMotion, detail, way });
  env.mount(scene);
  const loader = new GLTFLoader();
  const extra = [];
  const actors = (await Promise.all(heroFiles.map((f) => loader.loadAsync(f)))).map(({ scene: model, animations }, i) => {
    const g = new T.Group(), body = new T.Group();
    model.rotation.y = Math.PI; // the models look toward -Z
    body.add(model);
    const ring = new T.Mesh(new T.RingGeometry(0.42, 0.5, 28), new T.MeshBasicMaterial({ color: i ? 0xc58aff : 0xff5a28, side: T.DoubleSide }));
    const shadow = new T.Mesh(new T.CircleGeometry(0.4, 20), new T.MeshBasicMaterial({ color: 0x10204a, transparent: true, opacity: 0.38, depthWrite: false }));
    ring.position.y = 0.03; shadow.position.y = 0.02;
    ring.rotation.x = shadow.rotation.x = -Math.PI / 2;
    g.add(shadow, ring, body); scene.add(g);
    extra.push(ring, shadow);
    model.traverse((n) => { if (n.isMesh) n.castShadow = true; });
    g.traverse((n) => n.layers.set(1));
    return { g, body, ring, shadow, motion: bindMotion(model, animations, movement.walkMps, movement.dodgeTicks) };
  });
  const gate = createGate({ reduced: reducedMotion });
  const camera = new T.PerspectiveCamera(50, 16 / 9, 0.05, 220);
  let state, tick, last;
  function reset(at = START) {
    state = { tick: 0, players: at.map((p, i) => ({ slot: i + 1, x: p.x, z: p.z, dodgeTicks: 0 })) };
    tick = 0; last = state;
    gate.reset();
    actors.forEach((a) => { a.body.rotation.y = Math.PI; a.motion.reset(); });
  }
  /** One 60 Hz tick. inputs are world directions. */
  function step(inputs = []) {
    last = state;
    state = stepMovement(state, inputs);
    tick++;
    state = { ...state, players: state.players.map((p, i) => {
      const old = last.players[i], to = constrain(old, p, gate.passable), input = inputs[i];
      if (input && (input.x || input.z)) actors[i].body.rotation.y = Math.atan2(input.x, input.z);
      actors[i].motion.step(Math.hypot(to.x - old.x, to.z - old.z), old.dodgeTicks, p.dodgeTicks);
      return { ...p, ...to };
    }) };
    gate.step(1 / 60, state.players);
  }
  function showStep() {
    const { inputs, event } = direct(tick, state.players);
    if (event === "wake") gate.wake();
    if (event === "close") gate.close(state.players);
    step(inputs);
  }
  function show(to) { if (to < tick || tick === 0) reset(); while (tick < to) showStep(); }
  function put(at, t, facing) { reset(at); gate.seek(t); if (facing) actors.forEach((a, i) => { a.body.rotation.y = facing[i] ?? facing[0]; }); }
  /** Scrubber: visit any moment. A hero on the bridge steps back to the nearest bank first. */
  function scrub(t) {
    gate.seek(t);
    if (!gate.passable) for (const p of state.players) if (side(p.z) === "tunnel") p.z = p.z > (WALK.mouth + WALK.far) / 2 ? WALK.mouth : WALK.far;
    last = state;
  }
  /** view is a camera request for the game's solver. blend mixes the last two ticks. */
  function draw(view, { seconds = tick / 60, blend = 1, size, gray } = {}) {
    if (size) renderer.setSize(...size, false);
    const at = state.players.map((p, i) => {
      const o = last.players[i], x = o.x + (p.x - o.x) * blend, z = o.z + (p.z - o.z) * blend, y = height(z);
      const slope = (height(z - 0.1) - height(z + 0.1)) / 0.2;
      actors[i].g.position.set(x, y, z);
      actors[i].ring.rotation.x = actors[i].shadow.rotation.x = -Math.PI / 2 + Math.atan(slope);
      return { x, y, z };
    });
    const px = renderer.getSize(new T.Vector2());
    camera.aspect = px.x / px.y; camera.updateProjectionMatrix();
    const { eye, target } = solveCamera({ players: view.focus ?? at, yaw: 0, pitch: 0.35, distance: 12, ...view, aspect: camera.aspect });
    camera.position.copy(eye); camera.lookAt(target.x, target.y, target.z);
    env.apply(gate.pose, seconds);
    env.view(camera, at);
    renderer.info.autoReset = false; renderer.info.reset();
    camera.layers.set(0);
    renderer.render(scene, camera);
    renderer.autoClear = false; renderer.clearDepth(); // the game draws the heroes in their own pass
    const { background } = scene; scene.background = null;
    camera.layers.set(1); renderer.render(scene, camera); camera.layers.set(0);
    scene.background = background; renderer.autoClear = true;
    return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
  }
  reset();
  return {
    scene, camera, env, gate, actors, reset, step, show, showStep, put, scrub, draw,
    get tick() { return tick; }, get players() { return state.players; },
    dispose() {
      env.dispose();
      for (const m of extra) { m.geometry.dispose(); m.material.dispose(); }
      actors.forEach((a) => a.g.traverse((n) => { n.geometry?.dispose(); n.material?.map?.dispose(); n.material?.dispose(); }));
      scene.clear();
    },
  };
}

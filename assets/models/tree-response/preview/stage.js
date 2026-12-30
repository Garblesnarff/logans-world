// A repeatable stage: Windfall, the real tree drill, spell, aim ring, actors and camera of the game, plus this reaction.
// It reads game code and never changes it. Shot speed, paths and the choice of outcome are preview values only.
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { casterConfig, createSession } from "@logans-world/simulation";
import { meadow } from "../../../../apps/web/src/meadow.ts";
import { treeView } from "../../../../apps/web/src/treeView.ts";
import { treeRound } from "../../../../apps/web/src/treeRound.ts";
import { solveCamera } from "../../../../apps/web/src/camera/index.ts";
import { height, tree } from "../../../../apps/web/src/arena.ts";
import { createWindfall } from "../../../environments/windfall/windfall.js";
import actorFacts from "../../adventurers/clips.json";
import { bindResponse, disposeResponse, facts, loadResponse } from "../response.js";

export { T };
const CASTER_CYCLE_TICKS = casterConfig.windupTicks + casterConfig.releaseTicks + casterConfig.recoveryTicks;
export const OUTCOMES = ["none", "miss", "glance", "hit"];
export const SPEED = 14, SHOOT = 58, LENGTH = 200, HEART = 1.75; // metres per second, tick, ticks, metres above the roots
const ROLES = { front: [0, 1], behind: [1, 0] }; // who stands on the camera side
const ring = (a, r) => ({ x: tree.x + Math.sin(a) * r, z: tree.z + Math.cos(a) * r });
const run = (t, a, b, r) => ring(a + (b - a) * Math.min(1, Math.max(0, (t - 1) / 53)), r);
const load = (path) => new GLTFLoader().loadAsync(new URL(path, import.meta.url).href);

export async function createStage(renderer, { windfall = true, reduced = false, detail = "full" } = {}) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene();
  const env = windfall ? await createWindfall(T, GLTFLoader, { caster: casterConfig, reducedMotion: reduced, detail }) : null;
  const { actors, boss, pillar } = meadow(scene, env);
  const [shotFile, one, two, treeFile, response] = await Promise.all([load("../../player-shot/shot.glb"), load("../../adventurers/player-1.glb"), load("../../adventurers/player-2.glb"), load("../../tree/tree.glb"), loadResponse(GLTFLoader)]);
  while (!boss.children.length || actors.some((a) => !a.motion)) await new Promise((r) => setTimeout(r, 15));
  for (const a of actors) a.g.traverse((n) => n.layers.set(1));
  scene.traverse((n) => { if (n.isLight) n.layers.enable(1); });

  // The game's treeView poses a ghost. The visible tree copies it, except while the reaction plays: one writer at a time.
  const ghost = new T.Group();
  ghost.add(treeFile.scene);
  ghost.userData.clips = treeFile.animations;
  const drawTree = treeView(scene, ghost);
  const joints = [...facts.clipOwns, "Aim"].map((n) => [ghost.getObjectByName(n), boss.getObjectByName(n)]);
  const reaction = bindResponse(T, boss, scene, response);

  const bodies = actors.map((a) => a.body.children[0]);
  const mixers = [one, two].map((gltf, i) => {
    const mixer = new T.AnimationMixer(bodies[i]);
    return (name, seconds) => {
      const clip = T.AnimationClip.findByName(gltf.animations, name), action = mixer.clipAction(clip);
      mixer.stopAllAction();
      action.reset().play();
      action.time = name === "Shoot" ? Math.min(seconds, clip.duration - 1e-4) : seconds % clip.duration;
      mixer.update(0);
    };
  });
  const shot = shotFile.scene, fly = new T.AnimationMixer(shot), flying = fly.clipAction(shotFile.animations[0]).play();
  shot.traverse((n) => n.layers.set(1));
  scene.add(shot);
  const camera = new T.PerspectiveCamera(50, 1, 0.05, 160), occluders = [env?.pillar ?? pillar, boss], ray = new T.Raycaster(), aim = new T.Vector3();
  const releaseTicks = [1, 2].map((s) => Math.round(actorFacts.characters["player-" + s].clips.Shoot.releaseAt * 60));

  let outcome = "hit", from = "front", tick = 0, game = null, players = null, path = null, contact = Infinity, looks = [0, 0], moving = [false, false];

  function place() {
    const [shooter, partner] = ROLES[from], at = [], turn = from === "front" ? 0 : Math.PI;
    at[shooter] = run(tick, -1.5 + turn, 0.2 + turn, 2.15);
    at[partner] = run(tick, 1.65 + turn, 3.36 + turn, 2.4);
    at.forEach((p, i) => {
      const dx = p.x - players[i].x, dz = p.z - players[i].z;
      moving[i] = tick > 0 && Math.hypot(dx, dz) > 1e-4;
      looks[i] = moving[i] ? Math.atan2(dx, dz) : Math.atan2(tree.x - p.x, tree.z - p.z);
      Object.assign(players[i], p);
    });
  }
  function actor(i) {
    const p = players[i], a = actors[i], y = height(p.z), t = tick - SHOOT, shooting = i === ROLES[from][0] && outcome !== "none" && t >= 0 && t < 30;
    a.g.position.set(p.x, y, p.z);
    a.body.rotation.y = looks[i];
    a.ring.rotation.x = a.shadow.rotation.x = -Math.PI / 2 + (y > 0 && y < 1.5 ? Math.atan(0.5) : 0);
    if (shooting) mixers[i]("Shoot", t / 60); else mixers[i](moving[i] ? "Walk" : "Idle", reduced && !moving[i] ? 0 : tick / 60);
  }
  /** The straight flight of the shot: from the hand socket to the bark, or past the tree. */
  function aimShot() {
    const i = ROLES[from][0], profile = actorFacts.characters["player-" + (i + 1)].clips.Shoot;
    actor(i);
    mixers[i]("Shoot", profile.releaseAt);
    scene.updateMatrixWorld();
    const start = bodies[i].getObjectByName(profile.socket).getWorldPosition(new T.Vector3());
    const heart = new T.Vector3(tree.x, height(tree.z) + HEART, tree.z), flat = heart.clone().sub(start).setY(0).normalize();
    const end = outcome === "miss" ? heart.clone().addScaledVector(flat, 0.9).add(new T.Vector3(-flat.z, 0, flat.x).multiplyScalar(1.75)) : heart.clone().addScaledVector(flat, -facts.sockets.contact.radius);
    const dir = end.clone().sub(start), metres = dir.length();
    dir.normalize();
    path = { start, end, dir, metres, flight: new T.Vector3(dir.x, 0, dir.z).normalize() };
    contact = SHOOT + releaseTicks[i] + Math.ceil((metres / SPEED) * 60);
  }
  function reset() {
    reaction.clear();
    tick = 0; path = null; contact = Infinity;
    game = treeRound();
    players = createSession().players.map((p) => ({ ...p }));
    place();
  }
  function step() {
    tick += 1;
    place();
    game.step(players);
    if (outcome !== "none" && tick === SHOOT) aimShot();
    if (tick === contact) reaction.start(outcome, { flight: path.flight, facing: { x: 0, z: 1 }, end: path.end, within: CASTER_CYCLE_TICKS + 1 - contact, reduced });
  }
  /** Any tick, in any order: earlier ticks replay from the start. */
  function seek(to, next = {}) {
    if ((next.outcome ?? outcome) !== outcome || (next.from ?? from) !== from || to < tick || !game) {
      ({ outcome = outcome, from = from } = next);
      reset();
    }
    while (tick < to) { step(); if (tick === contact) pose(); }
  }
  /** Writes the tree, the shot and the reaction for this tick. */
  function pose() {
    const age = tick - contact, busy = reaction.plan && age >= 0 && age < reaction.plan.ticks;
    const { frame } = game, restart = reaction.plan?.outcome === "glance" && age >= reaction.plan.ticks ? contact - 1 + reaction.plan.ticks : -1;
    drawTree({ frame: { ...frame, lostAge: frame.lostAge < 0 ? -1 : Math.max(frame.lostAge, restart) } }, players); // after a glance the search starts again
    if (!busy || age === 0) for (const [a, b] of joints) { b.position.copy(a.position); b.quaternion.copy(a.quaternion); b.scale.copy(a.scale); }
    else joints.at(-1)[1].quaternion.copy(joints.at(-1)[0].quaternion); // Aim always belongs to the game
    boss.updateMatrixWorld(true);
    if (age === 0) { const p = reaction.plan; reaction.start(p.outcome, { flight: path.flight, end: path.end, within: CASTER_CYCLE_TICKS + 1 - contact, reduced }); }
    if (reaction.plan && age >= 0) reaction.at(age);
    const gone = path ? tick - SHOOT - releaseTicks[ROLES[from][0]] : -1;
    shot.visible = gone >= 0 && tick < contact;
    if (shot.visible) {
      shot.position.copy(path.start).addScaledVector(path.dir, (gone / 60) * SPEED);
      shot.lookAt(shot.position.clone().sub(path.dir));
      flying.time = (gone / 60) % 0.2;
      fly.update(0);
    }
  }
  function draw(view) {
    [0, 1].forEach(actor);
    pose();
    const at = actors.map((a) => a.g.position), size = renderer.getSize(new T.Vector2());
    camera.aspect = size.x / size.y;
    camera.updateProjectionMatrix();
    const { eye, target } = solveCamera({ players: view.focus ?? at, yaw: 0, pitch: 0.35, distance: 12, ...view, aspect: camera.aspect });
    camera.position.copy(eye);
    camera.lookAt(target.x, target.y, target.z);
    env?.sample({ tick, casting: game.frame });
    env?.view(camera, at);
    scene.updateMatrixWorld();
    for (const object of occluders) { // the game's rule, but a reacting tree stays solid unless view.faded
      const kept = view.solid || object === boss && !view.faded && reaction.plan && tick < contact + reaction.plan.ticks;
      const blocked = !kept && at.some((p) => [0.15, 0.9, 1.65].some((y) => {
        aim.set(p.x, p.y + y, p.z).sub(camera.position);
        ray.far = aim.length();
        ray.set(camera.position, aim.normalize());
        return ray.intersectObject(object, true).length > 0;
      }));
      object.traverse((n) => {
        if (n.isMesh && n.material.transparent !== blocked) {
          n.material.transparent = blocked;
          n.material.opacity = blocked ? 0.22 : 1;
          n.material.needsUpdate = true;
        }
      });
    }
    renderer.info.autoReset = false;
    renderer.info.reset();
    renderer.render(scene, camera);
    renderer.autoClear = false;
    renderer.clearDepth();
    const sky = scene.background;
    scene.background = null;
    camera.layers.set(1);
    renderer.render(scene, camera);
    camera.layers.set(0);
    scene.background = sky;
    renderer.autoClear = true;
    return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
  }
  reset();
  return {
    scene, camera, boss, ghost, reaction, response, seek, step, draw,
    get tick() { return tick; }, get contact() { return contact; }, get outcome() { return outcome; }, get from() { return from; }, get frame() { return game.frame; }, actors,
    dispose() {
      reaction.dispose();
      disposeResponse(response);
      env?.dispose();
      scene.traverse((n) => { n.geometry?.dispose(); for (const m of [n.material ?? []].flat()) { m.map?.dispose(); m.dispose(); } n.shadow?.dispose?.(); });
    },
  };
}

/** Loads, binds and frees the tree with the kit, or the tree alone, on a renderer of its own, for the cleanup check. */
export async function kitOnly(kit = true) {
  const gl = new T.WebGLRenderer({ antialias: false }), camera = new T.PerspectiveCamera(50, 1, 0.1, 100);
  camera.position.set(0, 3, 12);
  camera.layers.enable(1);
  gl.setSize(64, 64, false);
  let joints = true;
  for (let i = 0; i < 5; i++) {
    const scene = new T.Scene(), group = new T.Group(), file = await load("../../tree/tree.glb"), loaded = await loadResponse(GLTFLoader);
    group.add(file.scene);
    scene.add(group);
    if (!kit) { gl.render(scene, camera); file.scene.traverse((n) => { n.geometry?.dispose(); n.material?.dispose(); }); continue; }
    const r = bindResponse(T, group, scene, loaded), p = r.start("hit", { flight: { x: 0, z: -1 }, facing: { x: 0, z: 1 } });
    for (let t = 0; t < p.end; t += 6) { r.at(t); gl.render(scene, camera); }
    r.dispose();
    disposeResponse(loaded);
    joints &&= scene.children.length === 1;
    file.scene.traverse((n) => { n.geometry?.dispose(); n.material?.dispose(); });
  }
  const left = { geometries: gl.info.memory.geometries, textures: gl.info.memory.textures, joints };
  gl.dispose();
  return left;
}
